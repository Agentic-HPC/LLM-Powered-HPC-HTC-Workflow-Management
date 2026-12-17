"""
ReportingAgent: the final pipeline stage. Takes the raw analytics_result
computed upstream and asks the LLM to write a short, plain-language
narrative summary (markdown), plus shapes the numeric result into a
chart-friendly structure for the frontend (Recharts-compatible arrays).
"""
from typing import Any, Dict

from app.agents.base_agent import BaseAgent
from app.services.llm_service import llm_service

SYSTEM_PROMPT = """You are the ReportingAgent in a data-analysis pipeline.
You receive the user's original goal and a JSON blob of computed analytics
results. Write a concise markdown report (3-6 sentences plus, if useful, a
short bulleted list of exact findings).
Strict rules:
- Use ONLY exact names, IDs, categories, dates, and numbers present in the computed JSON.
- NEVER invent placeholder names (e.g. John Doe, Jane Smith), dates, or numbers.
- If the computed JSON shows a summary or truncated sample (e.g. showing_first of total_rows), report only the exact metrics present and note that it is a summary/sample."""


class ReportingAgent(BaseAgent):
    name = "reporting_agent"

    @staticmethod
    def _compact_for_llm(value: Any, max_items: int = 12) -> Any:
        """Trim large lists/matrices before sending results to CPU-bound LLMs."""
        if isinstance(value, list):
            if len(value) <= max_items:
                return value
            return {
                "total_rows": len(value),
                "showing_first": max_items,
                "rows": value[:max_items],
                "last_row": value[-1],
            }
        if isinstance(value, dict):
            # Detect large correlation matrices and summarize top pairs cleanly
            cols = list(value.keys())
            if (
                len(cols) > 6
                and all(isinstance(v, dict) for v in value.values())
                and all(k in value[k] for k in cols if isinstance(value[k], dict))
            ):
                pairs = []
                for i, c1 in enumerate(cols):
                    for c2 in cols[i + 1:]:
                        r_val = value[c1].get(c2)
                        if isinstance(r_val, (int, float)):
                            pairs.append({"col_a": c1, "col_b": c2, "r": r_val})
                pairs.sort(key=lambda item: abs(item["r"]), reverse=True)
                return {
                    "matrix_columns": cols,
                    "top_correlations": pairs[:10],
                }
            return {
                k: ReportingAgent._compact_for_llm(v, max_items=max_items)
                for k, v in value.items()
            }
        return value

    @staticmethod
    def _format_ranked_report(
        goal: str,
        rows: list[Dict[str, Any]],
        per_group_col: str | None = None,
        heading: str = "Ranked Results",
        total_matched: int | None = None,
    ) -> str:
        """Build a deterministic, typo-free markdown report for ranked/top-N records."""
        if not rows:
            return "No matching records were found for the requested criteria."
        keys = list(rows[0].keys())
        label_col = keys[0]
        metric_col = keys[1] if len(keys) > 1 else keys[0]

        def _fmt_val(col: str, val: Any) -> str:
            if isinstance(val, (int, float)) and any(k in col.lower() for k in ("salary", "bonus", "income")):
                return f"${val:,.2f}"
            if isinstance(val, float):
                return f"{val:,.2f}"
            return str(val)

        count_label = (
            f"showing {len(rows)} of {total_matched} matching records"
            if total_matched is not None and total_matched > len(rows)
            else f"{len(rows)} records"
        )
        lines = [f"### {heading} ({count_label})", ""]
        if goal:
            lines.append(f"**Goal:** {goal}")
            lines.append("")

        if per_group_col and per_group_col in keys:
            extra_keys = [k for k in keys[2:] if k != per_group_col]
            grouped: Dict[Any, list[Dict[str, Any]]] = {}
            for row in rows:
                grouped.setdefault(row.get(per_group_col), []).append(row)
            for grp_val, grp_rows in grouped.items():
                lines.append(f"#### {per_group_col}: {grp_val} ({len(grp_rows)} records)")
                for idx, row in enumerate(grp_rows, start=1):
                    label = row.get(label_col, "-")
                    metric_txt = _fmt_val(metric_col, row.get(metric_col))
                    extras = ", ".join(
                        f"{k}: {_fmt_val(k, row.get(k))}" for k in extra_keys if row.get(k) is not None
                    )
                    detail = f" ({extras})" if extras else ""
                    lines.append(f"{idx}. **{label}** — {metric_col}: **{metric_txt}**{detail}")
                lines.append("")
            return "\n".join(lines).strip()

        extra_keys = keys[2:]
        for idx, row in enumerate(rows, start=1):
            label = row.get(label_col, "-")
            metric_txt = _fmt_val(metric_col, row.get(metric_col))
            extras = ", ".join(f"{k}: {_fmt_val(k, row.get(k))}" for k in extra_keys if row.get(k) is not None)
            detail = f" ({extras})" if extras else ""
            lines.append(f"{idx}. **{label}** — {metric_col}: **{metric_txt}**{detail}")

        first_val = _fmt_val(metric_col, rows[0].get(metric_col))
        last_val = _fmt_val(metric_col, rows[-1].get(metric_col))
        lines.append("")
        if "date" in metric_col.lower():
            lines.append(
                f"**Summary:** Latest match is **{rows[0].get(label_col)}** ({first_val}), "
                f"and #{len(rows)} shown is **{rows[-1].get(label_col)}** ({last_val})."
            )
        else:
            lines.append(
                f"**Summary:** #1 is **{rows[0].get(label_col)}** ({first_val}), "
                f"and #{len(rows)} is **{rows[-1].get(label_col)}** ({last_val})."
            )
        return "\n".join(lines)

    @staticmethod
    def _format_summary_report(goal: str, result: Dict[str, Any]) -> str:
        """Build an exact, hallucination-free markdown report for summary statistics."""
        def _fmt_num(col: str, val: Any) -> str:
            if not isinstance(val, (int, float)):
                return str(val)
            if any(k in col.lower() for k in ("salary", "bonus", "income")):
                return f"${val:,.2f}"
            return f"{val:,.2f}"

        # Handle Pandas describe_dataframe vs MapReduce summary shapes
        if isinstance(result.get("numeric_summary"), dict):
            row_count = result.get("row_count", "N/A")
            col_count = len(result.get("columns") or [])
            num_map = result["numeric_summary"]
        else:
            num_map = {
                k: v for k, v in result.items()
                if isinstance(v, dict) and ("mean" in v or "max" in v or "min" in v)
            }
            first_stats = next(iter(num_map.values()), {}) if num_map else {}
            row_count = first_stats.get("count", "N/A")
            col_count = len(num_map)

        lines = ["### Dataset Summary Report", ""]
        if goal:
            lines.append(f"**Goal:** {goal}")
            lines.append("")
        lines.append(f"**Records analyzed:** {row_count} | **Columns:** {col_count}")
        lines.append("")

        non_id_cols = [c for c in num_map.keys() if not c.endswith("_id") and c != "id"]
        cols_to_show = (non_id_cols or list(num_map.keys()))[:10]
        if cols_to_show:
            lines.append("**Key Numeric Metrics:**")
            for col in cols_to_show:
                s = num_map.get(col) or {}
                mean_s = _fmt_num(col, s.get("mean", "-"))
                min_s = _fmt_num(col, s.get("min", "-"))
                max_s = _fmt_num(col, s.get("max", "-"))
                lines.append(f"- **{col}**: mean = **{mean_s}**, min = {min_s}, max = {max_s}")

        return "\n".join(lines)

    @staticmethod
    def _format_metric_value(col: str, val: Any) -> str:
        if not isinstance(val, (int, float)):
            return str(val)
        lower = (col or "").lower()
        if any(k in lower for k in ("salary", "bonus", "income")):
            return f"${val:,.2f}"
        if "temp" in lower or "dew_point" in lower or "feels_like" in lower:
            return f"{val:.2f}°C"
        if any(k in lower for k in ("humidity", "cloud", "attendance")):
            return f"{val:.2f}%"
        return f"{val:,.2f}"

    @staticmethod
    def _format_time_series_report(
        goal: str,
        rows: list[Dict[str, Any]],
        group_col: str | None = None,
        value_col: str | None = None,
    ) -> str:
        """Build a clear, exact markdown report for time-series trends."""
        if not rows:
            return "No time-series records were found for the requested period."

        keys = list(rows[0].keys())
        date_key = keys[0]
        metric_name = value_col or (keys[1] if len(keys) > 1 and keys[1] != "overall_avg" else "value")
        fmt = lambda v: ReportingAgent._format_metric_value(metric_name, v)

        # Multi-group time series (e.g. monthly temperature trend by city)
        group_keys = [k for k in keys[1:] if k != "overall_avg"]
        if (group_col or "overall_avg" in keys) and len(group_keys) >= 2:
            overall_key = "overall_avg" if "overall_avg" in keys else group_keys[0]
            overall_pts = [
                (str(r[date_key]), float(r[overall_key]))
                for r in rows
                if isinstance(r.get(overall_key), (int, float))
            ]
            lines = [f"### Trend by {group_col or 'group'} ({metric_name})", ""]
            if goal:
                lines.append(f"**Goal:** {goal}")
                lines.append("")
            lines.append(
                f"**Period Covered:** {rows[0].get(date_key)} to {rows[-1].get(date_key)} "
                f"({len(rows)} periods across {len(group_keys)} {group_col or 'group'}s)"
            )
            lines.append("")
            if overall_pts:
                avg_all = sum(v for _, v in overall_pts) / len(overall_pts)
                peak_d, peak_v = max(overall_pts, key=lambda x: x[1])
                low_d, low_v = min(overall_pts, key=lambda x: x[1])
                lines.append("**Overall Highlights:**")
                lines.append(f"- **Overall Average ({metric_name}):** **{fmt(avg_all)}**")
                lines.append(f"- **Highest Period:** **{peak_d}** ({fmt(peak_v)})")
                lines.append(f"- **Lowest Period:** **{low_d}** ({fmt(low_v)})")
                lines.append("")

            # Per-group summary sorted descending by average
            grp_stats = []
            for gk in group_keys:
                pts = [
                    (str(r[date_key]), float(r[gk]))
                    for r in rows
                    if isinstance(r.get(gk), (int, float))
                ]
                if not pts:
                    continue
                g_avg = sum(v for _, v in pts) / len(pts)
                g_max_d, g_max_v = max(pts, key=lambda x: x[1])
                g_min_d, g_min_v = min(pts, key=lambda x: x[1])
                grp_stats.append((gk, g_avg, g_min_d, g_min_v, g_max_d, g_max_v))

            grp_stats.sort(key=lambda item: item[1], reverse=True)
            if grp_stats:
                lines.append(f"**Breakdown by {group_col or 'group'} (ranked by average):**")
                for idx, (gk, g_avg, g_min_d, g_min_v, g_max_d, g_max_v) in enumerate(grp_stats, start=1):
                    lines.append(
                        f"{idx}. **{gk}** — avg: **{fmt(g_avg)}** "
                        f"(low: {fmt(g_min_v)} in {g_min_d}, peak: {fmt(g_max_v)} in {g_max_d})"
                    )
            return "\n".join(lines)

        # Single-series time series
        val_key = keys[1] if len(keys) > 1 else keys[0]
        fmt_single = lambda v: ReportingAgent._format_metric_value(val_key, v)
        pts = [
            (str(r[date_key]), float(r[val_key]))
            for r in rows
            if isinstance(r.get(val_key), (int, float))
        ]
        if not pts:
            return "No numeric trend values were available for the requested period."

        overall_avg = sum(v for _, v in pts) / len(pts)
        peak_d, peak_v = max(pts, key=lambda x: x[1])
        low_d, low_v = min(pts, key=lambda x: x[1])
        start_d, start_v = pts[0]
        end_d, end_v = pts[-1]
        delta = end_v - start_v
        delta_prefix = "+" if delta > 0 else ""

        lines = [f"### Time Series Trend ({val_key})", ""]
        if goal:
            lines.append(f"**Goal:** {goal}")
            lines.append("")
        lines.append(f"**Period Covered:** {start_d} to {end_d} ({len(pts)} periods)")
        lines.append("")
        lines.append("**Key Findings:**")
        lines.append(f"- **Overall Average:** **{fmt_single(overall_avg)}**")
        lines.append(f"- **Highest Period:** **{peak_d}** ({fmt_single(peak_v)})")
        lines.append(f"- **Lowest Period:** **{low_d}** ({fmt_single(low_v)})")
        lines.append(f"- **Net Change ({start_d} -> {end_d}):** {delta_prefix}{fmt_single(delta)}")

        by_year: Dict[str, list[float]] = {}
        for d, v in pts:
            if len(d) >= 4 and d[:4].isdigit():
                by_year.setdefault(d[:4], []).append(v)
        if len(by_year) > 1:
            lines.append("")
            lines.append("**Yearly Averages:**")
            for yr in sorted(by_year.keys()):
                yr_avg = sum(by_year[yr]) / len(by_year[yr])
                lines.append(f"- **{yr}**: **{fmt_single(yr_avg)}** ({len(by_year[yr])} periods)")

        if len(pts) <= 12:
            lines.append("")
            lines.append("**Period Values:**")
            for d, v in pts:
                lines.append(f"- **{d}**: {fmt_single(v)}")
        else:
            sorted_desc = sorted(pts, key=lambda x: x[1], reverse=True)
            lines.append("")
            lines.append("**Top 3 Highest Periods:**")
            for d, v in sorted_desc[:3]:
                lines.append(f"- **{d}**: **{fmt_single(v)}**")
            lines.append("")
            lines.append("**Bottom 3 Lowest Periods:**")
            for d, v in reversed(sorted_desc[-3:]):
                lines.append(f"- **{d}**: **{fmt_single(v)}**")

        return "\n".join(lines)

    @staticmethod
    def _format_correlation_report(goal: str, matrix: Dict[str, Any]) -> str:
        """Build an exact markdown report highlighting the strongest feature correlations."""
        cols = [c for c in matrix.keys() if not c.endswith("_id") and c != "id"]
        if len(cols) < 2:
            cols = list(matrix.keys())

        pairs = []
        for i, c1 in enumerate(cols):
            row_dict = matrix.get(c1) or {}
            if not isinstance(row_dict, dict):
                continue
            for c2 in cols[i + 1:]:
                r_val = row_dict.get(c2)
                if isinstance(r_val, (int, float)):
                    pairs.append((c1, c2, float(r_val)))

        lines = [f"### Correlation Analysis ({len(cols)} numeric columns)", ""]
        if goal:
            lines.append(f"**Goal:** {goal}")
            lines.append("")
        if not pairs:
            lines.append("No numeric feature pairs had valid correlation values.")
            return "\n".join(lines)

        positives = sorted([p for p in pairs if p[2] > 0], key=lambda x: x[2], reverse=True)[:5]
        negatives = sorted([p for p in pairs if p[2] < 0], key=lambda x: x[2])[:5]

        if positives:
            lines.append("**Strongest Positive Correlations:**")
            for c1, c2, r in positives:
                lines.append(f"- **{c1}** vs **{c2}**: r = **{r:+.3f}**")
            lines.append("")
        if negatives:
            lines.append("**Strongest Negative Correlations:**")
            for c1, c2, r in negatives:
                lines.append(f"- **{c1}** vs **{c2}**: r = **{r:+.3f}**")
            lines.append("")
        lines.append("Values near +1.000 move strongly together, values near -1.000 move inversely, and values near 0 indicate weak linear correlation.")
        return "\n".join(lines)

    async def run(self, context: Dict[str, Any]) -> Dict[str, Any]:
        intent = context.get("intent", {})
        analytics_result = context["analytics_result"]
        analytics_action = context.get("analytics_action")

        self.log("Generating structured analytics report")

        goal_text = str(context.get("prompt") or intent.get("goal") or "")
        if analytics_action == "top_records" and isinstance(analytics_result, list):
            report_markdown = self._format_ranked_report(
                goal_text,
                analytics_result,
                per_group_col=context.get("per_group_col"),
                total_matched=context.get("total_matched_rows"),
            )
        elif analytics_action == "groupby_aggregate" and isinstance(analytics_result, list):
            report_markdown = self._format_ranked_report(
                goal_text,
                analytics_result,
                heading="Grouped Results",
            )
        elif analytics_action == "summary" and isinstance(analytics_result, dict):
            report_markdown = self._format_summary_report(goal_text, analytics_result)
        elif analytics_action == "time_series" and isinstance(analytics_result, list):
            report_markdown = self._format_time_series_report(
                goal_text,
                analytics_result,
                group_col=context.get("ts_group_col"),
                value_col=context.get("ts_value_col"),
            )
        elif analytics_action == "correlation_matrix" and isinstance(analytics_result, dict):
            report_markdown = self._format_correlation_report(goal_text, analytics_result)
        else:
            compact_result = self._compact_for_llm(analytics_result)
            user_prompt = (
                f"Original goal: {goal_text}\n"
                f"Analysis type: {analytics_action}\n"
                f"Computed results (JSON): {compact_result}\n\n"
                "Write a concise markdown report (under 180 words) highlighting key metrics and takeaways."
            )
            report_markdown = await llm_service.generate(user_prompt, system=SYSTEM_PROMPT)

        chart_data = self._shape_for_chart(analytics_action, analytics_result)

        self.log("Report generated")
        context["report_markdown"] = report_markdown
        context["chart_data"] = chart_data
        return context

    @staticmethod
    def _shape_for_chart(action: str, result: Any) -> Dict[str, Any]:
        if action in ("groupby_aggregate", "time_series", "top_records") and isinstance(result, list):
            return {"type": "line" if action == "time_series" else "bar", "data": result}
        if action == "correlation_matrix":
            return {"type": "heatmap", "data": result}
        return {"type": "table", "data": result}
