"""
PlanningAgent: converts the IntentAgent's structured intent into a concrete,
ordered list of executable steps that the ExecutionAgent will run. This is
also the shape saved to Workflow.definition so it can be replayed later.

If the job requested a Big Data processing paradigm (mapreduce/spark), the
analytics step is routed to that simulated engine instead of the plain
pandas AnalyticsAgent - but only for actions those engines support
(summary, groupby_aggregate); timeseries/correlation always run on pandas.
"""
import re
from typing import Any, Dict, List, Optional, Tuple

from app.agents.base_agent import BaseAgent

BIG_DATA_SUPPORTED_ACTIONS = {"summary", "groupby_aggregate"}
_TIME_KEYWORDS = (
    "trend", "monthly", "daily", "yearly", "weekly",
    "over time", "time series", "timeline", "history",
)
_DATE_COL_HINTS = ("date", "time", "month", "year", "day")
_VALID_AGGS = {"mean", "sum", "max", "min", "count"}
_RECORD_LABEL_COLS = ("employee_name", "employee_id", "name", "id")

_MONTH_MAP: Dict[str, int] = {
    "january": 1, "jan": 1,
    "february": 2, "feb": 2,
    "march": 3, "mar": 3,
    "april": 4, "apr": 4,
    "may": 5,
    "june": 6, "jun": 6,
    "july": 7, "jul": 7,
    "august": 8, "aug": 8,
    "september": 9, "sep": 9, "sept": 9,
    "october": 10, "oct": 10,
    "november": 11, "nov": 11,
    "december": 12, "dec": 12,
}

_KNOWN_VALUE_FILTERS: Dict[str, Tuple[str, str]] = {
    # Departments
    "engineering": ("department", "Engineering"),
    "finance": ("department", "Finance"),
    "marketing": ("department", "Marketing"),
    "operations": ("department", "Operations"),
    "support": ("department", "Support"),
    "sales": ("department", "Sales"),
    "hr": ("department", "HR"),
    # Locations / Cities (20 South Indian state cities + legacy aliases)
    "visakhapatnam": ("location", "Visakhapatnam"),
    "vijayawada": ("location", "Vijayawada"),
    "guntur": ("location", "Guntur"),
    "tirupati": ("location", "Tirupati"),
    "kurnool": ("location", "Kurnool"),
    "hyderabad": ("location", "Hyderabad"),
    "warangal": ("location", "Warangal"),
    "nizamabad": ("location", "Nizamabad"),
    "khammam": ("location", "Khammam"),
    "bengaluru": ("location", "Bengaluru"),
    "mysuru": ("location", "Mysuru"),
    "mangaluru": ("location", "Mangaluru"),
    "hubballi": ("location", "Hubballi"),
    "chennai": ("location", "Chennai"),
    "coimbatore": ("location", "Coimbatore"),
    "madurai": ("location", "Madurai"),
    "tiruchirappalli": ("location", "Tiruchirappalli"),
    "kochi": ("location", "Kochi"),
    "thiruvananthapuram": ("location", "Thiruvananthapuram"),
    "kozhikode": ("location", "Kozhikode"),
    "new york": ("location", "New York"),
    "london": ("location", "London"),
    "berlin": ("location", "Berlin"),
    "tokyo": ("location", "Tokyo"),
    "sydney": ("location", "Sydney"),
    "austin": ("location", "Austin"),
    "toronto": ("location", "Toronto"),
    # Job Levels
    "entry": ("job_level", "Entry"),
    "junior": ("job_level", "Junior"),
    "mid": ("job_level", "Mid"),
    "senior": ("job_level", "Senior"),
    "manager": ("job_level", "Manager"),
    # Employment Types
    "full-time": ("employment_type", "Full-time"),
    "part-time": ("employment_type", "Part-time"),
    "contract": ("employment_type", "Contract"),
    # Education Levels
    "high school": ("education_level", "High School"),
    "bachelor's": ("education_level", "Bachelor's"),
    "bachelors": ("education_level", "Bachelor's"),
    "master's": ("education_level", "Master's"),
    "masters": ("education_level", "Master's"),
    "phd": ("education_level", "PhD"),
    # Weather Conditions & Extreme Weather
    "sunny": ("weather_condition", "Sunny"),
    "partly cloudy": ("weather_condition", "Partly Cloudy"),
    "cloudy": ("weather_condition", "Cloudy"),
    "rainy": ("weather_condition", "Rainy"),
    "stormy": ("weather_condition", "Stormy"),
    "foggy": ("weather_condition", "Foggy"),
    "extreme weather": ("is_extreme_weather", "Yes"),
    # Gender & Remote Work
    "female": ("gender", "Female"),
    "male": ("gender", "Male"),
    "non-binary": ("gender", "Non-Binary"),
    "remote": ("remote_work", "Yes"),
}


