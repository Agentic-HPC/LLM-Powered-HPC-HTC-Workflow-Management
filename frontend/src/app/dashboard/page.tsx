"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Sparkles, Play, RotateCw, ArrowUpRight, Workflow as WorkflowIcon,
  ListChecks, Database, Server, Cpu, RefreshCw,
} from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from "recharts";
import { AppLayout } from "@/components/AppLayout";
import {
  datasetsApi, jobsApi, workflowsApi, clusterApi,
  Job, Workflow, Dataset, ClusterNode,
} from "@/lib/api";
import { StatusBadge } from "@/components/StatusBadge";

const QUICK_CHIPS = [
  "Average salary by department",
  "Monthly temperature trend by city",
  "Summarize employees performance and salary",
  "Correlation matrix of employee dataset",
];

export default function DashboardPage() {
  const router = useRouter();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [nodes, setNodes] = useState<ClusterNode[]>([]);
  const [quickPrompt, setQuickPrompt] = useState("");
  const [quickParadigm, setQuickParadigm] = useState<"pandas" | "mapreduce" | "spark">("pandas");
  const [launching, setLaunching] = useState(false);
  const [restartingId, setRestartingId] = useState<number | null>(null);

  const loadAll = useCallback(() => {
    jobsApi.list().then((r) => setJobs(r.data)).catch(() => {});
    workflowsApi.list().then((r) => setWorkflows(r.data)).catch(() => {});
    datasetsApi.list().then((r) => setDatasets(r.data)).catch(() => {});
    clusterApi.nodes().then((r) => setNodes(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    loadAll();
    const timer = setInterval(loadAll, 5000);
    return () => clearInterval(timer);
  }, [loadAll]);

  async function handleQuickLaunch(promptText: string) {
    if (!promptText.trim()) return;
    setLaunching(true);
    try {
      const resp = await jobsApi.create({
        prompt: promptText.trim(),
        architecture: "multi_agent",
        processing_paradigm: quickParadigm,
      });
      router.push(`/jobs/${resp.data.id}`);
    } finally {
      setLaunching(false);
    }
  }

  async function handleRestart(e: React.MouseEvent, id: number) {
    e.preventDefault();
    e.stopPropagation();
    setRestartingId(id);
    try {
      await jobsApi.restart(id);
      loadAll();
    } finally {
      setRestartingId(null);
    }
  }

  const succeededCount = jobs.filter((j) => j.status === "succeeded").length;
  const failedCount = jobs.filter((j) => j.status === "failed").length;
  const runningCount = jobs.filter((j) => j.status === "running" || j.status === "pending").length;
  const idleNodes = nodes.filter((n) => n.status === "idle").length;
  const totalRows = datasets.reduce((acc, d) => acc + (d.row_count || 0), 0);

  const paradigmChart = [
    {
      name: "Pandas",
      succeeded: jobs.filter((j) => j.processing_paradigm === "pandas" && j.status === "succeeded").length,
      other: jobs.filter((j) => j.processing_paradigm === "pandas" && j.status !== "succeeded").length,
    },
    {
      name: "MapReduce",
      succeeded: jobs.filter((j) => j.processing_paradigm === "mapreduce" && j.status === "succeeded").length,
      other: jobs.filter((j) => j.processing_paradigm === "mapreduce" && j.status !== "succeeded").length,
    },
    {
      name: "Spark",
      succeeded: jobs.filter((j) => j.processing_paradigm === "spark" && j.status === "succeeded").length,
      other: jobs.filter((j) => j.processing_paradigm === "spark" && j.status !== "succeeded").length,
    },
  ];

  return (
    <AppLayout>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Mission Control
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Launch multi-agent HPC/HTC pipelines, inspect cluster load, and monitor live job telemetry.
          </p>
        </div>
        <button
          onClick={loadAll}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-cyan-500/50 transition-colors"
        >
          <RefreshCw size={14} className="text-cyan-500" /> Sync Telemetry
        </button>
      </div>

      {/* Hero Quick Launcher */}
      <div className="glass-card p-5 mb-6 border-cyan-500/20 bg-gradient-to-br from-white via-white to-cyan-50/40 dark:from-slate-900/90 dark:via-slate-900/80 dark:to-cyan-950/20">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-600 dark:text-cyan-400 mb-3">
          <Sparkles size={14} /> Instant Pipeline Launcher
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            value={quickPrompt}
            onChange={(e) => setQuickPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleQuickLaunch(quickPrompt);
            }}
            placeholder="Ask anything about your datasets (e.g. 'Average salary by department')..."
            className="input-field flex-1"
          />
          <div className="flex items-center gap-2">
            <select
              value={quickParadigm}
              onChange={(e) => setQuickParadigm(e.target.value as "pandas" | "mapreduce" | "spark")}
              className="px-3 py-2.5 rounded-xl text-xs font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
            >
              <option value="pandas">Pandas</option>
              <option value="mapreduce">MapReduce</option>
              <option value="spark">Spark</option>
            </select>
            <button
              onClick={() => handleQuickLaunch(quickPrompt)}
              disabled={!quickPrompt.trim() || launching}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 disabled:opacity-50 shadow-glow transition-all"
            >
              <Play size={15} /> {launching ? "Dispatching..." : "Run Job"}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <span className="text-[11px] text-slate-400">Try:</span>
          {QUICK_CHIPS.map((chip) => (
            <button
              key={chip}
              onClick={() => setQuickPrompt(chip)}
              className="text-xs px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 hover:bg-cyan-500/15 hover:text-cyan-600 dark:hover:text-cyan-300 text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700/70 transition-colors"
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <MetricCard
          label="Total Jobs"
          value={jobs.length}
          sub={`${succeededCount} ok · ${runningCount} live · ${failedCount} failed`}
          href="/jobs"
          icon={ListChecks}
          accent="text-cyan-500 bg-cyan-500/10 border-cyan-500/20"
        />
        <MetricCard
          label="Saved Workflows"
          value={workflows.length}
          sub="Reusable agent DAGs"
          href="/workflows"
          icon={WorkflowIcon}
          accent="text-indigo-500 bg-indigo-500/10 border-indigo-500/20"
        />
        <MetricCard
          label="Datasets Ready"
          value={datasets.length}
          sub={`${totalRows.toLocaleString()} indexed rows`}
          href="/datasets"
          icon={Database}
          accent="text-emerald-500 bg-emerald-500/10 border-emerald-500/20"
        />
        <MetricCard
          label="Cluster Nodes"
          value={nodes.length}
          sub={`${idleNodes} idle · ${nodes.length - idleNodes} busy`}
          href="/cluster"
          icon={Server}
          accent="text-amber-500 bg-amber-500/10 border-amber-500/20"
        />
      </div>

      {/* Telemetry Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        <div className="glass-card p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-semibold text-sm text-slate-900 dark:text-white">Jobs by Processing Engine</h2>
              <p className="text-xs text-slate-400">Succeeded vs pending/failed executions across paradigms</p>
            </div>
            <Link href="/hpc-schedulers" className="text-xs text-cyan-600 dark:text-cyan-400 hover:underline flex items-center gap-1">
              Open Schedulers <ArrowUpRight size={13} />
            </Link>
          </div>
          <div style={{ height: 210 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={paradigmChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                <XAxis dataKey="name" tick={{ fill: "#94a3b8", fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fill: "#94a3b8", fontSize: 12 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0f172a",
                    borderColor: "#1e293b",
                    borderRadius: "12px",
                    color: "#f8fafc",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="succeeded" name="Succeeded" fill="#06b6d4" radius={[6, 6, 0, 0]} />
                <Bar dataKey="other" name="Other / Failed" fill="#6366f1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-sm text-slate-900 dark:text-white">Compute Nodes</h2>
            <Link href="/cluster" className="text-xs text-cyan-600 dark:text-cyan-400 hover:underline flex items-center gap-1">
              Inspect <ArrowUpRight size={13} />
            </Link>
          </div>
          <div className="space-y-3">
            {nodes.map((n) => (
              <div
                key={n.id}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between"
              >
                <div className="flex items-center gap-2.5">
                  <Cpu size={15} className={n.node_type === "gpu" ? "text-amber-400" : "text-cyan-500"} />
                  <div>
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">{n.name}</div>
                    <div className="text-[11px] text-slate-400">
                      {n.cpu_cores}C · {n.gpu_count} GPU · {n.memory_gb}GB
                    </div>
                  </div>
                </div>
                <span
                  className={`text-[11px] px-2 py-0.5 rounded-full font-medium capitalize ${
                    n.status === "idle"
                      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
                      : "bg-amber-500/15 text-amber-600 dark:text-amber-300 animate-pulse"
                  }`}
                >
                  {n.status}
                </span>
              </div>
            ))}
            {nodes.length === 0 && <p className="text-xs text-slate-400">No cluster nodes seeded yet.</p>}
          </div>
        </div>
      </div>

      {/* Recent Jobs */}
      <div className="glass-card p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-semibold text-base text-slate-900 dark:text-white">Recent Jobs</h2>
            <p className="text-xs text-slate-400">Latest pipeline executions across your cluster</p>
          </div>
          <Link href="/jobs" className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline flex items-center gap-1">
            View all {jobs.length} jobs <ArrowUpRight size={13} />
          </Link>
        </div>

        {jobs.length === 0 && (
          <p className="text-sm text-slate-400 py-4 text-center">
            No jobs yet. Use the Instant Pipeline Launcher above or open Prompt Studio.
          </p>
        )}

        <div className="space-y-2">
          {jobs.slice(0, 6).map((j) => (
            <Link
              key={j.id}
              href={`/jobs/${j.id}`}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-50/70 dark:bg-slate-950/50 hover:bg-slate-100/90 dark:hover:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800/80 transition-all"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    Job #{j.job_number ?? j.id}
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300 capitalize">
                    {j.architecture === "single_agent" ? "single-agent" : "multi-agent"}
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded-md bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 capitalize">
                    {j.processing_paradigm}
                  </span>
                </div>
                {j.prompt && (
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-1">
                    &ldquo;{j.prompt}&rdquo;
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <div className="w-20 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-500 to-indigo-500 transition-all"
                    style={{ width: `${j.progress}%` }}
                  />
                </div>
                <StatusBadge status={j.status} />
                <button
                  type="button"
                  onClick={(e) => handleRestart(e, j.id)}
                  disabled={restartingId === j.id}
                  title="Restart job"
                  className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-cyan-500/50 hover:text-cyan-500 disabled:opacity-50 transition-colors"
                >
                  <RotateCw size={13} className={restartingId === j.id ? "animate-spin" : ""} />
                </button>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </AppLayout>
  );
}

function MetricCard({
  label,
  value,
  sub,
  href,
  icon: Icon,
  accent,
}: {
  label: string;
  value: number;
  sub: string;
  href: string;
  icon: any;
  accent: string;
}) {
  return (
    <Link
      href={href}
      className="glass-card p-5 hover:border-cyan-500/40 hover:-translate-y-0.5 transition-all group"
    >
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
        <div className={`p-2 rounded-xl border ${accent}`}>
          <Icon size={16} />
        </div>
      </div>
      <div className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white group-hover:text-cyan-500 transition-colors">
        {value}
      </div>
      <div className="text-xs text-slate-400 mt-1">{sub}</div>
    </Link>
  );
}
