import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const probe = vi.hoisted(() => ({ states: [] as unknown[], index: 0, effect: undefined as undefined | (() => void), ref: { current: false }, get: vi.fn(), generate: vi.fn() }));
vi.mock("react", async (original) => {
  const actual = await original<typeof import("react")>();
  return { ...actual, useState: (initial: unknown) => {
    const i = probe.index++;
    if (!(i in probe.states)) probe.states[i] = initial;
    return [probe.states[i], (value: unknown) => { probe.states[i] = typeof value === "function" ? (value as (old: unknown) => unknown)(probe.states[i]) : value; }];
  }, useRef: () => probe.ref, useEffect: (fn: () => void) => { probe.effect = fn; } };
});
vi.mock("@/lib/api", () => ({ api: { getServerSecrets: probe.get, generateServerSecret: probe.generate } }));
import ServerSecrets, { secretError } from "../../src/app/agent-vault/ServerSecrets";

type Node = ReactElement<{ children?: ReactNode; [key: string]: unknown }>;
const item = { name: "GOAL_POLICY_SECRET", display_name: "배정 변경안 서명 키", configured: false, source: "none", created_at: null };
function find(node: ReactNode, predicate: (el: Node) => boolean, out: Node[] = []): Node[] {
  if (Array.isArray(node)) node.forEach((child) => find(child, predicate, out));
  else if (node && typeof node === "object" && "props" in node) { const el = node as Node; if (predicate(el)) out.push(el); find(el.props.children, predicate, out); }
  return out;
}
function render() { probe.index = 0; return ServerSecrets() as Node; }
function button(tree: Node, label: string) { return find(tree, (el) => el.type === "button" && el.props.children === label)[0]; }
async function load() { render(); probe.effect?.(); await vi.waitFor(() => expect(probe.states[1]).toBe(false)); return render(); }
function open() { (button(render(), "키 생성").props.onClick as () => void)(); return render(); }
function input(value: string) { const el = find(render(), (node) => node.type === "input")[0]; (el.props.onChange as (event: unknown) => void)({ target: { value } }); }
function submit() { return (find(render(), (node) => node.type === "form")[0].props.onSubmit as (event: unknown) => Promise<void>)({ preventDefault() {} }); }