def _clean_col(value: Any) -> Optional[str]:
    if value is None:
        return None
    text = str(value).strip()
    return None if not text or text.lower() in {"null", "none", "n/a"} else text


def _extract_columns_meta(available_datasets: Any, dataset_name: Optional[str]) -> Dict[str, str]:
    """Return {column_name: dtype_str} for the chosen dataset."""
    if not isinstance(available_datasets, list) or not dataset_name:
        return {}
    for ds in available_datasets:
        if isinstance(ds, dict) and ds.get("name") == dataset_name:
            cols_raw = ds.get("columns") or []
            out: Dict[str, str] = {}
            for item in cols_raw:
                if isinstance(item, dict) and item.get("name"):
                    out[str(item["name"])] = str(item.get("dtype") or "")
                elif isinstance(item, str):
                    out[item] = ""
            return out
    return {}


def _is_numeric_dtype(dtype_str: str) -> bool:
    low = dtype_str.lower()
    return any(tok in low for tok in ("int", "float", "double", "number"))


def _match_columns_from_text(text: str, col_dtypes: Dict[str, str]) -> List[str]:
    """Find dataset columns referenced in natural language text, longest/most-specific first."""
    if not text or not col_dtypes:
        return []
    low = text.lower()
    matches: List[Tuple[int, str]] = []
    # Match longest column phrases first so "employee_name" beats "name"
    for col in sorted(col_dtypes.keys(), key=len, reverse=True):
        phrase = col.lower().replace("_", " ")
        patterns = [
            re.escape(col.lower()),
            re.escape(phrase),
            re.escape(phrase) + r"s?",
        ]
        for pat in patterns:
            m = re.search(rf"\b{pat}\b", low)
            if m:
                matches.append((m.start(), col))
                break
    matches.sort(key=lambda pair: pair[0])
    # Resolve common natural aliases (e.g. "city"/"region" -> "location", "promotion" -> promotion columns)
    if "location" in col_dtypes and "city" not in col_dtypes:
        for pat in (r"\bcities\b", r"\bcity\b", r"\bregions?\b"):
            m = re.search(pat, low)
            if m:
                matches.append((m.start(), "location"))
    if re.search(r"\b(?:promotions?|promoted)\b", low):
        promo_pos = low.find("promot")
        for col_name in ("promotion_count", "last_promotion_date"):
            if col_name in col_dtypes:
                matches.append((promo_pos, col_name))
    if re.search(r"\b(?:joined|join|hired|joining)\b", low) and "joining_date" in col_dtypes:
        matches.append((low.find("join") if "join" in low else low.find("hir"), "joining_date"))
    matches.sort(key=lambda pair: pair[0])
    seen = set()
    ordered: List[str] = []
    for _, col in matches:
        if col not in seen:
            seen.add(col)
            ordered.append(col)
    return ordered


def _pick_date_filter_col(text_lower: str, col_dtypes: Dict[str, str]) -> Optional[str]:
    if not col_dtypes:
        return None
    if re.search(r"\b(?:promotions?|promoted)\b", text_lower) and "last_promotion_date" in col_dtypes:
        return "last_promotion_date"
    if re.search(r"\b(?:joined|join|hired|hire|joining)\b", text_lower) and "joining_date" in col_dtypes:
        return "joining_date"
    if "date" in col_dtypes:
        return "date"
    for col in col_dtypes:
        if "date" in col.lower():
            return col
    return None


