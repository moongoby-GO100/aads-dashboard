export type EffortChoice = "auto" | "medium" | "high" | "xhigh";
export interface SessionEffort {
  mode: "auto" | "manual";
  level: string | null;
  pending: { mode?: string; level?: string | null } | null;
  status: string | null;
  policy_version: string;
  latest_execution: {
    requested_effort?: string | null;
    effective_effort?: string | null;
    reason?: string | null;
    apply_path?: string | null;
  } | null;
}
export function effortBody(choice: EffortChoice) {
  return choice === "auto" ? { mode: "auto" as const, level: null }
    : { mode: "manual" as const, level: choice };
}
export function effortChoice(value: SessionEffort): string {
  const setting = value.pending || value;
  return setting.mode === "auto" ? "auto" : setting.level || "auto";
}
const label = (level: string) => ({ medium: "Medium", high: "High", xhigh: "XHigh" }[level] || level);
export function effortStatus(value: SessionEffort): string {
  const execution = value.latest_execution;
  const parts = [value.mode === "auto" ? "자동" : "수동"];
  // Effective values describe execution; a saved manual setting alone is not proof of application.
  const level = execution?.effective_effort || (value.mode === "manual" ? value.level : null);
  if (level) parts.push(label(level));
  if (value.mode === "auto" && execution?.reason) parts.push(execution.reason);
  if (value.status === "pending_next_request" || value.pending) parts.push("다음 실행부터 적용");
  if (execution?.apply_path === "unsupported") parts.push("이 경로는 미적용");
  return parts.join(" · ");
}

type Entry = { value?: SessionEffort; choice?: string; busy: boolean; error?: string };
type Request = <T>(path: string, options?: RequestInit) => Promise<T>;
export class SessionEffortStore {
  private readonly empty: Entry = { busy: false };
  private listeners = new Set<() => void>();
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private notify() {
    this.changed();
    this.listeners.forEach(listener => listener());
  }
  private entries = new Map<string, Entry>();
  private refreshAfterSave = new Set<string>();
  private revisions = new Map<string, number>();
  get(id: string): Entry { return this.entries.get(id) || this.empty; }
  constructor(private request: Request, private changed: () => void) {}
  async load(id: string) {
    if (this.get(id).busy) { this.refreshAfterSave.add(id); return; }
    const revision = (this.revisions.get(id) || 0) + 1;
    this.revisions.set(id, revision);
    try {
      const value = await this.request<SessionEffort>(`/chat/sessions/${encodeURIComponent(id)}/effort`);
      if (this.revisions.get(id) !== revision) return;
      this.entries.set(id, { value, choice: effortChoice(value), busy: false });
    } catch {
      if (this.revisions.get(id) !== revision) return;
      this.entries.set(id, { ...this.get(id), error: "추론 강도를 불러오지 못했습니다." });
    }
    this.notify();
  }
  async save(id: string, choice: EffortChoice) {
    const previous = this.get(id);
    if (!previous.value || previous.busy) return;
    this.revisions.set(id, (this.revisions.get(id) || 0) + 1);
    this.entries.set(id, { ...previous, choice, busy: true, error: undefined });
    this.notify();
    try {
      const value = await this.request<SessionEffort>(`/chat/sessions/${encodeURIComponent(id)}/effort`, {
        method: "PUT", body: JSON.stringify(effortBody(choice)),
      });
      this.entries.set(id, { value, choice: effortChoice(value), busy: false });
    } catch {
      this.entries.set(id, { ...previous, busy: false, error: "추론 강도 저장에 실패하여 이전 값으로 되돌렸습니다." });
    }
    this.notify();
    if (this.refreshAfterSave.delete(id)) await this.load(id);
  }
}
