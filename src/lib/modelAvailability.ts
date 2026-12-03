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

export interface LlmRegistryModel extends ModelAvailability, ModelLatestMetadata {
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

export interface ChatModelConfigRow extends ChatModelPreference, ModelAvailability, ModelLatestMetadata {
  original_preference?: Readonly<ChatModelPreference>;
  loaded_preference?: Readonly<ChatModelPreference>;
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

export function compareChatModelRows(a: ChatModelConfigRow, b: ChatModelConfigRow): number {
  if (a.model_id === "mixture") return -1;
  if (b.model_id === "mixture") return 1;
  if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
  if (a.is_favorite !== b.is_favorite) return a.is_favorite ? -1 : 1;
  if (a.display_order !== b.display_order) return a.display_order - b.display_order;
  if (a.provider !== b.provider) return a.provider.localeCompare(b.provider);
  return a.display_name.localeCompare(b.display_name);
}

export function buildChatPreferenceKey(provider: string | undefined, modelId: string): string {
  const normalizedModel = (modelId || "").trim();
  if (!normalizedModel || normalizedModel === "mixture" || normalizedModel === "auto") return "mixture";
  const normalizedProvider = (provider || "legacy").trim().toLowerCase();
  return `${normalizedProvider}:${normalizedModel}`;
}

function buildChatPreferenceMap(preferences: ChatModelPreference[]): Map<string, ChatModelPreference> {
  const preferenceMap = new Map<string, ChatModelPreference>();
  for (const item of preferences) {
    const key = item.preference_key || buildChatPreferenceKey(item.provider, item.model_id);
    preferenceMap.set(key, item);
    if (!item.preference_key && item.model_id) {
      preferenceMap.set(item.model_id, item);
    }
  }
  return preferenceMap;
}

export function normalizeChatModelRows(rows: ChatModelConfigRow[], preservedKeys: ReadonlySet<string> = new Set()): ChatModelConfigRow[] {
  const sorted = [...rows].sort(compareChatModelRows);
  return reindexChatModelRows(sorted, preservedKeys);
}

export function buildChatModelConfigs(
  models: LlmRegistryModel[],
  preferences: ChatModelPreference[],
): ChatModelConfigRow[] {
  const preferenceMap = buildChatPreferenceMap(preferences);
  const modelIdCounts = models.reduce((acc, model) => {
    acc.set(model.model_id, (acc.get(model.model_id) || 0) + 1);
    return acc;
  }, new Map<string, number>());
  const mixturePref = preferenceMap.get("mixture");
  const baseRows: ChatModelConfigRow[] = [
    {
      preference_key: "mixture",
      model_id: "mixture",
      display_name: "자동 라우팅 (혼합)",
      provider: "auto",
      cost_label: "자동",
      display_order: mixturePref?.display_order ?? 0,
      is_hidden: mixturePref?.is_hidden ?? false,
      is_favorite: mixturePref?.is_favorite ?? false,
      is_pinned: mixturePref?.is_pinned ?? true,
    },
    ...models.map((model, index) => {
      const preferenceKey = buildChatPreferenceKey(model.provider, model.model_id);
      const legacyPref = modelIdCounts.get(model.model_id) === 1 ? preferenceMap.get(model.model_id) : undefined;
      const pref = preferenceMap.get(preferenceKey) || legacyPref;
      return {
        preference_key: preferenceKey,
        model_id: model.model_id,
        display_name: model.display_name || model.model_id,
        provider: model.provider,
        cost_label: formatCostLabel(model),
        family: model.family,
        is_latest: model.is_latest,
        listing_class: model.listing_class,
        status: model.status,
        unavailable_reason: model.unavailable_reason,
        next_retry_at: model.next_retry_at,
        display_order: pref?.display_order ?? (isModelBlocked(model) || typeof model.is_latest === "boolean" ? model.display_order : undefined) ?? (index + 2) * 10,
        is_hidden: pref?.is_hidden ?? (isModelBlocked(model) || typeof model.is_latest === "boolean" ? model.is_hidden : undefined) ?? false,
        is_favorite: pref?.is_favorite ?? (isModelBlocked(model) || typeof model.is_latest === "boolean" ? model.is_favorite : undefined) ?? false,
        is_pinned: pref?.is_pinned ?? (isModelBlocked(model) || typeof model.is_latest === "boolean" ? model.is_pinned : undefined) ?? false,
      };
    }),
  ];
  return normalizeChatModelRows(baseRows.map((row) => ({
    ...row, original_preference: chatPreferencePayload(row),
  }))).map((row) => ({ ...row, loaded_preference: chatPreferencePayload(row) }));
}

/** Capture visibility from server preferences once per load/save response. */
export function buildChatModelEditSession(
  models: LlmRegistryModel[], preferences: ChatModelPreference[], currentModels: readonly string[] = [],
) {
  const rows = buildChatModelConfigs(models, preferences);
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

const RUNNER_PROVIDER_GROUP_LABELS: Record<string, string> = {
  anthropic: "Claude (월정액)",
  codex: "Codex/GPT (월정액)",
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
  if (provider === "codex") return `codex:${model.model_id}`;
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
    const item = { value, label: model.display_name || model.model_id };
    if (!grouped.has(group)) grouped.set(group, []);
    grouped.get(group)!.push(item);
  }

  return Array.from(grouped.entries()).map(([group, items]) => ({ group, models: items }));
}

// Fixed rows retain the exact server preference, including sparse order values.
function chatPreferencePayload(row: ChatModelConfigRow): ChatModelPreference {
  return {
    preference_key: row.preference_key, provider: row.provider, model_id: row.model_id,
    display_order: row.display_order, is_hidden: row.is_hidden,
    is_favorite: row.is_favorite, is_pinned: row.is_pinned,
  };
}

function isChatModelRowDirty(row: ChatModelConfigRow): boolean {
  // Loading normalizes sparse server orders. Compare against that initial draft,
  // while retaining original_preference for exact preservation on save.
  const baseline = row.loaded_preference || row.original_preference;
  return !baseline || row.display_order !== baseline.display_order
    || row.is_hidden !== baseline.is_hidden || row.is_pinned !== baseline.is_pinned
    || row.is_favorite !== baseline.is_favorite;
}

function preserveChatModelRow(row: ChatModelConfigRow, hiddenKeys: ReadonlySet<string>): boolean {
  return isModelBlocked(row) || (hiddenKeys.has(row.preference_key) && !isChatModelRowDirty(row));
}

function reindexChatModelRows(rows: ChatModelConfigRow[], preservedKeys: ReadonlySet<string> = new Set()): ChatModelConfigRow[] {
  return rows.map((row, index) => preserveChatModelRow(row, preservedKeys) ? row : {
    ...row, display_order: row.preference_key === "mixture" ? 0 : (index + 1) * 10,
  });
}

export function buildChatModelPreferencePayload(rows: ChatModelConfigRow[], preservedKeys: ReadonlySet<string> = new Set()): ChatModelPreference[] {
  return rows.map((row, index) => preserveChatModelRow(row, preservedKeys) && row.original_preference
    ? { ...row.original_preference }
    : chatPreferencePayload({ ...row, display_order: isModelBlocked(row) ? row.display_order
      : row.preference_key === "mixture" ? 0 : (index + 1) * 10 }));
}

// Indices always refer to the full source list; fixed rows stay in their slots.
function movableTarget<T>(rows: T[], index: number, dir: -1 | 1, fixed: (row: T) => boolean): number | null {
  if (!rows[index] || fixed(rows[index])) return null;
  for (let target = index + dir; target >= 0 && target < rows.length; target += dir) {
    if (!fixed(rows[target])) return target;
  }
  return null;
}

export function chatModelMoveTarget(rows: ChatModelConfigRow[], index: number, dir: -1 | 1, preservedKeys: ReadonlySet<string> = new Set()): number | null {
  return movableTarget(rows, index, dir, (row) => row.preference_key === "mixture" || isModelBlocked(row) || preservedKeys.has(row.preference_key));
}

export function moveChatModelRows(rows: ChatModelConfigRow[], index: number, dir: -1 | 1, preservedKeys: ReadonlySet<string> = new Set()): ChatModelConfigRow[] {
  const target = chatModelMoveTarget(rows, index, dir, preservedKeys);
  if (target === null) return rows;
  const next = [...rows];
  [next[index], next[target]] = [next[target], next[index]];
  return reindexChatModelRows(next, preservedKeys);
}

export function toggleChatModelFlag(rows: ChatModelConfigRow[], key: string, field: "is_hidden" | "is_favorite" | "is_pinned", preservedKeys: ReadonlySet<string> = new Set()): ChatModelConfigRow[] {
  const row = rows.find((item) => item.preference_key === key);
  if (!row || isModelBlocked(row) || preservedKeys.has(key)) return rows;
  return normalizeChatModelRows(rows.map((item) => item.preference_key === key ? { ...item, [field]: !item[field] } : item), preservedKeys);
}

export function visibleChatModelRows(rows: ChatModelConfigRow[], query: string, limit: number, excludedKeys: ReadonlySet<string> = new Set()) {
  const q = query.trim().toLowerCase();
  const withIndex = rows.map((item, index) => ({ item, index })).filter(({ item }) => !excludedKeys.has(item.preference_key));
  const matched = q ? withIndex.filter(({ item }) =>
    `${item.display_name} ${item.provider} ${item.preference_key}`.toLowerCase().includes(q)) : withIndex;
  return { matched, shown: matched.slice(0, limit) };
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
