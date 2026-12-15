"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Sparkles, Play, BookmarkPlus, Cpu, Layers, Eye, CheckCircle2, ArrowRight,
  Mic, MicOff, Send, Plus, Trash2, Bot, User as UserIcon, Loader2,
  Volume2, Square, Globe, MessageSquare, ArrowUpRight,
} from "lucide-react";
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";
import { AppLayout } from "@/components/AppLayout";
import {
  promptsApi,
  workflowsApi,
  jobsApi,
  chatApi,
  ChatMessage,
  ConversationSummary,
} from "@/lib/api";
import { normalizeJobChart } from "@/lib/charts";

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

type InteractionMode = "text_to_text" | "speech_to_text" | "speech_to_speech";

const INTERACTION_MODES: { value: InteractionMode; label: string; hint: string }[] = [
  { value: "text_to_text", label: "Text → Text", hint: "Type messages and read AI responses" },
  { value: "speech_to_text", label: "Speech → Text", hint: "Speak in any language and get text replies" },
  { value: "speech_to_speech", label: "Speech → Speech", hint: "Continuous hands-free voice conversation" },
];

const VOICE_LANGUAGES = [
  { code: "en-US", label: "English (US)" },
  { code: "en-IN", label: "English (India)" },
  { code: "hi-IN", label: "Hindi (हिन्दी)" },
  { code: "te-IN", label: "Telugu (తెలుగు)" },
  { code: "ta-IN", label: "Tamil (தமிழ்)" },
  { code: "kn-IN", label: "Kannada (ಕನ್ನಡ)" },
  { code: "ml-IN", label: "Malayalam (മലയാളം)" },
  { code: "bn-IN", label: "Bengali (বাংলা)" },
  { code: "mr-IN", label: "Marathi (मराठी)" },
  { code: "es-ES", label: "Spanish (Español)" },
  { code: "fr-FR", label: "French (Français)" },
  { code: "de-DE", label: "German (Deutsch)" },
  { code: "ja-JP", label: "Japanese (日本語)" },
  { code: "zh-CN", label: "Chinese (中文)" },
  { code: "ar-SA", label: "Arabic (العربية)" },
];

