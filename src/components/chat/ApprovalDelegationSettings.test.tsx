import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatApiError } from "@/app/chat/api";
import ApprovalDelegationSettings, {
  DELEGATION_ACTIONS,
  type DelegationDraftInput,
  validateAndBuildGrant,
  type DelegationGrant,
  type DelegationStateResponse,
} from "./ApprovalDelegationSettings";

type HookScope = {
  slots: unknown[];
  position: number;
  cleanups: (() => void)[];
  effects: (() => void)[];
};

const hooks = vi.hoisted(() => ({ current: null as HookScope | null }));
const apiMock = vi.hoisted(() => ({
  getDelegations: vi.fn(),
  postDelegations: vi.fn(),
  listPolicies: vi.fn(),
}));

function sameDependencies(previous: readonly unknown[], next: readonly unknown[]) {
  return previous.length === next.length && previous.every((value, index) => Object.is(value, next[index]));
}

vi.mock("react", async importOriginal => ({
  ...await importOriginal<typeof import("react")>(),
  useId: () => "dlg-id",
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
    if (path.startsWith("/chat/auto-approve-delegations")) {
      if ((options?.method ?? "GET").toUpperCase() === "POST") {
        return apiMock.postDelegations(path, options);
      }
      return apiMock.getDelegations(path, options);
    }
    if (path.startsWith("/chat/auto-approve-policies")) {
      return apiMock.listPolicies(path, options);
    }
    throw new Error(`Unexpected path: ${path}`);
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
  onClick?: () => void;
  onChange?: (event: { target: { checked?: boolean; value?: string } }) => void;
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

const sessionId = "aaaaaaaa-1111-4111-8111-111111111111";
const anotherSessionId = "bbbbbbbb-2222-4222-8222-222222222222";
const goalId = "cccccccc-3333-4333-8333-333333333333";
const secretId = "dddddddd-4444-4444-8444-444444444444";

function mountDelegation(props?: {
  currentSessionId?: string;
  currentProjectKey?: string;
  open?: boolean;
  refreshSignal?: number;
}) {
  let currentProps = {
    currentSessionId: sessionId,
    currentProjectKey: "AADS",
    open: true,
    refreshSignal: 0,
    ...props,
  };
  const scope: HookScope = { slots: [], position: 0, cleanups: [], effects: [] };
  function render(): Element[] {
    hooks.current = scope;
    scope.position = 0;
    const tree = elements(ApprovalDelegationSettings(currentProps));
    scope.effects.splice(0).forEach(effect => effect());
    return tree;
  }
  render();
  const button = (name: string) => render().find(item => item.type === "button" && content(item.props.children) === name);
  const checkbox = (labelText: string) => {
    const label = render().find(item => item.type === "label" && content(item.props.children).includes(labelText));
    return label ? elements(label).find(item => item.type === "input") : undefined;
  };
  const inputByLabel = (labelText: string) => {
    const label = render().find(item => item.type === "label" && content(item.props.children).includes(labelText));
    return label ? elements(label).find(item => item.type === "input" || item.type === "select") : undefined;
  };
  return {
    render,
    rerender(next: Partial<typeof currentProps>) {
      currentProps = { ...currentProps, ...next };
      return render();
    },
    button,
    checkbox,
    inputByLabel,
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
  const promise = new Promise<T>(res => { resolve = res; });
  return { promise, resolve };
}

const flush = () => new Promise<void>(resolve => setImmediate(resolve));

function sampleGrant(overrides: Partial<DelegationGrant> = {}): DelegationGrant {
  return {
    id: "grant-1",
    project: "AADS",
    session_ids: [sessionId],
    goal_id: goalId,
    actions: ["auto_rework"],
    service: null,
    secret_change_id: null,
    retry_limit: 2,
    cost_limit_usd: 5,
    models: [],
    expires_at: "2026-12-30T15:00:00.000Z",
    max_count: 5,
    ...overrides,
  };
}

beforeEach(() => {
  apiMock.getDelegations.mockReset().mockResolvedValue({
    paused: false,
    version: "ver-1",
    items: [],
  } satisfies DelegationStateResponse);
  apiMock.postDelegations.mockReset();
  apiMock.listPolicies.mockReset().mockResolvedValue({
    items: [
      {
        session_id: sessionId,
        title: "AADS 메인 방",
        workspace_id: "ws-aads",
        workspace_name: "AADS",
        project_key: "AADS",
        policy_id: "pol-1",
        enabled: true,
        used_count: 0,
        expires_at: null,
        max_count: null,
        allowed_categories: [],
        excluded_categories: [],
        allow_any: false,
        allowed_always_manual: [],
      },
      {
        session_id: anotherSessionId,
        title: "GO100 검증 방",
        workspace_id: "ws-go100",
        workspace_name: "GO100",
        project_key: "GO100",
        policy_id: null,
        enabled: false,
        used_count: 0,
        expires_at: null,
        max_count: null,
        allowed_categories: [],
        excluded_categories: [],
        allow_any: false,
        allowed_always_manual: [],
      },
    ],
    next_after: null,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("조건부 사전 위임 및 긴급 중지 (ApprovalDelegationSettings)", () => {
  it("연결 목록을 생략한 응답은 9개 권한 모두 비활성화한다", async () => {
    const ui = mountDelegation();
    await flush();

    expect(DELEGATION_ACTIONS).toEqual([
      "continue_goal",
      "auto_rework",
      "approve_push",
      "change_policy",
      "deploy",
      "rotate_secret",
      "extra_retry",
      "model_fallback",
      "rollback",
    ]);

    for (const action of DELEGATION_ACTIONS) {
      const box = ui.checkbox(`(${action})`)!;
      expect(box).toBeDefined();
      expect(box.props.disabled).toBe(true);
    }
    expect(ui.text()).toContain("실행 경로 미연결 — 연결 후 활성화");
  });

  it.each([
    { connected_actions: [] },
    { enabled_actions: ["deploy"], supported_actions: ["continue_goal"] },
    { connected_actions: "continue_goal" },
    { connected_actions: ["continue_goal", "unknown"] },
    { connected_actions: ["continue_goal", null] },
    { connected_actions: ["continue_goal", "continue_goal"] },
    { connected_actions: ["change_policy"] },
    { connected_actions: ["continue_goal"], version: "" },
    { connected_actions: ["continue_goal"], items: [null] },
  ])("잘못된 연결 응답은 권한을 열지 않는다 %j", async response => {
    apiMock.getDelegations.mockResolvedValueOnce({ paused: false, version: "v1", items: [], ...response });
    const ui = mountDelegation();
    await flush();
    for (const action of DELEGATION_ACTIONS) expect(ui.checkbox(`(${action})`)!.props.disabled).toBe(true);
    expect(ui.button("사전 위임 저장")!.props.disabled).toBe(true);
  });

  it("최신 GET에 명시된 실행 경로만 허용하고 정책 변경은 차단한다", async () => {
    const state = { paused: false, version: "v1", items: [], connected_actions: ["deploy", "change_policy"] };
    apiMock.getDelegations.mockResolvedValueOnce(state);
    const ui = mountDelegation();
    await flush();
    for (const action of DELEGATION_ACTIONS) {
      expect(ui.checkbox(`(${action})`)!.props.disabled).toBe(action !== "deploy");
    }
    ui.checkbox("(deploy)")!.props.onChange?.({ target: { checked: true } });
    ui.inputByLabel("대상 서비스 (deploy·rollback 필수)")!.props.onChange?.({ target: { value: "api:test" } });
    ui.checkbox("사전 위임하며")!.props.onChange?.({ target: { checked: true } });
    const save = ui.button("사전 위임 저장")!;
    expect(save.props.disabled).toBe(false);
    const pending = deferred<DelegationStateResponse>();
    apiMock.getDelegations.mockReturnValueOnce(pending.promise);
    ui.click("위임 새로고침");
    save.props.onClick?.();
    expect(apiMock.postDelegations).not.toHaveBeenCalled();
    expect(ui.checkbox("(deploy)")!.props.disabled).toBe(true);
    ui.rerender({ currentSessionId: anotherSessionId });
    await flush();
    pending.resolve(state);
    await flush();
    expect(ui.checkbox("(deploy)")!.props.disabled).toBe(true);
    expect(ui.checkbox("(deploy)")!.props.checked).toBe(false);
  });

  it("POST와 재조회 사이 및 재조회 실패 시 이전 권한을 사용하지 않는다", async () => {
    const state = { paused: false, version: "v1", items: [], connected_actions: ["continue_goal"] };
    const post = deferred<DelegationStateResponse>();
    const refresh = deferred<DelegationStateResponse>();
    apiMock.getDelegations.mockResolvedValueOnce(state).mockReturnValueOnce(refresh.promise);
    apiMock.postDelegations.mockReturnValueOnce(post.promise);
    const ui = mountDelegation();
    await flush();
    ui.click("긴급 중지");
    expect(ui.checkbox("(continue_goal)")!.props.disabled).toBe(true);
    post.resolve({ ...state, paused: true, version: "v2" });
    await flush();
    expect(ui.checkbox("(continue_goal)")!.props.disabled).toBe(true);
    refresh.resolve({ paused: true, version: "v2", items: [] });
    await flush();
    expect(ui.checkbox("(continue_goal)")!.props.disabled).toBe(true);
    expect(ui.text()).toContain("긴급 중지됨");
    apiMock.getDelegations.mockResolvedValueOnce(state).mockRejectedValueOnce(new TypeError("offline"));
    ui.click("위임 새로고침");
    await flush();
    expect(ui.checkbox("(continue_goal)")!.props.disabled).toBe(false);
    ui.click("위임 새로고침");
    await flush();
    expect(ui.checkbox("(continue_goal)")!.props.disabled).toBe(true);
    expect(ui.text()).toContain("오프라인");
  });

  it("저장 충돌은 권한을 다시 읽고 이전 동의나 POST를 재사용하지 않는다", async () => {
    const state = { paused: false, version: "v1", items: [], connected_actions: ["continue_goal"] };
    apiMock.getDelegations.mockResolvedValueOnce(state)
      .mockResolvedValueOnce({ ...state, version: "v2", connected_actions: ["extra_retry"] });
    apiMock.postDelegations.mockRejectedValueOnce(new ChatApiError(409, "conflict"));
    const ui = mountDelegation();
    await flush();
    ui.checkbox("(continue_goal)")!.props.onChange?.({ target: { checked: true } });
    ui.checkbox("사전 위임하며")!.props.onChange?.({ target: { checked: true } });
    ui.click("사전 위임 저장");
    await flush();
    expect(ui.text()).toContain("충돌(409)");
    expect(ui.checkbox("(continue_goal)")!.props).toMatchObject({ disabled: true, checked: false });
    expect(ui.checkbox("(extra_retry)")!.props.disabled).toBe(false);
    expect(ui.checkbox("사전 위임하며")!.props.checked).toBe(false);
    expect(ui.button("사전 위임 저장")!.props.disabled).toBe(true);
    expect(apiMock.getDelegations).toHaveBeenCalledTimes(2);
    expect(apiMock.postDelegations).toHaveBeenCalledTimes(1);
  });

  it("세션 전환 중 늦게 끝난 POST는 후속 GET이나 권한 변경을 일으키지 않는다", async () => {
    const state = { paused: false, version: "v1", items: [], connected_actions: ["continue_goal"] };
    const pending = deferred<DelegationStateResponse>();
    apiMock.getDelegations.mockResolvedValueOnce(state);
    apiMock.postDelegations.mockReturnValueOnce(pending.promise);
    const ui = mountDelegation();
    await flush();
    ui.click("긴급 중지");
    const signal = apiMock.postDelegations.mock.calls[0][1].signal as AbortSignal;
    ui.rerender({ currentSessionId: anotherSessionId });
    await flush();
    expect(signal.aborted).toBe(true);
    pending.resolve({ ...state, paused: true, version: "v2" });
    await flush();
    expect(apiMock.getDelegations).toHaveBeenCalledTimes(2);
    expect(ui.checkbox("(continue_goal)")!.props.disabled).toBe(true);
    expect(ui.text()).not.toContain("긴급 중지됨");
  });

  it("프로젝트만 바뀌어도 진행 중인 POST를 취소하고 뒤늦은 성공 응답을 무시한다", async () => {
    const state = { paused: false, version: "v1", items: [], connected_actions: ["approve_push"] };
    const pending = deferred<DelegationStateResponse>();
    apiMock.getDelegations.mockResolvedValue(state);
    apiMock.postDelegations.mockReturnValueOnce(pending.promise);
    const ui = mountDelegation();
    await flush();
    ui.checkbox("(approve_push)")!.props.onChange?.({ target: { checked: true } });
    ui.checkbox("사전 위임하며")!.props.onChange?.({ target: { checked: true } });
    ui.click("사전 위임 저장");
    const signal = apiMock.postDelegations.mock.calls[0][1].signal as AbortSignal;
    ui.rerender({ currentProjectKey: "GO100" });
    await flush();
    expect(signal.aborted).toBe(true);
    pending.resolve({ ...state, version: "v2", items: [sampleGrant()] });
    await flush();
    expect(apiMock.getDelegations).toHaveBeenCalledTimes(2);
    expect(apiMock.postDelegations).toHaveBeenCalledTimes(1);
    expect(ui.text()).not.toContain("저장했습니다");
    expect(ui.text()).toContain("등록된 사전 위임 (0건)");
    expect(ui.inputByLabel("대상 프로젝트")!.props.value).toBe("GO100");
    expect(ui.button("사전 위임 저장")!.props.disabled).toBe(true);
  });

  it.each([
    { change: { currentProjectKey: "GO100" }, target: sessionId },
    { change: { currentSessionId: anotherSessionId }, target: anotherSessionId },
    { change: { currentSessionId: anotherSessionId, currentProjectKey: "GO100" }, target: anotherSessionId },
  ])("범위 전환 시 초안·미리보기·동의와 이전 저장 핸들러를 무효화한다 $change", async ({ change, target }) => {
    const state = { paused: false, version: "v1", items: [], connected_actions: ["approve_push"] };
    apiMock.getDelegations.mockResolvedValue(state);
    const ui = mountDelegation();
    await flush();
    ui.checkbox("(approve_push)")!.props.onChange?.({ target: { checked: true } });
    ui.inputByLabel("한정 목표 ID")!.props.onChange?.({ target: { value: goalId } });
    ui.inputByLabel("최대 횟수")!.props.onChange?.({ target: { value: "42" } });
    ui.inputByLabel("프로젝트 세션 검색")!.props.onChange?.({ target: { value: "old" } });
    ui.checkbox("사전 위임하며")!.props.onChange?.({ target: { checked: true } });
    const save = ui.button("사전 위임 저장")!;
    expect(save.props.disabled).toBe(false);
    expect(ui.text()).toContain("허용 권한:");
    ui.rerender(change);
    expect(ui.text()).not.toContain("허용 권한:");
    expect(ui.checkbox("사전 위임하며")!.props.checked).toBe(false);
    await flush();
    expect(ui.inputByLabel("대상 프로젝트")!.props.value).toBe("GO100");
    expect(ui.inputByLabel("한정 목표 ID")!.props.value).toBe("");
    expect(ui.inputByLabel("최대 횟수")!.props.value).toBe("5");
    expect(ui.inputByLabel("프로젝트 세션 검색")!.props.value).toBe("");
    expect(ui.render().some(el => el.props["aria-label"] === `선택 세션 ${target} 제거`)).toBe(true);
    expect(ui.checkbox("(approve_push)")!.props).toMatchObject({ checked: false, disabled: false });
    expect(ui.button("사전 위임 저장")!.props.disabled).toBe(true);
    save.props.onClick?.();
    expect(apiMock.postDelegations).not.toHaveBeenCalled();
  });

  it("프로젝트 전환 전의 늦은 위임·세션 응답은 최신 프로젝트와 연결 목록을 덮어쓰지 않는다", async () => {
    const oldState = deferred<DelegationStateResponse>();
    const oldSessions = deferred<{ items: unknown[] }>();
    apiMock.getDelegations.mockReturnValueOnce(oldState.promise)
      .mockResolvedValueOnce({ paused: false, version: "v2", items: [], connected_actions: ["approve_push"] });
    apiMock.listPolicies.mockReturnValueOnce(oldSessions.promise);
    const ui = mountDelegation();
    ui.rerender({ currentProjectKey: "GO100" });
    await flush();
    expect(apiMock.getDelegations.mock.calls[0][1].signal.aborted).toBe(true);
    expect(apiMock.listPolicies.mock.calls[0][1].signal.aborted).toBe(true);
    oldState.resolve({ paused: true, version: "v1", items: [], connected_actions: ["deploy"] });
    oldSessions.resolve({ items: [{ session_id: sessionId, project_key: "AADS" }] });
    await flush();
    expect(ui.inputByLabel("대상 프로젝트")!.props.value).toBe("GO100");
    expect(ui.checkbox("(approve_push)")!.props.disabled).toBe(false);
    expect(ui.checkbox("(deploy)")!.props.disabled).toBe(true);
    expect(ui.text()).not.toContain("긴급 중지됨");
    expect(ui.text()).toContain("GO100 검증 방");
  });

  it("세션만 바뀐 뒤 프로젝트가 뒤늦게 확인되면 그 사이 작성한 초안도 초기화한다", async () => {
    const pending = deferred<{ items: unknown[] }>();
    apiMock.getDelegations.mockResolvedValue({ paused: false, version: "v1", items: [], connected_actions: ["approve_push"] });
    const ui = mountDelegation();
    await flush();
    apiMock.listPolicies.mockReturnValueOnce(pending.promise);
    ui.rerender({ currentSessionId: anotherSessionId });
    await flush();
    ui.checkbox("(approve_push)")!.props.onChange?.({ target: { checked: true } });
    ui.checkbox("사전 위임하며")!.props.onChange?.({ target: { checked: true } });
    const save = ui.button("사전 위임 저장")!;
    expect(save.props.disabled).toBe(false);
    pending.resolve({ items: [{ session_id: anotherSessionId, project_key: "GO100" }] });
    await flush();
    expect(ui.inputByLabel("대상 프로젝트")!.props.value).toBe("GO100");
    expect(ui.checkbox("(approve_push)")!.props.checked).toBe(false);
    expect(ui.checkbox("사전 위임하며")!.props.checked).toBe(false);
    save.props.onClick?.();
    expect(apiMock.postDelegations).not.toHaveBeenCalled();
  });

  it.each([
    { list: undefined }, { list: [] }, { list: [{ id: secretId, project: "GO100" }] },
    { list: [{ id: secretId }] }, { list: [{ id: "invalid", project: "AADS" }] },
    { list: [{ id: secretId, project: "AADS" }, { id: secretId, project: "AADS" }] },
  ])("유효한 프로젝트별 승인 목록이 없으면 비밀값 교체만 차단한다 $list", async ({ list }) => {
    const draft: DelegationDraftInput = {
      project: "AADS", sessionIds: [sessionId], goalId: "", actions: ["rotate_secret"],
      service: "", secretChangeId: secretId, models: [], durationMode: "preset", durationHours: 8,
      customExpiresAt: "", retryLimitRaw: "2", maxCountRaw: "5", costLimitRaw: "5",
    };
    expect(validateAndBuildGrant(draft, { connectedActions: ["rotate_secret"], approvedSecretChanges: list }).grant).toBeNull();
    apiMock.getDelegations.mockResolvedValueOnce({
      paused: false, version: "v1", items: [], connected_actions: ["rotate_secret", "approve_push"],
      approved_secret_changes: list,
    });
    const ui = mountDelegation();
    await flush();
    const rotate = ui.checkbox("(rotate_secret)")!;
    expect(rotate.props.disabled).toBe(true);
    expect(ui.text()).toContain("건별 승인 목록을 확인할 수 없어");
    expect(ui.checkbox("(approve_push)")!.props.disabled).toBe(false);
    rotate.props.onChange?.({ target: { checked: true } });
    expect(ui.inputByLabel("승인된 비밀 변경 참조 (secret_change_id, 필수)")).toBeUndefined();
    ui.checkbox("사전 위임하며")!.props.onChange?.({ target: { checked: true } });
    ui.button("사전 위임 저장")!.props.onClick?.();
    expect(apiMock.postDelegations).not.toHaveBeenCalled();
  });

  it("비밀 변경 참조가 지정한 서비스와 다른 서비스의 배포를 함께 위임할 수 없다", async () => {
    apiMock.getDelegations.mockResolvedValueOnce({
      paused: false, version: "v1", items: [], connected_actions: ["rotate_secret", "deploy"],
      approved_secret_changes: [{ id: secretId, project: "AADS", service: "api" }],
    });
    const ui = mountDelegation();
    await flush();
    ui.checkbox("(rotate_secret)")!.props.onChange?.({ target: { checked: true } });
    ui.inputByLabel("승인된 비밀 변경 참조 (secret_change_id, 필수)")!.props.onChange?.({ target: { value: secretId } });
    ui.checkbox("(deploy)")!.props.onChange?.({ target: { checked: true } });
    ui.inputByLabel("대상 서비스 (deploy·rollback 필수)")!.props.onChange?.({ target: { value: "web" } });
    ui.checkbox("사전 위임하며")!.props.onChange?.({ target: { checked: true } });
    expect(ui.button("사전 위임 저장")!.props.disabled).toBe(true);
    ui.button("사전 위임 저장")!.props.onClick?.();
    expect(apiMock.postDelegations).not.toHaveBeenCalled();
    ui.inputByLabel("대상 서비스 (deploy·rollback 필수)")!.props.onChange?.({ target: { value: "api" } });
    ui.checkbox("사전 위임하며")!.props.onChange?.({ target: { checked: true } });
    expect(ui.button("사전 위임 저장")!.props.disabled).toBe(false);
  });

  it("승인 목록의 일치하는 참조만 POST하고 재조회에서 목록이 사라지면 다시 차단한다", async () => {
    const state = { paused: false, version: "v1", items: [], connected_actions: ["rotate_secret", "approve_push"] };
    apiMock.getDelegations.mockResolvedValueOnce({
      ...state, approved_secret_changes: [{ id: secretId, project: "AADS" }, { id: goalId, project: "GO100" }],
    }).mockResolvedValueOnce({ ...state, version: "v2" });
    const ui = mountDelegation();
    await flush();
    ui.checkbox("(rotate_secret)")!.props.onChange?.({ target: { checked: true } });
    const select = ui.inputByLabel("승인된 비밀 변경 참조 (secret_change_id, 필수)")!;
    expect(select.type).toBe("select");
    expect(content(select)).toContain(secretId);
    expect(content(select)).not.toContain(goalId);
    for (const value of ["invalid", goalId, anotherSessionId]) {
      select.props.onChange?.({ target: { value } });
      ui.checkbox("사전 위임하며")!.props.onChange?.({ target: { checked: true } });
      expect(ui.button("사전 위임 저장")!.props.disabled).toBe(true);
      ui.button("사전 위임 저장")!.props.onClick?.();
    }
    expect(apiMock.postDelegations).not.toHaveBeenCalled();
    select.props.onChange?.({ target: { value: secretId } });
    ui.checkbox("사전 위임하며")!.props.onChange?.({ target: { checked: true } });
    const save = ui.button("사전 위임 저장")!;
    expect(save.props.disabled).toBe(false);
    ui.click("위임 새로고침");
    await flush();
    save.props.onClick?.();
    expect(ui.checkbox("(rotate_secret)")!.props).toMatchObject({ disabled: true, checked: false });
    expect(ui.checkbox("(approve_push)")!.props.disabled).toBe(false);
    expect(apiMock.postDelegations).not.toHaveBeenCalled();
    apiMock.getDelegations.mockResolvedValue({ ...state, version: "v3", approved_secret_changes: [{ id: secretId, project: "AADS" }] });
    ui.click("위임 새로고침");
    await flush();
    ui.checkbox("(rotate_secret)")!.props.onChange?.({ target: { checked: true } });
    ui.inputByLabel("승인된 비밀 변경 참조 (secret_change_id, 필수)")!.props.onChange?.({ target: { value: secretId } });
    ui.checkbox("사전 위임하며")!.props.onChange?.({ target: { checked: true } });
    ui.click("사전 위임 저장");
    await flush();
    expect(apiMock.postDelegations).toHaveBeenCalledTimes(1);
    expect(JSON.parse(apiMock.postDelegations.mock.calls[0][1].body)).toMatchObject({
      action: "grant", expected_version: "v3", grant: { project: "AADS", secret_change_id: secretId },
    });
  });

  it("UUID, 동작별 필드, 한도 및 만료 경계값을 검증한다", () => {
    const nowMs = Date.parse("2026-12-30T05:00:00Z");
    const draft: DelegationDraftInput = {
      project: "AADS", sessionIds: [sessionId], goalId, actions: ["continue_goal"],
      service: "", secretChangeId: "", models: [], durationMode: "preset",
      durationHours: 2160, customExpiresAt: "", retryLimitRaw: "0", maxCountRaw: "1000", costLimitRaw: "0",
    };
    const check = (fields: Partial<DelegationDraftInput>, pinnedExpiresAt?: string) =>
      validateAndBuildGrant({ ...draft, ...fields }, {
        connectedActions: DELEGATION_ACTIONS, nowMs, pinnedExpiresAt,
        approvedSecretChanges: [{ id: secretId, project: "AADS", service: "a".repeat(128) }],
      }).grant;
    const sessions = Array.from({ length: 100 }, (_, i) => sessionId.slice(0, -3) + String(i).padStart(3, "0"));
    const models = Array.from({ length: 20 }, (_, i) => `provider/model:${i}`);
    const expiry = nowMs + 90 * 86400000;
    expect(check({ sessionIds: sessions, models, costLimitRaw: "1000.0000", retryLimitRaw: "10" }))
      .toMatchObject({ session_ids: sessions, models, expires_at: new Date(expiry).toISOString() });
    expect(check({ service: "api", secretChangeId: secretId })).toMatchObject({ service: null, secret_change_id: null });
    expect(check({ actions: ["rollback", "rotate_secret"], service: "a".repeat(128), secretChangeId: secretId, costLimitRaw: "0.0001" }))
      .toMatchObject({ service: "a".repeat(128), secret_change_id: secretId, cost_limit_usd: 0.0001 });
    expect(check({ actions: ["model_fallback"], models: ["a"] })).toMatchObject({ models: ["a"] });
    for (const invalid of [
      { sessionIds: [] }, { sessionIds: ["sess-1"] }, { sessionIds: [sessionId, sessionId.toUpperCase()] },
      { sessionIds: [...sessions, anotherSessionId] }, { goalId: "goal-1" },
      { actions: ["change_policy"] }, { actions: ["rotate_secret"], secretChangeId: "sec-chg-12345" },
      { actions: ["model_fallback"] }, { models: ["a", "a"] }, { models: [...models, "b"] },
      { models: ["a".repeat(129)] }, { actions: ["deploy"], service: "api/path" },
      { actions: ["rollback"], service: "a".repeat(129) }, { durationHours: 2161 },
      { actions: ["auto_rework"] }, { actions: ["extra_retry"] }, { retryLimitRaw: "11" },
      { retryLimitRaw: "1.5" }, { maxCountRaw: "1001" }, { maxCountRaw: "1.5" },
      ...["Infinity", "NaN", "0.00001", "1000.0001"].map(costLimitRaw => ({ costLimitRaw })),
    ] satisfies Partial<DelegationDraftInput>[]) expect(check(invalid)).toBeNull();
    for (const value of ["aLL", "ANY", "*"]) {
      expect(check({ actions: ["deploy"], service: value })).toBeNull();
      expect(check({ models: [value] })).toBeNull();
    }
    expect(check({}, new Date(expiry + 1).toISOString())).toBeNull();
    expect(check({}, new Date(nowMs).toISOString())).toBeNull();
  });

  it("교체 참조의 서비스만 자동 사용하고 복합 위임은 서비스가 정확히 일치해야 한다", () => {
    const draft: DelegationDraftInput = {
      project: "AADS", sessionIds: [sessionId], goalId: "", actions: ["rotate_secret"],
      service: "ignored", secretChangeId: secretId, retryLimitRaw: "0", costLimitRaw: "0",
      models: [], durationMode: "preset", durationHours: 1, customExpiresAt: "", maxCountRaw: "1",
    };
    const check = (fields: Partial<DelegationDraftInput>, refs: { id: string; project: string; service?: string | null }[]) =>
      validateAndBuildGrant({ ...draft, ...fields }, { connectedActions: DELEGATION_ACTIONS, approvedSecretChanges: refs }).grant;
    const ref = { id: secretId, project: "AADS", service: "api" };
    expect(check({}, [ref])).toMatchObject({ service: "api", secret_change_id: secretId });
    expect(check({}, [{ ...ref, service: null }])).toMatchObject({ service: null });
    for (const action of ["deploy", "rollback"] as const) {
      const fields = { actions: [action, "rotate_secret"] as DelegationDraftInput["actions"], service: "api" };
      expect(check(fields, [ref])).toMatchObject({ service: "api" });
      for (const service of [undefined, null, "web", "API"]) expect(check(fields, [{ ...ref, service }])).toBeNull();
    }
    for (const service of ["any", "*", "sk-secret", "https://example.com"]) expect(check({}, [{ ...ref, service }])).toBeNull();
    expect(check({}, [ref, { ...ref, id: secretId.toUpperCase() }])).toBeNull();
    expect(check({}, [{ ...ref, project: "GO100" }])).toBeNull();
    expect(check({}, [])).toBeNull();
  });

  it("참조와 서비스 변경은 동의를 무효화하고 확인한 서비스만 POST한다", async () => {
    const state = { paused: false, version: "v1", items: [], connected_actions: ["rotate_secret", "deploy"],
      approved_secret_changes: [{ id: secretId, project: "AADS", service: "api" }, { id: goalId, project: "AADS", service: "web" }] };
    apiMock.getDelegations.mockResolvedValue(state);
    const ui = mountDelegation();
    await flush();
    ui.checkbox("(rotate_secret)")!.props.onChange?.({ target: { checked: true } });
    ui.inputByLabel("승인된 비밀 변경 참조 (secret_change_id, 필수)")!.props.onChange?.({ target: { value: secretId } });
    expect(ui.text()).toContain("서비스: api");
    ui.checkbox("사전 위임하며")!.props.onChange?.({ target: { checked: true } });
    const oldSave = ui.button("사전 위임 저장")!;
    ui.inputByLabel("승인된 비밀 변경 참조 (secret_change_id, 필수)")!.props.onChange?.({ target: { value: goalId } });
    oldSave.props.onClick?.();
    expect(ui.checkbox("사전 위임하며")!.props.checked).toBe(false);
    expect(apiMock.postDelegations).not.toHaveBeenCalled();
    ui.checkbox("사전 위임하며")!.props.onChange?.({ target: { checked: true } });
    ui.click("사전 위임 저장");
    await flush();
    expect(JSON.parse(apiMock.postDelegations.mock.calls[0][1].body)).toMatchObject({ grant: { secret_change_id: goalId, service: "web" } });

    ui.checkbox("(rotate_secret)")!.props.onChange?.({ target: { checked: true } });
    ui.checkbox("(deploy)")!.props.onChange?.({ target: { checked: true } });
    ui.inputByLabel("대상 서비스 (deploy·rollback 필수)")!.props.onChange?.({ target: { value: "api" } });
    ui.inputByLabel("승인된 비밀 변경 참조 (secret_change_id, 필수)")!.props.onChange?.({ target: { value: secretId } });
    ui.checkbox("사전 위임하며")!.props.onChange?.({ target: { checked: true } });
    const previousSave = ui.button("사전 위임 저장")!;
    ui.inputByLabel("대상 서비스 (deploy·rollback 필수)")!.props.onChange?.({ target: { value: "web" } });
    previousSave.props.onClick?.();
    expect(ui.checkbox("사전 위임하며")!.props.checked).toBe(false);
    expect(apiMock.postDelegations).toHaveBeenCalledTimes(1);
  });

  it("필드 엄격 검증: 기간·횟수·대상 한정, service, models, retry_limit, cost_limit_usd 및 승인된 secret_change_id만 허용한다", () => {
    const nowMs = Date.parse("2026-12-30T05:00:00Z");
    const allConnected = [...DELEGATION_ACTIONS];

    // 1) TERM/TEST project, empty targets, zero count, negative cost rejected
    const badBase = validateAndBuildGrant({
      project: "TERM",
      sessionIds: [],
      goalId: "",
      actions: ["continue_goal"],
      service: "",
      secretChangeId: "",
      retryLimitRaw: "0",
      costLimitRaw: "-1",
      models: [],
      durationMode: "custom",
      durationHours: 8,
      customExpiresAt: "2026-12-29T00:00:00Z", // in the past
      maxCountRaw: "0",
    }, { connectedActions: allConnected, nowMs });
    expect(badBase.grant).toBeNull();
    expect(badBase.errors.join(" ")).toContain("TERM·TEST 제외");
    expect(badBase.errors.join(" ")).toContain("대상 한정 필수");
    expect(badBase.errors.join(" ")).toContain("현재 시각 이후");
    expect(badBase.errors.join(" ")).toContain("최대 허용 횟수");
    expect(badBase.errors.join(" ")).toContain("비용 상한");

    // 2) deploy / rollback without service rejected
    const missingService = validateAndBuildGrant({
      project: "AADS",
      sessionIds: [sessionId],
      goalId: "",
      actions: ["deploy"],
      service: "",
      secretChangeId: "",
      retryLimitRaw: "0",
      costLimitRaw: "5",
      models: [],
      durationMode: "preset",
      durationHours: 4,
      customExpiresAt: "",
      maxCountRaw: "2",
    }, { connectedActions: allConnected, nowMs });
    expect(missingService.grant).toBeNull();
    expect(missingService.errors.join(" ")).toContain("대상 서비스(service)");

    // 3) rotate_secret rejects raw secret tokens and unapproved secret_change_id; accepts only approved reference
    const rawSecretAttempt = validateAndBuildGrant({
      project: "AADS",
      sessionIds: [sessionId],
      goalId: "",
      actions: ["rotate_secret"],
      service: "",
      secretChangeId: "sk-ant-oat01-rawsecretvalue",
      retryLimitRaw: "0",
      costLimitRaw: "5",
      models: [],
      durationMode: "preset",
      durationHours: 1,
      customExpiresAt: "",
      maxCountRaw: "1",
    }, {
      connectedActions: allConnected,
      approvedSecretChanges: [{ id: secretId, project: "AADS" }],
      nowMs,
    });
    expect(rawSecretAttempt.grant).toBeNull();
    expect(rawSecretAttempt.errors.join(" ")).toContain("원시 비밀값·토큰은 입력할 수 없습니다");

    const unapprovedRefAttempt = validateAndBuildGrant({
      project: "AADS",
      sessionIds: [sessionId],
      goalId: "",
      actions: ["rotate_secret"],
      service: "",
      secretChangeId: goalId,
      retryLimitRaw: "0",
      costLimitRaw: "5",
      models: [],
      durationMode: "preset",
      durationHours: 1,
      customExpiresAt: "",
      maxCountRaw: "1",
    }, {
      connectedActions: allConnected,
      approvedSecretChanges: [{ id: secretId, project: "AADS" }],
      nowMs,
    });
    expect(unapprovedRefAttempt.grant).toBeNull();
    expect(unapprovedRefAttempt.errors.join(" ")).toContain("승인된 비밀 변경 참조");

    const validRotate = validateAndBuildGrant({
      project: "AADS",
      sessionIds: [sessionId],
      goalId: goalId,
      actions: ["rotate_secret", "model_fallback"],
      service: "",
      secretChangeId: secretId,
      retryLimitRaw: "1",
      costLimitRaw: "10",
      models: ["claude-sonnet-4-5"],
      durationMode: "preset",
      durationHours: 4,
      customExpiresAt: "",
      maxCountRaw: "3",
    }, {
      connectedActions: allConnected,
      approvedSecretChanges: [{ id: secretId, project: "AADS" }],
      nowMs,
    });
    expect(validRotate.errors).toEqual([]);
    expect(validRotate.grant).toEqual({
      project: "AADS",
      session_ids: [sessionId],
      goal_id: goalId,
      actions: ["rotate_secret", "model_fallback"],
      service: null,
      secret_change_id: secretId,
      retry_limit: 1,
      cost_limit_usd: 10,
      models: ["claude-sonnet-4-5"],
      expires_at: "2026-12-30T09:00:00.000Z",
      max_count: 3,
    });
  });

  it("명시 동의 후 조건이 바뀌면 동의를 즉시 무효화(재동의 강제)하고, 저장 후 재조회·권한 철회·긴급 중지·재개를 수행한다", async () => {
    const createdGrant = sampleGrant({ id: "grant-created-1" });
    apiMock.getDelegations
      .mockResolvedValueOnce({ paused: false, version: "v1", items: [], connected_actions: ["auto_rework"] })
      // Re-query GET after grant POST
      .mockResolvedValueOnce({ paused: false, version: "v2", items: [createdGrant] })
      // Re-query GET after emergency pause POST
      .mockResolvedValueOnce({ paused: true, version: "v3", items: [createdGrant] })
      // Re-query GET after resume POST
      .mockResolvedValueOnce({ paused: false, version: "v4", items: [createdGrant] })
      // Re-query GET after revoke POST
      .mockResolvedValueOnce({ paused: false, version: "v5", items: [] });

    apiMock.postDelegations
      .mockResolvedValueOnce({ paused: false, version: "v2", items: [createdGrant] })
      .mockResolvedValueOnce({ paused: true, version: "v3", items: [createdGrant] })
      .mockResolvedValueOnce({ paused: false, version: "v4", items: [createdGrant] })
      .mockResolvedValueOnce({ paused: false, version: "v5", items: [] });

    const ui = mountDelegation({ currentSessionId: sessionId, currentProjectKey: "AADS" });
    await flush();

    // Save disabled before selecting action & consent
    expect(ui.button("사전 위임 저장")!.props.disabled).toBe(true);

    // Select auto_rework
    ui.checkbox("(auto_rework)")!.props.onChange?.({ target: { checked: true } });
    expect(ui.button("사전 위임 저장")!.props.disabled).toBe(true);

    // Check explicit consent -> enabled
    ui.checkbox("사전 위임하며")!.props.onChange?.({ target: { checked: true } });
    expect(ui.button("사전 위임 저장")!.props.disabled).toBe(false);

    // Modify max_count -> consent MUST immediately reset to false (re-consent forced!)
    ui.inputByLabel("최대 횟수")!.props.onChange?.({ target: { value: "7" } });
    expect(ui.checkbox("사전 위임하며")!.props.checked).toBe(false);
    expect(ui.button("사전 위임 저장")!.props.disabled).toBe(true);

    // Re-consent and save -> POST action:'grant' with expected_version:'v1', followed by GET re-query
    ui.checkbox("사전 위임하며")!.props.onChange?.({ target: { checked: true } });
    ui.click("사전 위임 저장");
    await flush();

    expect(apiMock.postDelegations).toHaveBeenCalledTimes(1);
    const grantPayload = JSON.parse(apiMock.postDelegations.mock.calls[0][1].body as string);
    expect(grantPayload).toMatchObject({
      expected_version: "v1",
      action: "grant",
      grant: {
        project: "AADS",
        session_ids: [sessionId],
        goal_id: null,
        actions: ["auto_rework"],
        service: null,
        secret_change_id: null,
        retry_limit: 2,
        cost_limit_usd: 5,
        models: [],
        max_count: 7,
      },
    });
    expect(Number.isFinite(Date.parse(grantPayload.grant.expires_at))).toBe(true);
    expect(apiMock.getDelegations).toHaveBeenCalledTimes(2);
    expect(ui.text()).toContain("등록된 사전 위임 (1건)");

    // Emergency Pause (1-click immediate POST action:'pause' with expected_version:'v2')
    ui.click("긴급 중지");
    await flush();
    expect(JSON.parse(apiMock.postDelegations.mock.calls[1][1].body as string)).toEqual({
      expected_version: "v2",
      action: "pause",
    });
    expect(ui.text()).toContain("긴급 중지됨");

    // Resume (requires inline confirmation -> POST action:'resume' with expected_version:'v3')
    ui.click("위임 재개");
    expect(apiMock.postDelegations).toHaveBeenCalledTimes(2);
    ui.click("재개 확인");
    await flush();
    expect(JSON.parse(apiMock.postDelegations.mock.calls[2][1].body as string)).toEqual({
      expected_version: "v3",
      action: "resume",
    });
    expect(ui.text()).toContain("정상 동작 중");

    // Revoke grant (inline confirm -> POST action:'revoke', id:'grant-created-1', expected_version:'v4')
    ui.click("권한 철회");
    expect(apiMock.postDelegations).toHaveBeenCalledTimes(3);
    ui.click("철회 확인");
    await flush();
    expect(JSON.parse(apiMock.postDelegations.mock.calls[3][1].body as string)).toEqual({
      expected_version: "v4",
      action: "revoke",
      id: "grant-created-1",
    });
    expect(ui.text()).toContain("현재 등록된 조건부 사전 위임이 없습니다.");
    // Revoke button gone — revoked grant can never be re-sent
    expect(ui.button("권한 철회")).toBeUndefined();
    expect(ui.button("철회 확인")).toBeUndefined();
  });

  it("409 충돌·갱신 시작·세션 전환 시 열린 동의와 철회 확인창을 즉시 무효화하고 최신 버전을 재조회한다", async () => {
    const existing = sampleGrant({ id: "grant-old" });
    apiMock.getDelegations
      .mockResolvedValueOnce({ paused: false, version: "v10", items: [existing] })
      .mockResolvedValueOnce({ paused: false, version: "v11", items: [], connected_actions: ["continue_goal"] });
    apiMock.postDelegations.mockRejectedValueOnce(new ChatApiError(409, "version conflict"));

    const ui = mountDelegation({ currentSessionId: sessionId });
    await flush();

    // Open revoke confirmation AND check grant consent
    ui.click("권한 철회");
    expect(ui.button("철회 확인")).toBeDefined();

    // Revoke hits 409 -> confirmation wiped, auto re-fetches v11 (where grant was already removed), no duplicate POST
    ui.click("철회 확인");
    await flush();
    expect(ui.text()).toContain("충돌(409)");
    expect(ui.button("철회 확인")).toBeUndefined();
    expect(apiMock.getDelegations).toHaveBeenCalledTimes(2);
    expect(apiMock.postDelegations).toHaveBeenCalledTimes(1);

    // Check consent on v11, then start refresh -> consent immediately wiped before GET resolves
    const slowRefresh = deferred<DelegationStateResponse>();
    apiMock.getDelegations.mockReturnValueOnce(slowRefresh.promise);
    ui.checkbox("(continue_goal)")!.props.onChange?.({ target: { checked: true } });
    ui.checkbox("사전 위임하며")!.props.onChange?.({ target: { checked: true } });
    expect(ui.checkbox("사전 위임하며")!.props.checked).toBe(true);

    ui.click("위임 새로고침");
    expect(ui.checkbox("사전 위임하며")!.props.checked).toBe(false);
    expect(ui.button("사전 위임 저장")!.props.disabled).toBe(true);

    slowRefresh.resolve({ paused: false, version: "v12", items: [], connected_actions: ["continue_goal"] });
    await flush();

    // Re-check consent, then switch currentSessionId -> consent wiped immediately
    apiMock.getDelegations.mockResolvedValueOnce({ paused: false, version: "v12", items: [], connected_actions: ["continue_goal"] });
    ui.checkbox("사전 위임하며")!.props.onChange?.({ target: { checked: true } });
    expect(ui.checkbox("사전 위임하며")!.props.checked).toBe(true);
    ui.rerender({ currentSessionId: anotherSessionId });
    await flush();
    expect(ui.checkbox("사전 위임하며")!.props.checked).toBe(false);
  });

  it("0건·오프라인(TypeError)·권한없음(403)·미배포(404) 상태를 분리 처리하고 프로젝트 변경 시 타 프로젝트 세션을 제외한다", async () => {
    // Offline
    apiMock.getDelegations.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const ui = mountDelegation({ currentSessionId: sessionId });
    await flush();
    expect(ui.text()).toContain("오프라인");
    expect(ui.button("다시 시도")).toBeDefined();
    expect(ui.button("사전 위임 저장")!.props.disabled).toBe(true);

    // Retry -> 403 permission denied
    apiMock.getDelegations.mockRejectedValueOnce(new ChatApiError(403, "forbidden"));
    ui.click("다시 시도");
    await flush();
    expect(ui.text()).toContain("대표님 계정으로 로그인해야");
    expect(ui.button("다시 시도")).toBeUndefined();

    // Refresh -> 404 undeployed
    apiMock.getDelegations.mockRejectedValueOnce(new ChatApiError(404, "not found"));
    ui.click("위임 새로고침");
    await flush();
    expect(ui.text()).toContain("아직 서버에 배포되지 않았습니다");

    // Refresh -> 0 items normal state, switch project AADS -> GO100 removes sess-aads-1 from target sessions
    apiMock.getDelegations.mockResolvedValueOnce({ paused: false, version: "v1", items: [] });
    ui.click("위임 새로고침");
    await flush();
    expect(ui.text()).toContain("대상 세션 한정 (1개 선택됨)");
    ui.inputByLabel("대상 프로젝트")!.props.onChange?.({ target: { value: "GO100" } });
    expect(ui.text()).toContain("대상 세션 한정 (0개 선택됨)");
  });
});
