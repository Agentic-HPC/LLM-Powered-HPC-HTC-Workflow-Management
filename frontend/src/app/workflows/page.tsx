"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Trash2, Play, ChevronDown, ChevronUp, Workflow as WorkflowIcon, Sparkles, Search } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { workflowsApi, jobsApi, Workflow } from "@/lib/api";

export default function WorkflowsPage() {
  const router = useRouter();
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [paradigms, setParadigms] = useState<Record<number, "pandas" | "mapreduce" | "spark">>({});
  const [runningId, setRunningId] = useState<number | null>(null);

  function load() {
    workflowsApi.list().then((r) => setWorkflows(r.data));
  }

  useEffect(load, []);

  async function run(id: number) {
    setRunningId(id);
    try {
      const paradigm = paradigms[id] || "pandas";
      const resp = await jobsApi.create({ workflow_id: id, processing_paradigm: paradigm });
      router.push(`/jobs/${resp.data.id}`);
    } finally {
      setRunningId(null);
    }
  }

  async function remove(id: number) {
    await workflowsApi.remove(id);
    load();
  }

  const filtered = workflows.filter(
    (w) =>
      w.name.toLowerCase().includes(search.toLowerCase()) ||
      (w.original_prompt || "").toLowerCase().includes(search.toLowerCase())
  );

  return (
    <AppLayout>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
            <WorkflowIcon size={24} className="text-indigo-500" /> Workflows
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Saved, reusable execution DAGs. Replay with any compute paradigm or inspect steps.
          </p>
        </div>
        <Link
          href="/prompt-studio"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-cyan-500 to-indigo-600 shadow-glow"
        >
          <Sparkles size={14} /> New Workflow in Prompt Studio
        </Link>
      </div>

      {workflows.length > 0 && (
        <div className="relative mb-5 max-w-md">
          <Search size={15} className="absolute left-3.5 top-3 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter workflows by name or prompt..."
            className="input-field pl-9"
          />
        </div>
      )}

      {filtered.length === 0 && (
        <div className="glass-card p-10 text-center">
          <p className="text-sm text-slate-400 mb-3">
            {workflows.length === 0 ? "No workflows saved yet." : "No matching workflows."}
          </p>
          {workflows.length === 0 && (
            <Link href="/prompt-studio" className="text-xs font-semibold text-cyan-500 hover:underline">
              Create your first workflow in Prompt Studio →
            </Link>
          )}
        </div>
      )}

      <div className="space-y-3">
        {filtered.map((w) => {
          const isOpen = expandedId === w.id;
          return (
            <div key={w.id} className="glass-card p-5 transition-all hover:border-cyan-500/30">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2.5">
                    <span className="font-semibold text-base text-slate-900 dark:text-white">{w.name}</span>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-medium">
                      {w.definition.length} steps
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {w.description || w.original_prompt}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={paradigms[w.id] || "pandas"}
                    onChange={(e) =>
                      setParadigms((prev) => ({ ...prev, [w.id]: e.target.value as "pandas" | "mapreduce" | "spark" }))
                    }
                    className="px-2.5 py-2 rounded-xl text-xs bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                    title="Select paradigm for replay"
                  >
                    <option value="pandas">Pandas</option>
                    <option value="mapreduce">MapReduce</option>
                    <option value="spark">Spark</option>
                  </select>
                  <button
                    onClick={() => run(w.id)}
                    disabled={runningId === w.id}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/25 border border-cyan-500/30 transition-colors"
                  >
                    <Play size={14} /> {runningId === w.id ? "Running..." : "Run"}
                  </button>
                  <button
                    onClick={() => setExpandedId(isOpen ? null : w.id)}
                    className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                    title="Inspect steps"
                  >
                    {isOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </button>
                  <button
                    onClick={() => remove(w.id)}
                    className="p-2 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20"
                    title="Delete workflow"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>

              {isOpen && (
                <div className="mt-4 pt-4 border-t border-slate-200/70 dark:border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  {w.definition.map((step, idx) => (
                    <div key={idx} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
                      <div className="text-[11px] font-bold text-cyan-500 mb-1">Step {idx + 1}</div>
                      <div className="text-xs font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {step.agent}.{step.action}
                      </div>
                      <pre className="text-[11px] font-mono text-slate-400 mt-1 whitespace-pre-wrap">
                        {JSON.stringify(step.params, null, 2)}
                      </pre>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </AppLayout>
  );
}
