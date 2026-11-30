import { registryModelList, type RegistryOrderModel } from "@/lib/modelRegistryOrder";

// Single source of truth: providers whose model cards are collapsed by default.
export const DEFAULT_HIDDEN_PROVIDERS: readonly string[] = ["openrouter"];

export function isDefaultHiddenProvider(provider: string): boolean {
  return DEFAULT_HIDDEN_PROVIDERS.includes(provider.toLowerCase());
}

export function providerModelList<T extends RegistryOrderModel>(
  provider: string, models: readonly T[], showUnavailable = false, showHidden = false,
) {
  if (isDefaultHiddenProvider(provider) && !showHidden) {
    return { unavailableCount: 0, hiddenCount: models.length, models: [] as T[] };
  }
  return { ...registryModelList(models, showUnavailable), hiddenCount: 0 };
}
