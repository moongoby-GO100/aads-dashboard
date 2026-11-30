import test from "node:test";
import assert from "node:assert/strict";
import { loadSource, loadPageFunctions } from "./source-loader.mjs";

const {
  removeFirstQueuedInterrupt,
  removeOptimisticInterruptMessage,
  rollbackOptimisticInterruptReceipt,
} = loadSource("src/lib/chatInterruptReceipt.ts");
// The module runs inside a vm context; normalize arrays to the host realm for deepEqual.
const host = (list) => Array.from(list);
// promoteUserEchoByReceipt lives in the route (page.tsx), not in the lib module.
const { promoteUserEchoByReceipt: promote, mergeServerMessagesPreservingLocal: merge } =
  loadPageFunctions(["promoteUserEchoByReceipt", "mergeServerMessagesPreservingLocal"]);

const msg = (id, content, extra = {}) => ({
  id, session_id: "session-a", role: "user", content,
  created_at: "2026-11-30T00:00:00.000Z", ...extra,
});

test("removeFirstQueuedInterrupt: 같은 내용 2건이면 첫 1건만 제거", () => {
  assert.deepEqual(host(removeFirstQueuedInterrupt(["a", "b", "a"], "a")), ["b", "a"]);
});

test("removeFirstQueuedInterrupt: 없으면 동일 내용의 사본 반환, 원본 불변", () => {
  const queue = Object.freeze(["a", "b"]);
  const out = removeFirstQueuedInterrupt(queue, "x");
  assert.deepEqual(host(out), ["a", "b"]);
  assert.notEqual(out, queue);
  const removed = removeFirstQueuedInterrupt(queue, "a");
  assert.deepEqual(host(removed), ["b"]);
  assert.deepEqual([...queue], ["a", "b"]);
});

test("removeOptimisticInterruptMessage: 해당 local id만 제거", () => {
  const messages = Object.freeze([msg("tmp-1", "x"), msg("tmp-2", "x"), msg("srv-1", "y")]);
  assert.deepEqual(removeOptimisticInterruptMessage(messages, "tmp-1").map((m) => m.id), ["tmp-2", "srv-1"]);
  assert.deepEqual(removeOptimisticInterruptMessage(messages, "nope").map((m) => m.id), ["tmp-1", "tmp-2", "srv-1"]);
  assert.equal(messages.length, 3);
});

test("rollbackOptimisticInterruptReceipt: 큐 1건과 버블 1건만 롤백", () => {
  const out = rollbackOptimisticInterruptReceipt(["a", "a"], "a", [msg("tmp-1", "a"), msg("tmp-2", "a")], "tmp-1");
  assert.deepEqual(host(out.queue), ["a"]);
  assert.deepEqual(out.messages.map((m) => m.id), ["tmp-2"]);
});

test("promoteUserEchoByReceipt: 승격 후 같은 서버 id 병합돼도 버블 1개", () => {
  const echo = msg("tmp-1", "지시", { idempotency_key: "k1" });
  const saved = msg("saved-1", "지시", { idempotency_key: "k1" });
  const promoted = promote([echo], "tmp-1", "session-a", "saved-1");
  assert.equal(promoted.length, 1);
  assert.equal(promoted[0].id, "saved-1");
  assert.equal(promoted[0].render_id, "tmp-1");
  const merged = merge(promoted, [saved]);
  assert.equal(merged.filter((m) => m.id === "saved-1").length, 1);
  assert.equal(merged.length, 1);
});

test("promoteUserEchoByReceipt: 폴링이 먼저 저장본을 가져온 경우 중복 제거", () => {
  const echo = msg("tmp-1", "지시");
  const saved = msg("saved-1", "지시");
  const out = promote([echo, saved], "tmp-1", "session-a", "saved-1");
  assert.deepEqual(out.map((m) => m.id), ["saved-1"]);
});

test("promoteUserEchoByReceipt: 다른 세션 id면 무변경", () => {
  const messages = [msg("tmp-1", "지시")];
  assert.equal(promote(messages, "tmp-1", "session-b", "saved-1"), messages);
});

test("promoteUserEchoByReceipt: 로컬 접두사 savedId/빈 savedId는 무변경", () => {
  const messages = [msg("tmp-1", "지시")];
  assert.equal(promote(messages, "tmp-1", "session-a", "tmp-9"), messages);
  assert.equal(promote(messages, "tmp-1", "session-a", ""), messages);
});
