import { describe, expect, it } from "vitest";
import type { ChatTodoItem } from "../../../app/chat/types";
import {
  TODO_DATE_UNKNOWN,
  countTodos,
  formatTodoCreatedAt,
  formatTodoRowDate,
  mergeTodoPages,
  parseTodoTimestamp,
  selectTodosByStatus,
  selectVisibleTodos,
} from "../../../app/chat/todoView";

function todo(id: string, status: ChatTodoItem["status"], sort = 0): ChatTodoItem {
  return {
    id, session_id: "s1", title: `제목 ${id}`, status, sort_order: sort, source: "user_turn",
    created_at: "2026-10-22T00:00:00+00:00", updated_at: "2026-10-22T00:00:00+00:00",
  };
}

describe("formatTodoCreatedAt", () => {
  it("renders the real created_at as KST", () => {
    expect(formatTodoCreatedAt("2026-10-21T15:05:00+00:00")).toEqual({ text: "2026-10-22 00:05 KST", known: true });
    expect(formatTodoCreatedAt("2026-10-22T01:30:45.123Z").text).toBe("2026-10-22 10:30 KST");
    expect(formatTodoCreatedAt("2026-10-22T10:30:00+09:00").text).toBe("2026-10-22 10:30 KST");
  });

  it("treats a zone-less timestamp as UTC instead of the browser's local zone", () => {
    expect(formatTodoCreatedAt("2026-10-22 01:30:00").text).toBe("2026-10-22 10:30 KST");
  });

  it("never invents a date for missing or invalid values", () => {
    for (const bad of [undefined, null, "", "   ", "not-a-date", "2026-10-22", "2026-13-45T00:00:00Z", "1970-01-01T00:00:00Z", 1761100000000, {}]) {
      expect(formatTodoCreatedAt(bad)).toEqual({ text: TODO_DATE_UNKNOWN, known: false });
    }
    expect(parseTodoTimestamp("2026-10-22T00:00:00Z")).not.toBeNull();
  });
});

describe("todo list selection", () => {
  it("orders completed rows by completion time, independently of sort_order", () => {
    const items = [1, 2, 3].map((n) => ({
      ...todo(`${n}`, "completed", n), completed_at: `2026-10-2${n}T00:00:00Z`,
    }));
    expect(selectVisibleTodos(items, true).map((item) => item.id)).toEqual(["3", "2", "1"]);
    expect(selectTodosByStatus(items, "completed").map((item) => item.id)).toEqual(["3", "2", "1"]);
  });

  it("falls back to updated_at then created_at, puts unknown dates last, and breaks ties by id", () => {
    const items = [
      { ...todo("b", "completed"), completed_at: null, updated_at: "2026-10-25T00:00:00Z" },
      { ...todo("a", "completed"), completed_at: "invalid", updated_at: "2026-10-25T00:00:00Z" },
      { ...todo("created", "completed"), completed_at: null, updated_at: "invalid" },
      { ...todo("unknown", "completed"), completed_at: null, updated_at: "", created_at: "" },
    ];
    expect(selectVisibleTodos(items, true).map((item) => item.id)).toEqual(["a", "b", "created", "unknown"]);
  });

  it("keeps active rows in status rank and sort_order order", () => {
    const items = [todo("p2", "pending", 2), todo("i2", "in_progress", 2), todo("p1", "pending", 1), todo("i1", "in_progress", 1)];
    expect(selectVisibleTodos(items, true).map((item) => item.id)).toEqual(["i1", "i2", "p1", "p2"]);
  });

  it("orders failed rows by their finished time while preserving status rank", () => {
    const items = [
      { ...todo("old", "failed", 1), completed_at: "2026-10-21T00:00:00Z" },
      { ...todo("new", "failed", 2), completed_at: "2026-10-23T00:00:00Z" },
      todo("skipped", "skipped"), todo("completed", "completed"),
    ];
    expect(selectVisibleTodos(items, true).map((item) => item.id)).toEqual(["new", "old", "skipped", "completed"]);
    expect(selectTodosByStatus(items, "failed").map((item) => item.id)).toEqual(["new", "old"]);
  });

  it("keeps every row instead of cutting the list at 8", () => {
    const items = [
      ...Array.from({ length: 18 }, (_, i) => todo(`a${i}`, i % 2 ? "pending" : "in_progress", i)),
      ...Array.from({ length: 77 }, (_, i) => todo(`c${i}`, "completed", 100 + i)),
      ...Array.from({ length: 5 }, (_, i) => todo(`f${i}`, "failed", 200 + i)),
    ];
    expect(countTodos(items)).toMatchObject({ active: 18, completed: 77, failed: 5 });
    expect(selectVisibleTodos(items, false)).toHaveLength(18);
    const all = selectVisibleTodos(items, true);
    expect(all).toHaveLength(100);
    expect(all[0].status).toBe("in_progress");
    expect(all[all.length - 1].status).toBe("completed");
  });

  it("merges pages without duplicating rows an older server returns twice", () => {
    const first = [todo("1", "pending"), todo("2", "pending")];
    expect(mergeTodoPages([first, [todo("3", "pending")]])).toMatchObject({ lastPageAdded: 1 });
    const repeated = mergeTodoPages([first, first]);
    expect(repeated.items).toHaveLength(2);
    expect(repeated.lastPageAdded).toBe(0);
  });
});

describe("formatTodoRowDate", () => {
  it("uses the status prefix and retains the registration date in the title", () => {
    for (const [status, label] of [["completed", "완료"], ["failed", "실패"], ["skipped", "제외"]] as const) {
      expect(formatTodoRowDate({ ...todo("1", status), completed_at: "2026-10-23T00:00:00Z" })).toEqual({
        text: `${label} 2026-10-23 09:00 KST`, known: true, title: "등록 2026-10-22 09:00 KST",
      });
    }
    for (const status of ["pending", "in_progress"] as const) {
      expect(formatTodoRowDate(todo("1", status))).toEqual({ text: "등록 2026-10-22 09:00 KST", known: true });
    }
  });

  it("uses fallback dates and reports an unknown finished date", () => {
    expect(formatTodoRowDate({ ...todo("1", "completed"), completed_at: null }).text).toBe("완료 2026-10-22 09:00 KST");
    expect(formatTodoRowDate({ ...todo("1", "failed"), completed_at: null, updated_at: "", created_at: "" })).toEqual({
      text: "완료일시 미확인", known: false, title: TODO_DATE_UNKNOWN,
    });
  });
});
