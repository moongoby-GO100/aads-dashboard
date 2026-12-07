"use client";

import { agyDisplayName, groupAgyModels } from "@/lib/agyModelDisplay";

import { useCallback, useEffect, useMemo, useState } from "react";

import { type RegistryOrderModel } from "@/lib/modelRegistryOrder";
import { isDefaultHiddenProvider, providerModelList } from "@/lib/registryHiddenProviders";
import { api } from "@/lib/api";
import { ModelReleaseDate, DiscoveryRunStatus, latestDiscoveryRuns, type DiscoveryRun, type ReleaseMetadata } from "./LlmMetadata";
import { ModelActivationStatus, type ActivationModel } from "./ModelActivationStatus";

interface LlmKey {
  id: number;
  provider: string;
  key_name: string;
  masked_value: string;
  label: string;
  priority: number;
  is_active: boolean;
  rate_limited_until: string | null;
  last_used_at: string | null;
  last_verified_at?: string | null;
  notes: string;
}

interface LlmModelProviderSummary {
  provider: string;
  display_name: string;
  status: string;
  active_key_count: number;
  available_key_count: number;
  rate_limited_key_count: number;
  verified_key_count: number;
  active_model_count: number;
  template_model_count: number;
  discovered_model_count?: number;
  selectable_model_count?: number;
  executable_model_count?: number;
  template_active_model_count?: number;
  discovery_active_model_count?: number;
  active_model_source?: string;
  runtime_executable?: boolean;
  auto_discovery_supported?: boolean;
  discovery_requirement?: string | null;
  discovery_mode?: string | null;
  last_seen_at?: string | null;
  linked_key_name: string | null;
  requires_admin_review: boolean;
}

interface LlmModelSummaryResponse {
  providers: LlmModelProviderSummary[];
  total: number;
  active_provider_count: number;
  rate_limited_provider_count: number;
  review_required_providers: string[];
  last_sync_at: string | null;
  last_sync_reason: string | null;
  last_sync_actor: string | null;
  normalized_providers: Record<string, number>;
}

interface LlmRegistryModel extends ReleaseMetadata, ActivationModel, RegistryOrderModel {
  provider: string;
  model_id: string;
  display_name?: string;
  input_cost?: string | number | null;
  output_cost?: string | number | null;
  is_active?: boolean;
  supports_tools?: boolean;
  supports_thinking?: boolean;
  supports_vision?: boolean;
  supports_coding?: boolean;
}

interface ProviderTimelineItem {
  id: number;
  provider: string;
  key_name: string;
  event_type: string;
  actor: string;
  details: Record<string, unknown>;
  created_at: string;
}



const PROVIDER_COLORS: Record<string, string> = {
  anthropic: "#d4a017",
  codex: "#0ea5e9",
  deepseek: "#06b6d4",
  gemini: "#4285f4",
  groq: "#ff6b6b",
  kimi: "#ec4899",
  minimax: "#8b5cf6",
  openai: "#10a37f",
  openrouter: "#64748b",
  qwen: "#f97316",
};

const REGISTRY_STATUS_COLORS: Record<string, string> = {
  active: "var(--success)",
  rate_limited: "var(--warning)",
  inactive: "var(--text-secondary)",
  review_required: "var(--danger)",
};

function toKst(ts: string | null | undefined): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
}

function isRateLimited(key: LlmKey): boolean {
  return !!key.rate_limited_until && new Date(key.rate_limited_until) > new Date();
}

function formatCostLabel(model: LlmRegistryModel): string {
  const input = Number(model.input_cost);
  const output = Number(model.output_cost);
  if (!Number.isFinite(input) || !Number.isFinite(output)) return "변동";
  if (input === 0 && output === 0) return "무료";
  return `$${input}/$${output}`;
}

function formatDiscoveryMode(provider: LlmModelProviderSummary): string {
  if (provider.auto_discovery_supported) return "자동 discovery";
  if (provider.runtime_executable) return "실행 가능 / discovery 제한";
  return "템플릿 대기";
}





