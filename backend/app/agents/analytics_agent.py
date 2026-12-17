"""
AnalyticsAgent: runs the numerical/statistical work (summary stats,
group-by aggregation, time series resampling, correlation matrices) on the
DataFrame produced by DataAgent, using app.services.analytics_service.
"""
from typing import Any, Dict

from app.agents.base_agent import BaseAgent
from app.services import analytics_service


class AnalyticsAgent(BaseAgent):
    name = "analytics_agent"

    async def run(self, context: Dict[str, Any]) -> Dict[str, Any]:
        step = context["current_step"]
        action = step["action"]
        params = step["params"]
        df = context["dataframe"]

        self.log(f"Running analytics action: {action} with params {params}")

        filters = params.get("filters")
        if action == "summary":
            result = analytics_service.describe_dataframe(df, filters=filters)
        elif action == "groupby_aggregate":
            result = analytics_service.groupby_aggregate(
                df,
                params["group_col"],
                params["value_col"],
                agg=params.get("agg", "mean"),
                limit=params.get("limit"),
                filters=filters,
            )
        elif action == "top_records":
            if filters:
                context["total_matched_rows"] = len(analytics_service.apply_filters(df, filters))
            result = analytics_service.top_records(
                df,
                sort_col=params.get("sort_col"),
                label_col=params.get("label_col"),
                ascending=bool(params.get("ascending", False)),
                limit=int(params.get("limit", 10)),
                extra_cols=params.get("extra_cols"),
                per_group_col=params.get("per_group_col"),
                filters=filters,
            )
            context["per_group_col"] = params.get("per_group_col")
        elif action == "time_series":
            result = analytics_service.time_series(
                df,
                params.get("date_col"),
                params.get("value_col"),
                freq=params.get("freq", "ME"),
                group_col=params.get("group_col"),
                filters=filters,
            )
            context["ts_group_col"] = params.get("group_col")
            context["ts_value_col"] = params.get("value_col")
        elif action == "correlation_matrix":
            result = analytics_service.correlation_matrix(df, filters=filters)
        else:
            raise ValueError(f"Unknown analytics action: {action}")

        self.log("Analytics step complete")
        context["analytics_result"] = result
        context["analytics_action"] = action
        return context
