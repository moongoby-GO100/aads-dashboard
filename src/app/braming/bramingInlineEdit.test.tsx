import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const probe = vi.hoisted(() => ({ values: [] as unknown[], index: 0, refs: [] as Array<{ current: boolean }>, refIndex: 0 }));
vi.mock("react", async (original) => {
  const actual = await original<typeof import("react")>();
  return { ...actual, useState: (initial: unknown) => {
    const i = probe.index++;
    if (!(i in probe.values)) probe.values[i] = initial;
    return [probe.values[i], (value: unknown) => { probe.values[i] = value; }];
  }, useRef: (initial: boolean) => probe.refs[probe.refIndex++] ??= { current: initial } };
});
import { BramingNodeComponent, editKey, saveDecision, updateSelectedNode } from "./components/BramingNode";

type Element = ReactElement<{ children?: ReactNode; [key: string]: unknown }>;
function find(node: ReactNode, predicate: (element: Element) => boolean): Element[] {
  if (Array.isArray(node)) return node.flatMap((child) => find(child, predicate));
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const element = node as Element;
  return [...(predicate(element) ? [element] : []), ...find(element.props.children, predicate)];
}
const update = vi.fn();
const editing = vi.fn();
const props = { data: { nodeId: "a", label: "제목", content: "내용", nodeType: "topic", onUpdateContent: update, onEditing: editing }, selected: true };
const render = () => { probe.index = 0; probe.refIndex = 0; return BramingNodeComponent(props as never) as Element; };
const button = (tree: Element, label: string) => find(tree, (el) => el.props["aria-label"] === label)[0];
const open = () => { (button(render(), "수정").props.onClick as (e: unknown) => void)({ stopPropagation() {} }); };
const setValue = (label: string, value: string) => { (button(render(), label).props.onChange as (e: unknown) => void)({ target: { value } }); };

beforeEach(() => { probe.values = []; probe.refs = []; update.mockReset(); editing.mockReset(); });
describe("인라인 편집", () => {
  it("상자 영역을 더블클릭하면 편집을 연다", () => {
    const tree = render();
    const target = { closest: () => null };
    (tree.props.onClickCapture as (e: unknown) => void)({ detail: 1, target });
    (tree.props.onDoubleClick as (e: unknown) => void)({ target, stopPropagation() {} });
    expect(button(render(), "제목")).toBeDefined();
  });
  it.each(["수정", "저장", "취소", "상자 삭제", "접기"]) ("%s 버튼에서 시작한 더블클릭은 편집을 다시 열지 않는다", async (name) => {
    const customProps = { ...props, data: { ...props.data, nodeType: "idea", childCount: 1, onToggleCollapse: vi.fn(), onDelete: vi.fn() } };
    const draw = () => { probe.index = 0; probe.refIndex = 0; return BramingNodeComponent(customProps as never) as Element; };
    if (name === "저장" || name === "취소") (button(draw(), "수정").props.onClick as (e: unknown) => void)({ stopPropagation() {} });
    const tree = draw();
    const targetButton = name === "접기" ? find(tree, (el) => typeof el.props.title === "string" && el.props.title.startsWith("접기"))[0] : button(tree, name);
    const buttonTarget = { closest: () => ({}) };
    const areaTarget = { closest: () => null };
    (tree.props.onClickCapture as (e: unknown) => void)({ detail: 1, target: buttonTarget });
    await (targetButton.props.onClick as (e: unknown) => unknown)({ stopPropagation() {} });
    const next = draw();
    (next.props.onClickCapture as (e: unknown) => void)({ detail: 2, target: areaTarget });
    (next.props.onDoubleClick as (e: unknown) => void)({ target: areaTarget, stopPropagation() {} });
    expect(editing).toHaveBeenCalledTimes(name === "수정" || name === "저장" || name === "취소" ? (name === "수정" ? 1 : 2) : 0);
    if (name === "저장" || name === "취소" || name === "상자 삭제" || name === "접기") expect(button(draw(), "제목")).toBeUndefined();
  });
  it("선택한 topic의 수정 버튼으로 입력 화면을 표시한다", () => {
    open(); const tree = render();
    expect(button(tree, "제목")).toBeDefined(); expect(button(tree, "내용")).toBeDefined();
    expect(tree.props.style).toMatchObject({ minWidth: "320px", borderRadius: "12px" });
    expect(editing).toHaveBeenCalledWith("a");
  });
  it("빈 제목은 차단하고 변경이 없으면 요청 없이 닫는다", async () => {
    open(); setValue("제목", "  ");
    expect(button(render(), "저장").props.disabled).toBe(true);
    expect(saveDecision(" ", "내용", "제목", "내용")).toBe("invalid");
    setValue("제목", "제목"); await (button(render(), "저장").props.onClick as () => Promise<void>)();
    expect(update).not.toHaveBeenCalled(); expect(button(render(), "수정")).toBeDefined();
  });
  it("저장 성공 시 닫고 실패 시 입력과 오류를 유지한다", async () => {
    open(); setValue("제목", "새 제목"); update.mockResolvedValueOnce(false);
    await (button(render(), "저장").props.onClick as () => Promise<void>)();
    expect(button(render(), "제목").props.value).toBe("새 제목");
    expect(find(render(), (el) => el.props.role === "alert")).toHaveLength(1);
    update.mockResolvedValueOnce(true);
    await (button(render(), "저장").props.onClick as () => Promise<void>)();
    expect(update).toHaveBeenCalledWith("a", "새 제목", "내용");
    expect(button(render(), "수정")).toBeDefined();
  });
  it("한글 조합 중 Enter와 Esc를 무시한다", () => {
    expect(editKey("Enter", true, false, true)).toBeNull();
    expect(editKey("Escape", false, false, true)).toBeNull();
    expect(editKey("Enter", false, true, false)).toBe("save");
    expect(editKey("Escape", false, false, false)).toBe("cancel");
  });
  it("다른 상자를 저장해도 선택 패널을 바꾸지 않는다", () => {
    const node = { id: "b", label: "다른 제목", content: "다른 내용" };
    expect(updateSelectedNode(node, "a", "새 제목", "새 내용")).toBe(node);
    expect(updateSelectedNode(node, "b", "새 제목", "새 내용")).toEqual({ id: "b", label: "새 제목", content: "새 내용" });
  });
});
