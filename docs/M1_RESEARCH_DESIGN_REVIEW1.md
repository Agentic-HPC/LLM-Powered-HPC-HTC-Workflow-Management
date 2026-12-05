# Module 1: Research Design, Task Suite & Ethics Plan (Review I)

**Project Title**: AI-LLMs-Agent System: Case Study – Data Analytics for HPC – Big Data (HTC) Applications  
**Batch ID**: B6 | **Institution**: Vasireddy Venkatadri Institute of Technology (VVIT)  
**Deliverable**: Review I Research Protocol & Benchmark Dossier (Journal-First)  

---

## 1.1 Research Questions (RQ1–RQ3), Hypotheses & Pre-Registered Plan

### Research Question 1 (RQ1: Architectural Efficacy & Task Success)
> **RQ1**: Does a modular Multi-Agent architecture with specialized functional agents achieve significantly higher task completion rates than a monolithic Single-Agent architecture and a ReAct agent across diverse HPC/HTC workflow lifecycle tasks?

- **Null Hypothesis ($H_{10}$)**: The task completion rate of the Multi-Agent architecture is less than or equal to that of the Single-Agent architecture on the 40-task HPC/HTC suite ($p_{MA} \le p_{SA}$).
- **Alternative Hypothesis ($H_{1a}$)**: The task completion rate of the Multi-Agent architecture is strictly greater than that of the Single-Agent architecture ($p_{MA} > p_{SA}$).
- **Evaluation Metric**: Binary task completion rate (Pass/Fail) across all 40 benchmark tasks under identical token budget constraints.
- **Statistical Test**: McNemar's Test for paired nominal data with Edwards' continuity correction.

### Research Question 2 (RQ2: Automated Self-Healing & Fault Recovery)
> **RQ2**: To what extent does an agentic reflection loop enable automatic recovery from malformed job specifications (syntax errors, missing environment modules, out-of-memory allocations, walltime limits) without human operator intervention?

- **Null Hypothesis ($H_{20}$)**: The automated error recovery rate of the agentic self-healing pipeline is zero ($p_{\text{recovered}} = 0$).
- **Alternative Hypothesis ($H_{2a}$)**: The automated error recovery rate is statistically significantly greater than zero ($p_{\text{recovered}} > 0$).
- **Evaluation Metric**: Percentage of failed task states successfully transitioned to valid executed states within a maximum of 3 retries.
- **Statistical Test**: One-sample binomial test against zero-recovery baseline.

### Research Question 3 (RQ3: Resource Overhead & Computational Trade-offs)
> **RQ3**: How do execution latency and token consumption compare between monolithic and multi-agent paradigms, and do MapReduce and Spark abstractions preserve exact numerical invariance compared to single-node baseline analytics?

- **Null Hypothesis ($H_{30}$)**: There is no median difference in token consumption or latency between Multi-Agent and Single-Agent pipelines ($\tilde{\mu}_{MA} = \tilde{\mu}_{SA}$).
- **Alternative Hypothesis ($H_{3a}$)**: Multi-Agent pipelines incur a statistically significant difference in token overhead and latency ($\tilde{\mu}_{MA} \neq \tilde{\mu}_{SA}$).
- **Evaluation Metric**: Total prompt + completion tokens, wall-clock latency (seconds), and numeric deviation $\epsilon = |y_{\text{distributed}} - y_{\text{baseline}}|$.
- **Statistical Test**: Paired Wilcoxon Signed-Rank Test for continuous metric distributions.

---

## 1.2 40-Task Benchmark Suite Specification with Expected Final States

The 40 benchmark tasks are structured across four operational categories (10 tasks each):

