import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { source, pagePath, loadPageFunctions } from './source-loader.mjs';
const ts = createRequire(import.meta.url)('typescript');

test('late workspace response cannot replace the session selected in another workspace', async () => {
  const page = source(pagePath);
  const effect = page.slice(page.indexOf('  // ── Load sessions on workspace change'), page.indexOf('  // ── Load messages & artifacts'));
  let resolve;
  let cleanup;
  let selected = 'session-a';
  const context = {
    activeWs: 'workspace-b', activeWsRef: { current: 'workspace-b' },
    initialWsLoadRef: { current: true }, isInitialLoadRef: { current: false },
    localStorage: { setItem() {}, getItem() { return null; } },
    window: { location: { hash: '' } }, chatHashSessionId: h => h.slice(1),
    chatApi: () => new Promise(r => { resolve = r; }),
    setActiveSession: s => { selected = s?.id; }, setMessages() {}, setSessions() {},
    cacheWorkspaceSessions() {}, setExpandedWorkspaceIds() {},
    useEffect: fn => { cleanup = fn(); }, console,
  };
  vm.runInNewContext(ts.transpileModule(effect, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
  context.activeWsRef.current = 'workspace-a';
  cleanup?.();
  resolve([{ id: 'session-b', workspace_id: 'workspace-b', updated_at: '2026-12-01' }]);
  await new Promise(r => setImmediate(r));
  assert.equal(selected, 'session-a');
});

test('send target must match every displayed message owner and hash; empty new chat is allowed', () => {
  const { isChatSendTargetAligned: aligned } = loadPageFunctions(['isChatSendTargetAligned']);
  assert.equal(aligned('a', 'a', ['a']), true);
  assert.equal(aligned('b', 'a', ['a']), false);
  assert.equal(aligned('b', 'b', ['a']), false);
  assert.equal(aligned('a', 'b', ['a']), false);
  assert.equal(aligned('a', 'a', ['a', 'b']), false);
  assert.equal(aligned('a', null, ['a']), false);
  assert.equal(aligned(null, null, []), true);
  assert.equal(aligned('a', 'a', []), true);
});

test('shared send guard runs before input clearing, optimistic echoes and interrupt branching', () => {
  const page = source(pagePath);
  const send = page.slice(page.indexOf('const sendMessage = useCallback(async function sendMessage'), page.indexOf('// Auto-create session if none active'));
  const guard = send.indexOf('isChatSendTargetAligned(');
  assert.ok(guard >= 0);
  assert.ok(guard < send.indexOf('chatInputRef.current?.clear()'));
  assert.ok(guard < send.indexOf('shouldQueueAdditionalInstruction('));
  assert.match(send, /보던 세션과 전송 대상이 달라 보내지 않았습니다/);
});

test('late interrupt receipt history cannot paint another session message list', async () => {
  const page = source(pagePath);
  const start = page.indexOf('`/chat/messages?session_id=${interruptSessionId}&limit=10');
  const callback = page.slice(page.indexOf('.then((result) => {', start), page.indexOf('.catch(() => {});', start));
  let painted = false;
  const code = `Promise.resolve({ messages: [{ session_id: 'a' }] })${callback}`;
  await vm.runInNewContext(code, {
    interruptSessionId: 'a', activeSessionRef: { current: 'b' },
    surfaceDbSavedStreamingPlaceholders: messages => messages,
    mergeServerMessagesPreservingLocal: (_prev, fresh) => fresh,
    setMessagesPreservingViewport: () => { painted = true; },
  });
  assert.equal(painted, false);
});

test('both send modes keep the original input and attachments when the target differs', async () => {
  const page = source(pagePath);
  const start = page.indexOf('    const savingSessionId =', page.indexOf('const sendMessage = useCallback(async function sendMessage'));
  const prefix = page.slice(start, page.indexOf('    const selection =', start));
  const { isChatSendTargetAligned } = loadPageFunctions(['isChatSendTargetAligned']);
  for (const streaming of [false, true]) {
    let warning;
    let continued = false;
    const input = '  입력 원문  ';
    const attachments = ['file-a'];
    await vm.runInNewContext(`(async () => { ${prefix}\ncontinueSend(); })()`, {
      activeSessionObjRef: { current: { id: 'b' } },
      renderedMessageSessionIdsRef: { current: ['a'] },
      window: { location: { hash: '#b' } }, chatHashSessionId: h => h.slice(1),
      isChatSendTargetAligned, setYellowWarning: value => { warning = value; },
      streamingRef: { current: streaming },
      chatInputRef: { current: { getValue: () => input, clear: () => assert.fail('input cleared') } },
      pendingAttachments: { current: attachments },
      continueSend: () => { continued = true; },
    });
    assert.equal(continued, false);
    assert.equal(warning, '보던 세션과 전송 대상이 달라 보내지 않았습니다');
    assert.deepEqual(attachments, ['file-a']);
  }
});
