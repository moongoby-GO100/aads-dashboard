import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ModelLatestToggle from "../../src/components/ModelLatestToggle";
import { ChatModelOrderRow } from "../../src/components/settings/ChatModelOrderPanel";
import { filterLatestModels } from "../../src/lib/modelLatest";
import { buildLatestRegistryOptions } from "../../src/lib/modelRegistry";
import {
  buildChatModelConfigs, buildChatModelEditSession, buildChatModelPreferencePayload, chatModelMoveTarget,
  moveChatModelRows, normalizeChatModelRows, toggleChatModelFlag, visibleChatModelRows,
  type ChatModelPreference, type LlmRegistryModel,
} from "../../src/lib/modelAvailability";

const models: LlmRegistryModel[] = [
  { provider: "anthropic", model_id: "latest", display_name: "최신 모델", family: "claude", is_latest: true, listing_class: "chat" },
  { provider: "anthropic", model_id: "old", display_name: "이전 모델", family: "claude", is_latest: false, listing_class: "snapshot" },
  { provider: "anthropic", model_id: "other", display_name: "다른 최신 모델", is_latest: true },
];
const preference = (id: string, order: number, extra: Partial<ChatModelPreference> = {}): ChatModelPreference => ({
  preference_key: `anthropic:${id}`, provider: "anthropic", model_id: id,
  display_order: order, is_hidden: false, is_pinned: false, is_favorite: false, ...extra,
});
const ids = (rows: { model_id?: string }[]) => rows.map((row) => row.model_id);
const noop = () => {};

function markup(rows: ReturnType<typeof buildChatModelConfigs>, showPrevious = false,
  sessionHiddenKeys: ReadonlySet<string> = filterLatestModels(rows).hiddenKeys) {
  const hiddenKeys = showPrevious ? new Set<string>() : sessionHiddenKeys;
  return renderToStaticMarkup(<>
    <ModelLatestToggle showPrevious={showPrevious} hiddenCount={hiddenKeys.size} onChange={noop} />
    {visibleChatModelRows(rows, "", 20, hiddenKeys).shown.map(({ item, index }) => (
      <ChatModelOrderRow key={item.preference_key} item={item} index={index} rows={rows}
        preservedKeys={hiddenKeys} onMove={noop} onToggle={noop} />
    ))}
  </>);
}

describe("(a) latest-only is the default", () => {
  it("hides previous rows, keeps mixture and renders the unchecked toggle and count", () => {
    const rows = buildChatModelConfigs(models, []);
    const before = structuredClone(rows);
    const latest = filterLatestModels(rows);
    expect(ids(latest.visible)).toEqual(["mixture", "latest", "other"]);
    expect(latest.hiddenCount).toBe(1);
    expect([...latest.hiddenKeys]).toEqual(["anthropic:old"]);
    const html = markup(rows);
    expect(html).toContain("이전 모델 보기");
    expect(html).toContain("이전 모델 1개 숨김");
    expect(html).not.toContain('checked=""');
    expect(html).toContain("최신 모델");
    expect(html).not.toContain("anthropic:old");
    expect(rows).toEqual(before);
  });
});