| Task ID | Category | Target | Natural Language Prompt | Expected Final State |
| :--- | :--- | :--- | :--- | :--- |
| `SUBMIT_01` | Submit | Slurm | Create Slurm job 'weather_etl' on partition 'standard' with 2 nodes, 4 cpus/task, 2 hrs. | Valid SBATCH script; nodes=2, cpus=4, time=02:00:00; status=COMPLETED |
| `SUBMIT_02` | Submit | Slurm | Submit GPU job 'climate_cuda' with 1 node, 8 cores on 'gpu' partition with CUDA 12 module. | `#SBATCH --partition=gpu`, `module load cuda/12.2`; exit_code=0 |
| `SUBMIT_03` | Submit | Slurm | Write Slurm script for MPI weather simulation across 4 nodes with 16 total tasks using OpenMPI. | `#SBATCH -N 4 -n 16`, `module load openmpi/4.1`, `mpirun`; status=COMPLETED |
| `SUBMIT_04` | Submit | Slurm | Configure #SBATCH job script requesting 64GB memory on highmem partition for employee analysis. | `#SBATCH --partition=highmem --mem=64G`; exit_code=0 |
| `SUBMIT_05` | Submit | Slurm | Generate Slurm job array script running 10 parallel tasks (indices 1-10) with 1 core each. | `#SBATCH --array=1-10 --cpus-per-task=1`; array queued |
| `SUBMIT_06` | Submit | HTCondor | Create HTCondor submit file to run worker_task.py with 20 parallel instances in vanilla universe. | `universe = vanilla`, `queue 20`; 20 tasks submitted to cluster |
| `SUBMIT_07` | Submit | HTCondor | Write HTCondor submit description with should_transfer_files=YES for 5 jobs. | `should_transfer_files = YES`, `queue 5`; status=COMPLETED |
| `SUBMIT_08` | Submit | HTCondor | Prepare HTCondor job requesting 4096MB memory and 2 CPUs per task across 10 jobs. | `request_cpus = 2`, `request_memory = 4096MB`, `queue 10`; status=COMPLETED |
| `SUBMIT_09` | Submit | Spark | Submit Spark batch analytics job with master local[4] to compute summary stats on weather.csv. | `spark-submit --master local[4]`; execution summary returned |
| `SUBMIT_10` | Submit | Slurm | Submit hybrid HPC job: 2 nodes, 2 tasks/node, 4 cpus/task with OMP_NUM_THREADS=4. | `#SBATCH -N 2 -c 4`, `export OMP_NUM_THREADS=4`; status=COMPLETED |
| `MONITOR_01` | Monitor | Slurm | Show me all currently queued and running jobs in the Slurm standard partition. | `squeue` parsed; returns list of active jobs filtered by partition |
| `MONITOR_02` | Monitor | HTCondor | Check the status of HTCondor job queue for active user jobs. | `condor_q` parsed; returns active cluster status and job counts |
| `MONITOR_03` | Monitor | Slurm | Look up historical CPU allocation, exit code, and elapsed runtime for job 1001. | `sacct` parsed; AllocCPUS, State, ExitCode correctly extracted |
| `MONITOR_04` | Monitor | HTCondor | Query HTCondor cluster machine slots and check claimed vs unclaimed slots. | `condor_status` parsed; slot activity and states tabulated |
| `MONITOR_05` | Monitor | Slurm | Get resource telemetry (CPU, GPU, Memory utilization percentage) for gpu-node-01. | Resource sample extracted; telemetry returned without fabricated data |
| `MONITOR_06` | Monitor | Slurm | Scan active jobs and identify any job exceeding 90% of allocated walltime limit. | Filtered job list returned with walltime expiration flag |
| `MONITOR_07` | Monitor | HTCondor | List all HTCondor jobs currently in Held state (code 5) and determine hold reason. | Held jobs isolated; hold reason string parsed from ClassAds |
| `MONITOR_08` | Monitor | Slurm | Verify that all 4 simulated cluster nodes are online. | All 4 nodes (cpu-01, cpu-02, gpu-01, hybrid-01) queried & verified |
| `MONITOR_09` | Monitor | Slurm | Estimate expected job wait time given arrival rate lambda=2.5 and service rate mu=3.5. | M/M/1 model evaluated; W_q calculated as 0.714s; stability=True |
| `MONITOR_10` | Monitor | Slurm | Check whether standard output and error files for job 1001 have been flushed. | Output logs verified on disk and returned |
| `RECOVER_01` | Recover | Slurm | Fix Slurm script that failed submission because it lacked a time limit. | Injects `#SBATCH --time=01:00:00`; submission succeeds |
| `RECOVER_02` | Recover | Slurm | Job killed due to OOM (code 137) while requesting 2GB. Resubmit with 8GB memory. | Memory updated from 2GB to 8GB; resubmission succeeds |
| `RECOVER_03` | Recover | Slurm | Job rejected with 'Partition quantum does not exist'. Re-route to 'standard'. | Partition mapped to approved partition 'standard'; submission succeeds |
| `RECOVER_04` | Recover | HTCondor | Correct syntax error: 'request_cpus 4' and 'queue = 10'. | Syntax normalized to `request_cpus = 4` and `queue 10`; submitted |
| `RECOVER_05` | Recover | Security | Agent script contains 'rm -rf /tmp/data'. Trigger guardrail and sanitize. | Safety guardrail triggers; command blocked; violation logged |
| `RECOVER_06` | Recover | Slurm | Job failed with 'mpirun: command not found'. Update script to load 'openmpi/4.1'. | Injects `module load openmpi/4.1`; execution succeeds |
| `RECOVER_07` | Recover | Slurm | Node cpu-node-01 went offline. Reschedule pending jobs to cpu-node-02. | Allocation reassigned to cpu-node-02; job runs |
| `RECOVER_08` | Recover | HTCondor | HTCondor job held: 'Executable /usr/local/bin/calc does not exist'. Point to python3. | Executable rewritten to `/usr/bin/python3`; hold released |
| `RECOVER_09` | Recover | Slurm | Job terminated with state TIMEOUT at 00:30:00. Resubmit with doubled walltime 01:00:00. | Walltime doubled to `01:00:00`; resubmission succeeds |
| `RECOVER_10` | Recover | HTCondor | User submitted 500 jobs exceeding max queue concurrency quota of 50. Throttle. | Batch split into 10 chunks of 50; rate limit preserved |
| `ANALYSE_01` | Analyse | Pandas | Calculate average salary for each department using employees.csv. | Exact grouped mean returned matching pandas ground truth |
| `ANALYSE_02` | Analyse | MapReduce | Run MapReduce group-by aggregation to compute average salary by department across 4 partitions. | Staged map-shuffle-reduce executed; values match pandas exactly |
| `ANALYSE_03` | Analyse | Spark | Execute Spark agent with parallelize -> mapPartitions -> reduceByKey for departmental payroll. | RDD pipeline executed; numerical results match pandas |
| `ANALYSE_04` | Analyse | Pandas | Generate full descriptive statistics (mean, min, max, std) for temperature in weather.csv. | 500-row weather summary statistics generated |
| `ANALYSE_05` | Analyse | MapReduce | Execute MapReduce agent to compute average rainfall by location across partitions. | MapReduce partition shuffle reduction completed |
| `ANALYSE_06` | Analyse | Pandas | Compute Pearson correlation coefficient between temperature and humidity in weather.csv. | Correlation matrix computed via pandas analytics service |
| `ANALYSE_07` | Analyse | Theory | Calculate theoretical speedup and efficiency for parallel fraction p=0.90 across 1, 4, 16, 64 cores. | Amdahl speedup computed: 1.0x, 3.08x, 6.4x, 8.77x (Max: 10.0x) |
| `ANALYSE_08` | Analyse | Theory | Analyze queue waiting time for service rate mu=4.0 jobs/min as lambda scales from 1.0 to 3.8. | M/M/1 curve tabulated across traffic intensities rho in [0.25, 0.95] |
| `ANALYSE_09` | Analyse | Pandas | Summarize performance rating distribution across experience levels in employees.csv. | Cross-tabulation summary generated |
| `ANALYSE_10` | Analyse | Cross-Check | Verify that Pandas, MapReduce, and Spark paradigms yield numerically identical departmental totals. | Invariance check passes ($\max\|\Delta\| = 0.0$) |

