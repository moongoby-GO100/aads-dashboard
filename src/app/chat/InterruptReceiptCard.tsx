"use client";
import type { InterruptLifecycleItem } from "@/lib/chat/interruptLifecycle";
import { stateLabel, waitReasonLabel } from "@/lib/chat/interruptLifecycle";

export default function InterruptReceiptCard({ item }: { item: InterruptLifecycleItem }) {
  const label = stateLabel(item.state);
  const wait = waitReasonLabel(item.wait_reason);
  return <div role="status" data-testid="interrupt-receipt-card" style={{
    minHeight: 44, boxSizing: "border-box", maxWidth: "100%", marginTop: 4, padding: "6px 10px",
    display: "flex", flexDirection: "column", justifyContent: "center", gap: 2,
    border: "1px solid var(--ct-border)", borderRadius: 8, background: "var(--ct-card)",
    color: "var(--ct-text)", fontSize: 12, overflowWrap: "anywhere", wordBreak: "break-word",
  }}>
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, minWidth: 0 }}>
      <span style={{ overflowWrap: "anywhere" }}>추가 지시 접수: {item.summary || ""} · #{String(item.id).slice(0, 8)}</span>
      {label && <span style={{ padding: "1px 8px", borderRadius: 8, fontWeight: 700, border: "1px solid var(--ct-border)" }}>{label}</span>}
    </div>
    {wait && <div style={{ color: "var(--ct-text2)" }}>{wait}</div>}
    {item.public_reply && <div style={{ overflowWrap: "anywhere" }}>{item.public_reply}</div>}
  </div>;
}
