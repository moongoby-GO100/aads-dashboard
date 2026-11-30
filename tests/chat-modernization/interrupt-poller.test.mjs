import test from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "./source-loader.mjs";

const { nextPollDecision, createInterruptPoller } = loadSource("src/lib/chat/interruptPoller.ts");

function fakeClock() {
  let seq = 0;
  const timers = new Map();
  return {
    setTimeoutFn: (fn, ms) => { const h = ++seq; timers.set(h, { fn, ms }); return h; },
    clearTimeoutFn: (h) => { timers.delete(h); },
    count: () => timers.size,
    fire: () => { const [h, t] = [...timers][0]; timers.delete(h); t.fn(); },
  };
}
const tick = () => new Promise((r) => setImmediate(r));
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };

test("nextPollDecision: 미완료→schedule, 빈/완료만→stop, 실패는 보유 맵 기준", () => {
  assert.equal(nextPollDecision({ items: [{ state: "QUEUED" }], lastResultOk: true }), "schedule");
  assert.equal(nextPollDecision({ items: [], lastResultOk: true }), "stop");
  assert.equal(nextPollDecision({ items: [{ state: "DONE" }, { state: "CANCELLED" }], lastResultOk: true }), "stop");
  assert.equal(nextPollDecision({ items: [{ state: "WORKING" }], lastResultOk: false }), "schedule");
  assert.equal(nextPollDecision({ items: [], lastResultOk: false }), "stop");
  assert.equal(nextPollDecision({ items: [{ state: "DONE" }], lastResultOk: false }), "stop");
});

test("동시 refresh 2회 → 요청 1회 + 후속 1회", async () => {
  const clock = fakeClock();
  const calls = [];
  const poller = createInterruptPoller({
    sessionId: "s1",
    fetchItems: (signal) => { const d = deferred(); calls.push(d); return d.promise; },
    onChange: () => {}, ...clock,
  });
  poller.refresh(); poller.refresh(); poller.refresh();
  assert.equal(calls.length, 1);
  calls[0].resolve([{ id: "a", state: "QUEUED" }]);
  await tick();
  assert.equal(calls.length, 2); // 합쳐진 후속 1회
  assert.equal(clock.count(), 0); // 후속 진행 중에는 타이머 없음
  calls[1].resolve([{ id: "a", state: "QUEUED" }]);
  await tick();
  assert.equal(calls.length, 2);
  assert.equal(clock.count(), 1); // 미완료 → 타이머 정확히 1개
  poller.dispose();
  assert.equal(clock.count(), 0);
});

test("타이머는 하나만: 예약 중 refresh 해도 중복되지 않는다", async () => {
  const clock = fakeClock();
  let n = 0;
  const poller = createInterruptPoller({
    sessionId: "s1", fetchItems: async () => { n++; return [{ id: "a", state: "WORKING" }]; },
    onChange: () => {}, ...clock,
  });
  poller.refresh(); await tick();
  assert.equal(clock.count(), 1);
  poller.refresh(); await tick();
  assert.equal(clock.count(), 1);
  assert.equal(n, 2);
  poller.dispose();
});

test("세션 전환(dispose) 후 이전 응답 무시·타이머 0개·abort", async () => {
  const clock = fakeClock();
  const changes = [];
  let sig; const d = deferred();
  const old = createInterruptPoller({
    sessionId: "old", fetchItems: (s) => { sig = s; return d.promise; },
    onChange: (m) => changes.push(m), ...clock,
  });
  old.refresh();
  old.dispose();
  assert.equal(sig.aborted, true);
  d.resolve([{ id: "a", state: "QUEUED" }]);
  await tick();
  assert.equal(changes.length, 0);
  assert.equal(clock.count(), 0);
  old.refresh(); await tick(); // dispose 후 요청 금지
  assert.equal(clock.count(), 0);
});

test("언마운트 후 타이머 0개", async () => {
  const clock = fakeClock();
  const poller = createInterruptPoller({
    sessionId: "s", fetchItems: async () => [{ id: "a", state: "QUEUED" }], onChange: () => {}, ...clock,
  });
  poller.refresh(); await tick();
  assert.equal(clock.count(), 1);
  poller.dispose();
  assert.equal(clock.count(), 0);
});

test("최초 조회 실패는 폴링하지 않고, 미완료 보유 후 실패는 재시도한다", async () => {
  const clock = fakeClock();
  let mode = "fail";
  const poller = createInterruptPoller({
    sessionId: "s",
    fetchItems: async () => { if (mode === "fail") throw new Error("x"); return [{ id: "a", state: "QUEUED" }]; },
    onChange: () => {}, ...clock,
  });
  poller.refresh(); await tick();
  assert.equal(clock.count(), 0);
  mode = "ok"; poller.refresh(); await tick();
  assert.equal(clock.count(), 1);
  mode = "fail"; clock.fire(); await tick();
  assert.equal(clock.count(), 1); // 미완료 보유 → 재시도 예약
  poller.dispose();
});

test("완료 항목만 보유 후 실패는 폴링하지 않는다", async () => {
  const clock = fakeClock();
  let mode = "ok";
  const poller = createInterruptPoller({
    sessionId: "s",
    fetchItems: async () => { if (mode === "fail") throw new Error("x"); return [{ id: "a", state: "DONE" }]; },
    onChange: () => {}, ...clock,
  });
  poller.refresh(); await tick();
  assert.equal(clock.count(), 0);
  mode = "fail"; poller.refresh(); await tick();
  assert.equal(clock.count(), 0);
  poller.dispose();
});
