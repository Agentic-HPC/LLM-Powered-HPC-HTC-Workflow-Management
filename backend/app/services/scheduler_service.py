"""
Scheduler Service: Slurm and HTCondor batch scheduler simulation,
script generation, parsing, accounting, and theoretical HPC/HTC models.

Covers Module 0 requirements:
- 0.1 Definitions: HPC (tightly coupled, MPI), HTC (independent jobs, HTCondor),
  Big Data (MapReduce, Spark).
- 0.2 Batch schedulers: Slurm job scripts, queues, time limits, accounting.
  HTCondor submit descriptions, queues, machine states.
- Theoretical models: Amdahl's Law (speedup limits) and Queueing basics (M/M/1 wait times).
"""
import math
import re
import uuid
from dataclasses import asdict, dataclass, field
from datetime import datetime
from enum import Enum
from typing import Any, Dict, List, Optional


# =====================================================================
# Theoretical Models: Amdahl's Law & Queueing Theory
# =====================================================================

def calculate_amdahl_speedup(parallel_fraction: float, num_processors: int) -> Dict[str, Any]:
    """
    Computes theoretical speedup using Amdahl's Law:
      S(s) = 1 / ((1 - p) + (p / s))
    Where:
      p = parallel fraction (0.0 to 1.0)
      s = number of processors / nodes
    Also computes theoretical maximum speedup as s -> infinity:
      S_max = 1 / (1 - p)
    """
    if not (0.0 <= parallel_fraction <= 1.0):
        raise ValueError("Parallel fraction p must be between 0.0 and 1.0")
    if num_processors < 1:
        raise ValueError("Number of processors s must be >= 1")

    serial_fraction = 1.0 - parallel_fraction
    speedup = 1.0 / (serial_fraction + (parallel_fraction / num_processors))
    max_speedup = 1.0 / serial_fraction if serial_fraction > 0 else float("inf")
    efficiency = speedup / num_processors

    return {
        "parallel_fraction": parallel_fraction,
        "serial_fraction": serial_fraction,
        "num_processors": num_processors,
        "speedup": round(speedup, 4),
        "max_theoretical_speedup": round(max_speedup, 4) if max_speedup != float("inf") else "Infinite",
        "parallel_efficiency": round(efficiency, 4),
        "formula": "S(s) = 1 / ((1 - p) + (p / s))",
    }


def calculate_queue_wait_time(arrival_rate: float, service_rate: float, num_servers: int = 1) -> Dict[str, Any]:
    """
    Computes expected queue wait times using Kendall's M/M/1 or M/M/c queueing theory.
    For M/M/1:
      Utilization rho = lambda / mu
      Expected wait in queue W_q = lambda / (mu * (mu - lambda))
      Expected total time in system W = 1 / (mu - lambda)
      Expected queue length L_q = lambda * W_q
    """
    if arrival_rate <= 0 or service_rate <= 0:
        raise ValueError("Arrival rate (lambda) and service rate (mu) must be positive")

    utilization = arrival_rate / (num_servers * service_rate)
    if utilization >= 1.0:
        return {
            "stable": False,
            "utilization": round(utilization, 4),
            "message": "Queue is unstable (arrival rate >= total service capacity). Wait time tends to infinity.",
        }

    if num_servers == 1:
        w_q = arrival_rate / (service_rate * (service_rate - arrival_rate))
        w_total = 1.0 / (service_rate - arrival_rate)
        l_q = arrival_rate * w_q
        l_total = arrival_rate * w_total
    else:
        # Erlang-C formula for M/M/c
        c = num_servers
        r = arrival_rate / service_rate
        sum_terms = sum((r ** k) / math.factorial(k) for k in range(c))
        c_term = (r ** c) / (math.factorial(c) * (1.0 - utilization))
        p0 = 1.0 / (sum_terms + c_term)
        prob_wait = (c_term * p0)
        w_q = prob_wait / (c * service_rate - arrival_rate)
        w_total = w_q + (1.0 / service_rate)
        l_q = arrival_rate * w_q
        l_total = l_q + r

    return {
        "stable": True,
        "system_type": f"M/M/{num_servers}",
        "arrival_rate_lambda": arrival_rate,
        "service_rate_mu": service_rate,
        "num_servers": num_servers,
        "traffic_intensity_rho": round(utilization, 4),
        "expected_queue_wait_time_sec": round(w_q, 4),
        "expected_total_time_in_system_sec": round(w_total, 4),
        "expected_jobs_in_queue": round(l_q, 4),
        "expected_jobs_in_system": round(l_total, 4),
    }


