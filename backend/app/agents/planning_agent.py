"""
PlanningAgent: converts the IntentAgent's structured intent into a concrete,
ordered list of executable steps that the ExecutionAgent will run. This is
also the shape saved to Workflow.definition so it can be replayed later.

If the job requested a Big Data processing paradigm (mapreduce/spark), the
analytics step is routed to that simulated engine instead of the plain
pandas AnalyticsAgent - but only for actions those engines support
(summary, groupby_aggregate); timeseries/correlation always run on pandas.
"""
from typing import Any, Dict, List

from app.agents.base_agent import BaseAgent

BIG_DATA_SUPPORTED_ACTIONS = {"summary", "groupby_aggregate"}
_TIME_KEYWORDS = (
    "trend", "monthly", "daily", "yearly", "weekly",
    "over time", "time series", "timeline", "history",
)
_DATE_COL_HINTS = ("date", "time", "month", "year", "day")


def _clean_col(value: Any) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return None if not text or text.lower() in {"null", "none", "n/a"} else text


def _resolve_analysis(intent: Dict[str, Any], raw_prompt: str = "") -> tuple[str, Dict[str, Any]]:
    """Normalize small-LLM intent fields into accurate analytics action and params."""
    analysis_type = (intent.get("analysis_type") or "summary").strip().lower()
    group_by = _clean_col(intent.get("group_by"))
    target_cols = [c for c in (_clean_col(col) for col in (intent.get("target_columns") or [])) if c]

    goal_text = f"{raw_prompt} {intent.get('goal') or ''}".lower()
    is_time_query = any(kw in goal_text for kw in _TIME_KEYWORDS)
    is_date_col = bool(group_by and any(hint in group_by.lower() for hint in _DATE_COL_HINTS))

    if analysis_type == "timeseries" and group_by and not is_time_query and not is_date_col:
        analysis_type = "groupby"
    elif analysis_type == "summary" and group_by:
        analysis_type = "groupby"

    metric_cols = [c for c in target_cols if c != group_by] or target_cols
    value_col = metric_cols[0] if metric_cols else None

    if analysis_type == "groupby":
        return "groupby_aggregate", {"group_col": group_by, "value_col": value_col}
    if analysis_type == "timeseries":
        return "time_series", {"date_col": group_by, "value_col": value_col}
    if analysis_type == "correlation":
        return "correlation_matrix", {}
    return "summary", {}


class PlanningAgent(BaseAgent):
    name = "planning_agent"

    async def run(self, context: Dict[str, Any]) -> Dict[str, Any]:
        intent = context["intent"]
        paradigm = context.get("processing_paradigm", "pandas")
        self.log(f"Building execution plan from intent (paradigm={paradigm})")

        steps: List[Dict[str, Any]] = [
            {
                "agent": "data",
                "action": "load_dataset",
                "params": {"dataset": intent.get("dataset"), "n_partitions": 4},
            }
        ]

        action, engine_params = _resolve_analysis(intent, str(context.get("prompt") or ""))

        use_big_data_engine = paradigm in ("mapreduce", "spark") and action in BIG_DATA_SUPPORTED_ACTIONS
        agent_key = paradigm if use_big_data_engine else "analytics"

        steps.append({"agent": agent_key, "action": action, "params": engine_params})

        steps.append({
            "agent": "reporting",
            "action": "generate_report",
            "params": {"output_format": intent.get("output_format", "narrative")},
        })

        self.log(f"Plan has {len(steps)} steps (analytics engine: {agent_key})")
        context["plan"] = steps
        return context
