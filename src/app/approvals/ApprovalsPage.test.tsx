import type { ComponentProps, ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApprovalSelectAll } from "@/components/chat/ApprovalSelectAll";
import { getApprovalSelection, toggleApprovalSelection } from "@/lib/approvalDecision";
import ApprovalsPage from "./page";

const hooks = vi.hoisted(() => ({
  values: [] as unknown[],
  position: 0,
  effects: [] as Array<() => (() => void) | void>,
  mounting: true,
}));
const api = vi.hoisted(() => ({
  getPendingApprovals: vi.fn(),
  getApprovalNotifications: vi.fn(),
  getApprovalGateStatus: vi.fn(),
}));

vi.mock("@/lib/api", () => ({ api }));
vi.mock("@/components/Header", () => ({ default: () => null }));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return {
    ...react,
    useState: <T,>(initial: T) => {
      const index = hooks.position++;
      if (!(index in hooks.values)) hooks.values[index] = initial;
      return [hooks.values[index], (update: T | ((prev: T) => T)) => {
        hooks.values[index] = typeof update === "function"
          ? (update as (prev: T) => T)(hooks.values[index] as T)
          : update;
      }];
    },
    useRef: <T,>(current: T) => {
      const index = hooks.position++;
      return hooks.values[index] ??= { current };
    },
    useEffect: (effect: () => (() => void) | void) => {
      if (hooks.mounting) hooks.effects.push(effect);
    },
    useCallback: (callback: unknown) => callback,
  };
});

type Element = ReactElement<{
  children?: ReactNode;
  checked?: boolean;
  disabled?: boolean;
  "aria-label"?: string;
  role?: string;
  onChange?: () => void;
  onClick?: () => void;
  ref?: (input: { indeterminate: boolean }) => void;
  style?: React.CSSProperties;
}>;

function elements(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const element = node as Element;
  if (element.type === ApprovalSelectAll) {
    return elements(ApprovalSelectAll(element.props as ComponentProps<typeof ApprovalSelectAll>));
  }
  return [element, ...elements(element.props.children)];
}

const pending = [
  { id: "one", tool: "첫 요청", risk: "high" },
  { id: "two space", tool: "두 번째 요청", risk: "medium" },
  { id: "critical", tool: "주문 요청", risk: "critical" },
].map((item) => ({ ...item, summary: "", requested_by: "session", work_key: "", at: "" }));

function render() {
  hooks.position = 0;
  return elements(ApprovalsPage());
}

function checkbox(label: string) {
  return render().find((element) => element.props["aria-label"] === label)!.props;
}

function button(label: string) {
  return render().find((element) => element.type === "button" && element.props.children === label)!.props;
}

const selectAll = () => checkbox("승인 카드 전체 선택");
const first = () => checkbox("첫 요청 일괄 처리 선택");
const second = () => checkbox("두 번째 요청 일괄 처리 선택");
const critical = () => checkbox("주문 요청 개별 처리 대상");
const status = () => render().find((element) => element.props.role === "status")?.props.children;
const json = (status = 200, detail?: string) => Response.json({ detail }, { status });
const cleanup: Array<() => void> = [];

beforeEach(async () => {
  hooks.values = [];
  hooks.mounting = true;
  api.getPendingApprovals.mockResolvedValue({ pending });
  api.getApprovalNotifications.mockResolvedValue({ notifications: [] });
  api.getApprovalGateStatus.mockResolvedValue({ live_trading_gate: true });
  render();
  hooks.mounting = false;
  for (const effect of hooks.effects.splice(0)) {
    const dispose = effect();
    if (dispose) cleanup.push(dispose);
  }
  await vi.waitFor(() => expect(render().some((element) => element.props["aria-label"] === "승인 카드 전체 선택")).toBe(true));
});

afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose();
  vi.unstubAllGlobals();
});

describe("approval card bulk selection", () => {
  it("selects all eligible rows and clears them on the next click", () => {
    expect(render().find((element) => element.type === "label")?.props.style).toMatchObject({ minHeight: 44 });
    selectAll().onChange!();
    expect([selectAll().checked, first().checked, second().checked]).toEqual([true, true, true]);
    expect(critical()).toMatchObject({ checked: false, disabled: true });
    selectAll().onChange!();
    expect([selectAll().checked, first().checked, second().checked]).toEqual([false, false, false]);
  });

  it("sets the native indeterminate property when some rows are selected", () => {
    const input = { indeterminate: false };
    first().onChange!();
    expect(selectAll().checked).toBe(false);
    selectAll().ref!(input);
    expect(input.indeterminate).toBe(true);
    selectAll().onChange!();
    selectAll().ref!(input);
    expect(input.indeterminate).toBe(false);
    expect(second().checked).toBe(true);
  });

  it("limits selection to visible eligible cards and preserves selections outside the view", () => {
    const selected = new Set(["hidden", "critical"]);
    const view = getApprovalSelection(pending, selected);
    expect(view).toEqual({ eligibleIds: ["one", "two space"], selectedIds: [], criticalCount: 1 });
    const all = toggleApprovalSelection(selected, view.eligibleIds);
    expect(getApprovalSelection(pending, all).selectedIds).toEqual(["one", "two space"]);
    expect(toggleApprovalSelection(all, view.eligibleIds)).toEqual(selected);
  });

  it("posts the existing single-approval request for the selected ID only", async () => {
    const fetch = vi.fn(async () => json());
    vi.stubGlobal("fetch", fetch);
    second().onChange!();
    button("선택 승인(이번만)").onClick!();
    await vi.waitFor(() => expect(status()).toBe("승인 1건 / 실패 0건"));
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/\/approvals\/two%20space\/decide\?decision=approved&scope=single&hours=2$/),
      expect.objectContaining({ method: "POST" }),
    );
    expect(first().checked).toBe(false);
    expect(critical()).toMatchObject({ checked: false, disabled: true });
  });

  it("keeps a reconfirmation failure selected, disables actions during the batch, and allows rejection", async () => {
    let resolveFirst!: (response: Response) => void;
    const firstResponse = new Promise<Response>((resolve) => { resolveFirst = resolve; });
    const fetch = vi.fn()
      .mockReturnValueOnce(firstResponse)
      .mockResolvedValueOnce(json(409, "high_risk_confirmation_required"))
      .mockResolvedValueOnce(json());
    vi.stubGlobal("fetch", fetch);

    selectAll().onChange!();
    button("선택 승인(이번만)").onClick!();
    expect(button("선택 거부").disabled).toBe(true);
    expect(second().disabled).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    resolveFirst(json());

    await vi.waitFor(() => expect(status()).toBe(
      "승인 1건 / 실패 1건(외부 쓰기를 포함한 승인이라 한 번 더 확인이 필요합니다. 카드에서 개별 승인해 주세요.)",
    ));
    expect(fetch.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
      expect.stringMatching(/\/approvals\/one\/decide$/),
      expect.stringMatching(/\/approvals\/two%20space\/decide$/),
    ]);
    expect(fetch.mock.calls[1][0]).not.toContain("confirm_high_risk");
    expect(second()).toMatchObject({ checked: true, disabled: false });

    button("선택 거부").onClick!();
    await vi.waitFor(() => expect(status()).toBe("거부 1건 / 실패 0건"));
    expect(fetch).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/approvals\/two%20space\/decide\?decision=rejected$/),
      expect.objectContaining({ method: "POST" }),
    );
  });
});
