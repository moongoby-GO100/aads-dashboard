import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import QueuedRelayList from "./QueuedRelayList";
import { ChatApiError } from "@/app/chat/api";

const state = vi.hoisted(() => ({ slots: [] as unknown[], position: 0, effects: [] as (() => void)[] }));
const api = vi.hoisted(() => ({ get: vi.fn(), cancel: vi.fn() }));
vi.mock("react", async original => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const i = state.position++;
    if (!(i in state.slots)) state.slots[i] = initial;
    return [state.slots[i], (value: unknown) => { state.slots[i] = value; }];
  },
  useRef: (initial: unknown) => {
    const i = state.position++;
    return state.slots[i] ??= { current: initial };
  },
  useEffect: (effect: () => void | (() => void), dependencies: unknown[]) => {
    const i = state.position++;
    const previous = state.slots[i] as { dependencies: unknown[]; cleanup?: () => void } | undefined;
    if (previous && dependencies.every((value, index) => Object.is(value, previous.dependencies[index]))) return;
    const next: { dependencies: unknown[]; cleanup?: () => void } = { dependencies };
    state.slots[i] = next;
    state.effects.push(() => { previous?.cleanup?.(); next.cleanup = effect() || undefined; });
  },
}));
vi.mock("@/app/chat/api", async original => ({
  ...await original<typeof import("@/app/chat/api")>(),
  getQueuedRelays: (...args: unknown[]) => api.get(...args),
  cancelQueuedRelay: (...args: unknown[]) => api.cancel(...args),
}));

type Element = ReactElement<{ children?: ReactNode; onClick?: () => void; disabled?: boolean }>;
function elements(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const el = node as Element;
  return [el, ...elements(el.props.children)];
}
function content(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(content).join("");
  if (node && typeof node === "object" && "props" in node) return content((node as Element).props.children);
  return typeof node === "string" || typeof node === "number" ? String(node) : "";
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => { resolve = r; });
  return { promise, resolve };
}
const row = { id: "id-1", target_title: "담당자", question: "지시 내용", created_at: "2026-12-30T00:00:00Z", waiting_reasons: ["goal_paused"] };
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
let session: string | null;
function render() {
  state.position = 0;
  const tree = QueuedRelayList({ sessionId: session });
  state.effects.splice(0).forEach(effect => effect());
  return tree;
}
function click() { elements(render()).find(el => el.type === "button")?.props.onClick?.(); }

beforeEach(() => {
  state.slots = []; state.effects = []; session = "A";
  api.get.mockReset(); api.cancel.mockReset();
  vi.stubGlobal("window", { setInterval: vi.fn(() => 1), clearInterval: vi.fn(), confirm: vi.fn(() => true), prompt: vi.fn(() => "담당 지시 변경으로 취소합니다") });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("담당 세션 전달 대기", () => {
  it("0건과 구 서버 404를 숨긴다", async () => {
    api.get.mockResolvedValueOnce({ relays: [] }).mockRejectedValueOnce(new ChatApiError(404, "missing"));
    render(); await flush(); expect(render()).toBeNull();
    session = "B"; render(); await flush(); expect(render()).toBeNull();
  });
  it("목록에 수신자, 내용, KST와 대기 사유를 표시한다", async () => {
    api.get.mockResolvedValue({ relays: [row] }); render(); await flush();
    const text = content(render());
    for (const expected of ["담당 세션 전달 대기 1건", "담당자", "지시 내용", "KST", "목표 일시 중지"]) expect(text).toContain(expected);
  });
  it.each([
    ["cancelled", "취소됨"], ["already_cancelled", "이미 취소됨"],
    ["already_delivered", "이미 전달되어 취소할 수 없으니 정정 지시를 보내십시오"],
    ["finished", "이미 종료됨"], ["not_found", "찾을 수 없음"],
  ])("%s 결과를 표시하고 다시 조회한다", async (status, expected) => {
    api.get.mockResolvedValueOnce({ relays: [row] }).mockResolvedValueOnce({ relays: [] });
    api.cancel.mockResolvedValue({ status }); render(); await flush(); click(); await flush();
    expect(content(render())).toContain(expected);
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(api.cancel).toHaveBeenCalledWith("A", "id-1", "담당 지시 변경으로 취소합니다");
  });
  it("처리 중 중복 클릭을 막고 서버 확인 전 항목을 유지한다", async () => {
    const pending = deferred<{ status: string }>();
    api.get.mockResolvedValue({ relays: [row] }); api.cancel.mockReturnValue(pending.promise);
    render(); await flush(); click(); click();
    expect(api.cancel).toHaveBeenCalledTimes(1); expect(content(render())).toContain("지시 내용");
    pending.resolve({ status: "cancelled" }); await flush();
  });
  it("통신 실패 시 항목과 재시도 안내를 유지한다", async () => {
    api.get.mockResolvedValue({ relays: [row] }); api.cancel.mockRejectedValue(new Error("offline"));
    render(); await flush(); click(); await flush();
    expect(content(render())).toContain("지시 내용"); expect(content(render())).toContain("통신 실패 (다시 시도)");
  });
  it("이전 세션의 늦은 조회 응답을 무시한다", async () => {
    const old = deferred<{ relays: typeof row[] }>();
    api.get.mockReturnValueOnce(old.promise).mockResolvedValueOnce({ relays: [{ ...row, question: "새 세션 지시" }] });
    render(); session = "B"; render(); await flush(); old.resolve({ relays: [row] }); await flush();
    expect(content(render())).toContain("새 세션 지시"); expect(content(render())).not.toContain("지시 내용");
  });
  it("짧은 사유는 서버 요청 전에 거부한다", async () => {
    api.get.mockResolvedValue({ relays: [row] }); vi.mocked(window.prompt).mockReturnValue("짧 음");
    render(); await flush(); click(); expect(api.cancel).not.toHaveBeenCalled();
    expect(content(render())).toContain("공백을 제외하고 5자 이상");
  });
});