describe("(b) previous models explicitly kept by the user", () => {
  it.each(["is_pinned", "is_favorite"] as const)("keeps %s from preferences in settings and registry options", (flag) => {
    const preferences = [preference("old", 137, { [flag]: true })];
    expect(ids(filterLatestModels(buildChatModelConfigs(models, preferences)).visible)).toContain("old");
    const options = buildLatestRegistryOptions(models.map((row) => ({ ...row, is_executable: true })), { preferences });
    expect(ids(options.visible)).toContain("old");
    expect(options.hiddenCount).toBe(0);
  });

  it.each(["old", "anthropic:old"])("keeps the current or saved default model %s", (selected) => {
    const rows = buildChatModelConfigs(models, []);
    expect(filterLatestModels(rows, { currentModels: [selected] }).hiddenCount).toBe(0);
    expect(filterLatestModels([{ model_id: "mixture", is_latest: false }]).visible).toHaveLength(1);
  });

  it("keeps provider-scoped favorites and option values separate when model ids collide", () => {
    const rows = [
      { provider: "anthropic", model_id: "same", is_latest: false, is_executable: true },
      { provider: "codex", model_id: "same", is_latest: true, is_executable: true },
    ];
    const latest = buildLatestRegistryOptions(rows);
    expect(latest.visible.map((row) => row.value)).toEqual(["codex:same"]);
    expect(buildLatestRegistryOptions(rows, { currentModels: ["anthropic:same"] }).visible).toHaveLength(2);
    expect(buildLatestRegistryOptions(rows, { preferences: [preference("same", 10, { is_favorite: true })] }).visible).toHaveLength(2);
    expect(buildLatestRegistryOptions(rows, { preferences: [preference("same", 10, { provider: "codex", preference_key: "codex:same", is_pinned: true })] }).visible).toHaveLength(1);
  });
});

describe("(c) show previous models", () => {
  it("returns the full source list and checked toggle", () => {
    const rows = buildChatModelConfigs(models, []);
    const latest = filterLatestModels(rows, { showPrevious: true });
    expect(latest.visible).toBe(rows);
    expect(latest.hiddenCount).toBe(0);
    const html = markup(rows, true);
    expect(html).toContain('checked=""');
    expect(html).toContain("anthropic:old");
    expect(html).not.toContain("개 숨김");
  });
});

describe("(d) unedited hidden source preferences are preserved on save", () => {
  it.each([false, true])("retains sparse order and all flags (is_hidden=%j) through move, toggle and save", (is_hidden) => {
    const original = preference("old", 137, { is_hidden });
    const blocked = { provider: "anthropic", model_id: "blocked", is_latest: true, status: "detected_unavailable" };
    const blockedPref = preference("blocked", 231, { is_hidden: true });
    const rows = buildChatModelConfigs([...models, blocked], [
      preference("latest", 20), original, preference("other", 190), blockedPref,
    ]);
    const before = structuredClone(rows);
    const latest = filterLatestModels(rows);
    const clicked = visibleChatModelRows(rows, "other", 20, latest.hiddenKeys).shown[0];
    expect(clicked.index).toBe(3);
    expect(chatModelMoveTarget(rows, clicked.index, -1, latest.hiddenKeys)).toBe(1);
    const moved = moveChatModelRows(rows, clicked.index, -1, latest.hiddenKeys);
    expect(ids(moved)).toEqual(["mixture", "other", "old", "latest", "blocked"]);
    expect(moveChatModelRows(rows, 2, -1, latest.hiddenKeys)).toBe(rows);
    const toggled = toggleChatModelFlag(moved, "anthropic:latest", "is_favorite", latest.hiddenKeys);
    const payload = buildChatModelPreferencePayload(normalizeChatModelRows(toggled, latest.hiddenKeys), latest.hiddenKeys);
    expect(payload.find((row) => row.model_id === "old")).toEqual(original);
    expect(payload.find((row) => row.model_id === "blocked")).toEqual(blockedPref);
    expect(payload.find((row) => row.model_id === "latest")?.is_favorite).toBe(true);
    expect(payload).toHaveLength(rows.length);
    expect(payload.every((row) => !("is_latest" in row) && !("original_preference" in row) && !("loaded_preference" in row))).toBe(true);
    expect(rows).toEqual(before);
    // The hidden row was never edited; only other visible rows changed.
    expect(toggleChatModelFlag(rows, "anthropic:old", "is_hidden", latest.hiddenKeys)).toBe(rows);
    expect(buildChatModelPreferencePayload(rows, latest.hiddenKeys).find((row) => row.model_id === "old")).toEqual(original);
  });

  it("preserves registry preference values when there is no separate preference row", () => {
    const rows = buildChatModelConfigs(models.map((row) => row.model_id === "old"
      ? { ...row, display_order: 317, is_hidden: true } : row), []);
    const latest = filterLatestModels(rows);
    expect(buildChatModelPreferencePayload(rows, latest.hiddenKeys).find((row) => row.model_id === "old"))
      .toMatchObject({ display_order: 317, is_hidden: true });
  });
});