def _detect_filters(text_lower: str, col_dtypes: Dict[str, str]) -> List[Dict[str, Any]]:
    """Extract clean equality, date-part, and numeric comparison filters from user prompt."""
    filters: List[Dict[str, Any]] = []
    used_cols = set()

    # 1. Numeric comparisons like "salary > 200000", "salary above 200000", "age < 30"
    if col_dtypes:
        op_map = {
            ">": "gt", "above": "gt", "over": "gt", "greater than": "gt", "more than": "gt",
            ">=": "gte", "at least": "gte",
            "<": "lt", "below": "lt", "under": "lt", "less than": "lt",
            "<=": "lte", "at most": "lte",
            "=": "eq", "==": "eq",
        }
        for col in sorted(col_dtypes.keys(), key=len, reverse=True):
            if not _is_numeric_dtype(col_dtypes.get(col, "")):
                continue
            phrase = re.escape(col.lower().replace("_", " "))
            pat = rf"\b(?:{re.escape(col.lower())}|{phrase})\s*(>=|<=|==|>|<|=|greater than|more than|less than|at least|at most|above|below|over|under)\s*(\d+(?:\.\d+)?)\b"
            m = re.search(pat, text_lower)
            if m:
                op = op_map.get(m.group(1), "gt")
                filters.append({"col": col, "op": op, "value": float(m.group(2))})
                used_cols.add(col)

    # 2. Known categorical value filters (skip when phrasing is a group-by like "each department")
    for token, (default_col, canonical) in _KNOWN_VALUE_FILTERS.items():
        # Match "in Finance", "for Engineering", "from Bengaluru", "PhD employees", etc.
        pat = rf"(?:\b(?:in|for|from|at|of|with|is)\s+{re.escape(token)}\b|\b{re.escape(token)}\s+(?:employees?|staff|team|department|workers?|city|location)\b)"
        if re.search(pat, text_lower):
            col = default_col
            if col_dtypes and col not in col_dtypes:
                if default_col == "location" and "city" in col_dtypes:
                    col = "city"
                else:
                    continue
            if col not in used_cols:
                filters.append({"col": col, "op": "eq", "value": canonical})
                used_cols.add(col)

    # 3. Month filter (e.g. "in the month of october", "in october", "october promotions")
    month_tokens = "|".join(sorted(_MONTH_MAP.keys(), key=len, reverse=True))
    month_m = re.search(
        rf"\b(?:in|during|for|of)\s+(?:the\s+month\s+of\s+)?({month_tokens})\b"
        rf"|\b({month_tokens})\s+(?:month|promotions?|hires?|joining|weather|temperatures?|rain|records?)\b",
        text_lower,
    )
    if month_m:
        m_name = (month_m.group(1) or month_m.group(2) or "").lower()
        target_date_col = _pick_date_filter_col(text_lower, col_dtypes)
        if m_name in _MONTH_MAP and target_date_col:
            filters.append({"col": target_date_col, "op": "month", "value": _MONTH_MAP[m_name]})

    # 4. Year filter (e.g. "in 2024", "during 2025", "year 2023")
    year_m = re.search(r"\b(?:in|during|for|year)\s+(20\d{2}|19\d{2})\b", text_lower)
    if year_m:
        target_date_col = _pick_date_filter_col(text_lower, col_dtypes)
        if target_date_col:
            filters.append({"col": target_date_col, "op": "year", "value": int(year_m.group(1))})

    # 5. Promotion presence ("got promotion", "received promotion", "promoted")
    if (
        col_dtypes
        and "promotion_count" in col_dtypes
        and "promotion_count" not in used_cols
        and re.search(r"\b(?:got|received|had|with|earned|have)\s+(?:a\s+|any\s+)?promotions?\b|\bpromoted\b", text_lower)
    ):
        filters.append({"col": "promotion_count", "op": "gt", "value": 0})
        used_cols.add("promotion_count")

    return filters


