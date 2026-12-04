import { describe, expect, it } from "vitest";
import { applyPreferences } from "../../src/components/chat/ModelSelector";
import {
  groupChatModelsByProvider, isNewChatModel, MAX_MY_CHAT_MODELS, orderChatModels,
} from "../../src/lib/chatModelOrder";
import {
  buildChatModelEditSession, buildChatModelPreferencePayload, moveChatModelRows,
  setChatModelInMyList, toggleChatModelHidden, type ChatModelPreference, type LlmRegistryModel,
} from "../../src/lib/modelAvailability";
import { buildLatestRegistryOptions } from "../../src/lib/modelRegistry";

const model = (model_id: string, extra: Partial<LlmRegistryModel> = {}): LlmRegistryModel => ({
  model_id, provider: "anthropic", display_name: model_id, is_active: true, is_executable: true, is_selectable: true, ...extra,
});
const pref = (model_id: string, extra: Partial<ChatModelPreference> = {}): ChatModelPreference => ({
  model_id, provider: "anthropic", preference_key: `anthropic:${model_id}`, display_order: 50,
  is_pinned: false, is_favorite: false, is_hidden: false, ...extra,
});
const ids = (rows: { model_id: string }[]) => rows.map((row) => row.model_id);
const arrange = (rows: ReturnType<typeof buildChatModelEditSession>["rows"]) => orderChatModels(rows, (row) => row);

