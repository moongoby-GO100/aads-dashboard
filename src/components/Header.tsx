"use client";
import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { getMe, logout } from "@/lib/auth";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || "https://aads.newtalk.kr/api/v1";

export function HeaderAccount({ email }: { email?: string | null }) {
  return email ? <span data-account={email} title={email} className="min-w-0 max-w-[min(12rem,60vw)] truncate text-xs text-gray-500">{email}</span> : null;
}

export default function Header({ title }: { title: string }) {
  const [email, setEmail] = useState<string | null>(null);
  const [health, setHealth] = useState<string>("checking...");
  const [pipelineStatus, setPipelineStatus] = useState<string>("UNKNOWN");
  const router = useRouter();
  const esRef = useRef<EventSource | null>(null);

  useEffect(() => {
    api.getHealth()
      .then(() => setHealth("API OK"))
      .catch(() => setHealth("API offline"));
  }, []);

  useEffect(() => {
    let cancelled = false;
    void getMe().then((user) => { if (!cancelled) setEmail(user?.email || null); });
    return () => { cancelled = true; };
  }, []);

  // AADS-166: SSE 연결하여 헤더에 파이프라인 상태 dot 표시
  useEffect(() => {
    const es = new EventSource(`${BASE_URL}/ops/stream`);
    esRef.current = es;

    es.addEventListener("health", (e) => {
      try {
        const data = JSON.parse(e.data);
        setPipelineStatus(data.status || "UNKNOWN");
      } catch {}
    });

    es.onerror = () => {
      setPipelineStatus("UNKNOWN");
      es.close();
      // fallback: fetch full-health every 15s
      const interval = setInterval(async () => {
        try {
          const r = await fetch(`${BASE_URL}/ops/full-health`);
          if (r.ok) {
            const d = await r.json();
            setPipelineStatus(d.status || "UNKNOWN");
          }
        } catch {}
      }, 15000);
      return () => clearInterval(interval);
    };

    return () => es.close();
  }, []);

  const handleLogout = () => {
    logout();
    router.push("/login");
  };

  const dotColor =
    pipelineStatus === "HEALTHY" ? "bg-green-500" :
    pipelineStatus === "DEGRADED" ? "bg-yellow-500" :
    pipelineStatus === "CRITICAL" ? "bg-red-500 animate-pulse" :
    "bg-gray-400";

  return (
    <header className="bg-white border-b border-gray-200 px-4 pl-12 md:pl-0 md:pr-6 py-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <h2 className="w-full sm:w-auto text-sm md:text-base font-semibold text-gray-800 leading-5">{title}</h2>
      <div className="w-full sm:w-auto flex flex-wrap items-center gap-x-3 gap-y-2 sm:justify-end">
        <a
          href="/chat"
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 whitespace-nowrap text-sm font-semibold px-3 py-1.5 rounded-lg"
          style={{ background: "#6C63FF", color: "#fff", textDecoration: "none" }}
        >
          💬 AI Chat
        </a>
        <a
          href="/ops/mobile-agent"
          className="shrink-0 whitespace-nowrap text-sm font-semibold px-3 py-1.5 rounded-lg"
          style={{ background: "#111827", color: "#fff", textDecoration: "none" }}
        >
          📱 Android 설치
        </a>
        <div className="shrink-0 flex items-center gap-1.5" title={`Pipeline: ${pipelineStatus}`}>
          <span className={`inline-block w-2.5 h-2.5 rounded-full ${dotColor}`} />
          <span className="text-xs text-gray-500">{pipelineStatus}</span>
        </div>
        <span className="shrink-0 whitespace-nowrap text-sm text-gray-500">{health}</span>
        <HeaderAccount email={email} />
        <button
          type="button"
          onClick={handleLogout}
          className="shrink-0 whitespace-nowrap text-sm text-gray-600 hover:text-gray-900 underline"
        >
          로그아웃
        </button>
      </div>
    </header>
  );
}
