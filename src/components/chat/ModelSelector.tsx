"use client";

import { agyDisplayName, groupAgyModels } from "@/lib/agyModelDisplay";

import { Fragment, useEffect, useState } from "react";
import { api, type AutoRouting } from "@/lib/api";
import { useModelLatestPreference } from "@/components/ModelLatestToggle";
import {
  buildLatestRegistryOptions,
  type RegistryOption,
  useModelRegistry,
} from "@/lib/modelRegistry";
import { chatModelProviderLabel, groupChatModelsByProvider, isAutomaticChatModel, orderChatModels } from "@/lib/chatModelOrder";
import { buildChatPreferenceMap, type ChatModelPreference } from "@/lib/modelAvailability";

// 모델 목록은 DB(llm_models) 레지스트리를 API 로 조회한다. 여기에는 모델 ID 를 두지 않는다.
// 저장 형식(선택값 = model_id, 중복 시 provider:model_id)과 기본 선택값만 호환용으로 유지한다.
export const DEFAULT_MODEL = "claude-sonnet-5-5";
export const DEFAULT_CHAT_MODEL = "claude-sonnet-5-5";

export interface ChatModelOption {
  id: string;
  label: string;
  cost: string;
  description: string;
  isDeepResearch?: boolean;
  isSelectable?: boolean;
}

// 레지스트리 모델이 아닌 "모드" 항목(자동 라우팅·Deep Research)만 고정.
export const CHAT_MODEL_OPTIONS: ChatModelOption[] = [
  { id: "auto",          label: "Auto",          cost: "자동", description: "인텐트 기반 자동 라우팅" },
  { id: "deep-research", label: "Deep Research", cost: "~$3",  description: "심층 연구 모드", isDeepResearch: true },
];

type ChatRegistryOption = RegistryOption & { display_order?: number; is_hidden?: boolean };

export function applyPreferences(
  options: ChatRegistryOption[], preferences: readonly ChatModelPreference[] | null, currentValue: string,
): ChatRegistryOption[] {
  if (!preferences?.length) return options;

  const preferenceMap = buildChatPreferenceMap(preferences);
  return options.map((option) => {
    const preference = preferenceMap.get(option.preference_key)
      ?? (option.value === option.model_id ? preferenceMap.get(option.model_id) : undefined);
    return {
      ...option,
      display_order: preference?.display_order,
      is_hidden: preference?.is_hidden,
      is_pinned: preference?.is_pinned ?? option.is_pinned,
      is_favorite: preference?.is_favorite ?? option.is_favorite,
    };
  }).filter((option) => isAutomaticChatModel(option.model_id) || !option.is_hidden
    || option.value === currentValue || option.preference_key === currentValue || option.model_id === currentValue);
}

// ─── API 호출 ────────────────────────────────────────────────────────────────

const _API_BASE =
  typeof process !== "undefined" && process.env?.NEXT_PUBLIC_API_URL
    ? process.env.NEXT_PUBLIC_API_URL
    : "https://aads.newtalk.kr/api/v1";

