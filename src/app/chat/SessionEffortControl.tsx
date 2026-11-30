"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { SessionEffortStore, effortStatus, type EffortChoice } from "@/lib/sessionEffort";
import { chatApi } from "./api";

export default function SessionEffortControl({ sessionId, completion }: { sessionId: string | null; completion: number }) {
  const [store] = useState(() => new SessionEffortStore(chatApi, () => {}));
  const entry = useSyncExternalStore(store.subscribe,
    () => store.get(sessionId || ""), () => store.get(""));
  useEffect(() => { if (sessionId) void store.load(sessionId); }, [store, sessionId, completion]);
  return <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, minWidth: 0 }}>
    <label style={{ fontSize: 12 }}>추론 강도
      <select aria-label="추론 강도" value={entry.choice || ""} disabled={!sessionId || !entry.value || entry.busy}
        onChange={event => { if (sessionId) void store.save(sessionId, event.target.value as EffortChoice); }}
        style={{ minHeight: 44, minWidth: 88, marginLeft: 6, background: "var(--ct-card)", color: "var(--ct-text)", border: "1px solid var(--ct-border)", borderRadius: 6 }}>
        {!entry.value && <option value="">{sessionId ? (entry.error ? "불러오기 실패" : "조회 중") : "세션 선택"}</option>}
        <option value="auto">자동</option><option value="medium">Medium</option>
        <option value="high">High</option><option value="xhigh">XHigh</option>
      </select>
    </label>
    {(entry.value || entry.busy || entry.error) && <span role={entry.error ? "alert" : "status"}
      title={entry.error || (entry.value ? effortStatus(entry.value) : undefined)}
      style={{ fontSize: 12, overflowWrap: "anywhere", color: "var(--ct-text2)", borderRadius: 6, background: "var(--ct-hover)", padding: "2px 6px" }}>
      {entry.error ? (entry.error.includes("저장") ? "저장 실패 · " : "불러오기 실패 · ") : entry.busy ? "저장 중" : entry.value ? effortStatus(entry.value) : ""}
      {entry.error && <button type="button" style={{ minHeight: 44, minWidth: 44 }}
        onClick={() => { if (sessionId) void store.load(sessionId); }}>다시 조회</button>}
    </span>}
  </div>;
}
