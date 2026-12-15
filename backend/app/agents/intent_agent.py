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
from app.services.llm_service import llm_service

SYSTEM_PROMPT = """You are the IntentAgent in a data-analysis pipeline.
Given a user's natural language request and a list of available datasets
(with their columns), extract structured intent as JSON with this shape:

{
  "goal": "<one sentence description of what the user wants>",
  "dataset": "<name of the most relevant dataset>",
  "analysis_type": "<one of: groupby, timeseries, correlation, summary, forecast>",
  "target_columns": ["<numeric metric column names first>"],
  "group_by": "<category or date column name to group by, or null>",
  "output_format": "<one of: chart, table, narrative>"
}

Rules:
- Use "groupby" when aggregating a metric by a category (e.g. "by department", "each city"); set group_by to that category column.
- Use "timeseries" only for trends over time (monthly/daily/yearly/over time); set group_by to the date column.
- Use "correlation" for relationships between numeric columns.
- Use "summary" only for general overviews without grouping.
"""


class IntentAgent(BaseAgent):
    name = "intent_agent"

    async def run(self, context: Dict[str, Any]) -> Dict[str, Any]:
        prompt = context["prompt"]
        datasets_meta = context.get("available_datasets", [])
        conv_ctx = context.get("conversation_context")

        self.log(f"Parsing intent from prompt: {prompt!r}")

        ctx_block = (
            f"\nConversation context (use to resolve references like 'it', 'that', 'same dataset'):\n{conv_ctx}\n"
            if conv_ctx
            else ""
        )
        user_prompt = (
            f"User request: {prompt}\n"
            f"{ctx_block}\n"
            f"Available datasets: {datasets_meta}\n\n"
            "Return ONLY the JSON object described in the system prompt."
        )
        intent = await llm_service.generate_json(user_prompt, system=SYSTEM_PROMPT)

        self.log(f"Extracted intent: {intent}")
        context["intent"] = intent
        return context