const PROMPT_TEMPLATES = [
  { label: "What is HPC?", prompt: "What is HPC?" },
  { label: "Salary by Dept", prompt: "Show me average salary by department on employees dataset" },
  { label: "Weather Over Time", prompt: "Show me monthly temperature trend by city" },
  { label: "Salary Correlation", prompt: "Compute correlation matrix for employees dataset" },
  { label: "Employee Summary", prompt: "Summarize employee salary and performance metrics" },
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

function PromptStudioContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Existing Prompt Studio state
  const [prompt, setPrompt] = useState("");
  const [architecture, setArchitecture] = useState<"multi_agent" | "single_agent">("multi_agent");
  const [paradigm, setParadigm] = useState<"pandas" | "mapreduce" | "spark">("pandas");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ intent: any; plan: any[] } | null>(null);
  const [savingOpen, setSavingOpen] = useState(false);
  const [workflowName, setWorkflowName] = useState("");

  // Conversational Chat state (integrated inside Prompt Studio)
  const [sessions, setSessions] = useState<ConversationSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeTopic, setActiveTopic] = useState<string | null>(null);
  const [summaryText, setSummaryText] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sendingChat, setSendingChat] = useState(false);

  // Voice & Multi-language state (Text->Text, Speech->Text, Speech->Speech)
  const [interactionMode, setInteractionMode] = useState<InteractionMode>("text_to_text");
  const [voiceLanguage, setVoiceLanguage] = useState<string>("en-US");
  const [speechSupported, setSpeechSupported] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<number | null>(null);
  const [interimText, setInterimText] = useState("");

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const basePromptRef = useRef("");
  const latestTranscriptRef = useRef("");
  const handsFreeActiveRef = useRef(false);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const handleSendChatRef = useRef<(overrideText?: string) => Promise<void>>(async () => {});

  const loadSessions = useCallback(async () => {
    try {
      const resp = await chatApi.listSessions();
      setSessions(resp.data);
    } catch {
      // non-fatal
    }
  }, []);

  const openSession = useCallback(async (conversationId: string) => {
    setError(null);
    try {
      const resp = await chatApi.getSession(conversationId);
      setActiveId(resp.data.conversation_id);
      setActiveTopic(resp.data.active_topic || null);
      setSummaryText(resp.data.summary || null);
      setMessages(resp.data.messages || []);
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Failed to load conversation session.");
    }
  }, []);

  useEffect(() => {
    const prefill = searchParams.get("prompt");
    if (prefill) setPrompt(prefill);
  }, [searchParams]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    setSpeechSupported(!!SpeechRec);
    setTtsSupported("speechSynthesis" in window);

    return () => {
      handsFreeActiveRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore cleanup errors
        }
      }
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sendingChat]);

  const stopSpeechOutput = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setSpeakingMessageId(null);
  }, []);

  const speakText = useCallback(
    (text: string, messageId?: number, onFinished?: () => void) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window) || !text.trim()) {
        onFinished?.();
        return;
      }
      window.speechSynthesis.cancel();
      const clean = text
        .replace(/[#*_`>]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (!clean) {
        onFinished?.();
        return;
      }

      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.lang = voiceLanguage;
      const voices = window.speechSynthesis.getVoices();
      const langPrefix = voiceLanguage.split("-")[0].toLowerCase();
      const matchedVoice =
        voices.find((v) => v.lang.toLowerCase() === voiceLanguage.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }
      utterance.rate = 1.0;

      utterance.onstart = () => {
        setIsSpeaking(true);
        setSpeakingMessageId(messageId ?? null);
      };
      utterance.onend = () => {
        setIsSpeaking(false);
        setSpeakingMessageId(null);
        onFinished?.();
      };
      utterance.onerror = () => {
        setIsSpeaking(false);
        setSpeakingMessageId(null);
        onFinished?.();
      };

      window.speechSynthesis.speak(utterance);
    },
    [voiceLanguage]
  );

  const startVoiceListening = useCallback(
    (autoSubmitAfterSpeech: boolean) => {
      const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (!SpeechRec) {
        setError("Voice input is not supported in this browser. Try Chrome or Microsoft Edge.");
        handsFreeActiveRef.current = false;
        return;
      }

      stopSpeechOutput();
      setError(null);
      basePromptRef.current = autoSubmitAfterSpeech ? "" : prompt.trim();
      latestTranscriptRef.current = "";

      const recognition: BrowserSpeechRecognition = new SpeechRec();
      recognition.continuous = !autoSubmitAfterSpeech;
      recognition.interimResults = true;
      recognition.lang = voiceLanguage;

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
        const spokenOnly = (finalTranscript + interimTranscript).replace(/\s+/g, " ").trim();
        const combined = (prefix + finalTranscript + interimTranscript).replace(/\s+/g, " ").trimStart();
        latestTranscriptRef.current = spokenOnly;
        setPrompt(combined);
        setInterimText(interimTranscript);
      };

      recognition.onerror = (event: any) => {
        if (event.error === "not-allowed") {
          setError("Microphone permission was denied. Please allow microphone access in your browser.");
          handsFreeActiveRef.current = false;
        } else if (event.error !== "aborted" && event.error !== "no-speech") {
          setError(`Voice input error: ${event.error}`);
          handsFreeActiveRef.current = false;
        }
        setIsListening(false);
        setInterimText("");
      };

      recognition.onend = () => {
        setIsListening(false);
        setInterimText("");
        const captured = latestTranscriptRef.current.trim();
        if (autoSubmitAfterSpeech && captured) {
          latestTranscriptRef.current = "";
          void handleSendChatRef.current(captured);
        } else if (handsFreeActiveRef.current && !captured) {
          // Keep hands-free Speech->Speech loop alive if browser ended on brief silence
          setTimeout(() => {
            if (handsFreeActiveRef.current) {
              startVoiceListening(true);
            }
          }, 250);
        }
      };

      recognitionRef.current = recognition;
      try {
        recognition.start();
        setIsListening(true);
      } catch {
        setIsListening(false);
        handsFreeActiveRef.current = false;
      }
    },
    [prompt, stopSpeechOutput, voiceLanguage]
  );

  function toggleVoiceInput() {
    if (isListening || handsFreeActiveRef.current) {
      handsFreeActiveRef.current = false;
      recognitionRef.current?.stop();
      stopSpeechOutput();
      setIsListening(false);
      setInterimText("");
      return;
    }

    const isVoiceChatMode = interactionMode === "speech_to_text" || interactionMode === "speech_to_speech";
    if (interactionMode === "speech_to_speech") {
      handsFreeActiveRef.current = true;
    }
    startVoiceListening(isVoiceChatMode);
  }

  async function handleSendChat(overrideText?: string) {
    const trimmed = (overrideText ?? prompt).trim();
    if (!trimmed || sendingChat) return;

    setError(null);
    setSendingChat(true);
    setPrompt("");

    const tempId = -Date.now();
    const optimisticMsg: ChatMessage = {
      id: tempId,
      role: "user",
      content: trimmed,
      metadata_json: { language: voiceLanguage, interaction_mode: interactionMode },
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticMsg]);

    try {
      const resp = await chatApi.sendMessage({
        conversation_id: activeId,
        message: trimmed,
        architecture,
        processing_paradigm: paradigm,
        language: voiceLanguage,
        interaction_mode: interactionMode,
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

      if (interactionMode === "speech_to_speech") {
        speakText(turn.assistant_message.content, turn.assistant_message.id, () => {
          if (handsFreeActiveRef.current) {
            startVoiceListening(true);
          }
        });
      }
    } catch (err: any) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setPrompt(trimmed);
      setError(err?.response?.data?.detail || "Failed to process message.");
      handsFreeActiveRef.current = false;
    } finally {
      setSendingChat(false);
      setTimeout(() => textareaRef.current?.focus(), 20);
    }
  }

  handleSendChatRef.current = handleSendChat;

  async function handleNewChat() {
    handsFreeActiveRef.current = false;
    recognitionRef.current?.stop();
    stopSpeechOutput();
    setError(null);
    try {
      const resp = await chatApi.createSession();
      setActiveId(resp.data.conversation_id);
      setActiveTopic(null);
      setSummaryText(null);
      setMessages([]);
      await loadSessions();
      textareaRef.current?.focus();
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Could not create a new conversation.");
    }
  }

  async function handleDeleteSession(conversationId: string) {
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
      <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
            <Sparkles size={24} className="text-cyan-500" /> Prompt Studio
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Continuous ChatGPT-style AI assistant &amp; DAG workflow studio with Text, Speech-to-Text, and Speech-to-Speech modes.
          </p>
        </div>

        {/* Session & Multi-Language Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs">
            <Globe size={13} className="text-cyan-500" />
            <select
              value={voiceLanguage}
              onChange={(e) => setVoiceLanguage(e.target.value)}
              aria-label="Voice and response language"
              className="bg-transparent text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none"
            >
              {VOICE_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code} className="bg-white dark:bg-slate-900">
                  {lang.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleNewChat}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 shadow-glow transition-all"
          >
            <Plus size={14} /> New Chat
          </button>
        </div>
      </div>

      {/* Mode Switcher + Session Selector Bar */}
      <div className="glass-card p-3.5 mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {INTERACTION_MODES.map((m) => {
            const active = interactionMode === m.value;
            return (
              <button
                key={m.value}
                type="button"
                title={m.hint}
                onClick={() => {
                  if (m.value !== "speech_to_speech") {
                    handsFreeActiveRef.current = false;
                  }
                  setInteractionMode(m.value);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                  active
                    ? "bg-cyan-500/15 border-cyan-500 text-cyan-700 dark:text-cyan-300 shadow-sm"
                    : "bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-cyan-500/40"
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {sessions.length > 0 && (
            <div className="flex items-center gap-1.5">
              <MessageSquare size={13} className="text-cyan-500" />
              <select
                value={activeId || ""}
                onChange={(e) => {
                  if (e.target.value) void openSession(e.target.value);
                }}
                aria-label="Select conversation session"
                className="px-2.5 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 max-w-[230px]"
              >
                <option value="">Current / New Session</option>
                {sessions.map((s) => (
                  <option key={s.conversation_id} value={s.conversation_id}>
                    {s.title} ({s.message_count} msgs)
                  </option>
                ))}
              </select>
              {activeId && (
                <button
                  type="button"
                  onClick={() => handleDeleteSession(activeId)}
                  title="Delete current conversation"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          )}

          {activeTopic && (
            <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border border-cyan-500/20">
              Topic: {activeTopic}
            </span>
          )}
          {summaryText && (
            <span
              title={summaryText}
              className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20"
            >
              Context Summarized
            </span>
          )}
          {isSpeaking && (
            <button
              type="button"
              onClick={() => {
                handsFreeActiveRef.current = false;
                stopSpeechOutput();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-500/15 text-rose-600 border border-rose-500/30"
            >
              <Square size={10} /> Stop Audio
            </button>
          )}
        </div>
      </div>

      {/* Continuous Conversational History inside Prompt Studio */}
      {messages.length > 0 && (
        <div className="glass-card p-5 mb-5 max-h-[440px] overflow-y-auto space-y-4">
          {messages.map((msg) => {
            const isUser = msg.role === "user";
            const meta = msg.metadata_json || undefined;
            const isThisSpeaking = isSpeaking && speakingMessageId === msg.id;
            return (
              <div key={msg.id} className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}>
                {!isUser && (
                  <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                    <Bot size={16} />
                  </div>
                )}

                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    isUser
                      ? "bg-gradient-to-r from-cyan-500 to-indigo-600 text-white shadow-sm"
                      : "bg-slate-50/90 dark:bg-slate-950/80 border border-slate-200/90 dark:border-slate-800 text-slate-800 dark:text-slate-100"
                  }`}
                >
                  {!isUser && (
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {meta?.mode && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {meta.mode}
                          </span>
                        )}
                        {meta?.reused_previous_result && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                            Reused Previous Result
                          </span>
                        )}
                        {meta?.topic_shifted && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300">
                            Topic Switched
                          </span>
                        )}
                        {meta?.job_id && (
                          <Link
                            href={`/jobs/${meta.job_id}`}
                            className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 hover:underline"
                          >
                            Job #{meta.job_id} <ArrowUpRight size={10} />
                          </Link>
                        )}
                      </div>

                      {ttsSupported && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isThisSpeaking) {
                              stopSpeechOutput();
                            } else {
                              speakText(msg.content, msg.id);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-cyan-500"
                          title={isThisSpeaking ? "Stop speaking" : "Listen to response"}
                        >
                          {isThisSpeaking ? <Square size={10} className="text-rose-500" /> : <Volume2 size={11} className="text-cyan-500" />}
                          {isThisSpeaking ? "Stop" : "Listen"}
                        </button>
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
          })}

          {sendingChat && (
            <div className="flex gap-3 justify-start">
              <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 text-white flex items-center justify-center shrink-0">
                <Bot size={16} />
              </div>
              <div className="rounded-2xl px-4 py-3 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-500 flex items-center gap-2">
                <Loader2 size={14} className="animate-spin text-cyan-500" />
                Thinking with retained conversation context...
              </div>
            </div>
          )}
          <div ref={chatBottomRef} />
        </div>
      )}

      {/* Existing Prompt Studio Composer Card (preserved + continuous chat send) */}
      <div className="glass-card p-6 mb-6">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <span className="text-xs font-medium text-slate-400">Templates:</span>
          {PROMPT_TEMPLATES.map((t) => (
            <button
              key={t.label}
              type="button"
              onClick={() => setPrompt(t.prompt)}
              className="text-xs px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-cyan-500/15 hover:text-cyan-600 dark:hover:text-cyan-300 border border-slate-200 dark:border-slate-700/70 transition-colors"
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative mb-5">
          <textarea
            ref={textareaRef}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSendChat();
              }
            }}
            placeholder={
              interactionMode === "speech_to_speech"
                ? `Click Voice to start continuous Speech → Speech in ${voiceLanguage}, or type and press Enter...`
                : interactionMode === "speech_to_text"
                ? `Click Voice to speak in ${voiceLanguage} (auto-sends text reply), or type and press Enter...`
                : "Ask anything continuously like ChatGPT, follow up ('explain it', 'show the previous result'), or click Voice..."
            }
            rows={3}
            className={`input-field pr-40 ${isListening ? "ring-2 ring-rose-500/40 border-rose-400" : ""}`}
          />
          <div className="absolute right-3 bottom-3 flex items-center gap-2">
            {isListening && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-rose-600 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg">
                <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping" />
                {interimText ? "Listening..." : `Speak (${voiceLanguage})`}
              </span>
            )}
            <button
              type="button"
              onClick={toggleVoiceInput}
              disabled={!speechSupported}
              title={
                !speechSupported
                  ? "Voice input requires Chrome, Edge, or Opera"
                  : isListening || handsFreeActiveRef.current
                  ? "Stop voice input"
                  : `Start ${interactionMode === "speech_to_speech" ? "Speech → Speech" : "voice"} input (${voiceLanguage})`
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all disabled:opacity-40 ${
                isListening || handsFreeActiveRef.current
                  ? "bg-rose-600 text-white border-rose-600 shadow-sm animate-pulse"
                  : "bg-white text-slate-700 border-slate-200 hover:border-cyan-500 hover:text-cyan-600 shadow-sm"
              }`}
            >
              {isListening || handsFreeActiveRef.current ? <MicOff size={14} /> : <Mic size={14} className="text-cyan-500" />}
              {isListening || handsFreeActiveRef.current ? "Stop" : "Voice"}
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
            type="button"
            onClick={() => void handleSendChat()}
            disabled={!prompt.trim() || sendingChat || loading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 disabled:opacity-50 shadow-glow transition-all"
          >
            {sendingChat ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
            {sendingChat ? "Replying..." : "Send Message"}
          </button>
          <button
            type="button"
            onClick={handleParse}
            disabled={!prompt.trim() || loading || sendingChat}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-cyan-500/60 disabled:opacity-50 transition-colors"
          >
            <Eye size={15} className="text-cyan-500" /> {loading ? "Planning..." : "Preview Plan"}
          </button>
          <button
            type="button"
            onClick={handleRunNow}
            disabled={!prompt.trim() || loading || sendingChat}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 transition-all"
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
              type="button"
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
                type="button"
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
