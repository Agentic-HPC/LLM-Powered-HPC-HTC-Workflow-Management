"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Search, RotateCw, Trash2, ListChecks, Sparkles } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { jobsApi, Job } from "@/lib/api";
import { StatusBadge } from "@/components/StatusBadge";

const STATUS_FILTERS = ["all", "succeeded", "running", "pending", "failed"] as const;
const PARADIGM_FILTERS = ["all", "pandas", "mapreduce", "spark"] as const;

export default function JobsPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [paradigmFilter, setParadigmFilter] = useState<string>("all");
  const [restartingId, setRestartingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  useEffect(() => {
    jobsApi.list().then((r) => setJobs(r.data));
    const interval = setInterval(() => jobsApi.list().then((r) => setJobs(r.data)), 4000);
    return () => clearInterval(interval);
  }, []);

  const handleRestart = async (e: React.MouseEvent, id: number) => {
    e.preventDefault();
    e.stopPropagation();
    setRestartingId(id);
    try {
      await jobsApi.restart(id);
      const res = await jobsApi.list();
      setJobs(res.data);
    } catch (err) {
      console.error("Failed to restart job:", err);
    } finally {
      setRestartingId(null);
    }
  };

  const handleDelete = async (e: React.MouseEvent, id: number) => {
    e.preventDefault();
    e.stopPropagation();
    setDeletingId(id);
    try {
      await jobsApi.remove(id);
      const res = await jobsApi.list();
      setJobs(res.data);
    } catch (err) {
      console.error("Failed to delete job:", err);
    } finally {
      setDeletingId(null);
    }
  };

  const filtered = jobs.filter((j) => {
    if (statusFilter !== "all" && j.status !== statusFilter) return false;
    if (paradigmFilter !== "all" && j.processing_paradigm !== paradigmFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const numStr = `job #${j.job_number ?? j.id}`;
      const matchPrompt = (j.prompt || "").toLowerCase().includes(q);
      if (!numStr.includes(q) && !matchPrompt) return false;
    }
    return true;
  });

  return (
    <AppLayout>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
            <ListChecks size={24} className="text-cyan-500" /> Jobs Queue
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Live &amp; historical pipeline runs. Filter by status, restart failed runs, or delete to renumber.
          </p>
        </div>
        <Link
          href="/prompt-studio"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-cyan-500 to-indigo-600 shadow-glow"
        >
          <Sparkles size={14} /> New Job
        </Link>
      </div>

      {/* Filter & Search Bar */}
      <div className="glass-card p-4 mb-5 space-y-3">
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search size={15} className="absolute left-3.5 top-3 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Job # or prompt..."
              className="input-field pl-9"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_FILTERS.map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium capitalize transition-colors ${
                  statusFilter === st
                    ? "bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/40"
                    : "bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-transparent"
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-slate-400 mr-1">Engine:</span>
            {PARADIGM_FILTERS.map((p) => (
              <button
                key={p}
                onClick={() => setParadigmFilter(p)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium capitalize transition-colors ${
                  paradigmFilter === p
                    ? "bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-500/40"
                    : "bg-slate-100 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border border-transparent"
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          <span className="text-xs text-slate-400">
            Showing {filtered.length} of {jobs.length} jobs
          </span>
        </div>
      </div>

      {/* Job Rows */}
      <div className="glass-card divide-y divide-slate-200/70 dark:divide-slate-800/80 overflow-hidden">
        {filtered.length === 0 && (
          <div className="p-8 text-sm text-slate-400 text-center">No jobs match the current filters.</div>
        )}
        {filtered.map((j) => (
          <Link
            key={j.id}
            href={`/jobs/${j.id}`}
            className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2.5">
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  Job #{j.job_number ?? j.id}
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 capitalize">
                  {j.architecture === "single_agent" ? "single-agent" : "multi-agent"}
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded-md bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 capitalize">
                  {j.processing_paradigm}
                </span>
                <span className="text-[11px] text-slate-400 hidden sm:inline">
                  {new Date(j.created_at).toLocaleString()}
                </span>
              </div>
              {j.prompt && (
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 max-w-2xl truncate">
                  &ldquo;{j.prompt}&rdquo;
                </div>
              )}
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-24 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-500 to-indigo-500 transition-all"
                    style={{ width: `${j.progress}%` }}
                  />
                </div>
                <span className="text-[11px] font-mono text-slate-400 w-8 text-right">{j.progress}%</span>
              </div>

              <StatusBadge status={j.status} />

              <button
                type="button"
                onClick={(e) => handleRestart(e, j.id)}
                disabled={restartingId === j.id || deletingId === j.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl hover:border-cyan-500/50 disabled:opacity-50 transition-colors"
                title="Restart this job"
              >
                <RotateCw size={12} className={restartingId === j.id ? "animate-spin" : ""} />
                {restartingId === j.id ? "..." : "Restart"}
              </button>

              <button
                type="button"
                onClick={(e) => handleDelete(e, j.id)}
                disabled={deletingId === j.id || restartingId === j.id}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/25 rounded-xl hover:bg-rose-500/20 disabled:opacity-50 transition-colors"
                title="Delete this job"
              >
                <Trash2 size={12} />
                {deletingId === j.id ? "..." : "Delete"}
              </button>
            </div>
          </Link>
        ))}
      </div>
    </AppLayout>
  );
}
