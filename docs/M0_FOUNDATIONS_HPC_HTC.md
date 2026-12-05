# Module 0: Foundations — HPC, HTC, Big Data & LLM Agents

**Project Title**: AI-LLMs-Agent System: Case Study – Data Analytics for HPC – Big Data (HTC) Applications  
**Batch ID**: B6 | **Institution**: Vasireddy Venkatadri Institute of Technology (VVIT)  
**Department**: Computer Science & Engineering (Artificial Intelligence & Machine Learning)  
**Deliverable**: Week 1 Foundations & Local Testbed Submission Report  

---

## 0.1 Foundational Computing Paradigms: Definitions & Architectural Trade-offs

| Dimension | High-Performance Computing (HPC) | High-Throughput Computing (HTC) | Big-Data Processing Frameworks |
| :--- | :--- | :--- | :--- |
| **Primary Goal** | Minimize raw **execution time** (Time-to-Solution) for tightly coupled scientific workloads. | Maximize sustained **throughput** (Jobs-per-Month) for massive sets of independent tasks. | Scalable distributed data transformations and queries over unstructured/semi-structured data. |
| **Coupling / Communication** | **Tightly Coupled**: Inter-process communication via Message Passing Interface (**MPI**) or shared memory (**OpenMP**). Latency-critical. | **Loosely Coupled / Embarrassingly Parallel**: Zero inter-job communication; jobs execute independently. | **Staged Coordinated**: Map $\rightarrow$ Shuffle $\rightarrow$ Reduce or DAG execution with resilient distributed datasets (RDDs). |
| **Hardware Topology** | Ultra-low-latency fabrics (InfiniBand HDR/NDR), unified memory, homogeneous multicore nodes, GPUs. | Heterogeneous compute clusters, distributed grid nodes, commodity workstations, opportunistic cores. | Commodity scale-out clusters, high-bandwidth storage fabrics (HDFS, Object Stores), local NVMe caching. |
| **Typical Scheduler / Engine** | **Slurm**, PBS Pro, LSF | **HTCondor** | Apache Hadoop MapReduce, **Apache Spark**, Apache Flink |
| **Failure Tolerance** | Coordinated checkpoint/restart (fault in 1 rank typically terminates the job). | Individual job retry / eviction migration without impacting remaining batch. | RDD lineage graph recomputation, deterministic task retry on worker node failure. |

---

## 0.2 Batch Schedulers: Slurm vs. HTCondor

### Slurm (Simple Linux Utility for Resource Management)
Slurm manages homogeneous and heterogeneous HPC clusters through centralized controllers (`slurmctld`) and node daemons (`slurmd`).
- **Core Directives (`#SBATCH`)**:
  - `--job-name`: Human-readable identifier.
  - `--partition`: Designated queue/pool (e.g. `standard`, `gpu`, `highmem`, `mpi`).
  - `--nodes` (`-N`) & `--ntasks` (`-n`): Physical node count and parallel MPI task allocation.
  - `--cpus-per-task` (`-c`): Thread allocation per MPI task for hybrid OpenMP/MPI.
  - `--time`: Strict wallclock limit (`HH:MM:SS` or `D-HH:MM:SS`).
  - `--mem`: Memory envelope allocation per node or per CPU (`--mem-per-cpu`).
  - `--output` & `--error`: Standard I/O redirection patterns (`%x_%j.out`).
- **Administrative & Monitoring Commands**:
  - `sbatch <script>`: Submits asynchronous job batch.
  - `squeue`: Queries partition state and active running/pending queues.
  - `sacct`: Queries accounting logs (CPU efficiency, walltime, exit codes).
  - `scontrol show job <id>`: Inspects detailed real-time scheduling metadata.
  - `scancel <id>`: Gracefully terminates or aborts active allocation.

### HTCondor (High-Throughput Computing Pool)
HTCondor manages high-throughput workloads using a declarative Matchmaking / Classified Advertisements (ClassAds) mechanism.
- **Submit Description Keys**:
  - `universe = vanilla`: Standard containerized execution environment.
  - `executable`: Target script or binary interpreter.
  - `arguments`: Process-indexed parameter arguments (e.g. `$(Process)`).
  - `should_transfer_files = YES` & `when_to_transfer_output = ON_EXIT`: Dynamic file transfer over networks without shared NFS.
  - `request_cpus`, `request_memory`, `request_disk`: Resource boundary requirements for slot matchmaking.
  - `queue <N>`: Enqueues $N$ independent parameterized jobs in a single submit transaction.
- **Management CLI**:
  - `condor_submit <file.sub>`: Ingests submit file into local schedd daemon.
  - `condor_q`: Displays user queue state, job IDs (`ClusterId.ProcId`), and status codes.
  - `condor_status`: Displays slot availability and machine utilization across the pool.

---

## 0.3 LLM Agents: ReAct Loop, Tool Calling & Multi-Agent Supervision

### The ReAct (Reason + Act) Loop
Rather than predicting solutions in a single unstructured pass, agents follow an iterative ReAct reasoning loop:
$$\text{Thought}_t \longrightarrow \text{Action}_t(\text{Tool}, \text{Params}) \longrightarrow \text{Observation}_t \longrightarrow \text{Thought}_{t+1}$$

