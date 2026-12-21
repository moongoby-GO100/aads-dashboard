import { agyDisplayName, agyFamilyId, groupAgyModels } from "./agyModelDisplay";
import {
  isAutomaticChatModel, isChatModelSelectable, orderChatModels, type ChatModelDates,
} from "./chatModelOrder";
import { filterLatestModels, type ModelLatestMetadata } from "./modelLatest";

/** Settings availability policy. Missing status keeps the legacy behavior. */
export interface ModelAvailability {
  status?: string | null;
  unavailable_reason?: string | null;
  next_retry_at?: string | null;
}

export function isModelBlocked(model: ModelAvailability | undefined): boolean {
  return model?.status === "detected_unavailable";
}

export function formatModelRetryKst(value: string | null | undefined): string {
  if (!value) return "일정 미정";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "일정 미정";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Seoul", hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")} ${part("hour")}:${part("minute")}:${part("second")} KST`;
}

export interface LlmRegistryModel extends ModelAvailability, ModelLatestMetadata, ChatModelDates {
  display_order?: number;
  is_hidden?: boolean;
  is_favorite?: boolean;
  is_pinned?: boolean;
  provider: string;
  model_id: string;
  display_name?: string;
  input_cost?: string | number | null;
  output_cost?: string | number | null;
  is_active?: boolean;
  is_selectable?: boolean;
  is_executable?: boolean;
  metadata?: Record<string, unknown> | string | null;
}

export interface ChatModelPreference {
  preference_key?: string;
  provider?: string;
  model_id: string;
  display_order: number;
  is_hidden: boolean;
  is_favorite: boolean;
  is_pinned: boolean;
}

export interface ChatModelConfigRow extends ChatModelPreference, ModelAvailability, ModelLatestMetadata, ChatModelDates {
  original_preference?: Readonly<ChatModelPreference>;
  preference_key: string;
  display_name: string;
  provider: string;
  cost_label: string;
}

function formatCostLabel(model: LlmRegistryModel): string {
  const input = Number(model.input_cost);
  const output = Number(model.output_cost);
  if (!Number.isFinite(input) || !Number.isFinite(output)) return "변동";
  if (input === 0 && output === 0) return "무료";
  return `$${input}/$${output}`;
}

export function buildChatPreferenceKey(provider: string | undefined, modelId: string): string {
  const normalizedModel = (modelId || "").trim();
  if (!normalizedModel || normalizedModel === "mixture" || normalizedModel === "auto") return "mixture";
  const normalizedProvider = (provider || "legacy").trim().toLowerCase();
  return `${normalizedProvider}:${normalizedModel}`;
}

export function buildChatPreferenceMap(preferences: readonly ChatModelPreference[]): Map<string, ChatModelPreference> {
  const preferenceMap = new Map<string, ChatModelPreference>();
  for (const item of preferences) {
    const key = item.preference_key || buildChatPreferenceKey(item.provider, item.model_id);
    preferenceMap.set(key, item);
    if (!item.preference_key && !item.provider) {
      preferenceMap.set(item.model_id, item);
    }
  }
  return preferenceMap;
}

export function buildChatModelConfigs(
  models: LlmRegistryModel[],
  preferences: ChatModelPreference[],
): ChatModelConfigRow[] {
  const preferenceMap = buildChatPreferenceMap(preferences);
  const registryModels = models.filter((model) => !isAutomaticChatModel(model.model_id)
    && (isChatModelSelectable(model) || isModelBlocked(model)));
  const modelIdCounts = new Map<string, number>();
  for (const model of registryModels) {
    if (isChatModelSelectable(model)) {
      modelIdCounts.set(model.model_id, (modelIdCounts.get(model.model_id) || 0) + 1);
    }
  }
  const mixturePreference = preferenceMap.get("mixture");
  const rows: ChatModelConfigRow[] = [
    {
      preference_key: "mixture",
      model_id: "mixture",
      display_name: "자동 라우팅 (혼합)",
      provider: "auto",
      cost_label: "자동",
      display_order: 0,
      is_hidden: mixturePreference?.is_hidden ?? false,
      is_favorite: mixturePreference?.is_favorite ?? false,
      is_pinned: mixturePreference?.is_pinned ?? true,
    },
    ...registryModels.map((model, index) => {
      const preferenceKey = buildChatPreferenceKey(model.provider, model.model_id);
      const legacyPref = modelIdCounts.get(model.model_id) === 1 ? preferenceMap.get(model.model_id) : undefined;
      const blocked = isModelBlocked(model);
      const pref = blocked ? undefined : preferenceMap.get(preferenceKey) || legacyPref;
      const registryPreference = !blocked && typeof model.is_latest === "boolean" ? model : undefined;
      return {
        preference_key: preferenceKey,
        model_id: model.model_id,
        display_name: model.display_name || model.model_id,
        provider: model.provider,
        cost_label: formatCostLabel(model),
        family: model.family,
        is_latest: model.is_latest,
        listing_class: model.listing_class,
        release_date: model.release_date,
        first_seen_at: model.first_seen_at,
        last_verified_at: model.last_verified_at,
        status: model.status,
        unavailable_reason: model.unavailable_reason,
        next_retry_at: model.next_retry_at,
        display_order: pref?.display_order ?? registryPreference?.display_order ?? (index + 2) * 10,
        is_hidden: pref?.is_hidden ?? registryPreference?.is_hidden ?? false,
        is_favorite: pref?.is_favorite ?? registryPreference?.is_favorite ?? false,
        is_pinned: pref?.is_pinned ?? registryPreference?.is_pinned ?? false,
      };
    }),
  ];
  return rows.map((row) => ({ ...row, original_preference: chatPreferencePayload(row) }));
}

/** Capture previous-model visibility once per load/save response. */
export function buildChatModelEditSession(
  models: LlmRegistryModel[], preferences: ChatModelPreference[], currentModels: readonly string[] = [],
) {
  const loaded = buildChatModelConfigs(models, preferences);
  const { automatic, mine, others } = orderChatModels(loaded, (row) => row);
  const rows = [...automatic, ...mine, ...others.map((row) => (
    row.is_pinned || row.is_favorite ? { ...row, is_pinned: false, is_favorite: false } : row
  ))];
  const { hiddenKeys } = filterLatestModels(rows, { currentModels });
  return { rows, hiddenKeys };
}

export interface RunnerRegistryModel extends ModelAvailability {
  provider: string;
  model_id: string;
  display_name?: string;
  is_active?: boolean;
  is_selectable?: boolean;
  is_executable?: boolean;
  metadata?: Record<string, unknown>;
}

export interface RunnerAvailableModelOption {
  value: string;
  label: string;
}

export interface RunnerAvailableModelGroup {
  group: string;
  models: RunnerAvailableModelOption[];
}

export function filterSelectableRunnerModelOptions(
  options: readonly RunnerAvailableModelOption[], selectedModels: readonly string[],
): RunnerAvailableModelOption[] {
  return groupAgyModels(options, (option) => {
    const isAgy = option.value.startsWith("antigravity:");
    const modelId = isAgy ? option.value.slice("antigravity:".length) : option.value;
    return { provider: isAgy ? "antigravity" : undefined, modelId, selected: isAgy && /-medium$/i.test(modelId) };
  }).filter((option) => {
    const isAgy = option.value.startsWith("antigravity:");
    const modelId = isAgy ? option.value.slice("antigravity:".length) : option.value;
    const family = agyFamilyId(isAgy ? "antigravity" : undefined, modelId);
    return !selectedModels.some((value) => value === option.value ||
      (isAgy && value === modelId) ||
      (family !== null && (value.startsWith("antigravity:") || !value.includes(":")) &&
        agyFamilyId("antigravity", value.replace(/^antigravity:/, "")) === family));
  });
}

export function filterSelectableRunnerModelGroups(
  groups: readonly RunnerAvailableModelGroup[], selectedModels: readonly string[],
): RunnerAvailableModelGroup[] {
  return groups.map((group) => ({
    ...group, models: filterSelectableRunnerModelOptions(group.models, selectedModels),
  })).filter((group) => group.models.length > 0);
}

const RUNNER_PROVIDER_GROUP_LABELS: Record<string, string> = {
  anthropic: "Claude (월정액)",
  codex: "Codex/GPT (월정액)",
  antigravity: "Antigravity (월정액)",
  deepseek: "DeepSeek",
  gemini: "Gemini",
  groq: "Groq (무료)",
  kimi: "Kimi",
  minimax: "MiniMax (월정액)",
  openai: "OpenAI",
  openrouter: "OpenRouter",
  qwen: "Qwen",
};

const RUNNER_PROVIDER_ORDER = [
  "anthropic",
  "codex",
  "antigravity",
  "openai",
  "gemini",
  "deepseek",
  "qwen",
  "groq",
  "kimi",
  "minimax",
  "openrouter",
];

export function buildRunnerModelValue(model: RunnerRegistryModel): string {
  const aliasOf = String(model.metadata?.["alias_of"] || "").trim();
  if (aliasOf) return "";
  const provider = (model.provider || "").trim().toLowerCase();
  const backend = String(model.metadata?.["execution_backend"] || "").trim().toLowerCase();
  if (provider === "codex" || provider === "antigravity") return `${provider}:${model.model_id}`;
  if (
    backend === "litellm_proxy" ||
    provider === "gemini" ||
    provider === "groq" ||
    provider === "openrouter" ||
    provider === "litellm"
  ) {
    return `litellm:${model.model_id}`;
  }
  return model.model_id;
}

export function isRunnerRegistryModelSelectable(model: RunnerRegistryModel): boolean {
  const metadata = model.metadata || {};
  if (metadata["alias_of"] || metadata["model_source"] === "accepted_alias") return false;
  return !isModelBlocked(model) && model.is_selectable === true && model.is_active !== false;
}

export function buildRunnerModelGroups(models: RunnerRegistryModel[]): RunnerAvailableModelGroup[] {
  const grouped = new Map<string, RunnerAvailableModelOption[]>();
  const seen = new Set<string>();
  const sorted = models.filter(isRunnerRegistryModelSelectable).sort((a, b) => {
    const providerOrder =
      RUNNER_PROVIDER_ORDER.indexOf((a.provider || "").toLowerCase()) -
      RUNNER_PROVIDER_ORDER.indexOf((b.provider || "").toLowerCase());
    if (providerOrder !== 0) return providerOrder;
    return (a.display_name || a.model_id).localeCompare(b.display_name || b.model_id);
  });

  for (const model of sorted) {
    const value = buildRunnerModelValue(model);
    if (!value || seen.has(value)) continue;
    seen.add(value);
    const provider = (model.provider || "").trim().toLowerCase();
    const group = RUNNER_PROVIDER_GROUP_LABELS[provider] || provider.toUpperCase();
    const item = { value, label: agyDisplayName(provider, model.model_id, model.display_name) };
    if (!grouped.has(group)) grouped.set(group, []);
    grouped.get(group)!.push(item);
  }

  return Array.from(grouped.entries()).map(([group, items]) => ({ group, models: items }));
}

function chatPreferencePayload(row: ChatModelConfigRow): ChatModelPreference {
  return {
    preference_key: row.preference_key, provider: row.provider, model_id: row.model_id,
    display_order: row.display_order, is_hidden: row.is_hidden,
    is_favorite: row.is_favorite, is_pinned: row.is_pinned,
  };
}

export function buildChatModelPreferencePayload(
  rows: ChatModelConfigRow[], preservedKeys: ReadonlySet<string> = new Set(),
): ChatModelPreference[] {
  const writable = rows.filter((row) => !isModelBlocked(row));
  const preserved = writable.filter((row) => preservedKeys.has(row.preference_key));
  const { automatic, mine, others } = orderChatModels(
    writable.filter((row) => !preservedKeys.has(row.preference_key)), (row) => row,
  );
  return [
    ...automatic.map((row) => chatPreferencePayload(row)),
    ...mine.map((row, index) => chatPreferencePayload({
      ...row, display_order: (index + 1) * 10, is_pinned: true, is_favorite: true,
    })),
    ...others.map((row, index) => chatPreferencePayload({
      ...row, display_order: 1000 + index * 10, is_pinned: false, is_favorite: false,
    })),
    ...preserved.map((row) => row.original_preference ?? chatPreferencePayload(row)),
  ];
}

export function moveChatModelRows(
  rows: ChatModelConfigRow[], sourceKey: string, targetKey: string, preservedKeys: ReadonlySet<string> = new Set(),
): ChatModelConfigRow[] {
  const { mine } = orderChatModels(rows.filter((row) => !preservedKeys.has(row.preference_key)), (row) => row);
  const source = mine.findIndex((row) => row.preference_key === sourceKey);
  const target = mine.findIndex((row) => row.preference_key === targetKey);
  if (source === -1 || target === -1 || source === target) return rows;
  const [moved] = mine.splice(source, 1);
  mine.splice(target, 0, moved);
  const orders = new Map(mine.map((row, index) => [row.preference_key, (index + 1) * 10]));
  return rows.map((row) => {
    const displayOrder = orders.get(row.preference_key);
    return displayOrder === undefined ? row : { ...row, display_order: displayOrder };
  });
}

export function setChatModelInMyList(
  rows: ChatModelConfigRow[], key: string, inMyList: boolean, preservedKeys: ReadonlySet<string> = new Set(),
): ChatModelConfigRow[] {
  const row = rows.find((item) => item.preference_key === key);
  if (!row || preservedKeys.has(key) || isAutomaticChatModel(row.model_id) || isModelBlocked(row) || row.is_hidden) return rows;
  const { mine } = orderChatModels(rows.filter((item) => !preservedKeys.has(item.preference_key)), (item) => item);
  if (mine.includes(row) === inMyList) return rows;
  if (!inMyList) {
    return rows.map((item) => item === row ? { ...item, is_pinned: false, is_favorite: false } : item);
  }
  const order = new Map([...mine, row].map((item, index) => [item.preference_key, (index + 1) * 10]));
  return rows.map((item) => {
    const displayOrder = order.get(item.preference_key);
    return displayOrder === undefined ? item : { ...item, display_order: displayOrder, is_pinned: true, is_favorite: true };
  });
}

export function toggleChatModelHidden(rows: ChatModelConfigRow[], key: string): ChatModelConfigRow[] {
  return rows.map((row) => row.preference_key === key && !isModelBlocked(row) && !isAutomaticChatModel(row.model_id)
    ? { ...row, is_hidden: !row.is_hidden, is_pinned: false, is_favorite: false }
    : row);
}

// Indices always refer to the full source list; fixed rows stay in their slots.
function movableTarget<T>(rows: T[], index: number, dir: -1 | 1, fixed: (row: T) => boolean): number | null {
  if (!rows[index] || fixed(rows[index])) return null;
  for (let target = index + dir; target >= 0 && target < rows.length; target += dir) {
    if (!fixed(rows[target])) return target;
  }
  return null;
}

export function unavailableRunnerModels(models: RunnerRegistryModel[]): Map<string, RunnerRegistryModel> {
  const blocked = new Map<string, RunnerRegistryModel>();
  for (const model of models) {
    const value = buildRunnerModelValue(model);
    if (value && isModelBlocked(model)) blocked.set(value, model);
  }
  return blocked;
}

export function runnerModelGroupsWithFallback(models: RunnerRegistryModel[], fallback: RunnerAvailableModelGroup[]): RunnerAvailableModelGroup[] {
  const groups = buildRunnerModelGroups(models);
  const blocked = unavailableRunnerModels(models);
  // Even a legacy fallback must not reintroduce a known unavailable model.
  return (groups.length ? groups : fallback).map((group) => ({
    ...group, models: group.models.filter((model) => !blocked.has(model.value)),
  })).filter((group) => group.models.length > 0);
}

export function availableRunnerRegistryValues(groups: RunnerAvailableModelGroup[]): Set<string> {
  return new Set(groups.flatMap((group) => group.models.map((model) => model.value)));
}

export function runnerModelMoveTarget(models: string[], index: number, dir: -1 | 1, blocked: ReadonlyMap<string, RunnerRegistryModel>): number | null {
  return movableTarget(models, index, dir, (model) => blocked.has(model));
}

export function moveRunnerModels(models: string[], index: number, dir: -1 | 1, blocked: ReadonlyMap<string, RunnerRegistryModel>): string[] {
  const target = runnerModelMoveTarget(models, index, dir, blocked);
  if (target === null) return models;
  const next = [...models];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
