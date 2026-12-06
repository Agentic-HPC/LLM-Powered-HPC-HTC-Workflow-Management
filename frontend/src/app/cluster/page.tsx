"use client";

import { useEffect, useState } from "react";
import { Cpu, MonitorSmartphone, Server, RefreshCw } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { clusterApi, ClusterNode } from "@/lib/api";

export default function ClusterPage() {
  const [nodes, setNodes] = useState<ClusterNode[]>([]);
  const [filter, setFilter] = useState<"all" | "idle" | "busy">("all");

  function load() {
    clusterApi.nodes().then((r) => setNodes(r.data));
  }

  useEffect(() => {
    load();
    const interval = setInterval(load, 3000);
    return () => clearInterval(interval);
  }, []);

  const filtered = nodes.filter((n) => (filter === "all" ? true : n.status === filter));

  return (
    <AppLayout>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
            <Server size={24} className="text-amber-500" /> Compute Cluster Mesh
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Simulated HPC/HTC compute nodes. MapReduce and Spark pipelines prioritize GPU/hybrid nodes.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {(["all", "idle", "busy"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium capitalize transition-colors ${
                filter === f
                  ? "bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/40"
                  : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-500"
              }`}
            >
              {f}
            </button>
          ))}
          <button
            onClick={load}
            className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-cyan-500/50"
            title="Refresh cluster"
          >
            <RefreshCw size={14} className="text-cyan-500" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {filtered.map((n) => (
          <div key={n.id} className="glass-card p-5 hover:border-cyan-500/40 transition-all">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div
                  className={`p-2 rounded-xl border ${
                    n.node_type === "gpu"
                      ? "bg-amber-500/10 text-amber-500 border-amber-500/25"
                      : "bg-cyan-500/10 text-cyan-500 border-cyan-500/25"
                  }`}
                >
                  {n.node_type === "gpu" ? <MonitorSmartphone size={18} /> : <Cpu size={18} />}
                </div>
                <div>
                  <div className="font-semibold text-base text-slate-900 dark:text-white">{n.name}</div>
                  <div className="text-xs text-slate-400 capitalize">{n.node_type} architecture</div>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full font-medium capitalize ${
                  n.status === "idle"
                    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25"
                    : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 animate-pulse"
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${n.status === "idle" ? "bg-emerald-500" : "bg-amber-500"}`} />
                {n.status}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/70 dark:border-slate-800">
                <div className="text-xl font-bold font-mono text-slate-900 dark:text-white">{n.cpu_cores}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">CPU Cores</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/70 dark:border-slate-800">
                <div className="text-xl font-bold font-mono text-slate-900 dark:text-white">{n.gpu_count}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">GPUs</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/70 dark:border-slate-800">
                <div className="text-xl font-bold font-mono text-slate-900 dark:text-white">{n.memory_gb}GB</div>
                <div className="text-[11px] text-slate-400 mt-0.5">Memory</div>
              </div>
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="glass-card p-8 col-span-full text-center text-sm text-slate-400">
            {nodes.length === 0 ? "Loading compute nodes..." : "No nodes match that filter."}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
