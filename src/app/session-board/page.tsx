"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Header from "@/components/Header";
import { getAuthHeaders, handle401Redirect } from "@/lib/api";

type Milestones = { items: { id: string; title: string }[]; count: number };
type Session = {
  session_id: string;
  title: string | null;
  role_key: string | null;
  last_activity: string | null;
  mission: string | null;
  milestones_in_progress: Milestones;
  milestones_blocked: Milestones;
  runners: { running: number; awaiting_approval: number; error_12h: number };
  latest_runner: { job_id: string; status: string; title: string | null; updated_at: string | null } | null;
};
type Filter = "all" | "blocked" | "error" | "approval";
const filters: { value: Filter; label: string }[] = [
  { value: "all", label: "전체" }, { value: "blocked", label: "막힌 것만" },
  { value: "error", label: "오류 있는 것만" }, { value: "approval", label: "결정 대기만" },
];
const cardStyle = { background: "var(--bg-card)", border: "1px solid var(--border)" };

function activity(value: string | null) {
  if (!value || Number.isNaN(Date.parse(value))) return "활동 기록 없음";
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(value));
  const part = (type: string) => parts.find((item) => item.type === type)?.value;
  return `${part("month")}/${part("day")} ${part("hour")}:${part("minute")}`;
}

function Blocked({ milestones }: { milestones: Milestones }) {
  const titles = milestones.items.map((item) => item.title).join("\n");
  return <span className="rounded px-2 py-1 font-semibold" style={{ background: milestones.count ? "var(--danger)" : "var(--bg-hover)", color: milestones.count ? "white" : "var(--text-secondary)" }} title={titles ? `${titles}${milestones.count > milestones.items.length ? `\n외 ${milestones.count - milestones.items.length}건` : ""}` : undefined}>막힘 {milestones.count}</span>;
}

