"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { chatApi, ChatApiError } from "@/app/chat/api";

const DEFAULT_EXCLUSIONS = [
  ["production_deploy", "실서버 배포"],
  ["db_write", "DB 쓰기·마이그레이션"],
  ["live_trading", "실매매"],
  ["cost_over_5", "$5 초과 비용"],
  ["external_send", "외부 발송"],
] as const;
const MANUAL_CATEGORIES = [
  { key: "critical_risk", label: "최고위험 작업" },
  { key: "live_trading_order", label: "실매매 주문·자금·규칙" },
  { key: "destructive_delete", label: "삭제·force push" },
  { key: "credentials", label: "비밀번호·자격증명" },
  { key: "approval_gate_change", label: "승인 게이트 자체 변경" },
];
const HOURS = [1, 8, 24] as const;
const COUNTS = [20, 50, 100] as const;

type Draft = {
  hours: (typeof HOURS)[number] | null;
  maxCount: (typeof COUNTS)[number] | null;
  excludeRead: boolean;
  allowed: string[];
  allowAny: boolean;
  allowedManual: string[];
};
type Policy = {
  enabled: boolean;
  expires_at?: string | null;
  created_at?: string | null;
  max_count?: number | null;
  remaining_count: number | null;
  unlimited?: boolean;
  unlimited_time?: boolean;
  remaining_seconds: number | null;
  excluded_categories: string[];
  selectable_categories?: { key: string; label: string; risk: string }[];
  allowed_categories?: string[];
  allow_all?: boolean;
  supports_allow_any?: boolean;
  supports_unlimited_extended?: boolean;
  allow_any?: boolean;
  always_manual_categories?: { key: string; label: string }[];
  allowed_always_manual?: string[];
  recent_auto_approvals?: {
    id: string;
    action_type: string;
    action_summary: string | null;
    decided_at: string | null;
  }[];
};
type Method = "GET" | "PUT" | "DELETE";
type Failure = { method: Method; message: string; retry: boolean };
type WorkPatrol = { enabled: boolean; global_enabled: boolean; last_patrol_at: string | null };

const READ_PRESET: Draft = { hours: 8, maxCount: 50, excludeRead: false, allowed: [], allowAny: false, allowedManual: [] };
const INITIAL_DRAFT: Draft = { hours: 1, maxCount: 20, excludeRead: false, allowed: [], allowAny: false, allowedManual: [] };
const TEMPLATE_HINT = "서버 지원 예정 — 지금 켜도 해당 카드는 자동승인되지 않습니다";
const APPROVAL_NOTICE = "허용한 항목은 위험도가 높아도 자동승인됩니다. 분류할 수 없는 작업, 실매매, 승인 게이트 변경, 삭제, 비밀번호·자격증명, 최고위험 작업은 계속 승인카드로 올라옵니다.";
const kst = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function formatKst(value?: string | null) {
  const timestamp = value ? Date.parse(value) : NaN;
  return Number.isFinite(timestamp) ? `${kst.format(timestamp)} KST` : "—";
}

function formatRemaining(seconds: number) {
  const minutes = Math.ceil(seconds / 60);
  return [Math.floor(minutes / 60), minutes % 60].map(value => String(value).padStart(2, "0")).join(":");
}

function draftFromPolicy(policy: Policy): Draft {
  // The API returns the policy timestamps and does not store a separate hours field.
  const duration = (Date.parse(policy.expires_at ?? "") - Date.parse(policy.created_at ?? "")) / 3_600_000;
  return {
    hours: policy.unlimited_time === true ? null : HOURS.find(hours => hours === duration) ?? INITIAL_DRAFT.hours,
    maxCount: policy.unlimited === true ? null : COUNTS.find(count => count === policy.max_count) ?? INITIAL_DRAFT.maxCount,
    excludeRead: policy.excluded_categories.includes("read_only"),
    allowed: policy.allowed_categories ?? [],
    allowAny: policy.supports_allow_any === true && policy.allow_any === true,
    allowedManual: policy.supports_allow_any === true ? policy.allowed_always_manual ?? [] : [],
  };
}

