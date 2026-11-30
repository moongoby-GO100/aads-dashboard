// 추가 지시 서버 스냅샷 폴러 — 의존성 주입(fetch/타이머)으로 동작 검증이 가능한 순수 스케줄러.
import { isFinishedState, mergeLifecycle, type InterruptLifecycleItem } from "./interruptLifecycle";

export type PollDecision = "schedule" | "stop";

/** 다음 주기 예약 여부. 현재 보유한 항목에 미완료가 있을 때만 예약한다(실패 여부와 무관하게 보유 맵 기준). */
export function nextPollDecision(input: {
  items: ReadonlyArray<{ state?: string | null }>;
  lastResultOk: boolean;
}): PollDecision {
  return input.items.some((item) => !isFinishedState(item?.state)) ? "schedule" : "stop";
}

export interface InterruptPollerDeps {
  sessionId: string;
  fetchItems: (signal: AbortSignal) => Promise<InterruptLifecycleItem[]>;
  onChange: (map: Record<string, InterruptLifecycleItem>) => void;
  setTimeoutFn: (fn: () => void, ms: number) => unknown;
  clearTimeoutFn: (handle: unknown) => void;
  pollMs?: number;
}

export interface InterruptPoller {
  refresh: () => void;
  dispose: () => void;
}

/** 요청 1개 제한, 진행 중 재조회는 끝난 뒤 1회로 합침, 타이머 항상 0~1개. */
export function createInterruptPoller(deps: InterruptPollerDeps): InterruptPoller {
  const pollMs = deps.pollMs ?? 5000;
  let map: Record<string, InterruptLifecycleItem> = {};
  let timer: unknown = null;
  let inFlight = false;
  let rerun = false;
  let disposed = false;
  let controller: AbortController | null = null;

  const clearTimer = () => {
    if (timer !== null) { deps.clearTimeoutFn(timer); timer = null; }
  };

  const load = async (): Promise<void> => {
    if (disposed) return;
    if (inFlight) { rerun = true; return; }
    clearTimer();
    inFlight = true;
    const ctl = new AbortController();
    controller = ctl;
    let ok = true;
    try {
      const items = await deps.fetchItems(ctl.signal);
      if (disposed || ctl.signal.aborted) return;
      let next = map;
      let any = false;
      for (const item of Array.isArray(items) ? items : []) {
        if (!item?.id) continue;
        const { value, changed } = mergeLifecycle(next[item.id], item);
        if (changed) { if (!any) { next = { ...map }; any = true; } next[item.id] = value; }
      }
      if (any) { map = next; deps.onChange(map); }
    } catch {
      if (disposed || ctl.signal.aborted) return;
      ok = false; // 마지막 값 유지, 보유 맵 기준으로만 재시도 여부 결정
    } finally {
      inFlight = false;
      if (controller === ctl) controller = null;
    }
    if (disposed) return;
    if (rerun) { rerun = false; void load(); return; }
    if (nextPollDecision({ items: Object.values(map), lastResultOk: ok }) === "schedule") {
      clearTimer();
      timer = deps.setTimeoutFn(() => { timer = null; void load(); }, pollMs);
    }
  };

  return {
    refresh: () => { void load(); },
    dispose: () => {
      disposed = true;
      clearTimer();
      if (controller) controller.abort();
    },
  };
}
