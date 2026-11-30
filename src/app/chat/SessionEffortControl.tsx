"use client";
import { useEffect, useReducer, useState } from "react";
import { SessionEffortStore, effortStatus, type EffortChoice } from "@/lib/sessionEffort";
import { chatApi } from "./api";

export default function SessionEffortControl({ sessionId, completion }: { sessionId: string | null; completion: number }) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [store] = useState(() => new SessionEffortStore(chatApi, redraw));
  useEffect(() => { if (sessionId) void store.load(sessionId); }, [store, sessionId, completion]);
  const entry = sessionId ? store.get(sessionId) : { busy: false };
  return <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, minWidth: 0 }}>
    <label style={{ fontSize: 12 }}>추론 강도
      <select aria-label="추론 강도" value={entry.choice || ""} disabled={!sessionId || !entry.value || entry.busy}
        onChange={event => { if (sessionId) void store.save(sessionId, event.target.value as EffortChoice); }}
        style={{ minHeight: 44, minWidth: 88, marginLeft: 6, background: "var(--ct-card)", color: "var(--ct-text)", border: "1px solid var(--ct-border)", borderRadius: 6 }}>
        {!entry.value && <option value="">{sessionId ? "조회 중" : "세션 선택"}</option>}
        <option value="auto">자동</option><option value="medium">Medium</option>
        <option value="high">High</option><option value="xhigh">XHigh</option>
      </select>
    </label>
    {entry.value && <span role="status" style={{ fontSize: 12, overflowWrap: "anywhere" }}>{effortStatus(entry.value)}</span>}
    {entry.busy && <span role="status">저장 중</span>}
    {entry.error && <span role="alert">{entry.error}
      <button type="button" style={{ minHeight: 44, minWidth: 44 }} onClick={() => { if (sessionId) void store.load(sessionId); }}>다시 조회</button>
    </span>}
  </div>;
}
