import test from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "./source-loader.mjs";

const { mergeLifecycle, stateLabel, waitReasonLabel, isFinishedState } = loadSource("src/lib/chat/interruptLifecycle.ts");

test("정의된 필드만 덮어쓴다 — undefined 는 기존 값을 지우지 않는다", () => {
  const a = mergeLifecycle(undefined, { id: "x", state: "QUEUED", summary: "요약", public_reply: "답" }).value;
  const { value } = mergeLifecycle(a, { id: "x", summary: undefined, public_reply: undefined, wait_reason: "relay_wait" });
  assert.equal(value.summary, "요약");
  assert.equal(value.public_reply, "답");
  assert.equal(value.state, "QUEUED");
  assert.equal(value.wait_reason, "relay_wait");
});

test("state 역행 차단, 종료 상태 수용", () => {
  const w = mergeLifecycle(undefined, { id: "x", state: "WORKING" }).value;
  assert.equal(mergeLifecycle(w, { id: "x", state: "QUEUED" }).value.state, "WORKING");
  assert.equal(mergeLifecycle(w, { id: "x", state: "DONE" }).value.state, "DONE");
  assert.equal(mergeLifecycle(w, { id: "x", state: "CANCELLED" }).value.state, "CANCELLED");
  const q = mergeLifecycle(undefined, { id: "x", state: "QUEUED" }).value;
  assert.equal(mergeLifecycle(q, { id: "x", state: "EXPIRED" }).value.state, "EXPIRED");
  const done = mergeLifecycle(undefined, { id: "x", state: "DONE" }).value;
  assert.equal(mergeLifecycle(done, { id: "x", state: "WORKING" }).value.state, "DONE");
});

test("changed 는 boolean 이며 동일 패치는 false", () => {
  const first = mergeLifecycle(undefined, { id: "x", state: "RECEIVED" });
  assert.equal(first.changed, true);
  const same = mergeLifecycle(first.value, { id: "x", state: "RECEIVED" });
  assert.equal(same.changed, false);
  assert.equal(same.value, first.value);
  assert.equal(mergeLifecycle(first.value, { id: "x", state: "QUEUED" }).changed, true);
  assert.equal(mergeLifecycle(first.value, { id: "x" }).changed, false);
});

test("QUEUED/RECEIVED 는 반영됨으로 표시되지 않는다", () => {
  assert.notEqual(stateLabel("QUEUED"), "반영됨");
  assert.notEqual(stateLabel("RECEIVED"), "반영됨");
  assert.equal(stateLabel("APPLIED"), "반영됨");
});

test("라벨 매핑", () => {
  const exp = { RECEIVED: "접수됨", QUEUED: "대기 중", APPLIED: "반영됨", WORKING: "작업 중", DONE: "완료", CANCELLED: "취소됨", EXPIRED: "만료됨" };
  for (const [k, v] of Object.entries(exp)) assert.equal(stateLabel(k), v);
  assert.equal(waitReasonLabel("tool_running"), "도구 실행이 끝나면 반영");
  assert.equal(waitReasonLabel("relay_wait"), "연결 대기 중");
  assert.equal(waitReasonLabel("model_pre_output"), "AI 첫 출력 전");
  assert.equal(waitReasonLabel("none"), "");
  assert.equal(waitReasonLabel(undefined), "");
  assert.equal(isFinishedState("DONE"), true);
  assert.equal(isFinishedState("WORKING"), false);
});
