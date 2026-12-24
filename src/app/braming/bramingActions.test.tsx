import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type HookState = {
  slots: unknown[];
  cursor: number;
  effects: Array<() => void>;
  cleanup: Array<() => void>;
};
const harness = vi.hoisted(() => ({
  current: null as HookState | null,
  canvas: function CanvasProbe() { return null; },
}));

vi.mock("react", async (original) => {
  const actual = await original<typeof import("react")>();
  return {
    ...actual,
    useState: (initial: unknown) => {
      const hooks = harness.current!;
      const index = hooks.cursor++;
      if (!(index in hooks.slots)) hooks.slots[index] = typeof initial === "function" ? initial() : initial;
      return [hooks.slots[index], (value: unknown) => {
        hooks.slots[index] = typeof value === "function" ? value(hooks.slots[index]) : value;
      }];
    },
    useRef: (initial: unknown) => {
      const hooks = harness.current!;
      const index = hooks.cursor++;
      return hooks.slots[index] ??= { current: initial };
    },
    useCallback: (callback: unknown, dependencies: unknown[]) => {
      const hooks = harness.current!;
      const index = hooks.cursor++;
      const old = hooks.slots[index] as { dependencies: unknown[]; callback: unknown } | undefined;
      if (old?.dependencies.length === dependencies.length && dependencies.every((value, i) => Object.is(value, old.dependencies[i]))) return old.callback;
      hooks.slots[index] = { dependencies, callback };
      return callback;
    },
    useEffect: (effect: () => (() => void) | void, dependencies: unknown[]) => {
      const hooks = harness.current!;
      const index = hooks.cursor++;
      const old = hooks.slots[index] as { dependencies: unknown[]; dispose?: () => void } | undefined;
      if (old?.dependencies.length === dependencies.length && dependencies.every((value, i) => Object.is(value, old.dependencies[i]))) return;
      const next: { dependencies: unknown[]; dispose?: () => void } = { dependencies };
      hooks.slots[index] = next;
      hooks.effects.push(() => { old?.dispose?.(); next.dispose = effect() || undefined; });
      hooks.cleanup.push(() => next.dispose?.());
    },
  };
});
vi.mock("next/dynamic", () => ({ default: () => harness.canvas }));

import BramingPage from "./page";
import ModelPicker, { resolveRememberedModel } from "./components/ModelPicker";
import NodeDetailPanel, { type NodeData } from "./components/NodeDetailPanel";
import SessionSidebar from "./components/SessionSidebar";
import { BramingNodeComponent } from "./components/BramingNode";
import { getDescendantIds, getRegenerationCount, listSessions, type ModelCatalog } from "./api";

type Element = ReactElement<{ children?: ReactNode; [key: string]: unknown }>;
const hooksInUse: HookState[] = [];
function mount(render: () => ReactNode) {
  const hooks: HookState = { slots: [], cursor: 0, effects: [], cleanup: [] };
  hooksInUse.push(hooks);
  return () => {
    hooks.cursor = 0;
    const previous = harness.current;
    harness.current = hooks;
    const tree = render();
    harness.current = previous;
    for (const effect of hooks.effects.splice(0)) effect();
    return tree;
  };
}

function find(node: ReactNode, predicate: (element: Element) => boolean): Element[] {
  if (Array.isArray(node)) return node.flatMap((child) => find(child, predicate));
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const element = node as Element;
  return [...(predicate(element) ? [element] : []), ...find(element.props.children, predicate)];
}
function caption(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(caption).join("");
  if (typeof node === "string" || typeof node === "number") return String(node);
  return node && typeof node === "object" && "props" in node ? caption((node as Element).props.children) : "";
}
function element(tree: ReactNode, type: unknown) {
  return find(tree, (entry) => entry.type === type)[0];
}
function button(tree: ReactNode, name: string) {
  return find(tree, (entry) => entry.type === "button" && (entry.props["aria-label"] ?? caption(entry.props.children)) === name)[0];
}
function alerts(tree: ReactNode) {
  return find(tree, (entry) => entry.props.role === "alert").map(caption);
}
function click(entry: Element) {
  return (entry.props.onClick as (event: { stopPropagation: () => void }) => unknown)({ stopPropagation() {} });
}
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

