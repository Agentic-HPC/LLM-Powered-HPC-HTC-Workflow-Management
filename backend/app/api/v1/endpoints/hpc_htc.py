"""
HPC & HTC Batch Scheduler, ReAct Agent, and Benchmarking Endpoints (Modules 0 & 1).
"""
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app.agents.react_agent import HPCReActAgent
from app.benchmark.benchmark_runner import run_benchmark_suite
from app.benchmark.statistical_analysis import (
    calculate_sample_size_mcnemar,
    mcnemar_test,
    paired_wilcoxon_signed_rank_test,
)
from app.benchmark.task_suite_40 import get_task_suite
from app.services.command_translation import command_translator
from app.services.safety_guardrails import system_guardrails
from app.services.scheduler_service import (
    HTCondorJobSpec,
    SlurmJobSpec,
    calculate_amdahl_speedup,
    calculate_queue_wait_time,
    condor_simulator,
    generate_condor_submit,
    generate_slurm_script,
    slurm_simulator,
)

router = APIRouter(prefix="/hpc", tags=["hpc-htc"])


# --- Schemas ---

class SlurmSubmitRequest(BaseModel):
    job_name: str = "custom_job"
    partition: str = "standard"
    nodes: int = 1
    ntasks: int = 1
    cpus_per_task: int = 1
    time_limit: str = "01:00:00"
    mem: str = "4G"
    commands: List[str] = ["echo 'Hello from Slurm'"]
    user: str = "cluster_user"


class HTCondorSubmitRequest(BaseModel):
    executable: str = "/bin/bash"
    arguments: str = "task.sh $(Process)"
    universe: str = "vanilla"
    request_cpus: int = 1
    request_memory: str = "2048MB"
    queue_count: int = 10
    user: str = "htc_user"


class TranslateRequest(BaseModel):
    prompt: str
    target: str = "slurm"  # slurm, htcondor, sql


class ReActExecuteRequest(BaseModel):
    prompt: str
    user: str = "react_user"


# --- Endpoints: Batch Schedulers (Module 0) ---

@router.post("/slurm/submit")
def submit_slurm_job(req: SlurmSubmitRequest) -> Dict[str, Any]:
    spec = SlurmJobSpec(
        job_name=req.job_name,
        partition=req.partition,
        nodes=req.nodes,
        ntasks=req.ntasks,
        cpus_per_task=req.cpus_per_task,
        time_limit=req.time_limit,
        mem=req.mem,
        commands=req.commands,
    )
    script_text = generate_slurm_script(spec)
    # Check safety
    audit = system_guardrails.inspect_command(script_text)
    if not audit.is_safe:
        raise HTTPException(status_code=400, detail=f"Safety guardrail rejection: {audit.reason}")

    res = slurm_simulator.sbatch(spec, submitter=req.user)
    res["generated_script"] = script_text
    return res


@router.get("/slurm/queue")
def get_slurm_queue(user: Optional[str] = None, partition: Optional[str] = None) -> List[Dict[str, Any]]:
    return slurm_simulator.squeue(user=user, partition=partition)


@router.get("/slurm/accounting")
def get_slurm_accounting(job_id: Optional[int] = None) -> List[Dict[str, Any]]:
    return slurm_simulator.sacct(job_id=job_id)


@router.post("/htcondor/submit")
def submit_htcondor_job(req: HTCondorSubmitRequest) -> Dict[str, Any]:
    spec = HTCondorJobSpec(
        executable=req.executable,
        arguments=req.arguments,
        universe=req.universe,
        request_cpus=req.request_cpus,
        request_memory=req.request_memory,
        queue_count=req.queue_count,
    )
    submit_text = generate_condor_submit(spec)
    res = condor_simulator.condor_submit(spec, submitter=req.user)
    res["generated_submit"] = submit_text
    return res


@router.get("/htcondor/queue")
def get_htcondor_queue(user: Optional[str] = None) -> List[Dict[str, Any]]:
    return condor_simulator.condor_q(user=user)


@router.get("/htcondor/status")
def get_htcondor_status() -> List[Dict[str, Any]]:
    return condor_simulator.condor_status()


# --- Endpoints: Command Translation & Safety (Module 0) ---

@router.post("/translate")
def translate_natural_language(req: TranslateRequest) -> Dict[str, Any]:
    if req.target == "slurm":
        return command_translator.translate_to_slurm(req.prompt)
    elif req.target == "htcondor":
        return command_translator.translate_to_htcondor(req.prompt)
    elif req.target == "sql":
        return command_translator.translate_to_sql(req.prompt)
    else:
        raise HTTPException(status_code=400, detail="Target must be 'slurm', 'htcondor', or 'sql'")


@router.post("/react")
async def execute_react_agent(req: ReActExecuteRequest) -> Dict[str, Any]:
    agent = HPCReActAgent()
    context = {"prompt": req.prompt, "user": req.user}
    result_context = await agent.run(context)
    return {
        "react_history": result_context.get("react_history", []),
        "final_answer": result_context.get("final_answer", ""),
        "report_markdown": result_context.get("report_markdown", ""),
    }


# --- Endpoints: Theoretical Models (Module 0) ---

@router.get("/theory/amdahl")
def get_amdahl_speedup(
    parallel_fraction: float = Query(0.9, ge=0.0, le=1.0),
    num_processors: int = Query(16, ge=1),
) -> Dict[str, Any]:
    return calculate_amdahl_speedup(parallel_fraction, num_processors)


@router.get("/theory/queueing")
def get_queue_wait_time(
    arrival_rate: float = Query(2.0, gt=0.0),
    service_rate: float = Query(3.0, gt=0.0),
    num_servers: int = Query(1, ge=1),
) -> Dict[str, Any]:
    return calculate_queue_wait_time(arrival_rate, service_rate, num_servers)


# --- Endpoints: Module 1 Benchmark Suite & Statistics ---

@router.get("/benchmark/suite")
def get_40_task_suite() -> List[Dict[str, Any]]:
    return get_task_suite()


@router.post("/benchmark/run")
def execute_benchmark_suite() -> Dict[str, Any]:
    return run_benchmark_suite()


@router.get("/benchmark/sample-size")
def get_sample_size_analysis(
    alpha: float = Query(0.05, gt=0.0, lt=1.0),
    power: float = Query(0.80, gt=0.0, lt=1.0),
    p12: float = Query(0.25, gt=0.0, lt=1.0),
    p21: float = Query(0.05, gt=0.0, lt=1.0),
) -> Dict[str, Any]:
    return calculate_sample_size_mcnemar(alpha, power, p12, p21)