# =====================================================================
# Slurm Batch Scheduler Model & Simulator
# =====================================================================

class SlurmJobState(str, Enum):
    PENDING = "PENDING"
    RUNNING = "RUNNING"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"
    CANCELLED = "CANCELLED"
    TIMEOUT = "TIMEOUT"


@dataclass
class SlurmJobSpec:
    job_name: str = "hpc_job"
    partition: str = "standard"  # e.g., standard, gpu, highmem
    nodes: int = 1
    ntasks: int = 1
    cpus_per_task: int = 1
    time_limit: str = "01:00:00"  # HH:MM:SS
    mem: str = "4G"
    output_path: str = "%x_%j.out"
    error_path: str = "%x_%j.err"
    mail_type: Optional[str] = None
    commands: List[str] = field(default_factory=lambda: ["echo 'Running Slurm job'", "srun hostname"])
    modules_to_load: List[str] = field(default_factory=list)


def generate_slurm_script(spec: SlurmJobSpec) -> str:
    """Generates a valid Slurm bash job script with #SBATCH directives."""
    lines = [
        "#!/bin/bash",
        f"#SBATCH --job-name={spec.job_name}",
        f"#SBATCH --partition={spec.partition}",
        f"#SBATCH --nodes={spec.nodes}",
        f"#SBATCH --ntasks={spec.ntasks}",
        f"#SBATCH --cpus-per-task={spec.cpus_per_task}",
        f"#SBATCH --time={spec.time_limit}",
        f"#SBATCH --mem={spec.mem}",
        f"#SBATCH --output={spec.output_path}",
        f"#SBATCH --error={spec.error_path}",
    ]
    if spec.mail_type:
        lines.append(f"#SBATCH --mail-type={spec.mail_type}")

    lines.append("")
    lines.append("# Environment setup")
    for mod in spec.modules_to_load:
        lines.append(f"module load {mod}")

    lines.append("")
    lines.append("# Job execution commands")
    for cmd in spec.commands:
        lines.append(cmd)

    return "\n".join(lines)


def parse_slurm_script(script_text: str) -> SlurmJobSpec:
    """Parses a Slurm script to extract SBATCH directives and commands."""
    spec = SlurmJobSpec()
    commands = []
    modules = []

    for line in script_text.splitlines():
        trimmed = line.strip()
        if not trimmed:
            continue
        if trimmed.startswith("#SBATCH"):
            # Extract flag and value
            match = re.match(r"#SBATCH\s+--?([a-zA-Z0-9_\-]+)(?:=(.*))?", trimmed)
            if match:
                key, val = match.group(1), match.group(2) or ""
                val = val.strip()
                if key in ("job-name", "J"):
                    spec.job_name = val
                elif key in ("partition", "p"):
                    spec.partition = val
                elif key in ("nodes", "N"):
                    spec.nodes = int(val) if val.isdigit() else 1
                elif key in ("ntasks", "n"):
                    spec.ntasks = int(val) if val.isdigit() else 1
                elif key in ("cpus-per-task", "c"):
                    spec.cpus_per_task = int(val) if val.isdigit() else 1
                elif key in ("time", "t"):
                    spec.time_limit = val
                elif key == "mem":
                    spec.mem = val
                elif key in ("output", "o"):
                    spec.output_path = val
                elif key in ("error", "e"):
                    spec.error_path = val
                elif key == "mail-type":
                    spec.mail_type = val
        elif trimmed.startswith("module load"):
            parts = trimmed.split()
            if len(parts) >= 3:
                modules.extend(parts[2:])
        elif not trimmed.startswith("#"):
            commands.append(trimmed)

    if commands:
        spec.commands = commands
    if modules:
        spec.modules_to_load = modules
    return spec


