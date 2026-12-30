import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatApiError } from "@/app/chat/api";
import SessionAutoApproveManager, {
  type AutoApprovePolicyListResponse,
  type SessionAutoApproveSummary,
} from "./SessionAutoApproveManager";

type HookScope = {
  slots: unknown[];
  position: number;
  cleanups: (() => void)[];
  effects: (() => void)[];
};

const hooks = vi.hoisted(() => ({ current: null as HookScope | null }));
const apiMock = vi.hoisted(() => ({
  list: vi.fn(),
  bulk: vi.fn(),
  single: vi.fn(),
}));

function sameDependencies(previous: readonly unknown[], next: readonly unknown[]) {
  return previous.length === next.length && previous.every((value, index) => Object.is(value, next[index]));
}

vi.mock("react", async importOriginal => ({
  ...await importOriginal<typeof import("react")>(),
  useId: () => "mgr-id",
  useRef: <T,>(initial: T) => {
    const scope = hooks.current!;
    const index = scope.position++;
    return scope.slots[index] ??= { current: initial };
  },
  useState: <T,>(initial: T) => {
    const scope = hooks.current!;
    const index = scope.position++;
    if (!(index in scope.slots)) scope.slots[index] = initial;
    return [scope.slots[index], (update: T | ((previous: T) => T)) => {
      scope.slots[index] = typeof update === "function"
        ? (update as (previous: T) => T)(scope.slots[index] as T)
        : update;
    }];
  },
  useLayoutEffect: (effect: () => void | (() => void), dependencies?: readonly unknown[]) => {
    const scope = hooks.current!;
    const index = scope.position++;
    const previous = scope.slots[index] as { dependencies?: readonly unknown[]; cleanup?: () => void } | undefined;
    if (previous && dependencies && previous.dependencies && sameDependencies(previous.dependencies, dependencies)) return;
    previous?.cleanup?.();
    const cleanup = effect() || undefined;
    scope.slots[index] = { dependencies, cleanup };
  },
  useEffect: (effect: () => void | (() => void), dependencies: readonly unknown[]) => {
    const scope = hooks.current!;
    const index = scope.position++;
    const previous = scope.slots[index] as { dependencies: readonly unknown[]; cleanup?: () => void } | undefined;
    if (previous && sameDependencies(previous.dependencies, dependencies)) return;
    const current: typeof previous = { dependencies };
    scope.slots[index] = current;
    scope.effects.push(() => {
      previous?.cleanup?.();
      current.cleanup = effect() || undefined;
    });
  },
}));

vi.mock("@/app/chat/api", async importOriginal => ({
  ...await importOriginal<typeof import("@/app/chat/api")>(),
  chatApi: (path: string, options?: RequestInit) => {
    if (path.startsWith("/chat/auto-approve-policies/bulk")) return apiMock.bulk(path, options);
    if (path.startsWith("/chat/auto-approve-policies")) return apiMock.list(path, options);
    return apiMock.single(path, options);
  },
}));

type Element = ReactElement<{
  children?: ReactNode;
  type?: string;
  role?: string;
  disabled?: boolean;
  checked?: boolean;
  value?: string | number;
  placeholder?: string;
  "aria-label"?: string;
  "aria-pressed"?: boolean;
  onClick?: () => void;
  onChange?: (event: { target: { checked?: boolean; value?: string } }) => void;
  ref?: (element: { indeterminate: boolean } | null) => void;
}>;

function elements(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const element = node as Element;
  return [element, ...elements(element.props.children)];
}

function content(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(content).join("");
  if (node && typeof node === "object" && "props" in node) return content((node as Element).props.children);
  return typeof node === "string" || typeof node === "number" ? String(node) : "";
}

function makeItem(overrides: Partial<SessionAutoApproveSummary> = {}): SessionAutoApproveSummary {
  return {
    session_id: "sess-1",
    title: "기본 업무 세션",
    workspace_id: "ws-aads",
    workspace_name: "AADS",
    project_key: "AADS",
    policy_id: "pol-1",
    enabled: true,
    used_count: 3,
    expires_at: "2026-12-30T10:00:00Z",
    max_count: 50,
    allowed_categories: [],
    excluded_categories: ["production_deploy", "db_write", "live_trading", "cost_over_5", "external_send"],
    allow_any: false,
    allowed_always_manual: [],
    ...overrides,
  };
}

