// AADS Chat Types — extracted from page.tsx (Phase 1)

export interface Workspace {
  id: string;
  name: string;
  project_key?: string | null;
  display_name?: string;
  description?: string;
  icon: string;
  color: string;
  settings?: Record<string, unknown>;
}

export interface ChatSession {
  id: string;
  workspace_id: string;
  title: string;
  current_model: string;
  role_key?: string | null;
  current_execution_id?: string | null;
  created_at: string;
  updated_at: string;
  pinned: boolean;
  tags: string[];
  message_count: number;
  cost_total?: string | number;
}

export interface ChatMessage {
  id: string;
  idempotency_key?: string | null;
  session_id: string;
  execution_id?: string | null;
  role: "user" | "assistant" | "system";
  metadata?: Record<string, unknown> | null;
  content: string;
  content_length?: number;
  is_truncated?: boolean;
  status?: "streaming" | "rate_limited" | "completed";
  render_id?: string;
  render_key?: string;
  generation_id?: string | null;
  segment_id?: string | null;
  content_version?: string | number | null;
  content_completeness?: "minimal" | "preview" | "render" | "full";
  model_used?: string;
  /** 이 메시지를 보낸 화면의 접속 환경(서버 client_context 또는 전송 직전 client_env). 없으면 미확인. */
  client_context?: Record<string, unknown> | null;
  requested_model?: string | null;   // AADS: CEO가 선택한 요청 모델
  fallback_reason?: string | null;   // AADS: 실행 모델이 바뀐 사유
  intent?: string;
  input_tokens?: number;
  output_tokens?: number;
  cost_usd?: number;
  tokens_in?: number;
  tokens_out?: number;
  cost?: string | number;
  quality_score?: number | null;
  quality_details?: Record<string, unknown> | string | null;
  duration_sec?: number;
  duration_ms?: number;
  response_duration_sec?: number;
  response_duration_ms?: number;
  created_at?: string;
  edited_at?: string;
  reply_to_id?: string;
  branch_id?: string;
  branch_point_id?: string;
  artifact_id?: string;
  attachmentPreviews?: string[];
  attachments?: Array<{
    type?: string;
    file_id?: string;
    file_url?: string;
    thumbnail_url?: string;
    base64?: string;
    name?: string;
    mime?: string;
    mime_type?: string;
    media_type?: string;
  }>;
  tools_called?: Array<{
    type: string;
    tool_name: string;
    tool_use_id?: string;
    tool_input?: Record<string, unknown>;
    content?: string;
    thinking?: string;
    summary_only?: boolean;
    is_error?: boolean;
    error_type?: string;
    cancel_scope?: string;
    raw_error?: string;
  }>;
  has_tools?: boolean;
  tool_count?: number;
  tool_names?: string[];
  tool_hydration_status?: "loading" | "loaded" | "error";
  confidence_label?: "db_realtime" | "ai_inference" | "mixed";
  thinking_summary?: string;
  thought_summary?: string;
  bookmarked?: boolean;
  sources?: Array<Record<string, unknown>>;
  is_system_group?: boolean;
}

export interface ChatExecution {
  id: string;
  session_id: string;
  user_message_id?: string | null;
  assistant_message_id?: string | null;
  requested_model?: string | null;
  actual_model?: string | null;
  status: string;
  retry_count: number;
  last_event_id?: string | null;
  error_message?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ChatTodoItem {
  id: string;
  session_id: string;
  message_id?: string | null;
  execution_id?: string | null;
  title: string;
  status: "pending" | "in_progress" | "completed" | "failed" | "skipped";
  sort_order: number;
  source: string;
  metadata?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  completed_at?: string | null;
}

export interface Artifact {
  id: string;
  session_id: string;
  workspace_id?: string;
  artifact_type: "report" | "code" | "chart" | "dashboard" | "text" | "image" | "file" | "table" | "task_card" | "full_response" | "html_preview";
  title: string;
  content: string;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export type Theme = "dark" | "light";
export type ArtifactMode = "wide" | "full" | "mini" | "hidden";
// `files` — 이 대화가 **파일로 저장한 문서**. `report` 와 다르다.
// report 는 `chat_artifacts`(대화 안에서 만들어진 것), files 는
// `write_remote_file` 로 디스크에 쓴 것이다. 2026-09-14 대표님 지적:
// "보고서로 저장된 파일명 리스트가 안나오더라".
export type ArtifactTab = "directive" | "report" | "files" | "code" | "chart" | "agenda" | "tasks" | "auto_approvals" | "browser" | "log" | "deploy" | "dialog" | "html_preview";
export type ScreenSize = "desktop" | "tablet" | "mobile";

// Theme CSS variables
export const DARK: Record<string, string> = {
  "--ct-bg": "#0f0f23",
  "--ct-sb": "#1a1a2e",
  "--ct-card": "#16213e",
  "--ct-input": "#1a1a2e",
  "--ct-border": "#2d2d4a",
  "--ct-accent": "#6C63FF",
  "--ct-accent-h": "#5A52E0",
  "--ct-text": "#e2e8f0",
  "--ct-text2": "#8892a4",
  "--ct-user": "#6C63FF",
  "--ct-ai": "#1e1e3a",
  "--ct-code": "#0a0a1a",
  "--ct-hover": "#232340",
};

export const LIGHT: Record<string, string> = {
  "--ct-bg": "#f8f9fa",
  "--ct-sb": "#ffffff",
  "--ct-card": "#ffffff",
  "--ct-input": "#ffffff",
  "--ct-border": "#e2e8f0",
  "--ct-accent": "#4A45B0",
  "--ct-accent-h": "#3c38a0",
  "--ct-text": "#1a202c",
  "--ct-text2": "#718096",
  "--ct-user": "#4A45B0",
  "--ct-ai": "#f0f0f8",
  "--ct-code": "#f1f5f9",
  "--ct-hover": "#e8e8f0",
};