class SlurmSimulator:
    """Local Slurm testbed and accounting simulator."""

    def __init__(self):
        self._jobs: Dict[int, Dict[str, Any]] = {}
        self._next_job_id = 1001

    def sbatch(self, script_or_spec: Any, submitter: str = "cluster_user") -> Dict[str, Any]:
        """Simulates submitting a job via sbatch."""
        if isinstance(script_or_spec, str):
            spec = parse_slurm_script(script_or_spec)
            raw_script = script_or_spec
        elif isinstance(script_or_spec, SlurmJobSpec):
            spec = script_or_spec
            raw_script = generate_slurm_script(spec)
        else:
            raise TypeError("Expected SlurmJobSpec or script string")

        job_id = self._next_job_id
        self._next_job_id += 1

        record = {
            "job_id": job_id,
            "job_name": spec.job_name,
            "user": submitter,
            "partition": spec.partition,
            "nodes": spec.nodes,
            "ntasks": spec.ntasks,
            "cpus_per_task": spec.cpus_per_task,
            "time_limit": spec.time_limit,
            "mem": spec.mem,
            "state": SlurmJobState.COMPLETED,  # In local testbed simulation it runs to completion
            "submitted_at": datetime.utcnow().isoformat(),
            "elapsed_seconds": 2.5 * spec.nodes,
            "exit_code": 0,
            "script": raw_script,
            "output_log": f"Job {job_id} ({spec.job_name}) executed on {spec.nodes} simulated node(s) successfully.",
        }
        self._jobs[job_id] = record
        return {
            "job_id": job_id,
            "message": f"Submitted batch job {job_id}",
            "job_name": spec.job_name,
            "partition": spec.partition,
        }

    def squeue(self, user: Optional[str] = None, partition: Optional[str] = None) -> List[Dict[str, Any]]:
        """Simulates squeue output."""
        res = []
        for j in self._jobs.values():
            if user and j["user"] != user:
                continue
            if partition and j["partition"] != partition:
                continue
            res.append({
                "JOBID": j["job_id"],
                "PARTITION": j["partition"],
                "NAME": j["job_name"],
                "USER": j["user"],
                "ST": j["state"].value,
                "TIME": f"{int(j['elapsed_seconds'] // 60):02d}:{int(j['elapsed_seconds'] % 60):02d}",
                "NODES": j["nodes"],
                "NODELIST(REASON)": f"node[{1}-{j['nodes']}]",
            })
        return res

    def sacct(self, job_id: Optional[int] = None) -> List[Dict[str, Any]]:
        """Simulates Slurm accounting (sacct)."""
        records = []
        for j in self._jobs.values():
            if job_id and j["job_id"] != job_id:
                continue
            records.append({
                "JobID": str(j["job_id"]),
                "JobName": j["job_name"],
                "Partition": j["partition"],
                "Account": "default",
                "AllocCPUS": j["ntasks"] * j["cpus_per_task"],
                "State": j["state"].value,
                "ExitCode": f"{j['exit_code']}:0",
                "Elapsed": f"00:00:{int(j['elapsed_seconds']):02d}",
            })
        return records

    def scancel(self, job_id: int) -> bool:
        """Cancels a running or pending job."""
        if job_id in self._jobs:
            self._jobs[job_id]["state"] = SlurmJobState.CANCELLED
            return True
        return False


# =====================================================================
# HTCondor High-Throughput Computing Model & Simulator
# =====================================================================

class HTCondorJobStatus(str, Enum):
    IDLE = "Idle (1)"
    RUNNING = "Running (2)"
    REMOVED = "Removed (3)"
    COMPLETED = "Completed (4)"
    HELD = "Held (5)"


@dataclass
class HTCondorJobSpec:
    executable: str = "/bin/bash"
    arguments: str = "run_task.sh $(Process)"
    universe: str = "vanilla"
    request_cpus: int = 1
    request_memory: str = "2048MB"
    request_disk: str = "1024MB"
    output_path: str = "task_$(Process).out"
    error_path: str = "task_$(Process).err"
    log_path: str = "task_$(Cluster).log"
    should_transfer_files: str = "YES"
    when_to_transfer_output: str = "ON_EXIT"
    queue_count: int = 10  # Parameter sweep / high throughput


def generate_condor_submit(spec: HTCondorJobSpec) -> str:
    """Generates an HTCondor submit description file (.sub)."""
    return (
        f"universe = {spec.universe}\n"
        f"executable = {spec.executable}\n"
        f"arguments = {spec.arguments}\n"
        f"output = {spec.output_path}\n"
        f"error = {spec.error_path}\n"
        f"log = {spec.log_path}\n"
        f"request_cpus = {spec.request_cpus}\n"
        f"request_memory = {spec.request_memory}\n"
        f"request_disk = {spec.request_disk}\n"
        f"should_transfer_files = {spec.should_transfer_files}\n"
        f"when_to_transfer_output = {spec.when_to_transfer_output}\n"
        f"queue {spec.queue_count}\n"
    )