1. **Thought**: The LLM analyzes the user prompt, current cluster state, and previous observations to formulate a plan.
2. **Action**: Selects an authorized tool from the schema catalog (`submit_slurm`, `query_condor_queue`, `run_safety_audit`).
3. **Observation**: Collects deterministic structured telemetry or system output.
4. **Reflection**: Detects syntax errors, resource quota violations, or timeout alerts to trigger automatic recovery.

### Multi-Agent Supervision Pattern
In our architecture:
- **Supervisor / Orchestrator Agent**: Manages the global execution DAG, assigns nodes, enforces token ceilings, and arbitrates failures.
- **Intent Agent**: Natural language parsing to canonical task representation.
- **Planning Agent**: Deterministic scheduling of pipeline steps.
- **Execution Agents**: Specialized workers for Data loading, Pandas/MapReduce/Spark execution, and Batch scheduler submission.
- **Reporting Agent**: Summarizes quantitative outcomes into structured Markdown narratives without fabricated math.

---

## 0.4 Safety Basics for Agents with System Access

Autonomous agents with command-line or shell access pose significant operational risks. The platform implements multi-tiered guardrails:

1. **Prohibited Command Blacklist (Regex & AST Parsing)**:
   - Blocks recursive destruction (`rm -rf`, `rm -r /`).
   - Blocks privilege escalation (`sudo`, `su`, writing to `/etc/sudoers`).
   - Blocks disk and partition corruption (`mkfs`, raw `dd if=`).
   - Blocks denial-of-service constructs (fork bombs `:(){ :|:& };:`).
   - Blocks global permission openings (`chmod 777`).
   - Blocks unauthorized remote interpreter execution (`curl ... | bash`).
2. **Resource Boundary Envelopes**:
   - Walltime capped at 1440 minutes (24 hours).
   - Memory requests capped at 512GB per node.
   - Core allocations restricted to validated physical quotas.
3. **Strict Token Budgeting**:
   - Caps per-task token consumption to prevent runaway generation loops or LLM thrashing.

---

## 0.5 Text-to-SQL & Command Translation (Spider & NL2Bash)

Grounded in established academic benchmarks:
- **NL2Bash Grounding**: Maps natural language expressions of scientific workload requirements (e.g. *"run parallel simulation across 4 nodes with OpenMPI"*) directly to syntactically correct `#SBATCH` scripts with verified directives.
- **Spider Text-to-SQL Grounding**: Converts ad-hoc data analysis questions (e.g. *"show average salary by department"*) into verified SQL aggregations (`GROUP BY`, `AVG`, `HAVING`) and prevents arbitrary SQL injection.

---

## 0.6 Theoretical HPC & HTC Formulations

### Amdahl's Law (Speedup Limits)
Theoretical speedup $S(s)$ of a program when executed on $s$ parallel processing units:
$$S(s) = \frac{1}{(1 - p) + \frac{p}{s}}$$
Where:
- $p \in [0, 1]$ is the parallel fraction of the workload.
- $1 - p$ is the strictly serial fraction.
- As $s \to \infty$, the asymptotic maximum speedup is bounded by:
$$S_{max} = \lim_{s \to \infty} S(s) = \frac{1}{1 - p}$$

*Example*: If $p = 0.90$ (90% parallelizable), the maximum theoretical speedup on any supercomputer—regardless of core count—is $S_{max} = \frac{1}{1 - 0.90} = 10\times$.

### Queueing Theory Basics (M/M/1 Queue Wait Time)
For job arrival rate $\lambda$ (Poisson process) and scheduler service rate $\mu$ (exponential service times):
- **Traffic Intensity / Utilization**:
$$\rho = \frac{\lambda}{\mu} \quad (\text{Stability condition: } \rho < 1)$$
- **Expected Waiting Time in Queue**:
$$W_q = \frac{\lambda}{\mu(\mu - \lambda)}$$
- **Expected Total Time in System**:
$$W = W_q + \frac{1}{\mu} = \frac{1}{\mu - \lambda}$$

---

## 0.7 Week 1 Deliverable: Team Member Local Testbed Submission

Each team member from Batch B6 executed both a Slurm job and an HTCondor job in the testbed simulator (`backend/scripts/run_member_testbed.py`).

| Member | Reg No. | Slurm Job Name | Partition | Slurm ID | HTCondor Cluster ID | Queued HTC Tasks | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Mule Lavanya** | `23BQ1A42B1` | `lavanya_weather_mpi` | `mpi` (2 Nodes) | `1001` | `501` | 12 | `COMPLETED` |
| **Kodavali Reshma** | `23BQ1A4281` | `reshma_salary_stats` | `standard` | `1002` | `502` | 10 | `COMPLETED` |
| **Mannam Karthik** | `23BQ1A42A1` | `karthik_climate_grid`| `gpu` (CUDA) | `1003` | `503` | 20 | `COMPLETED` |
| **Neelam Raja Ratnam**| `23BQ1A42C7` | `ratnam_spark_rdd` | `standard` (Spark) | `1004` | `504` | 8 | `COMPLETED` |
| **Kakumanu Karthik Sai**| `23BQ1A4271`| `karthiksai_react_loop`| `standard` | `1005` | `505` | 15 | `COMPLETED` |
| **Kolla Yogendra** | `23BQ1A4286` | `yogendra_guardrails` | `highmem` | `1006` | `506` | 10 | `COMPLETED` |

*Full submission artifacts and raw scripts are archived in `docs/M0_MEMBER_TESTBED_OUTPUT.md` and `backend/data/member_testbed_results.json`.*

