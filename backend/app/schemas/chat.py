from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field

from app.models.job import JobArchitecture, ProcessingParadigm


class ConversationCreate(BaseModel):
    title: Optional[str] = Field(default=None, max_length=255)
    job_id: Optional[int] = None


class ChatMessageIn(BaseModel):
    conversation_id: Optional[str] = Field(default=None, max_length=64)
    job_id: Optional[int] = None
    message: str = Field(..., min_length=1, max_length=8000)
    architecture: JobArchitecture = JobArchitecture.MULTI_AGENT
    processing_paradigm: ProcessingParadigm = ProcessingParadigm.PANDAS
    run_workflow: Optional[bool] = None
    language: str = Field(default="en-US", max_length=32)
    interaction_mode: str = Field(default="text_to_text", max_length=32)


class ChatMessageOut(BaseModel):
    id: int
    role: str
    content: str
    metadata_json: Optional[Dict[str, Any]] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class ConversationSummaryOut(BaseModel):
    conversation_id: str
    title: str
    active_topic: Optional[str] = None
    message_count: int = 0
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ConversationDetailOut(ConversationSummaryOut):
    summary: Optional[str] = None
    workflow_context: Optional[Dict[str, Any]] = None
    messages: List[ChatMessageOut] = []


class ChatTurnOut(BaseModel):
    conversation_id: str
    title: str
    active_topic: Optional[str] = None
    topic_shifted: bool = False
    reused_previous_result: bool = False
    mode: str
    user_message: ChatMessageOut
    assistant_message: ChatMessageOut
    workflow_context: Optional[Dict[str, Any]] = None
    summary: Optional[str] = None
