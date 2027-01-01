import axios from "axios";
import { useAuthStore } from "@/store/auth-store";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000/api/v1";

export const api = axios.create({ baseURL: API_BASE_URL });

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// ---------- Types ----------
export interface User {
  id: number;
  email: string;
  full_name?: string;
  is_admin: boolean;
  created_at: string;
}

export interface WorkflowStep {
  agent: string;
  action: string;
  params: Record<string, any>;
}

export interface Workflow {
  id: number;
  name: string;
  description?: string;
  definition: WorkflowStep[];
  original_prompt?: string;
  created_at: string;
}

export interface Job {
  id: number;
  job_number?: number;
  status: "pending" | "running" | "succeeded" | "failed" | "cancelled";
  progress: number;
  error_message?: string;
  architecture: "multi_agent" | "single_agent";
  processing_paradigm: "pandas" | "mapreduce" | "spark";
  node_id?: number;
  created_at: string;
  started_at?: string;
  finished_at?: string;
  workflow_id?: number;
  prompt?: string;
}

export interface ResourceSample {
  elapsed_seconds: number;
  cpu_percent: number;
  gpu_percent: number;
  memory_percent: number;
  stage?: string;
}

export interface JobDetail extends Job {
  logs: { agent_name: string; message: string; created_at: string }[];
  result?: {
    metrics?: Record<string, any>;
    chart_data?: { type: string; data: any };
    report_markdown?: string;
    engine_metadata?: { engine: string; partitions?: number; stage_timings?: Record<string, any>; llm_calls?: number };
  };
  resource_samples: ResourceSample[];
  node_name?: string;
}

export interface ClusterNode {
  id: number;
  name: string;
  node_type: "cpu" | "gpu" | "hybrid";
  cpu_cores: number;
  gpu_count: number;
  memory_gb: number;
  status: "idle" | "busy";
}

export interface Dataset {
  id: number;
  name: string;
  file_path: string;
  columns?: { name: string; dtype: string }[];
  row_count: number;
  created_at: string;
}

// ---------- Auth ----------
export interface AuthConfig {
  google_enabled: boolean;
  google_client_id: string | null;
  smtp_enabled: boolean;
  reset_expire_minutes: number;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  email?: string;
  full_name?: string;
}

export interface ForgotPasswordResponse {
  message: string;
  email_sent: boolean;
  delivery_mode: string;
  expires_in_seconds: number;
  dev_reset_code?: string | null;
  dev_reset_url?: string | null;
}

export const authApi = {
  config: () => api.get<AuthConfig>("/auth/config"),
  register: (email: string, password: string, full_name?: string) =>
    api.post<User>("/auth/register", { email, password, full_name }),
  login: (email: string, password: string) =>
    api.post<TokenResponse>("/auth/login", { email, password }),
  googleLogin: (credential: string) =>
    api.post<TokenResponse>("/auth/google", { credential }),
  forgotPassword: (email: string) =>
    api.post<ForgotPasswordResponse>("/auth/forgot-password", { email }),
  verifyResetCode: (email: string, code: string) =>
    api.post<{ valid: boolean; message: string }>("/auth/verify-reset-code", { email, code }),
  resetPassword: (data: {
    new_password: string;
    token?: string;
    email?: string;
    code?: string;
  }) => api.post<{ message: string; email?: string }>("/auth/reset-password", data),
};

// ---------- Prompts ----------
export const promptsApi = {
  parse: (prompt: string) => api.post("/prompts/parse", { prompt }),
  llmHealth: () => api.get("/prompts/llm-health"),
};

// ---------- Workflows ----------
export const workflowsApi = {
  list: () => api.get<Workflow[]>("/workflows"),
  create: (data: Partial<Workflow>) => api.post<Workflow>("/workflows", data),
  get: (id: number) => api.get<Workflow>(`/workflows/${id}`),
  remove: (id: number) => api.delete(`/workflows/${id}`),
};

// ---------- Jobs ----------
export const jobsApi = {
  list: () => api.get<Job[]>("/jobs"),
  create: (data: {
    workflow_id?: number;
    prompt?: string;
    architecture?: "multi_agent" | "single_agent";
    processing_paradigm?: "pandas" | "mapreduce" | "spark";
  }) => api.post<Job>("/jobs", data),
  get: (id: number) => api.get<JobDetail>(`/jobs/${id}`),
  restart: (id: number) => api.post<Job>(`/jobs/${id}/restart`),
  remove: (id: number) => api.delete(`/jobs/${id}`),
};

