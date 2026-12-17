"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Bot,
  Loader2,
  MessageSquarePlus,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  User as UserIcon,
  Volume2,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { chatApi, ChatMessage, JobDetail } from "@/lib/api";
import { MarkdownReport } from "@/components/MarkdownReport";
import { normalizeJobChart } from "@/lib/charts";

interface Props {
  job: JobDetail;
}

function FollowupChart({ metadata }: { metadata?: ChatMessage["metadata_json"] }) {
  if (!metadata?.chart_data) return null;
  const chart = normalizeJobChart({
    chart_data: metadata.chart_data,
    metrics: metadata.metrics,
  });
  if (!chart) return null;

  if (chart.kind === "bar") {
    return (
      <div className="mt-3 rounded-xl bg-white border border-slate-200 p-3" style={{ height: 185 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chart.rows.slice(0, 12)}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
            <XAxis dataKey={chart.labelKey} tick={{ fill: "#64748b", fontSize: 10 }} />
            <YAxis tick={{ fill: "#64748b", fontSize: 10 }} />
            <Tooltip contentStyle={{ backgroundColor: "#ffffff", borderColor: "#e2e8f0", borderRadius: 10, fontSize: 11 }} />
            <Bar dataKey={chart.valueKey} fill="#06b6d4" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (chart.kind === "line") {
    return (
      <div className="mt-3 rounded-xl bg-white border border-slate-200 p-3" style={{ height: 185 }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chart.rows}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
            <XAxis dataKey={chart.labelKey} tick={{ fill: "#64748b", fontSize: 10 }} />
            <YAxis tick={{ fill: "#64748b", fontSize: 10 }} />
            <Tooltip contentStyle={{ backgroundColor: "#ffffff", borderColor: "#e2e8f0", borderRadius: 10, fontSize: 11 }} />
            <Line type="monotone" dataKey={chart.valueKey} stroke="#06b6d4" strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    );
  }

  return null;
}

export function JobContinuationChat({ job }: Props) {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [datasetName, setDatasetName] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loadingSession, setLoadingSession] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [listening, setListening] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<number | null>(null);
  const [ttsSupported, setTtsSupported] = useState(false);
  const [sttSupported, setSttSupported] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setTtsSupported("speechSynthesis" in window);
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    setSttSupported(Boolean(SpeechRec));
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        /* noop */
      }
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const initSession = useCallback(async () => {
    setLoadingSession(true);
    setError(null);
    try {
      const resp = await chatApi.getOrCreateJobSession(job.id);
      setConversationId(resp.data.conversation_id);
      setMessages(resp.data.messages || []);
      setDatasetName(resp.data.workflow_context?.dataset || null);
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Could not initialize continuation chat.");
    } finally {
      setLoadingSession(false);
    }
  }, [job.id]);

  useEffect(() => {
    void initSession();
  }, [initSession]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const sendFollowup = async (textOverride?: string) => {
    const trimmed = (textOverride ?? input).trim();
    if (!trimmed || sending) return;

    setError(null);
    setSending(true);
    if (!textOverride) setInput("");

    const tempMsg: ChatMessage = {
      id: -Date.now(),
      role: "user",
      content: trimmed,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempMsg]);

    try {
      const resp = await chatApi.sendMessage({
        conversation_id: conversationId,
        job_id: job.id,
        message: trimmed,
        architecture: job.architecture,
        processing_paradigm: job.processing_paradigm,
      });
      setConversationId(resp.data.conversation_id);
      if (resp.data.workflow_context?.dataset) {
        setDatasetName(resp.data.workflow_context.dataset);
      }
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempMsg.id),
        resp.data.user_message,
        resp.data.assistant_message,
      ]);
    } catch (err: any) {
      setMessages((prev) => prev.filter((m) => m.id !== tempMsg.id));
      if (!textOverride) setInput(trimmed);
      setError(err?.response?.data?.detail || "Failed to send follow-up message.");
    } finally {
      setSending(false);
    }
  };

  const handleResetChat = async () => {
    if (sending) return;
    setError(null);
    try {
      if (conversationId) {
        await chatApi.deleteSession(conversationId);
      }
      setConversationId(null);
      setMessages([]);
      await initSession();
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Could not reset continuation chat.");
    }
  };

  const toggleVoiceInput = () => {
    if (typeof window === "undefined") return;
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return;

    const rec = new SpeechRec();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event: any) => {
      const transcript = event?.results?.[0]?.[0]?.transcript || "";
      if (transcript.trim()) {
        setInput((prev) => (prev.trim() ? `${prev.trim()} ${transcript.trim()}` : transcript.trim()));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const toggleSpeakMessage = (msg: ChatMessage) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speakingMsgId === msg.id) {
      window.speechSynthesis.cancel();
      setSpeakingMsgId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const clean = msg.content.replace(/[#*_`>]+/g, " ").replace(/\s+/g, " ").trim();
    const utt = new SpeechSynthesisUtterance(clean);
    utt.lang = "en-US";
    utt.onend = () => setSpeakingMsgId(null);
    utt.onerror = () => setSpeakingMsgId(null);
    setSpeakingMsgId(msg.id);
    window.speechSynthesis.speak(utt);
  };

  const suggestions =
    datasetName === "weather"
      ? [
          "Explain the key takeaways from this result",
          "Which location has the highest temperature?",
          "Show average temperature by location",
          "Show monthly temperature trend",
        ]
      : [
          "Explain the key takeaways from this result",
          "Who is ranked #1 and what are their metrics?",
          "Show average salary by department",
          "List bottom 5 employees by salary",
        ];

  return (
    <div className="glass-card p-5 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 text-white flex items-center justify-center shrink-0">
            <MessageSquarePlus size={16} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-semibold text-sm text-slate-900">
                Continuation Chat — Job #{job.job_number ?? job.id}
              </h2>
              {datasetName && (
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-700 border border-cyan-500/20">
                  {datasetName}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Ask follow-up questions about these computed results or run follow-up analyses in the same context.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleResetChat}
              disabled={sending}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-white border border-slate-200 text-slate-600 hover:border-slate-300 hover:text-slate-900 disabled:opacity-50"
            >
              <RotateCcw size={12} /> Reset Chat
            </button>
          )}
          <Link
            href="/prompt-studio"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-slate-50 border border-slate-200 text-slate-600 hover:text-cyan-600"
          >
            Prompt Studio <ArrowUpRight size={12} />
          </Link>
        </div>
      </div>

      {/* Suggestion Chips */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
          <Sparkles size={12} className="text-cyan-500" /> Quick follow-ups:
        </span>
        {suggestions.map((s) => (
          <button
            key={s}
            type="button"
            disabled={sending || loadingSession}
            onClick={() => void sendFollowup(s)}
            className="text-xs px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-cyan-500/10 hover:text-cyan-700 border border-slate-200 hover:border-cyan-500/30 text-slate-600 transition-colors disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>

      {error && (
        <div className="mb-4 text-xs text-rose-600 bg-rose-50 border border-rose-200 px-3.5 py-2.5 rounded-xl">
          {error}
        </div>
      )}

      {/* Conversation History */}
      {loadingSession ? (
        <div className="py-6 flex items-center gap-2 text-xs text-slate-400">
          <Loader2 size={14} className="animate-spin text-cyan-500" /> Loading job continuation context...
        </div>
      ) : (
        messages.length > 0 && (
          <div className="rounded-2xl bg-slate-50/70 border border-slate-200/80 p-4 mb-4 max-h-[420px] overflow-y-auto space-y-3.5">
            {messages.map((msg) => {
              const isUser = msg.role === "user";
              const meta = msg.metadata_json || undefined;
              const isThisSpeaking = speakingMsgId === msg.id;
              return (
                <div key={msg.id} className={`flex gap-2.5 ${isUser ? "justify-end" : "justify-start"}`}>
                  {!isUser && (
                    <div className="h-7 w-7 rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                      <Bot size={14} />
                    </div>
                  )}

                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      isUser
                        ? "bg-gradient-to-r from-cyan-500 to-indigo-600 text-white shadow-sm"
                        : "bg-white border border-slate-200 text-slate-800 shadow-sm"
                    }`}
                  >
                    {!isUser && (
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {meta?.mode && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600">
                              {meta.mode}
                            </span>
                          )}
                          {meta?.reused_previous_result && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Reused Job Result
                            </span>
                          )}
                          {meta?.job_id && meta.job_id !== job.id && (
                            <Link
                              href={`/jobs/${meta.job_id}`}
                              className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-cyan-50 text-cyan-700 border border-cyan-200 hover:underline"
                            >
                              New Job #{meta.job_id} <ArrowUpRight size={10} />
                            </Link>
                          )}
                        </div>

                        {ttsSupported && (
                          <button
                            type="button"
                            onClick={() => toggleSpeakMessage(msg)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-slate-50 border border-slate-200 text-slate-600 hover:border-cyan-500"
                          >
                            {isThisSpeaking ? (
                              <Square size={10} className="text-rose-500" />
                            ) : (
                              <Volume2 size={11} className="text-cyan-500" />
                            )}
                            {isThisSpeaking ? "Stop" : "Listen"}
                          </button>
                        )}
                      </div>
                    )}

                    {isUser ? (
                      <div className="whitespace-pre-wrap break-words">{msg.content}</div>
                    ) : (
                      <MarkdownReport content={msg.content} />
                    )}
                    {!isUser && <FollowupChart metadata={meta} />}
                  </div>

                  {isUser && (
                    <div className="h-7 w-7 rounded-xl bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                      <UserIcon size={14} />
                    </div>
                  )}
                </div>
              );
            })}

            {sending && (
              <div className="flex gap-2.5 justify-start">
                <div className="h-7 w-7 rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 text-white flex items-center justify-center shrink-0">
                  <Bot size={14} />
                </div>
                <div className="rounded-2xl px-4 py-2.5 text-xs bg-white border border-slate-200 text-slate-500 flex items-center gap-2">
                  <Loader2 size={13} className="animate-spin text-cyan-500" />
                  Analyzing follow-up with Job #{job.job_number ?? job.id} context...
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendFollowup();
        }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={sending || loadingSession}
          placeholder={`Continue chatting about Job #${job.job_number ?? job.id} (e.g. "Explain #1" or "Compare by department")...`}
          className="flex-1 rounded-xl bg-white border border-slate-200 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 disabled:opacity-60"
        />

        {sttSupported && (
          <button
            type="button"
            onClick={toggleVoiceInput}
            disabled={sending || loadingSession}
            title={listening ? "Stop listening" : "Voice input"}
            className={`p-2.5 rounded-xl border transition-colors ${
              listening
                ? "bg-rose-50 border-rose-300 text-rose-600 animate-pulse"
                : "bg-white border-slate-200 text-slate-600 hover:border-cyan-500 hover:text-cyan-600"
            }`}
          >
            {listening ? <MicOff size={16} /> : <Mic size={16} />}
          </button>
        )}

        <button
          type="submit"
          disabled={!input.trim() || sending || loadingSession}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 shadow-sm disabled:opacity-50 transition-all"
        >
          {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
          {sending ? "Replying..." : "Send"}
        </button>
      </form>
    </div>
  );
}
