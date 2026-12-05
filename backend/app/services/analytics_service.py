from typing import Any, Dict, List

import pandas as pd


def describe_dataframe(df: pd.DataFrame) -> Dict[str, Any]:
    """Return summary statistics safe to JSON-serialize."""
    numeric_summary = df.describe(include="number").round(3).to_dict()
    return {
        "row_count": len(df),
        "columns": list(df.columns),
        "numeric_summary": numeric_summary,
        "null_counts": df.isnull().sum().to_dict(),
    }


def groupby_aggregate(df: pd.DataFrame, group_col: str, value_col: str, agg: str = "mean") -> List[Dict[str, Any]]:
    if not group_col or group_col not in df.columns:
        non_numeric = [c for c in df.columns if not pd.api.types.is_numeric_dtype(df[c])]
        group_col = non_numeric[0] if non_numeric else df.columns[0]
    if (
        not value_col
        or value_col not in df.columns
        or value_col == group_col
        or not pd.api.types.is_numeric_dtype(df[value_col])
    ):
        numeric_cols = [c for c in df.select_dtypes(include="number").columns if c != group_col]
        if not numeric_cols:
            raise ValueError(f"No numeric column available for groupby_aggregate (got '{value_col}')")
        value_col = numeric_cols[0]
    grouped = df.groupby(group_col)[value_col].agg(agg).reset_index()
    grouped.columns = [group_col, value_col]
    return grouped.round(3).to_dict(orient="records")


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
    for candidate in ("date", "hire_date", "created_at", "timestamp"):
        if candidate in df.columns and _is_date_series(df[candidate]):
            return candidate
    for col in df.columns:
        if _is_date_series(df[col]):
            return col
    raise ValueError(f"No valid datetime column found (tried '{preferred}')")


def time_series(df: pd.DataFrame, date_col: str, value_col: str, freq: str = "ME") -> List[Dict[str, Any]]:
    resolved_date_col = _resolve_date_column(df, date_col)
    if (
        not value_col
        or value_col not in df.columns
        or value_col == resolved_date_col
        or not pd.api.types.is_numeric_dtype(df[value_col])
    ):
        numeric_cols = [c for c in df.select_dtypes(include="number").columns if c != resolved_date_col]
        if not numeric_cols:
            raise ValueError("No numeric column available for time_series aggregation")
        value_col = numeric_cols[0]
    tmp = df.copy()
    tmp[resolved_date_col] = pd.to_datetime(tmp[resolved_date_col])
    effective_freq = "ME" if freq == "M" else freq
    try:
        resampled = tmp.set_index(resolved_date_col)[value_col].resample(effective_freq).mean().reset_index()
    except ValueError:
        resampled = tmp.set_index(resolved_date_col)[value_col].resample(freq).mean().reset_index()
    resampled[resolved_date_col] = resampled[resolved_date_col].dt.strftime("%Y-%m-%d")
    return resampled.round(3).to_dict(orient="records")


def correlation_matrix(df: pd.DataFrame) -> Dict[str, Any]:
    numeric_df = df.select_dtypes(include="number")
    return numeric_df.corr().round(3).to_dict()
