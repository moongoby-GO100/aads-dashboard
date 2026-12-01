export default function ApprovalCountBadge({ count }: { count: number }) {
  if (!(count >= 1)) return null;
  return <span aria-label={`승인 대기 ${count}건`} style={{
    flexShrink: 0, whiteSpace: "nowrap", fontSize: "10px", fontWeight: 700,
    color: "var(--ct-warn)", background: "var(--ct-card)",
    border: "1px solid var(--ct-warn)", borderRadius: "5px", padding: "1px 4px",
  }}>승인 {count}</span>;
}
