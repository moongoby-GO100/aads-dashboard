"use client";

import { useEffect, useState } from "react";
import { formatKstFull } from "@/lib/docFileView";
import {
  ManagedKeysError, managedKeysMessage, purposes, type GrantSession, type ManagedKey, type ManagedKeysClient,
  type UsableModel, type Purpose, type SessionGrant,
} from "@/lib/managedKeysContract";

const purposeLabels = { chat: "채팅", tool_helper: "도구 보조" };
const statusLabels = {
  active: "활성", expired: "만료", revoked: "회수", exhausted: "한도 소진",
  settlement_pending: "정산 대기", key_unavailable: "키 사용 불가", suspended: "정지",
};
export const fieldStyle = "block w-full rounded border border-[var(--border)] bg-[var(--bg-primary)] px-3 py-2";
export const buttonStyle = "rounded border border-[var(--border)] px-3 py-2 font-medium hover:bg-[var(--bg-hover)] disabled:opacity-50";

export function expiryKst(value: string | null) {
  return value ? formatKstFull(Date.parse(value) / 1000) : "만료일 없음";
}

export function expiryInput(value: string) {
  return value ? `${value}+09:00` : "";
}

export function ConfirmationForm({ children, label, onConfirm, onCancel, onReload }: {
  children?: React.ReactNode;
  label: string;
  onConfirm: (data: FormData) => Promise<void>;
  onCancel: () => void;
  onReload?: () => Promise<void> | void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);

  async function confirm(form: HTMLFormElement) {
    if (busy) return;
    const data = new FormData(form);
    const password = form.elements.namedItem("password") as HTMLInputElement;
    password.value = "";
    setBusy(true);
    setError("");
    setConflict(false);
    try {
      await onConfirm(data);
    } catch (err) {
      setError(managedKeysMessage(err));
      setConflict(err instanceof ManagedKeysError && err.status === 409 && err.code === "revision_conflict");
    } finally {
      setBusy(false);
    }
  }

  async function reload() {
    if (busy || !onReload) return;
    setBusy(true);
    try {
      await onReload();
      setConflict(false);
      setError("");
    } catch (err) {
      setError(managedKeysMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-3 rounded border border-[var(--border)] p-4" onSubmit={event => {
      event.preventDefault();
      void confirm(event.currentTarget);
    }}>
      <fieldset disabled={busy} className="space-y-3">
        {children}
        <label className="block">
          관리자 비밀번호 재확인
          <input className={fieldStyle} name="password" type="password" autoComplete="new-password"
            placeholder="모의 비밀번호를 입력하세요" required />
        </label>
        {error && <p role="alert" className="text-red-600">{error}</p>}
        {conflict && onReload && <button type="button" className={buttonStyle} onClick={reload}>최신 정보 다시 불러오기</button>}
        <div className="flex gap-2">
          <button type="button" className={buttonStyle} onClick={event => confirm(event.currentTarget.form!)}>{label}</button>
          <button type="button" className={buttonStyle} onClick={onCancel}>취소</button>
        </div>
      </fieldset>
    </form>
  );
}

function sessionName(session: GrantSession) {
  return `${session.session_title} (${session.session_id.slice(0, 8)}) · ${session.project_key}`;
}

function GrantDetails({ grant }: { grant: SessionGrant }) {
  return (
    <div className="space-y-1">
      <h4 className="font-semibold">{sessionName(grant)}</h4>
      <p>
        <span className="inline-block rounded bg-[var(--bg-hover)] px-2 py-1">
          {statusLabels[grant.effective_status]}{grant.effective_status === "suspended" && " (연속 자동 정산 3회)"}
        </span>
        {" "}버전 {grant.revision} · 만료 {expiryKst(grant.expires_at)}
      </p>
      <p>{grant.models.join(", ")} · {grant.purposes.map(purpose => purposeLabels[purpose]).join(", ")}</p>
      <p>호출 수 {grant.used_calls} / {grant.max_calls}회 · 사용 예산 {grant.used_budget_usd} / {grant.budget_usd} USD · 예약액 {grant.reserved_budget_usd} USD</p>
      {grant.effective_status === "suspended" && (
        <p className="rounded bg-amber-100 px-3 py-2 text-amber-900">
          연속 자동 정산 3회로 정지되었습니다. 정지된 허용은 재개할 수 없으며, 회수 후 재인증으로 새 허용을 생성해야 합니다.
        </p>
      )}
      {grant.settlement_pending_count > 0 && (
        <div className="space-y-1 py-2">
          <span className="inline-block rounded bg-amber-100 px-2 py-1 text-amber-900">
            자동 정산 대기 ({grant.settlement_pending_count}건)
          </span>
          <p>15분 정산 기한이 지난 미정산 호출이 남아 있으며, 예약액 전액으로 자동 정산 처리됩니다. 정산 대기 중에도 이 허용을 회수할 수 있으며, 회수 후에도 이미 열린 호출의 예약은 유지·정산됩니다. 재인증 후 새 허용을 생성할 수 있습니다.</p>
        </div>
      )}
      {grant.prior_pending_count > 0 && (
        <div className="space-y-1 py-2">
          <span className="inline-block rounded bg-amber-100 px-2 py-1 text-amber-900">
            이전 회수 허용 미정산 건수: {grant.prior_pending_count}건
          </span>
          <p>이전에 회수한 허용의 예약액은 해당 호출의 정산이 끝날 때까지 유지됩니다.</p>
        </div>
      )}
    </div>
  );
}