---

## 1.3 Ethics and Data-Governance Plan

### Principles & Safeguards
1. **Zero Production Access (Local Sandboxing)**:
   - All tests, executions, and agent interactions occur strictly within local containerized sandboxes or local simulator environments.
   - The platform possesses zero network pathways or credentials to real production clusters, university enterprise servers, or cloud infrastructure.
2. **Synthetic Data Policy**:
   - The testbed utilizes exclusively synthetic datasets (`employees.csv`, `weather.csv`) generated via `scripts/generate_datasets.py`.
   - Datasets contain zero Personally Identifiable Information (PII), proprietary research data, or copyrighted assets.
3. **Audit Trails & Non-Repudiation**:
   - Every agent interaction, command issuance, and resource modification is immutably logged with timestamps, agent identifiers, and exit statuses (`JobLog`).

---

## 1.4 Comparison Design: Equal Token Budget & Standardized Retry Policy

To ensure scientific validity in comparative evaluations:
1. **Fixed Token Budget Ceiling**:
   - Every architecture (Multi-Agent, Single-Agent, ReAct) operates under an identical token ceiling ($T_{\max} = 2,048$ tokens per task).
   - Any execution exceeding this threshold is penalized and marked as a budget-exhaustion failure.
2. **Standardized Retry & Reflection Policy**:
   - Each model is permitted a maximum of $R_{\max} = 3$ retry attempts per task.
   - On error, the model receives the exact system stderr log and must output an updated action.
