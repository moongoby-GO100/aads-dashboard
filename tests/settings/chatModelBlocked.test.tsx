import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ChatModelOrderRow } from "../../src/components/settings/ChatModelOrderPanel";
import RunnerModelRow from "../../src/components/settings/RunnerModelRow";
import ModelUnavailableBadge from "../../src/components/settings/ModelUnavailableBadge";
import { api } from "../../src/lib/api";
import {
  availableRunnerRegistryValues, buildChatModelConfigs, buildChatModelPreferencePayload,
  buildRunnerModelGroups, buildRunnerModelValue, chatModelMoveTarget, formatModelRetryKst,
  isModelBlocked, moveChatModelRows, moveRunnerModels, normalizeChatModelRows,
  runnerModelGroupsWithFallback, runnerModelMoveTarget, toggleChatModelFlag,
  unavailableRunnerModels, visibleChatModelRows,
  type ChatModelConfigRow, type ChatModelPreference, type LlmRegistryModel,
  type RunnerRegistryModel,
} from "../../src/lib/modelAvailability";

const blocked: LlmRegistryModel & RunnerRegistryModel = {
  provider: "anthropic", model_id: "blocked", display_name: "차단 모델",
  is_active: false, is_selectable: false, status: "detected_unavailable",
  unavailable_reason: "계정 권한 없음", next_retry_at: "2026-12-03T18:30:00Z",
};

function preference(model_id: string, display_order: number, extra: Partial<ChatModelPreference> = {}): ChatModelPreference {
  return {
    preference_key: `anthropic:${model_id}`, provider: "anthropic", model_id,
    display_order, is_hidden: false, is_favorite: false, is_pinned: false, ...extra,
  };
}

function rowsWithMiddleBlocked(): ChatModelConfigRow[] {
  return buildChatModelConfigs([
    { provider: "anthropic", model_id: "alpha" }, blocked,
    { provider: "anthropic", model_id: "charlie" },
    { provider: "anthropic", model_id: "delta" },
  ], [preference("alpha", 20), preference("blocked", 37, { is_hidden: true }),
    preference("charlie", 50), preference("delta", 80)]);
}

const ids = (rows: ChatModelConfigRow[]) => rows.map((row) => row.model_id);
const noop = () => {};
function chatMarkup(rows: ChatModelConfigRow[], index: number) {
  return renderToStaticMarkup(<ChatModelOrderRow item={rows[index]} index={index} rows={rows} onMove={noop} onToggle={noop} />);
}
function buttons(html: string) {
  return html.match(/<button\b[^>]*>/g) || [];
}

afterEach(() => vi.unstubAllGlobals());

describe("(a) blocked chat row markup", () => {
  it("renders gray reason and KST next-day retry badges, with all five controls disabled", () => {
    const html = chatMarkup(rowsWithMiddleBlocked(), 2);
    expect(html).toContain("감지됨·사용 불가");
    expect(html).toContain("계정 권한 없음");
    expect(html).toContain("2026-12-04");
    expect(html).toContain("03:30:00 KST");
    expect(html).toContain("opacity:0.6");
    expect(html).toContain("color:var(--text-secondary)");
    expect(buttons(html)).toHaveLength(5);
    for (const button of buttons(html)) expect(button).toContain('disabled=""');
    expect(html).toContain("숨김 해제");
  });

  it("handles absent reason and invalid or missing retry timestamps", () => {
    const html = renderToStaticMarkup(<ModelUnavailableBadge model={{ status: "detected_unavailable", next_retry_at: "bad-date" }} />);
    expect(html).toContain("사유 미제공");
    expect(html).toContain("일정 미정");
    expect(html).not.toContain("Invalid Date");
    expect(formatModelRetryKst(null)).toBe("일정 미정");
  });
});

