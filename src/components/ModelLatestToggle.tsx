"use client";

import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "aads_model_show_previous_v1";
const CHANGE_EVENT = "aads-model-latest-preference";

export function useModelLatestPreference() {
  const [showPrevious, setShowPrevious] = useState(false);
  useEffect(() => {
    const read = () => {
      try { setShowPrevious(localStorage.getItem(STORAGE_KEY) === "true"); } catch { /* Storage is optional. */ }
    };
    read();
    window.addEventListener("storage", read);
    window.addEventListener(CHANGE_EVENT, read);
    return () => {
      window.removeEventListener("storage", read);
      window.removeEventListener(CHANGE_EVENT, read);
    };
  }, []);
  const change = useCallback((value: boolean) => {
    setShowPrevious(value);
    try { localStorage.setItem(STORAGE_KEY, String(value)); } catch { /* Keep the in-memory choice. */ }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);
  return [showPrevious, change] as const;
}

export default function ModelLatestToggle({ showPrevious, hiddenCount, onChange }: {
  showPrevious: boolean;
  hiddenCount: number;
  onChange: (value: boolean) => void;
}) {
  return <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: "var(--text-secondary)" }}>
    <label className="flex min-h-11 items-center gap-2 cursor-pointer">
      <input type="checkbox" checked={showPrevious} onChange={(event) => onChange(event.target.checked)} />
      이전 모델 보기
    </label>
    {!showPrevious && hiddenCount > 0 && <span>이전 모델 {hiddenCount}개 숨김</span>}
  </div>;
}
