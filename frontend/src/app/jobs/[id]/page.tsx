"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft, RotateCw, Trash2, Download, Copy, Check, Terminal,
  BarChart3, Table as TableIcon, CheckCircle2, CircleDot, Volume2, Square,
} from "lucide-react";
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, Cell, ReferenceLine,
} from "recharts";
import { AppLayout } from "@/components/AppLayout";
import { jobsApi, JobDetail } from "@/lib/api";
import { normalizeJobChart } from "@/lib/charts";
import { JobContinuationChat } from "@/components/JobContinuationChat";
import { exportJobAsPdf } from "@/lib/pdf";
import { MarkdownReport } from "@/components/MarkdownReport";
import { StatusBadge } from "@/components/StatusBadge";

const LINE_SERIES_COLORS = [
  "#06b6d4",
  "#6366f1",
  "#10b981",
  "#f59e0b",
  "#ec4899",
  "#8b5cf6",
  "#0ea5e9",
];

const MULTI_AGENT_STAGES = [
  { key: "intent_agent", label: "IntentAgent" },
  { key: "planning_agent", label: "PlanningAgent" },
  { key: "data_agent", label: "DataAgent" },
  { key: "compute", label: "Analytics Engine" },
  { key: "reporting_agent", label: "ReportingAgent" },
];

