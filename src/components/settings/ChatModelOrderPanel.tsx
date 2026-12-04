"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { api } from "@/lib/api";
import ModelLatestToggle, { useModelLatestPreference } from "@/components/ModelLatestToggle";
import {
  buildChatModelEditSession, buildChatModelPreferencePayload, chatModelMoveTarget,
  isModelBlocked, moveChatModelRows, toggleChatModelFlag as toggleModelFlag,
  visibleChatModelRows, type ChatModelConfigRow, type LlmRegistryModel,
} from "@/lib/modelAvailability";
import ModelUnavailableBadge from "./ModelUnavailableBadge";

/** 채팅창 모델 노출 순서.
 *
 * LLM 레지스트리 패널 안에 있던 것을 떼어내 '모델 설정' 탭으로 옮겼다.
 * 이건 "어떤 모델이 등록돼 있나"(레지스트리)가 아니라 "채팅창에 무엇을 어떤
 * 순서로 띄울까"(정책)라서, 러너 모델·지시서 생성·모델 라우팅과 같은 층이다.
 *
 * 모델 179개를 항상 다 그려 10,530px 이었다. 순서를 바꾸는 일은 보통 상위 몇
 * 개에서 일어나므로 검색 + 20개씩으로 줄인다. 순서 이동은 원본 배열 index 로
 * 해야 하므로 필터된 목록에도 원본 index 를 달고 다닌다 — 필터 후 index 로
 * 옮기면 엉뚱한 모델이 움직인다.
 *
 * 설계: aads-docs/docs/PRD-SETTINGS-UNIFIED-ACCOUNT-CARD-v1.0.md
 */

interface ChatModelOrderRowProps {
  item: ChatModelConfigRow;
  index: number;
  rows: ChatModelConfigRow[];
  preservedKeys?: ReadonlySet<string>;
  onMove: (index: number, dir: -1 | 1) => void;
  onToggle: (key: string, field: "is_hidden" | "is_favorite" | "is_pinned") => void;
}

