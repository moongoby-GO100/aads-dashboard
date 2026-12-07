"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { chatApi, ChatApiError } from "@/app/chat/api";
import { TOOL_NAMES } from "./autoApprovalToolNames";

type Scope = "session" | "all";
type Cursor = { decidedAt: string; id: string };
type HistoryPage = {
  scope: Scope;
  items: {
    id: string;
    session_id: string;
    session_title: string | null;
    action_type: string;
    action_summary: string | null;
    risk_level: string | null;
    decided_at: string | null;
    decided_by: string;
  }[];
  total: number;
  next_before_decided_at: string | null;
  next_before_id: string | null;
};
type HistoryState = {
  path: string;
  page: HistoryPage | null;
  loading: boolean;
  error: string | null;
};

const kst = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Seoul",
  month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function formatDecidedAt(value: string | null) {
  const timestamp = value ? Date.parse(value) : NaN;
  return Number.isFinite(timestamp) ? kst.format(timestamp).replace(",", "") : "—";
}

const button: CSSProperties = {
  minHeight: 44, minWidth: 44, maxWidth: "100%", padding: "6px 10px", borderRadius: 6,
  border: "1px solid var(--ct-border)", background: "var(--ct-hover)", color: "var(--ct-text)",
  font: "inherit", whiteSpace: "normal", overflowWrap: "anywhere", cursor: "pointer",
};
const row: CSSProperties = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 };

export default function AutoApprovalHistoryView({ sessionId, onOpenSession }: {
  sessionId: string;
  onOpenSession?: (sessionId: string) => void;
}) {
  const [scope, setScope] = useState<Scope>("session");
  const [history, setHistory] = useState<HistoryState | null>(null);
  const pending = useRef<AbortController | null>(null);
  const path = `/chat/sessions/${encodeURIComponent(sessionId)}/auto-approvals`;

  const loadPage = useCallback(async (cursor?: Cursor) => {
    if (pending.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    const query = new URLSearchParams({ scope, limit: "50" });
    if (cursor) {
      query.set("before_decided_at", cursor.decidedAt);
      query.set("before_id", cursor.id);
    }
    setHistory(previous => ({
      path, page: cursor && previous?.path === path ? previous.page : null, loading: true, error: null,
    }));

    try {
      const next = await chatApi<HistoryPage>(`${path}?${query}`, { cache: "no-store", signal });
      if (signal.aborted) return;
      setHistory(previous => ({
        path,
        page: cursor && previous?.page ? { ...next, items: [...previous.page.items, ...next.items] } : next,
        loading: false,
        error: null,
      }));
    } catch (error) {
      if (signal.aborted) return;
      const message = error instanceof ChatApiError && error.status === 404
        ? "자동승인 내역을 찾을 수 없습니다."
        : "자동승인 내역을 불러오지 못했습니다.";
      setHistory(previous => ({ path, page: previous?.page ?? null, loading: false, error: message }));
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }, [path, scope]);

  useEffect(() => {
    void loadPage();
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [loadPage]);

  const current = history?.path === path ? history : null;
  const page = current?.page;
  const loading = current?.loading ?? true;
  const cursor = page?.next_before_decided_at && page.next_before_id
    ? { decidedAt: page.next_before_decided_at, id: page.next_before_id }
    : undefined;

  function changeScope(next: Scope) {
    if (next === scope) return;
    pending.current?.abort();
    setHistory(null);
    setScope(next);
  }

  return (
    <section aria-label="자동승인 내역" style={{
      display: "grid", gap: 12, minWidth: 0, overflowWrap: "anywhere", fontSize: 14, color: "var(--ct-text)",
    }}>
      <div style={row} aria-label="조회 범위" role="group">
        {([["session", "이 세션"], ["all", "전체 세션"]] as const).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={scope === key} onClick={() => changeScope(key)}
            style={scope === key ? { ...button, borderColor: "var(--ct-accent)", color: "var(--ct-accent)" } : button}>
            {label}
          </button>
        ))}
        {page && <span style={{ color: "var(--ct-text2)" }}>총 {page.total.toLocaleString("ko-KR")}건</span>}
      </div>
      {page && page.items.length > 0 && (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8, minWidth: 0 }}>
          {page.items.map(item => {
            const sessionTitle = item.session_title?.trim() || "제목 없는 세션";
            return (
              <li key={item.id} style={{
                display: "grid", gap: 4, minWidth: 0, padding: "8px 10px",
                border: "1px solid var(--ct-border)", borderRadius: 8, background: "var(--ct-card)",
              }}>
                <div style={row}>
                  <time dateTime={item.decided_at ?? undefined} style={{ color: "var(--ct-text2)" }}>
                    {formatDecidedAt(item.decided_at)}
                  </time>
                  <strong>{Object.hasOwn(TOOL_NAMES, item.action_type) ? TOOL_NAMES[item.action_type] : "기타 도구"}</strong>
                  <span style={{ flex: "1 1 140px", minWidth: 0, whiteSpace: "pre-wrap" }}>
                    {item.action_summary?.trim() || "—"}
                  </span>
                </div>
                {scope === "all" && (onOpenSession
                  ? <button type="button" style={{ ...button, justifySelf: "start", textAlign: "left" }}
                      onClick={() => onOpenSession(item.session_id)}>{sessionTitle}</button>
                  : <span style={{ color: "var(--ct-text2)" }}>{sessionTitle}</span>)}
              </li>
            );
          })}
        </ul>
      )}
      {loading && <p role="status">자동승인 내역을 불러오는 중입니다.</p>}
      {current?.error && <div style={row}>
        <span role="alert">{current.error}</span>
        <button type="button" style={button} onClick={() => void loadPage(cursor)}>다시 시도</button>
      </div>}
      {!loading && !current?.error && page?.items.length === 0 && <p>자동승인된 항목이 없습니다</p>}
      {cursor && !loading && !current?.error && (
        <button type="button" style={{ ...button, justifySelf: "start" }} onClick={() => void loadPage(cursor)}>더 보기</button>
      )}
    </section>
  );
}
