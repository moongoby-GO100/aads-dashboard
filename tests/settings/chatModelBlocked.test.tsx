import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ChatModelOrderRow } from "../../src/components/settings/ChatModelOrderPanel";
import RunnerModelRow from "../../src/components/settings/RunnerModelRow";
import ModelUnavailableBadge from "../../src/components/settings/ModelUnavailableBadge";
import { orderChatModels } from "../../src/lib/chatModelOrder";
import { api } from "../../src/lib/api";
import {
  availableRunnerRegistryValues, buildChatModelConfigs, buildChatModelPreferencePayload,
  buildRunnerModelGroups, buildRunnerModelValue, filterSelectableRunnerModelGroups, formatModelRetryKst,
  isModelBlocked, moveChatModelRows, moveRunnerModels, setChatModelInMyList, toggleChatModelHidden,
  runnerModelGroupsWithFallback, runnerModelMoveTarget,
  unavailableRunnerModels,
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
  ], [preference("alpha", 20, { is_pinned: true }), preference("blocked", 37, { is_hidden: true }),
    preference("charlie", 50, { is_favorite: true }), preference("delta", 80, { is_pinned: true })]);
}

const ids = (rows: { model_id: string }[]) => rows.map((row) => row.model_id);
const noop = () => {};
function chatMarkup(rows: ChatModelConfigRow[], index: number) {
  return renderToStaticMarkup(<ChatModelOrderRow item={rows[index]} />);
}
function buttons(html: string) {
  return html.match(/<button\b[^>]*>/g) || [];
}

afterEach(() => vi.unstubAllGlobals());

describe("(a) blocked chat row markup", () => {
  it("renders gray reason and KST next-day retry badges on a read-only row", () => {
    const html = chatMarkup(rowsWithMiddleBlocked(), 2);
    expect(html).toContain("감지됨·사용 불가");
    expect(html).toContain("계정 권한 없음");
    expect(html).toContain("2026-12-04");
    expect(html).toContain("03:30:00 KST");
    expect(html).toContain("opacity:0.6");
    expect(html).toContain("color:var(--text-secondary)");
    expect(buttons(html)).toHaveLength(0);
    expect(html).not.toContain("숨김 해제");
  });

  it("handles absent reason and invalid or missing retry timestamps", () => {
    const html = renderToStaticMarkup(<ModelUnavailableBadge model={{ status: "detected_unavailable", next_retry_at: "bad-date" }} />);
    expect(html).toContain("사유 미제공");
    expect(html).toContain("일정 미정");
    expect(html).not.toContain("Invalid Date");
    expect(formatModelRetryKst(null)).toBe("일정 미정");
  });
});

describe("(b) movement uses My List model keys", () => {
  it.each(["", " CHARLIE ", "anthropic:charlie"])("moves the searched model by key across the source's read-only row (query=%j)", (query) => {
    const rows = rowsWithMiddleBlocked();
    const before = structuredClone(rows);
    const { mine } = orderChatModels(rows, (row) => row);
    const clicked = mine.filter((row) => row.preference_key.includes(query.trim().toLowerCase()))
      .find((row) => row.model_id === "charlie")!;
    const moved = moveChatModelRows(rows, clicked.preference_key, "anthropic:alpha");
    expect(ids(orderChatModels(moved, (row) => row).mine)).toEqual(["charlie", "alpha", "delta"]);
    expect(moved[2]).toBe(rows[2]);
    expect(rows).toEqual(before);
    expect(ids(orderChatModels(moveChatModelRows(moved, "anthropic:charlie", "anthropic:alpha"), (row) => row).mine))
      .toEqual(ids(mine));
  });

  it("rejects consecutive blocked rows, mixture and invalid move targets", () => {
    const rows = rowsWithMiddleBlocked();
    rows.splice(3, 0, { ...rows[2], preference_key: "anthropic:blocked2", model_id: "blocked2" });
    for (const key of ["mixture", "anthropic:blocked", "anthropic:blocked2", "missing"]) {
      expect(moveChatModelRows(rows, key, "anthropic:alpha")).toBe(rows);
      expect(moveChatModelRows(rows, "anthropic:charlie", key)).toBe(rows);
    }
  });

  it("retains display names and provider keys for filtering the read-only rows", () => {
    const rows = rowsWithMiddleBlocked();
    const { others } = orderChatModels(rows, (row) => row);
    expect(others[0]).toMatchObject({ display_name: "차단 모델", provider: "anthropic", preference_key: "anthropic:blocked" });
    expect(chatMarkup(rows, 2)).toContain("anthropic:blocked");
  });
});

