import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({
  cursor: 0,
  slots: [] as unknown[],
  mount: undefined as (() => void) | undefined,
}));

vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  const useSlot = <T,>(initial: T) => {
    const index = hooks.cursor++;
    if (!(index in hooks.slots)) hooks.slots[index] = initial;
    return index;
  };
  return {
    ...react,
    useState: <T,>(initial: T) => {
      const index = useSlot(initial);
      return [hooks.slots[index], (update: T | ((previous: T) => T)) => {
        hooks.slots[index] = typeof update === "function"
          ? (update as (previous: T) => T)(hooks.slots[index] as T)
          : update;
      }];
    },
    useRef: <T,>(current: T) => hooks.slots[useSlot({ current })],
    useCallback: <T,>(callback: T) => callback,
    useEffect: (effect: () => void) => { hooks.mount ??= effect; },
  };
});

vi.mock("@/components/ModelLatestToggle", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/components/ModelLatestToggle")>(),
  useModelLatestPreference: () => [false, () => {}],
}));

vi.mock("@/lib/api", () => ({
  api: {
    getChatModelPreferences: vi.fn(),
    getLlmModels: vi.fn(),
    getModelRoutingPreferences: vi.fn(),
    updateChatModelPreferences: vi.fn(),
  },
}));

import ChatModelOrderPanel from "../../src/components/settings/ChatModelOrderPanel";
import { api } from "../../src/lib/api";

function renderPanel() {
  hooks.cursor = 0;
  return ChatModelOrderPanel();
}

type ButtonProps = { children?: ReactNode; "aria-label"?: string; onClick?: () => void };

function findButton(node: ReactNode, label: string): (() => void) | undefined {
  if (Array.isArray(node)) return node.map((child) => findButton(child, label)).find(Boolean);
  if (!isValidElement<ButtonProps>(node)) return;
  if (node.type === "button" && (node.props.children === label || node.props["aria-label"] === label)) {
    return node.props.onClick;
  }
  return findButton(node.props.children, label);
}

function click(label: string) {
  const handler = findButton(renderPanel(), label);
  expect(handler, label).toBeTypeOf("function");
  handler?.();
}

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
const model = (model_id: string, is_latest: boolean) => ({
  model_id, display_name: model_id, provider: "anthropic", is_executable: true, is_latest,
});

beforeEach(() => {
  vi.resetAllMocks();
  hooks.slots = [];
  hooks.mount = undefined;
  vi.mocked(api.getChatModelPreferences).mockResolvedValue({ preferences: [] });
  vi.mocked(api.getLlmModels).mockResolvedValue({ models: [model("latest", true), model("previous-default", false)] });
  vi.mocked(api.getModelRoutingPreferences).mockResolvedValue({
    preferences: [{ provider: "anthropic", model_id: "previous-default", is_default: true }],
  });
  vi.mocked(api.updateChatModelPreferences).mockResolvedValue({});
});

it.each(["preferences", "registry", "routing"] as const)("keeps rendered rows and the draft when %s refresh fails", async (failedRequest) => {
  expect(renderToStaticMarkup(renderPanel())).toContain("채팅 모델 설정을 불러오는 중입니다.");
  hooks.mount?.();
  await settle();
  click("latest 내 목록에 추가");

  const pending = Promise.withResolvers<never>();
  const request = {
    preferences: api.getChatModelPreferences,
    registry: api.getLlmModels,
    routing: api.getModelRoutingPreferences,
  }[failedRequest];
  vi.mocked(request).mockReturnValueOnce(pending.promise);
  click("새로고침");
  const refreshing = renderToStaticMarkup(renderPanel());
  expect(refreshing).toContain("새로고침 중");
  expect(refreshing).toContain("latest 내 목록에서 제거");
  expect(refreshing).toContain("previous-default");
  expect(refreshing).not.toContain("채팅 모델 설정을 불러오는 중입니다.");

  pending.reject(new Error("refresh failed"));
  await settle();
  const settled = renderToStaticMarkup(renderPanel());
  expect(settled).toContain("못했습니다.");
  expect(settled).toContain("latest 내 목록에서 제거");
  expect(settled).toContain("previous-default");
  expect(settled).not.toContain("새로고침 중");

  click("채팅 모델 설정 저장");
  expect(api.updateChatModelPreferences).toHaveBeenCalledWith(expect.arrayContaining([
    expect.objectContaining({ model_id: "latest", is_pinned: true, display_order: 10 }),
  ]));
  await settle();
  expect(renderToStaticMarkup(renderPanel())).toContain("previous-default");
});
