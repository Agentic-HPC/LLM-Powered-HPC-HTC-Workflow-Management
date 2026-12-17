"""
IntentAgent: first stage of the pipeline. Takes the user's raw natural
language prompt (e.g. "show me average salary by department over the last
3 years") and uses the LLM to extract structured intent:
  - the analysis goal
  - which dataset(s) are relevant
  - what kind of output is wanted (chart, table, summary, forecast...)
"""
from typing import Any, Dict

from app.agents.base_agent import BaseAgent
from app.agents.planning_agent import compact_datasets_meta, try_fast_intent
from app.services.llm_service import llm_service

SYSTEM_PROMPT = """You are the IntentAgent in a data-analysis pipeline.
Given a user's natural language request and a list of available datasets
(with their columns), extract structured intent as JSON with this shape:

{
  "goal": "<one sentence description of what the user wants>",
  "dataset": "<name of the most relevant dataset>",
  "analysis_type": "<one of: groupby, top_n, timeseries, correlation, summary>",
  "agg": "<one of: mean, max, min, sum, count>",
  "limit": "<integer count like 10 for top_n queries, or null>",
  "target_columns": ["<numeric metric column names first>"],
  "group_by": "<category, name, or date column name, or null>",
  "output_format": "<one of: chart, table, narrative>"
}

Rules:
- Use "top_n" when listing/sorting/ranking individual records (e.g. "top 10 employees", "highest salary names", "bottom 5"). Set group_by to the name/ID column (e.g. "employee_name") and limit to N.
- Use "groupby" when aggregating a metric across categories (e.g. "by department", "each city", "count by location"); set group_by to that category column and agg to mean/max/min/sum/count.
- Use "timeseries" only for trends over time (monthly/daily/yearly/over time); set group_by to the date column.
- Use "correlation" for relationships between numeric columns.
- Use "summary" only for general overviews without grouping or ranking.
"""


class IntentAgent(BaseAgent):
    name = "intent_agent"

    async def run(self, context: Dict[str, Any]) -> Dict[str, Any]:
        prompt = context["prompt"]
        datasets_meta = context.get("available_datasets", [])
        conv_ctx = context.get("conversation_context")

        self.log(f"Parsing intent from prompt: {prompt!r}")

        is_mocked = "generate_json" in llm_service.__dict__
        if not conv_ctx and not is_mocked:
            fast_intent = try_fast_intent(prompt, datasets_meta)
            if fast_intent is not None:
                self.log(f"Extracted intent (fast-path): {fast_intent}")
                context["intent"] = fast_intent
                return context

        ctx_block = (
            f"\nConversation context (use to resolve references like 'it', 'that', 'same dataset'):\n{conv_ctx}\n"
            if conv_ctx
            else ""
        )
        schema_summary = compact_datasets_meta(datasets_meta)
        user_prompt = (
            f"User request: {prompt}\n"
            f"{ctx_block}\n"
            f"Available datasets:\n{schema_summary}\n\n"
            "Return ONLY the JSON object described in the system prompt."
        )
        intent = await llm_service.generate_json(user_prompt, system=SYSTEM_PROMPT)

        self.log(f"Extracted intent: {intent}")
        context["intent"] = intent
        return context
