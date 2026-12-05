from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import settings
from app.core.database import SessionLocal, init_db
from app.services.dataset_service import ensure_default_datasets
from app.services.workflow_service import recover_orphaned_jobs

app = FastAPI(title=settings.APP_NAME)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix=settings.API_V1_PREFIX)


@app.on_event("startup")
def on_startup():
    init_db()
    db = SessionLocal()
    try:
        recover_orphaned_jobs(db)
        ensure_default_datasets(db)
    finally:
        db.close()


@app.get("/")
def root():
    return {"name": settings.APP_NAME, "status": "ok", "llm_provider": settings.LLM_PROVIDER}


@app.get("/health")
def health():
    return {"status": "ok"}
