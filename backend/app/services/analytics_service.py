from typing import Any, Dict, List, Optional

import pandas as pd


def apply_filters(df: pd.DataFrame, filters: Optional[List[Dict[str, Any]]] = None) -> pd.DataFrame:
    """Apply optional equality or numeric comparison filters safely."""
    if not filters:
        return df
    out = df
    for f in filters:
        col = f.get("col")
        op = (f.get("op") or "eq").lower()
        val = f.get("value")
        if not col or col not in out.columns:
            continue
        if op == "eq":
            if pd.api.types.is_numeric_dtype(out[col]):
                try:
                    out = out[out[col] == float(val)]
                except (TypeError, ValueError):
                    continue
            else:
                out = out[out[col].astype(str).str.lower() == str(val).lower()]
        elif op in ("gt", "gte", "lt", "lte") and pd.api.types.is_numeric_dtype(out[col]):
            try:
                num = float(val)
            except (TypeError, ValueError):
                continue
            if op == "gt":
                out = out[out[col] > num]
            elif op == "gte":
                out = out[out[col] >= num]
            elif op == "lt":
                out = out[out[col] < num]
            else:
                out = out[out[col] <= num]
        elif op == "month":
            try:
                month_num = int(val)
            except (TypeError, ValueError):
                continue
            dt_series = pd.to_datetime(out[col], errors="coerce")
            out = out[dt_series.dt.month == month_num]
        elif op == "year":
            try:
                year_num = int(val)
            except (TypeError, ValueError):
                continue
            dt_series = pd.to_datetime(out[col], errors="coerce")
            out = out[dt_series.dt.year == year_num]
    return out


