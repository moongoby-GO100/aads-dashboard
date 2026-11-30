import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadSource } from './source-loader.mjs';
const { effortStatus, effortBody, effortChoice, SessionEffortStore } = loadSource('src/lib/sessionEffort.ts');
const base = { mode: 'auto', level: null, pending: null, status: 'applied', policy_version: 'v1', latest_execution: null };
const deferred = () => { let resolve, reject; const promise = new Promise((a,b) => { resolve=a; reject=b; }); return { promise, resolve, reject }; };
test('status derives auto reason and effective level exclusively from server execution', () => {
  assert.equal(effortStatus(base), '자동');
  assert.equal(effortStatus({...base, latest_execution: {requested_effort:'xhigh', effective_effort:'high', reason:'policy', apply_path:'direct_api'}}), '자동 · High · policy');
  assert.equal(effortStatus({...base, mode:'manual',level:'medium'}), '수동 · Medium');
  assert.equal(effortStatus({...base, latest_execution:{requested_effort:'xhigh'}}), '자동');
});
test('pending and unsupported are explicit and never report applied', () => {
  const value = {...base, status:'pending_next_request', pending:{mode:'manual',level:'xhigh'}, latest_execution:{apply_path:'unsupported'}};
  assert.equal(effortStatus(value), '자동 · 다음 실행부터 적용 · 이 경로는 미적용');
  assert.equal(effortChoice(value), 'xhigh');
  assert.deepEqual(JSON.parse(JSON.stringify(effortBody('auto'))), {mode:'auto',level:null});
  for (const level of ['medium','high','xhigh']) assert.equal(effortBody(level).level, level);
});
test('session writes use exact contract, isolate late errors and roll back choice', async () => {
  const pending = deferred(); const calls=[];
  const store = new SessionEffortStore(async (path, opts) => {
    calls.push([path,opts]); return opts ? pending.promise : base;
  }, () => {});
  await store.load('a'); await store.load('b');
  const saving = store.save('a','high');
  assert.equal(store.get('a').choice, 'high'); assert.equal(store.get('b').choice,'auto');
  assert.equal(calls[2][0], '/chat/sessions/a/effort');
  assert.deepEqual(JSON.parse(calls[2][1].body), {mode:'manual',level:'high'});
  pending.reject(Error('offline')); await saving;
  assert.equal(store.get('a').choice, 'auto'); assert.ok(store.get('a').error);
  assert.equal(store.get('b').error, undefined);
});
test('late GET cannot overwrite PUT and completion refresh restores latest execution', async () => {
  const old = deferred(); let reads=0;
  const saved={...base,mode:'manual',level:'medium'};
  const latest={...saved,latest_execution:{effective_effort:'medium',apply_path:'direct_api'}};
  const store = new SessionEffortStore(async (_p,opts) => {
    if (opts) return saved;
    reads++; return reads===1 ? base : reads===2 ? old.promise : latest;
  }, () => {});
  await store.load('a'); const stale=store.load('a');
  await store.save('a','medium'); old.resolve(base); await stale;
  assert.equal(store.get('a').choice,'medium');
  await store.load('a'); assert.equal(store.get('a').value.latest_execution.effective_effort,'medium');
});
test('GET failure allows explicit retry', async () => {
  let fail=true; const store=new SessionEffortStore(async () => {if(fail) throw Error('offline'); return base;},()=>{});
  await store.load('a'); assert.ok(store.get('a').error);
  fail=false; await store.load('a'); assert.equal(store.get('a').error,undefined);
});
test('completion during save queues one refresh after PUT finishes', async () => {
  const pending=deferred(); let reads=0;
  const latest={...base,latest_execution:{effective_effort:'high',apply_path:'direct_api'}};
  const store=new SessionEffortStore(async (_path,opts) => {
    if(opts) return pending.promise;
    reads++; return reads===1 ? base : latest;
  },()=>{});
  await store.load('a'); const saving=store.save('a','high');
  await store.load('a'); await store.load('a'); assert.equal(reads,1);
  pending.resolve({...base,mode:'manual',level:'high'}); await saving;
  assert.equal(reads,2); assert.equal(store.get('a').value.latest_execution.effective_effort,'high');
});
test('external snapshots notify React after a successful GET and remain stable between changes', async () => {
  const store = new SessionEffortStore(async () => base, () => {});
  assert.equal(store.get('a'), store.get('a'));
  let notifications = 0;
  const unsubscribe = store.subscribe(() => notifications++);
  const initial = store.get('a');
  await store.load('a');
  assert.notEqual(store.get('a'), initial);
  assert.equal(store.get('a').choice, 'auto');
  assert.equal(notifications, 1);
  unsubscribe();
  await store.load('b');
  assert.equal(notifications, 1);
});