type PanelProps = { client: ManagedKeysClient; managedKey: ManagedKey };
type GrantData = { grants: SessionGrant[]; models: UsableModel[]; sessions: GrantSession[] };

export default function ManagedKeySessionGrantsPanel({ client, managedKey }: PanelProps) {
  const [data, setData] = useState<GrantData | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<SessionGrant | null>(null);
  const { id, provider, kind, status, effective_status } = managedKey;
  const readOnly = kind === "protected_reference" || status === "revoked";

  useEffect(() => {
    let current = true;
    Promise.all([client.listGrants(id), client.listUsableModels(provider), client.listSessions()])
      .then(([grants, models, sessions]) => {
        if (current) setData({ grants, models, sessions });
      })
      .catch(error => {
        if (current) setError(managedKeysMessage(error));
      });
    return () => { current = false; };
  }, [client, id, provider]);

  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p>세션 허용을 불러오는 중입니다.</p>;
  const { grants, models, sessions } = data;

  async function create(form: FormData) {
    const session_id = String(form.get("session_id") ?? "");
    const grant = await client.createGrant(id, {
      session_id, project_key: sessions.find(session => session.session_id === session_id)?.project_key ?? "",
      models: form.getAll("models") as string[], purposes: form.getAll("purposes") as Purpose[],
      expires_at: expiryInput(String(form.get("expires_at") ?? "")), max_calls: Number(form.get("max_calls")),
      budget_usd: String(form.get("budget_usd") ?? ""), password: String(form.get("password") ?? ""),
    });
    setData({ models, sessions, grants: [...grants, grant] });
    setCreating(false);
  }

  async function reloadGrants() {
    const [grants, models, sessions] = await Promise.all([client.listGrants(id), client.listUsableModels(provider), client.listSessions()]);
    setData({ grants, models, sessions });
    setRevoking(null);
  }

  async function revoke(grant: SessionGrant, form: FormData) {
    const updated = await client.revokeGrant(id, grant.id, {
      expected_revision: grant.revision, password: String(form.get("password") ?? ""),
    });
    setData({ models, sessions, grants: grants.map(item => item.id === grant.id ? updated : item) });
    setRevoking(null);
  }

  return (
    <section className="space-y-3 border-t border-[var(--border)] pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">세션별 허용</h3>
        <button type="button" className={buttonStyle}
          disabled={readOnly || effective_status !== "active" || !models.length || creating || !!revoking}
          onClick={() => setCreating(true)}>새 허용</button>
      </div>
      <p>도구 반복 시 답변 1건이 최대 31회 호출을 사용할 수 있습니다</p>
      {!readOnly && effective_status !== "active" && <p>키를 활성화한 뒤 허용을 생성할 수 있습니다.</p>}
      {!models.length && (
        <p className="rounded bg-amber-100 px-3 py-2 text-amber-900">
          공식 단가표에 등재된 사용 가능 모델이 없습니다(budget_unverified) — 단가·출력 상한 대조 완료 전까지 허용을 생성할 수 없습니다.
        </p>
      )}
      {creating && (
        <ConfirmationForm label="허용 생성" onConfirm={create} onCancel={() => setCreating(false)}>
          <label className="block">세션 및 프로젝트
            <select name="session_id" className={fieldStyle} required>
              <option value="">세션을 선택해 주세요</option>
              {sessions.map(session => <option key={session.session_id} value={session.session_id}>{sessionName(session)}</option>)}
            </select>
          </label>
          <fieldset className="space-y-2">
            <legend>모델</legend>
            {models.map(model => (
              <label className="flex flex-wrap items-center gap-2" key={model.model}>
                <input type="checkbox" name="models" value={model.model} />
                <strong>{model.model}</strong>
                <span>최대 입력 {model.max_input_tokens.toLocaleString("ko-KR")} 토큰</span>
                <span>입력 ${model.input_usd_per_mtok} / 출력 ${model.output_usd_per_mtok} / 1M토큰</span>
                <span>{model.verified_on} 확인</span>
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>허용 용도</legend>
            {purposes.map(purpose => (
              <label key={purpose} className="mr-4">
                <input type="checkbox" name="purposes" value={purpose} /> {purposeLabels[purpose]}
              </label>
            ))}
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-3">
            <label>만료 시각 (KST)<input className={fieldStyle} type="datetime-local" name="expires_at" required /></label>
            <label>최대 호출 수<input className={fieldStyle} type="number" name="max_calls" min="1" required /></label>
            <label>예산 (USD)<input className={fieldStyle} type="text" name="budget_usd" inputMode="decimal" required /></label>
          </div>
        </ConfirmationForm>
      )}
      {!grants.length && <p>등록된 세션 허용이 없습니다.</p>}
      {grants.map(grant => (
        <article key={grant.id} className="space-y-3 rounded border border-[var(--border)] p-4">
          <GrantDetails grant={grant} />
          {revoking?.id === grant.id ? (
            <ConfirmationForm label="회수 확인" onConfirm={form => revoke(revoking, form)} onCancel={() => setRevoking(null)} onReload={reloadGrants} />
          ) : (
            <button type="button" className={buttonStyle} disabled={readOnly || grant.status === "revoked" || creating || !!revoking}
              onClick={() => setRevoking(grant)}>회수</button>
          )}
        </article>
      ))}
    </section>
  );
}
