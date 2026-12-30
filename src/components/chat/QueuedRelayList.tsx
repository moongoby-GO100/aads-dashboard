"use client";

import { useEffect, useRef, useState } from "react";
import { cancelQueuedRelay, ChatApiError, getQueuedRelays, type QueuedRelay } from "@/app/chat/api";

const messages: Record<string, string> = {
  cancelled: "취소됨",
  already_cancelled: "이미 취소됨",
  already_delivered: "이미 전달되어 취소할 수 없으니 정정 지시를 보내십시오",
  finished: "이미 종료됨",
  not_found: "찾을 수 없음",
  invalid_reason: "취소 사유는 공백을 제외하고 5자 이상이어야 합니다.",
  ambiguous_id: "지시를 확인할 수 없습니다. 다시 시도하십시오.",
};
const reasons: Record<string, string> = { goal_paused: "목표 일시 중지", earlier_pair: "앞선 지시 전달 대기" };

export default function QueuedRelayList({ sessionId }: { sessionId: string | null }) {
  const [snapshot, setSnapshot] = useState<{ sessionId: string; relays: QueuedRelay[] } | null>(null);
  const [message, setMessage] = useState<{ sessionId: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const pending = useRef(false);
  const currentSession = useRef(sessionId);
  currentSession.current = sessionId;

  useEffect(() => {
    const version = ++generation.current;
    pending.current = false;
    setBusy(false);
    setMessage(null);
    setSnapshot(null);
    if (!sessionId) return;
    const controller = new AbortController();
    let sequence = 0;
    const load = async () => {
      const request = ++sequence;
      try {
        const result = await getQueuedRelays(sessionId, controller.signal);
        if (generation.current === version && currentSession.current === sessionId && request === sequence) {
          setSnapshot({ sessionId, relays: result.relays });
        }
      } catch (error) {
        if (generation.current === version && currentSession.current === sessionId && request === sequence && error instanceof ChatApiError && error.status === 404) {
          setSnapshot({ sessionId, relays: [] });
        }
      }
    };
    void load();
    const timer = window.setInterval(() => { void load(); }, 15000);
    refresh.current = load;
    return () => { generation.current++; controller.abort(); window.clearInterval(timer); refresh.current = null; };
  }, [sessionId]);
  const refresh = useRef<(() => Promise<void>) | null>(null);

  async function cancel(relay: QueuedRelay) {
    if (!sessionId || pending.current) return;
    pending.current = true;
    if (!window.confirm("이 대기 지시를 취소하시겠습니까?")) { pending.current = false; return; }
    const reason = window.prompt("취소 사유를 입력해 주세요 (공백 제외 5자 이상).", "담당 지시 변경으로 취소합니다");
    if (reason === null) { pending.current = false; return; }
    if (reason.replace(/\s/g, "").length < 5) {
      setMessage({ sessionId, text: messages.invalid_reason });
      pending.current = false;
      return;
    }
    const version = generation.current;
    setBusy(true);
    try {
      const result = await cancelQueuedRelay(sessionId, relay.id, reason.trim());
      if (generation.current !== version || currentSession.current !== sessionId) return;
      setMessage({ sessionId, text: messages[result.status] || "결과를 확인할 수 없습니다. 다시 시도하십시오." });
      await refresh.current?.();
    } catch {
      if (generation.current === version && currentSession.current === sessionId) {
        setMessage({ sessionId, text: "통신 실패 (다시 시도)" });
      }
    } finally {
      if (generation.current === version && currentSession.current === sessionId) {
        pending.current = false;
        setBusy(false);
      }
    }
  }

  const relays = snapshot?.sessionId === sessionId ? snapshot.relays : [];
  const notice = message?.sessionId === sessionId ? message.text : null;
  if (!relays.length && !notice) return null;
  return <div style={{ color: "var(--ct-text)", marginBottom: 8, fontSize: 13 }}>
    {relays.length > 0 && <details>
      <summary style={{ minHeight: 44, display: "flex", alignItems: "center", cursor: "pointer" }}>담당 세션 전달 대기 {relays.length}건</summary>
      {relays.map(relay => <div key={relay.id} style={{ border: "1px solid var(--ct-border)", background: "var(--ct-bg2)", borderRadius: 8, padding: 10, marginBottom: 6, overflowWrap: "anywhere" }}>
        <strong>{relay.target_title || "이름 없는 세션"}</strong>
        <div>{relay.question}</div>
        <div style={{ color: "var(--ct-text2)" }}>
          {new Date(relay.created_at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })} KST · 대기 사유: {relay.waiting_reasons.map(reason => reasons[reason] || reason).join(", ") || "전달 순서 대기"}
        </div>
        <button type="button" disabled={busy} onClick={() => { void cancel(relay); }} style={{ minWidth: 44, minHeight: 44, color: "var(--ct-text)", background: "var(--ct-hover)", border: "1px solid var(--ct-border)", borderRadius: 8, cursor: busy ? "wait" : "pointer" }}>취소</button>
      </div>)}
    </details>}
    {notice && <div role="status">{notice}</div>}
  </div>;
}