const catalog: ModelCatalog = {
  default_model: "default",
  models: [
    { value: "default", label: "기본 모델", provider: "공급사 A" },
    { value: "other", label: "다른 모델", provider: "공급사 B" },
  ],
};
const session = { id: "s", title: "테스트", topic: "주제", config: {}, status: "active" };
const graphNode = (id: string, nodeType: string, label = id) => ({
  id, type: "default", position: { x: 0, y: 0 }, data: { label, content: "내용", nodeType, cost: 0, agentRole: null, createdAt: "", metadata: { model: "other" } },
});
const baseNodes = [graphNode("topic", "topic"), graphNode("parent", "perspective"), graphNode("child", "idea"), graphNode("grandchild", "counter")];
const baseEdges = [
  { id: "e1", source: "topic", target: "parent" },
  { id: "e2", source: "parent", target: "child" },
  { id: "e3", source: "child", target: "grandchild" },
];
const store = new Map<string, string>();
const request = vi.fn<(key: string, opts?: RequestInit) => Response | Promise<Response>>();
const confirm = vi.fn(() => true);
const ok = (body: unknown) => new Response(JSON.stringify(body));
const fail = (detail: string, status = 409) => new Response(JSON.stringify({ detail }), { status });

beforeEach(() => {
  store.clear();
  request.mockReset();
  confirm.mockClear();
  const localStorage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); } };
  const location = new URL("https://example.com/braming");
  const history = { state: null, replaceState: (_state: unknown, _unused: string, url: string | URL) => { location.href = String(url); } };
  vi.stubGlobal("localStorage", localStorage);
  vi.stubGlobal("window", {
    localStorage, confirm, location, history,
    setTimeout: (...args: Parameters<typeof setTimeout>) => setTimeout(...args),
    clearTimeout: (...args: Parameters<typeof clearTimeout>) => clearTimeout(...args),
    setInterval: (...args: Parameters<typeof setInterval>) => setInterval(...args),
    clearInterval: (...args: Parameters<typeof clearInterval>) => clearInterval(...args),
  });
  vi.stubGlobal("fetch", (url: string, opts?: RequestInit) => request(`${opts?.method || "GET"} ${url.split("/braming")[1]}`, opts));
});