function buildTimelineLabel(item: ProviderTimelineItem): string {
  const details = item.details || {};
  switch (item.event_type) {
    case "provider_sync":
      return `${String(details.status || "unknown")} · 모델 ${details.active_model_count || 0}/${details.template_model_count || 0}`;
    case "registry_sync":
      return "전체 레지스트리 동기화";
    case "create":
      return `${item.key_name} 키 등록`;
    case "update":
      return `${item.key_name} 키 업데이트`;
    case "activate":
      return `${item.key_name} 키 활성화`;
    case "deactivate":
      return `${item.key_name} 키 비활성화`;
    default:
      return item.event_type;
  }
}

function buildTimelineSubtext(item: ProviderTimelineItem): string {
  const details = item.details || {};
  const reason = typeof details.reason === "string" ? details.reason : "";
  const actor = item.actor || "system";
  if (reason) return `${actor} · ${reason}`;
  return actor;
}


export default function LlmRegistryWorkspacePanel() {
  const [keys, setKeys] = useState<LlmKey[]>([]);
  const [discoveryRuns, setDiscoveryRuns] = useState<DiscoveryRun[]>([]);
  const [discoveryError, setDiscoveryError] = useState(false);
  const [summary, setSummary] = useState<LlmModelSummaryResponse | null>(null);
  const [providerModels, setProviderModels] = useState<Record<string, LlmRegistryModel[]>>({});
  const [providerTimeline, setProviderTimeline] = useState<Record<string, ProviderTimelineItem[]>>({});
  const [providerLoading, setProviderLoading] = useState<Record<string, boolean>>({});
  const [expandedProviders, setExpandedProviders] = useState<Record<string, boolean>>({});
  const [showUnavailable, setShowUnavailable] = useState<Record<string, boolean>>({});
  const [showHiddenProvider, setShowHiddenProvider] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [msg, setMsg] = useState("");
  const [editId, setEditId] = useState<number | null>(null);
  const [editVal, setEditVal] = useState("");

  const flash = useCallback((text: string) => {
    setMsg(text);
    window.setTimeout(() => setMsg(""), 3000);
  }, []);

  const loadProviderDetails = useCallback(async (provider: string, force = false) => {
    if (!force && providerModels[provider] && providerTimeline[provider]) return;
    setProviderLoading((prev) => ({ ...prev, [provider]: true }));
    try {
      const [modelRes, timelineRes] = await Promise.allSettled([
        api.getLlmModels({ provider, active_only: false }),
        api.getLlmProviderTimeline(provider, 12),
      ]);
      setProviderModels((prev) => ({
        ...prev,
        [provider]:
          modelRes.status === "fulfilled" && Array.isArray(modelRes.value.models) ? modelRes.value.models : [],
      }));
      setProviderTimeline((prev) => ({
        ...prev,
        [provider]:
          timelineRes.status === "fulfilled" && Array.isArray(timelineRes.value.timeline) ? timelineRes.value.timeline : [],
      }));
    } finally {
      setProviderLoading((prev) => ({ ...prev, [provider]: false }));
    }
  }, [providerModels, providerTimeline]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [keysRes, summaryRes, discoveryRes] = await Promise.allSettled([
        api.getLlmKeys(),
        api.getLlmModelSummary(),
        api.getLlmModelDiscoveryRuns(100),
      ]);
      const normalizedKeys =
        keysRes.status === "fulfilled" && Array.isArray(keysRes.value) ? keysRes.value : [];
      const summaryValue = summaryRes.status === "fulfilled" ? summaryRes.value : null;
      setKeys(normalizedKeys);
      setSummary(summaryValue);
      const validDiscovery = discoveryRes.status === "fulfilled" && Array.isArray(discoveryRes.value?.runs);
      setDiscoveryError(!validDiscovery);
      setDiscoveryRuns(validDiscovery ? latestDiscoveryRuns(discoveryRes.value.runs) : []);
      const hasFailure = [keysRes, summaryRes].some((result) => result.status === "rejected");
      setMsg(hasFailure ? "일부 LLM 운영 데이터 로드 실패" : "");
    } catch {
      setMsg("LLM 운영 화면 로드 실패");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const keysByProvider = useMemo(() => {
    return keys.reduce<Record<string, LlmKey[]>>((acc, key) => {
      if (!acc[key.provider]) acc[key.provider] = [];
      acc[key.provider].push(key);
      return acc;
    }, {});
  }, [keys]);

  const providerCards = useMemo(() => {
    const summaryMap = new Map((summary?.providers || []).map((item) => [item.provider, item]));
    const providers = new Set<string>([
      ...Object.keys(keysByProvider),
      ...(summary?.providers || []).map((item) => item.provider),
    ]);
    return Array.from(providers)
      .sort((a, b) => a.localeCompare(b))
      .map((provider) => {
        const summaryRow = summaryMap.get(provider);
        const providerKeys = keysByProvider[provider] || [];
        return {
          provider,
          display_name: summaryRow?.display_name || provider.toUpperCase(),
          status: summaryRow?.status || (providerKeys.some((key) => key.is_active) ? "active" : "inactive"),
          active_key_count: summaryRow?.active_key_count ?? providerKeys.filter((key) => key.is_active).length,
          available_key_count: summaryRow?.available_key_count ?? providerKeys.filter((key) => key.is_active && !isRateLimited(key)).length,
          rate_limited_key_count: summaryRow?.rate_limited_key_count ?? providerKeys.filter(isRateLimited).length,
          verified_key_count: summaryRow?.verified_key_count ?? providerKeys.filter((key) => !!key.last_verified_at).length,
          active_model_count: summaryRow?.active_model_count ?? (providerModels[provider]?.filter((model) => model.is_active).length || 0),
          template_model_count: summaryRow?.template_model_count ?? (providerModels[provider]?.length || 0),
          discovered_model_count: summaryRow?.discovered_model_count ?? 0,
          selectable_model_count: summaryRow?.selectable_model_count ?? 0,
          executable_model_count: summaryRow?.executable_model_count ?? (providerModels[provider]?.filter((model) => model.is_executable).length || 0),
          template_active_model_count: summaryRow?.template_active_model_count ?? 0,
          discovery_active_model_count: summaryRow?.discovery_active_model_count ?? 0,
          active_model_source: summaryRow?.active_model_source ?? "none",
          runtime_executable: summaryRow?.runtime_executable ?? false,
          auto_discovery_supported: summaryRow?.auto_discovery_supported ?? false,
          discovery_requirement: summaryRow?.discovery_requirement ?? null,
          discovery_mode: summaryRow?.discovery_mode ?? null,
          last_seen_at: summaryRow?.last_seen_at ?? null,
          linked_key_name: summaryRow?.linked_key_name || providerKeys[0]?.key_name || null,
          requires_admin_review: summaryRow?.requires_admin_review ?? false,
          keys: providerKeys,
        };
      });
  }, [keysByProvider, providerModels, summary]);

  const modelLists = useMemo(() => Object.fromEntries(
    Object.entries(providerModels).map(([provider, models]) =>
      [provider, providerModelList(provider, models, !!showUnavailable[provider], !!showHiddenProvider[provider])]),
  ), [providerModels, showUnavailable, showHiddenProvider]);

  const normalizedEntries = useMemo(
    () => Object.entries(summary?.normalized_providers || {}),
    [summary?.normalized_providers],
  );

  const toggleExpandProvider = useCallback((provider: string) => {
    const nextExpanded = !expandedProviders[provider];
    setExpandedProviders((prev) => ({ ...prev, [provider]: nextExpanded }));
    if (nextExpanded) {
      void loadProviderDetails(provider);
    }
  }, [expandedProviders, loadProviderDetails]);

  const reloadExpandedProviders = useCallback(async () => {
    const providers = Object.keys(expandedProviders).filter((provider) => expandedProviders[provider]);
    await Promise.all(providers.map((provider) => loadProviderDetails(provider, true)));
  }, [expandedProviders, loadProviderDetails]);

  const toggleKey = useCallback(async (key: LlmKey) => {
    await api.updateLlmKey(key.id, { is_active: !key.is_active });
    await load();
    if (expandedProviders[key.provider]) {
      await loadProviderDetails(key.provider, true);
    }
    flash(key.is_active ? "키 비활성화 완료" : "키 활성화 완료");
  }, [expandedProviders, flash, load, loadProviderDetails]);

  const saveEdit = useCallback(async (key: LlmKey) => {
    if (!editVal.trim()) return;
    await api.updateLlmKey(key.id, { value: editVal.trim() });
    setEditId(null);
    setEditVal("");
    await load();
    if (expandedProviders[key.provider]) {
      await loadProviderDetails(key.provider, true);
    }
    flash("키 값 업데이트 완료");
  }, [editVal, expandedProviders, flash, load, loadProviderDetails]);

  const syncNow = useCallback(async () => {
    setSyncing(true);
    try {
      await api.syncLlmModelRegistry();
      await load();
      await reloadExpandedProviders();
      flash("모델 레지스트리 동기화 완료");
    } catch {
      flash("모델 레지스트리 동기화 실패");
    } finally {
      setSyncing(false);
    }
  }, [flash, load, reloadExpandedProviders]);





  if (loading) {
    return <p className="text-sm p-4" style={{ color: "var(--text-secondary)" }}>로딩 중...</p>;
  }

  return (
    <div className="space-y-5">
      {msg && (
        <p
          className="text-sm px-3 py-2 rounded"
          style={{
            background: msg.includes("실패") ? "rgba(239,68,68,0.1)" : "rgba(34,197,94,0.1)",
            color: msg.includes("실패") ? "var(--danger)" : "var(--success)",
          }}
        >
          {msg}
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="rounded-lg p-3" style={{ background: "var(--bg-hover)", border: "1px solid var(--border)" }}>
          <p className="text-xs mb-1" style={{ color: "var(--text-secondary)" }}>활성 Provider</p>
          <p className="text-lg font-bold" style={{ color: "var(--text-primary)" }}>{summary?.active_provider_count ?? 0}</p>
        </div>
        <div className="rounded-lg p-3" style={{ background: "var(--bg-hover)", border: "1px solid var(--border)" }}>
          <p className="text-xs mb-1" style={{ color: "var(--text-secondary)" }}>Rate-Limited</p>
          <p className="text-lg font-bold" style={{ color: "var(--warning)" }}>{summary?.rate_limited_provider_count ?? 0}</p>
        </div>
        <div className="rounded-lg p-3" style={{ background: "var(--bg-hover)", border: "1px solid var(--border)" }}>
          <p className="text-xs mb-1" style={{ color: "var(--text-secondary)" }}>검토 필요</p>
          <p className="text-lg font-bold" style={{ color: "var(--danger)" }}>{summary?.review_required_providers?.length ?? 0}</p>
        </div>
        <div className="rounded-lg p-3" style={{ background: "var(--bg-hover)", border: "1px solid var(--border)" }}>
          <p className="text-xs mb-1" style={{ color: "var(--text-secondary)" }}>마지막 동기화</p>
          <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{toKst(summary?.last_sync_at)}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={syncNow}
          disabled={syncing}
          className="px-4 py-2 rounded-lg text-sm font-bold"
          style={{ background: "var(--accent)", color: "#fff", opacity: syncing ? 0.6 : 1 }}
        >
          {syncing ? "동기화 중..." : "레지스트리 수동 동기화"}
        </button>
        <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
          reason={summary?.last_sync_reason || "—"} / actor={summary?.last_sync_actor || "—"}
        </span>
      </div>

      <section aria-label="모델 자동 갱신 상태" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">모델 자동 갱신 상태</h3>
          <button onClick={() => void (async () => { await load(); await reloadExpandedProviders(); })()} disabled={loading} className="text-xs px-3 py-2 rounded" style={{ border: "1px solid var(--border)" }}>상태 새로고침</button>
        </div>
        <p className="text-xs" style={{ color: "var(--text-secondary)" }}>회사별 마지막 수집 결과입니다. 건너뜀·수집 제한이 있는 회사는 최신 모델 자동 반영을 보장하지 않습니다. Antigravity 모델 목록 자동 수집은 미지원입니다.</p>
        {discoveryError ? <p role="alert" className="text-xs" style={{ color: "var(--warning)" }}>자동 갱신 이력을 불러오지 못했습니다. 상태 새로고침으로 다시 확인해 주세요.</p>
          : discoveryRuns.length ? <div className="grid grid-cols-1 md:grid-cols-2 gap-2">{discoveryRuns.map(run => <DiscoveryRunStatus key={run.provider} run={run} />)}</div>
          : <p className="text-xs">자동 갱신 기록 없음 — 수집 상태 미확인</p>}
      </section>

      {normalizedEntries.length > 0 && (
        <div className="rounded-lg p-3" style={{ background: "rgba(59,130,246,0.08)", border: "1px solid var(--border)" }}>
          <p className="text-xs mb-2" style={{ color: "var(--text-secondary)" }}>최근 provider 정규화</p>
          <div className="flex flex-wrap gap-2">
            {normalizedEntries.map(([rule, count]) => (
              <span key={rule} className="px-2 py-1 rounded text-xs font-mono" style={{ background: "var(--bg-primary)", color: "var(--text-primary)" }}>
                {rule} x{count}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-4">
        {providerCards.map((provider) => (
          <div key={provider.provider} className="rounded-xl overflow-hidden" style={{ border: "1px solid var(--border)", background: "var(--bg-hover)" }}>
            <button
              onClick={() => toggleExpandProvider(provider.provider)}
              className="w-full px-4 py-4 text-left"
              style={{ background: "transparent" }}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span
                    className="text-xs font-bold px-2 py-0.5 rounded"
                    style={{ background: PROVIDER_COLORS[provider.provider] ?? "var(--accent)", color: "#fff" }}
                  >
                    {provider.provider.toUpperCase()}
                  </span>
                  <div>
                    <p className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>{provider.display_name}</p>
                    <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                      키 {provider.available_key_count} usable / {provider.active_key_count} active · 모델 {provider.active_model_count}/{provider.template_model_count}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-1 rounded text-xs font-bold" style={{ background: "var(--bg-primary)", color: REGISTRY_STATUS_COLORS[provider.status] || "var(--text-primary)" }}>
                    {provider.status}
                  </span>
                  <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
                    {expandedProviders[provider.provider] ? "접기" : "펼치기"}
                  </span>
                </div>
              </div>
            </button>

            {expandedProviders[provider.provider] && (
            <div className="px-4 pb-4 space-y-3">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div className="rounded-lg p-3" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
                  <p style={{ color: "var(--text-secondary)" }}>Linked Key</p>
                  <p className="font-mono mt-1" style={{ color: "var(--text-primary)" }}>{provider.linked_key_name || "—"}</p>
                </div>
                <div className="rounded-lg p-3" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
                  <p style={{ color: "var(--text-secondary)" }}>Rate-Limited</p>
                  <p className="font-semibold mt-1" style={{ color: "var(--text-primary)" }}>{provider.rate_limited_key_count}</p>
                </div>
                <div className="rounded-lg p-3" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
                  <p style={{ color: "var(--text-secondary)" }}>등록 키</p>
                  <p className="font-semibold mt-1" style={{ color: "var(--text-primary)" }}>{provider.keys.length}</p>
                </div>
                <div className="rounded-lg p-3" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
                  <p style={{ color: "var(--text-secondary)" }}>Discovery</p>
                  <p className="font-semibold mt-1" style={{ color: provider.auto_discovery_supported ? "var(--success)" : "var(--warning)" }}>
                    {formatDiscoveryMode(provider)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div className="rounded-lg p-3" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
                  <p style={{ color: "var(--text-secondary)" }}>활성 소스</p>
                  <p className="font-semibold mt-1" style={{ color: "var(--text-primary)" }}>{provider.active_model_source || "none"}</p>
                </div>
                <div className="rounded-lg p-3" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
                  <p style={{ color: "var(--text-secondary)" }}>실행 가능 모델</p>
                  <p className="font-semibold mt-1" style={{ color: "var(--text-primary)" }}>{provider.executable_model_count ?? provider.active_model_count}</p>
                </div>
                <div className="rounded-lg p-3" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
                  <p style={{ color: "var(--text-secondary)" }}>Discovery 활성</p>
                  <p className="font-semibold mt-1" style={{ color: "var(--text-primary)" }}>{provider.discovery_active_model_count ?? 0}</p>
                </div>
                <div className="rounded-lg p-3" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
                  <p style={{ color: "var(--text-secondary)" }}>마지막 반영</p>
                  <p className="font-semibold mt-1" style={{ color: "var(--text-primary)" }}>{toKst(provider.last_seen_at)}</p>
                </div>
              </div>

              {provider.runtime_executable && !provider.auto_discovery_supported && (
                <div className="rounded-lg px-3 py-2 text-xs" style={{ background: "rgba(245,158,11,0.12)", border: "1px solid rgba(245,158,11,0.25)", color: "#f59e0b" }}>
                  현재 이 provider는 실행은 가능하지만 catalog discovery는 제한됩니다. 자동 반영은 템플릿 기반이며, 조건: {provider.discovery_requirement || "별도 API 키 필요"}
                </div>
              )}

              {provider.requires_admin_review && (
                <div className="rounded-lg px-3 py-2 text-xs" style={{ background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.24)", color: "var(--danger)" }}>
                  관리자 검토 필요: 템플릿이 없거나 review_required 상태의 모델이 포함됩니다.
                </div>
              )}

              <div className="space-y-2">
                {provider.keys.length === 0 ? (
                  <div className="rounded-lg p-3 text-xs" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)", color: "var(--text-secondary)" }}>
                    등록된 키가 없습니다.
                  </div>
                ) : (
                  provider.keys.map((key) => (
                    <div
                      key={key.id}
                      className="rounded-lg p-3 flex items-center gap-3 flex-wrap"
                      style={{ background: key.is_active ? "var(--bg-primary)" : "rgba(0,0,0,0.15)", border: "1px solid var(--border)", opacity: key.is_active ? 1 : 0.6 }}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-mono font-bold" style={{ color: "var(--text-primary)" }}>{key.key_name}</span>
                          {key.label && <span className="text-xs px-1.5 py-0.5 rounded" style={{ background: "var(--bg-hover)", color: "var(--text-secondary)" }}>{key.label}</span>}
                          <span className="text-xs" style={{ color: "var(--text-secondary)" }}>P{key.priority}</span>
                          {isRateLimited(key) && (
                            <span className="text-xs px-1.5 py-0.5 rounded" style={{ background: "rgba(239,68,68,0.15)", color: "var(--danger)" }}>
                              Rate-limited
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          {editId === key.id ? (
                            <>
                              <input
                                value={editVal}
                                onChange={(e) => setEditVal(e.target.value)}
                                placeholder="새 키 값 입력..."
                                className="text-xs font-mono rounded px-2 py-1 flex-1"
                                style={{ background: "var(--bg-hover)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
                              />
                              <button onClick={() => void saveEdit(key)} className="text-xs px-2 py-1 rounded" style={{ background: "var(--accent)", color: "#fff" }}>저장</button>
                              <button onClick={() => { setEditId(null); setEditVal(""); }} className="text-xs px-2 py-1 rounded" style={{ background: "var(--bg-hover)", color: "var(--text-secondary)" }}>취소</button>
                            </>
                          ) : (
                            <span className="text-xs font-mono" style={{ color: "var(--text-secondary)" }}>{key.masked_value}</span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-3 mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>
                          <span>최근 사용: {toKst(key.last_used_at)}</span>
                          <span>최근 검증: {toKst(key.last_verified_at)}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {editId !== key.id && (
                          <button
                            onClick={() => { setEditId(key.id); setEditVal(""); }}
                            className="text-xs px-2 py-1 rounded"
                            style={{ background: "var(--bg-hover)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
                          >
                            키 변경
                          </button>
                        )}
                        <button
                          onClick={() => void toggleKey(key)}
                          className="text-xs px-2 py-1 rounded"
                          style={{ background: key.is_active ? "rgba(239,68,68,0.1)" : "rgba(34,197,94,0.1)", color: key.is_active ? "var(--danger)" : "var(--success)" }}
                        >
                          {key.is_active ? "비활성화" : "활성화"}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {expandedProviders[provider.provider] && (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 pt-1">
                  <div className="rounded-lg p-4" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
                    <div className="flex items-center justify-between mb-3">
                      <h4 className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>발견된 모델 · 검증 상태</h4>
                      {providerLoading[provider.provider] && <span className="text-xs" style={{ color: "var(--text-secondary)" }}>로딩 중...</span>}
                    </div>
                    {isDefaultHiddenProvider(provider.provider) && (showHiddenProvider[provider.provider] || (modelLists[provider.provider]?.hiddenCount || 0) > 0) && (
                      <button type="button" className="text-xs mb-3 mr-3 underline"
                        aria-expanded={!!showHiddenProvider[provider.provider]}
                        onClick={() => setShowHiddenProvider(prev => ({ ...prev, [provider.provider]: !prev[provider.provider] }))}>
                        {showHiddenProvider[provider.provider]
                          ? `${provider.display_name} 모델 숨기기`
                          : `${provider.display_name} 모델 ${modelLists[provider.provider]?.hiddenCount || 0}개 숨김 — 보기`}
                      </button>
                    )}
                    {(modelLists[provider.provider]?.unavailableCount || 0) > 0 && (
                      <button type="button" className="text-xs mb-3 underline"
                        aria-expanded={!!showUnavailable[provider.provider]}
                        onClick={() => setShowUnavailable(prev => ({ ...prev, [provider.provider]: !prev[provider.provider] }))}>
                        실행 불가 모델 {(modelLists[provider.provider]?.unavailableCount || 0)}개 {showUnavailable[provider.provider] ? "접기" : "보기"}
                      </button>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {(modelLists[provider.provider]?.models || []).length === 0 ? (
                        <span className="text-xs" style={{ color: "var(--text-secondary)" }}>표시할 실행 가능 모델이 없습니다.</span>
                      ) : (
                        groupAgyModels(modelLists[provider.provider]?.models || [], (model) => ({
                          provider: provider.provider, modelId: model.model_id,
                        })).map((model) => (
                          <div key={model.model_id} className="min-w-0 max-w-full break-words px-3 py-2 rounded-lg text-xs" style={{ background: "var(--bg-hover)", border: "1px solid var(--border)" }}>
                            <div className="font-semibold" style={{ color: "var(--text-primary)" }}>{agyDisplayName(provider.provider, model.model_id, model.display_name)}</div>
                            <ModelActivationStatus model={model} />
                            <div style={{ color: "var(--text-secondary)" }}>{formatCostLabel(model)}</div>
                            <ModelReleaseDate model={model} />
                            {!model.release_date && <div style={{ color: "var(--text-secondary)" }}>정렬 기준: 최초 발견 {toKst(model.first_seen_at)}</div>}
                            <div className="flex flex-wrap gap-1 mt-1">
                              {model.supports_coding && <span className="px-1.5 py-0.5 rounded" style={{ background: "rgba(14,165,233,0.12)", color: "#0ea5e9" }}>coding</span>}
                              {model.supports_thinking && <span className="px-1.5 py-0.5 rounded" style={{ background: "rgba(249,115,22,0.12)", color: "#f97316" }}>thinking</span>}
                              {model.supports_vision && <span className="px-1.5 py-0.5 rounded" style={{ background: "rgba(34,197,94,0.12)", color: "#22c55e" }}>vision</span>}
                              {model.supports_tools && <span className="px-1.5 py-0.5 rounded" style={{ background: "rgba(139,92,246,0.12)", color: "#8b5cf6" }}>tools</span>}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="rounded-lg p-4" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
                    <h4 className="text-sm font-bold mb-3" style={{ color: "var(--text-primary)" }}>Provider Sync 이력</h4>
                    <div className="space-y-2 max-h-[320px] overflow-auto pr-1">
                      {(providerTimeline[provider.provider] || []).length === 0 ? (
                        <p className="text-xs" style={{ color: "var(--text-secondary)" }}>표시할 이력이 없습니다.</p>
                      ) : (
                        (providerTimeline[provider.provider] || []).map((item) => (
                          <div key={item.id} className="rounded-lg px-3 py-2 text-xs" style={{ background: "var(--bg-hover)", border: "1px solid var(--border)" }}>
                            <div className="flex items-center justify-between gap-3">
                              <span className="font-semibold" style={{ color: "var(--text-primary)" }}>{buildTimelineLabel(item)}</span>
                              <span style={{ color: "var(--text-secondary)" }}>{toKst(item.created_at)}</span>
                            </div>
                            <div className="mt-1" style={{ color: "var(--text-secondary)" }}>{buildTimelineSubtext(item)}</div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
            )}
          </div>
        ))}
      </div>

    </div>
  );
}
