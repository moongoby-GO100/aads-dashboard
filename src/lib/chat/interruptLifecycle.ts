// 추가 지시 생명주기 — 서버 스냅샷(GET /chat/sessions/{id}/interrupt/status) 병합·표시 순수 모듈.
// 서버 계약: aads-server app/services/chat_interrupt_lifecycle.py STATES / WAIT_REASONS / _item().

export type InterruptState = "RECEIVED" | "QUEUED" | "APPLIED" | "WORKING" | "DONE" | "CANCELLED" | "EXPIRED";
export type InterruptWaitReason = "tool_running" | "relay_wait" | "model_pre_output" | "none";

export interface InterruptLifecycleItem {
  id: string;
  state?: InterruptState | string;
  wait_reason?: InterruptWaitReason | string | null;
  summary?: string;
  public_reply?: string | null;
  received_at?: string | null;
  queued_at?: string | null;
  applied_at?: string | null;
  working_at?: string | null;
  done_at?: string | null;
}

const ORDER: Record<string, number> = { RECEIVED: 0, QUEUED: 1, APPLIED: 2, WORKING: 3, DONE: 4 };
const TERMINAL_ONLY = new Set(["CANCELLED", "EXPIRED"]);
const FINISHED = new Set(["DONE", "CANCELLED", "EXPIRED"]);

export function isFinishedState(state?: string | null): boolean {
  return !!state && FINISHED.has(state);
}

function acceptState(prev: string | undefined, next: string | undefined): string | undefined {
  if (next === undefined || next === null) return prev;
  if (prev === undefined || prev === null) return next;
  if (isFinishedState(prev)) return prev; // 종료 상태는 되돌리지 않는다
  if (TERMINAL_ONLY.has(next)) return next;
  if (!(next in ORDER)) return prev; // 알 수 없는 상태는 무시
  if (!(prev in ORDER)) return next;
  return ORDER[next] >= ORDER[prev] ? next : prev;
}

/** patch 에서 정의된(undefined 아닌) 필드만 덮어쓴다. state 는 역행하지 않는다. */
export function mergeLifecycle(
  prev: InterruptLifecycleItem | undefined | null,
  patch: Partial<InterruptLifecycleItem> & { id: string },
): { value: InterruptLifecycleItem; changed: boolean } {
  const base: InterruptLifecycleItem = prev ? { ...prev } : { id: patch.id };
  const next: InterruptLifecycleItem = { ...base };
  let changed = !prev;
  for (const key of Object.keys(patch) as Array<keyof InterruptLifecycleItem>) {
    const incoming = patch[key];
    if (incoming === undefined) continue;
    const value = key === "state" ? acceptState(base.state, incoming as string) : incoming;
    if (value !== undefined && next[key] !== value) {
      (next as unknown as Record<string, unknown>)[key] = value;
      changed = true;
    }
  }
  return { value: changed ? next : (prev as InterruptLifecycleItem), changed };
}

const STATE_LABELS: Record<string, string> = {
  RECEIVED: "접수됨", QUEUED: "대기 중", APPLIED: "반영됨", WORKING: "작업 중",
  DONE: "완료", CANCELLED: "취소됨", EXPIRED: "만료됨",
};

export function stateLabel(state?: string | null): string {
  return (state && STATE_LABELS[state]) || "";
}

const WAIT_LABELS: Record<string, string> = {
  tool_running: "도구 실행이 끝나면 반영",
  relay_wait: "연결 대기 중",
  model_pre_output: "AI 첫 출력 전",
  none: "",
};

export function waitReasonLabel(reason?: string | null): string {
  return (reason && WAIT_LABELS[reason]) || "";
}
