import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadSource, source } from './source-loader.mjs';
const { applyTodoCountClick, applyTodoShowAllToggle, selectTodosByStatus, selectVisibleTodos } = loadSource('src/app/chat/todoView.ts');

const mk = (id, status, o = {}) => ({ id, session_id: 's', title: id, status, sort_order: 0, source: 't',
  created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z', ...o });
const items = [
  mk('c-old', 'completed', { completed_at: '2026-11-10T00:00:00Z' }),
  mk('c-new', 'completed', { completed_at: '2026-11-30T00:00:00Z' }),
  mk('c-nocomp', 'completed', { completed_at: null, updated_at: '2026-11-20T00:00:00Z' }),
  mk('c-unknown', 'completed', { completed_at: null, updated_at: 'garbage', created_at: 'garbage' }),
  mk('p-old', 'pending', { updated_at: '2026-11-05T00:00:00Z' }),
  mk('a-new', 'in_progress', { updated_at: '2026-11-28T00:00:00Z' }),
  mk('f1', 'failed', { completed_at: '2026-11-15T00:00:00Z' }),
];
const ids = (l) => l.map((i) => i.id);

test('a. collapsed + completed click -> completed filter, expanded', () => {
  const next = applyTodoCountClick({ statusFilter: 'default', collapsed: true, showAll: false }, 'completed');
  assert.deepEqual({ ...next }, { statusFilter: 'completed', collapsed: false, showAll: false });
});

test('b. completed state lists only completed, newest first, unknown last', () => {
  const s = applyTodoCountClick({ statusFilter: 'default', collapsed: true, showAll: false }, 'completed');
  assert.deepEqual(ids(selectTodosByStatus(items, s.statusFilter)), ['c-new', 'c-nocomp', 'c-old', 'c-unknown']);
  assert.deepEqual(ids(selectTodosByStatus(items, 'active')), ['a-new', 'p-old']);
  assert.deepEqual(ids(selectTodosByStatus(items, 'failed')), ['f1']);
});

test('c. re-click completed -> default, stays expanded, equals default list', () => {
  const s1 = applyTodoCountClick({ statusFilter: 'default', collapsed: true, showAll: false }, 'completed');
  const s2 = applyTodoCountClick(s1, 'completed');
  assert.equal(s2.statusFilter, 'default');
  assert.equal(s2.collapsed, false);
  assert.deepEqual(ids(selectTodosByStatus(items, s2.statusFilter)), ids(selectVisibleTodos(items, s2.showAll)));
});

test('d. showAll toggle from failed filter returns to default', () => {
  const s1 = applyTodoCountClick({ statusFilter: 'default', collapsed: true, showAll: false }, 'failed');
  assert.equal(s1.statusFilter, 'failed');
  const s2 = applyTodoShowAllToggle(s1);
  assert.equal(s2.statusFilter, 'default');
  assert.equal(s2.showAll, true);
  assert.equal(applyTodoShowAllToggle(s2).showAll, false);
});

test('e. panel wires onClick handlers to the pure functions', () => {
  const src = source('src/app/chat/TodoPanel.tsx');
  assert.match(src, /data-testid=\{`todo-count-\$\{kind\}`\}[\s\S]*?onClick=\{\(\) => dispatch\(\{ type: "count", clicked: kind \}\)\}/);
  assert.match(src, /data-testid="todo-filter-toggle"[\s\S]*?onClick=\{\(\) => dispatch\(\{ type: "showAllToggle" \}\)\}/);
  assert.match(src, /action\.type === "count"\) return applyTodoCountClick\(state, action\.clicked\)/);
  assert.match(src, /action\.type === "showAllToggle"\) return applyTodoShowAllToggle\(state\)/);
});
