"use client";

import { useEffect, useState } from "react";
import { AppLayout } from "@/components/AppLayout";
import { hpcApi } from "@/lib/api";
import { Terminal, Cpu, Play, RefreshCw, ShieldCheck, CheckCircle2, Award, Zap } from "lucide-react";

export default function HPCSchedulersPage() {
  const [activeTab, setActiveTab] = useState<"slurm" | "htcondor" | "react" | "benchmark" | "theory">("slurm");
  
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
      alert("Submission error: " + (e.response?.data?.detail || e.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleCondorSubmit() {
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
      alert("Condor submit error: " + (e.response?.data?.detail || e.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleRunReAct() {
    setLoading(true);
    try {
      const res = await hpcApi.runReAct(nlPrompt);
      setReactOutput(res.data);
    } catch (e: any) {
      alert("ReAct error: " + (e.response?.data?.detail || e.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleRunBenchmark() {
    setRunningBenchmark(true);
    try {
      const res = await hpcApi.runBenchmark();
      setBenchmarkResult(res.data);
    } catch (e: any) {
      alert("Benchmark error: " + (e.response?.data?.detail || e.message));
    } finally {
      setRunningBenchmark(false);
    }
  }

  async function handleUpdateTheory() {
    const res = await hpcApi.getAmdahl(parallelFrac, cores);
    setAmdahlRes(res.data);
  }

  return (
    <AppLayout>
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-2xl font-semibold">HPC & HTC Schedulers (Modules 0 & 1)</h1>
          <p className="text-gray-500 text-sm">
            Batch schedulers (Slurm / HTCondor), ReAct reasoning agent loop, and the 40-task benchmark evaluation.
          </p>
        </div>
        <button
          onClick={loadSchedulers}
          className="flex items-center gap-2 px-3 py-1.5 border border-gray-200 rounded-lg text-sm hover:bg-gray-50"
        >
          <RefreshCw size={15} /> Refresh Queues
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-gray-200 mb-6 gap-2">
        <button
          onClick={() => setActiveTab("slurm")}
          className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
            activeTab === "slurm" ? "border-brand-600 text-brand-600" : "border-transparent text-gray-500 hover:text-gray-700"
          }`}
        >
          Slurm Schedulers (0.2)
        </button>
        <button
          onClick={() => setActiveTab("htcondor")}
          className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
            activeTab === "htcondor" ? "border-brand-600 text-brand-600" : "border-transparent text-gray-500 hover:text-gray-700"
          }`}
        >
          HTCondor Pool (0.2)
        </button>
        <button
          onClick={() => setActiveTab("react")}
          className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
            activeTab === "react" ? "border-brand-600 text-brand-600" : "border-transparent text-gray-500 hover:text-gray-700"
          }`}
        >
          ReAct Agent & Safety (0.3 - 0.5)
        </button>
        <button
          onClick={() => setActiveTab("benchmark")}
          className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
            activeTab === "benchmark" ? "border-brand-600 text-brand-600" : "border-transparent text-gray-500 hover:text-gray-700"
          }`}
        >
          40-Task Benchmark (Module 1)
        </button>
        <button
          onClick={() => setActiveTab("theory")}
          className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
            activeTab === "theory" ? "border-brand-600 text-brand-600" : "border-transparent text-gray-500 hover:text-gray-700"
          }`}
        >
          Amdahl & Queueing Theory
        </button>
      </div>

      {/* TAB 1: SLURM */}
      {activeTab === "slurm" && (
        <div className="space-y-6">
          <div className="bg-white p-5 border border-gray-100 rounded-xl shadow-sm">
            <h2 className="text-base font-semibold mb-3 flex items-center gap-2">
              <Cpu size={18} className="text-brand-600" /> Submit Slurm Job (#SBATCH Generator)
            </h2>
            <div className="grid grid-cols-3 gap-4 mb-4">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Job Name</label>
                <input
                  type="text"
                  value={slurmJobName}
                  onChange={(e) => setSlurmJobName(e.target.value)}
                  className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Partition</label>
                <select
                  value={slurmPartition}
                  onChange={(e) => setSlurmPartition(e.target.value)}
                  className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2"
                >
                  <option value="standard">standard</option>
                  <option value="mpi">mpi (parallel tightly coupled)</option>
                  <option value="gpu">gpu (CUDA acceleration)</option>
                  <option value="highmem">highmem (64GB+)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Node Count</label>
                <input
                  type="number"
                  value={slurmNodes}
                  onChange={(e) => setSlurmNodes(Number(e.target.value))}
                  className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2"
                />
              </div>
            </div>
            <button
              onClick={handleSlurmSubmit}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-lg text-sm font-medium hover:bg-brand-700"
            >
              <Play size={15} /> Submit via sbatch
            </button>
            {slurmOutput && (
              <div className="mt-4 p-4 bg-gray-50 border border-gray-200 rounded-lg text-xs font-mono">
                <div className="text-green-600 font-bold mb-2">✓ {slurmOutput.message}</div>
                <pre>{slurmOutput.generated_script}</pre>
              </div>
            )}
          </div>

          {/* SQUEUE Table */}
          <div className="bg-white p-5 border border-gray-100 rounded-xl shadow-sm">
            <h2 className="text-base font-semibold mb-3 flex items-center gap-2">
              <Terminal size={18} className="text-gray-700" /> Active Slurm Queue (squeue)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-gray-200 text-gray-500">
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
                <tbody className="divide-y divide-gray-100">
                  {slurmQueue.map((j) => (
                    <tr key={j.JOBID} className="hover:bg-gray-50">
                      <td className="py-2 font-mono font-semibold">{j.JOBID}</td>
                      <td><span className="px-2 py-0.5 rounded bg-gray-100 text-gray-700">{j.PARTITION}</span></td>
                      <td className="font-medium text-gray-900">{j.NAME}</td>
                      <td>{j.USER}</td>
                      <td><span className="text-green-600 font-semibold">{j.ST}</span></td>
                      <td>{j.TIME}</td>
                      <td>{j.NODES}</td>
                      <td>{j["NODELIST(REASON)"]}</td>
                    </tr>
                  ))}
                  {slurmQueue.length === 0 && (
                    <tr>
                      <td colSpan={8} className="text-center py-4 text-gray-400">Queue is currently empty.</td>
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
          <div className="bg-white p-5 border border-gray-100 rounded-xl shadow-sm">
            <h2 className="text-base font-semibold mb-3 flex items-center gap-2">
              <Zap size={18} className="text-amber-600" /> Submit High-Throughput Job Batch (condor_submit)
            </h2>
            <div className="grid grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Parameterized Sweep Count</label>
                <input
                  type="number"
                  value={condorSweepCount}
                  onChange={(e) => setCondorSweepCount(Number(e.target.value))}
                  className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2"
                />
              </div>
              <div className="flex items-end">
                <button
                  onClick={handleCondorSubmit}
                  disabled={loading}
                  className="flex items-center gap-2 px-4 py-2 bg-amber-600 text-white rounded-lg text-sm font-medium hover:bg-amber-700"
                >
                  <Play size={15} /> Submit Parameter Sweep
                </button>
              </div>
            </div>
            {condorOutput && (
              <div className="p-4 bg-gray-50 border border-gray-200 rounded-lg text-xs font-mono">
                <div className="text-green-600 font-bold mb-2">✓ {condorOutput.message}</div>
                <pre>{condorOutput.generated_submit}</pre>
              </div>
            )}
          </div>

          {/* CONDOR_Q Table */}
          <div className="bg-white p-5 border border-gray-100 rounded-xl shadow-sm">
            <h2 className="text-base font-semibold mb-3">HTCondor Job Queue (condor_q)</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-gray-200 text-gray-500">
                    <th className="py-2">ID</th>
                    <th>OWNER</th>
                    <th>SUBMITTED</th>
                    <th>RUN_TIME</th>
                    <th>ST</th>
                    <th>CMD</th>
                    <th>QUEUED JOBS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {condorQueue.map((c, idx) => (
                    <tr key={idx} className="hover:bg-gray-50">
                      <td className="py-2 font-mono font-semibold">{c.ID}</td>
                      <td>{c.OWNER}</td>
                      <td>{c.SUBMITTED}</td>
                      <td>{c.RUN_TIME}</td>
                      <td><span className="text-blue-600 font-semibold">{c.ST}</span></td>
                      <td className="font-mono">{c.CMD}</td>
                      <td className="font-semibold text-gray-800">{c.QUEUED_JOBS}</td>
                    </tr>
                  ))}
                  {condorQueue.length === 0 && (
                    <tr>
                      <td colSpan={7} className="text-center py-4 text-gray-400">No active HTCondor jobs.</td>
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
        <div className="space-y-6">
          <div className="bg-white p-5 border border-gray-100 rounded-xl shadow-sm">
            <h2 className="text-base font-semibold mb-2">Interactive ReAct Reasoning Loop (0.3)</h2>
            <p className="text-xs text-gray-500 mb-4">
              Executes explicit <code>Thought &rarr; Action &rarr; Observation</code> iterations with automated safety checks (0.4).
            </p>
            <div className="mb-4">
              <label className="block text-xs font-medium text-gray-600 mb-1">Natural Language Request</label>
              <textarea
                value={nlPrompt}
                onChange={(e) => setNlPrompt(e.target.value)}
                rows={3}
                className="w-full text-sm border border-gray-200 rounded-lg p-3 font-mono"
              />
            </div>
            <div className="flex gap-2">
              <button
                onClick={handleRunReAct}
                disabled={loading}
                className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-lg text-sm font-medium hover:bg-brand-700"
              >
                <Play size={15} /> Execute ReAct Agent
              </button>
              <button
                onClick={() => setNlPrompt("rm -rf /tmp/test && sudo chmod 777 /etc")}
                className="flex items-center gap-2 px-3 py-2 border border-red-200 text-red-600 rounded-lg text-xs hover:bg-red-50"
              >
                <ShieldCheck size={14} /> Test Dangerous Command Guardrail (0.4)
              </button>
            </div>

            {reactOutput && (
              <div className="mt-6 border-t border-gray-100 pt-4">
                <h3 className="text-sm font-semibold mb-2">ReAct History & Final Outcome:</h3>
                <div className="p-4 bg-gray-900 text-green-400 font-mono text-xs rounded-lg space-y-2">
                  {reactOutput.react_history?.map((step: any, idx: number) => (
                    <div key={idx} className="border-b border-gray-800 pb-2">
                      <div className="text-amber-400 font-bold">[Step {step.step}] Thought: {step.thought}</div>
                      <div className="text-blue-300">&gt; Action: {step.action} ({JSON.stringify(step.action_input)})</div>
                      <div className="text-white">&lt; Observation: {step.observation}</div>
                    </div>
                  ))}
                  <div className="text-white font-bold pt-2">Result: {reactOutput.final_answer}</div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: 40-TASK BENCHMARK (MODULE 1) */}
      {activeTab === "benchmark" && (
        <div className="space-y-6">
          <div className="bg-white p-5 border border-gray-100 rounded-xl shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold flex items-center gap-2">
                  <Award size={18} className="text-brand-600" /> Module 1: 40-Task Benchmark Suite & Statistical Analysis
                </h2>
                <p className="text-xs text-gray-500">
                  Equal token budget (2,048 tokens/task), strict retry policy (max 3), McNemar paired contingency analysis.
                </p>
              </div>
              <button
                onClick={handleRunBenchmark}
                disabled={runningBenchmark}
                className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-lg text-sm font-medium hover:bg-brand-700"
              >
                <Play size={15} /> {runningBenchmark ? "Evaluating..." : "Run Complete Benchmark"}
              </button>
            </div>

            {benchmarkResult && (
              <div className="grid grid-cols-3 gap-4 mb-6">
                <div className="p-4 bg-green-50 border border-green-200 rounded-lg text-center">
                  <div className="text-xl font-bold text-green-800">
                    {benchmarkResult.benchmark_summary?.multi_agent_pass_rate}
                  </div>
                  <div className="text-xs text-green-600 font-medium mt-1">Multi-Agent Architecture</div>
                </div>
                <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg text-center">
                  <div className="text-xl font-bold text-blue-800">
                    {benchmarkResult.benchmark_summary?.single_agent_pass_rate}
                  </div>
                  <div className="text-xs text-blue-600 font-medium mt-1">Single-Agent Architecture</div>
                </div>
                <div className="p-4 bg-purple-50 border border-purple-200 rounded-lg text-center">
                  <div className="text-xl font-bold text-purple-800">
                    {benchmarkResult.benchmark_summary?.react_pass_rate}
                  </div>
                  <div className="text-xs text-purple-600 font-medium mt-1">ReAct Agent Loop</div>
                </div>
              </div>
            )}

            {/* Benchmark Task List */}
            <div className="max-h-96 overflow-y-auto border border-gray-200 rounded-lg">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 bg-gray-50 border-b border-gray-200 text-gray-500">
                  <tr>
                    <th className="py-2.5 px-3">Task ID</th>
                    <th>Category</th>
                    <th>Target</th>
                    <th>Natural Language Prompt</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {benchmarkSuite.map((t) => (
                    <tr key={t.task_id} className="hover:bg-gray-50">
                      <td className="py-2 px-3 font-mono font-semibold">{t.task_id}</td>
                      <td>
                        <span className={`px-2 py-0.5 rounded text-[11px] uppercase font-bold ${
                          t.category === "submit" ? "bg-blue-100 text-blue-700" :
                          t.category === "monitor" ? "bg-amber-100 text-amber-700" :
                          t.category === "recover" ? "bg-red-100 text-red-700" : "bg-green-100 text-green-700"
                        }`}>
                          {t.category}
                        </span>
                      </td>
                      <td className="font-semibold text-gray-700">{t.target_system}</td>
                      <td className="text-gray-800">{t.prompt}</td>
                      <td>
                        <span className="flex items-center gap-1 text-green-600 font-semibold">
                          <CheckCircle2 size={13} /> Evaluated
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: THEORY */}
      {activeTab === "theory" && (
        <div className="bg-white p-5 border border-gray-100 rounded-xl shadow-sm space-y-6">
          <div>
            <h2 className="text-base font-semibold mb-2">Amdahl&apos;s Law Speedup Calculator</h2>
            <p className="text-xs text-gray-500 mb-4">
              Formula: <code>S(s) = 1 / ((1 - p) + (p / s))</code> &mdash; Calculates theoretical speedup limit.
            </p>
            <div className="grid grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  Parallel Fraction p: {parallelFrac} ({parallelFrac * 100}%)
                </label>
                <input
                  type="range"
                  min="0.5"
                  max="0.99"
                  step="0.01"
                  value={parallelFrac}
                  onChange={(e) => {
                    setParallelFrac(Number(e.target.value));
                    handleUpdateTheory();
                  }}
                  className="w-full"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Processors / Cores: {cores}</label>
                <input
                  type="number"
                  value={cores}
                  onChange={(e) => {
                    setCores(Number(e.target.value));
                    handleUpdateTheory();
                  }}
                  className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2"
                />
              </div>
            </div>
            {amdahlRes && (
              <div className="grid grid-cols-3 gap-4 p-4 bg-gray-50 border border-gray-200 rounded-lg text-center">
                <div>
                  <div className="text-2xl font-bold text-brand-600">{amdahlRes.speedup}x</div>
                  <div className="text-xs text-gray-500 mt-1">Calculated Speedup</div>
                </div>
                <div>
                  <div className="text-2xl font-bold text-gray-800">{amdahlRes.max_theoretical_speedup}x</div>
                  <div className="text-xs text-gray-500 mt-1">Max Asymptotic Ceiling</div>
                </div>
                <div>
                  <div className="text-2xl font-bold text-green-600">{amdahlRes.parallel_efficiency * 100}%</div>
                  <div className="text-xs text-gray-500 mt-1">Parallel Efficiency</div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </AppLayout>
  );
}
