"""
Multi-turn conversational chat service with context retention, window
management/summarization, topic-shift detection, user/session isolation, and
integration with existing HPC/HTC agents and workflow pipelines.
"""
import re
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.agents.orchestrator import Orchestrator
from app.agents.react_agent import HPCReActAgent
from app.models.conversation import Conversation, ConversationMessage
from app.models.dataset import Dataset
from app.models.job import Job, JobArchitecture, ProcessingParadigm
from app.models.user import User
from app.services.dataset_service import ensure_default_datasets
from app.services.llm_service import llm_service
from app.services.scheduler_service import (
    calculate_amdahl_speedup,
    calculate_queue_wait_time,
)

MAX_RECENT_MESSAGES = 8
MAX_CONTEXT_CHARS = 5000

_REFERENCE_RE = re.compile(
    r"\b(it|its|this|that|those|them|they|above|previous|earlier|same|"
    r"first|second|third|last|former|latter|elaborate|more detail|in detail|"
    r"advantages|disadvantages|benefits|technologies|tools used|follow[\s-]?up)\b",
    re.IGNORECASE,
)

_PREVIOUS_RESULT_RE = re.compile(
    r"\b(previous result|last result|prior result|earlier result|above result|"
    r"show (?:me )?(?:the )?(?:previous|last|earlier) (?:result|output|report|chart)|"
    r"what (?:did|was) (?:the )?(?:previous|last) (?:job|analysis|workflow|result)|"
    r"what(?:'s| is)?\s+(?:the\s+)?(?:date|day|time|location|city|name|value|salary|temperature)|"
    r"which\s+(?:date|day|month|location|city|department|group|employee)|"
    r"highest|lowest|maximum|minimum|top|bottom|average|mean|summarize (?:that|it|the result|these)|"
    r"explain (?:that|it|these|the result|the chart|the report)|"
    r"among these|of these|in these|from this|from these|from the above|"
    r"ranked|rank\s*#?\d+|1st|2nd|3rd|\d+th|fourth|fifth)\b",
    re.IGNORECASE,
)

_NEW_WORKFLOW_VERBS_RE = re.compile(
    r"\b(analyze|analyse|compute|calculate|plot|chart|group\s*by|by department|by city|"
    r"trend|time\s*series|correlation|summary|summarize|aggregate|run|execute|re-run|rerun|"
    r"switch to|using spark|with spark|using mapreduce|with mapreduce|using pandas)\b",
    re.IGNORECASE,
)

_STOPWORDS = {
    "what", "is", "are", "was", "were", "the", "a", "an", "of", "for", "in", "on", "to",
    "and", "or", "with", "how", "why", "when", "where", "who", "which", "can", "you",
    "me", "tell", "explain", "describe", "show", "give", "about", "please", "do", "does",
    "used", "use", "using", "it", "its", "this", "that", "these", "those", "them", "they",
    "detail", "details", "first", "second", "third", "last", "previous", "above", "result",
}


