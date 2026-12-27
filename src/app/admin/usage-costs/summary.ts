import type { UsageCostItem } from "@/lib/api";

export const surfaces: Record<string, string> = {
  chat: "채팅",
  runner: "러너",
  terminal_cli: "터미널 CLI",
  service: "내부 서비스",
  unknown: "미분류",
};

export const sources: Record<string, string> = {
  relay_reported: "릴레이 보고",
  catalog_estimated: "단가표 추정",
  unknown: "출처 미상",
};

export function itemKey(item: UsageCostItem) {
  return JSON.stringify([item.surface, item.model, item.cost_source]);
}

function emptyTotals() {
  return { calls: 0, measured: 0, cost: null as number | null };
}

export function summarize(items: UsageCostItem[]) {
  const unique = new Map<string, UsageCostItem>();
  const bySource = new Map<string, ReturnType<typeof emptyTotals>>();
  const bySurface = new Map<string, ReturnType<typeof emptyTotals> & { name: string; source: string }>();
  let calls = 0;
  let measured = 0;
  let billed: number | null = null;
  let missingBills = false;

  for (const item of items) {
    // 서버는 사용처·모델·출처 조합마다 한 행을 반환한다.
    const key = itemKey(item);
    if (unique.has(key)) continue;
    unique.set(key, item);
    calls += item.samples;
    measured += item.measured_calls;
    if (item.billed_usd == null) missingBills = true;
    else billed = (billed ?? 0) + item.billed_usd;

    const source = bySource.get(item.cost_source) ?? emptyTotals();
    const surfaceKey = JSON.stringify([item.surface, item.cost_source]);
    const surface = bySurface.get(surfaceKey) ?? { ...emptyTotals(), name: item.surface, source: item.cost_source };
    for (const group of [source, surface]) {
      group.calls += item.samples;
      group.measured += item.measured_calls;
      if (item.total_cost_usd != null) {
        group.cost = (group.cost ?? 0) + item.total_cost_usd;
      }
    }
    bySource.set(item.cost_source, source);
    bySurface.set(surfaceKey, surface);
  }

  const descending = (a: number | null, b: number | null) => (b ?? -Infinity) - (a ?? -Infinity);
  return {
    calls, measured, billed, missingBills, bySource,
    rows: [...unique.values()].sort((a, b) => descending(a.total_cost_usd, b.total_cost_usd)),
    groups: [...bySurface.values()].sort((a, b) => descending(a.cost, b.cost)),
  };
}
