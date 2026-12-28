// AADS-OHVIS-CONSOLE: 오비스 창(/ohvis) — GET /ohvis/console/summary 한 번으로
// 화면 다섯 칸을 채운다. 백엔드 app/api/ohvis_console.py 의 SECTION_KEYS 와 짝이다.
export type OhvisCredentialScope = Record<string, { credential_id: string; field: "username" | "password" }>;
export type OhvisRecordingContext = {
  lane?: "server" | "pc";
  browser_work_key?: string;
  credential_scope?: OhvisCredentialScope;
};

export interface OhvisConsoleMessage {
  id: string;
  session_id: string | null;
  title: string;
  status: string;
  task_type: string;
  judgement: string;
  result_summary: string;
  step_count: number;
  cost_usd: number;
  created_at: string | null;
  completed_at: string | null;
  reported_at: string | null;
}
export interface OhvisConsoleRun {
  id: string;
  recipe_name: string;
  domain: string;
  recipe_version: number;
  status: string;
  llm_calls: number;
  error: string;
  failed_step_seq: number | null;
  blocked_step_seq: number | null;
  blocked_risk: string;
  duration_ms: number;
  triggered_by: string;
  task_id: string | null;
  started_at: string | null;
  finished_at: string | null;
}
export interface OhvisConsoleStep {
  seq: number;
  phase: string;
  action: string;
  risk: string;
  status: string;
  attempts: number;
  duration_ms: number;
  llm_calls: number;
  error: string;
  url: string;
  has_screenshot: boolean;
  approval_id: string | null;
  created_at: string | null;
}
export interface OhvisConsoleFrame {
  task_id: string;
  frame_url: string;
  media_type: string;
  width: number | null;
  height: number | null;
  has_image: boolean;
  current_url: string;
  page_title: string;
  current_step: string;
  captured_at: string | null;
  updated_at: string | null;
}
export interface OhvisConsoleApproval {
  id: string;
  run_id: string | null;
  step_seq: number | null;
  action: string;
  risk: string;
  risk_level: string;
  status: string;
  summary: string;
  requested_by: string;
  requested_at: string | null;
  expires_at: string | null;
  requires_confirmation: boolean;
  confirm_text: string;
}
export interface OhvisRecipeStepSummary {
  seq: number;
  phase: string;
  action: string;
  risk: string;
  url_host: string;
  selector: string;
}
export interface OhvisRecipeRegistration {
  id: string;
  status: string;
  name: string;
  domain: string;
  version?: number | string | null;
  max_risk?: string;
  step_count?: number;
  verify_count?: number;
  requested_by?: string | null;
  requested_at?: string | null;
  decided_at?: string | null;
  rejection_reason?: string | null;
  decision_reason?: string | null;
  screen_evidence_url?: string;
  step_summaries?: OhvisRecipeStepSummary[];
}
export interface OhvisConsoleLoop {
  id: number;
  name: string;
  loop_type: string;
  project: string;
  status: string;
  enabled: boolean;
  failed: boolean;
  interval_seconds: number | null;
  current_iteration: number;
  max_iterations: number | null;
  consecutive_failures: number;
  last_success: boolean | null;
  last_run_at: string | null;
  next_run_at: string | null;
  created_at: string | null;
}
export interface OhvisConsoleReport {
  id: string;
  title: string;
  status: string;
  summary: string;
  cost_usd: number;
  completed_at: string | null;
  reported_at: string | null;
}
export interface OhvisConsoleSummary {
  generated_at: string;
  session_id: string | null;
  conversation: { session_id: string | null; count: number; messages: OhvisConsoleMessage[]; quick_commands: string[] };
  live: {
    is_live: boolean;
    run: OhvisConsoleRun | null;
    frame: OhvisConsoleFrame | null;
    timeline: OhvisConsoleStep[];
    kpis: { llm_calls: number; steps: number; approvals: number; blocked: number };
  };
  approvals: { count: number; items: OhvisConsoleApproval[] };
  schedules: { count: number; items: OhvisConsoleLoop[] };
  reports: { count: number; items: OhvisConsoleReport[] };
}

// T-072: Flat API response types
export interface DirectiveItem { task_id: string; title: string; project: string; status: string; error_type: string | null; started_at: string; completed_at: string | null; duration_seconds: number | null; created_at: string; file_path: string; }
export interface DirectivesResponse { status: string; total: number; running: number; completed: number; error: number; error_breakdown: Record<string, number>; project_breakdown: Record<string, number>; summary: Record<string, number>; items: DirectiveItem[]; directives: DirectiveItem[]; }
export interface CollectorOverview { projects: Array<{ project_key: string; site_count: number; active_account_count: number }>; totals: { connected_sites: number; active_accounts: number; running_jobs: number; action_required_jobs: number; failed_jobs: number }; job_statuses: Record<string, number>; demo: boolean; challenge_contract?: { auto_bypass_allowed: boolean; user_approved_automation_allowed?: boolean; responsibility_acceptance_required?: boolean; challenge_values_persisted: boolean; supported_challenge_kinds: string[]; allowed_resume_resolutions: string[]; resume_strategy: string; physical_input_challenge_kinds?: string[] }; }
export interface CollectorSite { id: string; project_key: string; site_key: string; display_name: string; runtime: string; data_categories: string[]; account_count: number; connected_account_count: number; last_collected_at?: string; enabled: boolean; }
export interface CollectorJob { id: string; status: string; site_key: string; work_key: string; runtime: string; error_code?: string; message?: string; updated_at: string; payload: { project_key?: string; recipe_id?: string }; challenge?: { kind?: string; page_url?: string; evidence?: string[]; resume_token?: string; auto_bypass_allowed?: boolean; user_approved_automation_allowed?: boolean; responsibility_acceptance_required?: boolean; requires_user_approval?: boolean; requires_user_physical_input?: boolean; challenge_values_persisted?: boolean; requires_user_intervention?: boolean; allowed_resolutions?: string[]; resume_strategy?: string; resolved_by_user?: boolean; approved_automation_requested?: boolean; responsibility_accepted?: boolean; physical_input_completed?: boolean }; }
export interface GoalSummary {
  id?: string;
  goal_id?: string;
  title: string;
  project: string;
  priority: string;
  priority_order?: number | null;
  status: string;
  progress?: number;
  goal_paused?: boolean;
  goal_paused_reason?: string | null;
}
export interface GoalTask {
  task_type: string;
  task_id: string;
  status: string;
}
export interface GoalMilestone {
  id: string;
  title: string;
  sequence: number;
  status: string;
  auto_advance: boolean;
  completion_criteria?: string | null;
  tasks?: GoalTask[];
}
export interface GoalDetail extends GoalSummary {
  goal_id: string;
  success_criteria?: string | null;
  milestones_total: number;
  milestones_completed: number;
  milestones: GoalMilestone[];
}
export interface GoalWorkTaskCounts {
  total: number; completed: number; in_progress: number; blocked: number;
  draft?: number; ready?: number; in_review?: number; cancelled?: number;
}
export interface GoalWorkOwner {
  source: "assigned" | "milestone_owner" | "goal_lead" | "none";
  session_id?: string | null;
  session_title?: string | null;
  role_key?: string | null;
}
export interface GoalWorkSummary {
  epic: GoalWorkTaskCounts; story: GoalWorkTaskCounts; task: GoalWorkTaskCounts;
}
export interface GoalWorkMilestoneSummary {
  milestone_id: string;
  title?: string;
  sequence_order?: number;
  status?: string;
  owner?: GoalWorkOwner | null;
  work_summary?: GoalWorkSummary | null;
}
export interface GoalWorkItem {
  id: string;
  goal_id: string;
  milestone_id: string;
  parent_id?: string | null;
  type: "epic" | "story" | "task";
  title: string;
  description?: string | null;
  status: string;
  priority: string;
  progress: number;
  version: number;
  assignment_id?: string | null;
  milestone_title?: string | null;
  milestone_sequence?: number | null;
  last_error?: string | null;
  pending_approval_count: number;
  evidence?: {
    count: number;
    verified_count: number;
    items?: Array<{
      id: string;
      evidence_type: string;
      uri: string;
      criterion_key?: string | null;
      verified: boolean;
      created_at: string;
    }>;
  };
  recovery?: {
    change_set_id: string;
    change_set_state: string;
    outbox_id?: string | null;
    delivery_state?: string | null;
    attempts?: number | null;
    available_at?: string | null;
    last_error?: string | null;
    can_retry: boolean;
  } | null;
  dependencies?: Array<{ work_item_id: string; type: string }>;
  effective_owner?: GoalWorkOwner | null;
  child_status_counts?: Record<string, number>;
  task_counts?: GoalWorkTaskCounts;
  children: GoalWorkItem[];
}
export interface GoalWorkTree {
  goal_id: string;
  project: string;
  version: number;
  last_error?: string | null;
  pending_approval_count: number;
  items: GoalWorkItem[];
  milestones?: GoalWorkMilestoneSummary[];
}
export interface GoalGovernance {
  goal_id: string;
  project: string;
  version: number;
  assignments: Array<{
    id: string;
    role_key: string;
    session_id: string;
    session_title?: string | null;
  }>;
  policy?: { id?: string; policy_hash?: string; mode: string; effective_at?: string | null; fail_closed?: boolean };
  feature?: { enabled: boolean; flag: string };
}
export interface GoalApprovalGrant {
  id: string;
  status: string;
  principal_session_id: string;
  assignment_id: string;
  milestone_id?: string | null;
  epic_id?: string | null;
  story_id?: string | null;
  actions: string[];
  tool_groups: string[];
  max_risk_tier: string;
  environments: string[];
  max_executions: number;
  used_executions: number;
  remaining_uses: number;
  valid_from: string;
  expires_at: string;
  revoked_at?: string | null;
  revoked_reason?: string | null;
  policy_version?: string | null;
  last_used_at?: string | null;
}
export interface WorkItemApprovalPreview {
  tenant_id: string;
  project: string;
  version: number;
  last_error?: string | null;
  pending_approval_count: number;
  current?: Record<string, unknown>;
  approval?: {
    id: string;
    state: string;
    risk_tier: string;
    patch_hash: string;
    patch?: Array<Record<string, unknown>>;
    base_version: number;
    target_version?: number | null;
    action?: string | null;
    rationale?: string | null;
    expected_effect?: string | null;
    rollback_plan?: string | null;
    environment?: string | null;
    risk_factors?: string[];
    last_error?: string | null;
    approval_request_id?: string | null;
  } | null;
}
export interface HandoverEntry {
  id: string;
  project_key: string;
  entry_key: string;
  entry_type: "status" | "decision" | "task" | "risk" | "verification" | "note";
  title: string;
  summary?: string | null;
  body: string;
  status: "active" | "resolved" | "superseded" | "archived";
  priority: "P0" | "P1" | "P2" | "P3";
  source_kind: string;
  source_session_id?: string | null;
  source_path?: string | null;
  revision: number;
  metadata?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}
export interface HandoverEvent {
  id: number;
  entry_id: string;
  project_key: string;
  event_type: string;
  revision: number;
  change_summary?: string | null;
  changed_by?: string | null;
  created_at: string;
}
export interface HandoverSearchResponse { items: HandoverEntry[]; total: number; limit: number; offset: number; }
export interface HandoverEventsResponse { items: HandoverEvent[]; total: number; }
export interface ChatWorkspaceRoleOption {
  value: string;
  role?: string;
  label: string;
  display_name_ko?: string | null;
  project_scope?: string[];
  role_category?: string | null;
  role_category_label_ko?: string | null;
  role_group_order?: number | null;
  lifecycle_stage?: string | null;
  when_to_use?: string[] | null;
  how_to_instruct?: string[] | null;
  instruction_template?: string | null;
}
export interface ChatWorkspaceRolesResponse { roles: ChatWorkspaceRoleOption[]; total: number; }
export interface UsageCostItem {
  surface: string;
  model: string;
  cost_source: string;
  samples: number;
  measured_calls: number;
  input_tokens: number;
  output_tokens: number;
  total_cost_usd: number | null;
  billed_usd: number | null;
  provider?: string | null;
}

export interface UsageCostsResponse {
  days: number;
  generated_at: string;
  items: UsageCostItem[];
}

