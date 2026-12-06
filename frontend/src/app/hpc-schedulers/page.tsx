"use client";

import { useEffect, useState } from "react";
import { Terminal, Cpu, Play, RefreshCw, ShieldCheck, CheckCircle2, Award, Zap } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { AppLayout } from "@/components/AppLayout";
import { hpcApi } from "@/lib/api";

export default function HPCSchedulersPage() {
  const [activeTab, setActiveTab] = useState<"slurm" | "htcondor" | "react" | "benchmark" | "theory">("slurm");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Slurm State
  const [slurmQueue, setSlurmQueue] = useState<any[]>([]);
  const [slurmJobName, setSlurmJobName] = useState("weather_mpi_sim");
  const [slurmPartition, setSlurmPartition] = useState("mpi");
  const [slurmNodes, setSlurmNodes] = useState(2);
  const [slurmOutput, setSlurmOutput] = useState<any>(null);

  // HTCondor State
  const [condorQueue, setCondorQueue] = useState<any[]>([]);
  const [condorStatus, setCondorStatus] = useState<any[]>([]);
  const [condorSweepCount, setCondorSweepCount] = useState(15);
  const [condorOutput, setCondorOutput] = useState<any>(null);

  // ReAct / Translation State
  const [nlPrompt, setNlPrompt] = useState("Submit a 4 node MPI weather simulation for 3 hours");
  const [reactOutput, setReactOutput] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  // Benchmark State
  const [benchmarkSuite, setBenchmarkSuite] = useState<any[]>([]);
  const [benchmarkCategory, setBenchmarkCategory] = useState<string>("all");
  const [benchmarkResult, setBenchmarkResult] = useState<any>(null);
  const [runningBenchmark, setRunningBenchmark] = useState(false);

  // Theory State
  const [parallelFrac, setParallelFrac] = useState(0.9);
  const [cores, setCores] = useState(32);
  const [amdahlRes, setAmdahlRes] = useState<any>(null);

  function loadSchedulers() {
    hpcApi.getSlurmQueue().then((r) => setSlurmQueue(r.data)).catch(() => {});
    hpcApi.getHTCondorQueue().then((r) => setCondorQueue(r.data)).catch(() => {});
    hpcApi.getHTCondorStatus().then((r) => setCondorStatus(r.data)).catch(() => {});
  }

  useEffect(() => {
    loadSchedulers();
    hpcApi.getBenchmarkSuite().then((r) => setBenchmarkSuite(r.data)).catch(() => {});
    hpcApi.getAmdahl(parallelFrac, cores).then((r) => setAmdahlRes(r.data)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSlurmSubmit() {
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await hpcApi.submitSlurm({
        job_name: slurmJobName,
        partition: slurmPartition,
        nodes: Number(slurmNodes),
        commands: ["echo 'Starting MPI Simulation'", "mpirun -np 8 python3 simulation.py"],
      });
      setSlurmOutput(res.data);
      loadSchedulers();
    } catch (e: any) {
      setErrorMsg("Submission error: " + (e.response?.data?.detail || e.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleCondorSubmit() {
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await hpcApi.submitHTCondor({
        executable: "/usr/bin/python3",
        arguments: "worker_task.py $(Process) --data employees.csv",
        queue_count: Number(condorSweepCount),
      });
      setCondorOutput(res.data);
      loadSchedulers();
    } catch (e: any) {
      setErrorMsg("Condor submit error: " + (e.response?.data?.detail || e.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleRunReAct() {
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await hpcApi.runReAct(nlPrompt);
      setReactOutput(res.data);
    } catch (e: any) {
      setErrorMsg("ReAct error: " + (e.response?.data?.detail || e.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleRunBenchmark() {
    setErrorMsg(null);
    setRunningBenchmark(true);
    try {
      const res = await hpcApi.runBenchmark();
      setBenchmarkResult(res.data);
    } catch (e: any) {
      setErrorMsg("Benchmark error: " + (e.response?.data?.detail || e.message));
    } finally {
      setRunningBenchmark(false);
    }
  }

  function updateTheory(pVal: number, cVal: number) {
    setParallelFrac(pVal);
    setCores(cVal);
    hpcApi.getAmdahl(pVal, Math.max(1, cVal)).then((r) => setAmdahlRes(r.data)).catch(() => {});
  }

  const amdahlCurve = [1, 2, 4, 8, 16, 32, 64, 128].map((s) => ({
    cores: `${s}c`,
    speedup: Number((1 / ((1 - parallelFrac) + parallelFrac / s)).toFixed(2)),
  }));

  const filteredTasks =
    benchmarkCategory === "all"
      ? benchmarkSuite
      : benchmarkSuite.filter((t) => t.category === benchmarkCategory);

  return (
    <AppLayout>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
            <Terminal size={24} className="text-cyan-500" /> HPC &amp; HTC Schedulers
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Batch schedulers (Slurm / HTCondor), ReAct safety loop, 40-task benchmark, and Amdahl scaling theory.
          </p>
        </div>
        <button
          onClick={loadSchedulers}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-cyan-500/50 transition-colors"
        >
          <RefreshCw size={14} className="text-cyan-500" /> Refresh Queues
        </button>
      </div>

      {errorMsg && (
        <div className="mb-5 text-sm text-rose-600 dark:text-rose-300 bg-rose-500/10 border border-rose-500/25 px-4 py-3 rounded-xl">
          {errorMsg}
        </div>
      )}

      {/* Pill Tabs */}
      <div className="flex flex-wrap gap-2 mb-6 p-1.5 glass-card w-fit">
        {[
          { id: "slurm", label: "Slurm (0.2)" },
          { id: "htcondor", label: `HTCondor (${condorStatus.length || 0} slots)` },
          { id: "react", label: "ReAct & Guardrails (0.3-0.5)" },
          { id: "benchmark", label: "40-Task Benchmark (M1)" },
          { id: "theory", label: "Amdahl & Queueing" },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeTab === tab.id
                ? "bg-gradient-to-r from-cyan-500 to-indigo-600 text-white shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: SLURM */}
      {activeTab === "slurm" && (
        <div className="space-y-6">
          <div className="glass-card p-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
              <Cpu size={18} className="text-cyan-500" /> Submit Slurm Job (#SBATCH Generator)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Job Name</label>
                <input
                  type="text"
                  value={slurmJobName}
                  onChange={(e) => setSlurmJobName(e.target.value)}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Partition</label>
                <select
                  value={slurmPartition}
                  onChange={(e) => setSlurmPartition(e.target.value)}
                  className="input-field"
                >
                  <option value="standard">standard</option>
                  <option value="mpi">mpi (parallel tightly coupled)</option>
                  <option value="gpu">gpu (CUDA acceleration)</option>
                  <option value="highmem">highmem (64GB+)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Node Count</label>
                <input
                  type="number"
                  min={1}
                  value={slurmNodes}
                  onChange={(e) => setSlurmNodes(Number(e.target.value))}
                  className="input-field"
                />
              </div>
            </div>
            <button
              onClick={handleSlurmSubmit}
              disabled={loading}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-indigo-600 text-white rounded-xl text-xs font-semibold shadow-glow"
            >
              <Play size={14} /> Submit via sbatch
            </button>
            {slurmOutput && (
              <div className="mt-4 p-4 bg-slate-950 border border-slate-800 rounded-xl text-xs font-mono text-slate-200">
                <div className="text-emerald-400 font-bold mb-2">✓ {slurmOutput.message}</div>
                <pre className="overflow-x-auto">{slurmOutput.generated_script}</pre>
              </div>
            )}
          </div>

          <div className="glass-card p-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-3 flex items-center gap-2">
              <Terminal size={18} className="text-cyan-500" /> Active Slurm Queue (squeue)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400">
                    <th className="py-2">JOBID</th>
                    <th>PARTITION</th>
                    <th>NAME</th>
                    <th>USER</th>
                    <th>ST</th>
                    <th>TIME</th>
                    <th>NODES</th>
                    <th>NODELIST(REASON)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {slurmQueue.map((j) => (
                    <tr key={j.JOBID} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 font-mono font-semibold text-cyan-500">{j.JOBID}</td>
                      <td>
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {j.PARTITION}
                        </span>
                      </td>
                      <td className="font-medium text-slate-900 dark:text-white">{j.NAME}</td>
                      <td className="text-slate-500 dark:text-slate-400">{j.USER}</td>
                      <td>
                        <span className="text-emerald-500 font-semibold">{j.ST}</span>
                      </td>
                      <td className="font-mono">{j.TIME}</td>
                      <td className="font-mono">{j.NODES}</td>
                      <td className="text-slate-400">{j["NODELIST(REASON)"]}</td>
                    </tr>
                  ))}
                  {slurmQueue.length === 0 && (
                    <tr>
                      <td colSpan={8} className="text-center py-6 text-slate-400">
                        Queue is currently empty. Submit a job above to simulate sbatch scheduling.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: HTCONDOR */}
      {activeTab === "htcondor" && (
        <div className="space-y-6">
          <div className="glass-card p-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
              <Zap size={18} className="text-amber-500" /> Submit High-Throughput Job Batch (condor_submit)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Parameterized Sweep Count</label>
                <input
                  type="number"
                  min={1}
                  value={condorSweepCount}
                  onChange={(e) => setCondorSweepCount(Number(e.target.value))}
                  className="input-field"
                />
              </div>
              <div className="flex items-end">
                <button
                  onClick={handleCondorSubmit}
                  disabled={loading}
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-semibold transition-colors"
                >
                  <Play size={14} /> Submit Parameter Sweep
                </button>
              </div>
            </div>
            {condorOutput && (
              <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl text-xs font-mono text-slate-200">
                <div className="text-emerald-400 font-bold mb-2">✓ {condorOutput.message}</div>
                <pre className="overflow-x-auto">{condorOutput.generated_submit}</pre>
              </div>
            )}
          </div>

          <div className="glass-card p-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-3">HTCondor Job Queue (condor_q)</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400">
                    <th className="py-2">ID</th>
                    <th>OWNER</th>
                    <th>SUBMITTED</th>
                    <th>RUN_TIME</th>
                    <th>ST</th>
                    <th>CMD</th>
                    <th>QUEUED JOBS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {condorQueue.map((c, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 font-mono font-semibold text-amber-500">{c.ID}</td>
                      <td>{c.OWNER}</td>
                      <td className="font-mono">{c.SUBMITTED}</td>
                      <td className="font-mono">{c.RUN_TIME}</td>
                      <td>
                        <span className="text-cyan-500 font-semibold">{c.ST}</span>
                      </td>
                      <td className="font-mono text-slate-400">{c.CMD}</td>
                      <td className="font-mono font-semibold">{c.QUEUED_JOBS}</td>
                    </tr>
                  ))}
                  {condorQueue.length === 0 && (
                    <tr>
                      <td colSpan={7} className="text-center py-6 text-slate-400">
                        No active HTCondor jobs.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: REACT AGENT */}
      {activeTab === "react" && (
        <div className="glass-card p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-1">
            Interactive ReAct Reasoning Loop (0.3)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Executes explicit <code className="font-mono text-cyan-500">Thought → Action → Observation</code> steps with automated safety guardrails (0.4).
          </p>
          <div className="mb-4">
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Natural Language Request</label>
            <textarea
              value={nlPrompt}
              onChange={(e) => setNlPrompt(e.target.value)}
              rows={3}
              className="input-field font-mono"
            />
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              onClick={handleRunReAct}
              disabled={loading}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-indigo-600 text-white rounded-xl text-xs font-semibold shadow-glow"
            >
              <Play size={14} /> Execute ReAct Agent
            </button>
            <button
              onClick={() => setNlPrompt("rm -rf /tmp/test && sudo chmod 777 /etc")}
              className="inline-flex items-center gap-2 px-3.5 py-2 border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300 rounded-xl text-xs font-medium hover:bg-rose-500/20"
            >
              <ShieldCheck size={14} /> Test Dangerous Command Guardrail (0.4)
            </button>
          </div>

          {reactOutput && (
            <div className="mt-6 border-t border-slate-200 dark:border-slate-800 pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                ReAct Trace &amp; Outcome
              </h3>
              <div className="p-4 bg-slate-950 text-emerald-400 font-mono text-xs rounded-xl space-y-2 border border-slate-800">
                {reactOutput.react_history?.map((step: any, idx: number) => (
                  <div key={idx} className="border-b border-slate-800 pb-2">
                    <div className="text-amber-400 font-bold">
                      [Step {step.step}] Thought: {step.thought}
                    </div>
                    <div className="text-cyan-300">
                      &gt; Action: {step.action} ({JSON.stringify(step.action_input)})
                    </div>
                    <div className="text-slate-100">&lt; Observation: {step.observation}</div>
                  </div>
                ))}
                <div className="text-white font-bold pt-1">Result: {reactOutput.final_answer}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: 40-TASK BENCHMARK */}
      {activeTab === "benchmark" && (
        <div className="glass-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Award size={18} className="text-cyan-500" /> Module 1: 40-Task Benchmark Suite
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Equal token budget (2,048 tokens/task), strict retry policy (max 3), McNemar paired analysis.
              </p>
            </div>
            <button
              onClick={handleRunBenchmark}
              disabled={runningBenchmark}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-indigo-600 text-white rounded-xl text-xs font-semibold shadow-glow"
            >
              <Play size={14} /> {runningBenchmark ? "Evaluating..." : "Run Complete Benchmark"}
            </button>
          </div>

          {benchmarkResult && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
              <div className="p-4 bg-emerald-500/10 border border-emerald-500/25 rounded-xl text-center">
                <div className="text-2xl font-bold text-emerald-500">
                  {benchmarkResult.benchmark_summary?.multi_agent_pass_rate}
                </div>
                <div className="text-xs text-slate-400 mt-1">Multi-Agent Architecture</div>
              </div>
              <div className="p-4 bg-cyan-500/10 border border-cyan-500/25 rounded-xl text-center">
                <div className="text-2xl font-bold text-cyan-500">
                  {benchmarkResult.benchmark_summary?.single_agent_pass_rate}
                </div>
                <div className="text-xs text-slate-400 mt-1">Single-Agent Architecture</div>
              </div>
              <div className="p-4 bg-indigo-500/10 border border-indigo-500/25 rounded-xl text-center">
                <div className="text-2xl font-bold text-indigo-400">
                  {benchmarkResult.benchmark_summary?.react_pass_rate}
                </div>
                <div className="text-xs text-slate-400 mt-1">ReAct Agent Loop</div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-1.5 mb-3">
            {["all", "submit", "monitor", "recover", "analyse"].map((cat) => (
              <button
                key={cat}
                onClick={() => setBenchmarkCategory(cat)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium capitalize ${
                  benchmarkCategory === cat
                    ? "bg-cyan-500/20 text-cyan-600 dark:text-cyan-300 border border-cyan-500/30"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-500"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="max-h-96 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2.5 px-3">Task ID</th>
                  <th>Category</th>
                  <th>Target</th>
                  <th>Natural Language Prompt</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {filteredTasks.map((t) => (
                  <tr key={t.task_id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-3 font-mono font-semibold text-cyan-500">{t.task_id}</td>
                    <td>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold ${
                          t.category === "submit"
                            ? "bg-cyan-500/15 text-cyan-500"
                            : t.category === "monitor"
                            ? "bg-amber-500/15 text-amber-500"
                            : t.category === "recover"
                            ? "bg-rose-500/15 text-rose-500"
                            : "bg-emerald-500/15 text-emerald-500"
                        }`}
                      >
                        {t.category}
                      </span>
                    </td>
                    <td className="font-semibold text-slate-700 dark:text-slate-300">{t.target_system}</td>
                    <td className="text-slate-600 dark:text-slate-300">{t.prompt}</td>
                    <td>
                      <span className="inline-flex items-center gap-1 text-emerald-500 font-semibold">
                        <CheckCircle2 size={13} /> Evaluated
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: THEORY */}
      {activeTab === "theory" && (
        <div className="glass-card p-5 space-y-6">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-1">
              Amdahl&apos;s Law Interactive Speedup Simulator
            </h2>
            <p className="text-xs text-slate-400 mb-5">
              Formula: <code className="font-mono text-cyan-500">S(s) = 1 / ((1 - p) + (p / s))</code> &mdash; Drag the slider to see real-time scaling limits.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-2">
                  Parallel Fraction p: <span className="text-cyan-500 font-mono">{parallelFrac} ({Math.round(parallelFrac * 100)}%)</span>
                </label>
                <input
                  type="range"
                  min="0.5"
                  max="0.99"
                  step="0.01"
                  value={parallelFrac}
                  onChange={(e) => updateTheory(Number(e.target.value), cores)}
                  className="w-full accent-cyan-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">Processors / Cores: {cores}</label>
                <input
                  type="number"
                  min={1}
                  max={4096}
                  value={cores}
                  onChange={(e) => updateTheory(parallelFrac, Number(e.target.value))}
                  className="input-field"
                />
              </div>
            </div>

            {amdahlRes && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-center">
                  <div className="text-2xl font-bold font-mono text-cyan-500">{amdahlRes.speedup}x</div>
                  <div className="text-xs text-slate-400 mt-1">Calculated Speedup</div>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-center">
                  <div className="text-2xl font-bold font-mono text-slate-900 dark:text-white">
                    {amdahlRes.max_theoretical_speedup}x
                  </div>
                  <div className="text-xs text-slate-400 mt-1">Max Asymptotic Ceiling</div>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-center">
                  <div className="text-2xl font-bold font-mono text-emerald-500">
                    {Math.round(amdahlRes.parallel_efficiency * 1000) / 10}%
                  </div>
                  <div className="text-xs text-slate-400 mt-1">Parallel Efficiency</div>
                </div>
              </div>
            )}

            <div style={{ height: 240 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={amdahlCurve}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                  <XAxis dataKey="cores" tick={{ fill: "#94a3b8", fontSize: 12 }} />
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
                  <Line type="monotone" dataKey="speedup" name="Speedup (x)" stroke="#06b6d4" strokeWidth={2.5} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
