"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Sparkles, Play, BookmarkPlus, Cpu, Layers, Eye, CheckCircle2, ArrowRight, Mic, MicOff } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { promptsApi, workflowsApi, jobsApi } from "@/lib/api";

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: any) => void) | null;
  onerror: ((event: any) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const PROMPT_TEMPLATES = [
  { label: "Salary by Dept", prompt: "Show me average salary by department" },
  { label: "Weather Over Time", prompt: "Show me monthly temperature trend by city" },
  { label: "Salary Correlation", prompt: "Compute correlation matrix for employees dataset" },
  { label: "Employee Summary", prompt: "Summarize employee salary and performance metrics" },
];

function PromptStudioContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [prompt, setPrompt] = useState("");
  const [architecture, setArchitecture] = useState<"multi_agent" | "single_agent">("multi_agent");
  const [paradigm, setParadigm] = useState<"pandas" | "mapreduce" | "spark">("pandas");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ intent: any; plan: any[] } | null>(null);
  const [savingOpen, setSavingOpen] = useState(false);
  const [workflowName, setWorkflowName] = useState("");
  const [speechSupported, setSpeechSupported] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState("");
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const basePromptRef = useRef("");

  useEffect(() => {
    const prefill = searchParams.get("prompt");
    if (prefill) setPrompt(prefill);
  }, [searchParams]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    setSpeechSupported(!!SpeechRec);
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore cleanup errors
        }
      }
    };
  }, []);

  function toggleVoiceInput() {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      setInterimText("");
      return;
    }

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setError("Voice input is not supported in this browser. Try Chrome or Microsoft Edge.");
      return;
    }

    setError(null);
    basePromptRef.current = prompt.trim();
    const recognition: BrowserSpeechRecognition = new SpeechRec();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.onresult = (event: any) => {
      let finalTranscript = "";
      let interimTranscript = "";
      for (let i = 0; i < event.results.length; i++) {
        const transcript = event.results[i][0]?.transcript || "";
        if (event.results[i].isFinal) {
          finalTranscript += transcript + " ";
        } else {
          interimTranscript += transcript;
        }
      }
      const prefix = basePromptRef.current ? basePromptRef.current + " " : "";
      const combined = (prefix + finalTranscript + interimTranscript).replace(/\s+/g, " ").trimStart();
      setPrompt(combined);
      setInterimText(interimTranscript);
    };

    recognition.onerror = (event: any) => {
      if (event.error === "not-allowed") {
        setError("Microphone permission was denied. Please allow microphone access in your browser.");
      } else if (event.error !== "aborted") {
        setError(`Voice input error: ${event.error}`);
      }
      setIsListening(false);
      setInterimText("");
    };

    recognition.onend = () => {
      setIsListening(false);
      setInterimText("");
    };

    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
  }

  async function handleParse() {
    setError(null);
    setLoading(true);
    setPreview(null);
    try {
      const resp = await promptsApi.parse(prompt);
      setPreview(resp.data as any);
      setWorkflowName(prompt.slice(0, 40));
    } catch (err: any) {
      setError(
        err?.response?.data?.detail ||
          "Could not reach the LLM. Make sure Ollama is running (`ollama serve`) and the model is pulled."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleRunNow() {
    setLoading(true);
    try {
      const resp = await jobsApi.create({ prompt, architecture, processing_paradigm: paradigm });
      router.push(`/jobs/${resp.data.id}`);
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Failed to launch job.");
      setLoading(false);
    }
  }

  async function handleSaveWorkflow() {
    if (!preview || !workflowName.trim()) return;
    setLoading(true);
    try {
      await workflowsApi.create({
        name: workflowName.trim(),
        definition: preview.plan,
        original_prompt: prompt,
      });
      router.push("/workflows");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AppLayout>
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
          <Sparkles size={24} className="text-cyan-500" /> Prompt Studio
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Describe your data goal in plain English. IntentAgent &amp; PlanningAgent compile it into an executable DAG.
        </p>
      </div>

      <div className="glass-card p-6 mb-6">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <span className="text-xs font-medium text-slate-400">Templates:</span>
          {PROMPT_TEMPLATES.map((t) => (
            <button
              key={t.label}
              onClick={() => setPrompt(t.prompt)}
              className="text-xs px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-cyan-500/15 hover:text-cyan-600 dark:hover:text-cyan-300 border border-slate-200 dark:border-slate-700/70 transition-colors"
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative mb-5">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. Show me average salary by department, and how it changed over time (or click the mic to speak)"
            rows={4}
            className={`input-field pr-36 ${isListening ? "ring-2 ring-rose-500/40 border-rose-400" : ""}`}
          />
          <div className="absolute right-3 bottom-3 flex items-center gap-2">
            {isListening && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-rose-600 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg">
                <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping" />
                {interimText ? "Listening..." : "Speak now"}
              </span>
            )}
            <button
              type="button"
              onClick={toggleVoiceInput}
              disabled={!speechSupported}
              title={
                !speechSupported
                  ? "Voice input requires Chrome or Microsoft Edge"
                  : isListening
                  ? "Stop voice input"
                  : "Start voice input"
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all disabled:opacity-40 ${
                isListening
                  ? "bg-rose-600 text-white border-rose-600 shadow-sm animate-pulse"
                  : "bg-white text-slate-700 border-slate-200 hover:border-cyan-500 hover:text-cyan-600 shadow-sm"
              }`}
            >
              {isListening ? <MicOff size={14} /> : <Mic size={14} className="text-cyan-500" />}
              {isListening ? "Stop" : "Voice"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-6">
          <div>
            <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              <Layers size={13} className="text-cyan-500" /> Agent Architecture
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <ChoiceCard
                active={architecture === "multi_agent"}
                onClick={() => setArchitecture("multi_agent")}
                title="Multi-Agent"
                desc="Intent → Plan → Data → Analytics → Report"
              />
              <ChoiceCard
                active={architecture === "single_agent"}
                onClick={() => setArchitecture("single_agent")}
                title="Single-Agent"
                desc="Unified 1-agent reasoning & reporting"
              />
            </div>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              <Cpu size={13} className="text-indigo-400" /> Processing Paradigm
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              <ChoiceCard
                active={paradigm === "pandas"}
                onClick={() => setParadigm("pandas")}
                title="Pandas"
                desc="In-memory fast"
              />
              <ChoiceCard
                active={paradigm === "mapreduce"}
                onClick={() => setParadigm("mapreduce")}
                title="MapReduce"
                desc="Sharded stages"
              />
              <ChoiceCard
                active={paradigm === "spark"}
                onClick={() => setParadigm("spark")}
                title="Spark"
                desc="RDD partitions"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            onClick={handleParse}
            disabled={!prompt.trim() || loading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-cyan-500/60 disabled:opacity-50 transition-colors"
          >
            <Eye size={15} className="text-cyan-500" /> {loading ? "Planning..." : "Preview Plan"}
          </button>
          <button
            onClick={handleRunNow}
            disabled={!prompt.trim() || loading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 disabled:opacity-50 shadow-glow transition-all"
          >
            <Play size={15} /> Run Pipeline Now
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-6 text-sm text-rose-600 dark:text-rose-300 bg-rose-500/10 border border-rose-500/25 px-4 py-3 rounded-xl">
          {error}
        </div>
      )}

      {preview && (
        <div className="glass-card p-6 border-cyan-500/30">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-semibold text-base text-slate-900 dark:text-white flex items-center gap-2">
                <CheckCircle2 size={18} className="text-emerald-500" /> Compiled Execution Plan
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Goal: <span className="text-slate-800 dark:text-slate-200 font-medium">{preview.intent?.goal}</span>
              </p>
            </div>
            <button
              onClick={() => setSavingOpen((v) => !v)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 transition-opacity"
            >
              <BookmarkPlus size={14} /> Save as Workflow
            </button>
          </div>

          {savingOpen && (
            <div className="mb-5 p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
              <input
                value={workflowName}
                onChange={(e) => setWorkflowName(e.target.value)}
                placeholder="Enter workflow name..."
                className="input-field flex-1"
              />
              <button
                onClick={handleSaveWorkflow}
                disabled={!workflowName.trim() || loading}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white disabled:opacity-50"
              >
                Confirm Save
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {preview.plan.map((step, i) => (
              <div
                key={i}
                className="relative p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-cyan-500/15 text-cyan-600 dark:text-cyan-300">
                    Step {i + 1}
                  </span>
                  {i < preview.plan.length - 1 && (
                    <ArrowRight size={14} className="hidden md:block text-slate-400" />
                  )}
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white font-mono">
                  {step.agent}.{step.action}
                </div>
                <pre className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-2 whitespace-pre-wrap break-all">
                  {JSON.stringify(step.params, null, 2)}
                </pre>
              </div>
            ))}
          </div>
        </div>
      )}
    </AppLayout>
  );
}

function ChoiceCard({
  active,
  onClick,
  title,
  desc,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  desc: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`p-3 rounded-xl text-left border transition-all ${
        active
          ? "bg-cyan-500/10 border-cyan-500 text-slate-900 dark:text-white shadow-sm"
          : "bg-slate-50/70 dark:bg-slate-950/50 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700"
      }`}
    >
      <div className={`text-xs font-semibold ${active ? "text-cyan-600 dark:text-cyan-300" : ""}`}>{title}</div>
      <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">{desc}</div>
    </button>
  );
}

export default function PromptStudioPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-400">Loading Prompt Studio...</div>}>
      <PromptStudioContent />
    </Suspense>
  );
}
