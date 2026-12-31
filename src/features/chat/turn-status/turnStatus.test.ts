import { describe, expect, it } from "vitest";
import { endDirectSend, hasNewFinalAi, isDirectSendProtected, type DirectSend } from "./turnStatus";

const start = 1_000_000;
const send = (): DirectSend => ({ sessionId: "s", startedAt: start, alive: true, confirmed: false });

describe("direct send protection", () => {
  it("protects an unconfirmed live connection before 60 seconds only", () => {
    expect(isDirectSendProtected(send(), "s", start + 3_000)).toBe(true);
    expect(isDirectSendProtected(send(), "s", start + 60_000)).toBe(false);
  });
  it("ends protection after stream_start confirms an execution", () => {
    expect(isDirectSendProtected({ ...send(), confirmed: true }, "s", start + 3_000)).toBe(false);
  });
  it("ends protection immediately on disconnection", () => {
    expect(isDirectSendProtected({ ...send(), alive: false }, "s", start + 1_000)).toBe(false);
  });
  it("does not protect missing or different session sends", () => {
    expect(isDirectSendProtected(null, "s", start)).toBe(false);
    expect(isDirectSendProtected(send(), "other", start)).toBe(false);
  });
  it("does not let an earlier send end a newer send", () => {
    const old = send();
    const current = send();
    expect(endDirectSend(current, old)).toBe(current);
    expect(isDirectSendProtected(endDirectSend(current, old), "s", start + 1_000)).toBe(true);
    expect(isDirectSendProtected(endDirectSend(current, current), "s", start + 1_000)).toBe(false);
  });
});

describe("new final assistant message", () => {
  it("rejects the previous answer while streaming, including a null execution id", () => {
    const status = { is_streaming: true, execution_id: null };
    expect(hasNewFinalAi("old", "other", status.is_streaming, false)).toBe(false);
  });
  it("accepts an unannounced answer after streaming stops", () => {
    expect(hasNewFinalAi("new", "old", false, false)).toBe(true);
  });
  it("rejects an already announced answer", () => {
    expect(hasNewFinalAi("old", "old", false, false)).toBe(false);
  });
  it("rejects an answer when status is null and the send is protected", () => {
    expect(hasNewFinalAi("old", "other", undefined, true)).toBe(false);
  });
  it("preserves the observed status sequence and one-shot completion", () => {
    const direct = send();
    const check = (seconds: number, streaming: boolean) => hasNewFinalAi("old", "other", streaming, isDirectSendProtected(direct, "s", start + seconds * 1_000));
    expect(check(0, false)).toBe(false); // 03:02:08
    expect(check(4, true)).toBe(false); // 03:02:12, execution_id null
    expect(check(6, true)).toBe(false); // 03:02:14
    const completion = { is_streaming: false, just_completed: true }; // 03:02:59
    expect(completion.just_completed).toBe(true);
    expect(isDirectSendProtected(direct, "s", start + 51_000)).toBe(true);
  });
});
