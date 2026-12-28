"use client";

import { useEffect, useRef, useState } from "react";
import { api, type ServerSecret, type ServerSecretResult } from "@/lib/api";

type Failure = Extract<ServerSecretResult<never>, { ok: false }>;
const unavailable = "서버 비밀값 저장소를 사용할 수 없습니다. 다시 시도해 주십시오.";

const FORM_ERRORS = new Set(["invalid_password", "password_required", "too_many_attempts", "human_admin_session_required"]);

export function secretError(error: Failure): string {
  switch (error.code) {
    case "invalid_password": return "비밀번호가 맞지 않습니다. 키는 생성되지 않았습니다. 다시 입력해 주십시오.";
    case "human_admin_session_required": return "관리자 로그인으로만 사용할 수 있습니다.";
    case "password_required": return "로그인 비밀번호를 입력해 주십시오.";
    case "too_many_attempts": {
      const seconds = Number(error.retryAfter);
      const dateSeconds = error.retryAfter ? Math.ceil((Date.parse(error.retryAfter) - Date.now()) / 1000) : 0;
      const wait = Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : dateSeconds;
      return `시도 횟수가 너무 많습니다. ${wait > 0 ? `${wait}초 후 다시 시도해 주십시오.` : "잠시 후 다시 시도해 주십시오."}`;
    }
    case "secret_already_configured": return "이미 설정된 비밀값입니다. 목록을 다시 확인했습니다.";
    default: return unavailable;
  }
}

function timeKst(value: string | null): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return `${new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(date)} KST`;
}

const button = "min-h-11 rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50";
const primary = { background: "var(--accent)", color: "var(--text-primary)" };

export default function ServerSecrets() {
  const [secrets, setSecrets] = useState<ServerSecret[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<ServerSecret | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [returnFocus, setReturnFocus] = useState<string | null>(null);
  const pending = useRef(false);

  const refresh = async () => {
    setLoading(true);
    setError("");
    const result = await api.getServerSecrets();
    if (result.ok && Array.isArray(result.data.secrets)) setSecrets(result.data.secrets);
    else {
      setSecrets(null);
      setError(result.ok ? unavailable : secretError(result));
    }
    setLoading(false);
  };

  useEffect(() => { void refresh(); }, []);

  const cancel = () => { setReturnFocus(selected?.name ?? null); setPassword(""); setSelected(null); setError(""); };
  const generate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pending.current || !selected) return;
    if (!password) { setError("로그인 비밀번호를 입력해 주십시오."); return; }
    pending.current = true;
    setBusy(true);
    setError("");
    const result = await api.generateServerSecret(selected.name, password);
    setPassword("");
    if (result.ok) {
      setSecrets((current) => current?.map((item) => item.name === selected.name ? result.data.secret : item) ?? null);
      setSelected(null);
      setNotice("");
    } else if (result.code === "secret_already_configured") {
      setSelected(null);
      await refresh();
      setNotice(secretError(result));
    } else if (FORM_ERRORS.has(result.code)) {
      setError(secretError(result));
    } else {
      // 결과를 알 수 없는 오류(5xx·네트워크 등)에서는 미설정으로 보이거나 생성을 다시 권하지 않는다.
      setSelected(null);
      setSecrets(null);
      setError(unavailable);
    }
    pending.current = false;
    setBusy(false);
  };

  return (
    <div className="min-w-0 p-4">
      {loading && <p role="status">서버 비밀값을 불러오는 중입니다.</p>}
      {!loading && !secrets && <div role="alert"><p>{error || unavailable}</p><button className={`${button} mt-3`} style={primary} onClick={() => void refresh()}>다시 시도</button></div>}
      {!loading && secrets && <div className="grid min-w-0 gap-4 md:grid-cols-2">
        {notice && <p role="status" className="md:col-span-2">{notice}</p>}
        {secrets.map((secret) => selected?.name === secret.name ? (
          <form key={secret.name} onSubmit={generate} onKeyDown={(event) => { if (event.key === "Escape" && !busy) cancel(); }} className="min-w-0 rounded-lg border p-4" style={{ borderColor: "var(--border)", background: "var(--bg-primary)" }}>
            <h2 className="font-bold">서명 키를 생성할까요?</h2>
            <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>서버가 키를 자동으로 만들어 암호화 저장합니다. 키 값은 화면에 표시되지 않습니다. 만든 뒤에는 이 화면에서 바꾸거나 지울 수 없습니다.</p>
            <label htmlFor="server-secret-password" className="mt-3 block text-sm">로그인 비밀번호</label>
            <input id="server-secret-password" autoFocus type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1 min-h-11 w-full min-w-0 rounded-lg border px-3" style={{ background: "var(--bg-card)", borderColor: "var(--border)" }} />
            {error && <p role="alert" className="mt-3 rounded-lg p-3 text-sm" style={{ color: "var(--danger)", background: "var(--bg-hover)" }}>{error}</p>}
            <div className="mt-4 flex flex-wrap justify-end gap-2"><button type="button" disabled={busy} onClick={cancel} className={`${button} border`} style={{ borderColor: "var(--border)" }}>취소</button><button type="submit" disabled={busy} className={button} style={primary}>{busy ? "생성 중..." : error ? "다시 시도" : "생성"}</button></div>
          </form>
        ) : (
          <section key={secret.name} className="min-w-0 rounded-lg border p-4" style={{ borderColor: "var(--border)", background: "var(--bg-primary)" }}>
            <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="min-w-0 break-words font-bold">{secret.display_name}</h2><span className="rounded-full px-3 py-1 text-sm font-semibold" style={{ color: secret.configured ? "var(--success)" : "var(--warning)", background: "var(--bg-hover)" }}>{secret.configured ? "설정됨" : "미설정"}</span></div>
            {secret.configured ? <><p className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>바로 적용됐습니다. 서버를 다시 시작하지 않아도 됩니다.</p><dl className="mt-3 grid grid-cols-[90px_minmax(0,1fr)] gap-1 text-sm"><dt>저장 위치</dt><dd>{secret.source === "env" ? "서버 환경설정" : secret.source === "vault" ? "암호 저장소" : "-"}</dd><dt>생성 시각</dt><dd>{timeKst(secret.created_at)}</dd></dl><p className="mt-3 rounded-lg p-3 text-sm" style={{ background: "var(--bg-hover)", color: "var(--success)" }}>이전에 승인하신 변경안은 새로 만들어 다시 승인해야 실행됩니다.</p></> : <><p className="mb-4 mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>승인하신 업무 배정 변경안을 실행할 때 필요합니다. 지금은 키가 없어 실행되지 않습니다.</p><button className={button} style={primary} autoFocus={returnFocus === secret.name} onClick={() => { setError(""); setNotice(""); setSelected(secret); }}>키 생성</button></>}
          </section>
        ))}
      </div>}
    </div>
  );
}
