"use client";

import { useRef, useState, type CSSProperties } from "react";
import { chatApi, ChatApiError } from "@/app/chat/api";

const button: CSSProperties = {
  minHeight: 44, minWidth: 44, maxWidth: "100%", padding: "8px 12px",
  border: "1px solid var(--ct-border)", borderRadius: 6,
  background: "var(--ct-hover)", color: "var(--ct-text)", font: "inherit",
};
const kst = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
function formatKst(value: unknown) {
  const time = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? `${kst.format(time)} KST` : "확인할 수 없음";
}
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function summary(metadata: Record<string, unknown>) {
  const previous = record(metadata.previous_policy ?? metadata.previous_settings ?? metadata.policy ?? metadata.settings);
  const elapsed = (Date.parse(String(previous.expires_at ?? "")) - Date.parse(String(previous.created_at ?? ""))) / 3_600_000;
  const hours = previous.hours ?? previous.duration_hours ?? (Number.isFinite(elapsed) && elapsed > 0 ? elapsed : undefined);
  const count = previous.max_count;
  const time = previous.unlimited_time === true || hours === null ? "시간 무제한" : typeof hours === "number" && Number.isFinite(hours) ? `${hours}시간` : "시간 확인 불가";
  const limit = previous.unlimited === true || count === null ? "횟수 무제한" : typeof count === "number" && Number.isFinite(count) ? `${count}회` : "횟수 확인 불가";
  return `${time} · ${limit}`;
}

type RenewResult = {
  result?: string;
  already_enabled?: boolean;
  already_active?: boolean;
  status?: string;
  expires_at?: string | null;
  policy?: { expires_at?: string | null; unlimited_time?: boolean };
  unlimited_time?: boolean;
};

export default function AutoApproveExpiredCard({ sessionId, metadata, createdAt, onOpenSettings }: {
  sessionId: string; metadata: Record<string, unknown>; createdAt?: string; onOpenSettings: () => void;
}) {
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RenewResult | null>(null);
  async function renew() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      const next = await chatApi<RenewResult>(`/chat/sessions/${encodeURIComponent(sessionId)}/auto-approve-policy/renew`, { method: "POST" }, { softAuth: true });
      setResult(next);
    } catch (cause) {
      if (cause instanceof ChatApiError && cause.status === 404) setUnsupported(true);
      else setError(cause instanceof ChatApiError && (cause.status === 401 || cause.status === 403)
        ? "자동승인을 다시 켤 권한이 없습니다." : "자동승인을 다시 켜지 못했습니다. 연결을 확인해 주세요.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const already = result?.result === "already_enabled" || result?.already_enabled || result?.already_active || result?.status === "already_enabled" || result?.status === "already_active";
  const expiry = result?.policy?.expires_at ?? result?.expires_at;
  const unlimited = result?.unlimited_time || result?.policy?.unlimited_time;
  const reason = metadata.reason === "expired" ? "만료" : "횟수 소진";
  return <section aria-label="자동승인 종료 안내" style={{ border: "1px solid var(--ct-border)", background: "var(--ct-card)", color: "var(--ct-text)", borderRadius: 12, padding: 16, margin: "8px 0", overflowWrap: "anywhere" }}>
    <strong>자동승인이 꺼졌습니다({reason})</strong>
    <p>꺼진 시각 {formatKst(metadata.disabled_at_kst ?? metadata.disabled_at ?? metadata.expired_at ?? metadata.ended_at ?? createdAt)}</p>
    <p>직전 설정 {summary(metadata)}</p>
    {result && <p role="status">{already ? "이미 켜져 있음" : `다시 켜짐 · 만료 ${unlimited ? "무기한" : formatKst(expiry)}`}</p>}
    {error && <p role="alert">{error}</p>}
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {!unsupported && !result && <button type="button" style={button} disabled={busy} onClick={() => void renew()}>{error ? "다시 시도" : "같은 설정으로 다시 켜기"}</button>}
      <button type="button" style={button} onClick={onOpenSettings}>{unsupported ? "자동승인 창 열기" : "설정 바꿔 켜기"}</button>
    </div>
  </section>;
}