export interface AdminDeployStatusResponse {
  servers: Array<{
    id: string;
    name: string;
    ip: string;
    health_monitored?: boolean;
    projects: Array<{
      name: string;
      status: "ok" | "error" | "unknown";
      last_commit: string | null;
      last_deploy_at: string | null;
    }>;
  }>;
}

export interface OpsServerStatusResponse {
  servers?: Array<{
    server_id?: string | number;
    id?: string;
    name?: string;
    display_name?: string;
    ip?: string;
    status?: string;
    health_monitored?: boolean;
    projects?: string[];
  }>;
}
export interface AdminSessionItem {
  [key: string]: unknown;
  session_id: string;
  tenant_id?: string;
  tenant_name?: string;
  tenant_kind?: string;
  user_id?: string | null;
  user_email?: string;
  user_name?: string;
  member_emails?: string;
  workspace: string;
  title?: string;
  role_key?: string;
  current_model?: string;
  created_at: string | null;
  updated_at?: string | null;
  message_count: number;
  latest_user_message?: string;
  latest_assistant_message?: string;
}
export interface AdminSessionMessage {
  message_id: string;
  role: string;
  content: string;
  model_used: string;
  intent: string;
  cost: number;
  tokens_in: number;
  tokens_out: number;
  created_at: string | null;
}
export interface AdminSessionDetailResponse {
  session: AdminSessionItem;
  messages: AdminSessionMessage[];
  total: number;
}
export interface AdminUsersOverviewResponse {
  generated_at: string;
  window_days: number;
  summary: Record<string, number>;
  tables: Record<string, boolean>;
  plans: Array<{ plan: string; users: number }>;
  membership_roles: Array<{ role: string; status: string; memberships: number }>;
  tenants: Array<{
    tenant_id: string;
    slug: string;
    name: string;
    kind: string;
    status: string;
    active_members: number;
    pending_invites: number;
    created_at: string | null;
  }>;
  users: Array<{
    user_id: string;
    email: string;
    name: string;
    role: string;
    status: string;
    plan: string;
    default_tenant_name: string;
    tenant_count: number;
    sessions_30d: number;
    messages_30d: number;
    tokens_30d: number;
    cost_30d: number;
    created_at: string | null;
    updated_at: string | null;
    last_seen_at: string | null;
  }>;
  daily: Array<{ day: string; signups: number }>;
  pagination?: { total: number; page: number; page_size: number };
}

export interface UserApiKeyItem {
  id: string;
  provider: string;
  masked_key: string;
  display_name?: string | null;
  is_active: boolean;
  last_used_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface UserProjectServerItem {
  id: string;
  label: string;
  host: string;
  ssh_user: string;
  ssh_port: number;
  auth_type: string;
  status: string;
  connection_state: string;
  workspace_id?: string | null;
  project_key: string;
  metadata: Record<string, unknown>;
  last_checked_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserProjectServerRouteResponse {
  ok: boolean;
  status: string;
  event_id: number;
  created_at: string;
  route_target: string;
  will_use_ohvis_resources: boolean;
  requires_user_server_connection: boolean;
  server?: UserProjectServerItem | null;
  routing: Record<string, unknown>;
  next_action: string;
}

export interface CanonicalDocument {
  id: string;
  document_key: string;
  kind: string;
  title: string;
  generation: number;
  latest_revision_id: string | null;
  approved_revision_id: string | null;
  updated_at: string;
  status: string;
  // 구버전 서버는 이 필드를 주지 않는다(undefined).
  approval_required?: boolean;
}
export interface CanonicalDocumentDetail {
  approval_card?: {
    type: "canonical_document_approval";
    schema_version: 1;
    project: string;
    document_key: string;
    revision_id: string;
    revision: number;
    generation: number;
    can_approve: boolean;
  } | null;
  document: CanonicalDocument;
  revision: { id: string; version: string; title: string; content: string; change_summary: string | null } | null;
  status: string;
  authoritative: boolean;
}
export interface CanonicalDocumentHistory {
  revisions: Array<{ id: string; revision: number; version: string; title: string; change_summary: string | null; created_at: string; status: string }>;
}

// AADS-OHVIS-INBOX: 알림 모아보기(/inbox) — aads-server app/api/inbox.py 응답과 짝이다.
export type InboxTab = "action" | "alert" | "change" | "runner";
export interface InboxItem {
  source: string;
  source_id: string;
  tab: InboxTab;
  project: string;
  severity: string;
  title: string;
  summary: string;
  occurred_at_kst: string;
  count: number;
  read: boolean;
  link: string;
  actions: string[];
}
export interface InboxSummary {
  tabs: Record<InboxTab, { total: number; unread: number }>;
  degraded_sources: string[];
}
export interface InboxListResponse {
  tab: InboxTab;
  items: InboxItem[];
  next_cursor: string | null;
  degraded_sources: string[];
}
export interface InboxListParams {
  tab: InboxTab;
  project?: string;
  unreadOnly?: boolean;
  cursor?: string | null;
  limit?: number;
}
export interface InboxReadResult {
  ok: boolean;
  tab?: InboxTab;
  marked: Record<string, number>;
  failed_sources: string[];
}

export class InboxApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "InboxApiError";
    this.status = status;
  }
}

import type {
  HealthResponse,
  ProjectListResponse,
  ProjectStatusResponse,
  CreateProjectResponse,
  AutoRunResponse,
  LoginResponse,
  MeResponse,
  ConversationsResponse,
  ConversationStatsResponse,
  PublicSummaryResponse,
  MemorySearchResponse,
  MemoryInboxResponse,
} from "@/types";
import type { AutomationCallResult, AutomationDraftView, AutomationSchedule } from "./automationDraft";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || "https://aads.newtalk.kr/api/v1";

export function getAuthHeaders(): Record<string, string> {
  if (typeof window === "undefined") return {};
  const token = localStorage.getItem("aads_token");
  if (token) return { Authorization: `Bearer ${token}` };
  const cookieToken = document.cookie
    .split("; ")
    .find((row) => row.startsWith("aads_token="))
    ?.split("=")[1];
  if (!cookieToken) return {};
  const decoded = decodeURIComponent(cookieToken);
  localStorage.setItem("aads_token", decoded);
  return { Authorization: `Bearer ${decoded}` };
}

// AADS-AUTH-401: 401 응답 시 토큰 정리 + 로그인 페이지 리다이렉트 (중복 실행 방지)
let _redirecting401 = false;
export function handle401Redirect(): void {
  if (typeof window === "undefined") return;
  if (_redirecting401) return;
  _redirecting401 = true;
  try {
    localStorage.removeItem("aads_token");
    document.cookie = "aads_token=; path=/; max-age=0";
  } catch {}
  // Preserve hash-based chat session IDs across an expired-login round trip.
  const cur = window.location.pathname + window.location.search + window.location.hash;
  if (!cur.startsWith("/login")) {
    const next = encodeURIComponent(cur);
    window.location.href = `/login?next=${next}&reason=session_expired`;
  }
}

export interface AutoRouting {
  default_model: { provider: string; model_id: string; display_name: string } | null;
  intent_policies: Array<{ intent: string; provider: string; model_id: string }>;
}

export interface FallbackCandidate {
  provider: string;
  model_id: string;
  display_order: number;
  is_enabled: boolean;
  availability?: string;
  excluded_reason?: string | null;
}

export interface ModelFallbackChain {
  source_provider: string;
  source_model_id: string;
  chain: FallbackCandidate[];
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    credentials: options?.credentials ?? "include",
    headers: {
      "Content-Type": "application/json",
      ...getAuthHeaders(),
      ...options?.headers,
    },
  });
  if (res.status === 401) {
    handle401Redirect();
    throw new Error("401: 세션이 만료되었습니다. 다시 로그인해주세요.");
  }
  if (!res.ok) {
    throw new Error(`API error ${res.status}: ${await res.text()}`);
  }
  return res.json() as Promise<T>;
}

// 알림 모아보기는 관리자 전용이다. 비관리자의 401/403 을 세션 만료로 보지 않는다
// (전역 로그아웃 없음) — runner-77b1c37f 의 softAuth 와 같은 규칙.
async function inboxRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    credentials: options?.credentials ?? "include",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...getAuthHeaders(),
      ...options?.headers,
    },
  });
  if (!res.ok) throw new InboxApiError(res.status, `API error ${res.status}`);
  return res.json() as Promise<T>;
}

// Vault 보안 입력(채팅 카드) — 비밀번호가 오가는 호출이라 일반 request() 를 쓰지 않는다.
// request() 는 실패 시 응답 본문을 Error 메시지에 싣는다. 여기서는 본문을 버리고
// 오류 코드(detail.error)와 상태만 돌려준다. 어떤 값도 console/로그에 남기지 않는다.
export type VaultCredentialRequestStatus =
  | "pending" | "submitted" | "verified" | "failed" | "expired" | "cancelled";

export interface VaultCredentialRequestView {
  id: string;
  status: VaultCredentialRequestStatus;
  origin: string;
  host: string;
  login_url: string;
  reason?: string;
  expires_at?: string | null;
}

export type VaultCredentialCallResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code: string; requestStatus?: string; retryAfter?: number };