async function fetchChatPreferences(): Promise<ChatModelPreference[] | null> {
  try {
    const token =
      typeof window !== "undefined" ? localStorage.getItem("aads_token") : null;
    const headers: Record<string, string> = {};
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const res = await fetch(`${_API_BASE}/llm-models/chat-preferences`, {
      headers,
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data: { preferences?: ChatModelPreference[] } = await res.json();
    return Array.isArray(data.preferences) ? data.preferences : null;
  } catch {
    return null;
  }
}

function useChatPreferences(autoRefresh: boolean) {
  const [preferences, setPreferences] = useState<ChatModelPreference[] | null>(null);
  useEffect(() => {
    let request = 0;
    const refresh = () => {
      const currentRequest = ++request;
      void fetchChatPreferences().then((next) => {
        if (currentRequest === request && next) setPreferences(next);
      });
    };
    refresh();
    if (autoRefresh) window.addEventListener("focus", refresh);
    return () => {
      request++;
      if (autoRefresh) window.removeEventListener("focus", refresh);
    };
  }, [autoRefresh]);
  return preferences;
}

function useAutoRouting() {
  const [routing, setRouting] = useState<AutoRouting>();
  useEffect(() => {
    let live = true;
    const refresh = () => {
      api.getModelRoutingPreferences().then((res: { auto_routing?: AutoRouting }) => {
        if (live) setRouting(res.auto_routing);
      }).catch(() => { if (live) setRouting(undefined); });
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => { live = false; window.removeEventListener("focus", refresh); };
  }, []);
  return routing;
}

function autoLabel(routing?: AutoRouting) {
  const model = routing?.default_model;
  return model ? `자동 · ${agyDisplayName(model.provider, model.model_id, model.display_name)}` : "자동";
}

function intentDescription(routing?: AutoRouting) {
  return routing?.intent_policies.slice(0, 3).map((policy) => `${policy.intent}: ${policy.model_id}`).join(" · ") || "";
}

// ─── 공용 UI ─────────────────────────────────────────────────────────────────

/** 목록 로드 실패(캐시도 없음) 시 복구 UI. 하드코딩 폴백을 대신한다. */
function RegistryRecovery({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="flex items-center gap-2 text-xs min-w-0" style={{ color: "var(--text-secondary)" }}>
      <span>모델 목록을 불러오지 못했습니다 ·</span>
      <button
        type="button"
        onClick={onRetry}
        className="min-h-11 min-w-11 px-3 rounded-lg cursor-pointer"
        style={{ border: "1px solid var(--border)", color: "var(--text-primary)", background: "var(--bg-main)" }}
      >
        다시 시도
      </button>
    </div>
  );
}

function useRegistryGroups(autoRefresh: boolean, value: string, defaultModel?: AutoRouting["default_model"]) {
  const { rows, status, retry } = useModelRegistry({ autoRefresh });
  const preferences = useChatPreferences(autoRefresh);
  const [showPrevious] = useModelLatestPreference();
  const currentModels = [value, ...(defaultModel ? [`${defaultModel.provider}:${defaultModel.model_id}`] : [])];
  const { visible } = buildLatestRegistryOptions(rows, { showPrevious, currentModels, preferences: preferences ?? undefined });
  const hasLegacyAgySelection = !value.includes(":") && visible.filter((option) => option.model_id === value).length === 1;
  const available = applyPreferences(visible.map((option) =>
    hasLegacyAgySelection && option.provider === "antigravity" && option.model_id === value
      ? { ...option, value } : option,
  ), preferences, value);
  const { automatic, mine, others } = preferences?.length
    ? orderChatModels(available, (option) => ({ ...option, display_name: option.label }))
    : {
        automatic: available.filter((option) => isAutomaticChatModel(option.model_id)),
        mine: [],
        others: available.filter((option) => !isAutomaticChatModel(option.model_id)),
      };
  const options = groupAgyModels([...automatic, ...mine, ...others], (option) => ({
    ...option, selected: option.value === value,
  }));
  const shown = new Set(options);
  return {
    options, automatic, mine: mine.filter((option) => shown.has(option)),
    groups: groupChatModelsByProvider(others.filter((option) => shown.has(option))),
    status, retry,
  };
}

// ─── ChatModelSelector ───────────────────────────────────────────────────────

interface ChatModelSelectorProps {
  value: string;
  onChange: (modelId: string) => void;
  compact?: boolean;
}

export function ChatModelSelector({ value, onChange, compact }: ChatModelSelectorProps) {
  const routing = useAutoRouting();
  const { options, automatic, mine, groups, status, retry } = useRegistryGroups(true, value, routing?.default_model);

  if (status === "error" && options.length === 0) return <RegistryRecovery onRetry={() => void retry()} />;

  const automaticModes: ChatModelOption[] = [
    ...CHAT_MODEL_OPTIONS.filter((mode) => isAutomaticChatModel(mode.id)),
    ...automatic.filter((option) => !CHAT_MODEL_OPTIONS.some((mode) => mode.id === option.value))
      .map((option) => ({ id: option.value, label: option.label, cost: option.cost, description: option.provider })),
  ];
  const otherModes = CHAT_MODEL_OPTIONS.filter((mode) => !isAutomaticChatModel(mode.id));
  const modes = [...automaticModes, ...otherModes];
  // 현재 선택값이 목록에 없어도 이전 세션의 값은 유지한다.
  const orphan = value && !options.some((option) => option.value === value) && !modes.some((mode) => mode.id === value);
  const selected = options.find((option) => option.value === value);
  const selectedMode = modes.find((mode) => mode.id === value) ?? modes[0];
  const isDeepResearch = !selected && selectedMode.isDeepResearch;

  return (
    <div className={`relative flex flex-wrap min-w-0 items-center ${compact ? "gap-1" : "gap-2"}`}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="text-xs rounded-lg cursor-pointer min-h-11 max-w-full"
        style={{
          background: "var(--bg-main)",
          color: "var(--text-primary)",
          border: "1px solid var(--border)",
          outline: "none",
          padding: compact ? "4px 6px" : "6px 10px",
          minWidth: compact ? "120px" : "160px",
        }}
        aria-label="채팅 모델 선택"
        title={["auto", "mixture"].includes(value) ? intentDescription(routing) : selected?.provider ?? selectedMode.description}
      >
        {automaticModes.map((m) => (
          <Fragment key={m.id}>
            <option value={m.id}>{autoLabel(routing)} ({m.cost})</option>
            {routing?.intent_policies.slice(0, 3).map((policy, index) => <option key={index} disabled>인텐트 정책 · {policy.intent}: {policy.model_id}</option>)}
          </Fragment>
        ))}
        {mine.length > 0 && <optgroup label="내 목록">
          {mine.map((m) => <option key={m.value} value={m.value}>{m.label} ({m.cost})</option>)}
        </optgroup>}
        {groups.map(([provider, list]) => (
          <optgroup key={provider} label={chatModelProviderLabel(provider)}>
            {list.map((m) => (
              <option key={m.value} value={m.value}>{m.label} ({m.cost})</option>
            ))}
          </optgroup>
        ))}
        {otherModes.map((mode) => <option key={mode.id} value={mode.id}>{mode.label} ({mode.cost})</option>)}
        {orphan && <option value={value}>{value} (목록에 없음)</option>}
      </select>
      {status === "cached" && !compact && (
        <button
          type="button"
          onClick={() => void retry()}
          title="저장된 마지막 목록을 표시 중입니다. 눌러서 다시 불러오기"
          className="text-xs min-h-11 min-w-11 px-2 rounded cursor-pointer"
          style={{ color: "var(--text-secondary)", background: "var(--bg-hover)" }}
        >
          ⟳ 캐시
        </button>
      )}
      {!compact && (
        <span
          className="text-xs px-1.5 py-0.5 rounded"
          style={{
            background: isDeepResearch ? "rgba(139,92,246,0.15)" : "var(--bg-hover)",
            color: isDeepResearch ? "#a78bfa" : "var(--text-secondary)",
          }}
        >
          {selected?.cost ?? selectedMode.cost}
        </span>
      )}
    </div>
  );
}

// ─── ModelSelector (settings / full-page selector) ──────────────────────────

interface Props {
  value: string;
  onChange: (modelId: string) => void;
}

export default function ModelSelector({ value, onChange }: Props) {
  const routing = useAutoRouting();
  const { options, automatic, mine, groups, status, retry } = useRegistryGroups(false, value, routing?.default_model);
  if (status === "error" && options.length === 0) return <RegistryRecovery onRetry={() => void retry()} />;
  const selected = options.find((m) => m.value === value);

  return (
    <div className="flex flex-wrap items-center gap-2 mb-2 min-w-0">
      <span className="text-xs whitespace-nowrap" style={{ color: "var(--text-secondary)" }}>
        모델:
      </span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="text-xs rounded-md px-2 py-1.5 min-h-11 min-w-0 max-w-full cursor-pointer"
        style={{
          background: "var(--bg-card)",
          color: "var(--text-primary)",
          border: "1px solid var(--border)",
          outline: "none",
        }}
      >
        <option value="mixture">{autoLabel(routing)} (자동)</option>
        {routing?.intent_policies.slice(0, 3).map((policy, index) => <option key={index} disabled>인텐트 정책 · {policy.intent}: {policy.model_id}</option>)}
        {automatic.filter((m) => m.value !== "mixture").map((m) => (
          <option key={m.value} value={m.value}>{autoLabel(routing)} (자동)</option>
        ))}
        {mine.length > 0 && <optgroup label="내 목록">
          {mine.map((m) => (
            <option key={m.value} value={m.value}>{m.label} ({m.cost}{["무료", "변동"].includes(m.cost) ? "" : "/M"})</option>
          ))}
        </optgroup>}
        {groups.map(([provider, list]) => (
          <optgroup key={provider} label={chatModelProviderLabel(provider)}>
            {list.map((m) => (
              <option key={m.value} value={m.value}>{m.label} ({m.cost}{["무료", "변동"].includes(m.cost) ? "" : "/M"})</option>
            ))}
          </optgroup>
        ))}
        {value && value !== "mixture" && !selected && <option value={value}>{value} (목록에 없음)</option>}
      </select>
      {selected && (
        <span className="text-xs whitespace-nowrap" style={{ color: "var(--text-secondary)" }}>
          {selected.cost}{["무료", "변동"].includes(selected.cost) ? "" : " /M"}
        </span>
      )}
    </div>
  );
}
