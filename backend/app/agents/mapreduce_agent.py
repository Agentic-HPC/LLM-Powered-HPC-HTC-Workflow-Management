"""
MapReduceAgent: simulates a Hadoop MapReduce-style distributed computation
over the partitioned DataFrame produced by DataAgent.partition_dataset.

This is a *simulation* for demonstration/comparison purposes, not a real
Hadoop cluster - it runs map/reduce logic locally but frames the execution
(and logs) in map -> shuffle -> reduce stages, and reports simulated
per-partition task timing so the platform can visualize the paradigm.

Supports the same two analysis actions as AnalyticsAgent for like-for-like
comparison: "summary" and "groupby_aggregate".
"""
import time
from collections import defaultdict
from typing import Any, Dict, List

import pandas as pd

from app.agents.base_agent import BaseAgent


class MapReduceAgent(BaseAgent):
    name = "mapreduce_agent"

    async def run(self, context: Dict[str, Any]) -> Dict[str, Any]:
        step = context["current_step"]
        action = step["action"]
        params = step["params"]
        partitions: List[pd.DataFrame] = context["partitions"]

        self.log(f"Starting MapReduce job: {len(partitions)} partitions, action={action}")

        stage_timings = {"map": [], "shuffle": 0.0, "reduce": 0.0}

        # ---- MAP phase: each partition processed independently (simulated worker) ----
        mapped: List[Any] = []
        for i, part in enumerate(partitions):
            t0 = time.perf_counter()
            self.log(f"map task {i}: processing partition of {len(part)} rows")
            if action == "groupby_aggregate":
                mapped.append(self._map_groupby(part, params))
            else:
                mapped.append(self._map_summary(part))
            stage_timings["map"].append(round(time.perf_counter() - t0, 4))

        # ---- SHUFFLE phase: group intermediate key/value pairs across partitions ----
        t0 = time.perf_counter()
        self.log("shuffle: grouping intermediate results by key across partitions")
        shuffled: Dict[Any, List[Any]] = defaultdict(list)
        for partial in mapped:
            for k, v in partial.items():
                shuffled[k].append(v)
        stage_timings["shuffle"] = round(time.perf_counter() - t0, 4)

        # ---- REDUCE phase: combine grouped values into final result ----
        t0 = time.perf_counter()
        self.log("reduce: combining shuffled groups into final result")
        if action == "groupby_aggregate":
            result = self._reduce_groupby(shuffled, agg=params.get("agg", "mean"))
        else:
            result = self._reduce_summary(shuffled)
        stage_timings["reduce"] = round(time.perf_counter() - t0, 4)

        self.log(f"MapReduce job complete: {len(partitions)} map tasks, 1 shuffle, 1 reduce")

        context["analytics_result"] = result
        context["analytics_action"] = action
        context["engine_metadata"] = {
            "engine": "mapreduce",
            "partitions": len(partitions),
            "stage_timings": stage_timings,
        }
        return context

    # ---- map functions: emit (key, partial_value) pairs per partition ----
    @staticmethod
    def _map_groupby(df: pd.DataFrame, params: Dict[str, Any]) -> Dict[Any, Any]:
        group_col, value_col = params["group_col"], params["value_col"]
        agg = params.get("agg", "mean")
        if agg == "count" or not value_col or value_col not in df.columns:
            counts = df.groupby(group_col).size()
            return {k: (0.0, int(cnt), 0.0, 0.0) for k, cnt in counts.items()}
        grouped = (
            df.dropna(subset=[value_col])
            .groupby(group_col)[value_col]
            .agg(["sum", "count", "min", "max"])
        )
        return {k: (row["sum"], row["count"], row["min"], row["max"]) for k, row in grouped.iterrows()}

    @staticmethod
    def _map_summary(df: pd.DataFrame) -> Dict[str, Any]:
        numeric = df.select_dtypes(include="number")
        return {
            col: (
                float(numeric[col].sum()),
                int(numeric[col].count()),
                float(numeric[col].min()),
                float(numeric[col].max()),
            )
            for col in numeric.columns
        }

    # ---- reduce functions: combine shuffled (key -> [partial values]) into final result ----
    @staticmethod
    def _reduce_groupby(shuffled: Dict[Any, List[Any]], agg: str = "mean") -> List[Dict[str, Any]]:
        out = []
        for key, partials in shuffled.items():
            total_sum = sum(float(p[0]) for p in partials)
            total_count = sum(int(p[1]) for p in partials)
            if agg == "sum":
                val = round(total_sum, 3)
            elif agg == "max":
                val = round(max(float(p[3]) for p in partials), 3)
            elif agg == "min":
                val = round(min(float(p[2]) for p in partials), 3)
            elif agg == "count":
                val = int(total_count)
            else:
                val = round(total_sum / total_count, 3) if total_count else 0
            out.append({"group": key, "value": val})
        if agg in ("max", "sum", "count"):
            out.sort(key=lambda r: r["value"], reverse=True)
        elif agg == "min":
            out.sort(key=lambda r: r["value"])
        return out

    @staticmethod
    def _reduce_summary(shuffled: Dict[str, List[Any]]) -> Dict[str, Any]:
        out = {}
        for col, partials in shuffled.items():
            total_sum = sum(float(p[0]) for p in partials)
            total_count = sum(int(p[1]) for p in partials)
            mins = [float(p[2]) for p in partials]
            maxs = [float(p[3]) for p in partials]
            out[col] = {
                "mean": round(total_sum / total_count, 3) if total_count else 0,
                "count": int(total_count),
                "min": round(min(mins), 3) if mins else None,
                "max": round(max(maxs), 3) if maxs else None,
            }
        return out
