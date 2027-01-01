# HPC/HTC AI Platform

A prompt-driven, multi-agent data analysis platform. Type a request in plain
English (*"show me average salary by department"*), and a pipeline of LLM-
powered agents — **Intent → Planning → Execution (Data → Analytics) →
Reporting** — turns it into a real analysis: loads the right dataset,
computes the right statistics, and writes a plain-language report with a
chart. All LLM calls run through a **local Ollama model** by default, so the
whole platform works with no API key and no cloud cost.

Beyond the core "prompt → analysis" flow, the platform also **simulates**
several HPC/HTC and Big-Data concepts — a compute cluster with resource
tracking, single-agent vs. multi-agent architecture comparison, and
MapReduce/Spark-style distributed execution — so those concepts can be
demonstrated and compared without needing real cluster hardware.

---

## Table of contents

- [Why this project exists](#why-this-project-exists)
- [Architecture](#architecture)
- [Request lifecycle, step by step](#request-lifecycle-step-by-step)
- [HPC/HTC simulation features](#hpchtc-simulation-features)
- [Data model](#data-model)
- [API reference](#api-reference)
- [Project layout](#project-layout)
- [Run it](#run-it)
- [Configuration reference](#configuration-reference)
- [Switching to OpenAI instead of Ollama](#switching-to-openai-instead-of-ollama)
- [Running tests](#running-tests)
- [Notes on the background job runner](#notes-on-the-background-job-runner)
- [Design notes & honest limitations](#design-notes--honest-limitations)

---

## Why this project exists

The project brief called for a platform that demonstrates HPC/HTC concepts —
job submission, cluster resource tracking, CPU/GPU/hybrid execution,
single-agent vs. multi-agent architectures, and Big-Data processing
paradigms (MapReduce/Spark) — driven by an LLM front-end, without requiring
an actual HPC cluster, Hadoop install, or Spark cluster. This platform
answers that brief by:

1. Building a genuine, working multi-agent LLM pipeline for natural-language
   data analysis (this part is real — it loads real CSVs, runs real pandas
   computations, and writes real LLM-generated reports).
2. Layering a **simulated** cluster, resource-usage tracker, and
   MapReduce/Spark execution model on top, so those HPC/HTC concepts have a
   concrete, visualizable, comparable implementation in the platform — while
   being explicit that the "cluster" and "distributed execution" are local
   simulations for demonstration and comparison, not a real Slurm/Hadoop/
   Spark deployment.

---

## Architecture

```
Prompt Studio (Next.js) ──▶ FastAPI ──▶ Orchestrator
                                          │
                    ┌─────────────────────┼───────────────────────┐
                    ▼                     ▼                       ▼
              IntentAgent          PlanningAgent            ExecutionAgent
           (LLM: parse intent)   (build step plan)      (routes each step to:)
                                                           ├─ DataAgent
                                                           └─ AnalyticsAgent
                                                              (or MapReduceAgent
                                                               / SparkAgent)
                                                                 │
                                                                 ▼
                                                          ReportingAgent
                                                        (LLM: write report)
```

Every agent lives in `backend/app/agents/` and inherits from
`BaseAgent` (`agents/base_agent.py`), which defines a single contract:

```python
async def run(self, context: dict) -> dict
```

A shared `context` dict flows through the whole pipeline — each agent reads
what it needs from `context` and writes its output back into it under its
own key (`intent`, `plan`, `dataframe`, `analytics_result`, `report_markdown`,
...). This is a classic "blackboard" pipeline pattern: agents don't call each
other directly, they only read/write a shared piece of state, which is what
makes it possible to swap in `SingleAgent` or the MapReduce/Spark agents
without touching the other stages.

Every agent also takes a `log_callback(agent_name, message)` from the
orchestrator, so agents can stream human-readable progress lines without
knowing anything about the database or job model — the orchestrator is the
only thing that persists those lines (as `JobLog` rows) and the frontend
polls them to show a live log on the job detail page.

All LLM calls go through **`app/services/llm_service.py`**, a
provider-agnostic facade. Agents only ever call
`llm_service.generate(...)` / `llm_service.generate_json(...)` — they never
know or care whether a request is served by a local Ollama model
(`app/services/ollama_service.py`, the default) or OpenAI's API. Switching
providers is a single environment variable (`LLM_PROVIDER`), with zero code
changes to any agent.

---

## Request lifecycle, step by step

This is what actually happens between a user typing a prompt in **Prompt
Studio** and seeing a finished report, for the default **multi-agent /
pandas** configuration:

1. **Frontend → API.** The Prompt Studio page (`frontend/src/app/prompt-
   studio/page.tsx`) POSTs the prompt (plus chosen architecture/paradigm) to
   `POST /jobs`.
2. **Job created.** `jobs.py` creates a `Job` row (`status=pending`) and
   hands off to `workflow_service.dispatch_job`, which schedules the run as
   a FastAPI `BackgroundTask` and returns immediately — the frontend gets a
   `job_id` right away and starts polling `GET /jobs/{id}`.
3. **Orchestrator starts.** `Orchestrator.run_prompt_pipeline(prompt)`
   marks the job `running`, then calls `cluster_service.pick_node()` to
   "assign" the job to an idle simulated cluster node (preferring a
   GPU-capable node if the paradigm is `mapreduce`/`spark`).
4. **IntentAgent** sends the prompt plus the list of available datasets
   (name + columns) to the LLM and gets back structured JSON:
   `goal`, `dataset`, `analysis_type`, `target_columns`, `group_by`,
   `output_format`.
5. **PlanningAgent** turns that intent into an ordered list of steps, e.g.:
   ```json
   [
     {"agent": "data", "action": "load_dataset", "params": {"dataset": "employees", "n_partitions": 4}},
     {"agent": "analytics", "action": "groupby_aggregate", "params": {"group_col": "department", "value_col": "salary"}},
     {"agent": "reporting", "action": "generate_report", "params": {"output_format": "chart"}}
   ]
   ```
   No LLM call happens here — it's deterministic routing based on
   `analysis_type` and the chosen processing paradigm. This exact step list
   is also what gets persisted as `Workflow.definition` when a user saves a
   prompt as a reusable workflow.
6. **ExecutionAgent** walks the step list and dispatches each step to the
   matching specialist agent (`data`, `analytics`, `mapreduce`, `spark`, or
   `reporting`), updating `Job.progress` after each step and recording one
   simulated `ResourceUsageSample` (CPU/GPU/memory %) per completed stage
   via `cluster_service.record_usage_sample`.
7. **DataAgent** loads the target CSV into a pandas DataFrame, drops
   fully-empty rows, normalizes column names. If the paradigm is
   `mapreduce`/`spark`, it also calls `partition_service.partition_dataframe`
   to chunk the DataFrame into simulated worker partitions.
8. **AnalyticsAgent** (or **MapReduceAgent** / **SparkAgent**) runs the
   actual computation — summary stats, group-by aggregation, time series
   resampling, or a correlation matrix — via `services/analytics_service.py`.
9. **ReportingAgent** sends the original goal + the computed JSON result to
   the LLM and asks for a short markdown narrative (3-6 sentences, no
   fabricated numbers), then shapes the same result into a Recharts-ready
   structure (`chart_data`).
10. **Finalize.** The orchestrator writes a `Result` row (metrics, chart
    data, report markdown, engine metadata), marks the `Job` `succeeded`,
    releases the simulated cluster node back to idle, and the frontend's
    poll of `GET /jobs/{id}` picks up the finished state.

If anything raises along the way, the orchestrator catches it, marks the
job `failed` with the error message, logs it, and still releases the node.

---

## HPC/HTC simulation features

### Simulated cluster & resource tracking
`app/services/cluster_service.py` seeds 4 fixed nodes on first use:

| Node | Type | CPU cores | GPUs | Memory |
|---|---|---|---|---|
| `cpu-node-01` | cpu | 16 | 0 | 64 GB |
| `cpu-node-02` | cpu | 32 | 0 | 128 GB |
| `gpu-node-01` | gpu | 8 | 2 | 64 GB |
| `hybrid-node-01` | hybrid | 24 | 1 | 96 GB |

Every job is assigned to an idle node when it starts (GPU-capable nodes are
preferred for `mapreduce`/`spark` jobs) and released back to idle when the
job finishes or fails. While the job runs, a resource-utilization sample
(CPU / GPU / memory %) is generated and stored after every pipeline stage,
scaled by a per-stage "intensity" constant (e.g. `reduce`-heavy analytics
stages run hotter than a light data-load step) — this is what powers the
utilization chart on the job detail page and the live cluster view on the
**Cluster** page (`GET /cluster/nodes`). This is a believable simulation,
not a real scheduler or real telemetry — there's no actual Slurm/PBS/
HTCondor underneath it.

### Single-agent vs. multi-agent architectures
Prompt Studio lets you pick between:
- **Multi-agent** — Intent → Planning → Data → Analytics → Reporting as
  five separate specialized agents (`agents/*_agent.py` + `orchestrator.py`).
- **Single-agent** (`agents/single_agent.py`) — one agent does
  interpretation, computation routing, and report-writing in a single pass
  (2 LLM calls total: one to decide what to compute, one to write the
  report), still calling the same `analytics_service` functions for the
  actual arithmetic since LLMs shouldn't be trusted to do exact math over
  hundreds of rows.

Both architectures are directly comparable on the same prompt and dataset —
the job detail page records which architecture ran and how many LLM calls
it took (`Result.engine_metadata`), so you can compare LLM-call count and
behavior side by side.

### MapReduce / Spark simulated Big-Data paradigms
For `summary` and `groupby` analyses, Prompt Studio also lets you choose a
processing paradigm:

| Paradigm | Agent | Model |
|---|---|---|
| `pandas` (default) | `AnalyticsAgent` | Plain in-memory computation — HPC-style single-node |
| `mapreduce` | `MapReduceAgent` | Partitions the dataset (`partition_service.py`) and runs explicit **map → shuffle → reduce** stages, with per-partition task logging and per-stage timing |
| `spark` | `SparkAgent` | Same partitions, framed as Spark's lazy RDD model: **parallelize → mapPartitions → reduceByKey → collect** |

`timeseries` and `correlation` analyses always run on plain pandas — the
big-data engines only implement `summary` and `groupby_aggregate`
(`PlanningAgent.BIG_DATA_SUPPORTED_ACTIONS`), and `PlanningAgent` silently
falls back to `pandas` for unsupported combinations.

All three paradigms are verified to produce **numerically identical**
results to plain pandas — see
`tests/test_backend.py::test_mapreduce_agent_groupby_matches_pandas`. The
point of the simulation is to demonstrate the distributed-computing
execution *model* (partitioning, staged execution, per-stage timing/logging)
for comparison purposes, not to change the answer or to achieve real
distributed speedup — everything still runs on one machine, in-process.

---

## Data model

Seven SQLAlchemy models (`backend/app/models/`):

| Model | Purpose |
|---|---|
| `User` | Registered users; owns workflows and jobs; `is_admin` flag gates `/admin` routes |
| `Dataset` | A registered CSV on disk (`name`, `file_path`, inferred `columns`, `row_count`) |
| `Workflow` | A saved, reusable pipeline (`definition` = ordered list of agent steps), optionally tied back to the `original_prompt` that generated it |
| `Job` | One execution — either ad-hoc (`prompt`) or a replay of a `Workflow`. Tracks `status`, `progress`, `architecture` (multi/single agent), `processing_paradigm` (pandas/mapreduce/spark), and the assigned `node_id` |
| `JobLog` | One log line per pipeline step, tagged with the emitting `agent_name` |
| `ResourceUsageSample` | One simulated CPU/GPU/memory reading, tagged with `elapsed_seconds` and which `stage` produced it |
| `Result` | Final output of a job: `metrics`, `chart_data`, `report_markdown`, `engine_metadata` (partition count, stage timings, node info, LLM-call count) |
| `ClusterNode` | A simulated compute node (`node_type`, `cpu_cores`, `gpu_count`, `memory_gb`, `status`) |

`JobStatus`, `JobArchitecture`, and `ProcessingParadigm` are string enums
defined in `models/job.py`. SQLAlchemy creates all tables automatically on
startup; `scripts/init.sql` documents the equivalent schema for reference
only.

---

## API reference

All routes are mounted under `/api/v1` (see `app/api/v1/router.py`); JWT
bearer auth is required on every route except `/auth/register` and
`/auth/login`. Full interactive docs are at `/docs` once the backend is
running.

| Method & path | Purpose |
|---|---|
| `POST /auth/register` | Create a user account |
| `POST /auth/login` | Log in, receive a JWT |
| `POST /prompts/parse` | Run just the Intent+Planning stage on a prompt (preview a plan without executing it) |
| `GET /prompts/llm-health` | Check whether the configured LLM provider (Ollama/OpenAI) is reachable |
| `POST /workflows` | Save a step plan as a reusable named workflow |
| `GET /workflows` | List the current user's saved workflows |
| `GET /workflows/{id}` | Fetch one workflow |
| `DELETE /workflows/{id}` | Delete a workflow |
| `POST /jobs` | Start a job — either `{"prompt": "..."}` (ad-hoc, full pipeline) or `{"workflow_id": ...}` (replay a saved plan) |
| `GET /jobs` | List the current user's jobs |
| `GET /jobs/{id}` | Full job detail: status, progress, logs, result, resource-usage samples |
| `GET /datasets` | List registered datasets |
| `POST /datasets/rescan` | Re-scan `DATASET_DIR` for new/changed CSVs and (re)register them |
| `GET /cluster/nodes` | Current state of all simulated cluster nodes |
| `GET /admin/users` | (admin only) list all users |
| `GET /admin/stats` | (admin only) platform-wide stats |

---

## Project layout

```
hpc/
├── backend/
│   ├── app/
│   │   ├── main.py                  # FastAPI entry point, CORS, router mount
│   │   ├── core/                    # config (pydantic-settings), DB session, JWT security, auth deps
│   │   ├── models/                  # 7 SQLAlchemy models (see Data model above)
│   │   ├── schemas/                 # Pydantic request/response schemas
│   │   ├── services/                # auth, Ollama/LLM, analytics, datasets, cluster sim, partitioning, workflow dispatch
│   │   ├── agents/                  # base_agent, intent, planning, data, analytics, execution,
│   │   │                            # reporting, single_agent, mapreduce_agent, spark_agent, orchestrator
│   │   └── api/v1/endpoints/        # auth, prompts, workflows, jobs, datasets, cluster, admin
│   ├── scripts/
│   │   ├── generate_datasets.py     # generates the demo 500-row employees.csv + weather.csv
│   │   └── init.sql                 # reference schema (SQLAlchemy creates tables automatically)
│   ├── tests/test_backend.py        # 20 pytest tests (SQLite + mocked LLM, no Postgres/Ollama needed)
│   ├── requirements.txt / Dockerfile / .env.example
│   └── pytest.ini
├── frontend/                        # Next.js 14 + Tailwind + Recharts
│   └── src/app/                     # login, register, dashboard, prompt-studio, workflows,
│                                     # jobs, jobs/[id], datasets, cluster, admin
├── docker-compose.yml                # Postgres + Redis + backend + frontend
└── .github/workflows/ci.yml
```

---

## Run it

### Option 1 — Docker (recommended)

Ollama runs on your **host machine** (not in Docker), so pull a model first:

```bash
ollama pull llama3.1
ollama serve   # usually already running as a background service
```

Then:

```bash
docker compose up --build
```

- Backend: http://localhost:8000 (interactive docs at `/docs`)
- Frontend: http://localhost:3000

The backend container reaches your host's Ollama via
`http://host.docker.internal:11434` (already configured in
`docker-compose.yml`).

### Option 2 — Manual

```bash
# 1. Ollama
ollama pull llama3.1
ollama serve

# 2. Backend
cd backend
python3.11 -m venv venv && source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env: point DATABASE_URL at local Postgres, or swap to
# sqlite:///./dev.db to skip Postgres entirely
python scripts/generate_datasets.py
uvicorn app.main:app --reload

# 3. Frontend (new terminal)
cd frontend
cp .env.local.example .env.local
npm install
npm run dev
```

Register a user at http://localhost:3000/register, then head to **Prompt
Studio** and try:

- *"Show me average salary by department"*
- *"How has average temperature changed over the years?"*
- Toggle **single-agent** vs **multi-agent**, and **pandas** vs
  **mapreduce**/**spark**, and re-run the same prompt to compare.

---

## Configuration reference

All settings live in `backend/.env` (see `.env.example` for the full
annotated template):

| Variable | Default | Purpose |
|---|---|---|
| `SECRET_KEY` | — | JWT signing key — change in production |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `1440` | JWT lifetime |
| `DATABASE_URL` | Postgres URL | SQLAlchemy connection string; swap to `sqlite:///./dev.db` for zero-setup local dev |
| `REDIS_URL` | `redis://localhost:6379/0` | Wired into config for a future Celery/RQ swap (see below); unused by the current in-process job runner |
| `CORS_ORIGINS` | `["http://localhost:3000"]` | Allowed frontend origins |
| `LLM_PROVIDER` | `ollama` | `ollama` (local, free) or `openai` (cloud, needs API key) |
| `OLLAMA_BASE_URL` | `http://localhost:11434` | Ollama server address (use `http://host.docker.internal:11434` from inside Docker) |
| `OLLAMA_MODEL` | `llama3.1` | Which local model to call |
| `OLLAMA_TIMEOUT_SECONDS` | `120` | Request timeout for Ollama calls |
| `OLLAMA_TEMPERATURE` | `0.2` | Sampling temperature (kept low for consistent JSON output) |
| `OPENAI_API_KEY` | — | Only used when `LLM_PROVIDER=openai` |
| `OPENAI_MODEL` | `gpt-4o-mini` | Only used when `LLM_PROVIDER=openai` |
| `DATASET_DIR` | `data` | Directory scanned by `POST /datasets/rescan` for CSV files |

## Switching to OpenAI instead of Ollama

In `backend/.env`:

```
LLM_PROVIDER=openai
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o-mini
```

No code changes needed — `app/services/llm_service.py` routes every agent's
`generate()` / `generate_json()` call to whichever provider is configured.

## Running tests

```bash
cd backend
pytest tests/ -v
```

Tests use SQLite and a mocked LLM (`tests/conftest.py`), so the full suite
(auth, datasets, workflows, prompt parsing, job creation for every
architecture/paradigm combination, the cluster-nodes endpoint, partitioning,
and the MapReduce-matches-pandas numerical check) runs without needing
Postgres, Redis, or Ollama.

## Notes on the background job runner

Jobs currently run via FastAPI `BackgroundTasks` (see
`app/services/workflow_service.py::dispatch_job`), which is fine for local
use and demos but is in-process and won't survive a server restart mid-job.
`REDIS_URL` is already wired into config for swapping in Celery or RQ for a
production-grade queue — that swap only touches `dispatch_job` and doesn't
require any changes to the agents themselves, since they only ever receive
a `db` session and a `context` dict.

## Design notes & honest limitations

Worth stating plainly (e.g. to a project reviewer) rather than glossing
over:

- **The cluster is simulated.** `cluster_service.py` models node capacity
  and generates plausible-looking CPU/GPU/memory numbers; it does not talk
  to Slurm, PBS, HTCondor, or any real scheduler, and no real hardware is
  being metered.
- **MapReduce/Spark are simulated execution models, not real distributed
  systems.** Both agents run entirely in-process on a single machine; there
  is no real Hadoop or Spark cluster underneath. The simulation reproduces
  the *staged execution model* (map/shuffle/reduce, or
  parallelize/mapPartitions/reduceByKey/collect) and its logging/timing
  characteristics for demonstration and comparison — not real distributed
  speedup.
- **The LLM is not trusted with arithmetic.** Every numeric result the
  report describes comes from `analytics_service.py` (pandas) or the
  MapReduce/Spark simulation — never from the LLM doing math itself. The
  LLM's job is limited to (a) turning natural language into a structured
  plan and (b) turning a computed JSON result into readable prose.
- **Single-agent vs. multi-agent is a real architectural difference**, not
  just a prompt change: the single-agent path makes 2 LLM calls total with
  no intermediate planning/reporting stages, while the multi-agent path has
  a dedicated LLM call for intent extraction, deterministic planning logic,
  and a separate LLM call for report writing — this is what the
  `engine_metadata.llm_calls` field on each job's result is for.