describe("(e) legacy response without is_latest", () => {
  it("keeps the full list, existing save numbering and no hidden count", () => {
    const legacy = models.map(({ is_latest: _latest, ...row }) => row);
    const rows = buildChatModelConfigs(legacy, [preference("old", 137)]);
    expect(filterLatestModels(rows).visible).toBe(rows);
    expect(markup(rows)).toContain("anthropic:old");
    expect(markup(rows)).not.toContain("개 숨김");
    expect(buildChatModelPreferencePayload(rows).map((row) => row.display_order)).toEqual([0, 20, 30, 40]);
    expect(buildLatestRegistryOptions(legacy.map((row) => ({ ...row, is_executable: true }))).visible).toHaveLength(3);
  });

  it("fails open for mixed old/new metadata and empty lists", () => {
    const mixed = [...models, { provider: "legacy", model_id: "unknown" }];
    expect(filterLatestModels(mixed).visible).toBe(mixed);
    expect(filterLatestModels([]).hiddenCount).toBe(0);
  });
});

describe("(f) unpin a previous model", () => {
  it("keeps the row visible for the edit session and saves is_pinned=false", () => {
    const session = buildChatModelEditSession(models, [preference("old", 137, { is_pinned: true })]);
    const edited = toggleChatModelFlag(session.rows, "anthropic:old", "is_pinned", session.hiddenKeys);
    expect(visibleChatModelRows(edited, "", 20, session.hiddenKeys).shown.map(({ item }) => item.model_id)).toContain("old");
    expect(markup(edited, false, session.hiddenKeys)).toContain("anthropic:old");
    expect(edited.find((row) => row.model_id === "old")?.original_preference?.is_pinned).toBe(true);
    const payload = buildChatModelPreferencePayload(edited, session.hiddenKeys);
    expect(payload.find((row) => row.model_id === "old")?.is_pinned).toBe(false);
    // Only the new server response starts a new visibility session.
    expect(buildChatModelEditSession(models, payload).hiddenKeys.has("anthropic:old")).toBe(true);
  });
});

describe("(g) unfavorite a previous model", () => {
  it("keeps the row visible for the edit session and saves is_favorite=false", () => {
    const session = buildChatModelEditSession(models, [preference("old", 137, { is_favorite: true })]);
    const edited = toggleChatModelFlag(session.rows, "anthropic:old", "is_favorite", session.hiddenKeys);
    expect(visibleChatModelRows(edited, "", 20, session.hiddenKeys).shown.map(({ item }) => item.model_id)).toContain("old");
    expect(markup(edited, false, session.hiddenKeys)).toContain("anthropic:old");
    expect(edited.find((row) => row.model_id === "old")?.original_preference?.is_favorite).toBe(true);
    const payload = buildChatModelPreferencePayload(edited, session.hiddenKeys);
    expect(payload.find((row) => row.model_id === "old")?.is_favorite).toBe(false);
    expect(buildChatModelEditSession(models, payload).hiddenKeys.has("anthropic:old")).toBe(true);
  });
});