async function vaultCredentialRequestCall<T>(path: string, init?: RequestInit): Promise<VaultCredentialCallResult<T>> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/agent-vault/credential-requests/${path}`, {
      ...init,
      credentials: "include",
      cache: "no-store",
      headers: { "Content-Type": "application/json", ...getAuthHeaders() },
    });
  } catch {
    return { ok: false, status: 0, code: "network" };
  }
  if (res.status === 401) {
    handle401Redirect();
    return { ok: false, status: 401, code: "unauthorized" };
  }
  if (!res.ok) {
    let code = "";
    let requestStatus: string | undefined;
    try {
      const body = (await res.json()) as { detail?: { error?: unknown; status?: unknown } | string };
      const detail = body?.detail;
      if (detail && typeof detail === "object") {
        if (typeof detail.error === "string") code = detail.error;
        if (typeof detail.status === "string") requestStatus = detail.status;
      }
    } catch {
      // 본문이 JSON 이 아니면 상태 코드만 쓴다.
    }
    const ra = Number(res.headers.get("Retry-After"));
    return { ok: false, status: res.status, code, requestStatus, retryAfter: Number.isFinite(ra) && ra > 0 ? ra : undefined };
  }
  try {
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, status: res.status, code: "invalid_response" };
  }
}

export interface ServerSecret {
  name: string;
  display_name: string;
  configured: boolean;
  source: "env" | "vault" | "none";
  created_at: string | null;
}

export type ServerSecretResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code: string; retryAfter?: string };

async function serverSecretCall<T>(path: string, options?: RequestInit): Promise<ServerSecretResult<T>> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      ...options, credentials: "include", cache: "no-store",
      headers: { "Content-Type": "application/json", ...getAuthHeaders() },
    });
  } catch {
    return { ok: false, status: 0, code: "network" };
  }
  if (res.status === 401) {
    handle401Redirect();
    return { ok: false, status: 401, code: "unauthorized" };
  }
  if (!res.ok) {
    let code = "";
    try {
      const body = await res.json() as { detail?: { code?: unknown } };
      if (typeof body.detail?.code === "string") code = body.detail.code;
    } catch { /* Ignore malformed error bodies. */ }
    return { ok: false, status: res.status, code, retryAfter: res.headers.get("Retry-After") || undefined };
  }
  try {
    return { ok: true, data: await res.json() as T };
  } catch {
    return { ok: false, status: res.status, code: "invalid_response" };
  }
}

// 업무 자동화 초안 — 서버가 문장(카드)을 만들어 주므로 오류 본문 대신 상태·코드만 돌려준다.
// 기능 스위치가 꺼져 있으면 404(automation_drafts_disabled)다. 호출부가 '준비 중'으로 처리한다.
async function automationCall<T>(
  path: string, init?: { method?: string; body?: unknown },
): Promise<AutomationCallResult<T>> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method: init?.method ?? "GET",
      credentials: "include",
      cache: "no-store",
      headers: { "Content-Type": "application/json", ...getAuthHeaders() },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    return { ok: false, status: 0, code: "network" };
  }
  if (res.status === 401) {
    handle401Redirect();
    return { ok: false, status: 401, code: "unauthorized" };
  }
  if (!res.ok) {
    let code = "";
    let actual: string | undefined;
    try {
      const body = (await res.json()) as { detail?: { error?: unknown; actual?: unknown } | string };
      const detail = body?.detail;
      if (detail && typeof detail === "object") {
        if (typeof detail.error === "string") code = detail.error;
        if (typeof detail.actual === "string") actual = detail.actual;
      }
    } catch {
      // 본문이 JSON 이 아니면 상태 코드만 쓴다.
    }
    return { ok: false, status: res.status, code, actual };
  }
  try {
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, status: res.status, code: "invalid_response" };
  }
}

export interface OhvisConsoleCommandResult {
  status: string;
  task_id?: string;
  session_id?: string;
  execution?: string;
  draft_id?: string;
  card?: unknown;
}

export interface RunnerHostPolicy {
  max_concurrent: number | null;
  heavy_slots: number | null;
  urgent_reserved_slots: number | null;
  low_priority_nice: number | null;
  revision: number;
  updated_by: string | null;
  updated_at: string | null;
}
export interface RunnerHostPolicyHost {
  host: string;
  projects: string[];
  engine_mode: string;
  env_max_concurrent: number | null;
  alive: boolean | null;
  running: number;
  queued: number;
  policy: RunnerHostPolicy | null;
}
export interface RunnerHostPolicyResponse {
  hosts: RunnerHostPolicyHost[];
  limits: Record<"max_concurrent" | "heavy_slots" | "urgent_reserved_slots" | "low_priority_nice", { min: number; max: number }>;
  apply_hint_sec: number;
  generated_at: string;
}
export interface RunnerHostPolicyUpdate {
  host: string;
  max_concurrent: number | null;
  heavy_slots: number;
  urgent_reserved_slots: number;
  expected_revision: number | null;
}
export interface RunnerHostPolicySaveResult {
  ok: boolean;
  host: string;
  policy: RunnerHostPolicy | null;
  apply_hint_sec: number;
}

const _meInflight = new Map<string, Promise<MeResponse | null>>();

export type GoalApprovalOption = { label: string; description: string; risk_tone: "warning" | "danger" };
export type GoalApprovalPolicy = {
  auto_approve_high: boolean;
  auto_approve_critical: boolean;
  max_executions: number;
  used: number;
  profile?: "trading" | "general";
  options?: Partial<Record<"auto_approve_high" | "auto_approve_critical", GoalApprovalOption>>;
};

export const api = {
  getInboxSummary: () => inboxRequest<InboxSummary>("/inbox/summary"),
  getInbox: (params: InboxListParams) => {
    const qs = new URLSearchParams({ tab: params.tab });
    if (params.project) qs.set("project", params.project);
    if (params.unreadOnly) qs.set("unread_only", "true");
    if (params.cursor) qs.set("cursor", params.cursor);
    if (params.limit) qs.set("limit", String(params.limit));
    return inboxRequest<InboxListResponse>(`/inbox?${qs.toString()}`);
  },
  markInboxRead: (items: Array<Pick<InboxItem, "source" | "source_id">>) =>
    inboxRequest<InboxReadResult>("/inbox/read", {
      method: "POST",
      body: JSON.stringify({ items: items.map((i) => ({ source: i.source, source_id: i.source_id })) }),
    }),
  markInboxReadAll: (tab: InboxTab, before: string) =>
    inboxRequest<InboxReadResult>("/inbox/read-all", {
      method: "POST",
      body: JSON.stringify({ tab, before }),
    }),
  getServerCpuDetail: (serverId: string, minutes = 15) => request<unknown>(`/ops/servers/${encodeURIComponent(serverId)}/cpu-detail?minutes=${minutes}&top_n=10`),
  getOpsStatus: () => request<OpsServerStatusResponse>("/ops/status"),
  getCollectorOverview: () => request<CollectorOverview>("/authenticated-site-collector/overview"),
  getCollectorSites: (projectKey?: string) =>
    request<{ sites: CollectorSite[]; count: number }>(
      `/authenticated-site-collector/site-profiles${projectKey ? `?project_key=${encodeURIComponent(projectKey)}` : ""}`,
    ),
  getCollectorJobs: (projectKey?: string, status?: string) => {
    const query = new URLSearchParams();
    if (projectKey) query.set("project_key", projectKey);
    if (status) query.set("status", status);
    return request<{ jobs: CollectorJob[]; count: number }>(
      `/authenticated-site-collector/jobs${query.size ? `?${query}` : ""}`,
    );
  },
  createCollectorJob: (data: { project_key: string; site_key: string; recipe_id: string; recipe_version?: string; work_key?: string }) =>
    request<{ status: string; job: CollectorJob }>("/authenticated-site-collector/jobs", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  reportCollectorChallenge: (jobId: string, data: { challenge_kind: string; page_url?: string; message?: string; evidence?: string[]; approval_scope?: Record<string, unknown> }) =>
    request<{ status: string; same_work_key: boolean; job: CollectorJob }>(
      `/authenticated-site-collector/jobs/${encodeURIComponent(jobId)}/challenge-action-required`,
      { method: "POST", body: JSON.stringify(data) },
    ),
  resumeCollectorJob: (
    jobId: string,
    resolution: string,
    note = "",
    options: { responsibility_accepted?: boolean; physical_input_completed?: boolean } = {},
  ) =>
    request<{ status: string; same_work_key: boolean; job: CollectorJob }>(
      `/authenticated-site-collector/jobs/${encodeURIComponent(jobId)}/resume`,
      { method: "POST", body: JSON.stringify({ resolution, note, ...options }) },
    ),
  dryRunCollectorRecipe: (recipeId: string, version = "v1", targetUrl = "") =>
    request<unknown>(
      `/authenticated-site-collector/recipes/${encodeURIComponent(recipeId)}/dry-run?version=${encodeURIComponent(version)}`,
      { method: "POST", body: JSON.stringify({ target_url: targetUrl }) },
    ),
  getHealth: () => request<HealthResponse>("/health"),

  getProjects: (limit = 20, offset = 0) =>
    request<ProjectListResponse>(`/projects?limit=${limit}&offset=${offset}`),

  getProjectStatus: (id: string) =>
    request<ProjectStatusResponse>(`/projects/${id}/status`),

  createProject: (description: string) =>
    request<CreateProjectResponse>("/projects", {
      method: "POST",
      body: JSON.stringify({ description }),
    }),

  autoRunProject: (id: string) =>
    request<AutoRunResponse>(`/projects/${id}/auto_run`, { method: "POST" }),

  getProjectCosts: (id: string) =>
    request<{ project_id: string; costs: import("@/types").CostInfo }>(`/projects/${id}/costs`),

  resumeProject: (id: string, approved: boolean = true, feedback: string = "승인") =>
    request<{ project_id: string; status: string; checkpoint_stage: string }>(
      `/projects/${id}/resume?approved=${approved}&feedback=${encodeURIComponent(feedback)}`,
      { method: "POST" }
    ),

  login: (email: string, password: string) =>
    request<LoginResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  // 같은 토큰으로 동시에 여러 번 불린다(2026-09-14 /chat 실측: 2280~2957ms,
  // 2314~3285ms 로 겹쳐서 2회). 진행 중인 요청만 공유하고 끝나면 즉시 버린다 —
  // 캐시가 아니므로 로그인 상태 갱신 의도를 막지 않는다.
  getMe: (token: string): Promise<MeResponse | null> => {
    const pending = _meInflight.get(token);
    if (pending) return pending;
    const run = fetch(`${BASE_URL}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? (r.json() as Promise<MeResponse>) : null))
      .finally(() => {
        _meInflight.delete(token);
      });
    _meInflight.set(token, run);
    return run;
  },

  getConversations: (project?: string, keyword?: string, limit = 50, offset = 0) =>
    request<ConversationsResponse>(
      `/conversations?${project ? `project=${project}&` : ''}${keyword ? `keyword=${encodeURIComponent(keyword)}&` : ''}limit=${limit}&offset=${offset}`
    ),
  getConversationStats: () => request<ConversationStatsResponse>('/conversations/stats'),
  // T-077: Channel-based conversation API
  getConversationChannels: () => request<any>('/conversations/channels'),
  getConversationMessages: (channel: string, limit = 50, offset = 0) =>
    request<any>(`/conversations/messages?channel=${encodeURIComponent(channel)}&limit=${limit}&offset=${offset}`),
  searchConversations: (q: string, channel = 'ALL', limit = 20) =>
    request<any>(`/conversations/search?q=${encodeURIComponent(q)}&channel=${encodeURIComponent(channel)}&limit=${limit}`),
  getPublicSummary: () => request<PublicSummaryResponse>('/context/public-summary'),
  getMemorySearch: (params?: { agent_id?: string; memory_type?: string; keyword?: string }) => {
    const q = new URLSearchParams();
    if (params?.agent_id) q.set('agent_id', params.agent_id);
    if (params?.memory_type) q.set('memory_type', params.memory_type);
    if (params?.keyword) q.set('keyword', params.keyword);
    return request<MemorySearchResponse>(`/memory/search?${q.toString()}`);
  },
  getManagerInbox: (agentId: string) => request<MemoryInboxResponse>(`/memory/inbox/${agentId}`),

  // T-049: CEO Dashboard extensions
  getProjectDashboard: () => request<any>("/projects/dashboard"),
  getProjectDetail: (id: string) => request<any>(`/projects/dashboard/${id}`),
  getTimeline: () => request<any>("/projects/dashboard/timeline"),
  getAlerts: () => request<any>("/projects/dashboard/alerts"),
  getCeoDecisions: (days?: number) => request<any>(`/memory/ceo-decisions?days=${days || 30}`),

  // T-072: Directives + Reports + Task-History (flat response)
  getDirectives: (project?: string) => request<any>(`/dashboard/directives${project && project !== "all" ? `?project=${encodeURIComponent(project)}` : ""}`),
  getReports: (project?: string) => request<any>(`/dashboard/reports${project && project !== "all" ? `?project=${encodeURIComponent(project)}` : ""}`),
  getReportDetail: (filename: string) => request<any>(`/dashboard/reports/${encodeURIComponent(filename)}`),
  getTaskHistory: () => request<any>("/dashboard/task-history"),
  getDirectiveDetail: (taskId: string) => request<any>(`/dashboard/directives/${encodeURIComponent(taskId)}`),

  // T-067: Analytics
  getAnalytics: () => request<any>("/dashboard/analytics"),
  getDocuments: (tag?: string) => request<any>("/documents" + (tag ? "?tag=" + encodeURIComponent(tag) : "")),
  getDocumentContent: (docId: string) => request<any>("/documents/" + encodeURIComponent(docId)),
  listCanonicalDocuments: (project: string, query = "", approvalRequired = false) => {
    const params = new URLSearchParams({ limit: "100" });
    if (query) params.set("q", query);
    if (approvalRequired) params.set("approval_required", "true");
    return request<{ documents: CanonicalDocument[] }>(`/projects/${encodeURIComponent(project)}/documents?${params}`);
  },
  getCanonicalReviewQueue: (project: string) =>
    request<{ documents: Array<{ project_key: string; document_key: string }> }>(`/projects/${encodeURIComponent(project)}/documents/review-queue`),
  getCanonicalDocument: (project: string, key: string, approvedOnly = false) =>
    request<CanonicalDocumentDetail>(`/projects/${encodeURIComponent(project)}/documents/${encodeURIComponent(key)}${approvedOnly ? "?approved_only=true" : ""}`),
  getCanonicalDocumentHistory: (project: string, key: string) =>
    request<CanonicalDocumentHistory>(`/projects/${encodeURIComponent(project)}/documents/${encodeURIComponent(key)}/history`),
  decideCanonicalDocument: (project: string, key: string, action: "review" | "approve" | "archive", revisionId: string, generation: number) =>
    request<Record<string, unknown>>(`/projects/${encodeURIComponent(project)}/documents/${encodeURIComponent(key)}/${action}`, {
      method: "POST", body: JSON.stringify({ revision_id: revisionId, expected_generation: generation }),
    }),

  getAutoApprovalDigest: (project: string, sinceHours: number, signal?: AbortSignal) =>
    request<unknown>(`/projects/${encodeURIComponent(project)}/documents/auto-approval-digest?since_hours=${sinceHours}`, { signal }),
  requestCanonicalChange: (project: string, key: string, revisionId: string, generation: number, feedback: string) =>
    request<unknown>(`/projects/${encodeURIComponent(project)}/documents/${encodeURIComponent(key)}/change-request`, {
      method: "POST", body: JSON.stringify({ revision_id: revisionId, expected_generation: generation, feedback }),
    }),

  // T-073: CEO Chat v2 — Legacy, /chat으로 통합됨 (2026-03-11 비활성화)
  completeRunning: (project?: string) => request<any>("/dashboard/complete-running", {
    method: "POST",
    body: JSON.stringify({ project: project || "all" }),
  }),

  // T-103: 대화창(Channels) CRUD + context-package
  getChannels: () => request<any>("/channels"),
  getChannel: (id: string) => request<any>(`/channels/${encodeURIComponent(id)}`),
  createChannel: (data: { id: string; name: string; description: string; url: string; status?: string; project?: string; server?: string; context_docs?: {role: string; url: string}[]; system_prompt?: string }) =>
    request<any>("/channels", { method: "POST", body: JSON.stringify(data) }),
  updateChannel: (id: string, data: { name?: string; description?: string; url?: string; status?: string; project?: string; server?: string; context_docs?: {role: string; url: string}[]; system_prompt?: string }) =>
    request<any>(`/channels/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(data) }),
  deleteChannel: (id: string) =>
    request<any>(`/channels/${encodeURIComponent(id)}`, { method: "DELETE" }),
  getContextPackage: (id: string) => request<any>(`/channels/${encodeURIComponent(id)}/context-package`),

  // AADS-114: Ops Monitor
  getOpsHealthCheck: () => request<any>("/ops/health-check"),
  getOpsDirectiveLifecycle: (limit = 20) => request<any>(`/ops/directive-lifecycle?limit=${limit}`),
  getOpsCostSummary: () => request<any>("/ops/cost/summary"),
  getOpsAccountUsage: () => request<any>("/ops/account-usage"),
  getOpsCodexUsage: () => request<any>("/ops/codex-usage"),
  // 주계정 — provider(anthropic/codex) 별 자동·수동 + 현재 주계정
  getAccountPrimary: () => request<any>("/ops/account-primary"),
  setAccountPrimary: (body: { provider: string; mode: string; key_name?: string }) =>
    request<any>("/ops/account-primary", { method: "POST", body: JSON.stringify(body) }),
  // 회사별 계정(슬롯) 배정 — 설정 화면의 "회사별 계정" 표
  getCompanySlots: () => request<any>("/ops/oauth-slot-projects"),
  setCompanySlot: (projectKey: string, provider: "anthropic" | "codex", account: string | null) =>
    request<any>(`/ops/oauth-slot-projects/${encodeURIComponent(projectKey)}`, {
      method: "PUT",
      body: JSON.stringify({ provider, account }),
    }),
  getOpsEnvHistory: (serverId: number | string) => request<any>(`/ops/env-history/${serverId}`),
  getOpsBridgeLog: (limit = 30) => request<any>(`/ops/bridge-log?limit=${limit}`),

  // AADS-123: Lessons API
  getLessons: (category?: string, project?: string) => {
    const q = new URLSearchParams();
    if (category) q.set("category", category);
    if (project) q.set("project", project);
    const qs = q.toString();
    return request<any>(`/lessons${qs ? "?" + qs : ""}`);
  },
  getLesson: (id: string) => request<any>(`/lessons/${encodeURIComponent(id)}`),
  getOpsDirectiveLifecycleByProject: (project: string, limit = 10) =>
    request<any>(`/ops/directive-lifecycle?project=${encodeURIComponent(project)}&limit=${limit}`),

  // AADS-146: Managers API
  getManagers: () => request<any>("/managers"),
  getManagerDetail: (agentId: string) => request<any>(`/managers/${encodeURIComponent(agentId)}`),

  // AADS-143: message_queue / context POST (트리거 메시지 전송)
  setContext: (data: { category: string; key: string; value: unknown }) =>
    request<any>("/context/system", { method: "POST", body: JSON.stringify(data) }),

  // AADS-148: Project Docs (중요 문서 링크 CRUD + 자동 push)
  getProjectDocs: () => request<any>("/ops/project-docs"),
  syncProjectDocs: (projectDocs: Record<string, { label: string; url: string }[]>) =>
    request<any>("/ops/sync-project-docs", {
      method: "POST",
      body: JSON.stringify({ project_docs: projectDocs }),
    }),
  getTriggerMessages: () => request<any>("/ops/trigger-messages"),
  syncTriggerMessages: (triggerMessages: Record<string, string>) =>
    request<any>("/ops/sync-trigger-messages", {
      method: "POST",
      body: JSON.stringify({ trigger_messages: triggerMessages }),
    }),

  // T-038: Watchdog
  getWatchdogSummary: () => request<any>("/watchdog/summary"),
  getWatchdogServices: () => request<any>("/watchdog/services"),
  getWatchdogErrors: (status?: string, limit = 20) =>
    request<any>(`/watchdog/errors?${status ? `status=${status}&` : ""}limit=${limit}`),

  // AADS-163: QA Results + Design Reviews
  getOpsQaResults: (limit = 20) => request<any>(`/ops/qa-results?limit=${limit}`),
  getOpsDesignReviews: (limit = 10) => request<any>(`/ops/design-reviews?limit=${limit}`),

  // AADS-166: Pipeline Health Check
  getDirectiveFolder: (status: string) => request<any>(`/directives/${status}`),
  getOpsPipelineStatus: () => request<any>("/ops/pipeline-status"),
  getOpsInfraCheck: () => request<any>("/ops/infra-check"),
  getOpsConsistencyCheck: () => request<any>("/ops/consistency-check"),
  getOpsFullHealth: () => request<any>("/ops/full-health"),
  getOpsCommonDeployStatus: () => request<any>("/ops/deploy/status"),
  getRunnerHostPolicy: () => request<RunnerHostPolicyResponse>("/ops/runner-host-policy"),
  putRunnerHostPolicy: (body: RunnerHostPolicyUpdate) =>
    request<RunnerHostPolicySaveResult>("/ops/runner-host-policy", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  approveOpsDeploy: (runId: number, actor = "ops-dashboard") =>
    request<any>(`/ops/deploy/${runId}/approve`, {
      method: "POST",
      body: JSON.stringify({ actor, reason: "approved from deployment control", auto_start: true }),
    }),
  retryOpsDeploy: (runId: number, actor = "ops-dashboard") =>
    request<any>(`/ops/deploy/${runId}/retry`, {
      method: "POST",
      body: JSON.stringify({ actor, reason: "retried from deployment control", auto_start: true }),
    }),

  // AADS-169: Claude Bot Status + Process Control
  getClaudeProcesses: (limit = 5) => request<any>(`/ops/claude-processes?limit=${limit}`),
  postClaudeCleanup: (server?: string | null, dry_run = false, reason = "manual_ceo_trigger") =>
    request<any>("/ops/claude-cleanup", {
      method: "POST",
      body: JSON.stringify({ server: server || null, dry_run, reason }),
    }),
  postBridgeRestart: (reason = "manual_ceo_trigger") =>
    request<any>("/ops/bridge-restart", {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),

  // AADS-170: Chat-First System API
  getChatWorkspaces: () => request<any>("/chat/workspaces"),
  getChatWorkspaceRoles: (workspaceId: string) =>
    request<ChatWorkspaceRolesResponse>(`/chat/workspaces/${encodeURIComponent(workspaceId)}/roles`),
  createChatWorkspace: (data: { name: string; description?: string; icon?: string; color?: string; settings?: Record<string, unknown> }) =>
    request<any>("/chat/workspaces", { method: "POST", body: JSON.stringify(data) }),
  updateChatWorkspace: (id: string, data: Record<string, unknown>) =>
    request<any>(`/chat/workspaces/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  deleteChatWorkspace: (id: string) =>
    request<any>(`/chat/workspaces/${id}`, { method: "DELETE" }),

  getChatSessions: (workspaceId?: string) =>
    request<any>(`/chat/sessions${workspaceId ? `?workspace_id=${encodeURIComponent(workspaceId)}` : ""}`),
  getChatSession: (sessionId: string) =>
    request<any>(`/chat/sessions/${encodeURIComponent(sessionId)}`),
  createChatSession: (data: { workspace_id: string; title?: string; current_model?: string; role_key?: string }) =>
    request<any>("/chat/sessions", { method: "POST", body: JSON.stringify(data) }),
  updateChatSession: (id: string, data: { title?: string; pinned?: boolean; tags?: string[]; current_model?: string; role_key?: string }) =>
    request<any>(`/chat/sessions/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  deleteChatSession: (id: string) =>
    request<any>(`/chat/sessions/${id}`, { method: "DELETE" }),

  sendChatMessage: (sessionId: string, content: string, workspaceId?: string) =>
    request<any>("/chat/messages", {
      method: "POST",
      body: JSON.stringify({ session_id: sessionId, content, workspace_id: workspaceId }),
    }),
  getChatMessages: (sessionId: string, limit = 50, offset = 0) =>
    request<any>(`/chat/messages?session_id=${sessionId}&limit=${limit}&offset=${offset}`),
  searchChatMessages: (q: string, workspaceId?: string, limit = 20) => {
    const params = new URLSearchParams({ q, limit: String(limit) });
    if (workspaceId) params.set("workspace_id", workspaceId);
    return request<any>(`/chat/messages/search?${params.toString()}`);
  },
  toggleChatBookmark: (messageId: string) =>
    request<any>(`/chat/messages/${messageId}/bookmark`, { method: "PUT" }),

  getChatArtifacts: (sessionId: string, limit = 60, offset = 0) =>
    request<unknown[]>(`/chat/artifacts?session_id=${encodeURIComponent(sessionId)}&limit=${limit}&offset=${offset}`),
  getChatArtifact: (id: string) => request<any>(`/chat/artifacts/${id}`),
  updateChatArtifact: (id: string, data: Record<string, unknown>) =>
    request<any>(`/chat/artifacts/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  exportChatArtifact: (id: string, format: "pdf" | "md" | "html") =>
    request<any>(`/chat/artifacts/${id}/export`, { method: "POST", body: JSON.stringify({ format }) }),

  getChatDrive: (workspaceId: string) =>
    request<any>(`/chat/drive?workspace_id=${workspaceId}`),
  deleteChatFile: (fileId: string) =>
    request<any>(`/chat/drive/${fileId}`, { method: "DELETE" }),

  getChatResearch: (topic: string) =>
    request<any>(`/chat/research?topic=${encodeURIComponent(topic)}`),
  getChatResearchHistory: (limit = 50) =>
    request<any>(`/chat/research/history?limit=${limit}`),

  // PC Agent
  getPCAgents: () => request<any>("/pc-agent/agents"),
  sendPCCommand: (agent_id: string, command_type: string, params?: Record<string, unknown>) =>
    request<any>("/pc-agent/execute", {
      method: "POST",
      body: JSON.stringify({ agent_id, command_type, params: params || {} }),
    }),
  routePCCommand: (data: {
    agent_id?: string;
    command_type: string;
    params?: Record<string, unknown>;
    required_capabilities?: string[];
    wait_for_agent_seconds?: number;
    command_timeout_seconds?: number;
    queue_if_busy?: boolean;
  }) =>
    request<unknown>("/pc-agent/route-execute", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  getPCResult: (command_id: string, timeout = 30) =>
    request<any>(`/pc-agent/result/${encodeURIComponent(command_id)}?timeout=${timeout}`),
  startPCStream: (agent_id: string, config?: { fps?: number; quality?: number; scale?: number }) =>
    request<any>(`/pc-agent/stream/${encodeURIComponent(agent_id)}/start`, {
      method: "POST",
      body: JSON.stringify(config || {}),
    }),
  stopPCStream: (agent_id: string) =>
    request<any>(`/pc-agent/stream/${encodeURIComponent(agent_id)}/stop`, { method: "POST" }),

  // SaaS customer resources
  getUserApiKeys: () => request<UserApiKeyItem[]>("/user/api-keys"),
  createUserApiKey: (data: { provider: string; key: string; display_name?: string }) =>
    request<UserApiKeyItem>("/user/api-keys", { method: "POST", body: JSON.stringify(data) }),
  testUserApiKey: (keyId: string) =>
    request<{ ok: boolean; reason: string; provider?: string }>(`/user/api-keys/${encodeURIComponent(keyId)}/test`, { method: "POST" }),
  deleteUserApiKey: (keyId: string) =>
    request<{ ok: boolean; id: string }>(`/user/api-keys/${encodeURIComponent(keyId)}`, { method: "DELETE" }),
  getUserProjectServers: () => request<UserProjectServerItem[]>("/user/project-servers"),
  createUserProjectServer: (data: {
    label?: string;
    host: string;
    ssh_user?: string;
    ssh_port?: number;
    auth_type?: string;
    workspace_id?: string | null;
    project_key?: string;
    metadata?: Record<string, unknown>;
  }) => request<UserProjectServerItem>("/user/project-servers", { method: "POST", body: JSON.stringify(data) }),
  deleteUserProjectServer: (serverId: string) =>
    request<{ ok: boolean; id: string }>(`/user/project-servers/${encodeURIComponent(serverId)}`, { method: "DELETE" }),
  routeUserProjectExecution: (data: {
    server_id?: string;
    workspace_id?: string | null;
    project_key?: string;
    instruction: string;
    size?: string;
    dry_run?: boolean;
  }) =>
    request<UserProjectServerRouteResponse>("/user/project-servers/route-execute", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  // Device / Android Agent
  getDevices: (deviceType?: string) =>
    request<unknown>(`/devices${deviceType ? `?device_type=${encodeURIComponent(deviceType)}` : ""}`),
  getAndroidAgentManifest: () => request<unknown>("/devices/android/manifest"),
  createAndroidPairing: (data: { agent_id?: string; label?: string; device_type?: "android" | "pc" | "ios"; expires_hours?: number }) =>
    request<unknown>("/devices/android/pairing", {
      method: "POST",
      body: JSON.stringify({
        device_type: "android",
        expires_hours: 24,
        ...data,
      }),
    }),
  revokeAndroidPairing: (agentId: string) =>
    request<unknown>(`/devices/android/pairing/${encodeURIComponent(agentId)}/revoke`, { method: "POST" }),

  // Memory Evolution Dashboard
  getOpsMemoryStats: () => request<any>("/ops/memory/stats"),
  getOpsMemoryEntries: (params?: { category?: string; project?: string; search?: string; page?: number; page_size?: number }) => {
    const q = new URLSearchParams();
    if (params?.category) q.set("category", params.category);
    if (params?.project) q.set("project", params.project);
    if (params?.search) q.set("search", params.search);
    if (params?.page) q.set("page", String(params.page));
    if (params?.page_size) q.set("page_size", String(params.page_size));
    const qs = q.toString();
    return request<any>(`/ops/memory/entries${qs ? "?" + qs : ""}`);
  },
  deleteOpsMemoryEntry: (source: string, id: string) =>
    request<any>(`/ops/memory/entries/${encodeURIComponent(source)}/${encodeURIComponent(id)}`, { method: "DELETE" }),
  deduplicateOpsMemory: () =>
    request<any>("/ops/memory/deduplicate", { method: "POST" }),
  getOpsMemoryLearningHealth: () =>
    request<any>("/ops/memory/learning-health"),

  // CEO 아젠다 관리
  getAgendas: (params?: { status?: string; project?: string; priority?: string; session_id?: string; limit?: number; offset?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set("status", params.status);
    if (params?.project) q.set("project", params.project);
    if (params?.priority) q.set("priority", params.priority);
    if (params?.session_id) q.set("source_session_id", params.session_id);
    if (params?.limit) q.set("limit", String(params.limit));
    if (params?.offset) q.set("offset", String(params.offset));
    const qs = q.toString();
    return request<any>(`/agenda/${qs ? "?" + qs : ""}`);
  },
  getAgenda: (id: number) => request<any>(`/agenda/${id}`),
  getAgendaSessions: (project?: string) => {
    const qs = project ? `?project=${encodeURIComponent(project)}` : "";
    return request<any>(`/agenda/sessions${qs}`);
  },

  // Runner Model Config: 러너 모델 우선순위 설정 (AADS-241)
  getRunnerModels: () => request<any>("/settings/runner-models"),
  updateRunnerModels: (configs: Array<{ size: string; models: string[] }>) =>
    request<any>("/settings/runner-models", { method: "PUT", body: JSON.stringify({ configs }) }),

  // Directive Model Config: 지시서 생성 모델 우선순위 설정
  getDirectiveModels: () => request<any>("/settings/directive-models"),
  updateDirectiveModels: (configs: Array<{ role: string; models: string[]; timeout_seconds: number; max_tokens: number }>) =>
    request<any>("/settings/directive-models", { method: "PUT", body: JSON.stringify({ configs }) }),

  // Project Docs: 프로젝트별 문서 통합 조회
  // 지식 그래프 — 무엇이 무엇과 이어져 있나. 2026-09-14 신설.
  // 실매매 승인 — 사람만 부른다. 에이전트 도구로 노출하지 않는다.
  getPendingApprovals: (sessionId?: string) =>
    request<any>(`/approvals/pending${sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : ""}`),
  // scope="mission" 이면 이 미션 동안 max_executions 회까지 다시 묻지 않는다.
  // 되돌릴 수 없고 돈이 걸린 것만 여기까지 온다 — 나머지는 알림으로 간다.
  decideApproval: (
    id: string,
    decision: "approved" | "rejected",
    reason = "",
    opts: { scope?: "single" | "mission"; hours?: number; maxExecutions?: number; confirmHighRisk?: boolean } = {},
  ) =>
    request<any>(
      `/approvals/${encodeURIComponent(id)}/decide?decision=${decision}` +
      `&scope=${opts.scope || "single"}` +
      `&hours=${opts.hours ?? 12}` +
      `&max_executions=${opts.maxExecutions ?? (opts.scope === "mission" ? 20 : 1)}` +
      (reason ? `&reason=${encodeURIComponent(reason)}` : "") +
      (opts.confirmHighRisk === true && decision === "approved" ? "&confirm_high_risk=true" : ""),
      { method: "POST" },
    ),
  // 막지 않고 알린 것들 — 이미 실행된 일이다. 승인이 아니라 읽음 표시를 한다.
  getApprovalNotifications: (limit = 50) =>
    request<any>(`/approvals/notifications?limit=${limit}`),
  acknowledgeApprovalNotification: (id: string) =>
    request<any>(`/approvals/${encodeURIComponent(id)}/acknowledge`, { method: "POST" }),
  acknowledgeAllApprovalNotifications: () =>
    request<any>("/approvals/acknowledge-all", { method: "POST" }),
  // 게이트가 조용히 꺼져 있으면 "승인할 게 없다" 로 읽힌다. 화면이 구분해야 한다.
  getApprovalGateStatus: () => request<any>("/approvals/gate-status"),
  getKgStats: () => request<any>("/kg/stats"),
  listKg: (type?: string, q?: string, limit = 60, offset = 0) =>
    request<any>(
      `/kg/list?limit=${limit}&offset=${offset}` +
      (type ? `&type=${encodeURIComponent(type)}` : "") +
      (q ? `&q=${encodeURIComponent(q)}` : ""),
    ),
  traceKg: (q: string, limit = 40) =>
    request<any>(`/kg/trace?q=${encodeURIComponent(q)}&limit=${limit}`),
  // 무엇이 언제 바뀌었나 — 변경 원장 + 배포 원장. 2026-09-14 신설.
  getChangesDigest: (days = 7, project?: string) =>
    request<any>(`/changes/digest?days=${days}${project ? `&project=${encodeURIComponent(project)}` : ""}`),
  scanProjectDocs: (force?: boolean) => request<any>(`/project-docs/scan${force ? "?force=true" : ""}`),
  // 문서 **내용** 으로 찾는다 — 파일명이 아니라 뜻으로. 2026-09-14 신설.
  searchProjectDocs: (q: string, limit = 20) =>
    request<any>(`/project-docs/search?q=${encodeURIComponent(q)}&limit=${limit}`),
  getProjectDocContent: (project: string, basePath: string, filePath: string) =>
    request<any>(`/project-docs/content?project=${encodeURIComponent(project)}&base_path=${encodeURIComponent(basePath)}&file_path=${encodeURIComponent(filePath)}`),

  // Global handover ledger: tenant/project canonical state and immutable revisions
  searchHandovers: (params?: { project?: string; status?: string; entryType?: string; query?: string; limit?: number; offset?: number }) => {
    const q = new URLSearchParams();
    if (params?.project && params.project !== "ALL") q.set("project_key", params.project);
    if (params?.status && params.status !== "all") q.set("status", params.status);
    if (params?.entryType && params.entryType !== "all") q.set("entry_type", params.entryType);
    if (params?.query) q.set("q", params.query);
    q.set("limit", String(params?.limit || 200));
    q.set("offset", String(params?.offset || 0));
    return request<HandoverSearchResponse>(`/handovers?${q.toString()}`);
  },
  getHandover: (id: string) => request<HandoverEntry>(`/handovers/${encodeURIComponent(id)}`),
  getHandoverEvents: (id: string) => request<HandoverEventsResponse>(`/handovers/${encodeURIComponent(id)}/events`),

  // Admin: Prompt Management
  getPromptSections: () => request<any>("/admin/prompts/sections"),
  getPromptIntentGroups: () => request<any>("/admin/prompts/intent-groups"),
  previewPrompt: (ws: string, intent: string) =>
    request<any>("/admin/prompts/preview", { method: "POST", body: JSON.stringify({ workspace_key: ws, intent }) }),
  getWorkspacePrompts: () => request<any>("/admin/prompts/workspaces"),
  updateWorkspacePrompt: (id: string, system_prompt: string) =>
    request<any>(`/admin/prompts/workspace/${id}`, { method: "PUT", body: JSON.stringify({ system_prompt }) }),
  getPromptVersions: (section?: string) =>
    request<any>(`/admin/prompts/versions${section ? "?section=" + encodeURIComponent(section) : ""}`),
  getPromptVersion: (id: number) => request<any>(`/admin/prompts/versions/${id}`),
  getTokenProfile: () => request<any>("/admin/prompts/token-profile"),
  getGovernance: () => request<any>("/admin/governance"),
  getGovernanceLayers: () => request<any>("/admin/governance/layers"),
  getGovernanceIntentPolicies: () => request<any>("/governance/intent-policies"),
  upsertGovernanceIntentPolicy: (data: Record<string, unknown>) =>
    request<any>("/governance/intent-policies", { method: "POST", body: JSON.stringify(data) }),
  getGovernanceFeatureFlags: () => request<any>("/governance/feature-flags"),
  updateGovernanceFeatureFlag: (flagKey: string, enabled: boolean) =>
    request<any>(`/governance/feature-flags/${encodeURIComponent(flagKey)}`, {
      method: "POST",
      body: JSON.stringify({ enabled, changed_by: "admin_dashboard" }),
    }),
  getGovernanceAuditLog: (limit = 100) => request<any>(`/governance/audit-log?limit=${limit}`),
  getModelParity: () => request<any>("/admin/model-parity"),
  getModelParityIntentMap: () => request<any>("/admin/model-parity/intent-map"),
  getDeployStatus: () => request<any>("/admin/deploy/status"),
  getAdminDeployStatus: () => request<AdminDeployStatusResponse>("/admin/deploy/status"),
  getUsageCosts: (days: 1 | 7 | 30 | 90, signal: AbortSignal) =>
    request<UsageCostsResponse>(`/ops/llm-cost/per-success?days=${days}`, { signal, cache: "no-store" }),
  getEmergencyStatus: () => request<any>("/admin/emergency"),
  postEmergencyAction: (action: string, reason: string) =>
    request<any>("/admin/emergency", { method: "POST", body: JSON.stringify({ action, reason }) }),
  getAdminAgents: () => request<any>("/admin/agents"),
  getAdminAgent: (role: string) => request<any>(`/admin/agents/${encodeURIComponent(role)}`),
  getAdminAgentStats: () => request<any>("/admin/agents/stats"),
  getAdminSessions: (params?: { limit?: number; user_id?: string; email?: string; tenant_id?: string; search?: string }) => {
    const q = new URLSearchParams();
    if (params?.limit) q.set("limit", String(params.limit));
    if (params?.user_id) q.set("user_id", params.user_id);
    if (params?.email) q.set("email", params.email);
    if (params?.tenant_id) q.set("tenant_id", params.tenant_id);
    if (params?.search) q.set("search", params.search);
    return request<{ sessions: AdminSessionItem[]; total: number }>(`/admin/sessions${q.size ? `?${q.toString()}` : ""}`);
  },
  getAdminSessionDetail: (sessionId: string, limit = 80) =>
    request<AdminSessionDetailResponse>(`/admin/sessions/${encodeURIComponent(sessionId)}?limit=${limit}`),
  adminImpersonate: (userId: string) =>
    request<{ token: string; user_id: string; email: string; name: string | null; tenant_id: string | null }>(
      `/auth/admin/impersonate/${encodeURIComponent(userId)}`, { method: "POST" },
    ),

  getAdminUsersOverview: (params?: {
    days?: number;
    limit?: number;
    q?: string;
    role?: string;
    status?: string;
    active_only?: boolean;
    page?: number;
    page_size?: number;
    sort?: string;
    order?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.days) qs.set("days", String(params.days));
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.q) qs.set("q", params.q);
    if (params?.role) qs.set("role", params.role);
    if (params?.status) qs.set("status", params.status);
    if (params?.active_only !== undefined) qs.set("active_only", String(params.active_only));
    if (params?.page) qs.set("page", String(params.page));
    if (params?.page_size) qs.set("page_size", String(params.page_size));
    if (params?.sort) qs.set("sort", params.sort);
    if (params?.order) qs.set("order", params.order);
    return request<AdminUsersOverviewResponse>(`/admin/users/overview${qs.size ? `?${qs.toString()}` : ""}`);
  },
  getAdminTasks: (params?: { status?: string; page?: number; page_size?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set("status", params.status);
    if (params?.page) q.set("page", String(params.page));
    if (params?.page_size) q.set("page_size", String(params.page_size));
    return request<any>(`/admin/tasks${q.size ? `?${q.toString()}` : ""}`);
  },
  getAdminTask: (jobId: string) => request<any>(`/admin/tasks/${encodeURIComponent(jobId)}`),
  getAdminTaskStats: () => request<any>("/admin/tasks/stats"),
  getBrowserTasks: (params?: { status?: string; limit?: number; session_id?: string }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set("status", params.status);
    if (params?.session_id) q.set("session_id", params.session_id);
    if (params?.limit) q.set("limit", String(params.limit));
    const qs = q.toString();
    return request<unknown>(`/browser-tasks${qs ? `?${qs}` : ""}`);
  },
  createBrowserTask: (data: { work_key: string; target_url: string; session_id?: string; current_step?: string; egress_policy?: "direct" | "cafe24" | "auto" }) =>
    request<unknown>("/browser-tasks", { method: "POST", body: JSON.stringify(data) }),
  checkBrowserTargetAccess: (data: { work_key?: string; target_url: string }) =>
    request<unknown>("/browser-tasks/access-check", { method: "POST", body: JSON.stringify(data) }),
  updateBrowserTaskStatus: (taskId: string, data: { status: string; current_step?: string; result?: Record<string, unknown>; error?: string }) =>
    request<unknown>(`/browser-tasks/${encodeURIComponent(taskId)}/status`, { method: "PATCH", body: JSON.stringify(data) }),
  retryBrowserTask: (taskId: string) =>
    request<unknown>(`/browser-tasks/${encodeURIComponent(taskId)}/retry`, { method: "POST" }),
  getBrowserTaskEvents: (taskId: string, params?: { limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.limit) q.set("limit", String(params.limit));
    return request<unknown>(`/browser-tasks/${encodeURIComponent(taskId)}/events${q.size ? `?${q.toString()}` : ""}`);
  },
  getBrowserTaskLiveFrame: (taskId: string, params?: { event_limit?: number; capture?: boolean }) => {
    const q = new URLSearchParams();
    if (params?.event_limit !== undefined) q.set("event_limit", String(params.event_limit));
    if (params?.capture !== undefined) q.set("capture", params.capture ? "true" : "false");
    return request<unknown>(`/browser-tasks/${encodeURIComponent(taskId)}/live-frame${q.size ? `?${q.toString()}` : ""}`);
  },
  updateBrowserTaskLiveFrame: (taskId: string, data: {
    frame_base64?: string;
    frame_url?: string;
    media_type?: string;
    width?: number;
    height?: number;
    current_url?: string;
    page_title?: string;
    current_step?: string;
    cursor?: Record<string, unknown>;
    metadata?: Record<string, unknown>;
  }) =>
    request<unknown>(`/browser-tasks/${encodeURIComponent(taskId)}/live-frame`, { method: "POST", body: JSON.stringify(data) }),
  requestBrowserTaskPermission: (taskId: string, data: { work_key: string; origin?: string; action_type: string; action_summary?: string; payload?: Record<string, unknown> }) =>
    request<unknown>(`/browser-tasks/${encodeURIComponent(taskId)}/permissions`, { method: "POST", body: JSON.stringify(data) }),
  getBrowserTaskPermissions: (params?: { decision?: string; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.decision) q.set("decision", params.decision);
    if (params?.limit) q.set("limit", String(params.limit));
    return request<unknown>(`/browser-tasks/permissions/pending${q.size ? `?${q.toString()}` : ""}`);
  },
  approveBrowserTaskPermission: (requestId: string, reason = "") =>
    request<unknown>(`/browser-tasks/permissions/${encodeURIComponent(requestId)}/approve`, { method: "POST", body: JSON.stringify({ reason }) }),
  rejectBrowserTaskPermission: (requestId: string, reason = "") =>
    request<unknown>(`/browser-tasks/permissions/${encodeURIComponent(requestId)}/reject`, { method: "POST", body: JSON.stringify({ reason }) }),
  getServerSecrets: () => serverSecretCall<{ secrets: ServerSecret[] }>("/admin/server-secrets"),
  generateServerSecret: (name: string, password: string) =>
    serverSecretCall<{ secret: ServerSecret }>(`/admin/server-secrets/${encodeURIComponent(name)}/generate`, {
      method: "POST", body: JSON.stringify({ password }),
    }),
  getAgentVaultCredentials: (params?: { work_key?: string; origin?: string }) => {
    const q = new URLSearchParams();
    if (params?.work_key) q.set("work_key", params.work_key);
    if (params?.origin) q.set("origin", params.origin);
    return request<unknown>(`/agent-vault/credentials${q.size ? `?${q.toString()}` : ""}`);
  },
  saveAgentVaultCredential: (data: { work_key: string; origin: string; label?: string; username: string; password: string; metadata?: Record<string, unknown> }) =>
    request<unknown>("/agent-vault/credentials", { method: "POST", body: JSON.stringify(data) }),
  updateAgentVaultCredential: (credentialId: string, data: { work_key: string; origin: string; label?: string; username: string; password?: string; metadata?: Record<string, unknown> }) =>
    request<unknown>(`/agent-vault/credentials/${encodeURIComponent(credentialId)}`, { method: "PATCH", body: JSON.stringify(data) }),
  disableAgentVaultCredential: (credentialId: string, options?: { hard?: boolean }) => {
    const q = new URLSearchParams();
    if (options?.hard) q.set("hard", "true");
    return request<unknown>(`/agent-vault/credentials/${encodeURIComponent(credentialId)}${q.size ? `?${q.toString()}` : ""}`, { method: "DELETE" });
  },
  issueAgentVaultAutofillToken: (data: { credential_id: string; work_key: string; origin: string; ttl_seconds?: number }) =>
    request<unknown>("/agent-vault/autofill-token", { method: "POST", body: JSON.stringify(data) }),
  createAutomationDraft: (intentText: string, sessionId?: string | null) =>
    automationCall<AutomationDraftView>("/automation-drafts", {
      method: "POST", body: { intent_text: intentText, ...(sessionId ? { session_id: sessionId } : {}) },
    }),
  getAutomationDraft: (draftId: string) =>
    automationCall<AutomationDraftView>(`/automation-drafts/${encodeURIComponent(draftId)}`),
  patchAutomationDraft: (
    draftId: string,
    changes: { site?: string; task?: string; output?: string; schedule?: AutomationSchedule | null },
  ) => automationCall<AutomationDraftView>(`/automation-drafts/${encodeURIComponent(draftId)}`, { method: "PATCH", body: changes }),
  confirmAutomationIntent: (draftId: string, expectedState: string, domainConfirmed: boolean) =>
    automationCall<AutomationDraftView>(`/automation-drafts/${encodeURIComponent(draftId)}/confirm-intent`, {
      method: "POST", body: { expected_state: expectedState, domain_confirmed: domainConfirmed },
    }),
  chooseAutomationCredential: (draftId: string, choice: { credentialId: string } | { requestNew: true }) =>
    automationCall<AutomationDraftView>(`/automation-drafts/${encodeURIComponent(draftId)}/credential`, {
      method: "POST",
      body: "credentialId" in choice ? { credential_id: choice.credentialId } : { request_new: true },
    }),
  startAutomationDemo: (draftId: string, expectedState: string) =>
    automationCall<AutomationDraftView>(`/automation-drafts/${encodeURIComponent(draftId)}/demo`, {
      method: "POST", body: { expected_state: expectedState },
    }),
  decideAutomationRisk: (draftId: string, decision: "proceed" | "stop_here" | "cancel") =>
    automationCall<AutomationDraftView>(`/automation-drafts/${encodeURIComponent(draftId)}/risk-decision`, {
      method: "POST", body: { decision },
    }),
  reviewAutomationDraft: (draftId: string, ok: boolean, reasonCode?: string) =>
    automationCall<AutomationDraftView>(`/automation-drafts/${encodeURIComponent(draftId)}/review`, {
      method: "POST", body: { ok, ...(reasonCode ? { reason_code: reasonCode } : {}) },
    }),
  startAutomationManualRecord: (draftId: string) =>
    automationCall<AutomationDraftView>(`/automation-drafts/${encodeURIComponent(draftId)}/manual-record`, { method: "POST" }),
  setAutomationSchedule: (draftId: string, schedule: AutomationSchedule) =>
    automationCall<AutomationDraftView>(`/automation-drafts/${encodeURIComponent(draftId)}/schedule`, {
      method: "POST", body: schedule,
    }),
  runAutomationDraft: (draftId: string) =>
    automationCall<AutomationDraftView>(`/automations/${encodeURIComponent(`draft:${draftId}`)}/run`, { method: "POST" }),
  pauseAutomationDraft: (draftId: string) =>
    automationCall<AutomationDraftView>(`/automations/${encodeURIComponent(`draft:${draftId}`)}/pause`, { method: "POST" }),
  resumeAutomationDraft: (draftId: string) =>
    automationCall<AutomationDraftView>(`/automations/${encodeURIComponent(`draft:${draftId}`)}/resume`, { method: "POST" }),
  getAutomations: () => automationCall<unknown>("/automations"),
  runAutomation: (key: string) =>
    automationCall<unknown>(`/automations/${encodeURIComponent(key)}/run`, { method: "POST" }),
  pauseAutomation: (key: string) =>
    automationCall<unknown>(`/automations/${encodeURIComponent(key)}/pause`, { method: "POST" }),
  resumeAutomation: (key: string) =>
    automationCall<unknown>(`/automations/${encodeURIComponent(key)}/resume`, { method: "POST" }),
  getAutomationPendingCount: () =>
    automationCall<{ pending: number; oldest_hours: number }>("/automations/pending-count"),
  getVaultCredentialRequest: (requestId: string) =>
    vaultCredentialRequestCall<{ request: VaultCredentialRequestView }>(encodeURIComponent(requestId)),
  submitVaultCredentialRequest: (requestId: string, data: { username: string; password: string }) =>
    vaultCredentialRequestCall<{ status: string; request_id: string; host?: string }>(
      `${encodeURIComponent(requestId)}/submit`,
      { method: "POST", body: JSON.stringify({ username: data.username, password: data.password }) },
    ),
  cancelVaultCredentialRequest: (requestId: string) =>
    vaultCredentialRequestCall<{ status: string; request_id: string }>(
      `${encodeURIComponent(requestId)}/cancel`,
      { method: "POST" },
    ),
  getAgentVaultAccessLogs: (params?: { limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.limit) q.set("limit", String(params.limit));
    return request<unknown>(`/agent-vault/access-logs${q.size ? `?${q.toString()}` : ""}`);
  },

  // Design Modification Studio
  getDesignScreens: (projectKey = "AADS") =>
    request<any>(`/admin/design/projects/${encodeURIComponent(projectKey)}/screens`),
  getDesignModificationRequests: (projectKey = "AADS", params?: { status?: string; screen_id?: string }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set("status", params.status);
    if (params?.screen_id) q.set("screen_id", params.screen_id);
    const qs = q.toString();
    return request<any>(`/admin/design/projects/${encodeURIComponent(projectKey)}/modification-requests${qs ? `?${qs}` : ""}`);
  },
  createDesignModificationRequest: (data: Record<string, unknown>) =>
    request<any>("/admin/design/modification-requests", { method: "POST", body: JSON.stringify(data) }),
  getDesignModificationRequest: (requestId: string) =>
    request<any>(`/admin/design/modification-requests/${encodeURIComponent(requestId)}`),
  buildDesignContextPack: (requestId: string) =>
    request<any>(`/admin/design/modification-requests/${encodeURIComponent(requestId)}/build-context`, { method: "POST" }),
  getDesignContextPacks: (requestId: string) =>
    request<any>(`/admin/design/modification-requests/${encodeURIComponent(requestId)}/context-packs`),
  getDesignContextPackPreview: (contextPackId: string) =>
    request<any>(`/admin/design/context-packs/${encodeURIComponent(contextPackId)}/preview`),
  scoreDesignModification: (requestId: string) =>
    request<any>(`/admin/design/modification-requests/${encodeURIComponent(requestId)}/score`, { method: "POST" }),

  // LLM API 키 관리 (AADS-188)
  getLlmKeys: () => request<any[]>("/llm-keys"),
  createLlmKey: (data: { provider: string; key_name: string; value: string; label?: string; priority?: number; notes?: string }) =>
    request<any>("/llm-keys", { method: "POST", body: JSON.stringify(data) }),
  updateLlmKey: (id: number, data: Partial<{ value: string; label: string; priority: number; is_active: boolean; notes: string }>) =>
    request<any>(`/llm-keys/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  deleteLlmKey: (id: number) => request<any>(`/llm-keys/${id}`, { method: "DELETE" }),
  // CEO 수동 켜기/끄기 — POST /llm-keys/{key_id}/enabled. 실패하면 status 가 붙은 Error(message=서버 detail)를 던진다.
  setLlmKeyEnabled: async (id: number, enabled: boolean) => {
    try {
      return await request<any>(`/llm-keys/${id}/enabled`, { method: "POST", body: JSON.stringify({ enabled }) });
    } catch (e) {
      const m = e instanceof Error ? /^API error (\d+): ([\s\S]*)$/.exec(e.message) : null;
      if (!m) throw e;
      let detail = m[2];
      try {
        const d = JSON.parse(m[2])?.detail;
        if (typeof d === "string") detail = d;
        else if (d != null) detail = JSON.stringify(d);
      } catch { /* 본문이 JSON 이 아니면 그대로 쓴다 */ }
      throw Object.assign(new Error(detail || `요청 실패 (${m[1]})`), { status: Number(m[1]) });
    }
  },
  // 코덱스 계정별 사용량 (PRD-LLM-ACCOUNT-RUNTIME-BINDING)
  getCodexUsage: () => request<any>("/llm-keys/codex-usage"),
  // 통합 계정 카드 — 키·바인딩·사용량을 서버가 합쳐 내려준다 (PRD-SETTINGS-UNIFIED-ACCOUNT-CARD)
  getLlmOverview: (options?: RequestInit) => request<any>("/llm-keys/overview", options),
  getProviderOptions: () => request<any>("/llm-keys/providers"),
  getNewKeyDefaults: (provider: string) =>
    request<any>(`/llm-keys/new-key-defaults?provider=${encodeURIComponent(provider)}`),
  checkKeyDuplicate: (value: string) =>
    request<any>("/llm-keys/check-duplicate", { method: "POST", body: JSON.stringify({ value }) }),
  // 구독 계정(코덱스/클로드) 런타임 바인딩 + 재로그인
  getAccountBindings: () => request<any>("/llm-keys/account-bindings"),
  registerAntigravityAccount: () => request<{ id: number }>("/llm-keys/antigravity/registration", { method: "POST" }),
  startAccountLogin: (target: string) =>
    request<any>("/llm-keys/account-login", { method: "POST", body: JSON.stringify({ target }) }),
  getAccountLogin: (loginId: string) => request<any>(`/llm-keys/account-login/${loginId}`),
  submitAccountLoginCode: (loginId: string, code: string) =>
    request<any>(`/llm-keys/account-login/${loginId}/code`, { method: "POST", body: JSON.stringify({ code }) }),
  cancelAccountLogin: (loginId: string) =>
    request<any>(`/llm-keys/account-login/${loginId}`, { method: "DELETE" }),

  // LLM Models Registry
  getLlmModels: (params?: { provider?: string; active_only?: boolean; include_unavailable?: boolean }) => {
    const q = new URLSearchParams();
    if (params?.provider) q.set("provider", params.provider);
    if (params?.active_only) q.set("active_only", "true");
    if (params?.include_unavailable) q.set("include_unavailable", "true");
    const qs = q.toString();
    return request<any>(`/llm-models${qs ? "?" + qs : ""}`);
  },
  getLlmProviderTimeline: (provider: string, limit = 20) =>
    request<any>(`/llm-models/providers/${encodeURIComponent(provider)}/timeline?limit=${limit}`),
  getLlmModelSummary: () => request<any>("/llm-models/providers/summary"),
  getLlmModelDiscoveryRuns: (limit = 20) => request<any>(`/llm-models/discovery-runs?limit=${limit}`),
  syncLlmModelRegistry: () => request<any>("/llm-models/sync", { method: "POST" }),
  getChatModelPreferences: () => request<any>("/llm-models/chat-preferences"),
  updateChatModelPreferences: (
    items: Array<{
      preference_key?: string;
      provider?: string;
      model_id: string;
      display_order: number;
      is_hidden: boolean;
      is_favorite: boolean;
      is_pinned: boolean;
    }>,
  ) => request<any>("/llm-models/chat-preferences", { method: "PUT", body: JSON.stringify(items) }),
  getModelFallbackChains: () => request<{ chains: ModelFallbackChain[]; global_chain: FallbackCandidate[] }>("/llm-models/fallback-chains"),
  updateModelFallbackChain: async (provider: string, modelId: string, chain: FallbackCandidate[]) => {
    try {
      return await request<ModelFallbackChain>(`/llm-models/fallback-chains/${encodeURIComponent(provider)}/${modelId}`, {
        method: "PUT",
        body: JSON.stringify({ chain: chain.map(({ provider, model_id, display_order, is_enabled }) => ({ provider, model_id, display_order, is_enabled })) }),
      });
    } catch (error) {
      if (error instanceof Error) {
        const body = error.message.match(/^API error \d+: ([\s\S]*)$/)?.[1];
        if (body) {
          try {
            const detail = JSON.parse(body).detail;
            if (typeof detail === "string") throw new Error(detail);
          } catch (parsed) {
            if (parsed instanceof Error && !(parsed instanceof SyntaxError)) throw parsed;
          }
        }
      }
      throw error;
    }
  },
  getModelRoutingPreferences: () => request<any>("/llm-models/routing-preferences"),
  updateModelRoutingPreferences: (preferences: Array<{
    route_key: string;
    provider: string;
    model_id: string;
    display_order: number;
    is_enabled: boolean;
    is_default: boolean;
    notes?: string;
  }>) =>
    request<any>("/llm-models/routing-preferences", {
      method: "PUT",
      body: JSON.stringify({ preferences }),
    }),

  // Goal Control — goal -> milestone -> task execution timeline
  getGoals: (project?: string) =>
    request<GoalSummary[]>(`/goals${project ? `?project=${encodeURIComponent(project)}` : ""}`),
  reorderGoals: (goalIds: string[]) =>
    request<{ reordered: number; goal_ids: string[] }>("/goals/reorder", {
      method: "POST",
      body: JSON.stringify({ goal_ids: goalIds }),
    }),
  getGoalStatus: (goalId: string) =>
    request<GoalDetail>(`/goals/${encodeURIComponent(goalId)}/status`),
  getGoalWorkTree: (goalId: string, signal?: AbortSignal) =>
    request<GoalWorkTree>(`/goals/${encodeURIComponent(goalId)}/tree?include=evidence,approvals,dependencies`, { signal }),
  getGoalGovernance: (goalId: string, signal?: AbortSignal) =>
    request<GoalGovernance>(`/goals/${encodeURIComponent(goalId)}/governance`, { signal }),
  getGoalApprovalGrants: (goalId: string, actorSessionId: string, signal?: AbortSignal) =>
    request<GoalApprovalGrant[]>(`/goals/${encodeURIComponent(goalId)}/auto-approval-grants`, {
      headers: { "X-Chat-Session-ID": actorSessionId },
      signal,
    }),
  getWorkItemApprovalPreview: (itemId: string, actorSessionId: string, signal?: AbortSignal) =>
    request<WorkItemApprovalPreview>(`/work-items/${encodeURIComponent(itemId)}/approval-preview`, {
      headers: { "X-Chat-Session-ID": actorSessionId },
      signal,
    }),
  retryWorkItemDelivery: (itemId: string, reason: string, actorSessionId: string) =>
    request<any>(`/work-items/${encodeURIComponent(itemId)}/retry-delivery`, {
      method: "POST",
      headers: { "X-Chat-Session-ID": actorSessionId },
      body: JSON.stringify({ reason }),
    }),
  revokeGoalApprovalGrant: (grantId: string, reason: string, actorSessionId: string) =>
    request<any>(`/auto-approval-grants/${encodeURIComponent(grantId)}/revoke`, {
      method: "POST",
      headers: { "X-Chat-Session-ID": actorSessionId },
      body: JSON.stringify({ reason }),
    }),
  // 담당별 현재 상태. 창을 하나씩 열지 않아도 되게.
  getGoalBoard: (goalId: string, signal?: AbortSignal) =>
    request<any>(`/goals/${encodeURIComponent(goalId)}/board`, { signal }),
  // 개입 — 전체 정지 · 방향 지시 · 되돌리기
  setGoalHalt: (on: boolean, reason?: string) =>
    request<any>("/goals/halt", { method: "POST", body: JSON.stringify({ on, reason }) }),
  directGoal: (goalId: string, message: string, roles?: string[]) =>
    request<any>(`/goals/${encodeURIComponent(goalId)}/direct`,
      { method: "POST", body: JSON.stringify({ message, roles }) }),
  // 마일스톤 판정 — 반려는 사유가 담당에게 전달된다.
  confirmMilestone: (milestoneId: string, ok: boolean, reason?: string) =>
    request<any>(`/goals/milestones/${encodeURIComponent(milestoneId)}/confirm`,
      { method: "POST", body: JSON.stringify({ ok, reason }) }),

  // 막힌 마일스톤의 발송 기록만 지워 다음 주기에 다시 보낸다. 보낼 곳이 없으면 409 no_dispatch_target.
  redispatchMilestone: (milestoneId: string) =>
    request<{ milestone_id: string; goal_id: string; redispatched: boolean; goal_paused: boolean }>(
      `/goals/milestones/${encodeURIComponent(milestoneId)}/redispatch`,
      { method: "POST", body: JSON.stringify({}) }),
  // 마일스톤 담당 세션 지정. 목표에 연결된 세션만 받는다(422 owner_not_linked).
  setMilestoneOwner: (goalId: string, milestoneId: string, ownerSessionId: string, ownerRoleKey?: string) =>
    request<{ goal_id: string; milestone_id: string; owner_session_id: string; changed: boolean }>(
      `/goals/${encodeURIComponent(goalId)}/milestones/${encodeURIComponent(milestoneId)}/owner`,
      { method: "PATCH", body: JSON.stringify({ owner_session_id: ownerSessionId, ...(ownerRoleKey ? { owner_role_key: ownerRoleKey } : {}) }) }),

  // 담당 붙이기 — **세션을 만들지 않는다.** 이미 있는 창을 붙일 뿐이다.
  getGoalCandidates: (goalId: string) =>
    request<any>(`/goals/${encodeURIComponent(goalId)}/candidates`),
  // 주도가 없는 목표는 후보 목록이 비어 붙일 길이 없었다. 대표님이 채팅창
  // 주소를 그대로 붙여넣으실 수 있게 session_ref 를 함께 받는다 (2026-09-17).
  addGoalOwner: (goalId: string, body: { session_id?: string; session_ref?: string; role_key?: string; as_lead?: boolean }) =>
    request<any>(`/goals/${encodeURIComponent(goalId)}/owners`,
      { method: "POST", body: JSON.stringify(body) }),
  // 이미 붙어 있는 담당을 주도로 바꾼다. 붙일 때만 정할 수 있어서
  // 나중에 바꿀 길이 없었다 (2026-09-15 대표님 지적).
  setGoalLead: (goalId: string, sessionId: string) =>
    request<any>(`/goals/${encodeURIComponent(goalId)}/lead`, {
      method: "POST",
      body: JSON.stringify({ session_id: sessionId }),
    }),
  // 목표 승인 설정 — 이 목표 동안 미리 허락해 둘 범위.
  // 매번 묻지 않기 위해 존재한다 (2026-09-15 대표님 지시).
  // 슬롯별 프로젝트 배정. 배정이 없는 슬롯은 모든 프로젝트가 쓴다.
  getSlotProjects: () => request<any>("/settings/auth-keys/slot-projects"),
  // 토큰은 본문으로만 보낸다. 쿼리스트링에 실으면 접근 로그에 남는다.
  replaceSlotToken: (slot: string, token: string) =>
    request<any>(`/settings/auth-keys/slot-token/${encodeURIComponent(slot)}`, {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
  setSlotProjects: (slot: string, projects: string[]) =>
    request<any>(`/settings/auth-keys/slot-projects/${encodeURIComponent(slot)}`, {
      method: "POST",
      body: JSON.stringify({ projects }),
    }),
  getGoalApprovalPolicy: (goalId: string, signal?: AbortSignal) =>
    request<GoalApprovalPolicy>(`/goals/${encodeURIComponent(goalId)}/approval-policy`, { signal }),
  setGoalApprovalPolicy: (
    goalId: string,
    body: { auto_approve_high: boolean; auto_approve_critical: boolean; max_executions: number },
  ) =>
    request<any>(`/goals/${encodeURIComponent(goalId)}/approval-policy`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  removeGoalOwner: (goalId: string, sessionId: string) =>
    request<any>(`/goals/${encodeURIComponent(goalId)}/owners/${encodeURIComponent(sessionId)}`,
      { method: "DELETE" }),

  // 목표 단위 멈춤/시작 — 서버는 대표님(is_internal_admin) 권한이 아니면 403.
  pauseGoal: (goalId: string, reason: string) =>
    request<{ goal_paused: boolean; goal_paused_reason: string | null }>(
      `/goals/${encodeURIComponent(goalId)}/pause`,
      { method: "POST", body: JSON.stringify({ reason }) }),
  resumeGoal: (goalId: string) =>
    request<{ goal_paused: boolean; goal_paused_reason: string | null }>(
      `/goals/${encodeURIComponent(goalId)}/pause`,
      { method: "DELETE" }),

  // 담당별 제어 — 멈춤은 진행 중 응답을 끊지 않는다. 끊으려면 stopSession.
  pauseOwner: (goalId: string, sessionId: string, reason: string) =>
    request<any>(`/goals/${encodeURIComponent(goalId)}/owners/${encodeURIComponent(sessionId)}/pause`,
      { method: "POST", body: JSON.stringify({ reason }) }),
  resumeOwner: (goalId: string, sessionId: string) =>
    request<any>(`/goals/${encodeURIComponent(goalId)}/owners/${encodeURIComponent(sessionId)}/pause`,
      { method: "DELETE" }),
  restartOwner: (goalId: string, sessionId: string) =>
    request<any>(`/goals/${encodeURIComponent(goalId)}/owners/${encodeURIComponent(sessionId)}/restart`,
      { method: "POST", body: JSON.stringify({}) }),
  stopOwnerStream: (sessionId: string) =>
    request<any>(`/chat/sessions/${encodeURIComponent(sessionId)}/stop`, { method: "POST" }),
  rewindMilestone: (milestoneId: string, reason?: string) =>
    request<any>(`/goals/milestones/${encodeURIComponent(milestoneId)}/rewind`,
      { method: "POST", body: JSON.stringify({ reason }) }),

  // Prompt Assets (5-Layer System)
  getPromptAssets: (layer?: number) =>
    request<any>(layer ? `/admin/prompt-assets?layer=${layer}` : "/admin/prompt-assets"),
  createPromptAsset: (data: Record<string, unknown>) =>
    request<any>("/admin/prompt-assets", { method: "POST", body: JSON.stringify(data) }),
  updatePromptAsset: (slug: string, data: Record<string, unknown>) =>
    request<any>(`/admin/prompt-assets/${encodeURIComponent(slug)}`, { method: "PUT", body: JSON.stringify(data) }),
  deletePromptAsset: (slug: string) =>
    request<any>(`/admin/prompt-assets/${encodeURIComponent(slug)}`, { method: "DELETE" }),
  previewPromptCompile: (data: { workspace: string; intent: string; model: string; role: string }) =>
    request<any>("/admin/prompt-assets/preview", { method: "POST", body: JSON.stringify({ workspace_key: data.workspace, intent: data.intent, base_system_prompt: "" }) }),

  // LLMOps traces & evals
  getLlmopsStatus: (project?: string) => request<any>(`/ohvis/llmops/status${project ? `?project=${project}` : ""}`),
  getLlmopsTraces: (params?: { project?: string; status?: string; hours?: number; limit?: number }) => {
    const sp = new URLSearchParams();
    if (params?.project) sp.set("project", params.project);
    if (params?.status) sp.set("status", params.status);
    if (params?.hours) sp.set("hours", String(params.hours));
    if (params?.limit) sp.set("limit", String(params.limit));
    const qs = sp.toString();
    return request<any>(`/ohvis/llmops/traces${qs ? `?${qs}` : ""}`);
  },
  getLlmopsTraceDetail: (traceId: string) => request<any>(`/ohvis/llmops/traces/${traceId}`),
  getLlmopsCandidates: (params?: { project?: string; hours?: number }) => {
    const sp = new URLSearchParams();
    if (params?.project) sp.set("project", params.project);
    if (params?.hours) sp.set("hours", String(params.hours));
    const qs = sp.toString();
    return request<any>(`/ohvis/llmops/candidates${qs ? `?${qs}` : ""}`);
  },
  postLlmopsPromote: (traceId: string, datasetSlug?: string) =>
    request<any>("/ohvis/llmops/datasets/from-trace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trace_id: traceId, dataset_slug: datasetSlug || "aads-failed-traces" }) }),
  postLlmopsEvalRun: (datasetSlug: string) =>
    request<any>("/ohvis/llmops/evals/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dataset_slug: datasetSlug }) }),
  getLlmopsEvalResult: (experimentId: string) => request<any>(`/ohvis/llmops/evals/${experimentId}`),
  postLlmopsFeedback: (traceId: string, rating: number, comment?: string) =>
    request<any>("/ohvis/llmops/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trace_id: traceId, rating, comment: comment || "" }) }),
  // AADS-OHVIS-CONSOLE: 오비스 창. 지시 전송은 POST /ohvis/console/command 로만
  // 한다 — 그 경로만 기록(ohvis_tasks)과 실행(trigger_ai_reaction)을 같이 건다.
  // 2026-09-18 이전에는 POST /ohvis/tasks 를 직접 불렀고, 그 경로는 INSERT 만
  // 하고 소비하는 워커가 없어서 보낸 지시가 pending 으로 굳었다. 승인 결정은
  // work_recipe approval 계약에 위임하는 콘솔 라우트로 보낸다.
  getOhvisConsoleSummary: (params?: { session_id?: string; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.session_id) q.set("session_id", params.session_id);
    if (params?.limit) q.set("limit", String(params.limit));
    return request<OhvisConsoleSummary>(`/ohvis/console/summary${q.size ? `?${q.toString()}` : ""}`);
  },
  decideOhvisConsoleApproval: (
    approvalId: string,
    data: { decision: "approve" | "reject"; confirm_text?: string; reason?: string },
  ) =>
    request<{ status: string; approval: OhvisConsoleApproval }>(
      `/ohvis/console/approvals/${encodeURIComponent(approvalId)}/decision`,
      { method: "POST", body: JSON.stringify(data) },
    ),
  // session_id 는 참고값이다 — 서버가 테넌트 소유 세션으로 다시 고른다.
  runOhvisConsoleCommand: (data: { title: string; session_id?: string }) =>
    request<OhvisConsoleCommandResult>(
      "/ohvis/console/command",
      { method: "POST", body: JSON.stringify(data) },
    ),
  // 확인 카드의 [실행]: 같은 지시를 confirmed_draft_id 와 함께 다시 보낸다. 실패는 던지지 않고
  // 상태·코드로 돌려줘서 카드 안에서 다시 시도할 수 있게 한다.
  runOhvisConsoleCommandConfirmed: (data: { title: string; confirmed_draft_id: string; session_id?: string }) =>
    automationCall<OhvisConsoleCommandResult>("/ohvis/console/command", { method: "POST", body: data }),
  startOhvisRecipeRecording: (data: { name: string; domain: string } & OhvisRecordingContext) =>
    request<{ recording_id: string; name: string; domain: string; step_count: number }>(
      "/ohvis/recipes/recording",
      { method: "POST", body: JSON.stringify(data) },
    ),
  recordOhvisRecipeStep: (recordingId: string, payload: Record<string, unknown>, context?: OhvisRecordingContext) =>
    request<{ recording_id: string; step: Record<string, unknown> | null; step_count: number }>(
      `/ohvis/recipes/recording/${encodeURIComponent(recordingId)}/steps`,
      { method: "POST", body: JSON.stringify({ payload, succeeded: true, ...context }) },
    ),
  finishOhvisRecipeRecording: (recordingId: string) =>
    request<{ status: string; registration: Record<string, unknown> }>(
      `/ohvis/recipes/recording/${encodeURIComponent(recordingId)}/finish`,
      { method: "POST", body: JSON.stringify({}) },
    ),
  listOhvisRecipeRegistrations: (status: "pending" | "approved" | "rejected" = "pending") =>
    request<{ registrations: OhvisRecipeRegistration[] }>(
      `/ohvis/recipes/registrations?status=${encodeURIComponent(status)}`,
    ),
  decideOhvisRecipeRegistration: (
    registrationId: string,
    decision: "approve" | "reject",
    reason = "",
    confirmHighRisk = false,
  ) =>
    request<{ status: string; registration: Record<string, unknown> }>(
      `/ohvis/recipes/registrations/${encodeURIComponent(registrationId)}/decision`,
      {
        method: "POST",
        body: JSON.stringify({ decision, reason, confirm_high_risk: confirmHighRisk }),
      },
    ),
  /**
   * @deprecated — 기록 전용. 실행은 runOhvisConsoleCommand 를 쓸 것.
   *
   * 이 경로(POST /ohvis/tasks)는 행을 INSERT 만 하고 pending 을 소비하는 워커가
   * 없다. 오비스 창의 "보내기" 가 이것을 부르던 동안 지시가 영원히 pending 으로
   * 굳었다(2026-09-18). 시그니처는 다른 호출자를 위해 그대로 남겨 두지만
   * 서버 쪽에 내부 관리자 게이트가 붙어 있으므로 일반 화면에서는 401/403 이다.
   */
  createOhvisTask: (data: { session_id: string; title: string; task_type?: string; steps?: Array<Record<string, unknown>> }) =>
    request<{ id: string; session_id: string; title: string; status: string; created_at: string }>(
      "/ohvis/tasks",
      { method: "POST", body: JSON.stringify(data) },
    ),
};
