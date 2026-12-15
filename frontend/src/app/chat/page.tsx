"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  MessageSquare, Plus, Send, Trash2, Bot, User as UserIcon,
  Loader2, Sparkles, ArrowUpRight, RefreshCw, Layers, Cpu,
} from "lucide-react";
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";
import { AppLayout } from "@/components/AppLayout";
import {
  chatApi,
  ChatMessage,
  ConversationSummary,
} from "@/lib/api";
import { normalizeJobChart } from "@/lib/charts";

const STARTER_PROMPTS = [
  "What is HPC?",
  "Show me average salary by department",
  "Show me monthly temperature trend by city",
  "Calculate Amdahl speedup for 0.9 parallel on 16 cores",
];

function InlineResultChart({ metadata }: { metadata?: ChatMessage["metadata_json"] }) {
  if (!metadata || (!metadata.chart_data && !metadata.metrics)) return null;
  const normalized = normalizeJobChart({
    metrics: metadata.metrics,
    chart_data: metadata.chart_data,
  });
  if (!normalized || (normalized.kind !== "bar" && normalized.kind !== "line")) return null;

  return (
    <div className="mt-3 p-3 rounded-xl bg-slate-50/90 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
        {metadata.dataset ? `Dataset: ${metadata.dataset}` : "Workflow Output"} ({normalized.kind})
      </div>
      <div className="h-44 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {normalized.kind === "line" ? (
            <LineChart data={normalized.rows}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
              <XAxis dataKey={normalized.labelKey} tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} />
              <Tooltip />
              <Line
                type="monotone"
                dataKey={normalized.valueKey}
                stroke="#06b6d4"
                strokeWidth={2}
                dot={false}
              />
            </LineChart>
          ) : (
            <BarChart data={normalized.rows}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
              <XAxis dataKey={normalized.labelKey} tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} />
              <Tooltip />
              <Bar dataKey={normalized.valueKey} fill="#06b6d4" radius={[6, 6, 0, 0]} />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export default function ChatPage() {
  const [sessions, setSessions] = useState<ConversationSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeTopic, setActiveTopic] = useState<string | null>(null);
  const [summaryText, setSummaryText] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [architecture, setArchitecture] = useState<"multi_agent" | "single_agent">("multi_agent");
  const [paradigm, setParadigm] = useState<"pandas" | "mapreduce" | "spark">("pandas");
  const [sending, setSending] = useState(false);
  const [loadingSession, setLoadingSession] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const loadSessions = useCallback(async () => {
    try {
      const resp = await chatApi.listSessions();
      setSessions(resp.data);
    } catch {
      // handled gracefully in UI
    }
  }, []);

  const openSession = useCallback(async (conversationId: string) => {
    setLoadingSession(true);
    setError(null);
    try {
      const resp = await chatApi.getSession(conversationId);
      setActiveId(resp.data.conversation_id);
      setActiveTopic(resp.data.active_topic || null);
      setSummaryText(resp.data.summary || null);
      setMessages(resp.data.messages || []);
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Failed to load conversation.");
    } finally {
      setLoadingSession(false);
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  async function handleNewChat() {
    setError(null);
    try {
      const resp = await chatApi.createSession();
      setActiveId(resp.data.conversation_id);
      setActiveTopic(null);
      setSummaryText(null);
      setMessages([]);
      await loadSessions();
      inputRef.current?.focus();
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Could not create a new chat session.");
    }
  }

  async function handleDeleteSession(e: React.MouseEvent, conversationId: string) {
    e.stopPropagation();
    try {
      await chatApi.deleteSession(conversationId);
      if (activeId === conversationId) {
        setActiveId(null);
        setActiveTopic(null);
        setSummaryText(null);
        setMessages([]);
      }
      await loadSessions();
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Could not delete conversation.");
    }
  }

  async function handleSend(textOverride?: string) {
    const trimmed = (textOverride ?? input).trim();
    if (!trimmed || sending) return;

    setError(null);
    setSending(true);
    if (!textOverride) setInput("");

    // Optimistically display user message immediately
    const tempId = -Date.now();
    const optimisticMsg: ChatMessage = {
      id: tempId,
      role: "user",
      content: trimmed,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticMsg]);

    try {
      const resp = await chatApi.sendMessage({
        conversation_id: activeId,
        message: trimmed,
        architecture,
        processing_paradigm: paradigm,
      });
      const turn = resp.data;
      setActiveId(turn.conversation_id);
      setActiveTopic(turn.active_topic || null);
      setSummaryText(turn.summary || null);

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId),
        turn.user_message,
        turn.assistant_message,
      ]);
      await loadSessions();
    } catch (err: any) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setError(err?.response?.data?.detail || "Failed to send message.");
    } finally {
      setSending(false);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }

  return (
    <AppLayout>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
            <MessageSquare size={24} className="text-cyan-500" /> AI Conversational Chat
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Multi-turn HPC/HTC assistant with context retention, follow-up understanding, and workflow result reuse.
          </p>
        </div>

        <button
          onClick={handleNewChat}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 shadow-glow transition-all"
        >
          <Plus size={15} /> New Chat
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Session History Panel */}
        <div className="lg:col-span-3 glass-card p-4 flex flex-col max-h-[72vh]">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Chat Sessions ({sessions.length})
            </span>
            <button
              onClick={loadSessions}
              title="Refresh sessions"
              className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw size={13} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
            {sessions.length === 0 && (
              <div className="text-xs text-slate-400 py-6 text-center">
                No conversations yet. Ask a question to start one.
              </div>
            )}
            {sessions.map((s) => {
              const isSelected = s.conversation_id === activeId;
              return (
                <div
                  key={s.conversation_id}
                  onClick={() => openSession(s.conversation_id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") openSession(s.conversation_id);
                  }}
                  className={`group flex items-start justify-between gap-2 p-2.5 rounded-xl border cursor-pointer transition-all ${
                    isSelected
                      ? "bg-cyan-500/10 border-cyan-500/40 text-slate-900 dark:text-white"
                      : "bg-slate-50/70 dark:bg-slate-950/50 border-slate-200/70 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-cyan-500/30"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold truncate">{s.title}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-2">
                      <span>{s.message_count} msgs</span>
                      {s.active_topic && (
                        <span className="truncate text-cyan-600 dark:text-cyan-400">{s.active_topic}</span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteSession(e, s.conversation_id)}
                    title="Delete chat"
                    className="opacity-60 group-hover:opacity-100 p-1 rounded-lg text-slate-400 hover:text-rose-500"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Main Continuous Chat Window */}
        <div className="lg:col-span-9 glass-card flex flex-col h-[72vh]">
          {/* Context & Execution Config Bar */}
          <div className="px-5 py-3 border-b border-slate-200/80 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono text-[11px]">
                {activeId ? `Session: ${activeId.slice(0, 8)}...` : "New Session (auto-created on send)"}
              </span>
              {activeTopic && (
                <span className="px-2.5 py-1 rounded-full bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border border-cyan-500/20 font-medium text-[11px]">
                  Topic: {activeTopic}
                </span>
              )}
              {summaryText && (
                <span
                  title={summaryText}
                  className="px-2.5 py-1 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20 font-medium text-[11px]"
                >
                  Context Summarized
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 text-[11px] text-slate-500">
                <Layers size={12} className="text-cyan-500" />
                <select
                  value={architecture}
                  onChange={(e) => setArchitecture(e.target.value as "multi_agent" | "single_agent")}
                  className="px-2 py-1 rounded-lg text-xs bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                  title="Agent Architecture for workflow queries"
                >
                  <option value="multi_agent">Multi-Agent</option>
                  <option value="single_agent">Single-Agent</option>
                </select>
              </div>
              <div className="flex items-center gap-1 text-[11px] text-slate-500">
                <Cpu size={12} className="text-indigo-400" />
                <select
                  value={paradigm}
                  onChange={(e) => setParadigm(e.target.value as "pandas" | "mapreduce" | "spark")}
                  className="px-2 py-1 rounded-lg text-xs bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                  title="Processing Paradigm for workflow queries"
                >
                  <option value="pandas">Pandas</option>
                  <option value="mapreduce">MapReduce</option>
                  <option value="spark">Spark</option>
                </select>
              </div>
            </div>
          </div>

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {loadingSession ? (
              <div className="flex items-center justify-center h-full text-sm text-slate-400 gap-2">
                <Loader2 size={16} className="animate-spin text-cyan-500" /> Loading conversation history...
              </div>
            ) : messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-xl mx-auto">
                <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-cyan-500 to-indigo-600 text-white flex items-center justify-center mb-3 shadow-glow">
                  <Sparkles size={22} />
                </div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Start a Continuous Conversation
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-5">
                  Ask conceptual HPC/HTC questions, run dataset workflows, and ask follow-up questions like
                  &ldquo;explain the first application&rdquo; or &ldquo;show the previous result&rdquo;.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {STARTER_PROMPTS.map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => handleSend(sample)}
                      className="text-xs px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-cyan-500/15 hover:text-cyan-600 dark:hover:text-cyan-300 border border-slate-200 dark:border-slate-700/70 transition-colors"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === "user";
                const meta = msg.metadata_json || undefined;
                return (
                  <div key={msg.id} className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}>
                    {!isUser && (
                      <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                        <Bot size={16} />
                      </div>
                    )}

                    <div
                      className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        isUser
                          ? "bg-gradient-to-r from-cyan-500 to-indigo-600 text-white shadow-sm"
                          : "bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 text-slate-800 dark:text-slate-100"
                      }`}
                    >
                      {!isUser && meta && (
                        <div className="flex flex-wrap items-center gap-1.5 mb-2">
                          {meta.mode && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              {meta.mode}
                            </span>
                          )}
                          {meta.reused_previous_result && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                              Reused Previous Result
                            </span>
                          )}
                          {meta.topic_shifted && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300">
                              Topic Switched
                            </span>
                          )}
                          {meta.job_id && (
                            <Link
                              href={`/jobs/${meta.job_id}`}
                              className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 hover:underline"
                            >
                              Job #{meta.job_id} <ArrowUpRight size={10} />
                            </Link>
                          )}
                        </div>
                      )}

                      <div className="whitespace-pre-wrap break-words">{msg.content}</div>

                      {!isUser && <InlineResultChart metadata={meta} />}
                    </div>

                    {isUser && (
                      <div className="h-8 w-8 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                        <UserIcon size={16} />
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {sending && (
              <div className="flex gap-3 justify-start">
                <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 text-white flex items-center justify-center shrink-0">
                  <Bot size={16} />
                </div>
                <div className="rounded-2xl px-4 py-3 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-500 flex items-center gap-2">
                  <Loader2 size={14} className="animate-spin text-cyan-500" />
                  Thinking with retained conversation context...
                </div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {error && (
            <div className="mx-5 mb-2 text-xs text-rose-600 dark:text-rose-300 bg-rose-500/10 border border-rose-500/25 px-3 py-2 rounded-xl">
              {error}
            </div>
          )}

          {/* Persistent Input Composer */}
          <div className="p-4 border-t border-slate-200/80 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-950/50 rounded-b-2xl">
            <div className="flex items-end gap-3">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Ask a question or follow up (e.g. 'What are its applications?', 'Show the previous result')..."
                rows={2}
                className="input-field resize-none flex-1"
              />
              <button
                type="button"
                onClick={() => handleSend()}
                disabled={!input.trim() || sending}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 disabled:opacity-50 shadow-glow transition-all shrink-0"
              >
                {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                Send
              </button>
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