def _detect_agg(goal_lower: str, intent_agg: Any) -> str:
    if re.search(r"\b(highest|max|maximum|peak|largest)\b", goal_lower):
        return "max"
    if re.search(r"\b(lowest|min|minimum|smallest)\b", goal_lower):
        return "min"
    if re.search(r"\b(total|sum)\b", goal_lower):
        return "sum"
    if re.search(r"\b(count|how many|number of)\b", goal_lower):
        return "count"
    if re.search(r"\b(average|avg|mean)\b", goal_lower):
        return "mean"
    cand = str(intent_agg or "").strip().lower()
    return cand if cand in _VALID_AGGS else "mean"


def _resolve_analysis(
    intent: Dict[str, Any],
    raw_prompt: str = "",
    available_datasets: Any = None,
) -> Tuple[str, Dict[str, Any]]:
    """Normalize small-LLM intent fields into accurate analytics action and params."""
    analysis_type = (intent.get("analysis_type") or "summary").strip().lower()
    group_by = _clean_col(intent.get("group_by"))
    target_cols = [c for c in (_clean_col(col) for col in (intent.get("target_columns") or [])) if c]

    # Prefer raw_prompt cleanly so stale LLM goal strings from chat context cannot hijack parameters
    primary_text = (raw_prompt or str(intent.get("goal") or "")).strip()
    primary_lower = primary_text.lower()

    col_dtypes = _extract_columns_meta(available_datasets, _clean_col(intent.get("dataset")))
    text_matched_cols = _match_columns_from_text(primary_text, col_dtypes)

    # Filter LLM target_cols/group_by against known schema when available to drop hallucinated cols
    if col_dtypes:
        target_cols = [c for c in target_cols if c in col_dtypes]
        if group_by and group_by not in col_dtypes:
            group_by = None

    for c in text_matched_cols:
        if c not in target_cols and c != group_by:
            target_cols.append(c)

    filters = _detect_filters(primary_lower, col_dtypes)
    is_time_query = any(kw in primary_lower for kw in _TIME_KEYWORDS)
    is_date_col = bool(group_by and any(hint in group_by.lower() for hint in _DATE_COL_HINTS))

    limit_match = re.search(r"\b(?:top|bottom|highest|lowest|first|last)\s+(\d+)\b", primary_lower)
    is_single_record_question = bool(
        re.search(
            r"\b(?:which|what|on\s+which)\s+(?:day|date|month|year|time|location|city|employee|person|worker|staff|record|row)\b",
            primary_lower,
        )
    )
    limit_val = (
        int(limit_match.group(1))
        if limit_match
        else (5 if is_single_record_question else (int(intent.get("limit") or 10) if not raw_prompt else 10))
    )

    # Detect explicit per-group / all-group phrase ("for each department", "of all cities", "per location", "by department")
    per_group_col: Optional[str] = None
    per_group_m = re.search(
        r"\b(?:for|in|across|of)\s+(?:each(?:\s+and\s+every)?|all|every)\s+([a-z_]+)|\b(?:per|by)\s+([a-z_]+)",
        primary_lower,
    )
    if per_group_m:
        raw_grp_word = (per_group_m.group(1) or per_group_m.group(2) or "").strip()
        matched_grp_cols = _match_columns_from_text(raw_grp_word, col_dtypes) if col_dtypes else []
        if matched_grp_cols:
            cand = matched_grp_cols[0]
            if not col_dtypes or not _is_numeric_dtype(col_dtypes.get(cand, "")):
                per_group_col = cand
        elif raw_grp_word in ("city", "cities", "region", "regions") and "location" in col_dtypes:
            per_group_col = "location"
        elif raw_grp_word in ("department", "city", "location", "gender", "designation", "job_level", "education_level", "employment_type", "weather_condition"):
            per_group_col = raw_grp_word

    filter_cols = {f["col"] for f in filters if f.get("op") in ("eq", "month", "year")}
    has_category_grouping = bool(
        per_group_col
        or re.search(r"\b(?:by|(?:each(?:\s+and\s+every)?|all|every))\s+(?:department|city|cities|location|locations|region|weather[_\s]condition|is[_\s]extreme[_\s]weather|gender|designation|job[_\s]level|education[_\s]level|employment[_\s]type|marital[_\s]status|attrition|remote[_\s]work)s?\b", primary_lower)
        or (group_by and group_by.lower() not in _RECORD_LABEL_COLS and group_by not in filter_cols and not is_date_col and not limit_match)
    )

    is_each_record_ranking = bool(
        per_group_col
        and re.search(r"\beach\b|\bper\b", primary_lower)
        and (limit_match or analysis_type in ("top_n", "ranking", "top", "sort") or "employee" in primary_lower)
        and bool(re.search(r"\b(?:top|bottom|first|last)\s+\d+\b|\bsort(?:ed|ing)?\b", primary_lower))
    )

    # Check if prompt asks "top N <category_col> by <metric>" (e.g. "top 3 departments by salary")
    category_after_limit = False
    if limit_match and per_group_col is None and col_dtypes:
        after_num = primary_lower[limit_match.end():].strip().split()[:2]
        after_cols = _match_columns_from_text(" ".join(after_num), col_dtypes)
        if after_cols and not _is_numeric_dtype(col_dtypes.get(after_cols[0], "")) and after_cols[0] not in _RECORD_LABEL_COLS:
            category_after_limit = True
            group_by = after_cols[0]

    has_record_noun = bool(re.search(r"\b(?:employees?|staff|workers?|people|person|records?|rows?)\b", primary_lower))

    # Case A: "list the departments", "show unique locations", "list all job levels" (no numeric metric requested)
    numeric_matched = [
        c for c in text_matched_cols
        if c not in _RECORD_LABEL_COLS and (not col_dtypes or _is_numeric_dtype(col_dtypes.get(c, "")))
    ]
    explicit_agg_words = bool(re.search(r"\b(average|avg|mean|highest|max|maximum|lowest|min|minimum|total|sum|count|how many|number of|top|bottom|sort|rank|correlation|trend)\b", primary_lower))
    if (
        not has_record_noun
        and not numeric_matched
        and not explicit_agg_words
        and not limit_match
        and not is_time_query
        and any(kw in primary_lower for kw in ("list", "show", "distinct", "unique", "all ", "what are"))
    ):
        non_num_cols = [c for c in text_matched_cols if c not in _RECORD_LABEL_COLS and (not col_dtypes or not _is_numeric_dtype(col_dtypes.get(c, "")))]
        cat_col = non_num_cols[0] if non_num_cols else (group_by if group_by and group_by not in _RECORD_LABEL_COLS else None)
        if cat_col:
            return "groupby_aggregate", {
                "group_col": cat_col,
                "value_col": cat_col,
                "agg": "count",
                "filters": filters,
            }

    is_filtered_record_list = bool(
        has_record_noun
        and any(kw in primary_lower for kw in ("list", "show", "find", "get", "display", "give me", "who ", "which "))
        and not has_category_grouping
        and not re.search(r"\b(average|avg|mean|total|sum|count|how many|number of|correlation|trend)\b", primary_lower)
    )
    if is_filtered_record_list and not limit_match:
        limit_val = 20

    is_ranking = (
        is_each_record_ranking
        or (
            not category_after_limit
            and not has_category_grouping
            and (
                analysis_type in ("top_n", "ranking", "top", "sort")
                or bool(re.search(r"\b(?:top|bottom|first|last)\s+\d+\b", primary_lower))
                or any(kw in primary_lower for kw in ("sort", "sorting", "sorted", "rank", "top ", "bottom "))
                or is_single_record_question
                or is_filtered_record_list
            )
        )
    )

    if is_ranking and not is_time_query:
        numeric_candidates = [
            c for c in (text_matched_cols + target_cols)
            if c not in _RECORD_LABEL_COLS and (not col_dtypes or _is_numeric_dtype(col_dtypes.get(c, "")))
        ]
        fallback_numeric = [
            c for c in target_cols
            if c != group_by
            and c != per_group_col
            and (not col_dtypes or _is_numeric_dtype(col_dtypes.get(c, "")))
        ]
        date_filter_cols = [f["col"] for f in filters if f.get("op") in ("month", "year")]
        explicit_numeric_metric = any(
            c for c in text_matched_cols
            if c not in _RECORD_LABEL_COLS
            and c != "promotion_count"
            and (not col_dtypes or _is_numeric_dtype(col_dtypes.get(c, "")))
        ) or bool(re.search(r"\b(highest|max|maximum|lowest|min|minimum|most|top|bottom|sort|rank|promotion[_\s]count)\b", primary_lower))

        if is_filtered_record_list and date_filter_cols and not explicit_numeric_metric:
            sort_col = date_filter_cols[0]
        else:
            sort_col = numeric_candidates[0] if numeric_candidates else (fallback_numeric[0] if fallback_numeric else None)

        explicit_id = "employee id" in primary_lower or "employee_id" in primary_lower
        prefers_date_label = bool(
            re.search(r"\b(?:on\s+which|which|what)\s+(?:day|date)\b|\bdate\b", primary_lower)
            and col_dtypes
            and "date" in col_dtypes
            and sort_col != "date"
        )
        eq_filter_cols = filter_cols
        prefers_employee_label = bool(
            (has_record_noun or explicit_id)
            and not explicit_id
            and not prefers_date_label
            and col_dtypes
            and "employee_name" in col_dtypes
            and sort_col != "employee_name"
            and per_group_col != "employee_name"
        )
        label_col = (
            "date"
            if prefers_date_label
            else (
                "employee_name"
                if prefers_employee_label
                else (
                    group_by
                    if (
                        group_by
                        and group_by != sort_col
                        and group_by != per_group_col
                        and group_by not in eq_filter_cols
                        and (not col_dtypes or not text_matched_cols or group_by in text_matched_cols)
                        and not (group_by == "employee_id" and not explicit_id)
                    )
                    else None
                )
            )
        )
        if not label_col and col_dtypes and "employee_name" in col_dtypes and not explicit_id and sort_col != "employee_name" and per_group_col != "employee_name":
            label_col = "employee_name"
        if not label_col:
            for c in text_matched_cols + target_cols:
                if (
                    c != sort_col
                    and c != per_group_col
                    and c not in eq_filter_cols
                    and (not col_dtypes or not _is_numeric_dtype(col_dtypes.get(c, "")))
                ):
                    label_col = c
                    break
        if not label_col and group_by and group_by != sort_col and group_by != per_group_col:
            label_col = group_by

        ascending = bool(
            re.search(r"\b(lowest|min|minimum|smallest|bottom|cheapest|youngest|asc|ascending)\b", primary_lower)
            and not re.search(r"\b(highest|max|maximum|largest|top|desc|descending)\b", primary_lower)
        )
        extra_cols = [c for c in text_matched_cols if c not in (label_col, sort_col, per_group_col)]
        params: Dict[str, Any] = {
            "sort_col": sort_col,
            "label_col": label_col,
            "ascending": ascending,
            "limit": max(1, min(limit_val, 100)),
            "extra_cols": extra_cols,
            "per_group_col": per_group_col,
        }
        if filters:
            params["filters"] = filters
        return "top_records", params

    if analysis_type == "timeseries" and not is_time_query and (has_category_grouping or (group_by and not is_date_col)):
        analysis_type = "groupby"
    elif is_time_query and analysis_type not in ("timeseries", "correlation"):
        analysis_type = "timeseries"
    elif analysis_type in ("summary", "top_n", "ranking") and (group_by or (has_category_grouping and not is_time_query)):
        analysis_type = "groupby"

    if analysis_type == "groupby" and not group_by:
        if per_group_col:
            group_by = per_group_col
        else:
            non_num_matched = [
                c for c in text_matched_cols
                if c not in filter_cols and (not col_dtypes or not _is_numeric_dtype(col_dtypes.get(c, "")))
            ]
            if non_num_matched:
                group_by = non_num_matched[0]

    metric_candidates = [
        c for c in (text_matched_cols + target_cols)
        if c != group_by and c not in _RECORD_LABEL_COLS and (not col_dtypes or _is_numeric_dtype(col_dtypes.get(c, "")))
    ]
    fallback_metrics = [c for c in target_cols if c != group_by] or target_cols
    value_col = metric_candidates[0] if metric_candidates else (fallback_metrics[0] if fallback_metrics else None)
    agg = _detect_agg(primary_lower, intent.get("agg"))

    if analysis_type == "groupby":
        params: Dict[str, Any] = {"group_col": group_by, "value_col": value_col, "agg": agg}
        if filters:
            params["filters"] = filters
        if category_after_limit:
            params["limit"] = max(1, min(limit_val, 100))
        return "groupby_aggregate", params
    if analysis_type == "timeseries":
        eq_filter_cols = {f["col"] for f in filters if f.get("op") == "eq"}
        ts_group_col = per_group_col or (group_by if (group_by and not is_date_col) else None)
        if ts_group_col in eq_filter_cols:
            ts_group_col = None
        date_col = group_by if is_date_col else None
        freq = "ME"
        if re.search(r"\b(yearly|annual|annually|per\s+year|by\s+year|each\s+year)\b", primary_lower):
            freq = "YE"
        elif re.search(r"\b(weekly|per\s+week|by\s+week|each\s+week)\b", primary_lower):
            freq = "W"
        elif re.search(r"\b(daily|per\s+day|by\s+day|each\s+day)\b", primary_lower):
            freq = "D"
        params = {"date_col": date_col, "value_col": value_col, "freq": freq}
        if ts_group_col and ts_group_col != date_col:
            params["group_col"] = ts_group_col
        if filters:
            params["filters"] = filters
        return "time_series", params
    if analysis_type == "correlation":
        return "correlation_matrix", {"filters": filters} if filters else {}
    return "summary", {"filters": filters} if filters else {}


