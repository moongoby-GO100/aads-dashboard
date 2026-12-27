import assert from "node:assert/strict";
import test from "node:test";
import { api } from "../src/lib/api.ts";
import { APP_NAV_ITEMS } from "../src/lib/navigation.ts";
import { summarize } from "../src/app/admin/usage-costs/summary.ts";

const item = {
  surface: "chat", model: "example", cost_source: "relay_reported",
  samples: 3, measured_calls: 2, total_cost_usd: 0.25,
  catalog_cost_usd: 99, billed_usd: null, input_tokens: 200, output_tokens: 20,
};

test("빈 기간, 미측정, 측정된 0달러를 구분한다", () => {
  assert.equal(summarize([]).calls, 0);
  const missing = summarize([{ ...item, measured_calls: 0, total_cost_usd: null }]);
  assert.equal(missing.groups[0].cost, null);
  assert.equal(missing.billed, null);
  const zero = summarize([{ ...item, measured_calls: 3, total_cost_usd: 0, billed_usd: 0 }]);
  assert.equal(zero.groups[0].cost, 0);
  assert.equal(zero.billed, 0);
  assert.equal(zero.missingBills, false);
});

test("중복 행은 한 번만 세고 사용처와 비용 출처별로 합산한다", () => {
  const result = summarize([
    item, { ...item },
    { ...item, model: "other", total_cost_usd: 0.5, measured_calls: 3 },
    { ...item, surface: "runner", total_cost_usd: 0, billed_usd: 1 },
    { ...item, cost_source: "catalog_estimated", total_cost_usd: 8 },
    { ...item, cost_source: "unknown", measured_calls: 0, total_cost_usd: null },
  ]);
  assert.equal(result.calls, 15);
  assert.equal(result.measured, 9);
  assert.equal(result.bySource.get("relay_reported").cost, 0.75);
  assert.equal(result.bySource.get("catalog_estimated").cost, 8);
  assert.deepEqual(result.groups.map(group => group.cost), [8, 0.75, 0, null]);
  assert.deepEqual(result.rows.map(row => row.total_cost_usd), [8, 0.5, 0.25, 0, null]);
  assert.equal(result.billed, 1);
  assert.equal(result.missingBills, true);
});

test("관리자 메뉴에만 사용요금 현황이 노출된다", () => {
  const items = APP_NAV_ITEMS.filter(item => item.href === "/admin/usage-costs");
  assert.equal(items.length, 1);
  assert.equal(items[0].label, "사용요금 현황");
  assert.equal(items[0].group, "관리자");
  assert.equal(items[0].adminOnly, true);
});

test("인증 요청의 기간, 취소 신호, 만료 시 로그인 복귀 경로를 확인한다", async t => {
  const location = { pathname: "/admin/usage-costs", search: "", hash: "" };
  const tokens = new Map([["aads_token", "fixture"]]);
  const globals = {
    window: { location },
    document: { cookie: "" },
    localStorage: { getItem: key => tokens.get(key), removeItem: key => tokens.delete(key) },
  };
  for (const [key, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  }
  const { signal } = new AbortController();
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 401 }));
  await assert.rejects(api.getUsageCosts(7, signal), /401/);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.match(url, /\/ops\/llm-cost\/per-success\?days=7$/);
  assert.equal(options.signal, signal);
  assert.equal(options.credentials, "include");
  assert.equal(options.headers.Authorization, "Bearer fixture");
  assert.equal(tokens.has("aads_token"), false);
  assert.equal(location.href, "/login?next=%2Fadmin%2Fusage-costs&reason=session_expired");
});
