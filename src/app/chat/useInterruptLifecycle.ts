"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { chatApi } from "./api";
import { createInterruptPoller, type InterruptPoller } from "@/lib/chat/interruptPoller";
import type { InterruptLifecycleItem } from "@/lib/chat/interruptLifecycle";

const EMPTY: Record<string, InterruptLifecycleItem> = {};

/** 세션별 추가 지시 서버 스냅샷 맵(id → 항목) + 즉시 재조회 refresh. 폴링은 interruptPoller 가 담당한다. */
export function useInterruptLifecycle(sessionId: string | null | undefined): {
  map: Record<string, InterruptLifecycleItem>;
  refresh: () => void;
} {
  const [state, setState] = useState<{ sid: string | null; map: Record<string, InterruptLifecycleItem> }>({ sid: null, map: {} });
  const pollerRef = useRef<InterruptPoller | null>(null);

  useEffect(() => {
    if (!sessionId) { pollerRef.current = null; return undefined; }
    const poller = createInterruptPoller({
      sessionId,
      fetchItems: async (signal) => {
        const res = await chatApi<{ session_id: string; interrupts?: InterruptLifecycleItem[] }>(
          `/chat/sessions/${encodeURIComponent(sessionId)}/interrupt/status`,
          { signal },
        );
        return Array.isArray(res?.interrupts) ? res.interrupts : [];
      },
      onChange: (map) => setState({ sid: sessionId, map }),
      setTimeoutFn: (fn, ms) => setTimeout(fn, ms),
      clearTimeoutFn: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    });
    pollerRef.current = poller;
    poller.refresh();
    const onFocus = () => { if (document.visibilityState !== "hidden") poller.refresh(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      poller.dispose();
      if (pollerRef.current === poller) pollerRef.current = null;
    };
  }, [sessionId]);

  const refresh = useCallback(() => { pollerRef.current?.refresh(); }, []);
  return { map: state.sid === (sessionId || null) ? state.map : EMPTY, refresh };
}