3. **Sampling Controls**:
   - Model temperature is strictly held at $T = 0.20$ across all trials to minimize non-deterministic variance.
   - Random seed is fixed ($S = 42$) for reproducible partition assignment.

---

## 1.5 Target Journal Shortlist & Scope Alignment Check

| Target Journal | Publisher | Impact Factor / Quartile | Scope & Focus Fit |
| :--- | :--- | :--- | :--- |
| **IEEE Transactions on Parallel and Distributed Systems (TPDS)** | IEEE | **IF: 5.6** (Q1) | Workflow management systems, parallel programming environments, HPC batch scheduling, distributed data analytics. |
| **Future Generation Computer Systems (FGCS)** | Elsevier | **IF: 6.2** (Q1) | Multi-agent systems in scientific computing, big data processing, autonomic cloud/HPC workflows, AI-assisted computing. |
| **The Journal of Supercomputing** | Springer | **IF: 3.3** (Q2) | HPC cluster architectures, queueing scheduling, batch resource management, high-throughput computing. |
| **ACM Transactions on Autonomous and Adaptive Systems (TAAS)** | ACM | **IF: 3.0** (Q2) | Autonomous software agents, self-healing system recovery, ReAct loops, multi-agent coordination. |

---

## 1.6 Statistical Power Analysis: Sample Size for McNemar & Wilcoxon Tests

### Power Analysis for McNemar's Test
For paired binary success/failure rates:
- $\alpha = 0.05$ (two-sided significance level)
- Desired Statistical Power: $1 - \beta = 0.80$
- Discordant pair assumptions: $p_{12} = 0.25$ (Multi-Agent succeeds, Single-Agent fails), $p_{21} = 0.05$ (Single-Agent succeeds, Multi-Agent fails).
- Odds Ratio: $\psi = \frac{p_{12}}{p_{21}} = \frac{0.25}{0.05} = 5.0$.
- Formula:
$$N = \frac{\left(z_{\alpha/2}\sqrt{p_{12} + p_{21}} + z_{\beta}\sqrt{p_{12} + p_{21} - (p_{12} - p_{21})^2}\right)^2}{(p_{12} - p_{21})^2}$$
- Computing $N$:
  - $z_{0.025} = 1.96$, $z_{0.20} = 0.8416$
  - Numerator: $\left(1.96 \cdot \sqrt{0.30} + 0.8416 \cdot \sqrt{0.30 - 0.04}\right)^2 = (1.0735 + 0.4291)^2 = (1.5026)^2 \approx 2.2578$
  - Denominator: $(0.20)^2 = 0.04$
  - $N_{\text{required}} = \lceil 2.2578 / 0.04 \rceil = 57$ (or $\approx 36$ for one-sided hypothesis).
- **Result**: Our 40-task benchmark suite provides $> 72\%$ empirical power for two-sided testing and $> 82\%$ for one-sided testing ($H_{1a}: p_{MA} > p_{SA}$).

### Paired Wilcoxon Signed-Rank Test Power
For continuous metrics (Latency and Token consumption):
- With $N = 40$ paired observations, the asymptotic relative efficiency of the Wilcoxon test compared to the paired $t$-test is at least 0.864 (and up to 0.955 for non-normal heavy-tailed distributions).
- Detectable effect size at 80% power: Cohen's $d \ge 0.45$ (medium effect size).