export default function SessionBoardPage() {
  const router = useRouter();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError(null); setForbidden(false);
    try {
      const base = process.env.NEXT_PUBLIC_API_URL || "https://aads.newtalk.kr/api/v1";
      const response = await fetch(`${base}/ops/session-overview?hours=24&limit=50`, { credentials: "include", headers: { "Content-Type": "application/json", ...getAuthHeaders() } });
      if (response.status === 401) { handle401Redirect(); return; }
      if (response.status === 403) { setForbidden(true); return; }
      if (!response.ok) throw new Error(`정보를 불러오지 못했습니다. (${response.status})`);
      const data: { sessions: Session[] } = await response.json();
      setSessions(data.sessions);
    } catch (e) {
      setError(e instanceof Error ? e.message : "정보를 불러오지 못했습니다.");
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const visible = sessions.filter((session) => filter === "all" || (filter === "blocked" && session.milestones_blocked.count > 0) || (filter === "error" && session.runners.error_12h > 0) || (filter === "approval" && session.runners.awaiting_approval > 0));
  const totals = [
    ["활성 세션 수", sessions.length],
    ["막힌 마일스톤", sessions.reduce((sum, s) => sum + s.milestones_blocked.count, 0)],
    ["승인 대기", sessions.reduce((sum, s) => sum + s.runners.awaiting_approval, 0)],
    ["12시간 오류", sessions.reduce((sum, s) => sum + s.runners.error_12h, 0)],
  ];
  const href = (s: Session) => `/chat#${encodeURIComponent(s.session_id)}`;
  const lastActivity = (s: Session) => <span style={{ color: s.last_activity && Date.now() - Date.parse(s.last_activity) <= 3 * 60 * 60 * 1000 ? "var(--text-primary)" : "var(--text-secondary)" }}>{activity(s.last_activity)}</span>;
  const task = (s: Session) => s.latest_runner?.title || s.mission?.slice(0, 100) || "진행 중인 업무 없음";

  return <div className="flex flex-col h-full" style={{ background: "var(--bg-primary)", color: "var(--text-primary)" }}>
    <Header title="세션 현황판" />
    <main className="flex-1 overflow-auto p-3 md:p-6">
      <h1 className="text-lg font-bold mb-4">세션 현황판</h1>
      {loading ? <p className="py-8 text-center" style={{ color: "var(--text-secondary)" }}>불러오는 중...</p> : forbidden ? <p className="rounded-xl p-6" style={cardStyle}>이 화면은 관리자만 볼 수 있습니다</p> : error ? <div className="rounded-xl p-6" style={cardStyle}><p>{error}</p><button className="mt-3 min-h-11 rounded px-4" style={{ background: "var(--bg-hover)" }} onClick={() => void load()}>다시 시도</button></div> : <>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">{totals.map(([label, count]) => <div key={label} className="rounded-xl p-4" style={cardStyle}><p className="text-sm" style={{ color: "var(--text-secondary)" }}>{label}</p><p className="text-2xl font-bold mt-1">{count}</p></div>)}</div>
        <div className="flex flex-wrap gap-2 mb-4" aria-label="세션 필터">{filters.map((item) => <button key={item.value} onClick={() => setFilter(item.value)} aria-pressed={filter === item.value} className="min-h-11 rounded-lg px-4 text-sm" style={{ background: filter === item.value ? "var(--accent)" : "var(--bg-card)", color: filter === item.value ? "white" : "var(--text-primary)", border: "1px solid var(--border)" }}>{item.label}</button>)}</div>
        {sessions.length === 0 ? <p className="rounded-xl p-8 text-center" style={cardStyle}>최근 24시간 활동한 세션이 없습니다</p> : visible.length === 0 ? <p className="rounded-xl p-8 text-center" style={cardStyle}>조건에 맞는 세션이 없습니다</p> : <>
          <div className="hidden md:block overflow-x-auto rounded-xl" style={cardStyle}><table className="w-full text-sm text-left"><thead style={{ color: "var(--text-secondary)", background: "var(--bg-hover)" }}><tr>{["담당", "지금 하는 일", "마일스톤", "내 결정 대기", "오류 (12시간)", "마지막 활동"].map((label) => <th className="p-3" key={label}>{label}</th>)}</tr></thead><tbody>{visible.map((s) => <tr key={s.session_id} className="cursor-pointer hover:opacity-80" style={{ borderTop: "1px solid var(--border)" }} onClick={() => router.push(href(s))}><td className="p-3"><Link href={href(s)} className="font-semibold underline-offset-2 hover:underline">{s.title || "이름 없는 세션"}</Link>{s.role_key && <div className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>{s.role_key}</div>}</td><td className="p-3 max-w-xs break-words">{task(s)}</td><td className="p-3 whitespace-nowrap">진행 {s.milestones_in_progress.count} <Blocked milestones={s.milestones_blocked} /></td><td className="p-3">{s.runners.awaiting_approval}</td><td className="p-3">{s.runners.error_12h}</td><td className="p-3 whitespace-nowrap">{lastActivity(s)}</td></tr>)}</tbody></table></div>
          <div className="grid gap-3 md:hidden">{visible.map((s) => <Link href={href(s)} key={s.session_id} className="block rounded-xl p-4 min-h-11" style={cardStyle}><div className="flex justify-between gap-3"><div><h2 className="font-semibold">{s.title || "이름 없는 세션"}</h2>{s.role_key && <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>{s.role_key}</p>}</div><span className="text-xs whitespace-nowrap">{lastActivity(s)}</span></div><p className="my-3 break-words">{task(s)}</p><div className="flex flex-wrap items-center gap-3 text-sm"><span>진행 {s.milestones_in_progress.count}</span><Blocked milestones={s.milestones_blocked} /><span>결정 대기 {s.runners.awaiting_approval}</span><span>오류 (12시간) {s.runners.error_12h}</span></div>{s.milestones_blocked.items.length > 0 && <p className="mt-3 text-xs" style={{ color: "var(--text-secondary)" }}>막힌 일: {s.milestones_blocked.items.map((item) => item.title).join(", ")}{s.milestones_blocked.count > s.milestones_blocked.items.length && ` 외 ${s.milestones_blocked.count - s.milestones_blocked.items.length}건`}</p>}</Link>)}</div>
        </>}
      </>}
    </main>
  </div>;
}