def compact_datasets_meta(available_datasets: Any) -> str:
    """Format dataset metadata concisely to cut LLM prompt tokens and CPU latency."""
    if not isinstance(available_datasets, list) or not available_datasets:
        return "none"
    lines: List[str] = []
    for ds in available_datasets:
        if not isinstance(ds, dict) or not ds.get("name"):
            continue
        cols = []
        for c in (ds.get("columns") or []):
            if isinstance(c, dict) and c.get("name"):
                cols.append(f"{c['name']}({c.get('dtype', '')})")
            elif isinstance(c, str):
                cols.append(c)
        lines.append(f"- {ds['name']}: {', '.join(cols)}")
    return "\n".join(lines) if lines else str(available_datasets)


_WEATHER_DOMAIN_RE = re.compile(
    r"\b(?:weather|temperature|temps?|humidity|precipitation|rain|rainfall|wind|uv|pressure|dew[_\s]point|cloud|visibility|aqi|air[_\s]quality|sunny|cloudy|rainy|stormy|foggy|climate)\b"
)
_EMPLOYEE_DOMAIN_RE = re.compile(
    r"\b(?:employees?|staff|workers?|salary|salaries|bonus|income|department|designation|promotion|promoted|attrition|experience|overtime|satisfaction|attendance|manager|job[_\s]level|remote)\b"
)


