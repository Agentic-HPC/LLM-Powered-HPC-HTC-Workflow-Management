"""
SQLAlchemy engine, session factory, and declarative base.
"""
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

from app.core.config import settings

connect_args = {}
if settings.DATABASE_URL.startswith("sqlite"):
    connect_args = {"check_same_thread": False}

engine = create_engine(settings.DATABASE_URL, connect_args=connect_args, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def get_db():
    """FastAPI dependency that yields a database session and closes it after use."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def ensure_schema_migrations():
    """Ensure existing tables have any recently added columns (e.g. jobs.prompt in SQLite)."""
    import re
    from sqlalchemy import inspect, text
    inspector = inspect(engine)
    if "jobs" in inspector.get_table_names():
        columns = [c["name"] for c in inspector.get_columns("jobs")]
        if "prompt" not in columns:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE jobs ADD COLUMN prompt TEXT;"))

        # Backfill prompt for legacy jobs if null
        db = SessionLocal()
        try:
            from app.models.job import Job
            from app.models.job_log import JobLog
            unpopulated = db.query(Job).filter(Job.prompt.is_(None)).all()
            for j in unpopulated:
                if j.workflow and j.workflow.original_prompt:
                    j.prompt = j.workflow.original_prompt
                else:
                    intent_log = (
                        db.query(JobLog)
                        .filter(JobLog.job_id == j.id, JobLog.agent_name == "intent_agent")
                        .order_by(JobLog.id.asc())
                        .first()
                    )
                    if intent_log and "Parsing intent from prompt: '" in intent_log.message:
                        m = re.search(r"Parsing intent from prompt:\s*'([^']+)'", intent_log.message)
                        if m:
                            j.prompt = m.group(1)
            db.commit()
        finally:
            db.close()


def init_db():
    """Create all tables. Used for local/dev bootstrapping and tests."""
    import app.models  # noqa: F401 ensures all models are registered on Base
    Base.metadata.create_all(bind=engine)
    ensure_schema_migrations()