beforeEach(() => { probe.states = []; probe.index = 0; probe.ref.current = false; probe.get.mockReset().mockResolvedValue({ ok: true, data: { secrets: [item] } }); probe.generate.mockReset(); });
describe("서버 비밀값 화면", () => {
  it("미설정, 본인 확인, 완료, 비밀번호 오류 상태와 라벨을 표시한다", async () => {
    let tree = await load(); expect(button(tree, "키 생성")).toBeDefined();
    tree = open(); expect(find(tree, (e) => e.type === "label" && e.props.htmlFor === "server-secret-password")).toHaveLength(1);
    expect(find(tree, (e) => e.type === "input")[0].props).toMatchObject({ type: "password", autoComplete: "current-password" });
    input("wrong"); probe.generate.mockResolvedValueOnce({ ok: false, status: 403, code: "invalid_password" }); await submit();
    expect(probe.states[5]).toBe(""); expect(find(render(), (e) => e.props.role === "alert")[0].props.children).toContain("비밀번호가 맞지 않습니다");
    input("correct"); probe.generate.mockResolvedValueOnce({ ok: true, data: { secret: { ...item, configured: true, source: "vault", created_at: "2026-12-29T01:00:00Z" } } }); await submit();
    tree = render(); expect(probe.states[5]).toBe(""); expect(button(tree, "키 생성")).toBeUndefined();
    const html = renderToStaticMarkup(tree); expect(html).toContain("암호 저장소"); expect(html).toContain("KST"); expect(html).not.toContain("GOAL_POLICY_SECRET");
  });
  it("취소하면 비밀번호를 지운다", async () => { await load(); open(); input("secret"); (button(render(), "취소").props.onClick as () => void)(); expect(probe.states[5]).toBe(""); });
  it("중복 제출은 한 번만 요청한다", async () => {
    await load(); open(); input("secret"); let resolve!: (value: unknown) => void;
    probe.generate.mockReturnValue(new Promise((r) => { resolve = r; })); const first = submit(); const second = submit(); expect(probe.generate).toHaveBeenCalledTimes(1);
    resolve({ ok: false, status: 403, code: "invalid_password" }); await Promise.all([first, second]); expect(probe.states[5]).toBe("");
  });
  it.each(["server_secret_store_unavailable", "network", "not_found"])("조회 실패 %s 는 생성 버튼을 숨긴다", async (code) => {
    probe.get.mockResolvedValue({ ok: false, status: code === "not_found" ? 404 : 503, code }); const tree = await load(); expect(button(tree, "키 생성")).toBeUndefined(); expect(button(tree, "다시 시도")).toBeDefined();
  });
  it.each([
    ["invalid_password", "비밀번호가 맞지 않습니다"], ["human_admin_session_required", "관리자 로그인"], ["password_required", "비밀번호를 입력"],
    ["too_many_attempts", "30초"], ["secret_already_configured", "이미 설정"], ["server_secret_store_unavailable", "저장소를 사용할 수 없습니다"],
  ])("오류 %s 를 안내한다", (code, message) => { expect(secretError({ ok: false, status: 403, code, retryAfter: "30" })).toContain(message); });
  it.each([
    [403, "human_admin_session_required", "관리자 로그인"], [422, "password_required", "비밀번호를 입력"], [429, "too_many_attempts", "30초"],
  ])("생성 오류 %s %s 후 비밀번호를 지우고 안내한다", async (status, code, message) => {
    await load(); open(); input("secret"); probe.generate.mockResolvedValue({ ok: false, status, code, retryAfter: "30" }); await submit();
    expect(probe.states[5]).toBe(""); expect(find(render(), (e) => e.props.role === "alert")[0].props.children).toContain(message);
  });
  it("환경설정에서 설정된 항목은 저장 위치만 표시한다", async () => {
    probe.get.mockResolvedValue({ ok: true, data: { secrets: [{ ...item, configured: true, source: "env" }] } });
    const html = renderToStaticMarkup(await load()); expect(html).toContain("서버 환경설정"); expect(html).not.toContain("키 생성");
  });
  it("이미 설정된 경우 목록을 다시 조회한다", async () => { await load(); open(); input("secret"); probe.generate.mockResolvedValue({ ok: false, status: 409, code: "secret_already_configured" }); await submit(); expect(probe.get).toHaveBeenCalledTimes(2); expect(probe.states[5]).toBe(""); });
  it("생성 중 저장소 오류는 상태를 숨기고 재시도만 제공한다", async () => { await load(); open(); input("secret"); probe.generate.mockResolvedValue({ ok: false, status: 503, code: "server_secret_store_unavailable" }); await submit(); expect(probe.states[5]).toBe(""); expect(button(render(), "키 생성")).toBeUndefined(); expect(button(render(), "다시 시도")).toBeDefined(); });
  it.each([[500, ""], [502, ""], [504, "gateway"]])("생성 중 알 수 없는 오류 %s 는 상태를 숨기고 재시도만 제공한다", async (status, code) => {
    await load(); open(); input("secret"); probe.generate.mockResolvedValue({ ok: false, status, code }); await submit();
    expect(probe.states[5]).toBe(""); expect(find(render(), (e) => e.type === "form")).toHaveLength(0);
    expect(button(render(), "키 생성")).toBeUndefined(); expect(button(render(), "다시 시도")).toBeDefined();
  });
  it("열면 입력칸에, Escape 로 닫으면 생성 버튼에 포커스를 두고 비밀번호를 지운다", async () => {
    await load(); const tree = open(); expect(find(tree, (e) => e.type === "input")[0].props.autoFocus).toBe(true);
    input("secret"); (find(render(), (e) => e.type === "form")[0].props.onKeyDown as (event: unknown) => void)({ key: "Escape" });
    expect(probe.states[5]).toBe(""); expect(button(render(), "키 생성").props.autoFocus).toBe(true); expect(probe.generate).not.toHaveBeenCalled();
  });
});