export function ChatModelOrderRow({ item, index, rows, preservedKeys, onMove, onToggle }: ChatModelOrderRowProps) {
  return (
    <div className="rounded-lg px-3 py-3 flex items-center gap-3 flex-wrap" style={{ background: "var(--bg-hover)", border: "1px solid var(--border)", opacity: isModelBlocked(item) ? 0.6 : 1 }}>
      <span className="text-xs font-bold w-6 text-center" style={{ color: item.preference_key === "mixture" ? "var(--accent)" : "var(--text-secondary)" }}>
        {item.preference_key === "mixture" ? "A" : index}
      </span>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-semibold" style={{ color: isModelBlocked(item) ? "var(--text-secondary)" : "var(--text-primary)" }}>
            {item.is_pinned ? "📌 " : item.is_favorite ? "★ " : ""}{item.display_name}
          </span>
          <span className="text-xs px-1.5 py-0.5 rounded" style={{ background: "var(--bg-primary)", color: "var(--text-secondary)" }}>
            {item.provider}
          </span>
          <span className="text-xs font-mono" style={{ color: "var(--text-secondary)" }}>{item.preference_key}</span>
          <span className="text-xs" style={{ color: "var(--text-secondary)" }}>{item.cost_label}</span>
          <ModelUnavailableBadge model={item} />
          {item.is_hidden && (
            <span className="text-xs px-1.5 py-0.5 rounded" style={{ background: "rgba(239,68,68,0.12)", color: "var(--danger)" }}>
              hidden
            </span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={() => onMove(index, -1)}
          aria-label={`${item.display_name} 위로 이동`}
          disabled={chatModelMoveTarget(rows, index, -1, preservedKeys) === null}
          className="px-2 py-1 rounded text-xs disabled:opacity-30"
          style={{ background: "var(--bg-primary)", color: "var(--text-primary)" }}
        >
          ▲
        </button>
        <button
          onClick={() => onMove(index, 1)}
          aria-label={`${item.display_name} 아래로 이동`}
          disabled={chatModelMoveTarget(rows, index, 1, preservedKeys) === null}
          className="px-2 py-1 rounded text-xs disabled:opacity-30"
          style={{ background: "var(--bg-primary)", color: "var(--text-primary)" }}
        >
          ▼
        </button>
        <button
          onClick={() => onToggle(item.preference_key, "is_pinned")}
          disabled={isModelBlocked(item)}
          className="px-2 py-1 rounded text-xs"
          style={{ background: item.is_pinned ? "rgba(14,165,233,0.16)" : "var(--bg-primary)", color: item.is_pinned ? "#0ea5e9" : "var(--text-primary)" }}
        >
          상단 고정
        </button>
        <button
          onClick={() => onToggle(item.preference_key, "is_favorite")}
          disabled={isModelBlocked(item)}
          className="px-2 py-1 rounded text-xs"
          style={{ background: item.is_favorite ? "rgba(245,158,11,0.16)" : "var(--bg-primary)", color: item.is_favorite ? "#f59e0b" : "var(--text-primary)" }}
        >
          즐겨찾기
        </button>
        <button
          onClick={() => onToggle(item.preference_key, "is_hidden")}
          disabled={isModelBlocked(item)}
          className="px-2 py-1 rounded text-xs"
          style={{ background: item.is_hidden ? "rgba(239,68,68,0.16)" : "var(--bg-primary)", color: item.is_hidden ? "var(--danger)" : "var(--text-primary)" }}
        >
          {item.is_hidden ? "숨김 해제" : "숨김"}
        </button>
      </div>
    </div>
  );
}

export default function ChatModelOrderPanel() {
  const [showPrevious, setShowPrevious] = useModelLatestPreference();
  const [currentModels, setCurrentModels] = useState<string[]>([]);
  const [latestHiddenKeys, setLatestHiddenKeys] = useState<ReadonlySet<string>>(new Set());
  const [chatRegistryModels, setChatRegistryModels] = useState<LlmRegistryModel[]>([]);
  const [chatModelConfigs, setChatModelConfigs] = useState<ChatModelConfigRow[]>([]);
  const [modelQuery, setModelQuery] = useState("");
  const [modelLimit, setModelLimit] = useState(20);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");

  const flash = useCallback((text: string) => {
    setMsg(text);
    setTimeout(() => setMsg(""), 4000);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [preferencesRes, modelsRes, routingRes] = await Promise.allSettled([
        api.getChatModelPreferences(),
        api.getLlmModels({ active_only: true, include_unavailable: true }),
        api.getModelRoutingPreferences(),
      ]);
      const activeModels =
        modelsRes.status === "fulfilled" && Array.isArray(modelsRes.value.models) ? modelsRes.value.models : [];
      const preferences =
        preferencesRes.status === "fulfilled" && Array.isArray(preferencesRes.value.preferences)
          ? preferencesRes.value.preferences
          : [];
      setChatRegistryModels(activeModels);
      const routing = routingRes.status === "fulfilled" ? routingRes.value : undefined;
      const defaults = (routing?.preferences || []).filter((row: { is_default?: boolean }) => row.is_default);
      const autoDefault = routing?.auto_routing?.default_model;
      const selectedModels = [...defaults, ...(autoDefault ? [autoDefault] : [])].map(
        (row: { provider?: string; model_id: string }) => row.provider ? `${row.provider}:${row.model_id}` : row.model_id,
      );
      setCurrentModels(selectedModels);
      const session = buildChatModelEditSession(activeModels, preferences, selectedModels);
      setChatModelConfigs(session.rows);
      setLatestHiddenKeys(session.hiddenKeys);
      setMsg(
        [preferencesRes, modelsRes].some((r) => r.status === "rejected") ? "일부 데이터 로드 실패" : "",
      );
    } catch {
      setMsg("채팅 모델 설정 로드 실패");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const latest = useMemo(() => ({
    hiddenKeys: showPrevious ? new Set<string>() : latestHiddenKeys,
    hiddenCount: showPrevious ? 0 : latestHiddenKeys.size,
  }), [showPrevious, latestHiddenKeys]);

  const moveChatModel = useCallback((index: number, dir: -1 | 1) => {
    setChatModelConfigs((prev) => moveChatModelRows(prev, index, dir, latest.hiddenKeys));
  }, [latest.hiddenKeys]);

  const toggleChatModelFlag = useCallback((preferenceKey: string, field: "is_hidden" | "is_favorite" | "is_pinned") => {
    setChatModelConfigs((prev) => toggleModelFlag(prev, preferenceKey, field, latest.hiddenKeys));
  }, [latest.hiddenKeys]);

  const visibleChatModels = useMemo(
    () => visibleChatModelRows(chatModelConfigs, modelQuery, modelLimit, latest.hiddenKeys),
    [chatModelConfigs, modelQuery, modelLimit, latest.hiddenKeys],
  );

  const saveChatModelPreferences = useCallback(async () => {
    setSavingPrefs(true);
    try {
      const payload = buildChatModelPreferencePayload(chatModelConfigs, latest.hiddenKeys);
      const res = await api.updateChatModelPreferences(payload);
      const preferences = Array.isArray(res.preferences) ? res.preferences : [];
      const session = buildChatModelEditSession(chatRegistryModels, preferences, currentModels);
      setChatModelConfigs(session.rows);
      setLatestHiddenKeys(session.hiddenKeys);
      flash("채팅 모델 노출 설정 저장 완료");
    } catch {
      flash("채팅 모델 노출 설정 저장 실패");
    } finally {
      setSavingPrefs(false);
    }
  }, [chatModelConfigs, chatRegistryModels, currentModels, flash, latest.hiddenKeys]);

  if (loading) {
    return <p className="text-xs" style={{ color: "var(--text-secondary)" }}>불러오는 중...</p>;
  }

  return (
    <div className="space-y-2">
      {msg && <p className="text-xs" style={{ color: "var(--text-secondary)" }}>{msg}</p>}
      <ModelLatestToggle showPrevious={showPrevious} hiddenCount={latest.hiddenCount}
        onChange={(value) => { setShowPrevious(value); setModelLimit(20); }} />
      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>채팅 모델 목록에도 같은 설정이 적용됩니다.</p>
    {/* 검색 + 저장을 한 줄에. 카드 제목은 바깥 섹션이 갖는다. */}
    <div className="flex flex-wrap items-center gap-2 mb-3">
      <input
        value={modelQuery}
        onChange={(e) => { setModelQuery(e.target.value); setModelLimit(20); }}
        placeholder="모델 검색 (이름 · provider · 키)"
        className="text-xs rounded px-2 py-1.5 flex-1 min-w-[180px]"
        style={{ background: "var(--bg-primary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
      />
      <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
        {visibleChatModels.shown.length} / {visibleChatModels.matched.length}
        {modelQuery ? ` (전체 ${chatModelConfigs.length})` : ""}
      </span>
      <button
        onClick={() => void saveChatModelPreferences()}
        disabled={savingPrefs}
        className="px-4 py-2 rounded-lg text-sm font-bold"
        style={{ background: "var(--accent)", color: "#fff", opacity: savingPrefs ? 0.6 : 1 }}
      >
        {savingPrefs ? "저장 중..." : "채팅 모델 설정 저장"}
      </button>
    </div>

    <div className="space-y-2">
      {visibleChatModels.shown.map(({ item, index }) => (
        <ChatModelOrderRow key={item.preference_key} item={item} index={index} rows={chatModelConfigs}
          preservedKeys={latest.hiddenKeys}
          onMove={moveChatModel} onToggle={toggleChatModelFlag} />
      ))}
    </div>

    {visibleChatModels.shown.length < visibleChatModels.matched.length && (
      <button
        onClick={() => setModelLimit((n) => n + 20)}
        className="w-full mt-3 py-2 rounded-lg text-sm"
        style={{ border: "1px dashed var(--border)", color: "var(--accent)", background: "transparent" }}
      >
        더 보기 ({visibleChatModels.matched.length - visibleChatModels.shown.length}개 남음)
      </button>
    )}
    </div>
  );
}