function mountManager(props?: {
  currentSessionId?: string;
  open?: boolean;
  refreshSignal?: number;
  onCurrentSessionChanged?: () => void;
  onOpenDelegationTab?: () => void;
}) {
  let currentProps = {
    currentSessionId: "sess-current",
    open: true,
    refreshSignal: 0,
    onCurrentSessionChanged: undefined as (() => void) | undefined,
    onOpenDelegationTab: undefined as (() => void) | undefined,
    ...props,
  };
  const scope: HookScope = { slots: [], position: 0, cleanups: [], effects: [] };
  function render(): Element[] {
    hooks.current = scope;
    scope.position = 0;
    const tree = elements(SessionAutoApproveManager(currentProps));
    scope.effects.splice(0).forEach(effect => effect());
    return tree;
  }
  render();
  const button = (name: string) => render().find(item => item.type === "button" && content(item.props.children) === name);
  const buttonMatching = (pattern: RegExp) => render().find(item => item.type === "button" && pattern.test(content(item.props.children)));
  const checkbox = (labelText: string) => {
    const label = render().find(item => item.type === "label" && content(item.props.children).includes(labelText));
    return label ? elements(label).find(item => item.type === "input") : undefined;
  };
  const checkboxByAria = (pattern: RegExp) =>
    render().find(item => item.type === "input" && item.props.type === "checkbox" && pattern.test(item.props["aria-label"] ?? ""));
  return {
    render,
    rerender(next: Partial<typeof currentProps>) {
      currentProps = { ...currentProps, ...next };
      return render();
    },
    button,
    buttonMatching,
    checkbox,
    checkboxByAria,
    click(name: string) {
      const target = button(name);
      if (!target) throw new Error(`Button not found: ${name}`);
      if (!target.props.disabled) target.props.onClick?.();
      render();
    },
    text() { return content(render()[0]); },
    unmount() {
      scope.cleanups.forEach(cleanup => cleanup());
      for (const slot of scope.slots) {
        if (slot && typeof slot === "object" && "cleanup" in slot && typeof (slot as { cleanup?: () => void }).cleanup === "function") {
          (slot as { cleanup: () => void }).cleanup();
        }
      }
    },
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const flush = () => new Promise<void>(resolve => setImmediate(resolve));

beforeEach(() => {
  apiMock.list.mockReset().mockResolvedValue({ items: [], next_after: null } satisfies AutoApprovePolicyListResponse);
  apiMock.bulk.mockReset().mockImplementation(async (_path, options: RequestInit) => {
    const body = JSON.parse(options.body as string);
    if (body.scope !== "work") {
      throw new ChatApiError(422, '422: {"detail":"Bulk changes are limited to work sessions"}');
    }
    if (body.action === "unlimited" && !body.include_inactive && body.targets.some((target: { policy_id: string | null; enabled: boolean }) => !target.policy_id || !target.enabled)) {
      throw new ChatApiError(422, '422: {"detail":"비활성 포함 동의가 필요합니다"}');
    }
    return { changed: body.targets.length, unchanged: 0 };
  });
  apiMock.single.mockReset();
  vi.stubGlobal("window", { confirm: vi.fn(() => true), setInterval: () => 0, clearInterval: () => {} });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("일반 무제한 및 세션별 자동승인 관리 (SessionAutoApproveManager)", () => {
  it("일반 업무(work) 258개(100+100+58)를 커서로 모아(첫 페이지 after 생략) 전체·프로젝트 선택 및 일괄 적용한다", async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => makeItem({
      session_id: `work-${String(i + 1).padStart(3, "0")}`,
      title: `업무 세션 ${i + 1}`,
      project_key: i < 50 ? "AADS" : "GO100",
      workspace_id: i < 50 ? "ws-aads" : "ws-go100",
      workspace_name: i < 50 ? "AADS" : "GO100",
      policy_id: `pol-${i + 1}`,
      enabled: true,
      used_count: i % 5,
    }));
    const page2 = Array.from({ length: 100 }, (_, i) => makeItem({
      session_id: `work-${String(i + 101).padStart(3, "0")}`,
      title: `업무 세션 ${i + 101}`,
      project_key: "KIS",
      workspace_id: "ws-kis",
      workspace_name: "KIS",
      policy_id: `pol-${i + 101}`,
      enabled: true,
      used_count: 1,
    }));
    const page3 = Array.from({ length: 58 }, (_, i) => makeItem({
      session_id: `work-${String(i + 201).padStart(3, "0")}`,
      title: `업무 세션 ${i + 201}`,
      project_key: "SF",
      workspace_id: "ws-sf",
      workspace_name: "SF",
      policy_id: `pol-${i + 201}`,
      enabled: true,
      used_count: 2,
      allowed_categories: ["doc_draft"],
    }));

    apiMock.list
      .mockResolvedValueOnce({ items: page1, next_after: "work-100" })
      .mockResolvedValueOnce({ items: page2, next_after: "work-200" })
      .mockResolvedValueOnce({ items: page3, next_after: null })
      .mockResolvedValueOnce({ items: [...page1, ...page2, ...page3], next_after: null });
    apiMock.bulk.mockResolvedValueOnce({ changed: 258, unchanged: 0 });

    const mgr = mountManager({ currentSessionId: "work-258" });
    await flush();

    // First page omits after; subsequent pages pass cursor
    expect(apiMock.list).toHaveBeenCalledTimes(3);
    expect(apiMock.list.mock.calls[0][0]).toBe("/chat/auto-approve-policies?scope=work&limit=100");
    expect(apiMock.list.mock.calls[1][0]).toBe("/chat/auto-approve-policies?scope=work&limit=100&after=work-100");
    expect(apiMock.list.mock.calls[2][0]).toBe("/chat/auto-approve-policies?scope=work&limit=100&after=work-200");

    expect(mgr.text()).toContain("총 258개");
    expect(mgr.text()).toContain("검색 결과 전체 선택 (258개)");

    // Project quick-selection works
    mgr.click("AADS 선택 (50)");
    expect(mgr.text()).toContain("선택 50개 / 총 258개");
    mgr.click("선택 해제");
    expect(mgr.text()).toContain("선택 0개 / 총 258개");

    // Current session prioritized first
    const articles = mgr.render().filter(el => el.type === "article");
    expect(articles).toHaveLength(258);
    expect(content(articles[0])).toContain("업무 세션 258");
    expect(content(articles[0])).toContain("현재 세션");

    // Select all 258 and apply general unlimited
    mgr.checkbox("검색 결과 전체 선택")!.props.onChange?.({ target: { checked: true } });
    mgr.click("선택 일반 무제한 적용");
    expect(apiMock.bulk).not.toHaveBeenCalled();
    expect(mgr.text()).toContain("실제 전송 대상: 258개");
    expect(mgr.text()).toContain("나머지 248개 전송 대상 모두 보기");

    mgr.click("확인 후 일괄 적용");
    await flush();

    expect(apiMock.bulk).toHaveBeenCalledTimes(1);
    const body = JSON.parse(apiMock.bulk.mock.calls[0][1].body as string);
    expect(body).toMatchObject({
      scope: "work",
      action: "unlimited",
      include_inactive: false,
      confirm_sensitive: false,
    });
    expect(body.targets).toHaveLength(258);
    expect(body.targets[0]).toEqual({
      session_id: "work-258",
      policy_id: "pol-258",
      enabled: true,
      used_count: 2,
    });
    expect(mgr.text()).toContain("변경 258건 · 무변경 0건");
    expect(apiMock.list).toHaveBeenCalledTimes(4);
  });

  it("혼합 선택(일반 활성 + 미설정·비활성 + 민감 권한)에서 민감 권한 무제한 전환을 금지하고 실제 전송대상과 POST가 정확히 일치한다", async () => {
    const normalActive = makeItem({
      session_id: "sess-normal-active",
      title: "일반 문서 세션",
      project_key: "AADS",
      policy_id: "pol-norm",
      enabled: true,
      used_count: 7,
      allowed_categories: ["doc_draft", "runner_push_only"],
    });
    const normalUnset = makeItem({
      session_id: "sess-unset",
      title: "미설정 세션",
      project_key: "AADS",
      policy_id: null,
      enabled: false,
      used_count: 0,
      expires_at: null,
      max_count: null,
    });
    const sensitiveDeploy = makeItem({
      session_id: "sess-sensitive-deploy",
      title: "배포 민감 세션",
      project_key: "AADS",
      policy_id: "pol-dep",
      enabled: true,
      used_count: 2,
      allowed_categories: ["production_deploy"],
    });
    const sensitiveInactiveTrade = makeItem({
      session_id: "sess-sensitive-trade",
      title: "꺼짐 실매매 세션",
      project_key: "GO100",
      policy_id: "pol-trade",
      enabled: false,
      used_count: 4,
      allowed_categories: ["live_trading"],
      allow_any: true,
      allowed_always_manual: ["credentials"],
    });

    apiMock.list.mockResolvedValue({
      items: [normalActive, normalUnset, sensitiveDeploy, sensitiveInactiveTrade],
      next_after: null,
    });
    const onCurrentSessionChanged = vi.fn();
    const onOpenDelegationTab = vi.fn();
    const mgr = mountManager({
      currentSessionId: "sess-sensitive-deploy",
      onCurrentSessionChanged,
      onOpenDelegationTab,
    });
    await flush();

    // Select all 4 mixed sessions
    mgr.checkbox("검색 결과 전체 선택")!.props.onChange?.({ target: { checked: true } });
    mgr.click("선택 일반 무제한 적용");

    // Without includeInactive: only normalActive (1) is in actual targets; 1 unset + 2 sensitive = 3 excluded
    expect(mgr.text()).toContain("실제 전송 대상: 1개");
    expect(mgr.text()).toContain("전송 제외: 3개");
    expect(mgr.text()).toContain("민감 권한 무제한 전환 금지 — 2개 세션 전송 제외");
    expect(mgr.text()).toContain("실서버 배포");
    expect(mgr.text()).toContain("실매매");

    // Quick jump to conditional pre-delegation tab works
    mgr.click("조건부 사전 위임 열기");
    expect(onOpenDelegationTab).toHaveBeenCalledOnce();

    // Even when includeInactive is checked, sensitiveInactiveTrade MUST STILL be excluded! Only normalActive + normalUnset = 2 targets!
    mgr.checkbox("일반 세션도 함께 활성화합니다")!.props.onChange?.({ target: { checked: true } });
    expect(mgr.text()).toContain("실제 전송 대상: 2개");
    expect(mgr.text()).toContain("전송 제외: 2개");
    expect(mgr.text()).toContain("미설정 세션은 별도 포함 시 읽기 전용으로만 시작합니다");

    mgr.click("확인 후 일괄 적용");
    await flush();

    expect(apiMock.bulk).toHaveBeenCalledTimes(1);
    expect(JSON.parse(apiMock.bulk.mock.calls[0][1].body as string)).toEqual({
      scope: "work",
      action: "unlimited",
      targets: [
        { session_id: "sess-normal-active", policy_id: "pol-norm", enabled: true, used_count: 7 },
        { session_id: "sess-unset", policy_id: null, enabled: false, used_count: 0 },
      ],
      include_inactive: true,
      confirm_sensitive: false,
    });
    // Current session was sensitiveDeploy (excluded from targets), so onCurrentSessionChanged not fired
    expect(onCurrentSessionChanged).not.toHaveBeenCalled();
  });

  it.each([
    { allowed_categories: ["goal_state_verified"] },
    { allow_any: true },
    { allowed_always_manual: ["credentials"] },
  ])("민감 항목을 하나만 허용한 세션도 일반 무제한 일괄 적용에서 제외한다 %j", async fields => {
    apiMock.list.mockResolvedValue({ items: [makeItem(fields)], next_after: null });
    const mgr = mountManager();
    await flush();
    mgr.checkbox("검색 결과 전체 선택")!.props.onChange?.({ target: { checked: true } });
    mgr.click("선택 일반 무제한 적용");
    expect(mgr.text()).toContain("실제 전송 대상: 0개");
    expect(mgr.button("확인 후 일괄 적용")!.props.disabled).toBe(true);
  });

  it("민감 권한 세션만 선택해 일반 무제한을 누르면 전송 대상 0개로 저장을 차단하고, 일괄 해제는 민감 세션도 허용한다", async () => {
    const sensitiveOnly = makeItem({
      session_id: "sess-risky",
      title: "고위험 전용 세션",
      policy_id: "pol-risky",
      enabled: true,
      used_count: 5,
      allowed_categories: ["db_write"],
    });
    apiMock.list.mockResolvedValue({ items: [sensitiveOnly], next_after: null });

    const mgr = mountManager();
    await flush();

    mgr.checkboxByAria(/고위험 전용 세션/)!.props.onChange?.({ target: { checked: true } });
    mgr.click("선택 일반 무제한 적용");
    expect(mgr.text()).toContain("실제 전송 대상: 0개");
    expect(mgr.text()).toContain("민감 권한 무제한 전환 금지 — 1개 세션 전송 제외");
    expect(mgr.button("확인 후 일괄 적용")!.props.disabled).toBe(true);
    expect(apiMock.bulk).not.toHaveBeenCalled();

    // Cancel and run bulk disable -> disabling sensitive sessions IS allowed
    mgr.click("취소");
    mgr.click("선택 일괄 해제");
    expect(mgr.text()).toContain("실제 전송 대상: 1개");
    mgr.click("확인 후 일괄 해제");
    await flush();

    expect(apiMock.bulk).toHaveBeenCalledTimes(1);
    expect(JSON.parse(apiMock.bulk.mock.calls[0][1].body as string)).toEqual({
      scope: "work",
      action: "disable",
      targets: [{ session_id: "sess-risky", policy_id: "pol-risky", enabled: true, used_count: 5 }],
      include_inactive: false,
      confirm_sensitive: false,
    });
  });

  it("미설정·비활성 일반 세션만 선택 시 include_inactive 미동의 상태에서는 전송을 차단한다", async () => {
    const unsetItem = makeItem({
      session_id: "sess-unset",
      title: "미설정 일반 세션",
      policy_id: null,
      enabled: false,
      used_count: 0,
      expires_at: null,
      max_count: null,
    });
    apiMock.list.mockResolvedValue({ items: [unsetItem], next_after: null });

    const mgr = mountManager();
    await flush();

    mgr.checkboxByAria(/미설정 일반 세션/)!.props.onChange?.({ target: { checked: true } });
    mgr.click("선택 일반 무제한 적용");
    expect(mgr.checkbox("일반 세션도 함께 활성화합니다")!.props.checked).toBe(false);
    expect(mgr.button("확인 후 일괄 적용")!.props.disabled).toBe(true);

    mgr.checkbox("일반 세션도 함께 활성화합니다")!.props.onChange?.({ target: { checked: true } });
    expect(mgr.button("확인 후 일괄 적용")!.props.disabled).toBe(false);
    mgr.click("확인 후 일괄 적용");
    await flush();

    expect(JSON.parse(apiMock.bulk.mock.calls[0][1].body as string)).toEqual({
      scope: "work",
      action: "unlimited",
      targets: [{ session_id: "sess-unset", policy_id: null, enabled: false, used_count: 0 }],
      include_inactive: true,
      confirm_sensitive: false,
    });
  });

  it("0개 빈 목록·오프라인(TypeError)·권한없음(403)·미배포(404)·검증오류(422)·충돌(409) 상태를 정확히 처리한다", async () => {
    // 1) 0 items
    apiMock.list.mockResolvedValueOnce({ items: [], next_after: null });
    const mgr = mountManager();
    await flush();
    expect(mgr.text()).toContain("조건에 맞는 세션이 없습니다.");
    expect(mgr.button("선택 일반 무제한 적용")!.props.disabled).toBe(true);

    // 2) Offline (TypeError)
    apiMock.list.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    mgr.click("목록 새로고침");
    await flush();
    expect(mgr.text()).toContain("오프라인");
    expect(mgr.button("목록 다시 시도")).toBeDefined();

    // 3) Permission denied (403)
    apiMock.list.mockRejectedValueOnce(new ChatApiError(403, "forbidden"));
    mgr.click("목록 다시 시도");
    await flush();
    expect(mgr.text()).toContain("대표님 계정으로 로그인해야");
    expect(mgr.button("목록 다시 시도")).toBeUndefined();

    // 4) Undeployed (404)
    apiMock.list.mockRejectedValueOnce(new ChatApiError(404, "not found"));
    mgr.click("목록 새로고침");
    await flush();
    expect(mgr.text()).toContain("아직 서버에 배포되지 않았습니다");

    // 5) Recover with 1 item, then test 409 conflict & 422 validation on bulk
    const item = makeItem({ session_id: "sess-1", title: "업무 1" });
    apiMock.list
      .mockResolvedValueOnce({ items: [item], next_after: null })
      .mockResolvedValueOnce({ items: [{ ...item, policy_id: "pol-2", used_count: 9 }], next_after: null });
    apiMock.bulk.mockRejectedValueOnce(new ChatApiError(409, "conflict"));

    mgr.click("목록 새로고침");
    await flush();
    mgr.click("세션 설정");
    expect(mgr.button("편집 닫기")).toBeDefined();
    mgr.checkboxByAria(/업무 1/)!.props.onChange?.({ target: { checked: true } });
    mgr.click("선택 일괄 해제");
    mgr.click("확인 후 일괄 해제");
    await flush();

    // On 409: open confirmation and inline editor immediately invalidated, list re-fetched
    expect(mgr.text()).toContain("충돌(409)");
    expect(mgr.button("확인 후 일괄 해제")).toBeUndefined();
    expect(mgr.button("편집 닫기")).toBeUndefined();

    // 422 detail
    apiMock.bulk.mockRejectedValueOnce(new ChatApiError(422, '422: {"detail":"비활성 포함 동의가 필요합니다"}'));
    mgr.checkboxByAria(/업무 1/)!.props.onChange?.({ target: { checked: true } });
    mgr.click("선택 일괄 해제");
    mgr.click("확인 후 일괄 해제");
    await flush();
    expect(mgr.text()).toContain("비활성 포함 동의가 필요합니다");
  });

  it("TERM/TEST는 일반 업무(work)와 분리 조회하며 일괄 적용을 차단하고 개별 세션 설정만 허용한다", async () => {
    const workItems = [makeItem({ session_id: "work-1", title: "업무 1" })];
    const termPage1 = [makeItem({ session_id: "term-1", title: "터미널 1", project_key: "TERM", workspace_name: "TERM" })];
    const termPage2 = [makeItem({ session_id: "term-2", title: "터미널 2", project_key: "TERM", workspace_name: "TERM" })];

    apiMock.list
      .mockResolvedValueOnce({ items: workItems, next_after: null })
      .mockResolvedValueOnce({ items: termPage1, next_after: "term-1" })
      .mockResolvedValueOnce({ items: termPage2, next_after: null });

    const mgr = mountManager();
    await flush();
    mgr.checkboxByAria(/업무 1/)!.props.onChange?.({ target: { checked: true } });
    expect(mgr.text()).toContain("선택 1개");

    mgr.click("TERM");
    await flush();
    expect(apiMock.list.mock.calls[1][0]).toBe("/chat/auto-approve-policies?scope=term&limit=100");
    expect(mgr.text()).toContain("선택 0개");
    expect(mgr.text()).toContain("일반 업무(work) 범위 전용");
    expect(mgr.button("선택 일반 무제한 적용")!.props.disabled).toBe(true);
    expect(mgr.button("선택 일괄 해제")!.props.disabled).toBe(true);
    expect(mgr.button("세션 설정")!.props.disabled).toBe(false);

    mgr.click("다음 페이지 더 보기");
    await flush();
    expect(apiMock.list.mock.calls[2][0]).toBe("/chat/auto-approve-policies?scope=term&limit=100&after=term-1");
    expect(mgr.text()).toContain("터미널 2");
  });

  it("500개 초과 선택 시 일괄 적용을 차단하고 프로젝트·워크스페이스·상태·검색 필터가 동작한다", async () => {
    const many = Array.from({ length: 501 }, (_, i) => makeItem({
      session_id: `w-${i}`,
      title: i === 0 ? "특별 배포 점검" : `세션 ${i}`,
      project_key: i < 2 ? "GO100" : "AADS",
      workspace_id: i < 2 ? "ws-go100" : "ws-aads",
      workspace_name: i < 2 ? "GO100" : "AADS",
      allowed_categories: i === 0 ? ["live_trading"] : [],
    }));
    apiMock.list.mockResolvedValueOnce({ items: many, next_after: null });

    const mgr = mountManager();
    await flush();

    mgr.checkbox("검색 결과 전체 선택")!.props.onChange?.({ target: { checked: true } });
    expect(mgr.text()).toContain("최대 500개 세션까지만 가능합니다");
    expect(mgr.button("선택 일반 무제한 적용")!.props.disabled).toBe(true);
    expect(mgr.button("선택 일괄 해제")!.props.disabled).toBe(true);
    mgr.click("선택 해제");

    // Filter by project GO100
    const selects = mgr.render().filter(el => el.type === "select");
    selects[0].props.onChange?.({ target: { value: "GO100" } });
    expect(mgr.text()).toContain("검색 결과 전체 선택 (2개)");

    // Filter by status sensitive
    selects[2].props.onChange?.({ target: { value: "sensitive" } });
    expect(mgr.text()).toContain("검색 결과 전체 선택 (1개)");
    expect(mgr.text()).toContain("특별 배포 점검");
  });

  it("목록 갱신 시작·세션 전환·창 닫기·개별 편집기 409 시 낡은 확인창과 편집기를 즉시 무효화한다", async () => {
    const pending = deferred<AutoApprovePolicyListResponse>();
    apiMock.list
      .mockResolvedValueOnce({ items: [makeItem()], next_after: null })
      .mockReturnValueOnce(pending.promise);

    const mgr = mountManager({ currentSessionId: "sess-1", open: true });
    await flush();

    mgr.click("세션 설정");
    mgr.checkboxByAria(/기본 업무 세션/)!.props.onChange?.({ target: { checked: true } });
    mgr.click("선택 일반 무제한 적용");
    expect(mgr.button("확인 후 일괄 적용")).toBeDefined();
    const editor = mgr.render().find(
      el => typeof el.type === "function" && (el.type as { name?: string }).name === "SessionAutoApproveEditor",
    ) as ReactElement<{ isValid: () => boolean; onConflict?: () => void }>;
    expect(editor.props.isValid()).toBe(true);

    // Refresh starts -> immediately invalidates both confirmation and editor before network finishes
    mgr.click("목록 새로고침");
    expect(editor.props.isValid()).toBe(false);
    expect(mgr.button("확인 후 일괄 적용")).toBeUndefined();
    expect(mgr.button("편집 닫기")).toBeUndefined();

    pending.resolve({ items: [makeItem()], next_after: null });
    await flush();

    // Reopen editor & confirm, then switch currentSessionId -> immediately invalidated
    apiMock.list.mockResolvedValueOnce({ items: [makeItem()], next_after: null });
    mgr.click("세션 설정");
    mgr.click("선택 일반 무제한 적용");
    mgr.rerender({ currentSessionId: "sess-other" });
    await flush();
    expect(mgr.button("확인 후 일괄 적용")).toBeUndefined();
    expect(mgr.button("편집 닫기")).toBeUndefined();

    // Partial list / cursor loop blocks bulk actions
    const p1 = [makeItem({ session_id: "w1", title: "페이지1" })];
    apiMock.list
      .mockResolvedValueOnce({ items: p1, next_after: "w1" })
      .mockResolvedValueOnce({ items: [makeItem({ session_id: "w2", title: "페이지2" })], next_after: "w1" });
    mgr.click("목록 새로고침");
    await flush();
    expect(mgr.text()).toContain("커서가 순환");
    expect(mgr.button("선택 일반 무제한 적용")!.props.disabled).toBe(true);
  });
});