const control: CSSProperties = {
  minHeight: 44, minWidth: 44, padding: "6px 10px", borderRadius: 6,
  border: "1px solid var(--ct-border)", background: "var(--ct-hover)", color: "var(--ct-text)",
  font: "inherit", whiteSpace: "normal", maxWidth: "100%",
};
const row: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" };
const checkLabel: CSSProperties = { ...row, minHeight: 44 };
const group: CSSProperties = { margin: 0, padding: 0, border: 0, minWidth: 0 };
export default function SessionAutoApproveCard({ sessionId, onOpenHistory, openSignal = 0 }: {
  sessionId: string;
  onOpenHistory?: () => void;
  openSignal?: number;
}) {
  const headingId = useId();
  const templateHintId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const lastOpenSignal = useRef(openSignal);
  const epoch = useRef(0);
  const request = useRef<AbortController | null>(null);
  const patrolRequest = useRef<AbortController | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [draft, setDraft] = useState(INITIAL_DRAFT);
  const [clock, setClock] = useState({ now: 0, expires: 0 });
  const [patrol, setPatrol] = useState<WorkPatrol | null>(null);
  const [patrolBusy, setPatrolBusy] = useState(false);
  const [patrolError, setPatrolError] = useState<string | null>(null);
  const path = `/chat/sessions/${encodeURIComponent(sessionId)}/auto-approve-policy`;
  const patrolPath = `/chat/sessions/${encodeURIComponent(sessionId)}/work-patrol`;

  useLayoutEffect(() => () => {
    epoch.current += 1;
    request.current?.abort();
    request.current = null;
    patrolRequest.current?.abort();
    patrolRequest.current = null;
  }, []);

  async function runPatrol(nextEnabled?: boolean) {
    if (patrolRequest.current || (nextEnabled !== undefined && !patrol)) return;
    const controller = new AbortController();
    patrolRequest.current = controller;
    const previous = patrol;
    setPatrolBusy(true);
    setPatrolError(null);
    if (nextEnabled !== undefined && previous) setPatrol({ ...previous, enabled: nextEnabled });
    try {
      const next = await chatApi<WorkPatrol>(patrolPath, nextEnabled === undefined
        ? { cache: "no-store", signal: controller.signal }
        : { method: "PUT", body: JSON.stringify({ enabled: nextEnabled }), signal: controller.signal });
      if (!controller.signal.aborted) setPatrol(next);
    } catch {
      if (!controller.signal.aborted) {
        if (previous) setPatrol(previous);
        setPatrolError(nextEnabled === undefined ? "순찰 상태를 불러오지 못했습니다." : "순찰 설정을 저장하지 못했습니다.");
      }
    } finally {
      if (patrolRequest.current === controller) {
        patrolRequest.current = null;
        setPatrolBusy(false);
      }
    }
  }

  const seconds = Math.max(0, Math.ceil((clock.expires - clock.now) / 1000));
  const enabled = policy?.enabled === true && (policy.unlimited_time === true || seconds > 0);
  const selectable = policy?.selectable_categories;
  const supportsSelection = Array.isArray(selectable) && Array.isArray(policy?.allowed_categories) && typeof policy?.allow_all === "boolean";
  const supportsAllowAny = policy?.supports_allow_any === true;
  const manualCategories = policy?.always_manual_categories ?? MANUAL_CATEGORIES;
  const supportsUnlimitedExtended = supportsAllowAny && policy?.supports_unlimited_extended === true;
  const needsLimits = supportsAllowAny && !supportsUnlimitedExtended && (draft.allowAny || draft.allowedManual.length > 0) && (draft.hours === null || draft.maxCount === null);
  const categories = supportsSelection ? selectable.map(category => category.key) : [];
  const allSelected = categories.length > 0 && categories.every(key => draft.allowed.includes(key));
  const selectedCount = categories.filter(key => draft.allowed.includes(key)).length;
  const highLabels = DEFAULT_EXCLUSIONS.filter(([key]) => draft.allowed.includes(key)).map(([, label]) => label);
  function categoryLabel(key: string) {
    const high = DEFAULT_EXCLUSIONS.find(([value]) => value === key);
    if (high) return high[1];
    if (key === "doc_draft") return "문서 초안 등록";
    if (key === "runner_push_only") return "push까지만 하는 러너 제출";
    return selectable?.find(category => category.key === key)?.label ?? key;
  }
  function unlimitedConfirmation() {
    const highRisk = [
      ...categories.filter(key => draft.allowed.includes(key)
        && (DEFAULT_EXCLUSIONS.some(([high]) => high === key) || selectable?.find(category => category.key === key)?.risk === "high"))
        .map(categoryLabel),
      ...(draft.allowAny ? ["분류되지 않은 작업까지 전부 자동승인"] : []),
      ...manualCategories.filter(({ key }) => draft.allowedManual.includes(key)).map(({ label }) => label),
    ];
    return [
      "무제한 자동승인 설정을 저장할까요?",
      `적용 범위: 이 세션만 (${sessionId})`,
      `시간: ${draft.hours === null ? "무기한" : `${draft.hours}시간`} · 건수: ${draft.maxCount === null ? "무제한" : `${draft.maxCount}건`}`,
      `선택한 고위험 항목: ${highRisk.join(", ") || "없음"}`,
      draft.hours !== null ? "만료 시간까지 횟수 제한 없이 자동승인합니다"
        : draft.maxCount !== null ? "직접 끌 때까지 자동승인이 유지됩니다. 건수를 모두 사용하면 종료됩니다."
          : "직접 끌 때까지 자동승인이 유지됩니다.",
      "「즉시 해제」로 언제든 바로 끌 수 있습니다.",
    ].join("\n");
  }
  useEffect(() => {
    if (!open || !enabled || policy?.unlimited_time === true) return;
    const timer = window.setInterval(() => setClock(prev => ({ ...prev, now: Date.now() })), 1000);
    return () => window.clearInterval(timer);
  }, [open, enabled, policy?.unlimited_time]);

  async function run(method: Method) {
    if (request.current || (method !== "GET" && permissionNotice) || (method === "PUT" && needsLimits)) return;
    if (method === "DELETE" && !window.confirm("이 세션의 자동승인을 즉시 해제할까요?")) return;
    if (method === "PUT" && supportsSelection && highLabels.length > 0 && !window.confirm(
      `다음 항목의 자동승인을 허용할까요?\n${highLabels.join(", ")}\n${supportsAllowAny ? "허용한 항목은 위험도가 높아도 자동승인됩니다." : APPROVAL_NOTICE}`,
    )) return;
    if (method === "PUT" && (draft.hours === null || draft.maxCount === null) && !window.confirm(unlimitedConfirmation())) return;

    const requestEpoch = ++epoch.current;
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setBusy(true);
    setFailure(null);
    let attempted = method;
    try {
      if (method !== "GET") {
        const body = method === "PUT" ? JSON.stringify({
          enabled: true,
          hours: draft.hours,
          max_count: draft.maxCount,
          excluded_categories: [
            ...DEFAULT_EXCLUSIONS.map(([key]) => key).filter(key => !supportsSelection || !draft.allowed.includes(key)),
            ...(draft.excludeRead ? ["read_only"] : []),
          ],
          ...(supportsAllowAny ? { allow_any: draft.allowAny, allowed_always_manual: draft.allowedManual } : {}),
          ...(supportsSelection ? { allowed_opt_in: draft.allowed.filter(key => categories.includes(key)), allow_all: allSelected } : {}),
        }) : undefined;
        await chatApi(path, { method, body, signal });
        if (epoch.current !== requestEpoch) return;
      }
      attempted = "GET";
      const next = await chatApi<Policy>(path, { cache: "no-store", signal });
      if (epoch.current !== requestEpoch) return;
      const now = Date.now();
      setPolicy(next);
      setDraft(draftFromPolicy(next));
      setClock({ now, expires: now + (typeof next.remaining_seconds === "number" && Number.isFinite(next.remaining_seconds) ? next.remaining_seconds : 0) * 1000 });
    } catch (error) {
      if (epoch.current !== requestEpoch) return;
      const status = error instanceof ChatApiError ? error.status : undefined;
      if (status === 403 && attempted !== "GET") {
        setPermissionNotice(attempted === "PUT"
          ? "대표님 계정으로 로그인해야 켤 수 있습니다"
          : "이 세션의 자동승인을 해제할 권한이 없습니다.");
        return;
      }
      let detail: string | undefined;
      if (status === 422 && error instanceof ChatApiError) {
        try {
          const parsed = JSON.parse(error.message.replace(/^422:\s*/, ""));
          if (typeof parsed.detail === "string") detail = parsed.detail;
          else if (parsed.detail) detail = JSON.stringify(parsed.detail);
        } catch { detail = error.message.replace(/^422:\s*/, ""); }
      }
      const message = detail || (attempted === "PUT"
        ? "자동승인 설정을 저장하지 못했습니다."
        : attempted === "DELETE" ? "자동승인을 해제하지 못했습니다." : "자동승인 상태를 불러오지 못했습니다.");
      setFailure({ method: attempted, message, retry: status === undefined || status >= 500 });
    } finally {
      if (epoch.current === requestEpoch) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  useEffect(() => {
    if (lastOpenSignal.current === openSignal) return;
    lastOpenSignal.current = openSignal;
    if (!dialog.current || dialog.current.open) return;
    dialog.current.showModal();
    setOpen(true);
    void run("GET");
    void runPatrol();
  // The signal represents an explicit request to open the current session's dialog.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openSignal]);

  const canEdit = !!policy && !busy && !permissionNotice && failure?.method !== "GET";
  return <>
    <button type="button" aria-haspopup="dialog" style={control} onClick={() => {
      dialog.current?.showModal();
      setOpen(true);
      void run("GET");
      void runPatrol();
    }}>자동승인</button>
    <dialog ref={dialog} aria-labelledby={headingId} onClose={() => setOpen(false)} style={{
      position: "fixed", inset: 0, margin: "auto", boxSizing: "border-box",
      width: "min(520px, calc(100% - 24px))", maxHeight: "calc(100dvh - 24px)", overflow: "auto",
      borderRadius: 12, border: "1px solid var(--ct-border)", padding: 16,
      background: "var(--ct-card)", color: "var(--ct-text)", overflowWrap: "anywhere",
    }}>
      <section aria-labelledby={headingId} style={{ display: "grid", gap: 12, fontSize: 14 }}>
        <div style={{ ...row, justifyContent: "space-between" }}>
          <h2 id={headingId} style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>자동승인</h2>
          <button type="button" style={control} onClick={() => dialog.current?.close()}>닫기</button>
        </div>
        <section aria-label="스스로 일 찾아서 진행">
          <label style={checkLabel}>
            <input type="checkbox" role="switch" checked={patrol?.enabled ?? false} disabled={!patrol || patrolBusy}
              onChange={event => void runPatrol(event.target.checked)} />
            <strong>스스로 일 찾아서 진행</strong>
          </label>
          <p>켜면 15분마다 이 세션의 멈춘 일(밀린 승인·러너·TODO)을 찾아 이어서 처리하도록 깨웁니다. 배포·승인은 하지 않습니다.</p>
          {patrol?.global_enabled === false && <p>전체 감지기가 꺼져 있어 지금은 동작하지 않습니다</p>}
          {patrol?.last_patrol_at && Number.isFinite(Date.parse(patrol.last_patrol_at)) && <p>마지막 순찰 <time dateTime={patrol.last_patrol_at}>{new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(patrol.last_patrol_at)).replace(",", "")} KST</time></p>}
          {patrolError && <div role="alert">{patrolError}{!patrol && <button type="button" style={control} disabled={patrolBusy} onClick={() => void runPatrol()}>순찰 다시 시도</button>}</div>}
        </section>
        {policy && <div role="status">
          <strong>{enabled ? "켜짐" : "꺼짐"}</strong>
          <div style={row}>
            <span>남은 시간 {policy.unlimited_time === true && enabled ? "무기한" : formatRemaining(enabled ? seconds : 0)}</span>
            <span>남은 횟수 {policy.unlimited === true ? (enabled ? "무제한" : "—") : `${policy.remaining_count}/${policy.max_count ?? "—"}`}</span>
            {enabled && policy.unlimited_time === true && policy.unlimited === true
              ? <span>무기한 · 무제한 — 직접 끌 때까지 유지</span>
              : <span>만료 시각 <time dateTime={policy.expires_at ?? undefined}>{formatKst(policy.expires_at)}</time></span>}
          </div>
          {enabled && policy.allow_any && <span style={{ color: "var(--ct-warning)" }}>전부 자동승인 켜짐 </span>}
          {enabled && (policy.allowed_always_manual?.length ?? 0) > 0 && <span style={{ color: "var(--ct-warning)" }}>항상 수동 {policy.allowed_always_manual!.length}개 허용</span>}
        </div>}
        {busy && <p role="status">자동승인 상태를 확인 중입니다.</p>}
        {permissionNotice && <p role="alert">{permissionNotice}</p>}
        {failure && <div role="alert" style={row}>
          <span>{failure.message}</span>
          {failure.retry && <button type="button" style={control} onClick={() => void run(failure.method)}>다시 시도</button>}
        </div>}
        <p>{supportsSelection ? `읽기 도구와 선택한 범주의 승인 카드를 자동 승인합니다. ${supportsAllowAny ? "허용한 항목은 위험도가 높아도 자동승인됩니다." : APPROVAL_NOTICE}` : "읽기 도구(파일·코드·DB 조회, 웹 검색) 승인 카드만 자동 승인됩니다. 러너 제출·배포·DB 쓰기·주문·외부 발송은 항상 대표님이 직접 누릅니다."}</p>
        <div style={row}>
          <label style={row}>시간
            <select style={control} disabled={!canEdit} value={draft.hours ?? "unlimited"} onChange={event => {
              if (event.target.value === "unlimited") {
                setDraft(prev => ({ ...prev, hours: null }));
                return;
              }
              const hours = HOURS.find(value => value === Number(event.target.value));
              if (hours) setDraft(prev => ({ ...prev, hours }));
            }}>
              {HOURS.map(hours => <option key={hours} value={hours}>{hours}시간</option>)}
              <option value="unlimited">무기한</option>
            </select>
          </label>
          <label style={row}>건수
            <select style={control} disabled={!canEdit} value={draft.maxCount ?? "unlimited"} onChange={event => {
              if (event.target.value === "unlimited") {
                setDraft(prev => ({ ...prev, maxCount: null }));
                return;
              }
              const maxCount = COUNTS.find(value => value === Number(event.target.value));
              if (maxCount) setDraft(prev => ({ ...prev, maxCount }));
            }}>
              {COUNTS.map(count => <option key={count} value={count}>{count}건</option>)}
              <option value="unlimited">무제한</option>
            </select>
          </label>
        </div>
        {supportsSelection && <fieldset style={group}>
          <legend>자동승인 허용 항목</legend>
          <label style={checkLabel}>
            <input type="checkbox" checked={allSelected} disabled={!canEdit} ref={element => {
              if (element) element.indeterminate = selectedCount > 0 && !allSelected;
            }} onChange={event => setDraft(prev => ({ ...prev, allowed: event.target.checked ? [...categories] : [] }))} />
            모든 항목 허용
          </label>
          {categories.map(key => <label key={key} style={checkLabel}>
            <input type="checkbox" checked={draft.allowed.includes(key)} disabled={!canEdit} onChange={event => {
              const checked = event.target.checked;
              setDraft(prev => ({ ...prev, allowed: checked ? [...prev.allowed.filter(value => value !== key), key] : prev.allowed.filter(value => value !== key) }));
            }} />
            {categoryLabel(key)} 자동승인 허용
            {DEFAULT_EXCLUSIONS.some(([high]) => high === key) && draft.allowed.includes(key) && <span style={{ color: "var(--ct-warning)", border: "1px solid var(--ct-warning)", borderRadius: 5, padding: "1px 4px" }}>주의</span>}
          </label>)}
        </fieldset>}
        <label style={checkLabel}>
          <input type="checkbox" checked={draft.allowAny} disabled={!canEdit || !supportsAllowAny} onChange={event => {
            const checked = event.target.checked;
            if (checked && !window.confirm("분류되지 않은 작업까지 전부 자동승인\n되돌릴 수 없는 작업이 확인 없이 실행될 수 있습니다")) return;
            setDraft(prev => ({ ...prev, allowAny: checked }));
          }} />
          분류되지 않은 작업까지 전부 자동승인
        </label>
        <p>도구가 지정되지 않은 다음 단계 카드, 일반 셸 명령 카드까지 자동승인합니다.</p>
        <fieldset style={group}>
          <legend>항상 수동 항목</legend>
          <p>체크한 항목은 대표님이 누르지 않아도 승인됩니다. 도구 자체가 막는 작업(force push, DROP/TRUNCATE, 시크릿 경로 쓰기)은 체크해도 실행되지 않습니다.</p>
          {manualCategories.map(({ key, label }) => <label key={key} style={checkLabel}>
            <input type="checkbox" checked={draft.allowedManual.includes(key)} disabled={!canEdit || !supportsAllowAny} onChange={event => {
              const checked = event.target.checked;
              if (checked && !window.confirm(`${label}\n되돌릴 수 없는 작업이 확인 없이 실행될 수 있습니다`)) return;
              setDraft(prev => ({ ...prev, allowedManual: checked ? [...prev.allowedManual.filter(value => value !== key), key] : prev.allowedManual.filter(value => value !== key) }));
            }} />
            {label} <span style={draft.allowedManual.includes(key) ? { color: "var(--ct-warning)" } : undefined}>{draft.allowedManual.includes(key) ? "주의 — 자동승인" : "수동"}</span>
          </label>)}
        </fieldset>
        {!supportsAllowAny && <p>서버 지원 예정 — 릴리스 후 켤 수 있습니다</p>}
        {needsLimits && <p role="alert">전부 자동승인과 항상 수동 항목은 시간·건수 상한이 있어야 켤 수 있습니다</p>}
        <fieldset style={group}>
          <legend>제외 항목</legend>
          {!supportsSelection && DEFAULT_EXCLUSIONS.map(([key, label]) => <label key={key} style={checkLabel}>
            <input type="checkbox" checked disabled />
            {key === "production_deploy" ? "운영 배포" : key === "live_trading" ? "주문·자금" : key === "cost_over_5" ? "$5 초과" : label} <span><span aria-hidden="true">🔒</span> 항상 수동</span>
          </label>)}
          <label style={checkLabel}>
            <input type="checkbox" checked={draft.excludeRead} disabled={!canEdit} onChange={event => {
              setDraft({ ...draft, excludeRead: event.target.checked });
            }} />
            읽기 도구
          </label>
        </fieldset>
        <div style={row}>
          <button type="button" style={control} disabled={!canEdit} onClick={() => setDraft(READ_PRESET)}>읽기 조사</button>
          {!supportsSelection && <><button type="button" style={{ ...control, opacity: 0.65 }} aria-describedby={templateHintId} disabled>러너 재작업·push까지만</button>
          <button type="button" style={{ ...control, opacity: 0.65 }} aria-describedby={templateHintId} disabled>문서 초안</button>
          <p id={templateHintId}>{TEMPLATE_HINT}</p></>}
        </div>
        <div style={row}>
          <button type="button" style={control} disabled={!canEdit || needsLimits} onClick={() => void run("PUT")}>{enabled ? "갱신" : "켜기"}</button>
          <button type="button" style={control} disabled={!canEdit || !enabled} onClick={() => void run("DELETE")}>즉시 해제</button>
        </div>
        {onOpenHistory && <div style={row}>
          <button type="button" style={control} onClick={() => {
            dialog.current?.close();
            onOpenHistory();
          }}>자동승인 내역 보기</button>
        </div>}
      </section>
    </dialog>
  </>;
}
