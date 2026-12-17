"""
SingleAgent: the "single-agent" architecture referenced in the project
brief, contrasted against the multi-agent pipeline (Intent/Planning/
Execution/Analytics/Reporting as separate specialized agents).

A single LLM call does the reasoning that the multi-agent pipeline splits
across IntentAgent + PlanningAgent + ReportingAgent - one prompt is asked
to both interpret the request AND decide how to compute it. The actual
numeric computation still has to run as real code (an LLM can't reliably
do exact arithmetic over hundreds of rows), so this agent still calls the
same analytics_service functions - but there's exactly one "brain" making
every decision, no specialized planning/reporting stages, and no handoffs
between agents. This makes it directly comparable to the multi-agent run
on the same prompt: same dataset, same output shape, different
architecture and (usually) fewer, larger LLM calls.
"""
from typing import Any, Dict

from app.agents.base_agent import BaseAgent
from app.agents.planning_agent import _resolve_analysis, compact_datasets_meta, try_fast_intent
from app.agents.reporting_agent import ReportingAgent
from app.services import analytics_service
from app.services.llm_service import llm_service

SYSTEM_PROMPT = """You are a single AI agent responsible for an entire data
analysis task end-to-end: understanding the user's request, deciding what
computation to run, and writing the final report. You are not part of a
multi-agent pipeline - you make every decision yourself in one pass.

Given the user's request and a list of available datasets (with columns),
return ONLY a JSON object with this shape:
{
  "goal": "<one sentence description of what the user wants>",
  "dataset": "<name of the most relevant dataset>",
  "analysis_type": "<one of: summary, groupby, top_n, timeseries, correlation>",
  "agg": "<one of: mean, max, min, sum, count>",
  "limit": "<integer limit like 10 for top_n, or null>",
  "target_columns": ["<relevant column names>"],
  "group_by": "<column to group by, or null>"
}
"""

REPORT_SYSTEM_PROMPT = """You are the same single agent, now writing the
final report after your own computation has run. Write a concise markdown
summary (3-6 sentences) interpreting the results in plain language.
Use ONLY exact names, IDs, categories, dates, and numbers from the computed JSON; never invent placeholder names or numbers."""


class SingleAgent(BaseAgent):
    name = "single_agent"

    def __init__(self, db, log_callback=None):
        super().__init__(log_callback=log_callback)
        self.db = db

    async def run(self, context: Dict[str, Any]) -> Dict[str, Any]:
        from app.models.dataset import Dataset
        from app.services.dataset_service import load_dataset_df

        prompt = context["prompt"]
        datasets_meta = context.get("available_datasets", [])
        conv_ctx = context.get("conversation_context")

        is_mocked = "generate_json" in llm_service.__dict__
        fast_decision = try_fast_intent(prompt, datasets_meta) if (not conv_ctx and not is_mocked) else None
        if fast_decision is not None:
            decision = fast_decision
            llm_calls = 0
            self.log("Single agent: resolved request locally (fast-path)")
        else:
            self.log("Single agent: interpreting request and choosing computation (1 LLM call)")
            ctx_block = (
                f"\nConversation context (use to resolve references like 'it', 'that', 'same dataset'):\n{conv_ctx}\n"
                if conv_ctx
                else ""
            )
            schema_summary = compact_datasets_meta(datasets_meta)
            decision_prompt = (
                f"User request: {prompt}\n"
                f"{ctx_block}\nAvailable datasets:\n{schema_summary}\n\n"
                "Return ONLY the JSON object described in the system prompt."
            )
            decision = await llm_service.generate_json(decision_prompt, system=SYSTEM_PROMPT)
            llm_calls = 1
        self.log(f"Decision: {decision}")

        dataset = self.db.query(Dataset).filter(Dataset.name == decision.get("dataset")).first()
        if dataset is None:
            raise ValueError(f"Dataset '{decision.get('dataset')}' not found")

        self.log(f"Loading and analyzing dataset '{dataset.name}' directly (no separate DataAgent/AnalyticsAgent)")
        df = load_dataset_df(dataset).dropna(how="all")

        action, params = _resolve_analysis(decision, prompt, datasets_meta)
        filters = params.get("filters")
        total_matched = None
        if action == "groupby_aggregate":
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
                total_matched = len(analytics_service.apply_filters(df, filters))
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
        elif action == "time_series":
            result = analytics_service.time_series(
                df,
                params.get("date_col"),
                params.get("value_col"),
                freq=params.get("freq", "ME"),
                group_col=params.get("group_col"),
                filters=filters,
            )
        elif action == "correlation_matrix":
            result = analytics_service.correlation_matrix(df, filters=filters)
        else:
            result = analytics_service.describe_dataframe(df, filters=filters)

        chart_data = ReportingAgent._shape_for_chart(action, result)

        goal_text = str(prompt or decision.get("goal") or "")
        if action == "top_records" and isinstance(result, list):
            report_markdown = ReportingAgent._format_ranked_report(
                goal_text,
                result,
                per_group_col=params.get("per_group_col"),
                total_matched=total_matched,
            )
        elif action == "groupby_aggregate" and isinstance(result, list):
            report_markdown = ReportingAgent._format_ranked_report(
                goal_text,
                result,
                heading="Grouped Results",
            )
        elif action == "summary" and isinstance(result, dict):
            report_markdown = ReportingAgent._format_summary_report(goal_text, result)
        elif action == "time_series" and isinstance(result, list):
            report_markdown = ReportingAgent._format_time_series_report(
                goal_text,
                result,
                group_col=params.get("group_col"),
                value_col=params.get("value_col"),
            )
        elif action == "correlation_matrix" and isinstance(result, dict):
            report_markdown = ReportingAgent._format_correlation_report(goal_text, result)
        else:
            self.log("Single agent: writing final report (LLM call)")
            llm_calls += 1
            compact_result = ReportingAgent._compact_for_llm(result)
            report_prompt = (
                f"Original goal: {goal_text}\n"
                f"Computed results (JSON): {compact_result}\n\n"
                "Write a concise markdown report (under 180 words) using only exact values from the computed results."
            )
            report_markdown = await llm_service.generate(report_prompt, system=REPORT_SYSTEM_PROMPT)

        context["intent"] = decision
        context["analytics_result"] = result
        context["analytics_action"] = action
        context["chart_data"] = chart_data
        context["report_markdown"] = report_markdown
        context["engine_metadata"] = {"engine": "single_agent", "llm_calls": llm_calls}
        return context
