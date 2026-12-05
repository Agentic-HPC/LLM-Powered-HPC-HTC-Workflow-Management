"""
Command Translation Service: Natural language translation to Slurm job scripts,
HTCondor submit descriptions, and SQL queries (grounded in Spider & NL2Bash benchmarks).

Covers Module 0:
- 0.5 Text-to-SQL and command translation (Spider, NL2Bash)
"""
import re
from typing import Any, Dict, List, Optional

from app.services.safety_guardrails import system_guardrails
from app.services.scheduler_service import (
    HTCondorJobSpec,
    SlurmJobSpec,
    generate_condor_submit,
    generate_slurm_script,
)


class CommandTranslator:
    """Translates user natural language prompts to HPC batch scripts, HTC submit files, or SQL."""

    def translate_to_slurm(self, prompt: str, default_partition: str = "standard") -> Dict[str, Any]:
        """Translates natural language to a structured SlurmJobSpec and bash script (NL2Bash)."""
        prompt_lower = prompt.lower()
        job_name = "slurm_job"
        nodes = 1
        ntasks = 1
        cpus_per_task = 1
        time_limit = "01:00:00"
        mem = "4G"
        partition = default_partition
        commands = []
        modules = []

        # Heuristic / intent matching
        if "gpu" in prompt_lower:
            partition = "gpu"
            modules.append("cuda/12.2")
        elif "mpi" in prompt_lower or "parallel" in prompt_lower:
            partition = "mpi"
            nodes = 2
            ntasks = 8
            modules.append("openmpi/4.1")
            commands.append("mpirun -np 8 python3 simulation.py")
        elif "high memory" in prompt_lower or "large memory" in prompt_lower:
            partition = "highmem"
            mem = "64G"

        # Extract node count
        node_match = re.search(r"(\d+)\s+nodes?", prompt_lower)
        if node_match:
            nodes = int(node_match.group(1))

        # Extract core / cpu count
        cpu_match = re.search(r"(\d+)\s+(?:cores?|cpus?)", prompt_lower)
        if cpu_match:
            cpus_per_task = int(cpu_match.group(1))

        # Extract walltime
        time_match = re.search(r"(\d+)\s+(?:hours?|hrs?)", prompt_lower)
        if time_match:
            hrs = int(time_match.group(1))
            time_limit = f"{hrs:02d}:00:00"

        # Domain specific job naming
        if "weather" in prompt_lower:
            job_name = "weather_analysis"
            commands.append("python3 -m app.services.analytics_service weather.csv")
        elif "employee" in prompt_lower or "salary" in prompt_lower:
            job_name = "salary_eval"
            commands.append("python3 -m app.services.analytics_service employees.csv")
        else:
            if not commands:
                commands.append("echo 'HPC Task Execution Started'")
                commands.append("srun hostname")

        spec = SlurmJobSpec(
            job_name=job_name,
            partition=partition,
            nodes=nodes,
            ntasks=ntasks,
            cpus_per_task=cpus_per_task,
            time_limit=time_limit,
            mem=mem,
            commands=commands,
            modules_to_load=modules,
        )

        script_text = generate_slurm_script(spec)
        return {
            "type": "slurm_batch_script",
            "spec": spec.__dict__,
            "generated_script": script_text,
            "target_system": "Slurm",
        }

    def translate_to_htcondor(self, prompt: str) -> Dict[str, Any]:
        """Translates natural language to an HTCondor submit description file."""
        prompt_lower = prompt.lower()
        queue_count = 10
        executable = "/usr/bin/python3"
        arguments = "worker_task.py $(Process)"
        request_cpus = 1
        request_memory = "2048MB"

        # Parameter sweep detection
        sweep_match = re.search(r"(\d+)\s+(?:jobs?|tasks?|runs?|instances?|iterations?)", prompt_lower)
        if sweep_match:
            queue_count = int(sweep_match.group(1))

        if "weather" in prompt_lower:
            arguments = "process_weather.py --station $(Process) --data weather.csv"
        elif "employee" in prompt_lower or "salary" in prompt_lower:
            arguments = "calc_salary_slice.py --dept_chunk $(Process) --data employees.csv"

        spec = HTCondorJobSpec(
            executable=executable,
            arguments=arguments,
            universe="vanilla",
            request_cpus=request_cpus,
            request_memory=request_memory,
            queue_count=queue_count,
        )

        submit_text = generate_condor_submit(spec)
        return {
            "type": "htcondor_submit_file",
            "spec": spec.__dict__,
            "generated_submit": submit_text,
            "target_system": "HTCondor",
        }

    def translate_to_sql(self, prompt: str, table_name: str = "employees") -> Dict[str, Any]:
        """Translates natural language query to SQL (Spider benchmark principles)."""
        prompt_lower = prompt.lower()
        sql = f"SELECT * FROM {table_name}"

        if "average salary" in prompt_lower and "department" in prompt_lower:
            sql = f"SELECT department, AVG(salary) AS avg_salary FROM {table_name} GROUP BY department"
        elif "maximum temperature" in prompt_lower or "max temp" in prompt_lower:
            sql = f"SELECT location, MAX(temperature) AS max_temp FROM {table_name} GROUP BY location"
        elif "count" in prompt_lower:
            sql = f"SELECT COUNT(*) AS total_count FROM {table_name}"
        elif "highest" in prompt_lower or "top" in prompt_lower:
            sql = f"SELECT * FROM {table_name} ORDER BY salary DESC LIMIT 5"
        elif "salary by department" in prompt_lower:
            sql = f"SELECT department, SUM(salary) AS total_payroll FROM {table_name} GROUP BY department"

        # Safety inspect the query
        safety = system_guardrails.inspect_command(sql)
        return {
            "type": "sql_query",
            "table": table_name,
            "sql": sql,
            "is_safe": safety.is_safe,
        }


command_translator = CommandTranslator()