describe("shared chat model ordering", () => {
  it("places automatic modes first, uses the saved order across both legacy flags, then groups by provider and date", () => {
    const rows = buildChatModelEditSession([
      model("favorite", { provider: "openai" }), model("pinned"),
      model("release", { release_date: "2026-11-23", first_seen_at: "2026-12-03T00:00:00Z" }),
      model("seen", { first_seen_at: "2026-11-28T00:00:00Z" }),
      model("undated-z", { display_name: "Z" }), model("undated-a", { display_name: "A", release_date: null }),
      model("openai-new", { provider: "openai", release_date: "2026-12-01" }),
    ], [
      pref("pinned", { is_pinned: true, display_order: 30 }),
      pref("favorite", { provider: "openai", preference_key: "openai:favorite", is_favorite: true, display_order: 9 }),
      pref("undated-z", { display_order: 1 }),
    ]).rows;
    const ordered = arrange(rows);
    expect(ids(ordered.automatic)).toEqual(["mixture"]);
    expect(ids(ordered.mine)).toEqual(["favorite", "pinned"]);
    expect(groupChatModelsByProvider(ordered.others).map(([provider, entries]) => [provider, ids(entries)]))
      .toEqual([["anthropic", ["seen", "release", "undated-a", "undated-z"]], ["openai", ["openai-new"]]]);
  });

  it("keeps valid release dates ahead of the first-seen fallback and tolerates missing fields in registry options", () => {
    const options = buildLatestRegistryOptions([
      model("older", { first_seen_at: "2026-11-12T00:00:00Z" }),
      model("newer", { release_date: "2026-11-13", first_seen_at: null, last_verified_at: "2026-12-01T00:00:00Z" }),
      model("legacy"),
    ]).visible;
    const ordered = orderChatModels(options, (row) => ({ ...row, display_name: row.label }));
    expect(ids(ordered.others)).toEqual(["newer", "older", "legacy"]);
    expect(ordered.others[0].last_verified_at).toBe("2026-12-01T00:00:00Z");
    const modes = orderChatModels([
      { model_id: "other", provider: "anthropic", display_name: "Other" },
      { model_id: "auto", provider: "auto", display_name: "Auto" },
    ], (row) => row);
    expect(ids(modes.automatic)).toEqual(["auto"]);
  });

  it("uses the seven-day boundary for either timestamp and ignores invalid, future and missing values", () => {
    const now = Date.parse("2026-12-04T00:00:00Z");
    expect(isNewChatModel({ first_seen_at: "2026-11-27T00:00:00Z" }, now)).toBe(true);
    expect(isNewChatModel({ first_seen_at: "2026-11-26T23:59:59Z", last_verified_at: "2026-12-03T00:00:00Z" }, now)).toBe(true);
    expect(isNewChatModel({ first_seen_at: "2026-11-26T23:59:59Z" }, now)).toBe(false);
    expect(isNewChatModel({ release_date: "2026-12-03", first_seen_at: "invalid", last_verified_at: "2026-12-04T00:00:01Z" }, now)).toBe(false);
    expect(isNewChatModel({ first_seen_at: null, last_verified_at: null }, now)).toBe(false);
    expect(isNewChatModel({}, now)).toBe(false);
  });

  it("retains provider-qualified selector values after filtering a duplicate row", () => {
    const { visible } = buildLatestRegistryOptions([
      model("same", { is_latest: false }),
      model("same", { provider: "openai", is_latest: true }),
    ]);
    expect(visible.map((option) => option.value)).toEqual(["openai:same"]);
  });

  it("keeps executable registry rows regardless of the selectability flag", () => {
    const { visible } = buildLatestRegistryOptions([
      model("executable", { is_selectable: false }),
      model("not-executable", { is_executable: false }),
      model("inactive", { is_active: false }),
      model("alias", { metadata: { alias_of: "executable" } }),
    ]);
    expect(ids(visible)).toEqual(["executable"]);
  });

  it.each([null, []] as const)("returns the original options without preferences (%j)", (preferences) => {
    const { visible } = buildLatestRegistryOptions([
      model("z-first", { is_pinned: true }), model("a-second"), model("mixture"),
    ]);
    expect(applyPreferences(visible, preferences, "mixture")).toBe(visible);
    expect(ids(visible)).toEqual(["z-first", "a-second", "mixture"]);
  });

  it.each(["old", "anthropic:old"])("keeps the current hidden model %s after both visibility steps", (currentValue) => {
    const preferences = [pref("old", { is_hidden: true }), pref("hidden", { is_hidden: true })];
    const { visible } = buildLatestRegistryOptions([
      model("old", { is_latest: false }), model("hidden", { is_latest: true }),
      model("latest", { is_latest: true }),
    ], { currentModels: [currentValue], preferences });
    expect(ids(applyPreferences(visible, preferences, currentValue))).toEqual(["old", "latest"]);
  });

  it("returns the original model objects even when the ordering metadata is a copy", () => {
    const auto = { model_id: "auto", provider: "auto", display_name: "Auto" };
    const saved = { model_id: "saved", provider: "openai", display_name: "Saved", is_pinned: true };
    const other = { model_id: "other", provider: "anthropic", display_name: "Other" };
    const { automatic, mine, others } = orderChatModels([other, saved, auto], (row) => ({ ...row }));
    expect(automatic[0]).toBe(auto);
    expect(mine[0]).toBe(saved);
    expect(others[0]).toBe(other);
  });
});

