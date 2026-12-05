from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.workflow import PromptParseRequest
from app.services.llm_service import llm_service
from app.services.workflow_service import parse_prompt_to_workflow

router = APIRouter(prefix="/prompts", tags=["prompts"])


@router.post("/parse")
async def parse_prompt(
    data: PromptParseRequest,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Run Intent + Planning agents on a raw prompt and return the proposed
    plan for the user to review/edit before saving it as a Workflow."""
    return await parse_prompt_to_workflow(db, data.prompt)


@router.get("/llm-health")
async def llm_health():
    """Check whether the configured LLM provider (Ollama by default) is reachable."""
    return await llm_service.health_check()