class ConversationalChatService:
    """Manages multi-turn conversations, context retention, and agent routing."""

    # ------------------------------------------------------------------
    # Session CRUD (enforces per-user isolation)
    # ------------------------------------------------------------------

    def create_conversation(
        self, db: Session, user: User, title: Optional[str] = None
    ) -> Conversation:
        conv = Conversation(
            user_id=user.id,
            title=(title or "New Conversation").strip()[:255] or "New Conversation",
        )
        db.add(conv)
        db.commit()
        db.refresh(conv)
        return conv

    def list_conversations(self, db: Session, user: User) -> List[Dict[str, Any]]:
        rows = (
            db.query(Conversation)
            .filter(Conversation.user_id == user.id)
            .order_by(Conversation.updated_at.desc(), Conversation.id.desc())
            .all()
        )
        return [
            {
                "conversation_id": c.conversation_id,
                "title": c.title,
                "active_topic": c.active_topic,
                "message_count": len(c.messages),
                "created_at": c.created_at,
                "updated_at": c.updated_at,
            }
            for c in rows
        ]

    def get_owned_conversation(
        self, db: Session, user: User, conversation_id: str
    ) -> Conversation:
        conv = (
            db.query(Conversation)
            .filter(
                Conversation.conversation_id == conversation_id,
                Conversation.user_id == user.id,
            )
            .first()
        )
        if not conv:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation not found",
            )
        return conv

    def delete_conversation(
        self, db: Session, user: User, conversation_id: str
    ) -> None:
        conv = self.get_owned_conversation(db, user, conversation_id)
        db.delete(conv)
        db.commit()

    def _build_job_workflow_context(self, db: Session, job: Job) -> Tuple[Optional[str], Dict[str, Any]]:
        """Build retained workflow_context payload from a completed Job and its Result."""
        dataset_name: Optional[str] = None
        for log in job.logs:
            msg = log.message or ""
            if "Loading dataset:" in msg:
                dataset_name = msg.split("Loading dataset:", 1)[1].strip().split()[0].strip("'\"")
                break

        if not dataset_name and job.workflow and isinstance(job.workflow.definition, list):
            for step in job.workflow.definition:
                if isinstance(step, dict) and step.get("action") == "load_dataset":
                    dataset_name = (step.get("params") or {}).get("dataset")
                    if dataset_name:
                        break

        if not dataset_name and job.prompt:
            lower_prompt = job.prompt.lower()
            for ds in db.query(Dataset).all():
                if re.search(rf"\b{re.escape(ds.name.lower())}\b", lower_prompt):
                    dataset_name = ds.name
                    break
            if not dataset_name and any(k in lower_prompt for k in ("salary", "employee", "department", "bonus")):
                dataset_name = "employees"
            elif not dataset_name and any(k in lower_prompt for k in ("weather", "temperature", "city")):
                dataset_name = "weather"

        res = job.result
        chart_data = res.chart_data if res else None
        metrics = (
            res.metrics
            if res and res.metrics is not None
            else (chart_data.get("data") if isinstance(chart_data, dict) else None)
        )
        wf_ctx: Dict[str, Any] = {
            "source_job_id": job.id,
            "job_id": job.id,
            "job_status": job.status.value,
            "prompt": job.prompt,
            "dataset": dataset_name,
            "metrics": metrics,
            "chart_data": chart_data,
            "report_markdown": res.report_markdown if res else None,
            "engine_metadata": res.engine_metadata if res else None,
            "architecture": job.architecture.value,
            "processing_paradigm": job.processing_paradigm.value,
        }
        return dataset_name, wf_ctx

    def get_or_create_job_conversation(
        self, db: Session, user: User, job_id: int
    ) -> Conversation:
        """Return or initialize a persistent continuation Conversation tied to an owned job."""
        job = db.query(Job).filter(Job.id == job_id, Job.owner_id == user.id).first()
        if not job:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Job not found",
            )

        dataset_name, wf_ctx = self._build_job_workflow_context(db, job)

        existing = (
            db.query(Conversation)
            .filter(Conversation.user_id == user.id)
            .order_by(Conversation.updated_at.desc(), Conversation.id.desc())
            .all()
        )
        for conv in existing:
            cur_ctx = conv.workflow_context or {}
            if cur_ctx.get("source_job_id") == job.id:
                # Refresh context if job was restarted since the session was created
                if cur_ctx.get("job_id") == job.id and cur_ctx.get("report_markdown") != wf_ctx.get("report_markdown"):
                    conv.workflow_context = wf_ctx
                    db.commit()
                    db.refresh(conv)
                return conv

        prompt_preview = (job.prompt or f"Job #{job.id}").strip()
        title = f"Job Follow-up: {prompt_preview[:48]}"
        if len(prompt_preview) > 48:
            title += "..."

        conv = Conversation(
            user_id=user.id,
            title=title,
            active_topic=f"dataset:{dataset_name}" if dataset_name else f"job:{job.id}",
            workflow_context=wf_ctx,
        )
        db.add(conv)
        db.commit()
        db.refresh(conv)
        return conv

    # ------------------------------------------------------------------
    # Main Conversational Turn Entrypoint
    # ------------------------------------------------------------------

    async def handle_message(
        self,
        db: Session,
        user: User,
        *,
        message: str,
        conversation_id: Optional[str] = None,
        job_id: Optional[int] = None,
        architecture: JobArchitecture = JobArchitecture.MULTI_AGENT,
        processing_paradigm: ProcessingParadigm = ProcessingParadigm.PANDAS,
        run_workflow: Optional[bool] = None,
        language: str = "en-US",
        interaction_mode: str = "text_to_text",
    ) -> Dict[str, Any]:
        cleaned = message.strip()
        if not cleaned:
            raise HTTPException(status_code=400, detail="Message cannot be empty")

        if conversation_id:
            conv = self.get_owned_conversation(db, user, conversation_id)
        elif job_id is not None:
            conv = self.get_or_create_job_conversation(db, user, job_id)
        else:
            conv = self.create_conversation(db, user, title=self._derive_title(cleaned))

        # Load prior messages in strict chronological order before inserting new turn
        prior_messages = (
            db.query(ConversationMessage)
            .filter(ConversationMessage.conversation_pk == conv.id)
            .order_by(ConversationMessage.id.asc())
            .all()
        )

        # Auto-title if still default
        if not prior_messages and conv.title == "New Conversation":
            conv.title = self._derive_title(cleaned)

        # Context-window management: summarize older history if exceeding window
        recent_messages = await self._manage_context_window(db, conv, prior_messages)

        # Detect topic shift & classify intent/routing
        datasets = db.query(Dataset).all()
        if not datasets:
            ensure_default_datasets(db)
            datasets = db.query(Dataset).all()

        topic_shifted, new_topic = self._detect_topic_shift(cleaned, conv, prior_messages)
        if new_topic:
            conv.active_topic = new_topic

        mode = self._classify_mode(
            cleaned,
            conv=conv,
            datasets=datasets,
            explicit_workflow=run_workflow,
            topic_shifted=topic_shifted,
        )

        # Persist user message chronologically
        user_msg = ConversationMessage(
            conversation_pk=conv.id,
            role="user",
            content=cleaned,
            metadata_json={
                "mode": mode,
                "topic_shifted": topic_shifted,
                "language": language,
                "interaction_mode": interaction_mode,
            },
        )
        db.add(user_msg)
        db.flush()

        # Execute appropriate path while retaining context
        reused_previous_result = False
        assistant_meta: Dict[str, Any] = {
            "mode": mode,
            "topic_shifted": topic_shifted,
            "reused_previous_result": False,
            "language": language,
            "interaction_mode": interaction_mode,
        }

        if mode == "previous_result_followup":
            reused_previous_result = True
            assistant_meta["reused_previous_result"] = True
            assistant_text, extra_meta = await self._answer_previous_result_followup(
                cleaned, conv=conv, recent_messages=recent_messages, language=language, db=db
            )
            assistant_meta.update(extra_meta)
        elif mode == "dataset_workflow":
            assistant_text, extra_meta = await self._run_dataset_workflow_turn(
                db,
                user,
                conv=conv,
                user_message=cleaned,
                recent_messages=recent_messages,
                architecture=architecture,
                processing_paradigm=processing_paradigm,
            )
            assistant_meta.update(extra_meta)
        elif mode == "hpc_tool":
            assistant_text, extra_meta = await self._run_hpc_tool_turn(
                cleaned, conv=conv, recent_messages=recent_messages, user=user
            )
            assistant_meta.update(extra_meta)
        else:
            assistant_text, extra_meta = await self._answer_conversational_qa(
                cleaned,
                conv=conv,
                recent_messages=recent_messages,
                topic_shifted=topic_shifted,
                language=language,
            )
            assistant_meta.update(extra_meta)

        assistant_msg = ConversationMessage(
            conversation_pk=conv.id,
            role="assistant",
            content=assistant_text,
            metadata_json=assistant_meta,
        )
        db.add(assistant_msg)
        conv.updated_at = datetime.utcnow()
        db.commit()
        db.refresh(user_msg)
        db.refresh(assistant_msg)
        db.refresh(conv)

        return {
            "conversation_id": conv.conversation_id,
            "title": conv.title,
            "active_topic": conv.active_topic,
            "topic_shifted": topic_shifted,
            "reused_previous_result": reused_previous_result,
            "mode": mode,
            "user_message": user_msg,
            "assistant_message": assistant_msg,
            "workflow_context": conv.workflow_context,
            "summary": conv.summary,
        }

    # ------------------------------------------------------------------
    # Context-Window Management & Summarization
    # ------------------------------------------------------------------

    async def _manage_context_window(
        self,
        db: Session,
        conv: Conversation,
        prior_messages: List[ConversationMessage],
    ) -> List[ConversationMessage]:
        """Keep the most recent messages verbatim and summarize older overflow."""
        if not prior_messages:
            return []

        # Determine split point satisfying both message count and char budget
        keep_start = max(0, len(prior_messages) - MAX_RECENT_MESSAGES)
        char_total = 0
        bounded_start = len(prior_messages)
        for idx in range(len(prior_messages) - 1, keep_start - 1, -1):
            msg_len = len(prior_messages[idx].content or "")
            if char_total + msg_len > MAX_CONTEXT_CHARS and bounded_start < len(prior_messages) - 1:
                break
            char_total += msg_len
            bounded_start = idx

        already_summarized = min(conv.summarized_message_count or 0, bounded_start)
        if bounded_start > already_summarized:
            newly_aged = prior_messages[already_summarized:bounded_start]
            conv.summary = await self._summarize_messages(conv.summary, newly_aged)
            conv.summarized_message_count = bounded_start
            db.flush()

        return prior_messages[bounded_start:]

    async def _summarize_messages(
        self,
        existing_summary: Optional[str],
        messages_to_fold: List[ConversationMessage],
    ) -> str:
        """Condense older conversation turns into a compact running summary."""
        transcript = "\n".join(
            f"{m.role.upper()}: {m.content[:400]}" for m in messages_to_fold
        )
        prompt = (
            f"Existing summary:\n{existing_summary or 'None'}\n\n"
            f"New older turns to fold into the summary:\n{transcript}\n\n"
            "Write a concise 3-5 sentence factual summary preserving key entities, "
            "topics, datasets, metrics, and conclusions."
        )
        try:
            summary = await llm_service.generate(
                prompt,
                system="You summarize conversation history accurately and concisely.",
            )
            cleaned = (summary or "").strip()
            # Guard against OllamaService.generate's static offline boilerplate
            if cleaned and "Dataset processed successfully." not in cleaned:
                return cleaned[:1500]
        except Exception:
            pass

        # Deterministic extractive summary fallback
        highlights = []
        if existing_summary:
            highlights.append(existing_summary.strip())
        for m in messages_to_fold:
            snippet = m.content.strip().replace("\n", " ")[:140]
            highlights.append(f"{m.role}: {snippet}")
        combined = " | ".join(highlights)
        return combined[-1500:]

    # ------------------------------------------------------------------
    # Topic Shift Detection & Routing
    # ------------------------------------------------------------------

    @staticmethod
    def _extract_topic_terms(text: str) -> List[str]:
        tokens = re.findall(r"[a-zA-Z0-9_-]{3,}", text.lower())
        return [t for t in tokens if t not in _STOPWORDS]

    @staticmethod
    def _derive_title(text: str) -> str:
        clean = re.sub(r"\s+", " ", text).strip()
        return clean[:60] + ("..." if len(clean) > 60 else "")

    def _detect_topic_shift(
        self,
        user_message: str,
        conv: Conversation,
        prior_messages: List[ConversationMessage],
    ) -> Tuple[bool, str]:
        """Detect whether the user switched to an unrelated topic."""
        has_reference = bool(_REFERENCE_RE.search(user_message))
        terms = self._extract_topic_terms(user_message)
        candidate_topic = " ".join(terms[:5]) if terms else (conv.active_topic or "general")

        if not prior_messages or not conv.active_topic:
            return False, candidate_topic

        if has_reference:
            # Explicit contextual follow-up keeps the active topic unless switching dataset
            return False, conv.active_topic

        prev_terms = set(self._extract_topic_terms(conv.active_topic))
        for m in prior_messages[-4:]:
            prev_terms.update(self._extract_topic_terms(m.content))

        new_terms = set(terms)
        if not new_terms:
            return False, conv.active_topic

        overlap = prev_terms.intersection(new_terms)
        # No lexical overlap and no anaphoric reference -> topic changed
        if not overlap and len(new_terms) >= 1:
            return True, candidate_topic

        return False, conv.active_topic

    def _classify_mode(
        self,
        user_message: str,
        *,
        conv: Conversation,
        datasets: List[Dataset],
        explicit_workflow: Optional[bool],
        topic_shifted: bool,
    ) -> str:
        lower = user_message.lower()
        wf_ctx = conv.workflow_context or {}
        has_prev_workflow = bool(wf_ctx.get("metrics") or wf_ctx.get("report_markdown"))
        dataset_names = [d.name.lower() for d in datasets]
        mentions_dataset = any(re.search(rf"\b{re.escape(name)}\b", lower) for name in dataset_names)

        if explicit_workflow is True:
            return "dataset_workflow"

        # 1. Check actionable HPC scheduler / theory tool requests
        is_conceptual_question = bool(
            re.match(r"^\s*(what\s+is|what\s+are|explain|define|describe|advantages|benefits)\b", lower)
        )
        hpc_action_terms = (
            "sbatch", "squeue", "sacct", "condor_submit", "condor_q", "condor_status",
            "submit a slurm", "submit slurm", "submit htcondor", "submit a htcondor",
            "slurm queue", "htcondor queue", "amdahl", "speedup", "queue wait",
            "translate to slurm", "translate to htcondor", "translate to sql",
        )
        is_hpc_followup = bool(
            wf_ctx.get("last_hpc_tool")
            and not topic_shifted
            and re.search(r"\b(cores|processors|parallel|arrival|service|servers|what about \d+|try \d+)\b", lower)
        )
        if (not is_conceptual_question and any(t in lower for t in hpc_action_terms)) or is_hpc_followup:
            return "hpc_tool"

        # 2. Check reuse of previous workflow result BEFORE triggering a fresh execution
        refers_to_retained = bool(
            re.search(
                r"\b(among these|of these|in these|from this|from these|from the above|"
                r"among them|of them|in them|previous|prior|earlier|last result|above|"
                r"ranked|1st|2nd|3rd|\d+th|fourth|fifth)\b|#\d+",
                lower,
            )
        )
        wants_fresh_computation = bool(
            re.search(
                r"\b(using\s+(?:spark|mapreduce|pandas)|correlation|time\s*series|"
                r"re-run|rerun|recompute|re-calculate)\b",
                lower,
            )
            or (
                not refers_to_retained
                and re.search(r"\b(by\s+\w+|(?:top|bottom)\s+\d+|sort\s+by)\b", lower)
            )
        )
        if has_prev_workflow and (_PREVIOUS_RESULT_RE.search(lower) or refers_to_retained) and not mentions_dataset:
            if not wants_fresh_computation:
                return "previous_result_followup"

        if explicit_workflow is False:
            return "conversational_qa"

        # 3. Check dataset workflow execution (mentions a dataset or dataset column with analysis verbs)
        known_col_terms = set()
        for ds in datasets:
            for col in (ds.columns or []):
                cname = col.get("name") if isinstance(col, dict) else str(col)
                if cname:
                    known_col_terms.add(cname.lower())
                    known_col_terms.add(cname.lower().replace("_", " "))
        mentions_schema_col = any(re.search(rf"\b{re.escape(c)}s?\b", lower) for c in known_col_terms if len(c) >= 3)
        has_analysis_phrase = bool(
            _NEW_WORKFLOW_VERBS_RE.search(lower)
            or re.search(
                r"\b((?:top|bottom|first|last)\s+\d+|(?:for|in|of)\s+each(?:\s+and\s+every)?\s+\w+|"
                r"(?:list|show)\s+(?:all\s+|the\s+)?\w+|sort(?:ed|ing)?\s+(?:by|based on)|"
                r"highest|lowest|maximum|minimum|average|avg|mean|total|count)\b",
                lower,
            )
        )
        if (mentions_dataset or (mentions_schema_col and has_analysis_phrase)) and (has_analysis_phrase or not is_conceptual_question):
            return "dataset_workflow"

        if has_prev_workflow and (not topic_shifted or wf_ctx.get("source_job_id")) and re.search(
            r"\b(group\s+(?:it|that|this)?\s*by|using\s+(?:spark|mapreduce|pandas)|"
            r"with\s+(?:spark|mapreduce|pandas)|run\s+(?:it|that|the same)|re-run|rerun|"
            r"correlation for (?:it|that)|trend for (?:it|that)|(?:top|bottom)\s+\d+|"
            r"sort(?:ed|ing)?\s+(?:by|based on)|(?:average|highest|lowest|total|count)\s+\w+\s+(?:by|of each|per)|"
            r"(?:for|in)\s+each(?:\s+and\s+every)?\s+\w+|"
            r"(?:list|show)\s+(?:all\s+|the\s+)?(?:departments|locations|cities|designations|job[\s_]levels|employees|genders))\b",
            lower,
        ):
            return "dataset_workflow"

        # 4. General multi-turn conversational Q&A
        return "conversational_qa"

    # ------------------------------------------------------------------
    # Handlers per Mode
    # ------------------------------------------------------------------

    def _build_llm_messages(
        self,
        user_message: str,
        conv: Conversation,
        recent_messages: List[ConversationMessage],
    ) -> List[Dict[str, str]]:
        messages = [{"role": m.role, "content": m.content} for m in recent_messages]
        messages.append({"role": "user", "content": user_message})
        return messages

    @staticmethod
    def _compute_retained_result_facts(metrics: Any) -> Dict[str, Any]:
        """Extract exact numbered rows and min/max/mean/rank facts for LLM grounding."""
        if not isinstance(metrics, list) or not metrics:
            return {}
        sample_rows = [r for r in metrics[:25] if isinstance(r, dict)]
        if not sample_rows:
            return {}

        keys = list(sample_rows[0].keys())
        label_col = keys[0]
        val_col = next(
            (k for k in keys[1:] if isinstance(sample_rows[0].get(k), (int, float))),
            keys[1] if len(keys) > 1 else keys[0],
        )

        numbered_lines: List[str] = []
        numeric_entries: List[Tuple[int, Any, float]] = []
        for idx, row in enumerate(sample_rows, start=1):
            kv = ", ".join(f"{k}={v}" for k, v in row.items())
            numbered_lines.append(f"{idx}. {kv}")
            val = row.get(val_col)
            if isinstance(val, (int, float)):
                numeric_entries.append((idx, row.get(label_col), float(val)))

        facts: Dict[str, Any] = {
            "total_rows": len(metrics),
            "label_col": label_col,
            "val_col": val_col,
            "numbered_rows": numbered_lines,
        }
        if numeric_entries:
            hi = max(numeric_entries, key=lambda x: x[2])
            lo = min(numeric_entries, key=lambda x: x[2])
            avg = round(sum(x[2] for x in numeric_entries) / len(numeric_entries), 3)
            facts["max_entry"] = {"rank": hi[0], "label": hi[1], "value": hi[2]}
            facts["min_entry"] = {"rank": lo[0], "label": lo[1], "value": lo[2]}
            facts["mean_value"] = avg
        return facts

    def _format_workflow_context_note(self, wf_ctx: Optional[Dict[str, Any]]) -> str:
        if not wf_ctx:
            return "None"
        parts = []
        if wf_ctx.get("dataset"):
            parts.append(f"dataset={wf_ctx['dataset']}")
        if wf_ctx.get("job_id"):
            parts.append(f"job_id={wf_ctx['job_id']}")
        if wf_ctx.get("architecture"):
            parts.append(f"architecture={wf_ctx['architecture']}")
        if wf_ctx.get("processing_paradigm"):
            parts.append(f"paradigm={wf_ctx['processing_paradigm']}")
        if wf_ctx.get("prompt"):
            parts.append(f"original_prompt={wf_ctx['prompt']}")
        if wf_ctx.get("intent"):
            parts.append(f"intent={wf_ctx['intent']}")
        metrics = wf_ctx.get("metrics")
        if metrics is not None:
            facts = self._compute_retained_result_facts(metrics)
            if facts:
                fact_bits = [f"total_rows={facts['total_rows']}"]
                if "max_entry" in facts:
                    fact_bits.append(f"highest={facts['max_entry']}")
                if "min_entry" in facts:
                    fact_bits.append(f"lowest={facts['min_entry']}")
                if "mean_value" in facts:
                    fact_bits.append(f"mean={facts['mean_value']}")
                rows_block = "\n".join(facts["numbered_rows"])[:4500]
                parts.append(f"summary_facts=({', '.join(fact_bits)})")
                parts.append(f"numbered_rows:\n{rows_block}")
            else:
                parts.append(f"metrics={str(metrics)[:2500]}")
        if wf_ctx.get("report_markdown"):
            parts.append(f"report={wf_ctx['report_markdown'][:1200]}")
        if wf_ctx.get("last_hpc_tool"):
            parts.append(f"last_hpc_tool={str(wf_ctx['last_hpc_tool'])[:500]}")
        return "; ".join(parts)

    async def _answer_conversational_qa(
        self,
        user_message: str,
        *,
        conv: Conversation,
        recent_messages: List[ConversationMessage],
        topic_shifted: bool,
        language: str = "en-US",
    ) -> Tuple[str, Dict[str, Any]]:
        wf_note = ""
        if conv.workflow_context and (not topic_shifted or conv.workflow_context.get("source_job_id")):
            wf_note = f"\nRecent HPC/HTC workflow context: {self._format_workflow_context_note(conv.workflow_context)}"

        summary_note = (
            f"\nEarlier conversation summary: {conv.summary}"
            if conv.summary and not topic_shifted
            else ""
        )
        topic_note = (
            f"\nNote: The user just switched to a new topic ('{conv.active_topic}'). Focus cleanly on the new topic without mixing unrelated prior topics."
            if topic_shifted
            else f"\nActive topic: {conv.active_topic or 'general'}"
        )
        lang_note = (
            f"\nResponse language: Reply naturally in the user's selected language ({language}), preserving technical terms and numbers accurately."
            if language and not language.lower().startswith("en")
            else ""
        )

        system_prompt = (
            "You are the conversational AI assistant for the HPC/HTC AI Workflow Management Platform. "
            "Maintain continuity across turns, resolve contextual references ('it', 'this', 'that', "
            "'first application', 'previous result', etc.) accurately using the conversation history, "
            "and give clear, concise, technically accurate answers. Never invent dates/names or turn row counts (like 10000) into 'day 10000'."
            f"{topic_note}{summary_note}{wf_note}{lang_note}"
        )
        messages = self._build_llm_messages(user_message, conv, recent_messages)

        try:
            reply = await llm_service.chat(messages, system=system_prompt)
            if reply:
                return reply, {"llm_source": "llm"}
        except Exception:
            pass

        return self._offline_conversational_fallback(
            user_message, conv=conv, recent_messages=recent_messages, topic_shifted=topic_shifted
        ), {"llm_source": "offline_fallback"}

    async def _answer_previous_result_followup(
        self,
        user_message: str,
        *,
        conv: Conversation,
        recent_messages: List[ConversationMessage],
        language: str = "en-US",
        db: Optional[Session] = None,
    ) -> Tuple[str, Dict[str, Any]]:
        wf_ctx = conv.workflow_context or {}
        lang_note = (
            f"\nResponse language: Reply in {language}."
            if language and not language.lower().startswith("en")
            else ""
        )
        system_prompt = (
            "You are answering a follow-up question about a previously executed HPC/HTC workflow result. "
            "Do NOT claim you re-executed the job. Use ONLY exact names, ranks, dates, and numbers from the retained rows and summary_facts below—never guess or invent values (never treat row_count like 10000 as a day/date).\n"
            f"Retained workflow context: {self._format_workflow_context_note(wf_ctx)}{lang_note}"
        )
        messages = self._build_llm_messages(user_message, conv, recent_messages)

        meta: Dict[str, Any] = {
            "job_id": wf_ctx.get("job_id"),
            "dataset": wf_ctx.get("dataset"),
            "chart_data": wf_ctx.get("chart_data"),
            "metrics": wf_ctx.get("metrics"),
        }

        try:
            direct = self._try_deterministic_followup_answer(user_message, wf_ctx)
            if direct is not None:
                direct_text, sliced_chart = direct
                if sliced_chart is not None:
                    meta["chart_data"] = sliced_chart
                meta["llm_source"] = "deterministic_metrics"
                return direct_text, meta

            # If retained output is a summary dict (or lacks the asked row-level field like date/location/name),
            # verify directly against the source CSV dataset so follow-ups never hallucinate stale report text.
            if db is not None:
                ds_lookup = self._try_dataset_lookup_for_followup(db, user_message, wf_ctx)
                if ds_lookup is not None:
                    lookup_text, lookup_chart = ds_lookup
                    if lookup_chart is not None:
                        meta["chart_data"] = lookup_chart
                    meta["llm_source"] = "dataset_lookup"
                    return lookup_text, meta

            reply = await llm_service.chat(messages, system=system_prompt)
            if reply:
                meta["llm_source"] = "llm"
                return reply, meta
        except Exception:
            pass

        meta["llm_source"] = "offline_fallback"
        return self._offline_previous_result_answer(user_message, wf_ctx), meta

    async def _run_dataset_workflow_turn(
        self,
        db: Session,
        user: User,
        *,
        conv: Conversation,
        user_message: str,
        recent_messages: List[ConversationMessage],
        architecture: JobArchitecture,
        processing_paradigm: ProcessingParadigm,
    ) -> Tuple[str, Dict[str, Any]]:
        wf_ctx = conv.workflow_context or {}
        ref_line = (
            f"Previous analysis (resolve pronouns like 'it'/'that'/'same'): {wf_ctx.get('prompt') or wf_ctx.get('intent')}\n"
            if _REFERENCE_RE.search(user_message) and (wf_ctx.get("prompt") or wf_ctx.get("intent"))
            else ""
        )
        conv_ctx_text = (
            f"Active topic: {conv.active_topic or 'data_analysis'}\n"
            f"Active dataset (use only if the user's request omits the dataset name): {wf_ctx.get('dataset') or 'unknown'}\n"
            f"{ref_line}"
            "Focus strictly on the user's current request above."
        )

        job = Job(
            owner_id=user.id,
            prompt=user_message,
            architecture=architecture,
            processing_paradigm=processing_paradigm,
        )
        db.add(job)
        db.commit()
        db.refresh(job)

        orchestrator = Orchestrator(db=db, job=job)
        context = await orchestrator.run_prompt_pipeline(
            user_message,
            conversation_context=conv_ctx_text,
        )
        db.refresh(job)

        intent = context.get("intent") or {}
        result_obj = job.result
        metrics = (
            result_obj.metrics
            if result_obj and result_obj.metrics is not None
            else context.get("analytics_result")
        )
        chart_data = result_obj.chart_data if result_obj else context.get("chart_data")
        report_markdown = result_obj.report_markdown if result_obj else context.get("report_markdown")
        engine_metadata = result_obj.engine_metadata if result_obj else context.get("engine_metadata")

        prev_source_job_id = (conv.workflow_context or {}).get("source_job_id")
        dataset_name = intent.get("dataset") or context.get("dataset_name")
        new_wf_ctx = {
            "source_job_id": prev_source_job_id,
            "job_id": job.id,
            "job_status": job.status.value,
            "dataset": dataset_name,
            "intent": intent,
            "plan": context.get("plan"),
            "metrics": metrics,
            "chart_data": chart_data,
            "report_markdown": report_markdown,
            "engine_metadata": engine_metadata,
            "architecture": architecture.value,
            "processing_paradigm": processing_paradigm.value,
        }
        conv.workflow_context = new_wf_ctx
        if dataset_name:
            conv.active_topic = f"dataset:{dataset_name}"

        if report_markdown:
            reply_text = (
                f"{report_markdown}\n\n"
                f"**Dataset:** `{dataset_name}` | **Engine:** `{processing_paradigm.value}` | **Job:** `#{job.id}`"
            )
        elif isinstance(metrics, list) and metrics:
            preview_rows = "\n".join(f"- {r}" for r in metrics[:8])
            reply_text = f"Computed **{len(metrics)}** records on `{dataset_name}`:\n\n{preview_rows}"
        elif isinstance(metrics, dict) and metrics:
            reply_text = f"Completed analysis on `{dataset_name}` (**Rows:** {metrics.get('row_count', 'N/A')})."
        else:
            reply_text = f"Completed workflow analysis on '{dataset_name}'."

        return reply_text, {
            "job_id": job.id,
            "dataset": dataset_name,
            "metrics": metrics,
            "chart_data": chart_data,
            "engine_metadata": engine_metadata,
            "architecture": architecture.value,
            "processing_paradigm": processing_paradigm.value,
        }

    async def _run_hpc_tool_turn(
        self,
        user_message: str,
        *,
        conv: Conversation,
        recent_messages: List[ConversationMessage],
        user: User,
    ) -> Tuple[str, Dict[str, Any]]:
        lower = user_message.lower()
        wf_ctx = dict(conv.workflow_context or {})
        last_hpc = wf_ctx.get("last_hpc_tool") or {}

        # Handle Amdahl follow-up (e.g. "what about 64 cores?") retaining prior parallel_fraction
        cores_match = re.search(r"(\d+)\s*(?:cores|processors|cpus)", lower)
        p_match = re.search(r"(?:parallel(?:_fraction)?|p)\s*(?:=|of)?\s*(0?\.\d+|1\.0|1)", lower)
        if "amdahl" in lower or "speedup" in lower or (last_hpc.get("tool") == "amdahl" and cores_match):
            p = float(p_match.group(1)) if p_match else float(last_hpc.get("parallel_fraction", 0.9))
            n = int(cores_match.group(1)) if cores_match else int(last_hpc.get("num_processors", 16))
            res = calculate_amdahl_speedup(p, n)
            wf_ctx["last_hpc_tool"] = {"tool": "amdahl", "parallel_fraction": p, "num_processors": n, "result": res}
            conv.workflow_context = wf_ctx
            text = (
                f"**Amdahl's Law Speedup** (retaining `parallel_fraction={p}`, `num_processors={n}`):\n"
                f"- **Speedup:** {res['speedup']}x\n"
                f"- **Max Theoretical Speedup:** {res['max_theoretical_speedup']}x\n"
                f"- **Parallel Efficiency:** {res['parallel_efficiency']}"
            )
            return text, {"hpc_tool": "amdahl", "hpc_result": res}

        # Handle queueing follow-up
        if "queue wait" in lower or "arrival" in lower or (last_hpc.get("tool") == "queueing" and re.search(r"\d+", lower)):
            lam_m = re.search(r"arrival(?:\s*rate)?\s*(?:=|of)?\s*(\d+(?:\.\d+)?)", lower)
            mu_m = re.search(r"service(?:\s*rate)?\s*(?:=|of)?\s*(\d+(?:\.\d+)?)", lower)
            srv_m = re.search(r"(\d+)\s*servers?", lower)
            lam = float(lam_m.group(1)) if lam_m else float(last_hpc.get("arrival_rate", 2.0))
            mu = float(mu_m.group(1)) if mu_m else float(last_hpc.get("service_rate", 3.0))
            servers = int(srv_m.group(1)) if srv_m else int(last_hpc.get("num_servers", 1))
            res = calculate_queue_wait_time(lam, mu, servers)
            wf_ctx["last_hpc_tool"] = {
                "tool": "queueing",
                "arrival_rate": lam,
                "service_rate": mu,
                "num_servers": servers,
                "result": res,
            }
            conv.workflow_context = wf_ctx
            if not res.get("stable"):
                return f"Queue is unstable (`rho={res.get('traffic_intensity_rho')}`): {res.get('message')}", {
                    "hpc_tool": "queueing",
                    "hpc_result": res,
                }
            text = (
                f"**Queueing Model Result** (`arrival_rate={lam}`, `service_rate={mu}`, `servers={servers}`):\n"
                f"- **Expected Wait Time:** {res['expected_queue_wait_time_sec']}s\n"
                f"- **Traffic Intensity (rho):** {res['traffic_intensity_rho']}"
            )
            return text, {"hpc_tool": "queueing", "hpc_result": res}

        # Default: route through existing HPCReActAgent
        agent = HPCReActAgent()
        result_ctx = await agent.run({"prompt": user_message, "user": user.email})
        react_history = result_ctx.get("react_history", [])
        action = react_history[0]["action"] if react_history else "react_agent"
        wf_ctx["last_hpc_tool"] = {"tool": action, "result": result_ctx.get("final_answer")}
        conv.workflow_context = wf_ctx
        return result_ctx.get("report_markdown") or result_ctx.get("final_answer", ""), {
            "hpc_tool": action,
            "react_history": react_history,
        }

    # ------------------------------------------------------------------
    # Context-Aware Offline Fallbacks (used only when LLM is unreachable)
    # ------------------------------------------------------------------

    def _try_deterministic_followup_answer(
        self, user_message: str, wf_ctx: Dict[str, Any]
    ) -> Optional[Tuple[str, Optional[Dict[str, Any]]]]:
        """Answer exact rank, slice, min/max, mean, and count questions directly from retained rows."""
        dataset = wf_ctx.get("dataset", "the dataset")
        job_id = wf_ctx.get("job_id")
        metrics = wf_ctx.get("metrics")
        if not isinstance(metrics, list) or not metrics:
            return None

        lower = user_message.lower()
        facts = self._compute_retained_result_facts(metrics)
        if not facts:
            return None

        def _fmt_row(r: Dict[str, Any]) -> str:
            parts = []
            for k, v in r.items():
                if isinstance(v, (int, float)) and any(tok in k.lower() for tok in ("salary", "bonus", "income")):
                    parts.append(f"{k}: **${v:,.2f}**")
                else:
                    parts.append(f"{k}: **{v}**")
            return ", ".join(parts)

        # 1. Exact rank / ordinal lookup (e.g. "Who is ranked 3rd?", "#5")
        rank_m = re.search(
            r"(?:#|rank(?:ed)?\s*#?)(\d+)\b|\b(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th|sixth|6th|seventh|7th|eighth|8th|ninth|9th|tenth|10th)\b",
            lower,
        )
        ordinal_map = {
            "first": 1, "1st": 1, "second": 2, "2nd": 2, "third": 3, "3rd": 3,
            "fourth": 4, "4th": 4, "fifth": 5, "5th": 5, "sixth": 6, "6th": 6,
            "seventh": 7, "7th": 7, "eighth": 8, "8th": 8, "ninth": 9, "9th": 9,
            "tenth": 10, "10th": 10,
        }
        is_slice_req = bool(re.search(r"\b(?:top|bottom|first|only)\s+\d+\b", lower))
        if rank_m and not is_slice_req:
            idx = int(rank_m.group(1)) if rank_m.group(1) else ordinal_map.get(rank_m.group(2), 0)
            if 1 <= idx <= len(metrics) and isinstance(metrics[idx - 1], dict):
                return f"From Job #{job_id} (`{dataset}`), rank **#{idx}** is {_fmt_row(metrics[idx - 1])}.", None

        # 2. Exact top/first N slice from retained list (e.g. "List only top 5 from this")
        slice_m = re.search(r"\b(?:only\s+|first\s+|top\s+)(\d+)\b", lower)
        is_stat_or_lookup = bool(
            re.search(r"\b(lowest|minimum|min|smallest|highest|maximum|max|largest|average|mean|what is|which)\b", lower)
        )
        if (
            slice_m
            and not is_stat_or_lookup
            and any(kw in lower for kw in ("from this", "from these", "among these", "of these", "only", "first"))
        ):
            n_slice = max(1, min(int(slice_m.group(1)), len(metrics)))
            sliced_rows = metrics[:n_slice]
            lines = [f"{i}. {_fmt_row(r)}" for i, r in enumerate(sliced_rows, start=1)]
            orig_chart = wf_ctx.get("chart_data")
            sliced_chart = (
                {"type": orig_chart.get("type", "bar"), "data": sliced_rows}
                if isinstance(orig_chart, dict)
                else None
            )
            return f"### Top {n_slice} Results from Job #{job_id} (`{dataset}`)\n\n" + "\n".join(lines), sliced_chart

        # 3. Exact min / max / mean over retained rows (unless user asked to "explain"/"summarize")
        is_open_summary = bool(re.search(r"\b(explain|summarize|why|interpret|takeaways|insights)\b", lower))
        if not is_open_summary:
            if facts.get("min_entry") and re.search(r"\b(lowest|minimum|min|smallest)\b", lower):
                lo = facts["min_entry"]
                row = metrics[lo["rank"] - 1]
                return f"From Job #{job_id} (`{dataset}`), the lowest `{facts['val_col']}` is at rank **#{lo['rank']}**: {_fmt_row(row)}.", None
            if facts.get("max_entry") and re.search(r"\b(highest|maximum|max|largest)\b", lower):
                hi = facts["max_entry"]
                row = metrics[hi["rank"] - 1]
                return f"From Job #{job_id} (`{dataset}`), the highest `{facts['val_col']}` is at rank **#{hi['rank']}**: {_fmt_row(row)}.", None
            if "mean_value" in facts and re.search(r"\b(average|mean)\b", lower):
                return (
                    f"Across all {facts['total_rows']} retained `{dataset}` rows from Job #{job_id}, "
                    f"the average `{facts['val_col']}` is **{facts['mean_value']:,.3f}**.",
                    None,
                )

        return None

    def _try_dataset_lookup_for_followup(
        self, db: Session, user_message: str, wf_ctx: Dict[str, Any]
    ) -> Optional[Tuple[str, Optional[Dict[str, Any]]]]:
        """Resolve exact row-level answers from the job's CSV when retained summary lacks that column."""
        dataset_name = wf_ctx.get("dataset")
        if not dataset_name:
            return None

        lower = user_message.lower()
        asks_row_detail = bool(
            re.search(
                r"\b(?:what(?:'s| is)?\s+(?:the\s+)?(?:date|day|time|location|city|name)|"
                r"which\s+(?:date|day|month|location|city|employee|person)|on\s+which\s+(?:day|date))\b",
                lower,
            )
        )
        if not asks_row_detail:
            return None

        # Only invoke CSV lookup if retained rows don't already contain the asked column
        metrics = wf_ctx.get("metrics")
        if isinstance(metrics, list) and metrics and isinstance(metrics[0], dict):
            existing_keys = {k.lower() for k in metrics[0].keys()}
            if ("date" in lower or "day" in lower) and "date" in existing_keys:
                return None
            if ("location" in lower or "city" in lower) and ({"location", "city"} & existing_keys):
                return None

        ds = db.query(Dataset).filter(Dataset.name == dataset_name).first()
        if not ds:
            return None

        from app.agents.planning_agent import _resolve_analysis
        from app.agents.reporting_agent import ReportingAgent
        from app.services import analytics_service
        from app.services.dataset_service import load_dataset_df

        df = load_dataset_df(ds).dropna(how="all")
        combined_prompt = f"{wf_ctx.get('prompt') or ''} {user_message}".strip()
        avail = [{"name": ds.name, "columns": ds.columns}]
        action, params = _resolve_analysis(
            {"dataset": ds.name, "analysis_type": "top_n"},
            raw_prompt=combined_prompt,
            available_datasets=avail,
        )

        if action != "top_records":
            # Default to sorting by primary metric from combined prompt
            sort_col = "temperature" if "temperature" in df.columns else (
                "salary" if "salary" in df.columns else None
            )
            label_col = "date" if ("date" in lower or "day" in lower) and "date" in df.columns else None
            ascending = bool(re.search(r"\b(lowest|min|minimum|coldest)\b", combined_prompt.lower()))
            rows = analytics_service.top_records(
                df, sort_col=sort_col, label_col=label_col, ascending=ascending, limit=5
            )
        else:
            rows = analytics_service.top_records(
                df,
                sort_col=params.get("sort_col"),
                label_col=params.get("label_col"),
                ascending=bool(params.get("ascending", False)),
                limit=int(params.get("limit", 5)),
                extra_cols=params.get("extra_cols"),
                filters=params.get("filters"),
            )

        if not rows:
            return None

        top = rows[0]
        detail_bits = ", ".join(f"{k}: **{v}**" for k, v in top.items())
        formatted_list = ReportingAgent._format_ranked_report(combined_prompt, rows)
        answer = (
            f"From `{ds.name}` (`{len(df)}` records), the exact top match is {detail_bits}.\n\n"
            f"{formatted_list}"
        )
        return answer, {"type": "bar", "data": rows}

    def _offline_previous_result_answer(
        self, user_message: str, wf_ctx: Dict[str, Any]
    ) -> str:
        dataset = wf_ctx.get("dataset", "the dataset")
        job_id = wf_ctx.get("job_id")
        metrics = wf_ctx.get("metrics")
        report = wf_ctx.get("report_markdown")

        direct = self._try_deterministic_followup_answer(user_message, wf_ctx)
        if direct is not None:
            return direct[0]

        if isinstance(metrics, list) and metrics:
            rows_preview = "\n".join(f"- {row}" for row in metrics[:8])
            return (
                f"Here is the retained result from your previous `{dataset}` workflow (Job #{job_id}):\n\n"
                f"{rows_preview}"
            )

        if report:
            return f"From your previous `{dataset}` analysis (Job #{job_id}):\n\n{report}"
        return f"Previous workflow context (Job #{job_id}, dataset `{dataset}`): {metrics}"

    def _offline_conversational_fallback(
        self,
        user_message: str,
        *,
        conv: Conversation,
        recent_messages: List[ConversationMessage],
        topic_shifted: bool,
    ) -> str:
        lower = user_message.lower()
        history_text = " ".join(m.content for m in recent_messages[-6:]).lower()

        # Resolve ordinal / anaphoric references against the last assistant message
        last_assistant = next(
            (m.content for m in reversed(recent_messages) if m.role == "assistant"),
            "",
        )

        # Weather forecasting follow-ups
        if ("first application" in lower or "weather forecasting" in lower) and (
            "weather forecasting" in last_assistant.lower() or "hpc" in history_text
        ):
            return (
                "Weather forecasting uses High Performance Computing (HPC) to ingest vast amounts of "
                "atmospheric, satellite, and sensor data and run coupled numerical simulations over 3D "
                "global grids to predict temperature, precipitation, storms, and climate patterns."
            )

        if (
            ("technologies" in lower or "tools" in lower)
            and ("weather" in last_assistant.lower() or "weather" in history_text)
            and not topic_shifted
        ):
            return (
                "For HPC-based weather forecasting, systems commonly use parallel computing (MPI and OpenMP), "
                "Numerical Weather Prediction (NWP) models, GPU acceleration, Slurm batch scheduling, and "
                "large-scale parallel data processing pipelines."
            )

        if ("applications" in lower or "uses" in lower or "used for" in lower) and (
            "hpc" in history_text or "high performance computing" in last_assistant.lower()
        ):
            return (
                "Key applications of HPC include:\n"
                "1. Weather forecasting and climate modeling\n"
                "2. Scientific and physics simulations\n"
                "3. Medical research and genomics\n"
                "4. Large-scale AI and machine learning model training"
            )

        if ("advantages" in lower or "benefits" in lower) and not topic_shifted:
            topic = conv.active_topic or "this approach"
            return (
                f"Key advantages related to **{topic}** include faster time-to-insight through parallel "
                "execution, higher throughput on large datasets or parameter sweeps, and scalable resource "
                "utilization across CPU/GPU cluster nodes."
            )

        if "what is hpc" in lower or "high performance computing" in lower:
            return (
                "HPC stands for High Performance Computing. It combines multiple tightly coupled processors, "
                "GPUs, and high-speed interconnects to solve complex computational problems much faster than "
                "a single workstation."
            )

        if "what is htc" in lower or "high throughput computing" in lower:
            return (
                "HTC stands for High Throughput Computing. It focuses on executing large numbers of "
                "independent tasks (such as parameter sweeps via HTCondor or MapReduce/Spark jobs) "
                "reliably over long periods."
            )

        if conv.workflow_context and _REFERENCE_RE.search(lower) and not topic_shifted:
            return self._offline_previous_result_answer(user_message, conv.workflow_context)

        context_hint = f" (continuing topic: `{conv.active_topic}`)" if conv.active_topic and not topic_shifted else ""
        return (
            f"Acknowledged{context_hint}: {user_message}. "
            "Note: Local Ollama is currently offline, so this response used context-aware fallback mode. "
            "Start Ollama (`ollama serve`) or configure `LLM_PROVIDER=openai` for full generative answers."
        )


chat_service = ConversationalChatService()
