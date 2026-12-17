from typing import List

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.chat import (
    ChatMessageIn,
    ChatTurnOut,
    ConversationCreate,
    ConversationDetailOut,
    ConversationSummaryOut,
)
from app.services.chat_service import chat_service

router = APIRouter(prefix="/chat", tags=["chat"])


@router.post("/sessions", response_model=ConversationSummaryOut, status_code=status.HTTP_201_CREATED)
def create_session(
    data: ConversationCreate = ConversationCreate(),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Create a new isolated conversational chat session with a unique conversation_id."""
    if data.job_id is not None:
        conv = chat_service.get_or_create_job_conversation(db, user, data.job_id)
    else:
        conv = chat_service.create_conversation(db, user, title=data.title)
    return {
        "conversation_id": conv.conversation_id,
        "title": conv.title,
        "active_topic": conv.active_topic,
        "message_count": len(conv.messages),
        "created_at": conv.created_at,
        "updated_at": conv.updated_at,
    }


@router.post("/jobs/{job_id}/session", response_model=ConversationDetailOut)
def get_or_create_job_session(
    job_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Get or create a persistent continuation chat session anchored to a specific completed job."""
    conv = chat_service.get_or_create_job_conversation(db, user, job_id)
    return {
        "conversation_id": conv.conversation_id,
        "title": conv.title,
        "active_topic": conv.active_topic,
        "message_count": len(conv.messages),
        "created_at": conv.created_at,
        "updated_at": conv.updated_at,
        "summary": conv.summary,
        "workflow_context": conv.workflow_context,
        "messages": conv.messages,
    }


@router.get("/sessions", response_model=List[ConversationSummaryOut])
def list_sessions(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """List all chat sessions belonging to the authenticated user."""
    return chat_service.list_conversations(db, user)


@router.get("/sessions/{conversation_id}", response_model=ConversationDetailOut)
def get_session(
    conversation_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Retrieve chronological message history and retained context for a session."""
    conv = chat_service.get_owned_conversation(db, user, conversation_id)
    return {
        "conversation_id": conv.conversation_id,
        "title": conv.title,
        "active_topic": conv.active_topic,
        "message_count": len(conv.messages),
        "created_at": conv.created_at,
        "updated_at": conv.updated_at,
        "summary": conv.summary,
        "workflow_context": conv.workflow_context,
        "messages": conv.messages,
    }


@router.delete("/sessions/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_session(
    conversation_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Delete a chat session and all its messages for the authenticated user."""
    chat_service.delete_conversation(db, user, conversation_id)


@router.post("/messages", response_model=ChatTurnOut)
async def send_message(
    data: ChatMessageIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Send a conversational turn; creates a session if conversation_id is omitted."""
    return await chat_service.handle_message(
        db,
        user,
        message=data.message,
        conversation_id=data.conversation_id,
        job_id=data.job_id,
        architecture=data.architecture,
        processing_paradigm=data.processing_paradigm,
        run_workflow=data.run_workflow,
        language=data.language,
        interaction_mode=data.interaction_mode,
    )
