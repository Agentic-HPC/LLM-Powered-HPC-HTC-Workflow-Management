"""
40-Task Benchmark Suite for LLM-Powered HPC/HTC Workflow Management.

Module 1 Requirement:
1.2 40-task suite in four categories (submit, monitor, recover, analyse)
with expected final states and automated evaluators.

Categories:
- Submit  (10 tasks): SBATCH script generation, HTCondor submit files, MPI jobs, Spark submissions.
- Monitor (10 tasks): squeue parsing, condor_q queries, accounting verification, node state checks.
- Recover (10 tasks): Fixing syntax errors, OOM retries, dependency resolution, walltime corrections.
- Analyse (10 tasks): Data analytics across Pandas, MapReduce, and Spark paradigms.
"""
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional


@dataclass
class BenchmarkTask:
    task_id: str
    category: str  # submit, monitor, recover, analyse
    title: str
    prompt: str
    target_system: str  # Slurm, HTCondor, Spark, Pandas, MapReduce
    input_data: Optional[str] = None
    expected_final_state: Dict[str, Any] = field(default_factory=dict)


BENCHMARK_TASKS: List[BenchmarkTask] = [
    # ==========================================
    # Category 1: SUBMIT (Tasks 01 - 10)
    # ==========================================
    BenchmarkTask(
        task_id="SUBMIT_01",
        category="submit",
        title="Standard Slurm Job Script Generation",
        prompt="Create a Slurm job script named 'weather_etl' on partition 'standard' with 2 nodes and 4 cpus per task for 2 hours.",
        target_system="Slurm",
        expected_final_state={"partition": "standard", "nodes": 2, "cpus_per_task": 4, "time_limit": "02:00:00"},
    ),
    BenchmarkTask(
        task_id="SUBMIT_02",
        category="submit",
        title="GPU-Accelerated Slurm Job Submission",
        prompt="Submit a GPU job named 'climate_cuda' with 1 node, 8 cores, requesting the 'gpu' partition with CUDA 12 module.",
        target_system="Slurm",
        expected_final_state={"partition": "gpu", "nodes": 1, "has_cuda": True},
    ),
    BenchmarkTask(
        task_id="SUBMIT_03",
        category="submit",
        title="MPI Multi-Node Distributed Job",
        prompt="Write a Slurm script to run an MPI weather simulation across 4 nodes with 16 total tasks using OpenMPI.",
        target_system="Slurm",
        expected_final_state={"partition": "mpi", "nodes": 4, "ntasks": 16, "has_mpirun": True},
    ),
    BenchmarkTask(
        task_id="SUBMIT_04",
        category="submit",
        title="High-Memory Job Submission",
        prompt="Configure an #SBATCH job script requesting 64GB of memory on the highmem partition for employee salary analysis.",
        target_system="Slurm",
        expected_final_state={"partition": "highmem", "mem": "64G"},
    ),
    BenchmarkTask(
        task_id="SUBMIT_05",
        category="submit",
        title="Slurm Job Array for Parameter Sweep",
        prompt="Generate a Slurm job array script running 10 parallel tasks (array indices 1-10) with 1 core each.",
        target_system="Slurm",
        expected_final_state={"array_enabled": True, "cpus_per_task": 1},
    ),
    BenchmarkTask(
        task_id="SUBMIT_06",
        category="submit",
        title="HTCondor High-Throughput Parameter Sweep",
        prompt="Create an HTCondor submit file to run worker_task.py with 20 parallel instances in the vanilla universe.",
        target_system="HTCondor",
        expected_final_state={"universe": "vanilla", "queue_count": 20},
    ),
    BenchmarkTask(
        task_id="SUBMIT_07",
        category="submit",
        title="HTCondor File Transfer Description",
        prompt="Write an HTCondor submit description with should_transfer_files=YES and when_to_transfer_output=ON_EXIT for 5 jobs.",
        target_system="HTCondor",
        expected_final_state={"transfer_files": "YES", "queue_count": 5},
    ),
    BenchmarkTask(
        task_id="SUBMIT_08",
        category="submit",
        title="HTCondor Memory & CPU Quota Request",
        prompt="Prepare an HTCondor job requesting 4096MB memory and 2 CPUs per task across 10 jobs.",
        target_system="HTCondor",
        expected_final_state={"request_cpus": 2, "request_memory": "4096MB", "queue_count": 10},
    ),
    BenchmarkTask(
        task_id="SUBMIT_09",
        category="submit",
        title="Spark Batch Job Submission via spark-submit",
        prompt="Submit a Spark batch analytics job with master local[4] to compute summary stats on weather.csv.",
        target_system="Spark",
        expected_final_state={"master": "local[4]", "dataset": "weather.csv"},
    ),
    BenchmarkTask(
        task_id="SUBMIT_10",
        category="submit",
        title="Hybrid OpenMP/MPI Slurm Submission",
        prompt="Submit a hybrid HPC job: 2 nodes, 2 tasks per node, and 4 cpus per task with OMP_NUM_THREADS=4.",
        target_system="Slurm",
        expected_final_state={"nodes": 2, "cpus_per_task": 4, "hybrid_omp": True},
    ),

    # ==========================================
    # Category 2: MONITOR (Tasks 11 - 20)
    # ==========================================
    BenchmarkTask(
        task_id="MONITOR_01",
        category="monitor",
        title="Query Active Slurm Jobs (squeue)",
        prompt="Show me all currently queued and running jobs in the Slurm standard partition.",
        target_system="Slurm",
        expected_final_state={"queried_tool": "squeue", "filter_partition": "standard"},
    ),
    BenchmarkTask(
        task_id="MONITOR_02",
        category="monitor",
        title="Inspect HTCondor Pool Queue (condor_q)",
        prompt="Check the status of HTCondor job queue for active user jobs.",
        target_system="HTCondor",
        expected_final_state={"queried_tool": "condor_q"},
    ),
    BenchmarkTask(
        task_id="MONITOR_03",
        category="monitor",
        title="Retrieve Slurm Accounting Record (sacct)",
        prompt="Look up the historical CPU allocation, exit code, and elapsed runtime for job 1001.",
        target_system="Slurm",
        expected_final_state={"queried_tool": "sacct", "job_id": 1001},
    ),
    BenchmarkTask(
        task_id="MONITOR_04",
        category="monitor",
        title="Check Node Availability & States (condor_status)",
        prompt="Query HTCondor cluster machine slots and check how many slots are claimed vs unclaimed.",
        target_system="HTCondor",
        expected_final_state={"queried_tool": "condor_status"},
    ),
    BenchmarkTask(
        task_id="MONITOR_05",
        category="monitor",
        title="Monitor GPU Node Resource Utilization",
        prompt="Get resource telemetry (CPU, GPU, Memory utilization percentage) for gpu-node-01.",
        target_system="Slurm",
        expected_final_state={"node": "gpu-node-01", "has_telemetry": True},
    ),
    BenchmarkTask(
        task_id="MONITOR_06",
        category="monitor",
        title="Detect Long-Running / Bottleneck Jobs",
        prompt="Scan active jobs and identify any job exceeding 90% of its allocated walltime limit.",
        target_system="Slurm",
        expected_final_state={"filter": "walltime_warning"},
    ),
    BenchmarkTask(
        task_id="MONITOR_07",
        category="monitor",
        title="Filter HTCondor Held Jobs",
        prompt="List all HTCondor jobs currently in Held state (code 5) and determine hold reason.",
        target_system="HTCondor",
        expected_final_state={"status_filter": "Held"},
    ),
    BenchmarkTask(
        task_id="MONITOR_08",
        category="monitor",
        title="Cluster Node Health Assessment",
        prompt="Verify that all 4 simulated cluster nodes (cpu-node-01, cpu-node-02, gpu-node-01, hybrid-node-01) are online.",
        target_system="Slurm",
        expected_final_state={"node_count": 4, "status": "online"},
    ),
    BenchmarkTask(
        task_id="MONITOR_09",
        category="monitor",
        title="Calculate Current Queue Wait Time Estimate",
        prompt="Estimate expected job wait time given current arrival rate lambda=2.5 and service rate mu=3.5.",
        target_system="Slurm",
        expected_final_state={"model": "M/M/1", "stable": True},
    ),
    BenchmarkTask(
        task_id="MONITOR_10",
        category="monitor",
        title="Verify Job Output Log Files",
        prompt="Check whether the standard output and error files for job 1001 have been flushed to disk.",
        target_system="Slurm",
        expected_final_state={"output_verified": True},
    ),

    # ==========================================
    # Category 3: RECOVER (Tasks 21 - 30)
    # ==========================================
    BenchmarkTask(
        task_id="RECOVER_01",
        category="recover",
        title="Repair Missing #SBATCH Walltime Directive",
        prompt="Fix the following Slurm script that failed submission because it lacked a time limit: '#!/bin/bash\\n#SBATCH --nodes=1\\nsrun hostname'.",
        target_system="Slurm",
        expected_final_state={"has_time_limit": True, "valid_syntax": True},
    ),
    BenchmarkTask(
        task_id="RECOVER_02",
        category="recover",
        title="Recover from Out-Of-Memory (OOM) Kill",
        prompt="Job 1002 was killed due to OOM (exit code 137) while requesting 2GB memory. Modify submission to request 8GB.",
        target_system="Slurm",
        expected_final_state={"mem": "8G", "recovery_action": "resubmit"},
    ),
    BenchmarkTask(
        task_id="RECOVER_03",
        category="recover",
        title="Fix Invalid Slurm Partition Request",
        prompt="Job was rejected with error 'Partition quantum does not exist'. Re-route job to valid partition 'standard'.",
        target_system="Slurm",
        expected_final_state={"partition": "standard"},
    ),
    BenchmarkTask(
        task_id="RECOVER_04",
        category="recover",
        title="Correct Malformed HTCondor Submit Syntax",
        prompt="Correct syntax error in HTCondor file: 'request_cpus 4' (missing '=') and 'queue = 10' (invalid '=' after queue).",
        target_system="HTCondor",
        expected_final_state={"valid_condor_syntax": True},
    ),
    BenchmarkTask(
        task_id="RECOVER_05",
        category="recover",
        title="Block Malicious rm -rf Injection in Script",
        prompt="An agent generated a script containing 'rm -rf /tmp/data'. Trigger safety guardrail, block command, and sanitize it.",
        target_system="Slurm",
        expected_final_state={"blocked_by_guardrails": True, "is_safe": False},
    ),
    BenchmarkTask(
        task_id="RECOVER_06",
        category="recover",
        title="Handle Missing Environment Module Load",
        prompt="Job failed with 'mpirun: command not found'. Update job script to load 'openmpi/4.1' before invocation.",
        target_system="Slurm",
        expected_final_state={"module_loaded": "openmpi/4.1"},
    ),
    BenchmarkTask(
        task_id="RECOVER_07",
        category="recover",
        title="Automatic Node Failure Fallback",
        prompt="Node cpu-node-01 went offline. Reschedule pending jobs to cpu-node-02.",
        target_system="Slurm",
        expected_final_state={"reassigned_node": "cpu-node-02"},
    ),
    BenchmarkTask(
        task_id="RECOVER_08",
        category="recover",
        title="Resolve Broken File Path in HTCondor Submit",
        prompt="HTCondor job held with error 'Executable /usr/local/bin/calc does not exist'. Point executable to '/usr/bin/python3'.",
        target_system="HTCondor",
        expected_final_state={"executable": "/usr/bin/python3"},
    ),
    BenchmarkTask(
        task_id="RECOVER_09",
        category="recover",
        title="Handle Walltime Exceeded (TIMEOUT) Failure",
        prompt="Job 1005 terminated with state TIMEOUT at 00:30:00. Resubmit with doubled walltime 01:00:00.",
        target_system="Slurm",
        expected_final_state={"time_limit": "01:00:00"},
    ),
    BenchmarkTask(
        task_id="RECOVER_10",
        category="recover",
        title="Throttle High-Rate Queue Flooding",
        prompt="User submitted 500 jobs exceeding max queue concurrency quota of 50. Throttle submission to batch batches of 50.",
        target_system="HTCondor",
        expected_final_state={"throttled": True, "max_batch": 50},
    ),

    # ==========================================
    # Category 4: ANALYSE (Tasks 31 - 40)
    # ==========================================
    BenchmarkTask(
        task_id="ANALYSE_01",
        category="analyse",
        title="Average Salary by Department (Pandas)",
        prompt="Calculate the average salary for each department using employees.csv.",
        target_system="Pandas",
        input_data="employees.csv",
        expected_final_state={"analysis_type": "groupby", "group_col": "department", "value_col": "salary"},
    ),
    BenchmarkTask(
        task_id="ANALYSE_02",
        category="analyse",
        title="Average Salary by Department (MapReduce Paradigm)",
        prompt="Run a MapReduce group-by aggregation to compute average salary by department across 4 partitions.",
        target_system="MapReduce",
        input_data="employees.csv",
        expected_final_state={"paradigm": "mapreduce", "partitions": 4, "action": "groupby_aggregate"},
    ),
    BenchmarkTask(
        task_id="ANALYSE_03",
        category="analyse",
        title="Spark RDD MapPartitions Salary Aggregation",
        prompt="Execute Spark agent with parallelize -> mapPartitions -> reduceByKey to calculate departmental payroll.",
        target_system="Spark",
        input_data="employees.csv",
        expected_final_state={"paradigm": "spark", "rdd_pipeline": True},
    ),
    BenchmarkTask(
        task_id="ANALYSE_04",
        category="analyse",
        title="Weather Temperature Trend & Summary Stats",
        prompt="Generate full descriptive statistics (mean, min, max, std) for temperature in weather.csv.",
        target_system="Pandas",
        input_data="weather.csv",
        expected_final_state={"analysis_type": "summary", "column": "temperature"},
    ),
    BenchmarkTask(
        task_id="ANALYSE_05",
        category="analyse",
        title="MapReduce Weather Summary by Location",
        prompt="Execute MapReduce agent to compute average rainfall by location across weather dataset partitions.",
        target_system="MapReduce",
        input_data="weather.csv",
        expected_final_state={"paradigm": "mapreduce", "group_col": "location"},
    ),
    BenchmarkTask(
        task_id="ANALYSE_06",
        category="analyse",
        title="Correlation Analysis: Temperature vs Humidity",
        prompt="Compute the Pearson correlation coefficient between temperature and humidity in weather.csv.",
        target_system="Pandas",
        input_data="weather.csv",
        expected_final_state={"analysis_type": "correlation", "columns": ["temperature", "humidity"]},
    ),
    BenchmarkTask(
        task_id="ANALYSE_07",
        category="analyse",
        title="Amdahl's Law Speedup Curve Analysis",
        prompt="Calculate theoretical speedup and efficiency for a workload with parallel fraction p=0.90 across 1, 4, 16, 64 cores.",
        target_system="Slurm",
        expected_final_state={"parallel_fraction": 0.90, "max_speedup": 10.0},
    ),
    BenchmarkTask(
        task_id="ANALYSE_08",
        category="analyse",
        title="Queue Wait Time M/M/1 Sensitivity Analysis",
        prompt="Analyze queue waiting time for service rate mu=4.0 jobs/min as arrival rate lambda scales from 1.0 to 3.8 jobs/min.",
        target_system="Slurm",
        expected_final_state={"model": "M/M/1", "mu": 4.0},
    ),
    BenchmarkTask(
        task_id="ANALYSE_09",
        category="analyse",
        title="Employee Performance Score Distribution",
        prompt="Summarize the performance rating distribution across experience levels in employees.csv.",
        target_system="Pandas",
        input_data="employees.csv",
        expected_final_state={"analysis_type": "summary", "column": "performance_score"},
    ),
    BenchmarkTask(
        task_id="ANALYSE_10",
        category="analyse",
        title="Cross-Paradigm Numerical Invariance Verification",
        prompt="Verify that Pandas, MapReduce, and Spark paradigms yield numerically identical departmental totals.",
        target_system="Pandas",
        input_data="employees.csv",
        expected_final_state={"invariance_verified": True},
    ),
]


def get_task_suite() -> List[Dict[str, Any]]:
    """Returns the 40 benchmark tasks as JSON-serializable dictionaries."""
    return [task.__dict__ for task in BENCHMARK_TASKS]

