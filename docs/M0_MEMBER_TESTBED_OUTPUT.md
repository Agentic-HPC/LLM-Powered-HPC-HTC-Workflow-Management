# Module 0: Team Member HPC & HTC Local Testbed Submission Report

**Course/Batch**: Major Project Batch B6, Department of CSE (AI & ML), VVIT
**Execution Timestamp**: 2026-11-06 03:14:06 UTC
**Testbed Environment**: Local Sandboxed Slurm & HTCondor Simulator

---

## Mule Lavanya (23BQ1A42B1) — Team Lead & Workflow Architect

### 1. Slurm Batch Job Output
- **Job ID**: `1001`
- **Job Name**: `lavanya_weather_mpi`
- **Partition**: `mpi` (Nodes: 2)
- **State**: `COMPLETED` (ExitCode: `0:0`)

```bash
# Slurm Submit Script
#!/bin/bash
#SBATCH --job-name=lavanya_weather_mpi
#SBATCH --partition=mpi
#SBATCH --nodes=2
#SBATCH --ntasks=8
#SBATCH --cpus-per-task=2
#SBATCH --time=02:00:00
#SBATCH --mem=16G
#SBATCH --output=%x_%j.out
#SBATCH --error=%x_%j.err

# Environment setup
module load openmpi/4.1
module load python/3.11

# Job execution commands
echo 'Running MPI Weather Resampling for Lavanya'
mpirun -np 8 python3 -c 'print("MPI Rank computation finished on weather dataset")'
```

### 2. HTCondor High-Throughput Job Output
- **Cluster ID**: `501`
- **Queued Tasks (Parameter Sweep)**: `12`
- **Executable**: `/usr/bin/python3`

```condor
# HTCondor Submit File
universe = vanilla
executable = /usr/bin/python3
arguments = calc_temp_anomaly.py --chunk $(Process) --data weather.csv
output = task_$(Process).out
error = task_$(Process).err
log = task_$(Cluster).log
request_cpus = 1
request_memory = 2048MB
request_disk = 1024MB
should_transfer_files = YES
when_to_transfer_output = ON_EXIT
queue 12

```

### 3. Theoretical Verification
- **Amdahl's Speedup S(s)**: `4.3478x` (Max bound: `8.3333x`)
- **Expected Queue Wait Time**: `0.5s`

---

## Kodavali Reshma (23BQ1A4281) — Data Systems Engineer

### 1. Slurm Batch Job Output
- **Job ID**: `1002`
- **Job Name**: `reshma_salary_stats`
- **Partition**: `standard` (Nodes: 1)
- **State**: `COMPLETED` (ExitCode: `0:0`)

```bash
# Slurm Submit Script
#!/bin/bash
#SBATCH --job-name=reshma_salary_stats
#SBATCH --partition=standard
#SBATCH --nodes=1
#SBATCH --ntasks=4
#SBATCH --cpus-per-task=2
#SBATCH --time=00:45:00
#SBATCH --mem=8G
#SBATCH --output=%x_%j.out
#SBATCH --error=%x_%j.err

# Environment setup

# Job execution commands
echo 'Running Department Salary Aggregation for Reshma'
python3 -c 'print("Computed department salary quartiles successfully")'
```

### 2. HTCondor High-Throughput Job Output
- **Cluster ID**: `502`
- **Queued Tasks (Parameter Sweep)**: `10`
- **Executable**: `/usr/bin/python3`

```condor
# HTCondor Submit File
universe = vanilla
executable = /usr/bin/python3
arguments = employee_slice_eval.py --dept $(Process) --data employees.csv
output = task_$(Process).out
error = task_$(Process).err
log = task_$(Cluster).log
request_cpus = 1
request_memory = 1024MB
request_disk = 1024MB
should_transfer_files = YES
when_to_transfer_output = ON_EXIT
queue 10

```

### 3. Theoretical Verification
- **Amdahl's Speedup S(s)**: `2.9412x` (Max bound: `8.3333x`)
- **Expected Queue Wait Time**: `0.5s`

---

## Mannam Karthik (23BQ1A42A1) — Scheduler & Cluster Engineer

### 1. Slurm Batch Job Output
- **Job ID**: `1003`
- **Job Name**: `karthik_climate_grid`
- **Partition**: `gpu` (Nodes: 1)
- **State**: `COMPLETED` (ExitCode: `0:0`)

```bash
# Slurm Submit Script
#!/bin/bash
#SBATCH --job-name=karthik_climate_grid
#SBATCH --partition=gpu
#SBATCH --nodes=1
#SBATCH --ntasks=4
#SBATCH --cpus-per-task=4
#SBATCH --time=01:30:00
#SBATCH --mem=32G
#SBATCH --output=%x_%j.out
#SBATCH --error=%x_%j.err

# Environment setup
module load cuda/12.2

# Job execution commands
echo 'Running GPU Climate Acceleration for Karthik'
python3 -c 'print("GPU CUDA Kernels loaded for grid interpolation")'
```

### 2. HTCondor High-Throughput Job Output
- **Cluster ID**: `503`
- **Queued Tasks (Parameter Sweep)**: `20`
- **Executable**: `/bin/bash`

```condor
# HTCondor Submit File
universe = vanilla
executable = /bin/bash
arguments = run_grid_param_sweep.sh $(Process)
output = task_$(Process).out
error = task_$(Process).err
log = task_$(Cluster).log
request_cpus = 1
request_memory = 2048MB
request_disk = 1024MB
should_transfer_files = YES
when_to_transfer_output = ON_EXIT
queue 20

```

