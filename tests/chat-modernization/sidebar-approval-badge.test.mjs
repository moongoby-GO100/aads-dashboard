import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadSource, source } from './source-loader.mjs';
const { countPendingApprovals, workspaceApprovalCount } = loadSource('src/lib/sidebarApprovals.ts');
const Badge = loadSource('src/app/chat/ApprovalCountBadge.tsx').default;

test('pending approvals group by requesting session, ignoring missing identifiers', () => {
  const counts = countPendingApprovals([{requested_by:'a'}, {requested_by:'b'}, {requested_by:'a'}, {}, {requested_by:null}, {requested_by:''}, {requested_by:' '}]);
  assert.equal(counts.a, 2);
  assert.equal(counts.b, 1);
  assert.equal(Object.keys(counts).length, 2);
  assert.equal(Object.keys(countPendingApprovals([])).length, 0);
});

test('badge renders positive counts and hides zero', () => {
  const html = renderToStaticMarkup(React.createElement(Badge, {count:2}));
  assert.match(html, /승인 2/);
  assert.match(html, /var\(--ct-warn\)/);
  assert.equal(renderToStaticMarkup(React.createElement(Badge, {count:0})), '');
});

test('collapsed workspace badge sums all member sessions without duplicates', () => {
  const counts = countPendingApprovals([{requested_by:'a'}, {requested_by:'a'}, {requested_by:'b'}, {requested_by:'other'}]);
  const total = workspaceApprovalCount([{id:'a'}, {id:'b'}, {id:'a'}, {id:'empty'}], counts);
  assert.equal(total, 3);
  assert.match(renderToStaticMarkup(React.createElement(Badge, {count:total})), /승인 3/);
  assert.equal(workspaceApprovalCount([], counts), 0);
  const sidebar = source('src/app/chat/ChatSidebar.tsx');
  assert.match(sidebar, /!expandedWorkspaceIds.includes\(ws.id\) && <ApprovalCountBadge count=\{workspaceApprovalCount/);
  assert.match(sidebar, /<ApprovalCountBadge count=\{approvalCounts\[s.id\] \|\| 0\}/);
});

test('sidebar refresh lifecycle and successful decisions are connected', () => {
  const sidebar = source('src/app/chat/ChatSidebar.tsx');
  assert.equal(sidebar.match(/\/approvals\/pending\?limit=200/g).length, 1);
  assert.match(sidebar, /setInterval\(onRefresh, 30_000\)/);
  for (const event of ['"focus"']) {
    assert.ok(sidebar.includes(`addEventListener(${event}, onRefresh)`));
    assert.ok(sidebar.includes(`removeEventListener(${event}, onRefresh)`));
  }
  const page = source('src/app/chat/page.tsx');
  assert.match(sidebar, /\}, \[approvalDecisionTick\]\);/);
  assert.match(page, /approvalDecisionTick=\{approvalDecisionTick\}/);
});
