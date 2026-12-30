import { beforeEach, describe, expect, it, vi } from "vitest";
import { TODO_PAGE_SIZE } from "../../../app/chat/todoView";

vi.mock("react", () => ({
  useCallback: (fn: unknown) => fn,
  useMemo: (fn: () => unknown) => fn(),
  useRef: (current: unknown) => ({ current }),
  useState: (initial: unknown) => [initial, vi.fn()],
}));

vi.mock("../../../app/chat/api", () => ({
  chatApi: vi.fn(),
  chatApiThrottled: vi.fn(),
}));

import { chatApi, chatApiThrottled } from "../../../app/chat/api";
import { useSessionTodos } from "../../../app/chat/useSessionTodos";

describe("session TODO list requests", () => {
  beforeEach(() => vi.clearAllMocks());

  it("keeps first and subsequent page queries read-only", async () => {
    const firstPage = Array.from({ length: TODO_PAGE_SIZE }, (_, id) => ({ id: String(id) }));
    vi.mocked(chatApiThrottled).mockResolvedValue(firstPage);
    vi.mocked(chatApi).mockResolvedValue([]);
    const todos = useSessionTodos({ current: "session-1" });

    await todos.refresh();
    await todos.loadMore();

    expect(chatApiThrottled).toHaveBeenCalledWith(
      `/chat/sessions/session-1/todos?include_completed=true&limit=${TODO_PAGE_SIZE}`,
      2000,
    );
    expect(chatApi).toHaveBeenCalledWith(
      `/chat/sessions/session-1/todos?include_completed=true&limit=${TODO_PAGE_SIZE}&offset=${TODO_PAGE_SIZE}`,
    );
  });
});
