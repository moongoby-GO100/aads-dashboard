import { describe, expect, it } from "vitest";
import { modelGrade, registryModelList, sortRegistryModels, type RegistryOrderModel } from "../../src/lib/modelRegistryOrder";

const model = (model_id: string, tier: string | null = null, extra: Partial<RegistryOrderModel> = {}): RegistryOrderModel => ({ model_id, tier, is_executable: true, ...extra });
const ids = (rows: RegistryOrderModel[]) => sortRegistryModels(rows).map(row => row.model_id);

describe("registry card order", () => {
  it.each([
    [model("gpt-5.5"), model("gpt-5.4-mini", "B")],
    [model("claude-fable-5-2"), model("claude-haiku", "B")],
    [model("claude-opus-5-5", "S"), model("claude-sonnet-5-5", "A")],
  ])("ranks %j before %j", (higher, lower) => {
    expect(ids([lower, higher])).toEqual([higher.model_id, lower.model_id]);
  });

  it("uses measured tiers, lightweight precedence and no speculative promotions", () => {
    for (const [tier, expected] of [["S", 4], ["A", 3], ["B", 2], ["C", 1]] as const) expect(modelGrade(model("opus", tier))).toBe(expected);
    for (const name of ["mini", "nano", "lite", "haiku", "flash-pro", "luna"]) expect(modelGrade(model(`test-${name}`))).toBe(2);
    for (const name of ["fable", "max", "ultra"]) expect(modelGrade(model(name))).toBe(3);
    for (const name of ["opus", "astra", "pro"]) expect(modelGrade(model(name))).toBe(4);
    expect(modelGrade(model("fable", "B"))).toBe(2);
    expect(modelGrade(model("plain", "premium"))).toBe(3);
  });

  it("groups AGY efforts xhigh > high > medium > low before lightweight models", () => {
    expect(ids([
      model("gemini-4-argon-low"), model("gemini-3.8-flash-high"),
      model("gemini-4-argon-medium"), model("gemini-4-argon-high"), model("gemini-4-argon-xhigh"),
    ])).toEqual(["gemini-4-argon-xhigh", "gemini-4-argon-high", "gemini-4-argon-medium", "gemini-4-argon-low", "gemini-3.8-flash-high"]);
  });

  it("uses release date or first seen, then model name without mutating input", () => {
    const rows = [model("z", null, { release_date: "2026-01-01", first_seen_at: "2026-12-01" }), model("b", null, { first_seen_at: "2026-02-01" }), model("a", null, { release_date: "2026-02-01" })];
    expect(ids(rows)).toEqual(["a", "b", "z"]);
    expect(rows[0].model_id).toBe("z");
  });

  it("keeps base groups adjacent even when effort dates differ", () => {
    expect(ids([model("a-low", null, { release_date: "2026-01-01" }), model("b-high", null, { release_date: "2026-02-01" }), model("a-high", null, { release_date: "2026-03-01" })])).toEqual(["a-high", "a-low", "b-high"]);
  });

  it("hides unavailable cards by default and counts exactly the toggle additions", () => {
    const rows = [model("ready"), model("disabled", null, { is_executable: false }), model("unknown", null, { is_executable: undefined }), model("inactive", null, { is_active: false })];
    const visible = registryModelList(rows);
    const expanded = registryModelList(rows, true);
    expect(visible.models.map(row => row.model_id)).toEqual(["ready"]);
    expect(visible.unavailableCount).toBe(3);
    expect(expanded.models.length - visible.models.length).toBe(visible.unavailableCount);
  });
});