describe("(c) blocked server preferences are left out of the save payload", () => {
  it.each([true, false])("excludes blocked server preferences with is_hidden=%j even after a draft edit", (is_hidden) => {
    const original = preference("blocked", 137, { is_hidden, is_pinned: true, is_favorite: true });
    const rows = buildChatModelConfigs([
      { provider: "anthropic", model_id: "alpha" }, blocked,
      { provider: "anthropic", model_id: "charlie" },
    ], [preference("alpha", 20, { is_pinned: true }), original, preference("charlie", 40)]);
    const loaded = rows.find((row) => row.model_id === "blocked")!;
    expect(loaded).toMatchObject({ is_hidden: false, is_pinned: false, is_favorite: false });
    expect(setChatModelInMyList(rows, loaded.preference_key, true)).toBe(rows);
    expect(toggleChatModelHidden(rows, loaded.preference_key)).toEqual(rows);
    const edited = setChatModelInMyList(rows, "anthropic:charlie", true);
    const payload = buildChatModelPreferencePayload(edited);
    expect(payload.map((row) => row.model_id)).toEqual(["mixture", "alpha", "charlie"]);
    expect(payload[0].display_order).toBe(0);
    expect(payload.every((row) => !("status" in row))).toBe(true);
    const tampered = edited.map((row) => row === loaded ? { ...row, ...original } : row);
    expect(buildChatModelPreferencePayload(tampered)).toEqual(payload);
  });

  it("leaves blocked registry settings alone and keeps preferences provider-scoped", () => {
    const rows = buildChatModelConfigs([
      { ...blocked, display_order: 321, is_hidden: true },
      { provider: "codex", model_id: "blocked" },
    ], [preference("blocked", 444, { preference_key: "codex:blocked", provider: "codex" })]);
    const payload = buildChatModelPreferencePayload(rows);
    expect(payload.find((row) => row.preference_key === "anthropic:blocked")).toBeUndefined();
    expect(payload.find((row) => row.preference_key === "codex:blocked")).toMatchObject({ display_order: 1000, is_hidden: false });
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
  it("uses saved My List order and keeps legacy cost and identity fields", () => {
    const models: LlmRegistryModel[] = [
      { provider: "anthropic", model_id: "normal", display_order: 1, is_hidden: true },
      { provider: "anthropic", model_id: "favorite", input_cost: 0, output_cost: 0 },
      { provider: "anthropic", model_id: "pinned", input_cost: 3, output_cost: 15 },
    ];
    const rows = buildChatModelConfigs(models, [preference("favorite", 50, { is_favorite: true }),
      preference("pinned", 70, { is_pinned: true })]);
    expect(ids(orderChatModels(rows, (row) => row).mine)).toEqual(["favorite", "pinned"]);
    expect(rows.map((row) => row.cost_label)).toEqual(["자동", "변동", "무료", "$3/$15"]);
    expect(rows[1].is_hidden).toBe(false);
    expect(rows.every((row) => !isModelBlocked(row))).toBe(true);
    const moved = moveChatModelRows(rows, "anthropic:pinned", "anthropic:favorite");
    const payload = buildChatModelPreferencePayload(moved);
    expect(ids(payload)).toEqual(["mixture", "pinned", "favorite", "normal"]);
    expect(payload.map((row) => row.display_order)).toEqual([0, 10, 20, 1000]);
    expect(toggleChatModelHidden(rows, "anthropic:normal").find((row) => row.model_id === "normal")?.is_hidden).toBe(true);
    expect(chatMarkup(rows, 2)).not.toContain("감지됨·사용 불가");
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

describe("runner selectable AGY families", () => {
  const registry: RunnerRegistryModel[] = [
    ...["low", "medium", "high", "xhigh"].map((strength) => ({
      provider: "antigravity", model_id: `gemini-3.8-flash-${strength}`, is_selectable: true,
    })),
    ...["low", "medium", "high"].map((strength) => ({
      provider: "antigravity", model_id: `claude-opus-5-5-${strength}`, is_selectable: true,
    })),
    { provider: "antigravity", model_id: "antigravity-pro", is_selectable: true },
    { provider: "anthropic", model_id: "claude-opus-5-5-high", is_selectable: true },
    { provider: "codex", model_id: "gemini-3.8-flash-medium", is_selectable: true },
  ];
  const groups = buildRunnerModelGroups(registry);
  const values = (selected: string[]) => filterSelectableRunnerModelGroups(groups, selected)
    .flatMap((group) => group.models.map((model) => model.value));

  it("selects medium representatives while retaining every registry value and label", () => {
    const selected = values([]);
    expect(selected.filter((value) => value.startsWith("antigravity:gemini-3.8-flash-")))
      .toEqual(["antigravity:gemini-3.8-flash-medium"]);
    expect(selected.filter((value) => value.startsWith("antigravity:claude-opus-5-5-")))
      .toEqual(["antigravity:claude-opus-5-5-medium"]);
    const available = availableRunnerRegistryValues(groups);
    for (const model of registry) {
      const value = buildRunnerModelValue(model);
      expect(available.has(value)).toBe(true);
      expect(groups.flatMap((group) => group.models).find((option) => option.value === value)?.label).toBeTruthy();
    }
  });

  it.each([
    ["gemini-3.8-flash-medium", "antigravity:gemini-3.8-flash-"],
    ["antigravity:claude-opus-5-5-high", "antigravity:claude-opus-5-5-"],
    ["antigravity-pro", "antigravity:antigravity-pro"],
  ])("excludes the AGY family or alias for %s without excluding other providers", (saved, excluded) => {
    const selected = values([saved]);
    expect(selected.some((value) => value.startsWith(excluded))).toBe(false);
    expect(selected).toContain("claude-opus-5-5-high");
    expect(selected).toContain("codex:gemini-3.8-flash-medium");
  });

  it("does not treat another provider's prefixed model as an AGY family selection", () => {
    expect(values(["codex:gemini-3.8-flash-medium"])).toContain("antigravity:gemini-3.8-flash-medium");
  });

  it("removes groups with no selectable options", () => {
    expect(filterSelectableRunnerModelGroups(groups, [
      "gemini-3.8-flash-high", "antigravity:claude-opus-5-5-low", "antigravity-pro",
      "claude-opus-5-5-high", "codex:gemini-3.8-flash-medium",
    ])).toEqual([]);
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
