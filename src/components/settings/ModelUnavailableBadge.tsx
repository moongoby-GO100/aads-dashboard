import { formatModelRetryKst, isModelBlocked, type ModelAvailability } from "@/lib/modelAvailability";

export default function ModelUnavailableBadge({ model }: { model: ModelAvailability }) {
  if (!isModelBlocked(model)) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-xs" style={{ color: "var(--text-secondary)" }}>
      <span className="rounded px-1.5 py-0.5" style={{ background: "var(--bg-hover)" }}>감지됨·사용 불가</span>
      <span className="break-all">사유: {model.unavailable_reason || "사유 미제공"}</span>
      <span className="rounded px-1.5 py-0.5" style={{ background: "var(--bg-hover)" }}>
        다음 재시도: {formatModelRetryKst(model.next_retry_at)}
      </span>
    </span>
  );
}
