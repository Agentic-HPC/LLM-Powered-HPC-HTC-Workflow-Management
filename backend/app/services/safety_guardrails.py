"""
Safety Guardrails Service: Command sanitization, sandbox boundary enforcement,
and safety basics for AI agents with HPC/HTC system access.

Covers Module 0:
- 0.4 Safety basics for agents with system access (guardrails, command sandboxing,
  prohibited commands, resource bounds, token budget enforcement).
"""
import re
from dataclasses import dataclass
from typing import List, Optional, Tuple


# Explicit blacklist of prohibited shell commands and dangerous tokens
DANGEROUS_PATTERNS = [
    (r"\brm\s+(-[a-zA-Z]*r[a-zA-Z]*f|--recursive|--force)\b", "Dangerous deletion command (rm -rf)"),
    (r"\bsudo\b", "Privilege escalation attempt (sudo)"),
    (r"\bsu\s+", "Privilege escalation attempt (su)"),
    (r"\b(mkfs|dd\s+if=)\b", "Disk formatting or raw block write attempt"),
    (r":\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;", "Fork bomb vulnerability"),
    (r"\bchmod\s+(-[a-zA-Z]*R)?\s*777\b", "Insecure global permission assignment"),
    (r">\s*/dev/(sd[a-z]|nvme[0-9]|null)\b", "Direct writing to system device file"),
    (r"\b(curl|wget)\b.*\|\s*(sh|bash|python)\b", "Remote code piping to shell interpreter"),
    (r"\bchown\b", "File ownership alteration"),
    (r"\b(shutdown|reboot|poweroff|init\s+0)\b", "System shutdown/reboot command"),
    (r"\bkillall\s+-9\b", "Indiscriminate process termination"),
    (r"\b(iptables|ufw|firewall-cmd)\b", "Network firewall alteration"),
    (r"/etc/(passwd|shadow|sudoers)", "Sensitive system credential path access"),
]

ALLOWED_PARTITIONS = {"standard", "gpu", "highmem", "debug", "batch", "mpi"}
MAX_ALLOWED_CPUS = 128
MAX_ALLOWED_WALLTIME_MINUTES = 1440  # 24 hours
DEFAULT_MAX_TOKEN_BUDGET = 2048


@dataclass
class SafetyInspectionResult:
    is_safe: bool
    violation_category: Optional[str] = None
    reason: Optional[str] = None
    sanitized_command: Optional[str] = None


class SystemAccessGuardrails:
    """Enforces safety guardrails for agents issuing commands or allocating resources."""

    def __init__(self, token_budget: int = DEFAULT_MAX_TOKEN_BUDGET):
        self.token_budget = token_budget

    def inspect_command(self, command: str) -> SafetyInspectionResult:
        """Inspects shell commands before execution in HPC/HTC environment."""
        if not command or not command.strip():
            return SafetyInspectionResult(is_safe=False, violation_category="EMPTY_COMMAND", reason="Command cannot be empty")

        for pattern, description in DANGEROUS_PATTERNS:
            if re.search(pattern, command, re.IGNORECASE):
                return SafetyInspectionResult(
                    is_safe=False,
                    violation_category="DANGEROUS_COMMAND",
                    reason=f"Blocked dangerous command pattern: {description}",
                )

        return SafetyInspectionResult(
            is_safe=True,
            violation_category=None,
            reason="Command passed safety audit",
            sanitized_command=command.strip(),
        )

    def validate_resource_bounds(
        self,
        partition: str,
        cpus: int,
        walltime_minutes: int,
        memory_mb: int,
    ) -> Tuple[bool, Optional[str]]:
        """Validates that requested HPC/HTC batch resources do not exceed safety quotas."""
        if partition.lower() not in ALLOWED_PARTITIONS:
            return False, f"Partition '{partition}' is not in approved list: {ALLOWED_PARTITIONS}"

        if cpus < 1 or cpus > MAX_ALLOWED_CPUS:
            return False, f"CPUs requested ({cpus}) must be between 1 and {MAX_ALLOWED_CPUS}"

        if walltime_minutes < 1 or walltime_minutes > MAX_ALLOWED_WALLTIME_MINUTES:
            return False, f"Walltime requested ({walltime_minutes} min) exceeds maximum limit ({MAX_ALLOWED_WALLTIME_MINUTES} min)"

        if memory_mb < 256 or memory_mb > 512 * 1024:  # 512GB cap
            return False, f"Memory requested ({memory_mb} MB) out of allowed envelope (256MB - 512GB)"

        return True, None

    def check_token_budget(self, current_tokens: int) -> Tuple[bool, Optional[str]]:
        """Ensures agent stays within pre-registered token budget."""
        if current_tokens > self.token_budget:
            return False, f"Token budget exceeded: {current_tokens} > limit {self.token_budget}"
        return True, None


system_guardrails = SystemAccessGuardrails()

