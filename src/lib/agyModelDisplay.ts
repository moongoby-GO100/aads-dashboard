const strength = /-(low|medium|high|xhigh|max)$/i;
const strengthLabel = /\s*\((?:low|medium|high|xhigh|max)\)|\s+(?:low|medium|high|xhigh|max)(?=\s*\(|\)|$)/gi;

export function agyFamilyId(provider: string | undefined, modelId: string): string | null {
  if (provider !== "antigravity" || !strength.test(modelId)) return null;
  return modelId.replace(strength, "");
}

export function agyDisplayName(provider: string | undefined, modelId: string, name?: string | null): string {
  const label = name?.trim() || modelId;
  if (provider !== "antigravity") return label;
  const family = agyFamilyId(provider, modelId);
  const clean = (label === modelId ? family || modelId : label.replace(strengthLabel, "")).trim();
  return /Antigravity/i.test(clean) ? clean : `${clean} (Antigravity CLI)`;
}

export function groupAgyModels<T>(rows: readonly T[], describe: (row: T) => {
  provider?: string;
  modelId: string;
  selected?: boolean;
}): T[] {
  const grouped: T[] = [];
  const byFamily = new Map<string, number>();
  for (const row of rows) {
    const { provider, modelId, selected } = describe(row);
    const family = agyFamilyId(provider, modelId);
    const index = family ? byFamily.get(family) : undefined;
    if (index === undefined) {
      if (family) byFamily.set(family, grouped.length);
      grouped.push(row);
    } else if (selected) {
      grouped[index] = row;
    }
  }
  return grouped;
}