describe("(b) full source movement indices, including search", () => {
  it.each(["", " CHARLIE ", "anthropic:charlie"])("moves the clicked model across a middle blocked row (query=%j)", (query) => {
    const rows = rowsWithMiddleBlocked();
    const before = structuredClone(rows);
    const visible = visibleChatModelRows(rows, query, 20);
    const clicked = visible.shown.find(({ item }) => item.model_id === "charlie")!;
    expect(clicked.index).toBe(3);
    expect(chatModelMoveTarget(rows, clicked.index, -1)).toBe(1);
    const moved = moveChatModelRows(rows, clicked.index, -1);
    expect(ids(moved)).toEqual(["mixture", "charlie", "blocked", "alpha", "delta"]);
    expect(moved[2]).toBe(rows[2]);
    expect(moved[4]).toEqual(rows[4]);
    expect(rows).toEqual(before);
    expect(ids(moveChatModelRows(moved, 1, 1))).toEqual(ids(rows));
  });

  it("skips consecutive blocked rows and keeps boundaries and mixture fixed", () => {
    const rows = rowsWithMiddleBlocked();
    rows.splice(3, 0, { ...rows[2], preference_key: "anthropic:blocked2", model_id: "blocked2" });
    expect(chatModelMoveTarget(rows, 4, -1)).toBe(1);
    expect(ids(moveChatModelRows(rows, 4, -1))).toEqual(["mixture", "charlie", "blocked", "blocked2", "alpha", "delta"]);
    for (const [index, dir] of [[0, 1], [1, -1], [2, 1], [3, -1], [5, 1], [-1, 1], [99, -1]] as const) {
      expect(moveChatModelRows(rows, index, dir)).toBe(rows);
    }
    expect(buttons(chatMarkup(rows, 1))[0]).toContain('disabled=""');
    expect(buttons(chatMarkup(rows, 4))[0]).not.toContain('disabled=""');
  });

  it("keeps source indices when the list is limited, and searches names/providers/keys", () => {
    const rows = rowsWithMiddleBlocked();
    const all = visibleChatModelRows(rows, "anthropic", 2);
    expect(all.matched).toHaveLength(4);
    expect(all.shown.map(({ index }) => index)).toEqual([1, 2]);
    expect(visibleChatModelRows(rows, "차단 모델", 20).shown[0].index).toBe(2);
  });
});

describe("(c) blocked server preferences remain immutable in the save payload", () => {
  it.each([true, false])("retains sparse server order and is_hidden=%j through load, move, sort, toggle and save", (is_hidden) => {
    const original = preference("blocked", 137, { is_hidden, is_pinned: true, is_favorite: true });
    const rows = buildChatModelConfigs([
      { provider: "anthropic", model_id: "alpha" }, blocked,
      { provider: "anthropic", model_id: "charlie" },
    ], [preference("alpha", 20), original, preference("charlie", 40)]);
    const loaded = rows.find((row) => row.model_id === "blocked")!;
    expect(loaded.display_order).toBe(137);
    expect(loaded.is_hidden).toBe(is_hidden);
    for (const field of ["is_hidden", "is_favorite", "is_pinned"] as const) {
      expect(toggleChatModelFlag(rows, loaded.preference_key, field)).toBe(rows);
    }
    const moved = moveChatModelRows(rows, rows.findIndex((row) => row.model_id === "charlie"), -1);
    const toggled = toggleChatModelFlag(moved, "anthropic:alpha", "is_favorite");
    const payload = buildChatModelPreferencePayload(normalizeChatModelRows(toggled));
    expect(payload.find((row) => row.model_id === "blocked")).toEqual(original);
    expect(payload.find((row) => row.model_id === "alpha")?.is_favorite).toBe(true);
    expect(payload[0].display_order).toBe(0);
    expect(payload.every((row) => !("status" in row) && !("original_preference" in row))).toBe(true);
    // Save is defensive even if an in-memory draft was changed outside the UI.
    const tampered = rows.map((row) => row === loaded
      ? { ...row, display_order: 999, is_hidden: !is_hidden, is_pinned: false, is_favorite: false } : row);
    expect(buildChatModelPreferencePayload(tampered).find((row) => row.model_id === "blocked")).toEqual(original);
  });

  it("uses registry settings when no preference exists and never merges providers sharing a model id", () => {
    const rows = buildChatModelConfigs([
      { ...blocked, display_order: 321, is_hidden: true },
      { provider: "codex", model_id: "blocked" },
    ], [preference("blocked", 444, { preference_key: "codex:blocked", provider: "codex" })]);
    const payload = buildChatModelPreferencePayload(rows);
    expect(payload.find((row) => row.preference_key === "anthropic:blocked")).toMatchObject({ display_order: 321, is_hidden: true });
    expect(rows.find((row) => row.provider === "codex")?.display_order).not.toBe(321);
  });
});

