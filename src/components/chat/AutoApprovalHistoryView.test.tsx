import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ChatApiError } from "@/app/chat/api";

const path = "/chat/sessions/session-1/auto-approvals";
const decidedAt = "2026-12-04T15:05:00Z";
const first = {
  id: "approval-1", session_id: "session-1", session_title: "원본 세션",
  action_type: "search_code", action_summary: "첫 번째 승인\n검색 결과", risk_level: null,
  decided_at: decidedAt, decided_by: "auto",
};
const second = {
  ...first, id: "approval-2", session_id: "session-2", session_title: "다른 세션",
  action_type: "unknown_tool", action_summary: null, decided_at: null,
};

type HistoryItem = Omit<typeof first, "session_title" | "action_summary" | "decided_at"> & {
  session_title: string | null;
  action_summary: string | null;
  decided_at: string | null;
};

function page(items: HistoryItem[] = [first], scope: "session" | "all" = "session") {
  return { scope, items, total: items.length, next_before_decided_at: null, next_before_id: null };
}

const flush = () => new Promise<void>(resolve => setImmediate(resolve));

// The shared hook harness registers these cases when this file is run directly.
// When imported by the harness, it registers them itself.
if (expect.getState().testPath?.endsWith("AutoApprovalHistoryView.test.tsx")) {
  await import("./SessionAutoApproveCard.test");
}
const { default: AutoApprovalHistoryView } = await import("./AutoApprovalHistoryView");

export function registerAutoApprovalHistoryTests(
  mount: (render: () => ReactNode) => { click: (name: string) => void; text: () => string },
  request: Mock,
) {
  describe("자동승인 내역", () => {
    beforeEach(() => request.mockReset());

    it("첫 렌더에 이 세션의 50건을 요청하고 KST 시각, 도구 이름, 요약을 표시한다", async () => {
      request.mockResolvedValueOnce(page([first, second]));
      const view = mount(() => AutoApprovalHistoryView({ sessionId: "session-1" }));
      expect(view.text()).toContain("자동승인 내역을 불러오는 중입니다.");
      expect(request).toHaveBeenCalledWith(`${path}?scope=session&limit=50`, expect.objectContaining({ cache: "no-store" }));
      await flush();
      const text = view.text();
      expect(text).toContain("총 2건");
      expect(text).toContain("12/05 00:05코드 검색첫 번째 승인\n검색 결과");
      expect(text).toContain("—기타 도구—");
      expect(text).not.toMatch(/search_code|unknown_tool|approval-1|원본 세션/);
    });

    it("전체 세션으로 전환하면 각 세션 제목을 표시하고 선택한 세션 ID를 전달한다", async () => {
      request.mockResolvedValueOnce(page()).mockResolvedValueOnce(page([second, { ...first, session_title: null }], "all"));
      const onOpenSession = vi.fn();
      const view = mount(() => AutoApprovalHistoryView({ sessionId: "session-1", onOpenSession }));
      await flush();
      view.click("전체 세션");
      expect(request).toHaveBeenLastCalledWith(`${path}?scope=all&limit=50`, expect.anything());
      await flush();
      expect(view.text()).toContain("다른 세션");
      expect(view.text()).toContain("제목 없는 세션");
      view.click("다른 세션");
      expect(onOpenSession).toHaveBeenCalledWith("session-2");
    });

    it("0건이면 빈 목록 안내를 표시한다", async () => {
      request.mockResolvedValueOnce(page([]));
      const view = mount(() => AutoApprovalHistoryView({ sessionId: "session-1" }));
      await flush();
      expect(view.text()).toContain("총 0건");
      expect(view.text()).toContain("자동승인된 항목이 없습니다");
    });

    it.each([
      [new ChatApiError(404, "not found"), "자동승인 내역을 찾을 수 없습니다."],
      [new TypeError("Failed to fetch"), "자동승인 내역을 불러오지 못했습니다."],
    ])("조회 오류에 안내를 표시하고 다시 시도한다 (%s)", async (error, message) => {
      request.mockRejectedValueOnce(error).mockResolvedValueOnce(page());
      const view = mount(() => AutoApprovalHistoryView({ sessionId: "session-1" }));
      await flush();
      expect(view.text()).toContain(message);
      view.click("다시 시도");
      expect(request).toHaveBeenCalledTimes(2);
      expect(request).toHaveBeenLastCalledWith(`${path}?scope=session&limit=50`, expect.anything());
      await flush();
      expect(view.text()).toContain("첫 번째 승인");
      expect(view.text()).not.toContain(message);
    });

    it("더 보기는 두 커서 인자로 요청하고 다음 항목을 뒤에 이어 붙인다", async () => {
      request.mockResolvedValueOnce({ ...page(), total: 2, next_before_decided_at: decidedAt, next_before_id: first.id })
        .mockRejectedValueOnce(new TypeError("Failed to fetch"))
        .mockResolvedValueOnce({ ...page([{ ...second, action_summary: "두 번째 승인" }]), total: 2 });
      const view = mount(() => AutoApprovalHistoryView({ sessionId: "session-1" }));
      await flush();
      view.click("더 보기");
      const nextUrl = `${path}?scope=session&limit=50&before_decided_at=2026-12-04T15%3A05%3A00Z&before_id=approval-1`;
      expect(request).toHaveBeenLastCalledWith(nextUrl, expect.anything());
      await flush();
      expect(view.text()).toContain("첫 번째 승인");
      view.click("다시 시도");
      expect(request).toHaveBeenLastCalledWith(nextUrl, expect.anything());
      await flush();
      expect(view.text()).toMatch(/첫 번째 승인[\s\S]*두 번째 승인/);
      expect(view.text()).not.toContain("더 보기");
    });

    it("전체 세션 전환 후 늦게 도착한 이전 범위 응답을 무시한다", async () => {
      let resolveFirst!: (value: ReturnType<typeof page>) => void;
      request.mockReturnValueOnce(new Promise(resolve => { resolveFirst = resolve; }))
        .mockResolvedValueOnce(page([second], "all"));
      const view = mount(() => AutoApprovalHistoryView({ sessionId: "session-1" }));
      view.click("전체 세션");
      expect(request.mock.calls[0][1].signal.aborted).toBe(true);
      await flush();
      resolveFirst(page());
      await flush();
      expect(view.text()).toContain("다른 세션");
      expect(view.text()).not.toContain("첫 번째 승인");
    });

    it("세션이 바뀌면 이전 행을 숨기고 새 세션에서 다시 조회한다", async () => {
      request.mockResolvedValueOnce(page()).mockResolvedValueOnce(page([{ ...second, action_summary: "새 세션 승인" }]));
      let sessionId = "session-1";
      const view = mount(() => AutoApprovalHistoryView({ sessionId }));
      await flush();
      expect(view.text()).toContain("첫 번째 승인");
      sessionId = "session-2";
      expect(view.text()).not.toContain("첫 번째 승인");
      expect(request).toHaveBeenLastCalledWith("/chat/sessions/session-2/auto-approvals?scope=session&limit=50", expect.anything());
      await flush();
      expect(view.text()).toContain("새 세션 승인");
    });
  });
}