afterEach(() => {
  for (const hooks of hooksInUse.splice(0)) for (const dispose of hooks.cleanup) dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup(routes: Record<string, () => Response | Promise<Response>> = {}) {
  request.mockImplementation((key) => {
    if (routes[key]) return routes[key]();
    if (key === "GET /models") return ok(catalog);
    if (key === "GET /sessions/s") return ok({ session, nodes: baseNodes, edges: baseEdges });
    throw new Error(`예상 밖 요청 ${key}`);
  });
  return mount(BramingPage);
}

async function selectSession(render: ReturnType<typeof mount>) {
  render();
  await flush();
  const sidebar = element(render(), SessionSidebar);
  (sidebar.props.onSelect as (value: typeof session) => void)(session);
  await flush();
}

function chooseNode(tree: ReactNode, id: string) {
  (element(tree, harness.canvas).props.onNodeClick as (id: string) => void)(id);
}

function panelProps(tree: ReactNode) {
  return element(tree, NodeDetailPanel).props as unknown as Parameters<typeof NodeDetailPanel>[0];
}

describe("상자 유형과 하위 개수", () => {
  it.each([
    ["topic", false, true, false],
    ["synthesis", true, false, true],
    ["perspective", true, true, true],
    ["idea", true, true, true],
    ["counter", true, true, true],
    ["expansion", true, true, true],
    ["ceo_pick", true, true, true],
  ])("%s 유형에서 허용된 작업을 표시한다", (nodeType, single, children, deletion) => {
    const node: NodeData = { id: "a", label: "a", content: "", nodeType, agentRole: null, cost: 0, createdAt: "" };
    const onRegenerate = vi.fn();
    const render = mount(() => NodeDetailPanel({
      node, loading: false, descendantCount: 2, inlineEditing: false, subtreeEditing: false,
      onGenerateIdeas: vi.fn(), onGenerateCounter: vi.fn(), onExpandNode: vi.fn(), onEditingChange: vi.fn(), onDelete: vi.fn(), onRegenerate,
    }));
    const tree = render();
    expect(Boolean(button(tree, "이 상자 다시 생성"))).toBe(single);
    expect(Boolean(button(tree, "하위 상자 다시 생성"))).toBe(children);
    expect(Boolean(button(tree, "삭제"))).toBe(deletion);
    if (children) {
      click(button(tree, "하위 상자 다시 생성"));
      expect(caption(render())).toContain("상자 2개가 교체됩니다");
    }
  });

  it("중복 간선이 있어도 모든 깊이의 하위를 한 번씩 센다", () => {
    expect([...getDescendantIds("parent", [...baseEdges, baseEdges[1]])]).toEqual(["child", "grandchild"]);
  });

  it("하위 다시 생성은 지정된 직계 유형의 가지 전체만 센다", () => {
    const nodes = [...baseNodes, graphNode("summary", "synthesis"), graphNode("expansion", "expansion"), graphNode("nested", "idea")];
    const edges = [...baseEdges, { id: "e4", source: "topic", target: "summary" }, { id: "e5", source: "child", target: "expansion" }, { id: "e6", source: "expansion", target: "nested" }];
    expect(getRegenerationCount("topic", "topic", nodes, edges)).toBe(5);
    expect(getDescendantIds("topic", edges).size).toBe(6);
    expect(getRegenerationCount("child", "idea", nodes, edges)).toBe(2);
    expect(getDescendantIds("child", edges).size).toBe(3);
  });

  it("직접 작성 상자와 그 하위는 교체 개수에서 제외한다", () => {
    const nodes = [
      graphNode("topic", "topic"),
      { ...graphNode("manual", "perspective"), data: { ...graphNode("manual", "perspective").data, metadata: { generated_from: "manual" } } },
      graphNode("manual-child", "idea"),
      graphNode("manual-grandchild", "expansion"),
      graphNode("generated", "perspective"),
      graphNode("generated-child", "idea"),
    ];
    const edges = [
      { id: "m1", source: "topic", target: "manual" },
      { id: "m2", source: "manual", target: "manual-child" },
      { id: "m3", source: "manual-child", target: "manual-grandchild" },
      { id: "g1", source: "topic", target: "generated" },
      { id: "g2", source: "generated", target: "generated-child" },
    ];
    expect(getRegenerationCount("topic", "topic", nodes, edges)).toBe(2);
  });

  it("직접 만든 손자가 있는 직계 가지 전체를 제외한다", () => {
    const manual = graphNode("manual-grandchild", "expansion");
    const nodes = [...baseNodes, { ...manual, data: { ...manual.data, metadata: { generated_from: "manual" } } }, graphNode("other", "perspective")];
    const edges = [...baseEdges, { id: "m", source: "child", target: manual.id }, { id: "o", source: "topic", target: "other" }];
    expect(getRegenerationCount("topic", "topic", nodes, edges)).toBe(1);
  });

  it("합성 상자에는 직접 추가를 표시하지 않고 허용 유형만 제공한다", () => {
    const base = { loading: false, descendantCount: 0, inlineEditing: false, subtreeEditing: false,
      onGenerateIdeas: vi.fn(), onGenerateCounter: vi.fn(), onExpandNode: vi.fn(), onEditingChange: vi.fn(), onDelete: vi.fn(), onRegenerate: vi.fn(), onAddChild: vi.fn() };
    const synthesis = mount(() => NodeDetailPanel({ ...base, node: { id: "a", label: "a", content: "", nodeType: "synthesis", agentRole: null, cost: 0, createdAt: "" } }))();
    expect(button(synthesis, "+ 하위 상자 직접 추가")).toBeUndefined();
    const topic = mount(() => NodeDetailPanel({ ...base, node: { id: "a", label: "a", content: "", nodeType: "topic", agentRole: null, cost: 0, createdAt: "" } }));
    click(button(topic(), "+ 하위 상자 직접 추가"));
    expect(caption(topic())).toContain("관점");
  });

  it("선택된 일반 상자에만 삭제 아이콘을 표시한다", () => {
    const render = (selected: boolean, nodeType: string, deleteDisabled = false) => mount(() => BramingNodeComponent({
      selected, data: { nodeId: "a", nodeType, onDelete: vi.fn(), deleteDisabled },
    } as never))();
    expect(button(render(false, "idea"), "상자 삭제")).toBeUndefined();
    expect(button(render(true, "topic"), "상자 삭제")).toBeUndefined();
    expect(button(render(true, "idea", true), "상자 삭제").props.disabled).toBe(true);
  });
});

describe("브레인스토밍 요청과 화면 상태", () => {
  it("링크 주제를 저장된 주제보다 먼저 연다", async () => {
    const id = "12345678-1234-1234-1234-123456789abc";
    window.history.replaceState(null, "", `https://example.com/braming?session=${id}`);
    store.set("aads_braming_session", "s");
    const render = setup({ [`GET /sessions/${id}`]: () => ok({ session: { ...session, id }, nodes: [], edges: [] }) });
    render();
    await flush();
    expect(element(render(), SessionSidebar).props.activeSessionId).toBe(id);
    expect(request.mock.calls.some(([key]) => key === "GET /sessions/s")).toBe(false);
    expect(store.get("aads_braming_session")).toBe(id);
  });

  it("링크가 없으면 저장된 주제를 연다", async () => {
    store.set("aads_braming_session", "s");
    const render = setup();
    render();
    await flush();
    expect(element(render(), SessionSidebar).props.activeSessionId).toBe("s");
    expect(request.mock.calls.some(([key]) => key === "GET /sessions/s")).toBe(true);
  });

  it("잘못된 링크는 주제를 요청하지 않고 저장값을 보존하며 다른 주제를 선택할 수 있다", async () => {
    window.history.replaceState(null, "", "https://example.com/braming?session=invalid&other=kept#graph");
    store.set("aads_braming_session", "saved");
    const render = setup();
    render();
    await flush();
    expect(request.mock.calls.filter(([key]) => key.startsWith("GET /sessions/"))).toHaveLength(0);
    expect(alerts(render())).toContain("링크의 주제를 찾을 수 없습니다");
    expect(store.get("aads_braming_session")).toBe("saved");
    (element(render(), SessionSidebar).props.onSelect as (value: typeof session) => void)(session);
    await flush();
    expect(element(render(), SessionSidebar).props.activeSessionId).toBe("s");
    expect(window.location.search).toBe("?session=s&other=kept");
    expect(window.location.hash).toBe("#graph");
  });

  it("링크 주제를 불러오지 못하면 다른 주제를 열지 않고 저장값을 보존한다", async () => {
    const id = "12345678-1234-1234-1234-123456789abc";
    window.history.replaceState(null, "", `https://example.com/braming?session=${id}`);
    store.set("aads_braming_session", "s");
    const render = setup({ [`GET /sessions/${id}`]: () => fail("주제가 없습니다", 404) });
    render();
    await flush();
    expect(element(render(), SessionSidebar).props.activeSessionId).toBeNull();
    expect(alerts(render()).some((message) => message.includes("세션을 불러오지 못했습니다"))).toBe(true);
    expect(request.mock.calls.some(([key]) => key === "GET /sessions/s")).toBe(false);
    expect(store.get("aads_braming_session")).toBe("s");
  });
  it("종합과 반박은 재생성 안내에서 제외하고 삭제 확인에는 포함한다", async () => {
    const nodes = [...baseNodes, graphNode("summary", "synthesis"), graphNode("expansion", "expansion")];
    const edges = [...baseEdges, { id: "e4", source: "topic", target: "summary" }, { id: "e5", source: "child", target: "expansion" }];
    const render = setup({ "GET /sessions/s": () => ok({ session, nodes, edges }) });
    await selectSession(render);
    chooseNode(render(), "topic");
    let panel = mount(() => NodeDetailPanel(panelProps(render())));
    click(button(panel(), "하위 상자 다시 생성"));
    expect(caption(panel())).toContain("상자 4개가 교체됩니다");
    chooseNode(render(), "child");
    panel = mount(() => NodeDetailPanel(panelProps(render())));
    click(button(panel(), "하위 상자 다시 생성"));
    expect(caption(panel())).toContain("상자 1개가 교체됩니다");
    confirm.mockReturnValueOnce(false);
    panelProps(render()).onDelete("child");
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("하위 2개도 함께 삭제됩니다"));
  });
  it("공급사로 묶고 목록에 없는 기억값은 서버 기본값을 사용한다", async () => {
    store.set("aads_braming_model", "removed");
    const render = setup();
    render();
    await flush();
    const props = element(render(), ModelPicker).props as unknown as Parameters<typeof ModelPicker>[0];
    expect(props.value).toBe("default");
    expect(resolveRememberedModel(catalog, "other")).toBe("other");
    expect(find(ModelPicker(props), (entry) => entry.type === "optgroup").map((entry) => entry.props.label)).toEqual(["공급사 A", "공급사 B"]);
  });

  it("모델 저장 실패 시 이전 값과 기억값을 유지하고 서버 상세 오류를 닫을 수 있다", async () => {
    let reply!: (response: Response) => void;
    const render = setup({ "PUT /sessions/s/model": () => new Promise((resolve) => { reply = resolve; }) });
    await selectSession(render);
    const change = element(render(), ModelPicker).props.onChange as (value: string) => void;
    change("other");
    expect(element(render(), ModelPicker).props.value).toBe("other");
    expect(JSON.parse(request.mock.calls.at(-1)![1]!.body as string)).toEqual({ model: "other" });
    reply(fail("이 모델은 사용할 수 없습니다", 400));
    await flush();
    expect(element(render(), ModelPicker).props.value).toBe("default");
    expect(store.has("aads_braming_model")).toBe(false);
    expect(alerts(render())).toEqual([expect.stringContaining("이 모델은 사용할 수 없습니다")]);
    click(button(render(), "오류 닫기"));
    expect(alerts(render())).toEqual([]);
  });

  it("모델 목록 오류 시 다시 시도할 수 있고 세션 생성 실패 시 주제를 보존한다", async () => {
    let attempts = 0;
    const render = setup({
      "GET /models": () => ++attempts === 1 ? fail("잠시 후 이용하세요", 503) : ok(catalog),
      "POST /sessions": () => fail("세션을 저장할 수 없습니다", 502),
    });
    render();
    await flush();
    let picker = element(render(), ModelPicker).props as unknown as Parameters<typeof ModelPicker>[0];
    expect(alerts(ModelPicker(picker))).toEqual([expect.stringContaining("모델 목록을 불러오지 못했습니다")]);
    click(button(render(), "+ 새 브레인스토밍 세션"));
    let modal = find(render(), (entry) => entry.props.role === "dialog")[0];
    const input = element(modal, "input");
    (input.props.onChange as (event: unknown) => void)({ target: { value: "실패 후에도 남을 주제" } });
    modal = find(render(), (entry) => entry.props.role === "dialog")[0];
    (modal.props.onSubmit as (event: unknown) => void)({ preventDefault() {} });
    await flush();
    modal = find(render(), (entry) => entry.props.role === "dialog")[0];
    expect(element(modal, "input").props.value).toBe("실패 후에도 남을 주제");
    expect(alerts(modal)).toEqual([expect.stringContaining("세션을 저장할 수 없습니다")]);
    expect(JSON.parse(request.mock.calls.at(-1)![1]!.body as string)).toEqual({ topic: "실패 후에도 남을 주제" });
    picker = element(modal, ModelPicker).props as unknown as Parameters<typeof ModelPicker>[0];
    click(button(ModelPicker(picker), "다시 시도"));
    await flush();
    expect(element(render(), ModelPicker).props.value).toBe("default");
  });

  it("세션 생성에 선택 모델을 보내고 마지막 선택을 저장한다", async () => {
    const render = setup({ "POST /sessions": () => ok({ session }) });
    render();
    await flush();
    click(button(render(), "+ 새 브레인스토밍 세션"));
    let modal = find(render(), (entry) => entry.props.role === "dialog")[0];
    (element(modal, ModelPicker).props.onChange as (value: string) => void)("other");
    (element(modal, "input").props.onChange as (event: unknown) => void)({ target: { value: "주제" } });
    modal = find(render(), (entry) => entry.props.role === "dialog")[0];
    (modal.props.onSubmit as (event: unknown) => void)({ preventDefault() {} });
    await flush();
    const creation = request.mock.calls.find(([key]) => key === "POST /sessions");
    expect(JSON.parse(creation![1]!.body as string)).toEqual({ topic: "주제", config: { model: "other" } });
    expect(store.get("aads_braming_model")).toBe("other");
    expect(store.get("aads_braming_session")).toBe("s");
    expect(window.location.search).toBe("?session=s");
  });

  it("하위 개수를 확인한 뒤 삭제하며 같은 묶음으로 복원한다", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    const batch = { id: "delete-batch" };
    let deleted = false;
    const render = setup({
      "GET /sessions/s": () => ok({ session, nodes: deleted ? baseNodes.slice(0, 1) : baseNodes, edges: deleted ? [] : baseEdges }),
      "DELETE /sessions/s/nodes/parent": () => { deleted = true; return ok({ deleted_ids: ["parent", "child", "grandchild"], batch }); },
      "POST /sessions/s/restore": () => { deleted = false; return ok({ restored_ids: ["parent", "child", "grandchild"] }); },
    });
    await selectSession(render);
    chooseNode(render(), "parent");
    panelProps(render()).onDelete("parent");
    await flush();
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("하위 2개도 함께 삭제됩니다"));
    expect(panelProps(render()).node).toBeNull();
    expect(caption(render())).toContain("삭제했습니다 ·");
    vi.advanceTimersByTime(10_000);
    click(button(render(), "되돌리기"));
    await flush();
    expect(request.mock.calls.map(([key]) => key).slice(-4)).toEqual([
      "DELETE /sessions/s/nodes/parent", "GET /sessions/s", "POST /sessions/s/restore", "GET /sessions/s",
    ]);
    expect(JSON.parse(request.mock.calls.at(-2)![1]!.body as string)).toEqual({ batch });
    expect(button(render(), "되돌리기")).toBeUndefined();
  });

  it("하위 재생성 취소는 요청 없이 닫고, 되돌리기는 새 상자를 삭제한 뒤 이전 묶음을 복원한다", async () => {
    const batch = ["old-children"];
    const render = setup({
      "POST /sessions/s/nodes/parent/regenerate-children": () => ok({ items: [
        { id: "new-one", parent_id: "parent" }, { id: "new-grandchild", parent_id: "new-one" }, { id: "new-two", parent_id: "parent" },
      ], replaced_batch: batch }),
      "DELETE /sessions/s/nodes/new-one": () => ok({ deleted_ids: ["new-one", "new-grandchild"], batch: "discard-one" }),
      "DELETE /sessions/s/nodes/new-two": () => ok({ deleted_ids: ["new-two"], batch: "discard-two" }),
      "POST /sessions/s/restore": () => ok({ restored_ids: ["child", "grandchild"] }),
    });
    await selectSession(render);
    chooseNode(render(), "parent");
    const panel = mount(() => NodeDetailPanel(panelProps(render())));
    click(button(panel(), "하위 상자 다시 생성"));
    click(button(panel(), "취소"));
    expect(element(panel(), "form")).toBeUndefined();
    expect(request.mock.calls).toHaveLength(2);
    const count = panelProps(render()).descendantCount;
    expect(count).toBe(2);
    click(button(panel(), "하위 상자 다시 생성"));
    (element(panel(), "textarea").props.onChange as (event: unknown) => void)({ target: { value: " 주식 파동 분석 엔진입니다 " } });
    (element(panel(), "form").props.onSubmit as (event: unknown) => void)({ preventDefault() {} });
    expect(panelProps(render()).loading).toBe(true);
    await flush();
    expect(element(panel(), "form")).toBeUndefined();
    expect(panelProps(render()).node?.id).toBe("parent");
    click(button(render(), "되돌리기"));
    await flush();
    expect(request.mock.calls.map(([key]) => key).slice(-6)).toEqual([
      "POST /sessions/s/nodes/parent/regenerate-children", "GET /sessions/s", "DELETE /sessions/s/nodes/new-one",
      "DELETE /sessions/s/nodes/new-two", "POST /sessions/s/restore", "GET /sessions/s",
    ]);
    expect(JSON.parse(request.mock.calls.at(-6)![1]!.body as string)).toEqual({ instruction: "주식 파동 분석 엔진입니다" });
    expect(JSON.parse(request.mock.calls.at(-2)![1]!.body as string)).toEqual({ batch });
  });

  it("하위 되돌리기 중 오류가 나면 그래프를 다시 읽고 성공한 삭제를 반복하지 않는다", async () => {
    let secondAttempts = 0;
    const render = setup({
      "POST /sessions/s/nodes/parent/regenerate-children": () => ok({ items: [{ id: "new-one" }, { id: "new-two" }], replaced_batch: "previous" }),
      "DELETE /sessions/s/nodes/new-one": () => ok({ deleted_ids: ["new-one"], batch: "one" }),
      "DELETE /sessions/s/nodes/new-two": () => ++secondAttempts === 1 ? fail("다른 작업이 진행 중입니다") : ok({ deleted_ids: ["new-two"], batch: "two" }),
      "POST /sessions/s/restore": () => ok({ restored_ids: ["child"] }),
    });
    await selectSession(render);
    chooseNode(render(), "parent");
    await panelProps(render()).onRegenerate("parent", "children", "");
    click(button(render(), "되돌리기"));
    await flush();
    expect(request.mock.calls.at(-1)?.[0]).toBe("GET /sessions/s");
    expect(request.mock.calls.some(([key]) => key === "POST /sessions/s/restore")).toBe(false);
    expect(alerts(render())).toEqual([expect.stringContaining("다른 작업이 진행 중입니다")]);
    click(button(render(), "되돌리기"));
    await flush();
    expect(request.mock.calls.filter(([key]) => key === "DELETE /sessions/s/nodes/new-one")).toHaveLength(1);
    expect(request.mock.calls.at(-2)?.[0]).toBe("POST /sessions/s/restore");
  });

  it("추가·재생성 후 선택과 모델 표시를 유지하고 상자 되돌리기는 revert를 호출한다", async () => {
    let label = "parent";
    const render = setup({
      "GET /sessions/s": () => ok({ session, nodes: [graphNode("parent", "perspective", label)], edges: [] }),
      "POST /sessions/s/ideas": () => { label = "아이디어 추가 후"; return ok({ items: [] }); },
      "POST /sessions/s/nodes/parent/regenerate": () => { label = "다시 생성 후"; return ok({ node: {} }); },
      "POST /sessions/s/nodes/parent/revert": () => { label = "아이디어 추가 후"; return ok({ node: {} }); },
    });
    await selectSession(render);
    chooseNode(render(), "parent");
    panelProps(render()).onGenerateIdeas("parent");
    await flush();
    expect(panelProps(render()).node).toMatchObject({ id: "parent", label: "아이디어 추가 후" });
    expect(panelProps(render()).generatedModel).toBe("다른 모델");
    await panelProps(render()).onRegenerate("parent", "node", "");
    expect(panelProps(render()).node?.label).toBe("다시 생성 후");
    expect(element(render(), harness.canvas).props.selectedId).toBe("parent");
    click(button(render(), "되돌리기"));
    await flush();
    expect(request.mock.calls.at(-2)?.[0]).toBe("POST /sessions/s/nodes/parent/revert");
    expect(panelProps(render()).node?.label).toBe("아이디어 추가 후");
  });

  it("관점에 아이디어가 있으면 추가 생성 본문과 실제 추가 개수를 표시한다", async () => {
    const render = setup({ "POST /sessions/s/ideas": () => ok({ items: [{ id: "new-one" }, { id: "new-two" }] }) });
    await selectSession(render);
    chooseNode(render(), "parent");
    const panel = mount(() => NodeDetailPanel(panelProps(render())));
    expect(button(panel(), "💡 아이디어 추가 생성")).toBeDefined();
    click(button(panel(), "💡 아이디어 추가 생성"));
    expect(caption(panel())).toContain("기존 아이디어는 그대로 두고 새로 추가합니다");
    (element(panel(), "select").props.onChange as (event: unknown) => void)({ target: { value: "4" } });
    const textarea = find(panel(), (entry) => entry.type === "textarea" && entry.props["aria-label"] === "추가 지시(선택)")[0];
    (textarea.props.onChange as (event: unknown) => void)({ target: { value: "  다른 관점으로  " } });
    (element(panel(), "form").props.onSubmit as (event: unknown) => void)({ preventDefault() {} });
    await flush();
    const call = request.mock.calls.find(([key]) => key === "POST /sessions/s/ideas")!;
    expect(JSON.parse(call[1]!.body as string)).toEqual({ perspective_node_id: "parent", count: 4, additional: true, instruction: "다른 관점으로" });
    expect(caption(panel())).toContain("2개를 추가했습니다");
    expect(panelProps(render()).node?.id).toBe("parent");
  });

  it("추가 생성 실패 시 입력을 유지하고 생성 중 중복 실행을 막는다", async () => {
    let finish!: (response: Response) => void;
    const render = setup({ "POST /sessions/s/ideas": () => new Promise((resolve) => { finish = resolve; }) });
    await selectSession(render);
    chooseNode(render(), "parent");
    const panel = mount(() => NodeDetailPanel(panelProps(render())));
    click(button(panel(), "💡 아이디어 추가 생성"));
    (element(panel(), "select").props.onChange as (event: unknown) => void)({ target: { value: "5" } });
    const textarea = find(panel(), (entry) => entry.type === "textarea" && entry.props["aria-label"] === "추가 지시(선택)")[0];
    (textarea.props.onChange as (event: unknown) => void)({ target: { value: "새 방향" } });
    const form = element(panel(), "form");
    (form.props.onSubmit as (event: unknown) => void)({ preventDefault() {} });
    (form.props.onSubmit as (event: unknown) => void)({ preventDefault() {} });
    expect(request.mock.calls.filter(([key]) => key === "POST /sessions/s/ideas")).toHaveLength(1);
    finish(fail("관점에 맞는 아이디어를 만들 수 없습니다"));
    await flush();
    expect(alerts(render())).toEqual([expect.stringContaining("관점에 맞는 아이디어를 만들 수 없습니다")]);
    expect(element(panel(), "select").props.value).toBe(5);
    expect(find(panel(), (entry) => entry.type === "textarea" && entry.props["aria-label"] === "추가 지시(선택)")[0].props.value).toBe("새 방향");
  });

  it("아이디어가 없는 관점의 첫 생성 요청 본문은 기존 형식을 유지한다", async () => {
    const noIdeas = baseNodes.filter((node) => node.id !== "child" && node.id !== "grandchild");
    const render = setup({
      "GET /sessions/s": () => ok({ session, nodes: noIdeas, edges: [baseEdges[0]] }),
      "POST /sessions/s/ideas": () => ok({ items: [] }),
    });
    await selectSession(render);
    chooseNode(render(), "parent");
    const panel = mount(() => NodeDetailPanel(panelProps(render())));
    expect(button(panel(), "💡 아이디어 생성")).toBeDefined();
    panelProps(render()).onGenerateIdeas("parent");
    await flush();
    const call = request.mock.calls.find(([key]) => key === "POST /sessions/s/ideas")!;
    expect(JSON.parse(call[1]!.body as string)).toEqual({ perspective_node_id: "parent", count: 3 });
  });

  it("편집 중인 입력을 생성 요청 뒤에 유지하며 대상 작업을 비활성화한다", async () => {
    const render = setup({ "POST /sessions/s/perspectives": () => ok({ items: [] }) });
    await selectSession(render);
    chooseNode(render(), "parent");
    let props = panelProps(render());
    const panel = mount(() => NodeDetailPanel(props));
    click(button(panel(), "상자 내용 수정"));
    (element(panel(), "textarea").props.onChange as (event: unknown) => void)({ target: { value: "저장 전 초안" } });
    click(button(render(), "🧠 관점 생성"));
    await flush();
    props = panelProps(render());
    expect(props.node?.id).toBe("parent");
    const tree = panel();
    expect(element(tree, "textarea").props.value).toBe("저장 전 초안");
    for (const name of ["이 상자 다시 생성", "하위 상자 다시 생성", "삭제"]) expect(button(tree, name).props.disabled).toBe(true);
  });

  it("직접 추가 저장 후 재조회가 실패해도 입력창을 닫고 한 번만 조회한다", async () => {
    let graphCalls = 0;
    let finishAdd!: (response: Response) => void;
    const render = setup({
      "GET /sessions/s": () => ++graphCalls === 1 ? ok({ session, nodes: baseNodes, edges: baseEdges }) : fail("조회 실패", 500),
      "POST /sessions/s/nodes": () => new Promise((resolve) => { finishAdd = resolve; }),
    });
    await selectSession(render);
    chooseNode(render(), "parent");
    const panel = mount(() => NodeDetailPanel(panelProps(render())));
    click(button(panel(), "+ 하위 상자 직접 추가"));
    (element(panel(), "input").props.onChange as (event: unknown) => void)({ target: { value: "새 아이디어" } });
    (element(panel(), "form").props.onSubmit as (event: unknown) => void)({ preventDefault() {} });
    expect(panelProps(render()).loading).toBe(true);
    expect(find(render(), (entry) => typeof entry.props.startedAt === "number")).toHaveLength(0);
    panelProps(render()).onGenerateIdeas("parent");
    panelProps(render()).onDelete("parent");
    finishAdd(ok({ node: { id: "new" } }));
    await flush();
    expect(element(panel(), "form")).toBeUndefined();
    expect(graphCalls).toBe(2);
    expect(request.mock.calls.filter(([key]) => key === "POST /sessions/s/nodes")).toHaveLength(1);
    expect(request.mock.calls.some(([key]) => key === "POST /sessions/s/ideas" || key === "DELETE /sessions/s/nodes/parent")).toBe(false);
    expect(alerts(render())).toEqual([expect.stringContaining("세션을 불러오지 못했습니다")]);
  });

  it("생성 중 모델과 경과 시간을 표시하고 연속 실행을 차단한다", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    let reply!: (response: Response) => void;
    const render = setup({ "POST /sessions/s/perspectives": () => new Promise((resolve) => { reply = resolve; }) });
    await selectSession(render);
    const generate = button(render(), "🧠 관점 생성");
    click(generate);
    click(generate);
    expect(request.mock.calls.filter(([key]) => key === "POST /sessions/s/perspectives")).toHaveLength(1);
    const progress = find(render(), (entry) => typeof entry.props.startedAt === "number")[0];
    const component = progress.type as (props: Element["props"]) => ReactNode;
    const view = mount(() => component(progress.props));
    expect(caption(view())).toContain("기본 모델 생성 중");
    vi.advanceTimersByTime(2_000);
    expect(caption(view())).toContain("2초 경과");
    expect(caption(view())).toContain("30~60초");
    reply(ok({ items: [] }));
    await flush();
    expect(button(render(), "🧠 관점 생성").props.disabled).toBe(false);
  });

  it("기존 생성 오류와 세션 목록 상세 오류를 화면에 표시한다", async () => {
    const render = setup({
      "POST /sessions/s/ideas": () => fail("아이디어 생성기가 응답하지 않습니다", 502),
      "GET /sessions?limit=30": () => fail("목록을 읽을 권한이 없습니다", 400),
    });
    await selectSession(render);
    chooseNode(render(), "parent");
    panelProps(render()).onGenerateIdeas("parent");
    await flush();
    expect(alerts(render())).toEqual([expect.stringContaining("아이디어 생성기가 응답하지 않습니다")]);
    await expect(listSessions(30)).rejects.toThrow("목록을 읽을 권한이 없습니다");
    expect(alerts(render())).toEqual([expect.stringContaining("목록을 읽을 권한이 없습니다")]);
  });
});