describe("(d) existing runner cfg.models with unavailable models", () => {
  it.each([
    ["anthropic", "blocked"], ["codex", "codex:blocked"], ["gemini", "litellm:blocked"],
    ["deepseek", "litellm:blocked"],
  ])("renders an existing %s entry with disabled movement and badges", (provider, value) => {
    const model = { ...blocked, provider, metadata: provider === "deepseek" ? { execution_backend: "litellm_proxy" } : {} };
    expect(buildRunnerModelValue(model)).toBe(value);
    const blockedModels = unavailableRunnerModels([model]);
    const html = renderToStaticMarkup(<RunnerModelRow models={["before", value, "after"]} index={1}
      blockedModels={blockedModels} onMove={noop} onRemove={noop} />);
    expect(html).toContain(value);
    expect(html).toContain("감지됨·사용 불가");
    expect(html).toContain("계정 권한 없음");
    expect(html).toContain("03:30:00 KST");
    expect(html).toContain("opacity:0.6");
    for (const button of buttons(html).slice(0, 2)) expect(button).toContain('disabled=""');
    expect(buttons(html)[2]).not.toContain('disabled=""'); // Existing removal remains available.
  });

  it("keeps blocked slots fixed when another runner model moves across them", () => {
    const models = ["alpha", "blocked", "charlie", "delta"];
    const blockedModels = unavailableRunnerModels([blocked]);
    expect(runnerModelMoveTarget(models, 2, -1, blockedModels)).toBe(0);
    expect(moveRunnerModels(models, 2, -1, blockedModels)).toEqual(["charlie", "blocked", "alpha", "delta"]);
    expect(moveRunnerModels(models, 1, 1, blockedModels)).toBe(models);
    expect(models).toEqual(["alpha", "blocked", "charlie", "delta"]);
  });

  it.each([false, true])("excludes blocked entries from options and availableRegistryValues (legacy fallback=%j)", (legacy) => {
    const registry = [blocked, ...(legacy ? [] : [{ provider: "anthropic", model_id: "alpha", is_active: true, is_selectable: true }])];
    const groups = runnerModelGroupsWithFallback(registry, [{ group: "Legacy", models: [
      { value: "blocked", label: "차단 모델" }, { value: "alpha", label: "Alpha" },
    ] }]);
    expect([...availableRunnerRegistryValues(groups)]).toEqual(["alpha"]);
    expect(buildRunnerModelGroups([{ ...blocked, is_active: true, is_selectable: true }])).toEqual([]);
  });
});

describe("(e) responses without a status field keep legacy behavior", () => {
  it("keeps mixture/pinned/favorite/order sorting, flags, movement and save numbering", () => {
    const models: LlmRegistryModel[] = [
      { provider: "anthropic", model_id: "normal", is_active: false, display_order: 1, is_hidden: true },
      { provider: "anthropic", model_id: "favorite", input_cost: 0, output_cost: 0 },
      { provider: "anthropic", model_id: "pinned", input_cost: 3, output_cost: 15 },
    ];
    const rows = buildChatModelConfigs(models, [preference("favorite", 50, { is_favorite: true }),
      preference("pinned", 70, { is_pinned: true })]);
    expect(ids(rows)).toEqual(["mixture", "pinned", "favorite", "normal"]);
    expect(rows.map((row) => row.display_order)).toEqual([0, 20, 30, 40]);
    expect(rows.map((row) => row.cost_label)).toEqual(["자동", "$3/$15", "무료", "변동"]);
    expect(rows[3].is_hidden).toBe(false); // Legacy ignored registry preference fields.
    expect(rows.every((row) => !isModelBlocked(row))).toBe(true);
    const moved = moveChatModelRows(rows, 3, -1);
    expect(ids(moved)).toEqual(["mixture", "pinned", "normal", "favorite"]);
    expect(buildChatModelPreferencePayload(moved).map((row) => row.display_order)).toEqual([0, 20, 30, 40]);
    expect(toggleChatModelFlag(rows, "anthropic:normal", "is_hidden").find((row) => row.model_id === "normal")?.is_hidden).toBe(true);
    const html = chatMarkup(rows, 2);
    expect(html).not.toContain("감지됨·사용 불가");
    expect(buttons(html).every((button) => !button.includes('disabled=""'))).toBe(true);
  });

  it("keeps runner selectability, aliases and fallback behavior when status is absent", () => {
    const models: RunnerRegistryModel[] = [
      { provider: "codex", model_id: "ready", is_active: true, is_selectable: true },
      { provider: "anthropic", model_id: "inactive", is_active: false, is_selectable: true },
      { provider: "anthropic", model_id: "alias", is_selectable: true, metadata: { alias_of: "ready" } },
    ];
    expect([...availableRunnerRegistryValues(buildRunnerModelGroups(models))]).toEqual(["codex:ready"]);
    expect(unavailableRunnerModels(models).size).toBe(0);
    const fallback = [{ group: "Legacy", models: [{ value: "old", label: "old" }] }];
    expect(runnerModelGroupsWithFallback([], fallback)).toEqual(fallback);
    const html = renderToStaticMarkup(<RunnerModelRow models={["first", "old", "last"]} index={1}
      blockedModels={unavailableRunnerModels(models)} onMove={noop} onRemove={noop} />);
    expect(html).not.toContain("감지됨·사용 불가");
    expect(buttons(html).every((button) => !button.includes('disabled=""'))).toBe(true);
  });
});

describe("registry request contract", () => {
  it("serializes include_unavailable only when requested and leaves default requests unchanged", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ models: [] }) }));
    vi.stubGlobal("fetch", fetchMock);
    await api.getLlmModels({ active_only: true, include_unavailable: true });
    await api.getLlmModels({ active_only: true });
    await api.getLlmModels();
    const urls = fetchMock.mock.calls.map((call) => String((call as unknown[])[0]));
    expect(urls[0]).toMatch(/\/llm-models\?active_only=true&include_unavailable=true$/);
    expect(urls[1]).toMatch(/\/llm-models\?active_only=true$/);
    expect(urls[2]).toMatch(/\/llm-models$/);
  });
});