def describe_dataframe(df: pd.DataFrame, filters: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
    """Return summary statistics safe to JSON-serialize."""
    work = apply_filters(df, filters)
    numeric_summary = work.describe(include="number").round(3).to_dict()
    return {
        "row_count": len(work),
        "columns": list(work.columns),
        "numeric_summary": numeric_summary,
        "null_counts": work.isnull().sum().to_dict(),
    }


def groupby_aggregate(
    df: pd.DataFrame,
    group_col: str,
    value_col: str,
    agg: str = "mean",
    limit: Optional[int] = None,
    filters: Optional[List[Dict[str, Any]]] = None,
) -> List[Dict[str, Any]]:
    work = apply_filters(df, filters)
    valid_aggs = {"mean", "sum", "max", "min", "count"}
    effective_agg = agg if agg in valid_aggs else "mean"

    if not group_col or group_col not in work.columns:
        non_numeric = [c for c in work.columns if not pd.api.types.is_numeric_dtype(work[c])]
        group_col = non_numeric[0] if non_numeric else work.columns[0]

    if effective_agg == "count":
        grouped = work.groupby(group_col).size().reset_index(name="count")
        grouped = grouped.sort_values(by="count", ascending=False)
        if limit:
            grouped = grouped.head(max(1, min(int(limit), 100)))
        return grouped.to_dict(orient="records")

    if (
        not value_col
        or value_col not in work.columns
        or value_col == group_col
        or not pd.api.types.is_numeric_dtype(work[value_col])
    ):
        numeric_cols = [c for c in work.select_dtypes(include="number").columns if c != group_col]
        non_id_nums = [c for c in numeric_cols if not c.endswith("_id") and c != "id"]
        chosen_pool = non_id_nums or numeric_cols
        if not chosen_pool:
            raise ValueError(f"No numeric column available for groupby_aggregate (got '{value_col}')")
        value_col = chosen_pool[0]

    grouped = work.groupby(group_col)[value_col].agg(effective_agg).reset_index()
    grouped.columns = [group_col, value_col]
    if effective_agg in ("max", "sum") or limit:
        grouped = grouped.sort_values(by=value_col, ascending=False)
    elif effective_agg == "min":
        grouped = grouped.sort_values(by=value_col, ascending=True)
    if limit:
        grouped = grouped.head(max(1, min(int(limit), 100)))
    return grouped.round(3).to_dict(orient="records")


def top_records(
    df: pd.DataFrame,
    sort_col: Optional[str] = None,
    label_col: Optional[str] = None,
    ascending: bool = False,
    limit: int = 10,
    extra_cols: Optional[List[str]] = None,
    per_group_col: Optional[str] = None,
    filters: Optional[List[Dict[str, Any]]] = None,
) -> List[Dict[str, Any]]:
    """Return top/bottom N records globally or per group sorted by sort_col."""
    work = apply_filters(df, filters)
    if work.empty:
        return []

    safe_limit = max(1, min(int(limit or 10), 100))
    numeric_cols = list(work.select_dtypes(include="number").columns)

    if not sort_col or sort_col not in work.columns or (
        not pd.api.types.is_numeric_dtype(work[sort_col]) and not _is_date_series(work[sort_col])
    ):
        preferred_metrics = (
            "salary", "monthly_income", "bonus", "temperature", "temperature_c",
            "humidity", "precipitation", "air_quality_index", "performance_rating", "performance_score",
        )
        sort_col = next((c for c in preferred_metrics if c in work.columns), None)
        if not sort_col:
            non_id_nums = [c for c in numeric_cols if not c.endswith("_id") and c != "id"]
            sort_col = non_id_nums[0] if non_id_nums else (numeric_cols[0] if numeric_cols else work.columns[0])

    if per_group_col and per_group_col not in work.columns:
        per_group_col = None

    if (
        not label_col
        or label_col not in work.columns
        or label_col == sort_col
        or (per_group_col and label_col == per_group_col)
    ):
        preferred_labels = (
            "employee_name", "name", "location", "city", "weather_condition",
            "designation", "department", "employee_id", "weather_id",
        )
        label_col = next(
            (c for c in preferred_labels if c in work.columns and c != sort_col and c != per_group_col),
            None,
        )
        if not label_col:
            other_cols = [c for c in work.columns if c != sort_col and c != per_group_col]
            label_col = other_cols[0] if other_cols else sort_col

    cols: List[str] = [label_col]
    if sort_col not in cols:
        cols.append(sort_col)
    if per_group_col and per_group_col not in cols:
        cols.append(per_group_col)

    for c in (extra_cols or []):
        if c in work.columns and c not in cols:
            cols.append(c)

    if len(cols) < 4:
        for ctx_col in ("department", "designation", "location", "weather_condition", "date", "employee_id", "weather_id", "city"):
            if ctx_col in work.columns and ctx_col not in cols:
                cols.append(ctx_col)
            if len(cols) >= 4:
                break

    if per_group_col:
        sorted_all = work.sort_values(by=[per_group_col, sort_col], ascending=[True, ascending], na_position="last")
        sorted_df = sorted_all.groupby(per_group_col, sort=False, group_keys=False).head(safe_limit)
    else:
        sorted_df = work.sort_values(by=sort_col, ascending=ascending, na_position="last").head(safe_limit)

    out = sorted_df[cols].copy()
    for c in out.select_dtypes(include="number").columns:
        out[c] = out[c].round(3)
    return out.where(pd.notnull(out), None).to_dict(orient="records")


def _is_date_series(series: pd.Series) -> bool:
    if pd.api.types.is_datetime64_any_dtype(series):
        return True
    if pd.api.types.is_numeric_dtype(series) or pd.api.types.is_bool_dtype(series):
        return False
    sample = series.dropna().head(10)
    if sample.empty:
        return False
    try:
        pd.to_datetime(sample)
        return True
    except (ValueError, TypeError):
        return False


def _resolve_date_column(df: pd.DataFrame, preferred: str) -> str:
    if preferred and preferred in df.columns and _is_date_series(df[preferred]):
        return preferred
    for candidate in ("date", "joining_date", "hire_date", "created_at", "timestamp"):
        if candidate in df.columns and _is_date_series(df[candidate]):
            return candidate
    for col in df.columns:
        if _is_date_series(df[col]):
            return col
    raise ValueError(f"No valid datetime column found (tried '{preferred}')")


def _period_format_for_freq(freq: str) -> str:
    upper = (freq or "ME").strip().upper()
    if upper.startswith("M") or upper in ("BM", "BMS", "MS", "ME", "BME"):
        return "%Y-%m"
    if upper.startswith("Y") or upper.startswith("A"):
        return "%Y"
    return "%Y-%m-%d"


def time_series(
    df: pd.DataFrame,
    date_col: Optional[str],
    value_col: Optional[str],
    freq: str = "ME",
    group_col: Optional[str] = None,
    filters: Optional[List[Dict[str, Any]]] = None,
) -> List[Dict[str, Any]]:
    work = apply_filters(df, filters)
    resolved_date_col = _resolve_date_column(work, date_col or "")
    if (
        not value_col
        or value_col not in work.columns
        or value_col == resolved_date_col
        or not pd.api.types.is_numeric_dtype(work[value_col])
    ):
        numeric_cols = [c for c in work.select_dtypes(include="number").columns if c != resolved_date_col]
        non_id_nums = [c for c in numeric_cols if not c.endswith("_id") and c != "id"]
        chosen_pool = non_id_nums or numeric_cols
        if not chosen_pool:
            raise ValueError("No numeric column available for time_series aggregation")
        value_col = chosen_pool[0]

    tmp = work.copy()
    tmp[resolved_date_col] = pd.to_datetime(tmp[resolved_date_col])
    effective_freq = "ME" if freq == "M" else ("YE" if freq == "Y" else freq)
    date_fmt = _period_format_for_freq(effective_freq)

    if group_col and group_col in tmp.columns and group_col not in (resolved_date_col, value_col):
        try:
            overall = tmp.set_index(resolved_date_col)[value_col].resample(effective_freq).mean()
            grouped = (
                tmp.groupby([pd.Grouper(key=resolved_date_col, freq=effective_freq), group_col])[value_col]
                .mean()
                .unstack(group_col)
            )
        except ValueError:
            overall = tmp.set_index(resolved_date_col)[value_col].resample(freq).mean()
            grouped = (
                tmp.groupby([pd.Grouper(key=resolved_date_col, freq=freq), group_col])[value_col]
                .mean()
                .unstack(group_col)
            )
            date_fmt = _period_format_for_freq(freq)

        grouped = grouped.reindex(sorted(grouped.columns, key=lambda c: str(c)), axis=1)
        out = pd.DataFrame({resolved_date_col: overall.index.strftime(date_fmt)})
        out["overall_avg"] = overall.values
        for col in grouped.columns:
            out[str(col)] = grouped[col].values
        for col in out.select_dtypes(include="number").columns:
            out[col] = out[col].round(2)
        return out.where(pd.notnull(out), None).to_dict(orient="records")

    try:
        resampled = tmp.set_index(resolved_date_col)[value_col].resample(effective_freq).mean().reset_index()
    except ValueError:
        resampled = tmp.set_index(resolved_date_col)[value_col].resample(freq).mean().reset_index()
        date_fmt = _period_format_for_freq(freq)
    resampled[resolved_date_col] = resampled[resolved_date_col].dt.strftime(date_fmt)
    resampled[value_col] = resampled[value_col].round(2)
    return resampled.where(pd.notnull(resampled), None).to_dict(orient="records")


def correlation_matrix(df: pd.DataFrame, filters: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
    work = apply_filters(df, filters)
    numeric_df = work.select_dtypes(include="number")
    return numeric_df.corr().round(3).to_dict()
