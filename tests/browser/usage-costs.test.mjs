import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright-core";

const base = process.env.AADS_USAGE_COSTS_TEST_URL || "http://127.0.0.1:3197";
const path = "/admin/usage-costs";
const row = {
  surface: "chat", model: "fixture-" + "long-model-name-".repeat(6),
  samples: 10, measured_calls: 9, cost_source: "relay_reported", total_cost_usd: 842.012345,
  input_tokens: 4801231, output_tokens: 289123, billed_usd: null, catalog_cost_usd: 9999,
};
const items = [
  row,
  { ...row, model: "runner-model", surface: "runner", total_cost_usd: 144.22, measured_calls: 10 },
  { ...row, model: "estimate", surface: "service", cost_source: "catalog_estimated", total_cost_usd: 62.5 },
  { ...row, model: "zero", surface: "terminal_cli", total_cost_usd: 0, measured_calls: 10 },
  { ...row, model: "missing", surface: "unknown", cost_source: "unknown", total_cost_usd: null, measured_calls: 0 },
];

test("사용요금 현황 권한과 반응형 화면 및 재조회 동작", { timeout: 90000 }, async () => {
  const browser = await chromium.launch({ executablePath: process.env.AADS_CHROMIUM_PATH });
  try {
    for (const admin of [false, true]) {
      const context = await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 1000 } });
      await context.addCookies([{ name: "aads_token", value: "fixture", url: base }]);
      const page = await context.newPage();
      let requests = 0;
      let status = 200;
      await context.route("**/api/v1/**", async route => {
        const request = route.request();
        const url = new URL(request.url());
        const headers = {
          "Access-Control-Allow-Origin": new URL(base).origin,
          "Access-Control-Allow-Methods": "GET,OPTIONS",
          "Access-Control-Allow-Headers": "authorization,content-type",
          "Access-Control-Allow-Credentials": "true",
        };
        if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
        if (url.pathname.endsWith("/auth/me")) {
          return route.fulfill({ headers, json: { is_internal_admin: admin, email: "fixture@example.test" } });
        }
        if (!url.pathname.endsWith("/ops/llm-cost/per-success")) return route.fulfill({ status: 403, headers });
        requests++;
        assert.equal(request.headers().authorization, "Bearer fixture");
        const days = Number(url.searchParams.get("days"));
        if (days === 30) await new Promise(resolve => setTimeout(resolve, 600));
        const json = { days, generated_at: "2026-12-27T06:48:00Z", items: days === 1 ? [] : days === 90 ? [items[3]] : items };
        await route.fulfill({ headers, status, json }).catch(error => {
          if (days !== 30) throw error;
        });
      });
      await page.goto(base + path);
      if (!admin) {
        await page.waitForURL("**/chat");
        assert.equal(requests, 0);
        assert.equal(await page.locator('a[href="/admin/usage-costs"]').count(), 0);
        await context.close();
        continue;
      }
      const click = name => page.getByRole("button", { name, exact: true }).click();
      await page.getByText("$986.232345", { exact: true }).waitFor();
      await page.getByText("미연동", { exact: true }).waitFor();
      await page.getByText(/15:48:00 KST/).waitFor();
      await page.locator('a[href="/admin/usage-costs"]').waitFor({ state: "attached" });
      for (const width of [390, 749, 1440]) {
        await page.setViewportSize({ width, height: 1000 });
        const sizes = await page.evaluate(() =>
          [document.documentElement, document.querySelector("main"), document.querySelector("main > div")]
            .map(el => [el.scrollWidth, el.clientWidth])
        );
        assert.ok(sizes.every(([a, b]) => a <= b), JSON.stringify({ width, sizes }));
        await page.screenshot({ path: `/tmp/usage-costs-fixture-${width}.png`, fullPage: true });
      }
      await page.getByRole("searchbox").fill("runner-model");
      assert.equal(await page.getByRole("row").count(), 2);
      await page.getByRole("combobox").selectOption("chat");
      await page.getByText("조건에 맞는 모델이 없습니다.").waitFor();
      await click("1일");
      await page.getByText(/사용 내역이 없습니다/).waitFor();
      await click("30일");
      await page.getByText(/불러오는 중/).waitFor();
      await click("90일");
      await page.getByText("$0.00", { exact: true }).first().waitFor();
      await page.waitForTimeout(750);
      assert.equal(await page.getByText("runner-model").count(), 0);
      status = 500;
      await click("새로고침");
      await page.locator("main").getByRole("alert").waitFor();
      status = 200;
      await click("다시 시도");
      await page.getByText("$0.00", { exact: true }).first().waitFor();
      status = 401;
      await click("새로고침");
      await page.waitForURL("**/login?next=**");
      assert.equal(new URL(page.url()).searchParams.get("next"), path);
      assert.equal(await page.evaluate(() => localStorage.getItem("aads_token")), null);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});
