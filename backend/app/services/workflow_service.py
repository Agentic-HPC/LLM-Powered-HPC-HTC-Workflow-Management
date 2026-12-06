import asyncio
from typing import Any, Dict, List

from sqlalchemy.orm import Session

from app.agents.intent_agent import IntentAgent
from app.agents.orchestrator import Orchestrator
from app.agents.planning_agent import PlanningAgent
from app.core.database import SessionLocal
from app.models.dataset import Dataset
from app.models.job import Job
from app.models.workflow import Workflow


async def parse_prompt_to_workflow(db: Session, prompt: str) -> Dict[str, Any]:
    """Runs Intent + Planning agents standalone (no execution) so the user
    can preview/edit the plan in Prompt Studio before saving it as a Workflow."""
    datasets = db.query(Dataset).all()
    context: Dict[str, Any] = {
        "prompt": prompt,
        "available_datasets": [{"name": d.name, "columns": d.columns} for d in datasets],
    }
    context = await IntentAgent().run(context)
    context = await PlanningAgent().run(context)
    return {
        "intent": context["intent"],
        "plan": context["plan"],
    }


def _run_job_sync(job_id: int, prompt: str = None, workflow_definition: List[Dict[str, Any]] = None):
    """Runs in a background thread with its own DB session (SQLAlchemy
    sessions aren't thread-safe to share across the request/background boundary)."""
    db = SessionLocal()
    try:
        job = db.query(Job).filter(Job.id == job_id).first()
        if job is None:
            return
        orchestrator = Orchestrator(db=db, job=job)
        if workflow_definition is not None:
            asyncio.run(orchestrator.run_workflow_pipeline(workflow_definition, original_prompt=prompt))
        else:
            asyncio.run(orchestrator.run_prompt_pipeline(prompt))
    finally:
        db.close()


def dispatch_job(background_tasks, job: Job, workflow: Workflow = None, prompt: str = None) -> None:
    """Queue the job to run via FastAPI BackgroundTasks (swap for Celery/RQ
    + Redis in production - REDIS_URL is already wired up in config.py)."""
    if workflow is not None:
        background_tasks.add_task(_run_job_sync, job.id, prompt, workflow.definition)
    else:
        background_tasks.add_task(_run_job_sync, job.id, prompt, None)


def recover_orphaned_jobs(db: Session) -> int:
    """
    On server boot, find any jobs left in RUNNING or PENDING state
    due to a previous server shutdown or crash.
    Mark them as FAILED so they can be reviewed and restarted with one click.
    Also releases any busy simulated cluster nodes back to idle.
    """
    from datetime import datetime
    from app.models.cluster_node import ClusterNode
    from app.models.job import Job, JobStatus
    from app.services import cluster_service

    orphaned = db.query(Job).filter(
        Job.status.in_([JobStatus.RUNNING, JobStatus.PENDING])
    ).all()

    for job in orphaned:
        job.status = JobStatus.FAILED
        job.error_message = "Server restarted while job was running. Click Restart to retry."
        job.finished_at = datetime.utcnow()
        if job.node_id:
            node = db.query(ClusterNode).filter(ClusterNode.id == job.node_id).first()
            if node:
                cluster_service.mark_node_idle(db, node)
            job.node_id = None

    # Free any cluster nodes that were left marked as busy
    busy_nodes = db.query(ClusterNode).filter(ClusterNode.status == "busy").all()
    for n in busy_nodes:
        cluster_service.mark_node_idle(db, n)

    db.commit()
    return len(orphaned)
