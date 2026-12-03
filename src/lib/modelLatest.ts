/** Server-owned latest classification; absent metadata keeps the legacy list. */
export interface ModelLatestMetadata {
  family?: string | null;
  is_latest?: boolean;
  listing_class?: "chat" | "non_chat" | "snapshot" | "alias" | "special";
}

export interface LatestModelRow extends ModelLatestMetadata {
  model_id?: string;
  provider?: string;
  preference_key?: string;
  is_pinned?: boolean;
  is_favorite?: boolean;
}

export interface LatestModelOptions {
  showPrevious?: boolean;
  currentModels?: readonly string[];
  preferences?: readonly LatestModelRow[];
}

export function latestModelKey(row: LatestModelRow): string {
  return row.preference_key || `${(row.provider || "legacy").trim().toLowerCase()}:${row.model_id}`;
}

export function filterLatestModels<T extends LatestModelRow>(rows: T[], options: LatestModelOptions = {}) {
  const registryRows = rows.filter((row) => row.model_id !== "mixture" && row.model_id !== "auto");
  const hasMetadata = registryRows.length > 0 && registryRows.every((row) => typeof row.is_latest === "boolean");
  const counts = new Map<string | undefined, number>();
  for (const row of registryRows) counts.set(row.model_id, (counts.get(row.model_id) || 0) + 1);
  const prefs = new Map((options.preferences || []).map((pref) => [latestModelKey(pref), pref]));
  const current = new Set(options.currentModels || []);
  const hiddenKeys = new Set<string>();
  const visible = !hasMetadata || options.showPrevious ? rows : rows.filter((row) => {
    const key = latestModelKey(row);
    const pref = prefs.get(key) || (counts.get(row.model_id) === 1
      ? options.preferences?.find((item) => item.model_id === row.model_id && !item.provider && !item.preference_key)
      : undefined);
    const keep = row.model_id === "mixture" || row.model_id === "auto" || row.is_latest === true
      || (pref?.is_pinned ?? row.is_pinned) === true || (pref?.is_favorite ?? row.is_favorite) === true
      || current.has(key) || current.has(row.model_id || "");
    if (!keep) hiddenKeys.add(key);
    return keep;
  });
  return { visible, hiddenKeys, hiddenCount: hiddenKeys.size };
}