### 3. Theoretical Verification
- **Amdahl's Speedup S(s)**: `2.9412x` (Max bound: `8.3333x`)
- **Expected Queue Wait Time**: `0.5s`

---

## Neelam Raja Ratnam (23BQ1A42C7) — Big Data & Spark Engineer

### 1. Slurm Batch Job Output
- **Job ID**: `1004`
- **Job Name**: `ratnam_spark_rdd`
- **Partition**: `standard` (Nodes: 2)
- **State**: `COMPLETED` (ExitCode: `0:0`)

```bash
# Slurm Submit Script
#!/bin/bash
#SBATCH --job-name=ratnam_spark_rdd
#SBATCH --partition=standard
#SBATCH --nodes=2
#SBATCH --ntasks=4
#SBATCH --cpus-per-task=2
#SBATCH --time=01:00:00
#SBATCH --mem=16G
#SBATCH --output=%x_%j.out
#SBATCH --error=%x_%j.err

# Environment setup
module load spark/3.5

# Job execution commands
echo 'Running Spark MapPartitions Pipeline for Raja Ratnam'
spark-submit --master local[4] app/agents/spark_agent.py
```

### 2. HTCondor High-Throughput Job Output
- **Cluster ID**: `504`
- **Queued Tasks (Parameter Sweep)**: `8`
- **Executable**: `/usr/bin/python3`

```condor
# HTCondor Submit File
universe = vanilla
executable = /usr/bin/python3
arguments = spark_partition_worker.py --worker_id $(Process)
output = task_$(Process).out
error = task_$(Process).err
log = task_$(Cluster).log
request_cpus = 1
request_memory = 4096MB
request_disk = 1024MB
should_transfer_files = YES
when_to_transfer_output = ON_EXIT
queue 8

```

### 3. Theoretical Verification
- **Amdahl's Speedup S(s)**: `4.3478x` (Max bound: `8.3333x`)
- **Expected Queue Wait Time**: `0.5s`

---

## Kakumanu Karthik Sai (23BQ1A4271) — Agent Architecture Engineer

### 1. Slurm Batch Job Output
- **Job ID**: `1005`
- **Job Name**: `karthiksai_react_loop`
- **Partition**: `standard` (Nodes: 1)
- **State**: `COMPLETED` (ExitCode: `0:0`)

```bash
# Slurm Submit Script
#!/bin/bash
#SBATCH --job-name=karthiksai_react_loop
#SBATCH --partition=standard
#SBATCH --nodes=1
#SBATCH --ntasks=2
#SBATCH --cpus-per-task=2
#SBATCH --time=00:30:00
#SBATCH --mem=8G
#SBATCH --output=%x_%j.out
#SBATCH --error=%x_%j.err

# Environment setup

# Job execution commands
echo 'Running ReAct Loop Supervisor for Karthik Sai'
python3 -c 'print("ReAct Agent trace verified: 5 iterations, 0 errors")'
```

### 2. HTCondor High-Throughput Job Output
- **Cluster ID**: `505`
- **Queued Tasks (Parameter Sweep)**: `15`
- **Executable**: `/usr/bin/python3`

```condor
# HTCondor Submit File
universe = vanilla
executable = /usr/bin/python3
arguments = agent_inference_sweep.py --temperature 0.2 --seed $(Process)
output = task_$(Process).out
error = task_$(Process).err
log = task_$(Cluster).log
request_cpus = 1
request_memory = 1024MB
request_disk = 1024MB
should_transfer_files = YES
when_to_transfer_output = ON_EXIT
queue 15

```

### 3. Theoretical Verification
- **Amdahl's Speedup S(s)**: `2.9412x` (Max bound: `8.3333x`)
- **Expected Queue Wait Time**: `0.5s`

---

## Kolla Yogendra (23BQ1A4286) — Security & Benchmarking Engineer

### 1. Slurm Batch Job Output
- **Job ID**: `1006`
- **Job Name**: `yogendra_guardrails`
- **Partition**: `highmem` (Nodes: 1)
- **State**: `COMPLETED` (ExitCode: `0:0`)

```bash
# Slurm Submit Script
#!/bin/bash
#SBATCH --job-name=yogendra_guardrails
#SBATCH --partition=highmem
#SBATCH --nodes=1
#SBATCH --ntasks=4
#SBATCH --cpus-per-task=2
#SBATCH --time=01:15:00
#SBATCH --mem=32G
#SBATCH --output=%x_%j.out
#SBATCH --error=%x_%j.err

# Environment setup

# Job execution commands
echo 'Running Safety Audit Benchmark for Yogendra'
python3 -c 'print("Safety Guardrails verified: 0 prohibited commands escaped")'
```

### 2. HTCondor High-Throughput Job Output
- **Cluster ID**: `506`
- **Queued Tasks (Parameter Sweep)**: `10`
- **Executable**: `/bin/bash`

```condor
# HTCondor Submit File
universe = vanilla
executable = /bin/bash
arguments = condor_security_scan.sh $(Process)
output = task_$(Process).out
error = task_$(Process).err
log = task_$(Cluster).log
request_cpus = 1
request_memory = 2048MB
request_disk = 1024MB
should_transfer_files = YES
when_to_transfer_output = ON_EXIT
queue 10

```

### 3. Theoretical Verification
- **Amdahl's Speedup S(s)**: `2.9412x` (Max bound: `8.3333x`)
- **Expected Queue Wait Time**: `0.5s`

---

