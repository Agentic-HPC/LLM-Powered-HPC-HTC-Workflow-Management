"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Search, Sparkles, MessageSquare, Terminal, Workflow, ListChecks, Database, Server,
  ShieldCheck, LayoutDashboard, Play, X,
} from "lucide-react";
import { jobsApi } from "@/lib/api";

const ROUTES = [
  { href: "/dashboard", label: "Dashboard · Mission Control", icon: LayoutDashboard, hint: "Overview & live metrics" },
  { href: "/prompt-studio", label: "Prompt Studio · AI Planner", icon: Sparkles, hint: "Build & preview plans" },
  { href: "/chat", label: "AI Chat · Multi-Turn Assistant", icon: MessageSquare, hint: "Continuous context-aware chat" },
  { href: "/hpc-schedulers", label: "HPC Schedulers · Slurm & HTCondor", icon: Terminal, hint: "Batch queues, ReAct, Benchmarks" },
  { href: "/workflows", label: "Workflows · Saved Pipelines", icon: Workflow, hint: "Replay reusable workflows" },
  { href: "/jobs", label: "Jobs · Execution Queue", icon: ListChecks, hint: "Inspect, restart, delete jobs" },
  { href: "/datasets", label: "Datasets · Schema Explorer", icon: Database, hint: "Browse CSV schemas" },
  { href: "/cluster", label: "Cluster · Compute Mesh", icon: Server, hint: "CPU/GPU node status" },
  { href: "/admin", label: "Admin · System Stats", icon: ShieldCheck, hint: "Users & platform telemetry" },
];

const QUICK_PROMPTS = [
  "Show me average salary by department",
  "Monthly temperature trend by city",
  "Correlation matrix across employee metrics",
];

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [launching, setLaunching] = useState(false);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  if (!open) return null;

  const filteredRoutes = ROUTES.filter(
    (r) => r.label.toLowerCase().includes(query.toLowerCase()) || r.hint.toLowerCase().includes(query.toLowerCase())
  );

  async function quickRun(promptText: string) {
    if (!promptText.trim()) return;
    setLaunching(true);
    try {
      const resp = await jobsApi.create({ prompt: promptText, architecture: "multi_agent", processing_paradigm: "pandas" });
      onClose();
      router.push(`/jobs/${resp.data.id}`);
    } finally {
      setLaunching(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-slate-950/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <Search size={18} className="text-cyan-500 shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "Enter" && query.trim() && filteredRoutes.length === 0) {
                quickRun(query);
              }
            }}
            placeholder="Jump to a page or type a natural-language prompt to run..."
            className="w-full bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          <button onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
            <X size={16} />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2 space-y-3">
          {query.trim().length > 3 && (
            <div className="px-2 pt-1">
              <button
                onClick={() => quickRun(query)}
                disabled={launching}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-left transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <Play size={15} className="text-cyan-500" />
                  <span className="text-sm font-medium text-cyan-700 dark:text-cyan-300">
                    {launching ? "Launching job..." : `Run prompt as new job: "${query}"`}
                  </span>
                </div>
                <span className="text-[11px] font-mono text-cyan-600 dark:text-cyan-400">Enter</span>
              </button>
            </div>
          )}

          <div>
            <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Navigate
            </div>
            <div className="space-y-0.5">
              {filteredRoutes.map(({ href, label, icon: Icon, hint }) => (
                <button
                  key={href}
                  onClick={() => {
                    onClose();
                    router.push(href);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800/80 text-left transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <Icon size={16} className="text-cyan-500" />
                    <span className="text-sm font-medium text-slate-800 dark:text-slate-200">{label}</span>
                  </div>
                  <span className="text-xs text-slate-400">{hint}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              1-Click Sample Jobs
            </div>
            <div className="space-y-0.5">
              {QUICK_PROMPTS.map((p) => (
                <button
                  key={p}
                  onClick={() => quickRun(p)}
                  disabled={launching}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800/80 text-left transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <Sparkles size={15} className="text-indigo-400" />
                    <span className="text-sm text-slate-700 dark:text-slate-300">{p}</span>
                  </div>
                  <span className="text-[11px] text-cyan-500 font-medium">Run</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

