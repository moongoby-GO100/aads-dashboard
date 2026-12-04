import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ModelLatestToggle from "../../src/components/ModelLatestToggle";
import { ChatModelOrderRow } from "../../src/components/settings/ChatModelOrderPanel";
import { orderChatModels } from "../../src/lib/chatModelOrder";
import { filterLatestModels } from "../../src/lib/modelLatest";
import { buildLatestRegistryOptions } from "../../src/lib/modelRegistry";
import {
  buildChatModelConfigs, buildChatModelEditSession, buildChatModelPreferencePayload,
  moveChatModelRows, setChatModelInMyList, toggleChatModelHidden,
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
    {rows.filter((item) => !hiddenKeys.has(item.preference_key)).map((item) => (
      <ChatModelOrderRow key={item.preference_key} item={item} />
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

describe("(d) previous source preferences retain their visibility flags", () => {
  it.each([false, true])("preserves all hidden previous model preferences and renumbers eligible rows (is_hidden=%j)", (is_hidden) => {
    const original = preference("old", 137, { is_hidden });
    const blocked = { provider: "anthropic", model_id: "blocked", is_latest: true, status: "detected_unavailable" };
    const rows = buildChatModelConfigs([...models, blocked], [
      preference("latest", 20, { is_pinned: true }), original,
      preference("other", 190, { is_favorite: true }), preference("blocked", 231, { is_hidden: true }),
    ]);
    const before = structuredClone(rows);
    const moved = moveChatModelRows(rows, "anthropic:other", "anthropic:latest");
    expect(ids(orderChatModels(moved, (row) => row).mine)).toEqual(["other", "latest"]);
    expect(moveChatModelRows(rows, "anthropic:old", "anthropic:latest")).toBe(rows);
    const payload = buildChatModelPreferencePayload(moved, filterLatestModels(rows).hiddenKeys);
    expect(payload.find((row) => row.model_id === "old")).toEqual(original);
    expect(payload.find((row) => row.model_id === "blocked")).toBeUndefined();
    expect(payload.find((row) => row.model_id === "latest")).toMatchObject({ is_pinned: true, is_favorite: true });
    expect(payload.every((row) => !("is_latest" in row) && !("status" in row))).toBe(true);
    expect(rows).toEqual(before);
  });

  it("preserves registry visibility when there is no separate preference row", () => {
    const rows = buildChatModelConfigs(models.map((row) => row.model_id === "old"
      ? { ...row, display_order: 317, is_hidden: true } : row), []);
    expect(buildChatModelPreferencePayload(rows).find((row) => row.model_id === "old"))
      .toMatchObject({ is_hidden: true });
  });
});

describe("(e) legacy response without is_latest", () => {
  it("keeps the full list, normalizes save numbering and has no hidden count", () => {
    const legacy = models.map((row) => ({ ...row, is_latest: undefined }));
    const rows = buildChatModelConfigs(legacy, [preference("old", 137)]);
    expect(filterLatestModels(rows).visible).toBe(rows);
    expect(markup(rows)).toContain("anthropic:old");
    expect(markup(rows)).not.toContain("개 숨김");
    expect(buildChatModelPreferencePayload(rows).map((row) => row.display_order)).toEqual([0, 1000, 1010, 1020]);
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
    const edited = setChatModelInMyList(session.rows, "anthropic:old", false);
    expect(ids(orderChatModels(edited, (row) => row).others)).toContain("old");
    expect(markup(edited, false, session.hiddenKeys)).toContain("anthropic:old");
    expect(session.rows.find((row) => row.model_id === "old")?.is_pinned).toBe(true);
    const payload = buildChatModelPreferencePayload(edited, session.hiddenKeys);
    expect(payload.find((row) => row.model_id === "old")?.is_pinned).toBe(false);
    // Only the new server response starts a new visibility session.
    expect(buildChatModelEditSession(models, payload).hiddenKeys.has("anthropic:old")).toBe(true);
  });
});

describe("(g) unfavorite a previous model", () => {
  it("keeps the row visible for the edit session and saves is_favorite=false", () => {
    const session = buildChatModelEditSession(models, [preference("old", 137, { is_favorite: true })]);
    const edited = setChatModelInMyList(session.rows, "anthropic:old", false);
    expect(ids(orderChatModels(edited, (row) => row).others)).toContain("old");
    expect(markup(edited, false, session.hiddenKeys)).toContain("anthropic:old");
    expect(session.rows.find((row) => row.model_id === "old")?.is_favorite).toBe(true);
    const payload = buildChatModelPreferencePayload(edited, session.hiddenKeys);
    expect(payload.find((row) => row.model_id === "old")?.is_favorite).toBe(false);
    expect(buildChatModelEditSession(models, payload).hiddenKeys.has("anthropic:old")).toBe(true);
  });
});

describe("(h) edit previous model visibility before hiding previous models", () => {
  it.each([false, true])("saves edited is_hidden only when previous models are shown (original=%j)", (is_hidden) => {
    const original = preference("old", 137, { is_hidden });
    const session = buildChatModelEditSession(models, [original]);
    expect(markup(session.rows, true, session.hiddenKeys)).toContain("anthropic:old");
    const edited = toggleChatModelHidden(session.rows, "anthropic:old");
    expect(markup(edited, false, session.hiddenKeys)).not.toContain("anthropic:old");
    expect(buildChatModelPreferencePayload(edited, session.hiddenKeys).find((row) => row.model_id === "old")).toEqual(original);
    const payload = buildChatModelPreferencePayload(edited);
    expect(payload.find((row) => row.model_id === "old")).toMatchObject({
      is_hidden: !is_hidden, display_order: expect.any(Number),
    });
  });

  it("keeps a newly added previous model draft available when previous models are shown again", () => {
    const session = buildChatModelEditSession(models, []);
    const edited = setChatModelInMyList(session.rows, "anthropic:old", true);
    expect(markup(edited, false, session.hiddenKeys)).not.toContain("anthropic:old");
    expect(markup(edited, true, session.hiddenKeys)).toContain("anthropic:old");
    expect(buildChatModelPreferencePayload(edited, session.hiddenKeys).find((row) => row.model_id === "old")?.is_pinned).toBe(false);
    const payload = buildChatModelPreferencePayload(edited);
    expect(payload.find((row) => row.model_id === "old")?.is_pinned).toBe(true);
    expect(buildChatModelEditSession(models, payload).hiddenKeys.has("anthropic:old")).toBe(false);
  });
});

describe("(i) reorder previous models in My List", () => {
  it.each([-1, 1] as const)("saves My List numbering after moving a previous model %j", (direction) => {
    const session = buildChatModelEditSession(models, [
      preference("latest", 20, { is_pinned: true }), preference("old", 137, { is_favorite: true }),
      preference("other", 190, { is_pinned: true }),
    ]);
    const edited = moveChatModelRows(session.rows, "anthropic:old", direction === -1 ? "anthropic:latest" : "anthropic:other");
    expect(markup(edited, false, session.hiddenKeys)).toContain("anthropic:old");
    const payload = buildChatModelPreferencePayload(edited);
    expect(ids(payload)).toEqual(direction === -1
      ? ["mixture", "old", "latest", "other"] : ["mixture", "latest", "other", "old"]);
    expect(payload.map((row) => row.display_order)).toEqual([0, 10, 20, 30]);
    expect(payload.find((row) => row.model_id === "old")?.display_order).toBe(direction === -1 ? 10 : 30);
    expect(session.rows.find((row) => row.model_id === "old")?.display_order).toBe(137);
  });
});

describe("(j) preserve the hidden flag across unrelated edits", () => {
  it.each([false, true])("retains the exact previous preference while normalizing eligible orders (is_hidden=%j)", (is_hidden) => {
    const original = preference("old", 137, { is_hidden });
    const session = buildChatModelEditSession(models, [
      preference("latest", 20, { is_pinned: true }), original, preference("other", 190, { is_favorite: true }),
    ]);
    expect(session.rows.find((row) => row.model_id === "old")?.display_order).toBe(137);
    const moved = moveChatModelRows(session.rows, "anthropic:other", "anthropic:latest");
    expect(buildChatModelPreferencePayload(moved, session.hiddenKeys).find((row) => row.model_id === "old")).toEqual(original);
  });

  it("saves the loaded hidden flag when a draft change is reverted", () => {
    const original = preference("old", 137, { is_hidden: true });
    const session = buildChatModelEditSession(models, [original]);
    const changed = toggleChatModelHidden(session.rows, "anthropic:old");
    const reverted = toggleChatModelHidden(changed, "anthropic:old");
    expect(buildChatModelPreferencePayload(reverted, session.hiddenKeys).find((row) => row.model_id === "old")).toEqual(original);
  });

  it("keeps the server-selected previous model visible across edits", () => {
    const session = buildChatModelEditSession(models, [], ["anthropic:old"]);
    const edited = toggleChatModelHidden(session.rows, "anthropic:old");
    expect(session.hiddenKeys.has("anthropic:old")).toBe(false);
    expect(markup(edited, false, session.hiddenKeys)).toContain("anthropic:old");
    expect(buildChatModelPreferencePayload(edited).find((row) => row.model_id === "old")?.is_hidden).toBe(true);
  });
});