def try_fast_intent(prompt: str, available_datasets: Any) -> Optional[Dict[str, Any]]:
    """
    Resolve unambiguous dataset + analytics intents locally in <1ms so CPU-bound
    Ollama does not stall straightforward queries. Returns None when ambiguous.
    """
    text = (prompt or "").strip()
    if len(text) < 3 or not isinstance(available_datasets, list) or not available_datasets:
        return None
    low = text.lower()
    if re.search(r"\b(?:it|its|that|this|those|these|same|them|they|there)\b", low):
        return None

    scores: List[Tuple[int, str, Dict[str, str]]] = []
    for ds in available_datasets:
        if not isinstance(ds, dict) or not ds.get("name"):
            continue
        ds_name = str(ds["name"])
        col_dtypes = _extract_columns_meta(available_datasets, ds_name)
        score = 0
        if re.search(rf"\b{re.escape(ds_name.lower())}\b", low):
            score += 10
        matched_cols = _match_columns_from_text(text, col_dtypes)
        score += len(matched_cols) * 3
        if "temperature" in col_dtypes and _WEATHER_DOMAIN_RE.search(low):
            score += 5
        if ("salary" in col_dtypes or "department" in col_dtypes) and _EMPLOYEE_DOMAIN_RE.search(low):
            score += 5
        if "location" in col_dtypes and "temperature" in col_dtypes and re.search(r"\bcities\b|\bcity\b", low) and not _EMPLOYEE_DOMAIN_RE.search(low):
            score += 3
        scores.append((score, ds_name, col_dtypes))

    if not scores:
        return None
    scores.sort(key=lambda item: item[0], reverse=True)
    best_score, best_ds, best_cols = scores[0]
    second_score = scores[1][0] if len(scores) > 1 else 0
    if best_score < 4 or (len(scores) > 1 and best_score - second_score < 2):
        return None

    matched = _match_columns_from_text(text, best_cols)
    num_matched = [c for c in matched if c not in _RECORD_LABEL_COLS and _is_numeric_dtype(best_cols.get(c, ""))]
    cat_matched = [c for c in matched if c not in _RECORD_LABEL_COLS and not _is_numeric_dtype(best_cols.get(c, ""))]

    is_corr = bool(re.search(r"\bcorrelat(?:ion|ions|e|ed)?\b|\bheatmap\b|\brelationship\b", low))
    is_time = any(kw in low for kw in _TIME_KEYWORDS)
    has_limit = bool(re.search(r"\b(?:top|bottom|highest|lowest|first|last)\s+(\d+)\b", low))
    is_record = bool(
        has_limit
        or re.search(r"\b(?:sort|sorting|sorted|rank)\b", low)
        or (
            re.search(r"\b(?:employees?|staff|workers?|people|person)\b", low)
            and any(kw in low for kw in ("list", "show", "find", "get", "display", "who ", "which "))
            and not re.search(r"\b(?:by|each|per)\s+[a-z_]+", low)
            and not re.search(r"\b(average|avg|mean|total|sum|count|how many|number of)\b", low)
        )
    )
    is_group = bool(
        re.search(r"\b(?:by|per|(?:for|in|across|of)\s+(?:each(?:\s+and\s+every)?|all|every))\s+[a-z_]+", low)
        or (not re.search(r"\b(?:employees?|staff|workers?)\b", low) and any(kw in low for kw in ("list", "show", "distinct", "unique")) and cat_matched and not num_matched)
    )
    is_summary = bool(re.search(r"\b(?:summarize|summary|describe|overview|stats|statistics)\b", low))

    if is_corr:
        analysis_type = "correlation"
    elif is_time:
        analysis_type = "timeseries"
    elif is_record and not is_group:
        analysis_type = "top_n"
    elif is_group:
        analysis_type = "groupby"
    elif is_summary:
        analysis_type = "summary"
    else:
        return None

    limit_m = re.search(r"\b(?:top|bottom|highest|lowest|first|last)\s+(\d+)\b", low)
    return {
        "goal": text,
        "dataset": best_ds,
        "analysis_type": analysis_type,
        "agg": _detect_agg(low, None),
        "limit": int(limit_m.group(1)) if limit_m else None,
        "target_columns": num_matched or matched[:2],
        "group_by": cat_matched[0] if cat_matched else None,
        "output_format": "narrative" if analysis_type == "summary" else "chart",
    }


class PlanningAgent(BaseAgent):
    name = "planning_agent"

    async def run(self, context: Dict[str, Any]) -> Dict[str, Any]:
        intent = dict(context["intent"])
        raw_prompt = str(context.get("prompt") or "").strip()
        if raw_prompt:
            intent["goal"] = raw_prompt
            context["intent"] = intent

        paradigm = context.get("processing_paradigm", "pandas")
        self.log(f"Building execution plan from intent (paradigm={paradigm})")

        steps: List[Dict[str, Any]] = [
            {
                "agent": "data",
                "action": "load_dataset",
                "params": {"dataset": intent.get("dataset"), "n_partitions": 4},
            }
        ]

        action, engine_params = _resolve_analysis(
            intent,
            raw_prompt,
            context.get("available_datasets"),
        )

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
