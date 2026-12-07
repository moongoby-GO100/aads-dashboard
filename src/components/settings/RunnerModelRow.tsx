import { runnerModelMoveTarget, type RunnerRegistryModel } from "@/lib/modelAvailability";
import ModelUnavailableBadge from "./ModelUnavailableBadge";

interface Props {
  models: string[];
  index: number;
  label?: string;
  blockedModels: ReadonlyMap<string, RunnerRegistryModel>;
  onMove: (index: number, dir: -1 | 1) => void;
  onRemove: (index: number) => void;
}

export default function RunnerModelRow({ models, index, label, blockedModels, onMove, onRemove }: Props) {
  const model = models[index];
  const unavailable = blockedModels.get(model);
  return (
    <div className="flex items-center gap-2 rounded px-3 py-2" style={{ background: "var(--bg-primary)", opacity: unavailable ? 0.6 : 1 }}>
      <span className="text-xs font-bold w-5 text-center" style={{ color: !unavailable && index === 0 ? "var(--success)" : "var(--text-secondary)" }}>
        {index + 1}
      </span>
      <div className="flex-1 min-w-0">
        <span className="block text-sm font-mono truncate" style={{ color: unavailable ? "var(--text-secondary)" : "var(--text-primary)" }}>{label || model}</span>
        {unavailable && <ModelUnavailableBadge model={unavailable} />}
      </div>
      <button onClick={() => onMove(index, -1)} disabled={runnerModelMoveTarget(models, index, -1, blockedModels) === null}
        aria-label={`${model} 위로 이동`} className="px-1.5 py-0.5 rounded text-xs disabled:opacity-30" style={{ background: "var(--bg-hover)" }}>▲</button>
      <button onClick={() => onMove(index, 1)} disabled={runnerModelMoveTarget(models, index, 1, blockedModels) === null}
        aria-label={`${model} 아래로 이동`} className="px-1.5 py-0.5 rounded text-xs disabled:opacity-30" style={{ background: "var(--bg-hover)" }}>▼</button>
      <button onClick={() => onRemove(index)} disabled={models.length <= 1}
        className="px-1.5 py-0.5 rounded text-xs disabled:opacity-30" style={{ color: "var(--danger)" }}>✕</button>
    </div>
  );
}