def parse_condor_submit(submit_text: str) -> HTCondorJobSpec:
    """Parses an HTCondor submit file."""
    spec = HTCondorJobSpec()
    for line in submit_text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if "=" in line:
            key, val = [p.strip() for p in line.split("=", 1)]
            key_lower = key.lower()
            if key_lower == "universe":
                spec.universe = val
            elif key_lower == "executable":
                spec.executable = val
            elif key_lower == "arguments":
                spec.arguments = val
            elif key_lower == "output":
                spec.output_path = val
            elif key_lower == "error":
                spec.error_path = val
            elif key_lower == "log":
                spec.log_path = val
            elif key_lower == "request_cpus":
                spec.request_cpus = int(val) if val.isdigit() else 1
            elif key_lower == "request_memory":
                spec.request_memory = val
            elif key_lower == "request_disk":
                spec.request_disk = val
        elif line.lower().startswith("queue"):
            parts = line.split()
            if len(parts) >= 2 and parts[1].isdigit():
                spec.queue_count = int(parts[1])
            else:
                spec.queue_count = 1
    return spec


class HTCondorSimulator:
    """Local HTCondor pool and high-throughput queue simulator."""

    def __init__(self):
        self._clusters: Dict[int, Dict[str, Any]] = {}
        self._next_cluster_id = 501

    def condor_submit(self, spec_or_text: Any, submitter: str = "htc_user") -> Dict[str, Any]:
        """Submits an HTC job batch to HTCondor."""
        if isinstance(spec_or_text, str):
            spec = parse_condor_submit(spec_or_text)
            raw_text = spec_or_text
        elif isinstance(spec_or_text, HTCondorJobSpec):
            spec = spec_or_text
            raw_text = generate_condor_submit(spec)
        else:
            raise TypeError("Expected HTCondorJobSpec or submit string")

        cluster_id = self._next_cluster_id
        self._next_cluster_id += 1

        tasks = []
        for proc in range(spec.queue_count):
            tasks.append({
                "process_id": proc,
                "status": HTCondorJobStatus.COMPLETED,
                "runtime_seconds": 0.5 + (proc % 3) * 0.2,
                "output_file": spec.output_path.replace("$(Process)", str(proc)),
            })

        self._clusters[cluster_id] = {
            "cluster_id": cluster_id,
            "user": submitter,
            "spec": spec,
            "raw_submit": raw_text,
            "queue_count": spec.queue_count,
            "tasks": tasks,
            "submitted_at": datetime.utcnow().isoformat(),
        }

        return {
            "cluster_id": cluster_id,
            "jobs_queued": spec.queue_count,
            "message": f"{spec.queue_count} job(s) submitted to cluster {cluster_id}.",
        }

    def condor_q(self, user: Optional[str] = None) -> List[Dict[str, Any]]:
        """Simulates condor_q output."""
        res = []
        for c in self._clusters.values():
            if user and c["user"] != user:
                continue
            res.append({
                "ID": f"{c['cluster_id']}.0",
                "OWNER": c["user"],
                "SUBMITTED": c["submitted_at"][:16],
                "RUN_TIME": "0+00:01:15",
                "ST": "C",
                "PRI": 0,
                "SIZE": 12.4,
                "CMD": c["spec"].executable,
                "QUEUED_JOBS": c["queue_count"],
            })
        return res

    def condor_status(self) -> List[Dict[str, Any]]:
        """Simulates condor_status pool state."""
        return [
            {"Name": "slot1@compute-node-1.vvit.edu", "OpSys": "LINUX", "Arch": "X86_64", "State": "Claimed", "Activity": "Busy", "LoadAvg": 0.98},
            {"Name": "slot2@compute-node-1.vvit.edu", "OpSys": "LINUX", "Arch": "X86_64", "State": "Claimed", "Activity": "Busy", "LoadAvg": 0.95},
            {"Name": "slot1@compute-node-2.vvit.edu", "OpSys": "LINUX", "Arch": "X86_64", "State": "Unclaimed", "Activity": "Idle", "LoadAvg": 0.05},
            {"Name": "slot2@compute-node-2.vvit.edu", "OpSys": "LINUX", "Arch": "X86_64", "State": "Unclaimed", "Activity": "Idle", "LoadAvg": 0.02},
        ]


# Global scheduler instances
slurm_simulator = SlurmSimulator()
condor_simulator = HTCondorSimulator()

