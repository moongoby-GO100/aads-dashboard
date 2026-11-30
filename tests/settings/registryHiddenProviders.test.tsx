import { describe, expect, it } from "vitest";
import { DEFAULT_HIDDEN_PROVIDERS, providerModelList } from "../../src/lib/registryHiddenProviders";

const m = (id: string) => ({ model_id: id, is_executable: true, is_active: true });
const rows = [m("a/x"), m("b/y"), m("c/z")];

describe("default hidden providers", () => {
  it("hides openrouter by default with matching count", () => {
    expect(DEFAULT_HIDDEN_PROVIDERS).toContain("openrouter");
    const r = providerModelList("openrouter", rows);
    expect(r.models).toEqual([]);
    expect(r.hiddenCount).toBe(3);
  });
  it("shows openrouter models when toggled", () => {
    const r = providerModelList("openrouter", rows, false, true);
    expect(r.models).toHaveLength(3);
    expect(r.hiddenCount).toBe(0);
  });
  it("does not affect other providers", () => {
    const r = providerModelList("anthropic", rows);
    expect(r.models).toHaveLength(3);
    expect(r.hiddenCount).toBe(0);
  });
});