describe("(h) edit previous model visibility before hiding previous models", () => {
  it.each([false, true])("saves edited is_hidden after toggling previous models off (original=%j)", (is_hidden) => {
    const session = buildChatModelEditSession(models, [preference("old", 137, { is_hidden })]);
    expect(markup(session.rows, true, session.hiddenKeys)).toContain("anthropic:old");
    const edited = toggleChatModelFlag(session.rows, "anthropic:old", "is_hidden");
    expect(markup(edited, false, session.hiddenKeys)).not.toContain("anthropic:old");
    const payload = buildChatModelPreferencePayload(edited, session.hiddenKeys);
    expect(payload.find((row) => row.model_id === "old")).toMatchObject({
      is_hidden: !is_hidden, display_order: (edited.findIndex((row) => row.model_id === "old") + 1) * 10,
    });
  });

  it("keeps the snapshot fixed when a newly pinned previous model is hidden again", () => {
    const session = buildChatModelEditSession(models, []);
    const edited = toggleChatModelFlag(session.rows, "anthropic:old", "is_pinned");
    expect(markup(edited, false, session.hiddenKeys)).not.toContain("anthropic:old");
    const payload = buildChatModelPreferencePayload(edited, session.hiddenKeys);
    expect(payload.find((row) => row.model_id === "old")?.is_pinned).toBe(true);
    expect(buildChatModelEditSession(models, payload).hiddenKeys.has("anthropic:old")).toBe(false);
  });
});

describe("(i) reorder previous models before hiding them", () => {
  it.each([-1, 1] as const)("saves full-array numbering after moving a previous model %j", (direction) => {
    const session = buildChatModelEditSession(models, [
      preference("latest", 20), preference("old", 137), preference("other", 190),
    ]);
    const edited = moveChatModelRows(session.rows, 2, direction);
    expect(ids(edited)).toEqual(direction === -1
      ? ["mixture", "old", "latest", "other"] : ["mixture", "latest", "other", "old"]);
    expect(markup(edited, false, session.hiddenKeys)).not.toContain("anthropic:old");
    const payload = buildChatModelPreferencePayload(edited, session.hiddenKeys);
    expect(ids(payload)).toEqual(ids(edited));
    expect(payload.map((row) => row.display_order)).toEqual([0, 20, 30, 40]);
    expect(payload.find((row) => row.model_id === "old")?.display_order).toBe(direction === -1 ? 20 : 40);
    expect(session.rows.find((row) => row.model_id === "old")?.original_preference?.display_order).toBe(137);
  });
});

describe("(j) preserve unedited hidden rows exactly", () => {
  it.each([false, true])("does not mistake load-time order normalization for an edit (is_hidden=%j)", (is_hidden) => {
    const original = preference("old", 137, { is_hidden });
    const session = buildChatModelEditSession(models, [preference("latest", 20), original, preference("other", 190)]);
    expect(session.rows[2].display_order).toBe(30);
    const edited = toggleChatModelFlag(session.rows, "anthropic:latest", "is_hidden", session.hiddenKeys);
    const moved = moveChatModelRows(edited, 3, -1, session.hiddenKeys);
    expect(buildChatModelPreferencePayload(moved, session.hiddenKeys).find((row) => row.model_id === "old")).toEqual(original);
  });

  it("restores exact preservation when a draft flag is changed back to its loaded value", () => {
    const original = preference("old", 137, { is_hidden: true });
    const session = buildChatModelEditSession(models, [original]);
    const changed = toggleChatModelFlag(session.rows, "anthropic:old", "is_hidden");
    const reverted = toggleChatModelFlag(changed, "anthropic:old", "is_hidden");
    expect(buildChatModelPreferencePayload(reverted, session.hiddenKeys).find((row) => row.model_id === "old")).toEqual(original);
  });

  it("keeps the server-selected previous model visible across edits", () => {
    const session = buildChatModelEditSession(models, [], ["anthropic:old"]);
    const edited = toggleChatModelFlag(session.rows, "anthropic:old", "is_hidden", session.hiddenKeys);
    expect(markup(edited, false, session.hiddenKeys)).toContain("anthropic:old");
    expect(buildChatModelPreferencePayload(edited, session.hiddenKeys).find((row) => row.model_id === "old")?.is_hidden).toBe(true);
  });
});