describe("My List editing and saving", () => {
  it("preserves an older pinned overflow model exactly when previous models are off", () => {
    const latest = Array.from({ length: MAX_MY_CHAT_MODELS }, (_, i) => model(`latest-${i}`, { is_latest: true }));
    const old = model("old", { is_latest: false });
    const catalog = model("catalog", { is_latest: true });
    const original = pref("old", { display_order: 317, is_pinned: true, is_favorite: true });
    const session = buildChatModelEditSession([...latest, old, catalog], [
      ...latest.map((row, i) => pref(row.model_id, { display_order: i + 1, is_pinned: true })),
      original,
    ]);
    const loadedOld = session.rows.find((row) => row.model_id === "old");
    expect(session.hiddenKeys.has("anthropic:old")).toBe(true);
    expect(loadedOld?.original_preference).toEqual(original);

    const removed = setChatModelInMyList(session.rows, "anthropic:latest-0", false, session.hiddenKeys);
    const added = setChatModelInMyList(removed, "anthropic:catalog", true, session.hiddenKeys);
    const payload = buildChatModelPreferencePayload(added, session.hiddenKeys);
    expect(payload.find((row) => row.model_id === "old")).toEqual(loadedOld?.original_preference);
    expect(payload.find((row) => row.model_id === "catalog")).toMatchObject({ display_order: 100, is_pinned: true });
    expect(payload.find((row) => row.model_id === "latest-0")).toMatchObject({ display_order: 1000, is_pinned: false });
    expect(buildChatModelPreferencePayload(added).find((row) => row.model_id === "old"))
      .toMatchObject({ display_order: 1010, is_pinned: false, is_favorite: false });
  });

  it("rejects an eleventh addition and allows a replacement after removing or hiding a member", () => {
    const models = Array.from({ length: MAX_MY_CHAT_MODELS + 2 }, (_, index) => model(`m${index}`));
    const session = buildChatModelEditSession(models, []);
    const full = models.slice(0, MAX_MY_CHAT_MODELS).reduce((rows, entry) =>
      setChatModelInMyList(rows, `anthropic:${entry.model_id}`, true), session.rows);
    expect(ids(arrange(full).mine)).toEqual(ids(models).slice(0, 10));
    expect(setChatModelInMyList(full, "anthropic:m10", true)).toBe(full);
    const removed = setChatModelInMyList(full, "anthropic:m2", false);
    const replaced = setChatModelInMyList(removed, "anthropic:m10", true);
    expect(ids(arrange(replaced).mine).at(-1)).toBe("m10");
    const hidden = toggleChatModelHidden(replaced, "anthropic:m3");
    expect(setChatModelInMyList(hidden, "anthropic:m3", true)).toBe(hidden);
    const restored = toggleChatModelHidden(hidden, "anthropic:m3");
    expect(arrange(restored).mine).toHaveLength(9);
    expect(arrange(restored).others.find((row) => row.model_id === "m3")?.is_hidden).toBe(false);
  });

  it("loads the first ten stored memberships and supports drag insertion between non-adjacent rows", () => {
    const models = Array.from({ length: 12 }, (_, index) => model(`m${index}`));
    const session = buildChatModelEditSession(models, models.map(({ model_id }, index) =>
      pref(model_id, { is_favorite: true, display_order: index * 13 })));
    expect(session.overflowCount).toBe(2);
    expect(ids(arrange(session.rows).others)).toEqual(["m10", "m11"]);
    const moved = moveChatModelRows(session.rows, "anthropic:m0", "anthropic:m3");
    expect(ids(arrange(moved).mine).slice(0, 5)).toEqual(["m1", "m2", "m3", "m0", "m4"]);
    expect(ids(arrange(moveChatModelRows(moved, "anthropic:m0", "anthropic:m1")).mine).slice(0, 5))
      .toEqual(["m0", "m1", "m2", "m3", "m4"]);
  });

  it("saves only selectable registry keys, renumbers both ranges and leaves the blocked badge row read-only", () => {
    const models = [
      model("favorite"), model("normal"), model("same", { provider: "openai" }),
      model("same", { is_active: false }), model("inactive", { is_active: false }),
      model("unselectable", { is_selectable: false }), model("non-executable", { is_executable: false }),
      model("alias", { metadata: { alias_of: "favorite" } }),
      model("blocked", { status: "detected_unavailable", is_active: false, is_selectable: false }),
    ];
    const session = buildChatModelEditSession(models, [
      pref("favorite", { is_favorite: true }), pref("same", { is_pinned: true }), pref("inactive"),
      pref("unselectable"), pref("non-executable"), pref("alias"), pref("blocked"), pref("missing"),
    ]);
    const payload = buildChatModelPreferencePayload(session.rows);
    expect(payload.map((row) => [row.preference_key, row.display_order])).toEqual([
      ["mixture", 0], ["anthropic:favorite", 10], ["anthropic:normal", 1000], ["openai:same", 1010],
    ]);
    expect(payload[1]).toMatchObject({ is_pinned: true, is_favorite: true });
    expect(payload[3]).toMatchObject({ is_pinned: false, is_favorite: false });
    expect(session.rows.find((row) => row.model_id === "blocked")?.status).toBe("detected_unavailable");
    expect(ids(buildLatestRegistryOptions(models).visible)).toEqual(["favorite", "normal", "same", "unselectable"]);
  });
});
