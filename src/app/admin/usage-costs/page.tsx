"use client";

import { useEffect, useState } from "react";
import { api, type UsageCostsResponse } from "@/lib/api";
import { itemKey, sources, summarize, surfaces } from "./summary";

const periods = [1, 7, 30, 90] as const;
const number = new Intl.NumberFormat("ko-KR");
const dollars = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", maximumFractionDigits: 6,
});
const kst = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "medium", hourCycle: "h23",
});
const muted = "text-[var(--text-secondary)]";
const panel = "rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 sm:p-5";
const control = "min-h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 text-sm";
const columns = "grid grid-cols-2 gap-x-3 gap-y-2 @min-[850px]:grid-cols-[minmax(0,2fr)_1fr_1fr_0.8fr_1fr_1fr_1.3fr]";

function amount(value: number | null) {
  return value == null ? "미측정" : dollars.format(value);
}

function coverage(measured: number, calls: number) {
  if (!calls) return "—";
  if (measured === calls) return "100%";
  if (!measured) return "0%";
  const percent = measured / calls * 100;
  if (percent < 0.1) return "0.1% 미만";
  if (percent > 99.9) return "99.9% 초과";
  return percent.toFixed(1) + "%";
}

function CostSummary({ data }: { data: ReturnType<typeof summarize> }) {
  const { calls, measured, billed, missingBills, bySource, groups } = data;
  const reported = bySource.get("relay_reported");
  const largest = groups[0]?.cost ?? 0;
  return (
    <>
      <section className={panel + " grid gap-5 @min-[760px]:grid-cols-[2fr_1fr_1fr]"}>
        <div>
          <h2 className="text-sm font-semibold">내부 측정 비용 · USD</h2>
          <p className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
            {reported ? amount(reported.cost) : "보고 내역 없음"}
          </p>
          <p className={muted + " mt-1 text-sm"}>
            릴레이 보고액{reported && reported.measured < reported.calls && " · 부분 집계"}
          </p>
          {[...bySource].map(([source, totals]) => source !== "relay_reported" && (
            <p key={source} className="mt-2 text-sm">
              {sources[source] ?? source} <strong>{amount(totals.cost)}</strong>
              {totals.measured > 0 && totals.measured < totals.calls && " · 부분 집계"}
            </p>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 @min-[760px]:grid-cols-1">
          <div>
            <h2 className={muted + " text-sm"}>전체 호출</h2>
            <p className="mt-1 text-xl font-semibold">{number.format(calls)}회</p>
          </div>
          <div>
            <h2 className={muted + " text-sm"}>비용 측정 비율</h2>
            <p className="mt-1 text-xl font-semibold">{coverage(measured, calls)}</p>
            <p className={muted + " text-sm"}>{number.format(measured)}회 측정 · {number.format(calls - measured)}회 누락</p>
          </div>
        </div>
        <div className="border-t border-[var(--border)] pt-4 @min-[760px]:border-t-0 @min-[760px]:border-l @min-[760px]:pl-5 @min-[760px]:pt-0">
          <h2 className={muted + " text-sm"}>실제 공급사 청구액</h2>
          <p className="mt-1 text-xl font-semibold">{billed == null ? "미연동" : amount(billed)}</p>
          {billed != null && missingBills && <p className={muted + " text-sm"}>부분 집계</p>}
        </div>
      </section>
      <section className={panel}>
        <h2 className="mb-4 font-semibold">사용처별 비용</h2>
        <ul className="space-y-3">
          {groups.map(({ name, source, cost, measured, calls }) => (
            <li key={JSON.stringify([name, source])} className="grid items-center gap-x-4 gap-y-1 text-sm @min-[620px]:grid-cols-[12rem_1fr_10rem]">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <strong>{surfaces[name] ?? name}</strong>
                <span className={muted + " text-xs"}>{sources[source] ?? source}</span>
              </div>
              <div aria-hidden className="h-2 rounded-full bg-[var(--bg-hover)]">
                <div className="h-full rounded-full bg-[var(--accent)]" style={{
                  width: largest > 0 ? Math.max(0, (cost ?? 0) / largest * 100) + "%" : "0%",
                  opacity: source === "relay_reported" ? 1 : 0.5,
                }} />
              </div>
              <div className="text-right font-medium">
                {amount(cost)}
                {measured > 0 && measured < calls && <span className={muted + " ml-2 text-xs"}>부분 집계</span>}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function ModelDetails({ rows }: { rows: ReturnType<typeof summarize>["rows"] }) {
  const [query, setQuery] = useState("");
  const [surface, setSurface] = useState("");
  const results = rows.filter(row =>
    (!surface || row.surface === surface) && row.model.toLowerCase().includes(query.trim().toLowerCase())
  );
  return (
    <section className={panel}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">모델별 비용 <span className={muted + " text-sm"}>{results.length}건</span></h2>
        <div className="flex w-full gap-2 sm:w-auto">
          <input type="search" aria-label="모델 검색" placeholder="모델 검색" value={query}
            onChange={event => setQuery(event.target.value)} className={control + " min-w-0 flex-1"} />
          <select aria-label="사용처 필터" className={control + " max-w-[48%]"} value={surface}
            onChange={event => setSurface(event.target.value)}>
            <option value="">전체 사용처</option>
            {[...new Set(rows.map(row => row.surface))].map(key =>
              <option key={key} value={key}>{surfaces[key] ?? key}</option>
            )}
          </select>
        </div>
      </div>
      {!results.length && <p role="status" className={muted + " py-6 text-center"}>조건에 맞는 모델이 없습니다.</p>}
      <div role="table" aria-label="모델별 비용 내림차순" className="text-sm">
        <div role="row" className={columns + " " + muted + " hidden px-3 py-2 text-xs @min-[850px]:grid"}>
          {["모델", "사용처", "비용 출처", "호출수", "입력 토큰", "출력 토큰", "비용 (USD)"].map((label, i) =>
            <span key={label} role="columnheader" className={i >= 3 ? "text-right" : ""}>{label}</span>
          )}
        </div>
        {results.map(row => (
          <div key={itemKey(row)} role="row" className={columns + " mb-3 rounded-lg border border-[var(--border)] p-3 @min-[850px]:mb-0 @min-[850px]:rounded-none @min-[850px]:border-x-0 @min-[850px]:border-b-0"}>
            <div role="cell" className="col-span-2 font-semibold @min-[850px]:col-span-1">
              {row.model || "모델 미상"}
              {row.provider?.trim() && <p className={muted + " text-xs font-normal"}>{row.provider}</p>}
            </div>
            <span role="cell">{surfaces[row.surface] ?? row.surface}</span>
            <span role="cell" className={muted + " text-right @min-[850px]:text-left"}>{sources[row.cost_source] ?? row.cost_source}</span>
            {[
              ["호출수", number.format(row.samples)],
              ["입력 토큰", number.format(row.input_tokens)],
              ["출력 토큰", number.format(row.output_tokens)],
              ["비용 (USD)", amount(row.total_cost_usd)],
            ].map(([label, value]) => (
              <div role="cell" key={label} className="text-right">
                <span className={muted + " block text-xs @min-[850px]:hidden"}>{label}</span>
                {value}
                {label === "비용 (USD)" && row.total_cost_usd != null && row.measured_calls < row.samples &&
                  <p className={muted + " text-xs"}>부분 집계</p>}
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

export default function UsageCostsPage() {
  const [days, setDays] = useState<(typeof periods)[number]>(7);
  const [refresh, setRefresh] = useState(0);
  const [response, setResponse] = useState<UsageCostsResponse | "error" | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    api.getUsageCosts(days, signal).then(data => {
      if (signal.aborted) return;
      if (data.days !== days || !Array.isArray(data.items) || !Number.isFinite(Date.parse(data.generated_at))) {
        throw new Error("Invalid usage response");
      }
      setResponse(data);
    }).catch(() => {
      if (!signal.aborted) setResponse("error");
    });
    return () => controller.abort();
  }, [days, refresh]);

  const data = response && response !== "error" ? summarize(response.items) : null;
  return (
    <div className="min-h-full bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <div className="@container mx-auto max-w-6xl space-y-4 p-4 tabular-nums [overflow-wrap:anywhere] md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pr-10">
          <h1 className="pl-10 text-xl font-bold md:pl-0 md:text-2xl">사용요금 현황</h1>
          <button className={control} onClick={() => { setResponse(null); setRefresh(n => n + 1); }}>
            {response === "error" ? "다시 시도" : "새로고침"}
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="집계 기간" className="flex items-center gap-1 text-sm">
            <span className={muted + " mr-1"}>최근</span>
            {periods.map(period => (
              <button key={period} aria-pressed={days === period}
                className={control + " aria-pressed:border-[var(--accent)] aria-pressed:bg-[var(--bg-hover)] aria-pressed:font-bold"}
                onClick={() => { if (days !== period) { setResponse(null); setDays(period); } }}>
                {period}일
              </button>
            ))}
          </div>
          {response && response !== "error" && (
            <time className={muted + " text-xs"} dateTime={response.generated_at}>
              {kst.format(new Date(response.generated_at))} KST 갱신
            </time>
          )}
        </div>
        {!response && <p role="status" className={panel}>사용요금을 불러오는 중입니다.</p>}
        {response === "error" && <p role="alert" className={panel}>사용요금을 불러오지 못했습니다. 다시 시도해 주세요.</p>}
        {data && !data.rows.length && <p role="status" className={panel}>최근 {days}일간 사용 내역이 없습니다.</p>}
        {data && data.rows.length > 0 && (
          <>
            <CostSummary data={data} />
            <ModelDetails rows={data.rows} />
          </>
        )}
      </div>
    </div>
  );
}