export default function JobDetailPage() {
  const params = useParams();
  const router = useRouter();
  const jobId = Number(params.id);
  const [job, setJob] = useState<JobDetail | null>(null);
  const [restarting, setRestarting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [viewMode, setViewMode] = useState<"chart" | "table">("chart");
  const [logFilter, setLogFilter] = useState<string>("all");
  const [copied, setCopied] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      setTtsSupported(true);
    }
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const loadJob = useCallback(() => {
    jobsApi.get(jobId).then((r) => setJob(r.data));
  }, [jobId]);

  useEffect(() => {
    loadJob();
  }, [loadJob]);

  const isTerminal = job ? ["succeeded", "failed", "cancelled"].includes(job.status) : false;

  useEffect(() => {
    if (isTerminal) return;
    const interval = setInterval(loadJob, 2000);
    return () => clearInterval(interval);
  }, [isTerminal, loadJob]);

  const handleRestart = async () => {
    setRestarting(true);
    try {
      await jobsApi.restart(jobId);
      loadJob();
    } catch (err) {
      console.error("Failed to restart job:", err);
    } finally {
      setRestarting(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await jobsApi.remove(jobId);
      router.push("/jobs");
    } catch (err) {
      console.error("Failed to delete job:", err);
      setDeleting(false);
    }
  };

  const handleDownloadPdf = () => {
    if (!job?.result) return;
    exportJobAsPdf(job);
  };

  const handleToggleVoiceSummary = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || !job?.result) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }

    const parts: string[] = [];
    parts.push(`Job ${job.job_number ?? job.id} ${job.status}.`);
    if (job.result.report_markdown) {
      const cleanReport = job.result.report_markdown
        .replace(/[#*_`>]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      parts.push(cleanReport);
    } else {
      const normalized = normalizeJobChart(job.result);
      if (normalized && normalized.tableRows.length > 0) {
        const rows = normalized.tableRows.slice(0, 5);
        const summaryRows = rows
          .map((r: Record<string, any>) => Object.entries(r).map(([k, v]) => `${k} ${v}`).join(", "))
          .join(". ");
        parts.push(`Top results: ${summaryRows}.`);
      }
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(parts.join(" "));
    utterance.lang = "en-US";
    utterance.rate = 1.0;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const handleCopyLogs = () => {
    if (!job) return;
    const txt = job.logs.map((l) => `[${new Date(l.created_at).toLocaleTimeString()}] [${l.agent_name}] ${l.message}`).join("\n");
    navigator.clipboard.writeText(txt);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (!job) {
    return (
      <AppLayout>
        <p className="text-sm text-slate-400">Loading job telemetry...</p>
      </AppLayout>
    );
  }

  const normalizedChart = normalizeJobChart(job.result);
  const engineMeta = job.result?.engine_metadata;
  const seenAgents = new Set(job.logs.map((l) => l.agent_name));
  const agentNames = ["all", ...Array.from(seenAgents)];
  const filteredLogs = logFilter === "all" ? job.logs : job.logs.filter((l) => l.agent_name === logFilter);

  const stageDone = (key: string) => {
    if (job.status === "succeeded") return true;
    if (key === "compute") {
      return seenAgents.has("analytics_agent") || seenAgents.has("mapreduce_agent") || seenAgents.has("spark_agent");
    }
    return seenAgents.has(key);
  };

  return (
    <AppLayout>
      <div className="mb-4">
        <Link href="/jobs" className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-cyan-500">
          <ArrowLeft size={13} /> Back to Jobs Queue
        </Link>
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Job #{job.job_number ?? job.id}
            </h1>
            <StatusBadge status={job.status} />
          </div>
          {job.prompt && (
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 italic">&ldquo;{job.prompt}&rdquo;</p>
          )}
          <div className="flex flex-wrap items-center gap-2 mt-3">
            <Tag>{job.architecture === "single_agent" ? "Single-agent" : "Multi-agent"}</Tag>
            <Tag>{job.processing_paradigm}</Tag>
            {job.node_name && <Tag>node: {job.node_name}</Tag>}
            <span className="text-xs font-mono text-slate-400">Progress: {job.progress}%</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {job.result && (
            <>
              <button
                onClick={handleToggleVoiceSummary}
                disabled={!ttsSupported}
                title={ttsSupported ? "Listen to voice summary of results" : "Speech synthesis not supported"}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border transition-colors disabled:opacity-40 ${
                  speaking
                    ? "bg-indigo-600 text-white border-indigo-600 animate-pulse"
                    : "bg-white text-slate-700 border-slate-200 hover:border-indigo-500/50 hover:text-indigo-600"
                }`}
              >
                {speaking ? <Square size={12} /> : <Volume2 size={13} className="text-indigo-500" />}
                {speaking ? "Stop Voice" : "Voice Summary"}
              </button>
              <button
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-cyan-500/50 transition-colors"
              >
                <Download size={13} className="text-cyan-500" /> Export PDF
              </button>
            </>
          )}
          <button
            onClick={handleRestart}
            disabled={restarting || deleting}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-cyan-700 dark:text-cyan-300 bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 rounded-xl disabled:opacity-50 transition-colors"
          >
            <RotateCw size={13} className={restarting ? "animate-spin" : ""} />
            {restarting ? "Restarting..." : "Restart Job"}
          </button>
          <button
            onClick={handleDelete}
            disabled={deleting || restarting}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 rounded-xl disabled:opacity-50 transition-colors"
          >
            <Trash2 size={13} />
            {deleting ? "Deleting..." : "Delete"}
          </button>
        </div>
      </div>

      {/* Interactive Stage Stepper */}
      {job.architecture === "multi_agent" && (
        <div className="glass-card p-4 mb-6">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {MULTI_AGENT_STAGES.map((st, idx) => {
              const done = stageDone(st.key);
              return (
                <div
                  key={st.key}
                  className={`px-3 py-2.5 rounded-xl border flex items-center gap-2 text-xs font-medium transition-all ${
                    done
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                      : "bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-400"
                  }`}
                >
                  {done ? <CheckCircle2 size={14} className="shrink-0" /> : <CircleDot size={14} className="shrink-0" />}
                  <span className="truncate">
                    {idx + 1}. {st.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {job.error_message && (
        <div className="mb-6 text-sm text-rose-600 dark:text-rose-300 bg-rose-500/10 border border-rose-500/25 px-4 py-3 rounded-xl">
          {job.error_message}
        </div>
      )}

      {/* Telemetry & Engine Meta */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        {job.resource_samples.length > 0 && (
          <div className="glass-card p-5 lg:col-span-2">
            <h2 className="font-semibold text-sm text-slate-900 dark:text-white mb-3">
              Simulated Resource Utilization
            </h2>
            <div style={{ height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={job.resource_samples}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                  <XAxis dataKey="elapsed_seconds" tickFormatter={(v) => `${v}s`} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fill: "#94a3b8", fontSize: 11 }} />
                  <Tooltip
                    formatter={(v: number) => `${v}%`}
                    labelFormatter={(v) => `t=${v}s`}
                    contentStyle={{
                      backgroundColor: "#ffffff",
                      borderColor: "#e2e8f0",
                      borderRadius: "12px",
                      color: "#0f172a",
                      fontSize: "12px",
                    }}
                  />
                  <Legend />
                  <Line type="monotone" dataKey="cpu_percent" name="CPU" stroke="#06b6d4" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="gpu_percent" name="GPU" stroke="#f59e0b" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="memory_percent" name="Memory" stroke="#10b981" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {engineMeta && (
          <div className="glass-card p-5">
            <h2 className="font-semibold text-sm text-slate-900 dark:text-white mb-3">Execution Engine</h2>
            <div className="space-y-2 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex justify-between py-1.5 border-b border-slate-200/70 dark:border-slate-800">
                <span>Engine</span>
                <span className="font-semibold text-slate-900 dark:text-white uppercase">{engineMeta.engine}</span>
              </div>
              {engineMeta.partitions !== undefined && (
                <div className="flex justify-between py-1.5 border-b border-slate-200/70 dark:border-slate-800">
                  <span>Partitions</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">{engineMeta.partitions}</span>
                </div>
              )}
              {engineMeta.llm_calls !== undefined && (
                <div className="flex justify-between py-1.5 border-b border-slate-200/70 dark:border-slate-800">
                  <span>LLM Calls</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">{engineMeta.llm_calls}</span>
                </div>
              )}
            </div>
            {engineMeta.stage_timings && (
              <div className="flex flex-wrap gap-1.5 mt-4">
                {Object.entries(engineMeta.stage_timings).map(([stage, timing]: [string, any]) => (
                  <span
                    key={stage}
                    className="text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-2 py-1 rounded-md font-mono"
                  >
                    {stage}: {Array.isArray(timing) ? `${timing.length} tasks` : `${timing}s`}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Result Visualization (Interactive Chart / Table Switcher) */}
      {normalizedChart && (
        <div className="glass-card p-5 mb-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <h2 className="font-semibold text-sm text-slate-900 dark:text-white">Computed Output</h2>
              {normalizedChart.kind === "summary" && normalizedChart.rowCount !== undefined && (
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                  {normalizedChart.rowCount} rows
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <button
                onClick={() => setViewMode("chart")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium ${
                  viewMode === "chart"
                    ? "bg-white dark:bg-slate-800 text-cyan-600 dark:text-cyan-300 shadow-sm"
                    : "text-slate-500"
                }`}
              >
                <BarChart3 size={13} /> Chart
              </button>
              <button
                onClick={() => setViewMode("table")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium ${
                  viewMode === "table"
                    ? "bg-white dark:bg-slate-800 text-cyan-600 dark:text-cyan-300 shadow-sm"
                    : "text-slate-500"
                }`}
              >
                <TableIcon size={13} /> Table
              </button>
            </div>
          </div>

          {viewMode === "chart" && normalizedChart.kind === "bar" && (
            <div style={{ height: 290 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={normalizedChart.rows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                  <XAxis dataKey={normalizedChart.labelKey} tick={{ fill: "#94a3b8", fontSize: 12 }} />
                  <YAxis tick={{ fill: "#94a3b8", fontSize: 12 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#ffffff",
                      borderColor: "#e2e8f0",
                      borderRadius: "12px",
                      color: "#0f172a",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey={normalizedChart.valueKey} fill="#06b6d4" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {viewMode === "chart" && normalizedChart.kind === "line" && (
            <div>
              {normalizedChart.seriesKeys.length > LINE_SERIES_COLORS.length && (
                <p className="text-[11px] text-slate-500 mb-2">
                  Showing {LINE_SERIES_COLORS.length} of {normalizedChart.seriesKeys.length} series in chart &mdash; switch to{" "}
                  <button type="button" onClick={() => setViewMode("table")} className="underline text-cyan-600 font-medium">
                    Table view
                  </button>{" "}
                  or see the report below for all groups.
                </p>
              )}
              <div style={{ height: 290 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={normalizedChart.rows}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                    <XAxis dataKey={normalizedChart.labelKey} minTickGap={24} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                    <YAxis tick={{ fill: "#94a3b8", fontSize: 12 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#ffffff",
                        borderColor: "#e2e8f0",
                        borderRadius: "12px",
                        color: "#0f172a",
                        fontSize: "12px",
                      }}
                    />
                    {normalizedChart.seriesKeys.length > 1 && <Legend />}
                    {normalizedChart.seriesKeys.slice(0, LINE_SERIES_COLORS.length).map((seriesKey, idx) => (
                      <Line
                        key={seriesKey}
                        type="monotone"
                        dataKey={seriesKey}
                        name={seriesKey === "overall_avg" ? "Overall Avg" : seriesKey}
                        stroke={LINE_SERIES_COLORS[idx]}
                        strokeWidth={seriesKey === "overall_avg" ? 3 : 2}
                        dot={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {viewMode === "chart" && normalizedChart.kind === "heatmap" && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
              <div>
                <p className="text-xs font-medium text-slate-500 mb-2.5">Correlation Heatmap Matrix (r ∈ [-1, 1])</p>
                <div className="overflow-x-auto">
                  <div
                    className="inline-grid gap-1.5 min-w-full"
                    style={{
                      gridTemplateColumns: `minmax(100px, auto) repeat(${normalizedChart.columns.length}, minmax(68px, 1fr))`,
                    }}
                  >
                    <div />
                    {normalizedChart.columns.map((col) => (
                      <div key={col} className="text-[11px] font-semibold text-slate-600 text-center truncate px-1" title={col}>
                        {col}
                      </div>
                    ))}
                    {normalizedChart.columns.map((rowCol) => (
                      <div key={rowCol} className="contents">
                        <div className="text-[11px] font-semibold text-slate-600 flex items-center pr-2 truncate" title={rowCol}>
                          {rowCol}
                        </div>
                        {normalizedChart.columns.map((colName) => {
                          const val = normalizedChart.matrix[rowCol]?.[colName] ?? 0;
                          const intensity = Math.min(1, Math.abs(val));
                          const bg =
                            val >= 0
                              ? `rgba(6, 182, 212, ${0.1 + intensity * 0.72})`
                              : `rgba(244, 63, 94, ${0.1 + intensity * 0.72})`;
                          const fg = intensity >= 0.55 ? "#ffffff" : "#0f172a";
                          return (
                            <div
                              key={`${rowCol}-${colName}`}
                              title={`${rowCol} vs ${colName}: ${val}`}
                              className="h-12 rounded-lg flex items-center justify-center font-mono text-xs font-semibold border border-slate-200/70 transition-transform hover:scale-[1.02]"
                              style={{ backgroundColor: bg, color: fg }}
                            >
                              {val.toFixed(3)}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-500 mb-2.5">Pairwise Correlation Coefficients</p>
                <div style={{ height: 240 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={normalizedChart.barRows} margin={{ top: 8, right: 12, left: 0, bottom: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                      <XAxis dataKey="pair" tick={{ fill: "#64748b", fontSize: 10 }} interval={0} angle={-12} textAnchor="end" height={45} />
                      <YAxis domain={[-1, 1]} tick={{ fill: "#64748b", fontSize: 11 }} />
                      <ReferenceLine y={0} stroke="#94a3b8" strokeDasharray="3 3" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#ffffff",
                          borderColor: "#e2e8f0",
                          borderRadius: "12px",
                          color: "#0f172a",
                          fontSize: "12px",
                        }}
                      />
                      <Bar dataKey="correlation" radius={[6, 6, 0, 0]}>
                        {normalizedChart.barRows.map((entry, idx) => (
                          <Cell key={idx} fill={entry.correlation >= 0 ? "#06b6d4" : "#f43f5e"} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {viewMode === "chart" && normalizedChart.kind === "summary" && (
            <div style={{ height: 290 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={normalizedChart.rows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                  <XAxis dataKey="column" tick={{ fill: "#64748b", fontSize: 12 }} />
                  <YAxis tick={{ fill: "#64748b", fontSize: 12 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#ffffff",
                      borderColor: "#e2e8f0",
                      borderRadius: "12px",
                      color: "#0f172a",
                      fontSize: "12px",
                    }}
                  />
                  <Legend />
                  <Bar dataKey="mean" name="Mean" fill="#06b6d4" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="max" name="Max" fill="#6366f1" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {viewMode === "table" && normalizedChart.tableRows.length > 0 && (
            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400">
                    {Object.keys(normalizedChart.tableRows[0]).map((k) => (
                      <th key={k} className="py-2 px-3 font-semibold uppercase">
                        {k}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
                  {normalizedChart.tableRows.map((row: Record<string, any>, idx: number) => (
                    <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      {Object.values(row).map((val: any, cIdx: number) => (
                        <td key={cIdx} className="py-2 px-3 font-mono text-slate-700 dark:text-slate-200">
                          {String(val)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Report */}
      {job.result?.report_markdown && (
        <div className="glass-card p-5 mb-6">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h2 className="font-semibold text-sm text-slate-900 dark:text-white">AI Narrative Report</h2>
            <button
              onClick={handleToggleVoiceSummary}
              disabled={!ttsSupported}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors disabled:opacity-40 ${
                speaking
                  ? "bg-indigo-600 text-white border-indigo-600"
                  : "bg-slate-50 text-slate-600 border-slate-200 hover:border-indigo-400 hover:text-indigo-600"
              }`}
            >
              {speaking ? <Square size={11} /> : <Volume2 size={12} className="text-indigo-500" />}
              {speaking ? "Stop Speaking" : "Listen"}
            </button>
          </div>
          <MarkdownReport content={job.result.report_markdown} />
        </div>
      )}

      {/* Continuation Chat (available after job succeeds) */}
      {job.status === "succeeded" && <JobContinuationChat job={job} />}

      {/* Agent Log Terminal */}
      <div className="glass-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <Terminal size={16} className="text-cyan-500" />
            <h2 className="font-semibold text-sm text-slate-900 dark:text-white">Agent Execution Log</h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {agentNames.map((ag) => (
              <button
                key={ag}
                onClick={() => setLogFilter(ag)}
                className={`px-2 py-1 rounded-lg text-[11px] font-mono transition-colors ${
                  logFilter === ag
                    ? "bg-cyan-500/20 text-cyan-700 dark:text-cyan-300"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                }`}
              >
                {ag}
              </button>
            ))}
            <button
              onClick={handleCopyLogs}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-cyan-500"
            >
              {copied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>

        <div className="rounded-xl bg-slate-950 text-slate-200 p-4 space-y-1.5 font-mono text-xs max-h-80 overflow-y-auto border border-slate-800">
          {filteredLogs.map((l, i) => (
            <div key={i} className="flex flex-wrap gap-2">
              <span className="text-slate-500">{new Date(l.created_at).toLocaleTimeString()}</span>
              <span className="text-cyan-400 font-semibold">[{l.agent_name}]</span>
              <span className="text-slate-200">{l.message}</span>
            </div>
          ))}
          {filteredLogs.length === 0 && <div className="text-slate-500">No logs yet.</div>}
        </div>
      </div>
    </AppLayout>
  );
}

function Tag({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-xs font-medium bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border border-cyan-500/25 px-2.5 py-1 rounded-lg capitalize">
      {children}
    </span>
  );
}