// ---------- Cluster ----------
export const clusterApi = {
  nodes: () => api.get<ClusterNode[]>("/cluster/nodes"),
};

// ---------- Datasets ----------
export const datasetsApi = {
  list: () => api.get<Dataset[]>("/datasets"),
  rescan: () => api.post<Dataset[]>("/datasets/rescan"),
};

// ---------- Admin ----------
export const adminApi = {
  users: () => api.get<User[]>("/admin/users"),
  stats: () => api.get("/admin/stats"),
};

// ---------- HPC / HTC & Benchmarks (Modules 0 & 1) ----------
export const hpcApi = {
  getSlurmQueue: () => api.get("/hpc/slurm/queue"),
  getSlurmAccounting: (jobId?: number) => api.get("/hpc/slurm/accounting", { params: { job_id: jobId } }),
  submitSlurm: (data: any) => api.post("/hpc/slurm/submit", data),
  getHTCondorQueue: () => api.get("/hpc/htcondor/queue"),
  getHTCondorStatus: () => api.get("/hpc/htcondor/status"),
  submitHTCondor: (data: any) => api.post("/hpc/htcondor/submit", data),
  translate: (prompt: string, target: string) => api.post("/hpc/translate", { prompt, target }),
  runReAct: (prompt: string) => api.post("/hpc/react", { prompt }),
  getBenchmarkSuite: () => api.get("/hpc/benchmark/suite"),
  runBenchmark: () => api.post("/hpc/benchmark/run"),
  getAmdahl: (parallelFraction: number, numProcessors: number) =>
    api.get("/hpc/theory/amdahl", { params: { parallel_fraction: parallelFraction, num_processors: numProcessors } }),
  getQueueWait: (arrivalRate: number, serviceRate: number) =>
    api.get("/hpc/theory/queueing", { params: { arrival_rate: arrivalRate, service_rate: serviceRate } }),
};

// ---------- Multi-Turn Conversational Chat ----------
export interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
  metadata_json?: {
    mode?: string;
    topic_shifted?: boolean;
    reused_previous_result?: boolean;
    job_id?: number;
    dataset?: string;
    metrics?: any;
    chart_data?: { type: string; data: any };
    engine_metadata?: any;
    hpc_tool?: string;
    hpc_result?: any;
    llm_source?: string;
    language?: string;
    interaction_mode?: string;
  } | null;
  created_at: string;
}

export interface ConversationSummary {
  conversation_id: string;
  title: string;
  active_topic?: string | null;
  message_count: number;
  created_at: string;
  updated_at: string;
}

export interface ConversationDetail extends ConversationSummary {
  summary?: string | null;
  workflow_context?: Record<string, any> | null;
  messages: ChatMessage[];
}

export interface ChatTurnResponse {
  conversation_id: string;
  title: string;
  active_topic?: string | null;
  topic_shifted: boolean;
  reused_previous_result: boolean;
  mode: string;
  user_message: ChatMessage;
  assistant_message: ChatMessage;
  workflow_context?: Record<string, any> | null;
  summary?: string | null;
}

export const chatApi = {
  listSessions: () => api.get<ConversationSummary[]>("/chat/sessions"),
  createSession: (title?: string, job_id?: number | null) =>
    api.post<ConversationSummary>("/chat/sessions", { title, job_id }),
  getOrCreateJobSession: (jobId: number) =>
    api.post<ConversationDetail>(`/chat/jobs/${jobId}/session`),
  getSession: (conversationId: string) => api.get<ConversationDetail>(`/chat/sessions/${conversationId}`),
  deleteSession: (conversationId: string) => api.delete(`/chat/sessions/${conversationId}`),
  sendMessage: (data: {
    conversation_id?: string | null;
    job_id?: number | null;
    message: string;
    architecture?: "multi_agent" | "single_agent";
    processing_paradigm?: "pandas" | "mapreduce" | "spark";
    run_workflow?: boolean | null;
    language?: string;
    interaction_mode?: "text_to_text" | "speech_to_text" | "speech_to_speech";
  }) => api.post<ChatTurnResponse>("/chat/messages", data),
};
