"""
Statistical Analysis & Pre-Registered Protocol Engine (Module 1).

Implements:
- 1.1 RQ1-RQ3, hypotheses, and pre-registered analysis plan
- Sample size and power calculations for McNemar's Test and Paired Wilcoxon Signed-Rank Test
- Contingency table analysis, odds ratio calculation, and significance testing
"""
import math
from typing import Any, Dict, List, Tuple


def calculate_sample_size_mcnemar(
    alpha: float = 0.05,
    power: float = 0.80,
    p12: float = 0.25,
    p21: float = 0.05,
) -> Dict[str, Any]:
    """
    Computes required sample size N for McNemar's test for paired binary proportions.
    p12 = proportion of pairs where Model A succeeds and Model B fails (discordant)
    p21 = proportion of pairs where Model A fails and Model B succeeds (discordant)
    """
    # Critical z-values
    z_alpha = 1.96  # two-sided alpha=0.05
    z_beta = 0.8416  # power=0.80

    diff = p12 - p21
    if diff == 0:
        raise ValueError("Discordant proportions p12 and p21 cannot be equal")

    numerator = (z_alpha * math.sqrt(p12 + p21) + z_beta * math.sqrt(p12 + p21 - diff**2)) ** 2
    denominator = diff**2
    n_required = math.ceil(numerator / denominator)

    return {
        "alpha": alpha,
        "power": power,
        "p12_discordant": p12,
        "p21_discordant": p21,
        "odds_ratio": round(p12 / p21, 3) if p21 > 0 else "Infinite",
        "minimum_sample_size_required": n_required,
        "is_40_tasks_sufficient": n_required <= 40,
        "interpretation": f"A sample of N={n_required} paired tasks provides {int(power*100)}% power to detect an odds ratio of {round(p12/p21, 2)} at alpha={alpha}.",
    }


def mcnemar_test(contingency_table: Dict[str, int]) -> Dict[str, Any]:
    """
    Performs McNemar's Test with continuity correction for paired binary classifications.
    contingency_table keys:
      'a': Model 1 success, Model 2 success (concordant)
      'b': Model 1 success, Model 2 fail    (discordant)
      'c': Model 1 fail,    Model 2 success (discordant)
      'd': Model 1 fail,    Model 2 fail    (concordant)
    """
    a = contingency_table.get("a", 0)
    b = contingency_table.get("b", 0)
    c = contingency_table.get("c", 0)
    d = contingency_table.get("d", 0)
    total = a + b + c + d

    discordant_sum = b + c
    if discordant_sum == 0:
        return {
            "statistic": 0.0,
            "p_value": 1.0,
            "odds_ratio": 1.0,
            "significant": False,
            "message": "No discordant pairs between the two architectures.",
        }

    # Chi-square statistic with Edwards' continuity correction: (|b - c| - 1)^2 / (b + c)
    chi2 = ((abs(b - c) - 1.0) ** 2) / discordant_sum if abs(b - c) >= 1 else 0.0

    # Approximate two-tailed p-value from chi-square distribution with 1 df
    # CDF for chi2(1): 1 - erf(sqrt(chi2 / 2))
    p_val = math.erfc(math.sqrt(chi2 / 2.0))

    odds_ratio = (b / c) if c > 0 else float("inf")

    # 95% confidence interval for Odds Ratio: exp(ln(OR) +/- 1.96 * sqrt(1/b + 1/c))
    if b > 0 and c > 0:
        se = math.sqrt((1.0 / b) + (1.0 / c))
        ci_lower = math.exp(math.log(odds_ratio) - 1.96 * se)
        ci_upper = math.exp(math.log(odds_ratio) + 1.96 * se)
        ci_str = f"[{round(ci_lower, 3)}, {round(ci_upper, 3)}]"
    else:
        ci_str = "[N/A, N/A]"

    return {
        "total_pairs": total,
        "contingency_table": {"both_success (a)": a, "m1_only (b)": b, "m2_only (c)": c, "both_fail (d)": d},
        "chi2_statistic": round(chi2, 4),
        "degrees_of_freedom": 1,
        "p_value": round(p_val, 5),
        "odds_ratio": round(odds_ratio, 4) if odds_ratio != float("inf") else "inf",
        "odds_ratio_95_ci": ci_str,
        "statistically_significant": p_val < 0.05,
        "test_name": "McNemar's Chi-Square Test (Continuity Corrected)",
    }


def paired_wilcoxon_signed_rank_test(x: List[float], y: List[float]) -> Dict[str, Any]:
    """
    Performs the Wilcoxon Signed-Rank Test for paired continuous samples (e.g. Latency or Tokens).
    Hypothesis: Median difference between paired distributions is zero.
    """
    if len(x) != len(y):
        raise ValueError(f"Lengths must match: len(x)={len(x)} vs len(y)={len(y)}")

    # Step 1: Compute non-zero differences
    diffs = [(xi - yi) for xi, yi in zip(x, y) if (xi - yi) != 0.0]
    n = len(diffs)

    if n == 0:
        return {
            "n_non_zero_diffs": 0,
            "statistic_W": 0.0,
            "p_value": 1.0,
            "rank_biserial_r": 0.0,
            "statistically_significant": False,
            "message": "All paired differences are exactly zero.",
        }

    # Step 2: Rank absolute differences
    sorted_diffs = sorted(diffs, key=lambda d: abs(d))
    abs_vals = [abs(d) for d in sorted_diffs]

    # Assign ranks with average rank for ties
    ranks = [0.0] * n
    i = 0
    while i < n:
        j = i
        while j < n and abs_vals[j] == abs_vals[i]:
            j += 1
        avg_rank = (i + 1 + j) / 2.0
        for k in range(i, j):
            ranks[k] = avg_rank
        i = j

    # Step 3: Compute sum of positive and negative ranks
    w_plus = sum(ranks[k] for k in range(n) if sorted_diffs[k] > 0)
    w_minus = sum(ranks[k] for k in range(n) if sorted_diffs[k] < 0)
    w_stat = min(w_plus, w_minus)

    # Step 4: Normal approximation for n >= 15
    mean_w = (n * (n + 1)) / 4.0
    sigma_w = math.sqrt((n * (n + 1) * (2 * n + 1)) / 24.0)
    z = (w_stat - mean_w) / sigma_w if sigma_w > 0 else 0.0

    # Two-tailed p-value
    p_val = math.erfc(abs(z) / math.sqrt(2.0))

    # Effect size: Rank-biserial correlation r = (W+ - W-) / (W+ + W-)
    rank_biserial = (w_plus - w_minus) / (w_plus + w_minus) if (w_plus + w_minus) > 0 else 0.0

    return {
        "n_pairs": len(x),
        "n_non_zero_diffs": n,
        "w_plus": round(w_plus, 2),
        "w_minus": round(w_minus, 2),
        "statistic_W": round(w_stat, 2),
        "z_score": round(z, 4),
        "p_value": round(p_val, 5),
        "effect_size_rank_biserial_r": round(rank_biserial, 4),
        "statistically_significant": p_val < 0.05,
        "test_name": "Paired Wilcoxon Signed-Rank Test",
    }

