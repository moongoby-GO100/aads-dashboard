import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatApiError } from "@/app/chat/api";
import SessionAutoApproveCard from "./SessionAutoApproveCard";
import AutoApproveExpiredCard from "./AutoApproveExpiredCard";
import { registerAutoApprovalHistoryTests } from "./AutoApprovalHistoryView.test";

type HookScope = {
  slots: unknown[];
  position: number;
  cleanups: (() => void)[];
  effects?: (() => void)[];
};
const hooks = vi.hoisted(() => ({ current: null as HookScope | null }));
const requests = vi.hoisted(() => ({ policy: vi.fn(), patrol: vi.fn(), history: vi.fn() }));

function sameDependencies(previous: readonly unknown[], next: readonly unknown[]) {
  return previous.length === next.length && previous.every((value, index) => Object.is(value, next[index]));
}

vi.mock("react", async importOriginal => ({
  ...await importOriginal<typeof import("react")>(),
  useId: () => "test-id",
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
  useLayoutEffect: (effect: () => () => void) => {
    const scope = hooks.current!;
    const index = scope.position++;
    if (!(index in scope.slots)) {
      scope.slots[index] = true;
      scope.cleanups.push(effect());
    }
  },
  useCallback: <T,>(callback: T, dependencies: readonly unknown[]) => {
    const scope = hooks.current!;
    const index = scope.position++;
    const previous = scope.slots[index] as { callback: T; dependencies: readonly unknown[] } | undefined;
    if (previous && sameDependencies(previous.dependencies, dependencies)) return previous.callback;
    scope.slots[index] = { callback, dependencies };
    return callback;
  },
  useEffect: (effect: () => void | (() => void), dependencies: readonly unknown[]) => {
    const scope = hooks.current!;
    if (!scope.effects) return;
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
  chatApi: (path: string, options?: RequestInit, apiOptions?: unknown) => {
    if (path.endsWith("/work-patrol")) return requests.patrol(path, options);
    if (path.includes("/auto-approvals?")) return requests.history(path, options);
    return apiOptions ? requests.policy(path, options, apiOptions) : requests.policy(path, options);
  },
}));

type Element = ReactElement<{
  children?: ReactNode;
  role?: string;
  disabled?: boolean;
  checked?: boolean;
  value?: string | number;
  dateTime?: string;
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

function mountComponent(component: () => ReactNode, runEffects = false) {
  const scope: HookScope = { slots: [], position: 0, cleanups: [], effects: runEffects ? [] : undefined };
  function render() {
    hooks.current = scope;
    scope.position = 0;
    const tree = elements(component());
    scope.effects?.splice(0).forEach(effect => effect());
    return tree;
  }
  if (runEffects) render();
  const button = (name: string) => render().find(item => item.type === "button" && content(item.props.children) === name)!;
  return {
    render,
    button,
    click(name: string) {
      const { disabled, onClick } = button(name).props;
      if (!disabled) onClick?.();
      if (runEffects) render();
    },
    text() { return content(render()[0]); },
    unmount() { scope.cleanups.forEach(cleanup => cleanup()); },
  };
}

function mount(sessionId = "session-1", onOpenHistory?: () => void) {
  // Each session is mounted with its own React key in ChatPage.
  return mountComponent(() => SessionAutoApproveCard({ sessionId, onOpenHistory }));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

const request = requests.policy;
const patrolRequest = requests.patrol;
const confirm = vi.fn();
const policyPath = "/chat/sessions/session-1/auto-approve-policy";
const defaultKeys = ["production_deploy", "db_write", "live_trading", "cost_over_5", "external_send"];
const off = {
  enabled: false, remaining_count: 0, remaining_seconds: 0,
  excluded_categories: defaultKeys, recent_auto_approvals: [],
};
const on = {
  ...off, enabled: true, max_count: 50, remaining_count: 49, remaining_seconds: 27_000,
  created_at: "2026-12-04T03:30:00Z", expires_at: "2026-12-04T11:30:00Z",
};
const selectableKeys = [...defaultKeys, "runner_push_only", "doc_draft"];
const selectableOff = { ...off, selectable_categories: selectableKeys.map((key, index) => ({ key, label: key, risk: index < 5 ? "high" : "medium" })), allowed_categories: [] as string[], allow_all: false };
const flush = () => new Promise<void>(resolve => setImmediate(resolve));

beforeEach(() => {
  request.mockReset().mockResolvedValue(off);
  patrolRequest.mockReset().mockResolvedValue({ enabled: true, global_enabled: true, last_patrol_at: null });
  confirm.mockReset();
  vi.stubGlobal("window", { confirm });
});

afterEach(() => vi.unstubAllGlobals());

// Vitest lists individual test entry points. Register the history suite from this listed file.
registerAutoApprovalHistoryTests(component => mountComponent(component, true), requests.history);

describe("세션 자동승인 설정 카드", () => {
  const manual = [
    { key: "critical_risk", label: "최고위험 작업" },
    { key: "live_trading_order", label: "실매매 주문·자금·규칙" },
    { key: "destructive_delete", label: "삭제·force push" },
    { key: "credentials", label: "비밀번호·자격증명" },
    { key: "approval_gate_change", label: "승인 게이트 자체 변경" },
  ];
  const supported = { ...off, supports_allow_any: true, allow_any: false, always_manual_categories: manual, allowed_always_manual: [] as string[] };
  function checkbox(card: ReturnType<typeof mount>, label: string) {
    const item = card.render().find(element => element.type === "label" && content(element.props.children).includes(label))!;
    return elements(item).find(element => element.type === "input")!;
  }

  it("구 서버에서는 새 체크란을 비활성화하고 새 필드를 보내지 않는다", async () => {
    const card = mount(); card.click("자동승인"); await flush();
    for (const label of ["분류되지 않은 작업까지 전부 자동승인", ...manual.map(item => item.label)]) {
      expect(checkbox(card, label).props).toMatchObject({ checked: false, disabled: true });
    }
    expect(card.text()).toContain("서버 지원 예정 — 릴리스 후 켤 수 있습니다");
    card.click("켜기");
    const body = JSON.parse(request.mock.calls[1][1]!.body as string);
    expect(body).not.toHaveProperty("allow_any");
    expect(body).not.toHaveProperty("allowed_always_manual");
    await flush();
  });

  it("항상 수동 항목은 확인 후 선택하고 취소하면 선택하지 않는다", async () => {
    request.mockResolvedValue(supported); confirm.mockReturnValueOnce(false).mockReturnValueOnce(true);
    const card = mount(); card.click("자동승인"); await flush();
    checkbox(card, "최고위험 작업").props.onChange?.({ target: { checked: true } });
    expect(checkbox(card, "최고위험 작업").props.checked).toBe(false);
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("되돌릴 수 없는 작업이 확인 없이 실행될 수 있습니다"));
    checkbox(card, "최고위험 작업").props.onChange?.({ target: { checked: true } });
    expect(card.text()).toContain("주의 — 자동승인");
    card.click("켜기");
    expect(JSON.parse(request.mock.calls[1][1]!.body as string)).toMatchObject({ allow_any: false, allowed_always_manual: ["critical_risk"] });
    await flush();
  });

  it("전부 자동승인 선택을 저장하고 상한이 없으면 저장을 차단한다", async () => {
    request.mockResolvedValue(supported); confirm.mockReturnValue(true);
    const card = mount(); card.click("자동승인"); await flush();
    checkbox(card, "분류되지 않은 작업까지 전부 자동승인").props.onChange?.({ target: { checked: true } });
    const time = card.render().find(item => item.type === "label" && content(item.props.children).startsWith("시간"))!;
    elements(time).find(item => item.type === "select")!.props.onChange?.({ target: { value: "unlimited" } });
    expect(card.button("켜기").props.disabled).toBe(true);
    expect(card.text()).toContain("전부 자동승인과 항상 수동 항목은 시간·건수 상한이 있어야 켤 수 있습니다");
    elements(time).find(item => item.type === "select")!.props.onChange?.({ target: { value: "1" } });
    card.click("켜기");
    expect(JSON.parse(request.mock.calls[1][1]!.body as string)).toMatchObject({ allow_any: true, allowed_always_manual: [] });
    await flush();
  });

  const extraCategories = [
    { key: "goal_work_registration", label: "목표 업무 등록", risk: "medium" },
    { key: "goal_state_verified", label: "목표 상태 변경(자동 검증)", risk: "high" },
  ];
  const nineKeys = [...selectableKeys, ...extraCategories.map(category => category.key)];
  const extended = {
    ...selectableOff, ...supported, supports_unlimited_extended: true,
    selectable_categories: [...selectableOff.selectable_categories, ...extraCategories],
  };
  const unlimitedCases: [string, number | null, number | null][] = [
    ["시간만", null, 20], ["건수만", 1, null], ["시간·건수 동시", null, null],
  ];
  function choose(card: ReturnType<typeof mount>, name: "시간" | "건수", value: string) {
    const label = card.render().find(item => item.type === "label" && content(item.props.children).startsWith(name))!;
    elements(label).find(item => item.type === "select")!.props.onChange?.({ target: { value } });
  }
  function selected(card: ReturnType<typeof mount>, name: "시간" | "건수") {
    const label = card.render().find(item => item.type === "label" && content(item.props.children).startsWith(name))!;
    return elements(label).find(item => item.type === "select")!.props.value;
  }
  function selectEverything(card: ReturnType<typeof mount>) {
    checkbox(card, "모든 항목 허용").props.onChange?.({ target: { checked: true } });
    checkbox(card, "분류되지 않은 작업까지 전부 자동승인").props.onChange?.({ target: { checked: true } });
    for (const item of manual) checkbox(card, item.label).props.onChange?.({ target: { checked: true } });
  }
  function saved(hours: number | null, maxCount: number | null) {
    return {
      ...extended, enabled: true, hours, max_count: maxCount,
      unlimited_time: hours === null, unlimited: maxCount === null,
      remaining_seconds: hours === null ? null : hours * 3600,
      remaining_count: maxCount,
      created_at: "2026-12-04T03:30:00Z",
      expires_at: hours === null ? null : new Date(Date.parse("2026-12-04T03:30:00Z") + hours * 3_600_000).toISOString(),
      excluded_categories: [], allowed_categories: nineKeys, allow_all: true,
      allow_any: true, allowed_always_manual: manual.map(item => item.key),
    };
  }

  it.each(unlimitedCases)("지원 서버는 전체·전부·수동 5종에서 %s 무제한을 저장하고 복원한다", async (_name, hours, maxCount) => {
    const after = saved(hours, maxCount);
    request.mockResolvedValueOnce(extended).mockResolvedValueOnce(undefined).mockResolvedValue(after);
    confirm.mockReturnValue(true);
    const card = mount(); card.click("자동승인"); await flush();
    selectEverything(card);
    choose(card, "시간", hours === null ? "unlimited" : String(hours));
    choose(card, "건수", maxCount === null ? "unlimited" : String(maxCount));
    expect(card.button("켜기").props.disabled).toBe(false);
    expect(card.text()).not.toContain("시간·건수 상한이 있어야");
    confirm.mockClear();
    card.click("켜기");
    const message = confirm.mock.lastCall![0] as string;
    for (const text of [
      "이 세션만 (session-1)", `시간: ${hours === null ? "무기한" : `${hours}시간`}`,
      `건수: ${maxCount === null ? "무제한" : `${maxCount}건`}`, "실서버 배포", "목표 상태 변경(자동 검증)",
      "분류되지 않은 작업까지 전부 자동승인", ...manual.map(item => item.label), "「즉시 해제」",
    ]) expect(message).toContain(text);
    expect(message).not.toContain("목표 업무 등록");
    expect(JSON.parse(request.mock.calls[1][1]!.body as string)).toEqual({
      enabled: true, hours, max_count: maxCount, excluded_categories: [],
      allow_any: true, allowed_always_manual: manual.map(item => item.key),
      allowed_opt_in: nineKeys, allow_all: true,
    });
    await flush();

    card.click("자동승인"); await flush();
    expect(selected(card, "시간")).toBe(hours ?? "unlimited");
    expect(selected(card, "건수")).toBe(maxCount ?? "unlimited");
    expect(checkbox(card, "모든 항목 허용").props.checked).toBe(true);
    expect(checkbox(card, "분류되지 않은 작업까지 전부 자동승인").props.checked).toBe(true);
    for (const item of manual) expect(checkbox(card, item.label).props.checked).toBe(true);
    expect(card.text()).toContain(hours === null ? "남은 시간 무기한" : "남은 시간 01:00");
    expect(card.text()).toContain(maxCount === null ? "남은 횟수 무제한" : "남은 횟수 20/20");
    expect(card.text()).toContain("항상 수동 5개 허용");

    card.click("갱신");
    expect(JSON.parse(request.mock.lastCall![1]!.body as string)).toMatchObject({ hours, max_count: maxCount });
    await flush();
  });

  it.each(unlimitedCases)("%s 무제한 확인을 취소하면 PUT을 보내지 않는다", async (_name, hours, maxCount) => {
    request.mockResolvedValue({ ...extended, allowed_always_manual: ["credentials"] });
    confirm.mockReturnValue(false);
    const card = mount(); card.click("자동승인"); await flush();
    choose(card, "시간", hours === null ? "unlimited" : String(hours));
    choose(card, "건수", maxCount === null ? "unlimited" : String(maxCount));
    card.click("켜기");
    expect(confirm).toHaveBeenCalledOnce();
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("선택한 고위험 항목: 비밀번호·자격증명"));
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each([undefined, false, "true"])("무제한 확장 지원값이 %s이면 기존 제한을 유지한다", async flag => {
    request.mockResolvedValue({ ...extended, supports_unlimited_extended: flag, allow_any: true });
    const card = mount(); card.click("자동승인"); await flush();
    choose(card, "시간", "unlimited");
    choose(card, "건수", "unlimited");
    expect(card.button("켜기").props.disabled).toBe(true);
    expect(card.text()).toContain("전부 자동승인과 항상 수동 항목은 시간·건수 상한이 있어야 켤 수 있습니다");
    card.click("켜기");
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each([7, 9])("서버 목록 %i개 기준으로 전체·부분 선택을 표시하고 수동 선택과 분리한다", async count => {
    const keys = nineKeys.slice(0, count);
    const list = extended.selectable_categories.slice(0, count);
    request.mockResolvedValue({ ...extended, selectable_categories: list, allowed_categories: keys, allow_all: true });
    confirm.mockReturnValue(true);
    const card = mount(); card.click("자동승인"); await flush();
    const all = () => checkbox(card, "모든 항목 허용");
    const mixed = () => { const input = { indeterminate: false }; all().props.ref?.(input); return input.indeterminate; };
    expect(all().props.checked).toBe(true);
    expect(mixed()).toBe(false);
    expect(checkbox(card, "분류되지 않은 작업까지 전부 자동승인").props.checked).toBe(false);
    for (const item of manual) expect(checkbox(card, item.label).props.checked).toBe(false);
    checkbox(card, "문서 초안 등록").props.onChange?.({ target: { checked: false } });
    expect(all().props.checked).toBe(false);
    expect(mixed()).toBe(true);
    checkbox(card, "최고위험 작업").props.onChange?.({ target: { checked: true } });
    all().props.onChange?.({ target: { checked: false } });
    expect(mixed()).toBe(false);
    expect(checkbox(card, "최고위험 작업").props.checked).toBe(true);
    all().props.onChange?.({ target: { checked: true } });
    expect(all().props.checked).toBe(true);
    expect(checkbox(card, "분류되지 않은 작업까지 전부 자동승인").props.checked).toBe(false);
    expect(checkbox(card, "삭제·force push").props.checked).toBe(false);
  });

  it("빈 서버 목록은 전체 선택으로 보지 않는다", async () => {
    request.mockResolvedValue({ ...extended, selectable_categories: [] });
    const card = mount(); card.click("자동승인"); await flush();
    expect(checkbox(card, "모든 항목 허용").props.checked).toBe(false);
  });

  it("무제한 설정을 해제하면 꺼짐으로 표시하고 무제한 잔여량을 남기지 않는다", async () => {
    const active = saved(null, null);
    request.mockResolvedValueOnce(active).mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ ...active, enabled: false });
    confirm.mockReturnValue(true);
    const card = mount(); card.click("자동승인"); await flush();
    card.click("즉시 해제"); await flush();
    expect(request).toHaveBeenNthCalledWith(2, policyPath, expect.objectContaining({ method: "DELETE" }));
    expect(card.text()).toContain("꺼짐");
    expect(card.text()).toContain("남은 시간 00:00");
    expect(card.text()).toContain("남은 횟수 —");
    expect(card.text()).not.toContain("남은 횟수 무제한");
    expect(card.button("즉시 해제").props.disabled).toBe(true);
  });

  it.each([
    [403, "대표님 계정으로 로그인해야 켤 수 있습니다"],
    [500, "자동승인 설정을 저장하지 못했습니다."],
  ])("무제한 저장이 %i로 실패하면 켜짐으로 표시하지 않는다", async (status, notice) => {
    request.mockResolvedValueOnce(extended).mockRejectedValueOnce(new ChatApiError(status, "failed"));
    confirm.mockReturnValue(true);
    const card = mount(); card.click("자동승인"); await flush();
    selectEverything(card);
    choose(card, "시간", "unlimited");
    choose(card, "건수", "unlimited");
    card.click("켜기"); await flush();
    expect(card.text()).toContain(notice);
    expect(card.text()).toContain("꺼짐");
    expect(request).toHaveBeenCalledTimes(2);
    if (status === 500) {
      confirm.mockReturnValue(false);
      card.click("다시 시도");
      expect(request).toHaveBeenCalledTimes(2);
    }
  });

  it("서버에서 받은 선택 상태와 상태 줄을 복원한다", async () => {
    request.mockResolvedValue({ ...on, ...supported, enabled: true, remaining_seconds: 100, allow_any: true, allowed_always_manual: ["credentials"] });
    const card = mount(); card.click("자동승인"); await flush();
    expect(checkbox(card, "분류되지 않은 작업까지 전부 자동승인").props.checked).toBe(true);
    expect(checkbox(card, "비밀번호·자격증명").props.checked).toBe(true);
    expect(card.text()).toContain("전부 자동승인 켜짐");
    expect(card.text()).toContain("항상 수동 1개 허용");
  });

  it("422 응답 detail을 오류 영역에 표시한다", async () => {
    request.mockResolvedValueOnce(supported).mockRejectedValueOnce(new ChatApiError(422, '422: {"detail":"시간과 건수를 정하세요"}'));
    const card = mount(); card.click("자동승인"); await flush(); card.click("켜기"); await flush();
    expect(card.text()).toContain("시간과 건수를 정하세요");
  });

  it("정책이 꺼져 있어도 순찰 초기 상태와 KST 시각을 표시하고 즉시 끈다", async () => {
    patrolRequest.mockResolvedValueOnce({ enabled: true, global_enabled: false, last_patrol_at: "2026-12-04T15:05:00Z" })
      .mockResolvedValueOnce({ enabled: false, global_enabled: false, last_patrol_at: "2026-12-04T15:05:00Z" });
    const card = mount();
    card.click("자동승인");
    await flush();
    const toggle = () => card.render().find(item => item.props.role === "switch")!;
    expect(toggle().props).toMatchObject({ checked: true, disabled: false });
    expect(card.text()).toContain("전체 감지기가 꺼져 있어 지금은 동작하지 않습니다");
    expect(card.text()).toContain("마지막 순찰 12/05 00:05 KST");
    toggle().props.onChange?.({ target: { checked: false } });
    expect(toggle().props).toMatchObject({ checked: false, disabled: true });
    expect(patrolRequest).toHaveBeenCalledTimes(2);
    expect(patrolRequest).toHaveBeenLastCalledWith("/chat/sessions/session-1/work-patrol", expect.objectContaining({ method: "PUT", body: JSON.stringify({ enabled: false }) }));
    await flush();
    expect(toggle().props).toMatchObject({ checked: false, disabled: false });
  });

  it("순찰 저장 실패 시 기존 값으로 되돌리고 오류를 표시한다", async () => {
    patrolRequest.mockResolvedValueOnce({ enabled: true, global_enabled: true, last_patrol_at: null })
      .mockRejectedValueOnce(new Error("network"));
    const card = mount();
    card.click("자동승인");
    await flush();
    const toggle = () => card.render().find(item => item.props.role === "switch")!;
    toggle().props.onChange?.({ target: { checked: false } });
    await flush();
    expect(toggle().props.checked).toBe(true);
    expect(card.text()).toContain("순찰 설정을 저장하지 못했습니다.");
  });
  it("무기한 시간을 확인하면 hours를 null로 저장한다", async () => {
    confirm.mockReturnValue(true);
    const card = mount();
    card.click("자동승인");
    await flush();
    const label = card.render().find(item => item.type === "label" && content(item.props.children).startsWith("시간"))!;
    elements(label).find(item => item.type === "select")!.props.onChange?.({ target: { value: "unlimited" } });
    card.click("켜기");
    expect(confirm).toHaveBeenCalledOnce();
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("직접 끌 때까지 자동승인이 유지됩니다."));
    expect(JSON.parse(request.mock.calls[1][1]!.body as string).hours).toBeNull();
    await flush();
  });

  it("무기한 시간과 횟수 정책을 복원하고 해제할 수 있다", async () => {
    request.mockResolvedValueOnce({ ...on, unlimited_time: true, remaining_seconds: null, expires_at: null, unlimited: true, max_count: null, remaining_count: null });
    const card = mount();
    card.click("자동승인");
    await flush();
    expect(card.text()).toContain("남은 시간 무기한");
    expect(card.text()).toContain("무기한 · 무제한 — 직접 끌 때까지 유지");
    expect(card.text()).not.toMatch(/null|NaN/);
    expect(card.button("즉시 해제").props.disabled).toBe(false);
    const label = card.render().find(item => item.type === "label" && content(item.props.children).startsWith("시간"))!;
    expect(elements(label).find(item => item.type === "select")!.props.value).toBe("unlimited");
    confirm.mockReturnValue(true);
    card.click("즉시 해제");
    expect(request).toHaveBeenLastCalledWith(policyPath, expect.objectContaining({ method: "DELETE" }));
    await flush();
  });

  it("구 응답의 유한 시간 표시와 선택 상태를 유지한다", async () => {
    request.mockResolvedValueOnce(on);
    const card = mount();
    card.click("자동승인");
    await flush();
    expect(card.text()).toContain("남은 시간 07:30");
    const label = card.render().find(item => item.type === "label" && content(item.props.children).startsWith("시간"))!;
    expect(elements(label).find(item => item.type === "select")!.props.value).toBe(8);
  });

  it("무기한 시간 확인을 취소하면 저장하지 않는다", async () => {
    confirm.mockReturnValue(false);
    const card = mount();
    card.click("자동승인");
    await flush();
    const label = card.render().find(item => item.type === "label" && content(item.props.children).startsWith("시간"))!;
    elements(label).find(item => item.type === "select")!.props.onChange?.({ target: { value: "unlimited" } });
    card.click("켜기");
    expect(confirm).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("무제한 선택을 확인하면 max_count를 null로 저장한다", async () => {
    confirm.mockReturnValue(true);
    const card = mount();
    card.click("자동승인");
    await flush();
    const label = card.render().find(item => item.type === "label" && content(item.props.children).startsWith("건수"))!;
    elements(label).find(item => item.type === "select")!.props.onChange?.({ target: { value: "unlimited" } });
    card.click("켜기");
    expect(confirm).toHaveBeenCalledOnce();
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("만료 시간까지 횟수 제한 없이 자동승인합니다"));
    expect(JSON.parse(request.mock.calls[1][1]!.body as string).max_count).toBeNull();
    await flush();
  });

  it("무제한 정책을 표시하고 선택 상태를 복원한다", async () => {
    request.mockResolvedValueOnce({ ...on, unlimited: true, max_count: null, remaining_count: null });
    const card = mount();
    card.click("자동승인");
    await flush();
    expect(card.text()).toContain("남은 횟수 무제한");
    expect(card.text()).not.toContain("null");
    expect(card.text()).not.toContain("남은 횟수 —");
    const label = card.render().find(item => item.type === "label" && content(item.props.children).startsWith("건수"))!;
    expect(elements(label).find(item => item.type === "select")!.props.value).toBe("unlimited");
  });

  it("구 API 정책은 숫자 횟수와 선택 상태를 유지한다", async () => {
    request.mockResolvedValueOnce(on);
    const card = mount();
    card.click("자동승인");
    await flush();
    expect(card.text()).toContain("남은 횟수 49/50");
    const label = card.render().find(item => item.type === "label" && content(item.props.children).startsWith("건수"))!;
    expect(elements(label).find(item => item.type === "select")!.props.value).toBe(50);
  });

  it("무제한 확인을 취소하면 저장하지 않는다", async () => {
    confirm.mockReturnValue(false);
    const card = mount();
    card.click("자동승인");
    await flush();
    const label = card.render().find(item => item.type === "label" && content(item.props.children).startsWith("건수"))!;
    elements(label).find(item => item.type === "select")!.props.onChange?.({ target: { value: "unlimited" } });
    card.click("켜기");
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("만료 시간까지 횟수 제한 없이 자동승인합니다"));
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("선택 가능한 7종은 기본 해제이며 전체 선택과 개별 해제를 저장한다", async () => {
    request.mockResolvedValue(selectableOff);
    confirm.mockReturnValue(true);
    const card = mount();
    card.click("자동승인");
    await flush();
    const checkbox = (label: string) => {
      const item = card.render().find(element => element.type === "label" && content(element.props.children).includes(label))!;
      return elements(item).find(element => element.type === "input")!;
    };
    expect(card.render().filter(item => item.type === "label" && content(item.props.children).includes("자동승인 허용")).map(item => elements(item).find(element => element.type === "input")!.props.checked)).toEqual(Array(7).fill(false));
    checkbox("모든 항목 허용").props.onChange?.({ target: { checked: true } });
    expect(checkbox("모든 항목 허용").props.checked).toBe(true);
    expect(card.text()).toContain("주의");
    card.click("켜기");
    expect(JSON.parse(request.mock.calls[1][1]!.body as string)).toMatchObject({ allowed_opt_in: selectableKeys, allow_all: true, excluded_categories: [] });
    await flush();
    checkbox("모든 항목 허용").props.onChange?.({ target: { checked: true } });
    checkbox("실서버 배포 자동승인 허용").props.onChange?.({ target: { checked: false } });
    expect(checkbox("모든 항목 허용").props.checked).toBe(false);
    const input = { indeterminate: false };
    checkbox("모든 항목 허용").props.ref?.(input);
    expect(input.indeterminate).toBe(true);
    card.click("켜기");
    expect(JSON.parse(request.mock.calls[3][1]!.body as string)).toMatchObject({ allowed_opt_in: selectableKeys.slice(1), allow_all: false, excluded_categories: ["production_deploy"] });
    await flush();
  });

  it("위험 범주 확인을 취소하면 저장하지 않는다", async () => {
    request.mockResolvedValue(selectableOff);
    confirm.mockReturnValue(false);
    const card = mount();
    card.click("자동승인");
    await flush();
    const label = card.render().find(item => item.type === "label" && content(item.props.children).includes("DB 쓰기·마이그레이션 자동승인 허용"))!;
    elements(label).find(item => item.type === "input")!.props.onChange?.({ target: { checked: true } });
    card.click("켜기");
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("DB 쓰기·마이그레이션"));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("허용한 항목은 위험도가 높아도 자동승인됩니다. 분류할 수 없는 작업, 실매매, 승인 게이트 변경, 삭제, 비밀번호·자격증명, 최고위험 작업은 계속 승인카드로 올라옵니다."));
    expect(card.text()).toContain("허용한 항목은 위험도가 높아도 자동승인됩니다. 분류할 수 없는 작업, 실매매, 승인 게이트 변경, 삭제, 비밀번호·자격증명, 최고위험 작업은 계속 승인카드로 올라옵니다.");
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("잠긴 기본 제외 항목을 보여주며 정책이 없는 세션도 표시한다", async () => {
    const card = mount();
    card.click("자동승인");
    await flush();
    expect(card.text()).toContain("꺼짐");
    expect(card.text()).toContain("남은 시간 00:00");
    expect(card.text()).toContain("남은 횟수 0/—");
    const locks = card.render().filter(item => item.type === "label" && content(item.props.children).includes("항상 수동"));
    expect(locks.map(item => content(item.props.children))).toEqual([
      "운영 배포 🔒 항상 수동", "DB 쓰기·마이그레이션 🔒 항상 수동", "주문·자금 🔒 항상 수동",
      "$5 초과 🔒 항상 수동", "외부 발송 🔒 항상 수동",
    ]);
    for (const label of locks) expect(elements(label).find(item => item.type === "input")!.props).toMatchObject({ checked: true, disabled: true });
    for (const key of defaultKeys) expect(card.text()).not.toContain(key);
  });

  it("읽기 조사 선택 후 켜기를 누르면 8시간·50건·기본 제외만 보낸다", async () => {
    const save = deferred<typeof on>();
    request.mockResolvedValueOnce({ ...off, excluded_categories: [...defaultKeys, "read_only"] })
      .mockReturnValueOnce(save.promise).mockResolvedValueOnce(on);
    const card = mount();
    card.click("자동승인");
    await flush();
    card.click("읽기 조사");
    expect(request).toHaveBeenCalledTimes(1);
    card.click("켜기");
    expect(request).toHaveBeenLastCalledWith(policyPath, expect.objectContaining({ method: "PUT" }));
    expect(JSON.parse(request.mock.calls[1][1]!.body as string)).toEqual({
      enabled: true, hours: 8, max_count: 50, excluded_categories: defaultKeys,
    });
    expect(card.text()).toContain("꺼짐");
    expect(request).toHaveBeenCalledTimes(2);
    save.resolve(on);
    await flush();
    expect(request).toHaveBeenNthCalledWith(3, policyPath, expect.objectContaining({ cache: "no-store" }));
    expect(card.text()).toContain("켜짐");
    expect(card.text()).toContain("남은 횟수 49/50");
  });

  it("읽기 도구만 추가로 제외할 수 있다", async () => {
    const card = mount();
    card.click("자동승인");
    await flush();
    const label = card.render().find(item => item.type === "label" && content(item.props.children) === "읽기 도구")!;
    elements(label).find(item => item.type === "input")!.props.onChange?.({ target: { checked: true } });
    card.click("켜기");
    expect(JSON.parse(request.mock.calls[1][1]!.body as string).excluded_categories).toEqual([...defaultKeys, "read_only"]);
    await flush();
  });

  it("서버 미지원 템플릿 2종은 비활성이며 요청을 보내지 않는다", async () => {
    const card = mount();
    card.click("자동승인");
    await flush();
    for (const name of ["러너 재작업·push까지만", "문서 초안"]) {
      expect(card.button(name).props.disabled).toBe(true);
      card.click(name);
    }
    expect(request).toHaveBeenCalledTimes(1);
    expect(card.text()).toContain("서버 지원 예정 — 지금 켜도 해당 카드는 자동승인되지 않습니다");
  });

  it("PUT 403 안내를 표시하고 카드를 읽기 전용으로 전환한다", async () => {
    request.mockResolvedValueOnce(on).mockRejectedValueOnce(new ChatApiError(403, "Human CEO authentication required"));
    const card = mount();
    card.click("자동승인");
    await flush();
    card.click("갱신");
    await flush();
    expect(card.render().find(item => item.props.role === "alert")?.props.children).toBeDefined();
    expect(card.text()).toContain("대표님 계정으로 로그인해야 켤 수 있습니다");
    expect(card.text()).toContain("켜짐");
    for (const name of ["갱신", "즉시 해제", "읽기 조사"]) expect(card.button(name).props.disabled).toBe(true);
    expect(request).toHaveBeenCalledTimes(2);
    request.mockResolvedValueOnce(on);
    card.click("자동승인");
    await flush();
    expect(card.text()).toContain("대표님 계정으로 로그인해야 켤 수 있습니다");
    expect(card.button("갱신").props.disabled).toBe(true);
  });

  it("확인을 취소하면 유지하고, 확인하면 DELETE 성공 뒤 GET을 호출한다", async () => {
    request.mockResolvedValueOnce(on).mockResolvedValueOnce(undefined);
    confirm.mockReturnValueOnce(false).mockReturnValueOnce(true);
    const card = mount();
    card.click("자동승인");
    await flush();
    card.click("즉시 해제");
    expect(request).toHaveBeenCalledTimes(1);
    card.click("즉시 해제");
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenLastCalledWith(policyPath, expect.objectContaining({ method: "DELETE" }));
    await flush();
    expect(request).toHaveBeenNthCalledWith(3, policyPath, expect.objectContaining({ cache: "no-store" }));
    expect(card.text()).toContain("꺼짐");
  });

  it("세션 A → B → A 전환에서 처음 A의 늦은 조회를 버린다", async () => {
    const old = deferred<typeof on>();
    request.mockReturnValueOnce(old.promise);
    const first = mount("A");
    first.click("자동승인");
    const oldSignal = request.mock.calls[0][1]?.signal;
    first.unmount();
    const second = mount("B");
    second.click("자동승인");
    await flush();
    expect(request).toHaveBeenLastCalledWith("/chat/sessions/B/auto-approve-policy", expect.anything());
    second.unmount();
    const current = mount("A");
    current.click("자동승인");
    await flush();
    old.resolve(on);
    await flush();
    expect(oldSignal?.aborted).toBe(true);
    expect(current.text()).toContain("꺼짐");
    expect(first.text()).not.toContain("켜짐");
    expect(request).toHaveBeenCalledTimes(3);
  });

  it("이전 세션의 늦은 PUT 성공은 후속 GET을 시작하지 않는다", async () => {
    const save = deferred<typeof on>();
    request.mockResolvedValueOnce(off).mockReturnValueOnce(save.promise);
    const first = mount("A");
    first.click("자동승인");
    await flush();
    first.click("켜기");
    first.unmount();
    const second = mount("B");
    second.click("자동승인");
    save.resolve(on);
    await flush();
    expect(request).toHaveBeenCalledTimes(3);
    expect(second.text()).toContain("꺼짐");
  });

  it("만료 시각은 KST로 표시하고 최근 기록 대신 내역 보기 버튼을 제공한다", async () => {
    request.mockResolvedValueOnce({
      ...on,
      recent_auto_approvals: Array.from({ length: 11 }, (_, i) => ({
        id: String(i), action_type: "search_code", action_summary: `요약 ${i}`,
        decided_at: "2026-12-04T15:05:00Z",
      })),
    });
    const onOpenHistory = vi.fn();
    const card = mount("session-1", onOpenHistory);
    card.click("자동승인");
    await flush();
    const times = card.render().filter(item => item.type === "time");
    expect(times).toHaveLength(1);
    expect(content(times[0])).toMatch(/12\. 04\..*20:30 KST/);
    expect(card.text()).toContain("남은 시간 07:30");
    expect(card.text()).not.toContain("최근 자동승인");
    expect(card.text()).not.toContain("요약 0");
    card.click("자동승인 내역 보기");
    expect(onOpenHistory).toHaveBeenCalledOnce();
    expect(mount().button("자동승인 내역 보기")).toBeUndefined();
  });

  it("조회 5xx 오류를 재시도할 수 있다", async () => {
    request.mockRejectedValueOnce(new ChatApiError(503, "unavailable"));
    const card = mount();
    card.click("자동승인");
    await flush();
    expect(card.text()).toContain("자동승인 상태를 불러오지 못했습니다.");
    expect(card.button("켜기").props.disabled).toBe(true);
    card.click("다시 시도");
    await flush();
    expect(card.text()).toContain("꺼짐");
  });

  it("저장 네트워크 오류 뒤 GET을 건너뛰고 사용자가 다시 시도할 수 있다", async () => {
    request.mockResolvedValueOnce(off).mockRejectedValueOnce(new TypeError("Network error"))
      .mockResolvedValueOnce(on).mockResolvedValueOnce(on);
    const card = mount();
    card.click("자동승인");
    await flush();
    card.click("켜기");
    await flush();
    expect(request).toHaveBeenCalledTimes(2);
    expect(card.text()).toContain("꺼짐");
    card.click("다시 시도");
    await flush();
    expect(request).toHaveBeenNthCalledWith(3, policyPath, expect.objectContaining({ method: "PUT" }));
    expect(request).toHaveBeenCalledTimes(4);
    expect(card.text()).toContain("켜짐");
  });

  it("PUT 성공 뒤 조회만 실패한 경우 PUT을 반복하지 않는다", async () => {
    request.mockResolvedValueOnce(off).mockResolvedValueOnce(on)
      .mockRejectedValueOnce(new ChatApiError(500, "unavailable")).mockResolvedValueOnce(on);
    const card = mount();
    card.click("자동승인");
    await flush();
    card.click("켜기");
    await flush();
    expect(card.text()).toContain("꺼짐");
    expect(card.button("켜기").props.disabled).toBe(true);
    card.click("다시 시도");
    await flush();
    expect(request).toHaveBeenNthCalledWith(4, policyPath, expect.objectContaining({ cache: "no-store" }));
    expect(card.text()).toContain("켜짐");
  });
});


describe("자동승인 종료 안내", () => {
  function expired(metadata: Record<string, unknown> = {}) {
    return mountComponent(() => AutoApproveExpiredCard({
      sessionId: "session-1", createdAt: "2026-12-07T00:00:00Z",
      metadata: {
        kind: "auto_approve_expired", reason: "expired", policy_id: "policy-1",
        disabled_at_kst: "2026-12-07T10:15:00+09:00", settings: { hours: 8, max_count: 50 },
        renew_payload: { hours: 8, max_count: 50 }, ...metadata,
      },
      onOpenSettings: openSettings,
    }));
  }
  const openSettings = vi.fn();
  it("종료 시각과 직전 설정 및 설정 창 버튼을 표시한다", () => {
    const card = expired();
    expect(card.text()).toContain("자동승인이 꺼졌습니다(만료)");
    expect(card.text()).toContain("10:15 KST");
    expect(card.text()).toContain("8시간 · 50회");
    card.click("설정 바꿔 켜기");
    expect(openSettings).toHaveBeenCalled();
  });
  it("횟수 소진과 알 수 없는 사유를 횟수 소진으로 표시한다", () => {
    expect(expired({ reason: "exhausted" }).text()).toContain("자동승인이 꺼졌습니다(횟수 소진)");
    expect(expired({ reason: "other" }).text()).toContain("자동승인이 꺼졌습니다(횟수 소진)");
  });
  it("갱신 성공을 즉시 표시한다", async () => {
    request.mockResolvedValueOnce({ result: "renewed", policy: { expires_at: "2026-12-07T08:00:00Z" } });
    const card = expired();
    card.click("같은 설정으로 다시 켜기");
    await flush();
    expect(request).toHaveBeenCalledWith(`${policyPath}/renew`, { method: "POST" }, { softAuth: true });
    expect(card.text()).toContain("다시 켜짐 · 만료");
    expect(card.text()).toContain("17:00 KST");
  });
  it("이미 켜진 상태를 표시한다", async () => {
    request.mockResolvedValueOnce({ result: "already_enabled", policy: { expires_at: "2026-12-07T08:00:00Z" } });
    const card = expired();
    card.click("같은 설정으로 다시 켜기");
    await flush();
    expect(card.text()).toContain("이미 켜져 있음");
  });
  it("권한 또는 연결 오류 후 다시 시도한다", async () => {
    request.mockRejectedValueOnce(new ChatApiError(403, "forbidden")).mockResolvedValueOnce({ expires_at: "2026-12-07T08:00:00Z" });
    const card = expired();
    card.click("같은 설정으로 다시 켜기");
    await flush();
    expect(card.text()).toContain("권한이 없습니다");
    card.click("다시 시도");
    await flush();
    expect(card.text()).toContain("다시 켜짐");
  });
  it("연결 오류를 표시하고 재시도를 제공한다", async () => {
    request.mockRejectedValueOnce(new Error("network"));
    const card = expired();
    card.click("같은 설정으로 다시 켜기");
    await flush();
    expect(card.text()).toContain("연결을 확인");
    expect(card.button("다시 시도")).toBeTruthy();
  });
  it("404에서는 기존 자동승인 창만 연다", async () => {
    request.mockRejectedValueOnce(new ChatApiError(404, "not found"));
    const card = expired();
    card.click("같은 설정으로 다시 켜기");
    await flush();
    expect(card.button("자동승인 창 열기")).toBeTruthy();
    expect(card.text()).not.toContain("같은 설정으로 다시 켜기");
  });
});
