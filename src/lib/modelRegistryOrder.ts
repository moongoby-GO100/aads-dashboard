export interface RegistryOrderModel {
  model_id: string;
  tier?: string | null;
  release_date?: string | null;
  first_seen_at?: string | null;
  is_executable?: boolean;
  is_active?: boolean;
}

// PM production llm_models measurement, 2026-11-30: tier is S/A/B/C or NULL.
// family is a provider-level value, not a grade. Unknown tiers use the NULL policy.
export const MODEL_GRADE_RULES = {
  tiers: { S: 4, A: 3, B: 2, C: 1 } as Record<string, number>,
  lightweight: /(?:^|[-_.\s])(mini|nano|lite|haiku|flash|luna)(?=$|[-_.\s])/i,
  flagship: /(?:^|[-_.\s])(opus|astra|pro)(?=$|[-_.\s])/i,
  lightweightScore: 2,
  flagshipScore: 4,
  defaultScore: 3,
};

export function modelGrade(model: RegistryOrderModel): number {
  const rules = MODEL_GRADE_RULES;
  if (model.tier && Object.hasOwn(rules.tiers, model.tier)) return rules.tiers[model.tier];
  if (rules.lightweight.test(model.model_id)) return rules.lightweightScore;
  return rules.flagship.test(model.model_id) ? rules.flagshipScore : rules.defaultScore;
}

const EFFORT = { low: 1, medium: 2, high: 3, xhigh: 4 };
function baseId(model: RegistryOrderModel): string {
  return model.model_id.replace(/-(xhigh|high|medium|low)$/, "");
}
function effort(model: RegistryOrderModel): number {
  const suffix = model.model_id.match(/-(xhigh|high|medium|low)$/)?.[1];
  return suffix ? EFFORT[suffix as keyof typeof EFFORT] : 0;
}
function timestamp(value?: string | null): number {
  const parsed = Date.parse(value || "");
  return Number.isFinite(parsed) ? parsed : 0;
}
function recency(model: RegistryOrderModel): number {
  return timestamp(model.release_date) || timestamp(model.first_seen_at);
}

export function sortRegistryModels<T extends RegistryOrderModel>(models: readonly T[]): T[] {
  const groups = new Map<string, T[]>();
  for (const model of models) {
    const key = `${modelGrade(model)}:${baseId(model)}`;
    const group = groups.get(key) || [];
    group.push(model);
    groups.set(key, group);
  }
  // Rank whole base-model groups by their newest metadata, then keep efforts adjacent.
  return [...groups.values()].sort((a, b) =>
    modelGrade(b[0]) - modelGrade(a[0]) ||
    Math.max(...b.map(recency)) - Math.max(...a.map(recency)) ||
    baseId(a[0]).localeCompare(baseId(b[0]))
  ).flatMap(group => group.sort((a, b) => effort(b) - effort(a) ||
    recency(b) - recency(a) || a.model_id.localeCompare(b.model_id)));
}

export function registryModelList<T extends RegistryOrderModel>(models: readonly T[], showUnavailable = false) {
  const available = (model: T) => model.is_executable === true && model.is_active !== false;
  const unavailableCount = models.filter(model => !available(model)).length;
  return { unavailableCount, models: sortRegistryModels(models.filter(model => showUnavailable || available(model))) };
}
