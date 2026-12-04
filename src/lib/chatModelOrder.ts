export const MAX_MY_CHAT_MODELS = 10;
const NEW_MODEL_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface ChatModelDates {
  release_date?: string | null;
  first_seen_at?: string | null;
  last_verified_at?: string | null;
}

interface ChatModelOrderEntry extends ChatModelDates {
  model_id: string;
  provider: string;
  display_name: string;
  display_order?: number;
  is_pinned?: boolean;
  is_favorite?: boolean;
  is_hidden?: boolean;
}

export function isAutomaticChatModel(modelId: string): boolean {
  return modelId === "mixture" || modelId === "auto";
}

export function isChatModelSelectable(model: {
  model_id?: string;
  is_active?: boolean;
  is_selectable?: boolean;
  is_executable?: boolean;
  status?: string | null;
  listing_class?: string;
  metadata?: Record<string, unknown> | string | null;
}): boolean {
  const metadata = typeof model.metadata === "object" ? model.metadata : undefined;
  return Boolean(model.model_id?.trim()) && model.is_active !== false && model.is_selectable !== false
    && model.is_executable !== false && model.status !== "detected_unavailable"
    && model.listing_class !== "alias" && !metadata?.alias_of && metadata?.model_source !== "accepted_alias";
}

function timestamp(value?: string | null): number | undefined {
  const parsed = value ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function isNewChatModel(model: ChatModelDates, now: number): boolean {
  return [model.first_seen_at, model.last_verified_at].some((value) => {
    const date = timestamp(value);
    return date !== undefined && date <= now && now - date <= NEW_MODEL_AGE_MS;
  });
}

/** Keep the stored order for My List and group the remaining entries by provider. */
export function orderChatModels<T>(models: readonly T[], describe: (model: T) => ChatModelOrderEntry) {
  const entries = models.map((model) => ({ model, row: describe(model) }));
  const automatic = entries.filter(({ row }) => isAutomaticChatModel(row.model_id));
  const regular = entries.filter(({ row }) => !isAutomaticChatModel(row.model_id));
  const saved = regular.filter(({ row }) => !row.is_hidden && (row.is_pinned || row.is_favorite))
    .sort((a, b) => (a.row.display_order ?? Number.MAX_SAFE_INTEGER) - (b.row.display_order ?? Number.MAX_SAFE_INTEGER)
      || a.row.provider.localeCompare(b.row.provider) || a.row.model_id.localeCompare(b.row.model_id));
  const mine = saved.slice(0, MAX_MY_CHAT_MODELS);
  const mineEntries = new Set(mine);
  const others = regular.filter((entry) => !mineEntries.has(entry)).map((entry) => ({
    ...entry,
    date: timestamp(entry.row.release_date) ?? timestamp(entry.row.first_seen_at) ?? -Infinity,
  })).sort((a, b) => a.row.provider.localeCompare(b.row.provider)
    || (a.date === b.date ? 0 : b.date - a.date) || a.row.display_name.localeCompare(b.row.display_name)
    || a.row.model_id.localeCompare(b.row.model_id));
  return {
    automatic: automatic.map(({ model }) => model),
    mine: mine.map(({ model }) => model),
    others: others.map(({ model }) => model),
    overflowCount: saved.length - mine.length,
  };
}

export function groupChatModelsByProvider<T extends { provider: string }>(models: readonly T[]) {
  const groups = new Map<string, T[]>();
  for (const model of models) {
    const group = groups.get(model.provider);
    if (group) group.push(model);
    else groups.set(model.provider, [model]);
  }
  return Array.from(groups.entries());
}

const PROVIDER_LABELS: Record<string, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  codex: "Codex CLI (GPT)",
  google: "Google",
  gemini: "Gemini",
  groq: "Groq",
  deepseek: "DeepSeek",
  openrouter: "OpenRouter",
  alibaba: "Alibaba/Qwen",
  qwen: "Qwen",
  kimi: "Kimi (Moonshot)",
  minimax: "MiniMax",
};

export function chatModelProviderLabel(provider: string): string {
  return Object.hasOwn(PROVIDER_LABELS, provider) ? PROVIDER_LABELS[provider] : provider;
}
