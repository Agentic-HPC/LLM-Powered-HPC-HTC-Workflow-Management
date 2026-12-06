"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppLayout } from "@/components/AppLayout";
import { jobsApi, Job } from "@/lib/api";
import { StatusBadge } from "@/components/StatusBadge";

export default function JobsPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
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

  return (
    <AppLayout>
      <h1 className="text-2xl font-semibold mb-1">Jobs</h1>
      <p className="text-gray-500 mb-6">Every pipeline run, live or historical.</p>

      <div className="bg-white border border-gray-100 rounded-xl divide-y divide-gray-100">
        {jobs.length === 0 && <div className="p-4 text-sm text-gray-400">No jobs yet.</div>}
        {jobs.map((j) => (
          <Link key={j.id} href={`/jobs/${j.id}`} className="flex items-center justify-between px-4 py-3 hover:bg-gray-50">
            <div>
              <div className="text-sm font-medium">Job #{j.job_number ?? j.id}</div>
              <div className="text-xs text-gray-400 flex items-center gap-2 mt-0.5">
                <span>{new Date(j.created_at).toLocaleString()}</span>
                <span className="bg-gray-100 px-1.5 py-0.5 rounded capitalize">
                  {j.architecture === "single_agent" ? "single-agent" : "multi-agent"}
                </span>
                <span className="bg-gray-100 px-1.5 py-0.5 rounded capitalize">{j.processing_paradigm}</span>
              </div>
              {j.prompt && (
                <div className="text-xs text-gray-500 mt-1 max-w-md truncate">
                  &ldquo;{j.prompt}&rdquo;
                </div>
              )}
            </div>
            <div className="flex items-center gap-3">
              <div className="w-24 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                <div className="h-full bg-brand-500" style={{ width: `${j.progress}%` }} />
              </div>
              <StatusBadge status={j.status} />
              <button
                type="button"
                onClick={(e) => handleRestart(e, j.id)}
                disabled={restartingId === j.id || deletingId === j.id}
                className="px-2.5 py-1 text-xs font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 hover:border-gray-300 disabled:opacity-50 transition-colors shadow-sm"
                title="Restart this job"
              >
                {restartingId === j.id ? "Restarting..." : "Restart"}
              </button>
              <button
                type="button"
                onClick={(e) => handleDelete(e, j.id)}
                disabled={deletingId === j.id || restartingId === j.id}
                className="px-2.5 py-1 text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 transition-colors shadow-sm"
                title="Delete this job"
              >
                {deletingId === j.id ? "Deleting..." : "Delete"}
              </button>
            </div>
          </Link>
        ))}
      </div>
    </AppLayout>
  );
}
