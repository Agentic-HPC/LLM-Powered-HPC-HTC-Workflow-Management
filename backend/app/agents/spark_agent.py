"""
SparkAgent: simulates an Apache Spark-style execution over the partitioned
DataFrame - framed as RDD partitions moving through lazy transformation
stages followed by an action, rather than Hadoop's rigid map/shuffle/reduce.
Numerically it reaches the same result as MapReduceAgent (so results are
comparable across paradigms); what differs is the staged execution model
and logging, which is the point of the demonstration.
"""
import time
from collections import defaultdict
from typing import Any, Dict, List

import pandas as pd

from app.agents.base_agent import BaseAgent
from app.agents.mapreduce_agent import MapReduceAgent


class SparkAgent(BaseAgent):
    name = "spark_agent"

    async def run(self, context: Dict[str, Any]) -> Dict[str, Any]:
        step = context["current_step"]
        action = step["action"]
        params = step["params"]
        partitions: List[pd.DataFrame] = context["partitions"]

        self.log(f"Building RDD: {len(partitions)} partitions")
        stage_timings = {}

        # Stage 0: parallelize (the DataFrame partitions "become" RDD partitions)
        t0 = time.perf_counter()
        self.log("Stage 0 [parallelize]: distributing partitions across simulated executors")
        stage_timings["stage_0_parallelize"] = round(time.perf_counter() - t0, 4)

        # Stage 1: mapPartitions transformation (lazy - executed per partition)
        t0 = time.perf_counter()
        self.log(f"Stage 1 [mapPartitions]: applying transformation to {len(partitions)} partitions")
        mapped = []
        for i, part in enumerate(partitions):
            self.log(f"  executor {i}: transforming partition ({len(part)} rows)")
            if action == "groupby_aggregate":
                mapped.append(MapReduceAgent._map_groupby(part, params))
            else:
                mapped.append(MapReduceAgent._map_summary(part))
        stage_timings["stage_1_mapPartitions"] = round(time.perf_counter() - t0, 4)

        # Stage 2: reduceByKey (shuffle happens implicitly, Spark schedules it as one stage)
        t0 = time.perf_counter()
        self.log("Stage 2 [reduceByKey]: aggregating across the cluster")
        shuffled: Dict[Any, List[Any]] = defaultdict(list)
        for partial in mapped:
            for k, v in partial.items():
                shuffled[k].append(v)

        if action == "groupby_aggregate":
            result = MapReduceAgent._reduce_groupby(shuffled, agg=params.get("agg", "mean"))
        else:
            result = MapReduceAgent._reduce_summary(shuffled)
        stage_timings["stage_2_reduceByKey"] = round(time.perf_counter() - t0, 4)

        # Stage 3: collect (action that triggers the DAG and returns results to driver)
        t0 = time.perf_counter()
        self.log("Stage 3 [collect]: pulling results back to the driver")
        stage_timings["stage_3_collect"] = round(time.perf_counter() - t0, 4)

        self.log(f"Spark job complete: {len(partitions)} partitions across 4 stages")

        context["analytics_result"] = result
        context["analytics_action"] = action
        context["engine_metadata"] = {
            "engine": "spark",
            "partitions": len(partitions),
            "stage_timings": stage_timings,
        }
        return context
