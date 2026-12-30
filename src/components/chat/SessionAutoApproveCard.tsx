"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { chatApi, ChatApiError } from "@/app/chat/api";
import SessionAutoApproveManager from "./SessionAutoApproveManager";
import ApprovalDelegationSettings from "./ApprovalDelegationSettings";

export const DEFAULT_EXCLUSIONS = [
  ["production_deploy", "실서버 배포"],
  ["db_write", "DB 쓰기·마이그레이션"],
  ["live_trading", "실매매"],
  ["cost_over_5", "$5 초과 비용"],
  ["external_send", "외부 발송"],
] as const;

export const HIGH_RISK_CATEGORY_KEYS = [
  "production_deploy",
  "db_write",
  "live_trading",
  "cost_over_5",
  "external_send",
  "goal_state_verified",
] as const;

export function isHighRiskCategory(key: string, selectable?: Policy["selectable_categories"]) {
  return HIGH_RISK_CATEGORY_KEYS.some(value => value === key)
    || selectable?.some(category => category.key === key && category.risk === "high") === true;
}

export const MANUAL_CATEGORIES = [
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
  managerDecide: boolean;
};
export type Policy = {
  policy_id?: string | null;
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
  manager_decide?: boolean;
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
export type DialogTab = "current" | "all" | "delegations";

const READ_PRESET: Draft = { hours: 8, maxCount: 50, excludeRead: false, allowed: [], allowAny: false, allowedManual: [], managerDecide: false };
const INITIAL_DRAFT: Draft = { hours: 1, maxCount: 20, excludeRead: false, allowed: [], allowAny: false, allowedManual: [], managerDecide: false };
const TEMPLATE_HINT = "서버 지원 예정 — 지금 켜도 해당 카드는 자동승인되지 않습니다";
const APPROVAL_NOTICE = "허용한 항목은 위험도가 높아도 자동승인됩니다. 분류할 수 없는 작업, 실매매, 승인 게이트 변경, 삭제, 비밀번호·자격증명, 최고위험 작업은 계속 승인카드로 올라옵니다.";
const SINGLE_SESSION_RETROACTIVE_NOTICE = "저장 시 이 세션에 이미 대기 중인 승인 카드 중 허용 범위에 해당하는 카드가 즉시 자동승인될 수 있습니다.";

const kst = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function formatKst(value?: string | null) {
  const timestamp = value ? Date.parse(value) : NaN;
  return Number.isFinite(timestamp) ? `${kst.format(timestamp)} KST` : "—";
}

export function formatCategoryLabel(key: string, selectable?: { key: string; label: string; risk: string }[]) {
  const high = DEFAULT_EXCLUSIONS.find(([value]) => value === key);
  if (high) return high[1];
  if (key === "doc_draft") return "문서 초안 등록";
  if (key === "runner_push_only") return "push까지만 하는 러너 제출";
  if (key === "goal_work_registration") return "목표 업무 등록";
  if (key === "goal_state_verified") return "목표 상태 변경(자동 검증)";
  if (key === "read_only") return "읽기 도구";
  return selectable?.find(category => category.key === key)?.label ?? key;
}

export function formatManualLabel(key: string) {
  return MANUAL_CATEGORIES.find(item => item.key === key)?.label ?? key;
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
    managerDecide: policy.manager_decide === true,
  };
}

function stablePolicySignature(value: Policy): string {
  const { remaining_seconds, remaining_count, recent_auto_approvals, ...rest } = value;
  void remaining_seconds;
  void remaining_count;
  void recent_auto_approvals;
  const sortedKeys = Object.keys(rest).sort();
  const normalized: Record<string, unknown> = {};
  for (const key of sortedKeys) {
    const field = (rest as Record<string, unknown>)[key];
    normalized[key] = Array.isArray(field)
      ? field.map(item => (item && typeof item === "object" ? JSON.stringify(item) : item))
      : field;
  }
  return JSON.stringify(normalized);
}

const control: CSSProperties = {
  minHeight: 44, minWidth: 44, padding: "6px 10px", borderRadius: 6,
  border: "1px solid var(--ct-border)", background: "var(--ct-hover)", color: "var(--ct-text)",
  font: "inherit", whiteSpace: "normal", maxWidth: "100%",
};
const row: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" };
const checkLabel: CSSProperties = { ...row, minHeight: 44 };
const group: CSSProperties = { margin: 0, padding: 0, border: 0, minWidth: 0 };

type PolicyEditorOptions = {
  sessionId: string;
  sessionLabel?: string;
  isOtherSession?: boolean;
  active: boolean;
  onSaved?: () => void;
  onConflict?: () => void;
  isValid?: () => boolean;
};

function useSessionAutoApprovePolicy({
  sessionId,
  sessionLabel,
  isOtherSession = false,
  active,
  onSaved,
  onConflict,
  isValid = () => true,
}: PolicyEditorOptions) {
  const templateHintId = useId();
  const epoch = useRef(0);
  const request = useRef<AbortController | null>(null);
  const activeSessionRef = useRef(sessionId);
  activeSessionRef.current = sessionId;
  const lastSessionId = useRef(sessionId);
  const [stateSessionId, setStateSessionId] = useState(sessionId);
  const [busy, setBusy] = useState(false);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [statusUncertain, setStatusUncertain] = useState(false);
  const [managerWorkspaceSession, setManagerWorkspaceSession] = useState<string | null>(null);
  const [draft, setDraft] = useState(INITIAL_DRAFT);
  const [clock, setClock] = useState({ now: 0, expires: 0 });
  const path = `/chat/sessions/${encodeURIComponent(sessionId)}/auto-approve-policy`;

  useLayoutEffect(() => {
    if (lastSessionId.current !== sessionId) {
      lastSessionId.current = sessionId;
      setStateSessionId(sessionId);
      setBusy(false);
      setPermissionNotice(null);
      setFailure(null);
      setPolicy(null);
      setStatusUncertain(false);
      setManagerWorkspaceSession(null);
      setDraft(INITIAL_DRAFT);
      setClock({ now: 0, expires: 0 });
    }
    return () => {
      epoch.current += 1;
      request.current?.abort();
      request.current = null;
    };
  }, [sessionId]);

  const sameSession = stateSessionId === sessionId;
  const activePolicy = sameSession ? policy : null;
  const activeDraft = sameSession ? draft : INITIAL_DRAFT;
  const activeFailure = sameSession ? failure : null;
  const activePermissionNotice = sameSession ? permissionNotice : null;
  const activeBusy = sameSession ? busy : false;
  const activeClock = sameSession ? clock : { now: 0, expires: 0 };

  const seconds = Math.max(0, Math.ceil((activeClock.expires - activeClock.now) / 1000));
  const enabled = activePolicy?.enabled === true && (activePolicy.unlimited_time === true || seconds > 0);
  const selectable = activePolicy?.selectable_categories;
  const supportsSelection = Array.isArray(selectable) && Array.isArray(activePolicy?.allowed_categories) && typeof activePolicy?.allow_all === "boolean";
  const supportsAllowAny = activePolicy?.supports_allow_any === true;
  const manualCategories = activePolicy?.always_manual_categories ?? MANUAL_CATEGORIES;
  const highLabels = activeDraft.allowed.filter(key => isHighRiskCategory(key, selectable))
    .map(key => formatCategoryLabel(key, selectable));
  const sensitive = highLabels.length > 0 || activeDraft.allowAny || activeDraft.allowedManual.length > 0
    || (!supportsAllowAny && (activePolicy?.allow_any === true || !!activePolicy?.allowed_always_manual?.length));
  const showManagerDecide = typeof activePolicy?.manager_decide === "boolean" && managerWorkspaceSession === sessionId;
  const needsLimits = (sensitive || (showManagerDecide && activeDraft.managerDecide)) && (activeDraft.hours === null || activeDraft.maxCount === null);
  const categories = supportsSelection ? selectable.map(category => category.key) : [];
  const allSelected = categories.length > 0 && categories.every(key => activeDraft.allowed.includes(key));
  const selectedCount = categories.filter(key => activeDraft.allowed.includes(key)).length;
  const targetDisplay = sessionLabel ? `${sessionLabel} (${sessionId})` : sessionId;

  function categoryLabel(key: string) {
    return formatCategoryLabel(key, selectable);
  }

  function unlimitedConfirmation() {
    return [
      "무제한 자동승인 설정을 저장할까요?",
      isOtherSession ? `대상 세션: ${targetDisplay}` : `적용 범위: 이 세션만 (${sessionId})`,
      `시간: ${activeDraft.hours === null ? "무기한" : `${activeDraft.hours}시간`} · 건수: ${activeDraft.maxCount === null ? "무제한" : `${activeDraft.maxCount}건`}`,
      activeDraft.hours !== null ? "만료 시간까지 횟수 제한 없이 자동승인합니다"
        : activeDraft.maxCount !== null ? "직접 끌 때까지 자동승인이 유지됩니다. 건수를 모두 사용하면 종료됩니다."
          : "직접 끌 때까지 자동승인이 유지됩니다.",
      ...(isOtherSession ? [SINGLE_SESSION_RETROACTIVE_NOTICE] : []),
      "「즉시 해제」로 언제든 바로 끌 수 있습니다.",
    ].join("\n");
  }

  useEffect(() => {
    if (!active || !enabled || activePolicy?.unlimited_time === true) return;
    const timer = window.setInterval(() => setClock(prev => ({ ...prev, now: Date.now() })), 1000);
    return () => window.clearInterval(timer);
  }, [active, enabled, activePolicy?.unlimited_time]);

  function applyPolicy(next: Policy) {
    const nextDraft = draftFromPolicy(next);
    setPolicy(next);
    setStatusUncertain(false);
    setDraft(nextDraft);
    const now = Date.now();
    const remaining = typeof next.remaining_seconds === "number" && Number.isFinite(next.remaining_seconds)
      ? next.remaining_seconds : 0;
    setClock({ now, expires: now + remaining * 1000 });
  }

  async function run(method: Method) {
    if (!isValid() || request.current || (method !== "GET" && (!activePolicy || activePermissionNotice)) || (method === "PUT" && needsLimits)) return;
    const confirmationEpoch = epoch.current;
    const pinnedPolicy = activePolicy;
    if (method === "DELETE") {
      const deletePrompt = isOtherSession
        ? `대상 세션: ${targetDisplay}\n이 세션의 자동승인을 즉시 해제할까요?`
        : "이 세션의 자동승인을 즉시 해제할까요?";
      if (!window.confirm(deletePrompt)) return;
    }
    if (method === "PUT") {
      const hasHighConfirm = supportsSelection && highLabels.length > 0;
      const hasUnlimitedConfirm = activeDraft.hours === null || activeDraft.maxCount === null;
      if (hasHighConfirm) {
        const highPrompt = [
          ...(isOtherSession ? [`대상 세션: ${targetDisplay}`] : []),
          "다음 항목의 자동승인을 허용할까요?",
          highLabels.join(", "),
          supportsAllowAny ? "허용한 항목은 위험도가 높아도 자동승인됩니다." : APPROVAL_NOTICE,
          ...(isOtherSession && !hasUnlimitedConfirm ? [SINGLE_SESSION_RETROACTIVE_NOTICE] : []),
        ].join("\n");
        if (!window.confirm(highPrompt)) return;
      }
      if (hasUnlimitedConfirm && !window.confirm(unlimitedConfirmation())) return;
      if (isOtherSession && !hasHighConfirm && !hasUnlimitedConfirm) {
        const singleConfirm = [
          `대상 세션: ${targetDisplay}`,
          `자동승인 설정을 저장할까요? (${activeDraft.hours}시간 · ${activeDraft.maxCount}건)`,
          SINGLE_SESSION_RETROACTIVE_NOTICE,
        ].join("\n");
        if (!window.confirm(singleConfirm)) return;
      }
    }

    if (!isValid() || epoch.current !== confirmationEpoch || activeSessionRef.current !== sessionId) return;
    const targetSessionId = sessionId;
    const requestEpoch = ++epoch.current;
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setStateSessionId(targetSessionId);
    setBusy(true);
    setFailure(null);
    let attempted = method;
    let saved = false;
    let latestPolicyForPut: Policy | null = pinnedPolicy;
    try {
      if (method === "PUT") {
        // Re-check latest policy before PUT so concurrently revoked permissions or changed policy_id are never overwritten/re-sent.
        attempted = "GET";
        const latest = await chatApi<Policy>(path, { cache: "no-store", signal });
        if (epoch.current !== requestEpoch || activeSessionRef.current !== targetSessionId || !isValid()) return;
        if (stablePolicySignature(latest) !== stablePolicySignature(pinnedPolicy!)) {
          applyPolicy(latest);
          setFailure({ method: "PUT", message: "정책이 변경되어 최신 설정을 불러왔습니다. 내용을 다시 확인하고 저장해 주세요.", retry: false });
          return;
        }
        latestPolicyForPut = latest;
      }
      if (method !== "GET") {
        attempted = method;
        if (!isValid() || epoch.current !== requestEpoch || activeSessionRef.current !== targetSessionId) return;
        const hasPolicyId = latestPolicyForPut !== null && latestPolicyForPut.policy_id !== undefined;
        const body = method === "PUT" ? JSON.stringify({
          enabled: true,
          hours: activeDraft.hours,
          max_count: activeDraft.maxCount,
          excluded_categories: [
            ...DEFAULT_EXCLUSIONS.map(([key]) => key).filter(key => !supportsSelection || !activeDraft.allowed.includes(key)),
            ...(activeDraft.excludeRead ? ["read_only"] : []),
          ],
          ...(supportsAllowAny ? { allow_any: activeDraft.allowAny, allowed_always_manual: activeDraft.allowedManual } : {}),
          ...(supportsSelection ? { allowed_opt_in: [
            ...activeDraft.allowed.filter(key => categories.includes(key)),
            ...((showManagerDecide ? activeDraft.managerDecide : activePolicy?.manager_decide === true) ? ["manager_decide"] : []),
          ], allow_all: allSelected } : {}),
          ...(hasPolicyId ? { expected_policy_id: latestPolicyForPut!.policy_id ?? null } : {}),
        }) : undefined;
        const response = await chatApi<unknown>(path, { method, body, signal });
        if (epoch.current !== requestEpoch || activeSessionRef.current !== targetSessionId) return;
        saved = true;
        const candidate = response as Partial<Policy> | null;
        if (candidate && typeof candidate === "object" && typeof candidate.enabled === "boolean"
          && (typeof candidate.remaining_seconds === "number" || candidate.remaining_seconds === null)
          && (typeof candidate.remaining_count === "number" || candidate.remaining_count === null)
          && Array.isArray(candidate.excluded_categories)
          && (typeof pinnedPolicy?.manager_decide !== "boolean" || typeof candidate.manager_decide === "boolean")) {
          applyPolicy(candidate as Policy);
        } else {
          // A successful write without a policy body does not establish current remaining limits.
          setPolicy({ ...pinnedPolicy!, enabled: method === "PUT", remaining_seconds: 0, remaining_count: 0,
            unlimited: false, unlimited_time: false, expires_at: null });
          setClock({ now: 0, expires: 0 });
          if (method === "PUT") setDraft(activeDraft);
          setStatusUncertain(true);
        }
      }
      attempted = "GET";
      const next = await chatApi<Policy>(path, { cache: "no-store", signal });
      if (epoch.current !== requestEpoch || activeSessionRef.current !== targetSessionId) return;
      applyPolicy(next);
      if (typeof next.manager_decide === "boolean") {
        try {
          const [session, workspaces] = await Promise.all([
            chatApi<{ workspace_id: string }>(`/chat/sessions/${encodeURIComponent(targetSessionId)}`, { cache: "no-store", signal }),
            chatApi<{ id: string; project_key?: string | null; name?: string; display_name?: string }[]>("/chat/workspaces", { cache: "no-store", signal }),
          ]);
          if (epoch.current !== requestEpoch || activeSessionRef.current !== targetSessionId) return;
          const workspace = workspaces.find(item => item.id === session.workspace_id);
          const eligible = workspace?.project_key?.trim().toUpperCase() === "CEO"
            && [workspace.name?.trim(), workspace.display_name?.trim()].includes("[CEO] 통합지시");
          setManagerWorkspaceSession(eligible ? targetSessionId : null);
        } catch {
          if (epoch.current !== requestEpoch || activeSessionRef.current !== targetSessionId) return;
          setManagerWorkspaceSession(null);
        }
      } else setManagerWorkspaceSession(null);
      if (method !== "GET") onSaved?.();
    } catch (error) {
      if (epoch.current !== requestEpoch || activeSessionRef.current !== targetSessionId) return;
      if (saved) {
        setFailure({ method: "GET", message: method === "PUT"
          ? "설정은 저장했습니다. 최신 상태를 다시 불러오지 못했습니다."
          : "자동승인을 해제했습니다. 최신 상태를 다시 불러오지 못했습니다.", retry: true });
        onSaved?.();
        return;
      }
      const status = error instanceof ChatApiError ? error.status : undefined;
      if (status === 409 && attempted !== "GET") {
        setPolicy(null);
        setDraft(INITIAL_DRAFT);
        setClock({ now: 0, expires: 0 });
        setFailure({ method: "GET", message: "정책이 변경되었습니다(409). 최신 설정을 다시 불러와 확인해 주세요.", retry: true });
        if (onConflict) {
          onConflict();
          return;
        }
        try {
          const latest = await chatApi<Policy>(path, { cache: "no-store", signal });
          if (epoch.current !== requestEpoch || signal.aborted || activeSessionRef.current !== targetSessionId) return;
          applyPolicy(latest);
          setFailure({ method: attempted, message: "정책이 변경되었습니다(409). 최신 설정을 확인해 주세요.", retry: false });
        } catch {
          // Keep the editor locked until a GET succeeds.
        }
        return;
      }
      if (attempted === "PUT" && pinnedPolicy) setDraft(prev => ({ ...prev, managerDecide: pinnedPolicy.manager_decide === true }));
      if (status === 403 && attempted !== "GET") {
        setPermissionNotice(attempted === "PUT"
          ? "대표님 계정으로 로그인해야 켤 수 있습니다. 로그인한 뒤 항목을 다시 선택하고 저장해 주세요."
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
      const message = (method === "GET" && activeFailure?.method === "GET" ? activeFailure.message : undefined) || detail || (attempted === "PUT"
        ? "자동승인 설정을 저장하지 못했습니다."
        : attempted === "DELETE" ? "자동승인을 해제하지 못했습니다." : "자동승인 상태를 불러오지 못했습니다.");
      const managerChanged = attempted === "PUT" && activeDraft.managerDecide !== (pinnedPolicy?.manager_decide === true);
      setFailure({ method: attempted, message: managerChanged ? `${message} 이전 상태로 복원했습니다. 항목을 다시 선택하고 저장해 주세요.` : message, retry: !managerChanged && (method === "GET" && activeFailure?.retry === true || status === undefined || status >= 500) });
    } finally {
      if (epoch.current === requestEpoch) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  const canEdit = !!activePolicy && !activeBusy && !activePermissionNotice && activeFailure?.method !== "GET";

  return {
    templateHintId,
    busy: activeBusy,
    permissionNotice: activePermissionNotice,
    failure: activeFailure,
    policy: activePolicy,
    statusUncertain: sameSession && statusUncertain,
    draft: activeDraft,
    setDraft,
    seconds,
    enabled,
    supportsSelection,
    supportsAllowAny,
    showManagerDecide,
    manualCategories,
    needsLimits,
    categories,
    allSelected,
    selectedCount,
    canEdit,
    categoryLabel,
    run,
    isOtherSession,
    targetDisplay,
  };
}

function renderPolicyEditor(state: ReturnType<typeof useSessionAutoApprovePolicy>) {
  const {
    templateHintId,
    busy,
    permissionNotice,
    failure,
    policy,
    statusUncertain,
    draft,
    setDraft,
    seconds,
    enabled,
    supportsSelection,
    supportsAllowAny,
    showManagerDecide,
    manualCategories,
    needsLimits,
    categories,
    allSelected,
    selectedCount,
    canEdit,
    categoryLabel,
    run,
    isOtherSession,
    targetDisplay,
  } = state;

  return (
    <>
      {isOtherSession && (
        <div role="note" style={{ padding: 8, borderRadius: 6, border: "1px solid var(--ct-border)", fontSize: 13 }}>
          <strong>대상 세션: {targetDisplay}</strong>
          <div>현재 대화로 이동하지 않고 이 세션의 자동승인 설정만 편집합니다. 순찰과 자동승인 내역은 현재 대화 기준이며 여기에는 표시되지 않습니다.</div>
          <div>{SINGLE_SESSION_RETROACTIVE_NOTICE}</div>
        </div>
      )}
      {policy && statusUncertain && <div role="status">최신 자동승인 상태 확인 필요</div>}
      {policy && !statusUncertain && <div role="status">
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
          {isHighRiskCategory(key, policy?.selectable_categories) && draft.allowed.includes(key) && <span style={{ color: "var(--ct-warning)", border: "1px solid var(--ct-warning)", borderRadius: 5, padding: "1px 4px" }}>주의</span>}
        </label>)}
      </fieldset>}
      {showManagerDecide && <div>
        <label style={checkLabel}>
          <input type="checkbox" checked={draft.managerDecide} disabled={!canEdit} onChange={event => {
            const checked = event.target.checked;
            setDraft(prev => ({ ...prev, managerDecide: checked }));
          }} />
          담당 세션 승인 카드 대리 결정
        </label>
        <p>이 세션이 담당 세션의 승인 카드를 대신 결정합니다. GO100·KIS, 실매매, 운영 배포, 자격증명, 결제는 제외됩니다.</p>
      </div>}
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
      {needsLimits && <p role="alert">고위험 항목, 전부 자동승인과 항상 수동 항목은 시간·건수 상한이 있어야 켤 수 있습니다. 담당 세션 대리 결정에도 시간·건수 상한이 필요합니다.</p>}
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
        <button type="button" style={control} disabled={!canEdit || !policy?.enabled} onClick={() => void run("DELETE")}>즉시 해제</button>
      </div>
    </>
  );
}

export function SessionAutoApproveEditor({
  sessionId,
  sessionLabel,
  isOtherSession = true,
  active = true,
  onSaved,
  onConflict,
  isValid,
}: {
  sessionId: string;
  sessionLabel?: string;
  isOtherSession?: boolean;
  active?: boolean;
  onSaved?: () => void;
  onConflict?: () => void;
  isValid?: () => boolean;
}) {
  const state = useSessionAutoApprovePolicy({ sessionId, sessionLabel, isOtherSession, active, onSaved, onConflict, isValid });
  useEffect(() => {
    void state.run("GET");
    // Load the selected session's policy whenever sessionId changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  return <div style={{ display: "grid", gap: 12 }}>{renderPolicyEditor(state)}</div>;
}

export default function SessionAutoApproveCard({ sessionId, onOpenHistory, openSignal = 0 }: {
  sessionId: string;
  onOpenHistory?: () => void;
  openSignal?: number;
}) {
  const headingId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const lastOpenSignal = useRef(openSignal);
  const patrolEpoch = useRef(0);
  const patrolRequest = useRef<AbortController | null>(null);
  const activeCardSessionRef = useRef(sessionId);
  activeCardSessionRef.current = sessionId;
  const lastPatrolSessionId = useRef(sessionId);
  const prevCardSessionId = useRef(sessionId);
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<DialogTab>("current");
  const [managerRefreshSignal, setManagerRefreshSignal] = useState(0);
  const [delegationRefreshSignal, setDelegationRefreshSignal] = useState(0);
  const [patrolSessionId, setPatrolSessionId] = useState(sessionId);
  const [patrol, setPatrol] = useState<WorkPatrol | null>(null);
  const [patrolBusy, setPatrolBusy] = useState(false);
  const [patrolError, setPatrolError] = useState<string | null>(null);
  const patrolPath = `/chat/sessions/${encodeURIComponent(sessionId)}/work-patrol`;

  const policyState = useSessionAutoApprovePolicy({
    sessionId,
    isOtherSession: false,
    active: open && activeTab === "current",
  });

  useLayoutEffect(() => {
    if (lastPatrolSessionId.current !== sessionId) {
      lastPatrolSessionId.current = sessionId;
      setPatrolSessionId(sessionId);
      setPatrol(null);
      setPatrolBusy(false);
      setPatrolError(null);
    }
    return () => {
      patrolEpoch.current += 1;
      patrolRequest.current?.abort();
      patrolRequest.current = null;
    };
  }, [sessionId]);

  const samePatrolSession = patrolSessionId === sessionId;
  const activePatrol = samePatrolSession ? patrol : null;
  const activePatrolBusy = samePatrolSession ? patrolBusy : false;
  const activePatrolError = samePatrolSession ? patrolError : null;

  async function runPatrol(nextEnabled?: boolean) {
    if (patrolRequest.current || (nextEnabled !== undefined && !activePatrol)) return;
    const targetSessionId = sessionId;
    const reqEpoch = ++patrolEpoch.current;
    const controller = new AbortController();
    patrolRequest.current = controller;
    const previous = activePatrol;
    setPatrolSessionId(targetSessionId);
    setPatrolBusy(true);
    setPatrolError(null);
    if (nextEnabled !== undefined && previous) setPatrol({ ...previous, enabled: nextEnabled });
    try {
      const next = await chatApi<WorkPatrol>(patrolPath, nextEnabled === undefined
        ? { cache: "no-store", signal: controller.signal }
        : { method: "PUT", body: JSON.stringify({ enabled: nextEnabled }), signal: controller.signal });
      if (patrolEpoch.current === reqEpoch && activeCardSessionRef.current === targetSessionId && !controller.signal.aborted) {
        setPatrolSessionId(targetSessionId);
        setPatrol(next);
      }
    } catch {
      if (patrolEpoch.current === reqEpoch && activeCardSessionRef.current === targetSessionId && !controller.signal.aborted) {
        if (previous) setPatrol(previous);
        setPatrolError(nextEnabled === undefined ? "순찰 상태를 불러오지 못했습니다." : "순찰 설정을 저장하지 못했습니다.");
      }
    } finally {
      if (patrolEpoch.current === reqEpoch && patrolRequest.current === controller) {
        patrolRequest.current = null;
        setPatrolBusy(false);
      }
    }
  }

  useEffect(() => {
    if (prevCardSessionId.current === sessionId) return;
    prevCardSessionId.current = sessionId;
    if (!open) return;
    void policyState.run("GET");
    void runPatrol();
  // Re-fetch current session policy & patrol when sessionId switches while dialog is open.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, open]);

  function openDialog() {
    dialog.current?.showModal();
    setOpen(true);
    setManagerRefreshSignal(prev => prev + 1);
    setDelegationRefreshSignal(prev => prev + 1);
    void policyState.run("GET");
    void runPatrol();
  }

  useEffect(() => {
    if (lastOpenSignal.current === openSignal) return;
    lastOpenSignal.current = openSignal;
    if (!dialog.current || dialog.current.open) return;
    openDialog();
  // The signal represents an explicit request to open the current session's dialog.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openSignal]);

  return <>
    <button type="button" aria-haspopup="dialog" style={control} onClick={openDialog}>자동승인</button>
    <dialog ref={dialog} aria-labelledby={headingId} onClose={() => setOpen(false)} style={{
      position: "fixed", inset: 0, margin: "auto", boxSizing: "border-box",
      width: activeTab === "current" ? "min(520px, calc(100% - 24px))" : "min(900px, calc(100% - 24px))",
      maxHeight: "calc(100dvh - 24px)", overflow: "auto",
      borderRadius: 12, border: "1px solid var(--ct-border)", padding: 16,
      background: "var(--ct-card)", color: "var(--ct-text)", overflowWrap: "anywhere",
    }}>
      <section aria-labelledby={headingId} style={{ display: "grid", gap: 12, fontSize: 14 }}>
        <div style={{ ...row, justifyContent: "space-between" }}>
          <h2 id={headingId} style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>자동승인</h2>
          <button type="button" style={control} onClick={() => dialog.current?.close()}>닫기</button>
        </div>
        <div role="tablist" aria-label="자동승인 설정 탭" style={row}>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "current"}
            style={{
              ...control,
              fontWeight: activeTab === "current" ? 700 : 400,
              borderColor: activeTab === "current" ? "var(--ct-accent, var(--ct-text))" : "var(--ct-border)",
            }}
            onClick={() => {
              if (activeTab !== "current") {
                setActiveTab("current");
                void policyState.run("GET");
              }
            }}
          >
            현재 세션
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "all"}
            style={{
              ...control,
              fontWeight: activeTab === "all" ? 700 : 400,
              borderColor: activeTab === "all" ? "var(--ct-accent, var(--ct-text))" : "var(--ct-border)",
            }}
            onClick={() => {
              if (activeTab !== "all") {
                setActiveTab("all");
                setManagerRefreshSignal(prev => prev + 1);
              }
            }}
          >
            세션별 설정
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "delegations"}
            style={{
              ...control,
              fontWeight: activeTab === "delegations" ? 700 : 400,
              borderColor: activeTab === "delegations" ? "var(--ct-accent, var(--ct-text))" : "var(--ct-border)",
            }}
            onClick={() => {
              if (activeTab !== "delegations") {
                setActiveTab("delegations");
                setDelegationRefreshSignal(prev => prev + 1);
              }
            }}
          >
            조건부 사전 위임
          </button>
        </div>

        {activeTab === "current" ? (
          <div role="tabpanel" aria-label="현재 세션 자동승인" style={{ display: "grid", gap: 12 }}>
            <section aria-label="스스로 일 찾아서 진행">
              <label style={checkLabel}>
                <input type="checkbox" role="switch" checked={activePatrol?.enabled ?? false} disabled={!activePatrol || activePatrolBusy}
                  onChange={event => void runPatrol(event.target.checked)} />
                <strong>스스로 일 찾아서 진행</strong>
              </label>
              <p>켜면 15분마다 이 세션의 멈춘 일(밀린 승인·러너·TODO)을 찾아 이어서 처리하도록 깨웁니다. 배포·승인은 하지 않습니다.</p>
              {activePatrol?.global_enabled === false && <p>전체 감지기가 꺼져 있어 지금은 동작하지 않습니다</p>}
              {activePatrol?.last_patrol_at && Number.isFinite(Date.parse(activePatrol.last_patrol_at)) && <p>마지막 순찰 <time dateTime={activePatrol.last_patrol_at}>{new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(activePatrol.last_patrol_at)).replace(",", "")} KST</time></p>}
              {activePatrolError && <div role="alert">{activePatrolError}{!activePatrol && <button type="button" style={control} disabled={activePatrolBusy} onClick={() => void runPatrol()}>순찰 다시 시도</button>}</div>}
            </section>
            {renderPolicyEditor(policyState)}
            {onOpenHistory && <div style={row}>
              <button type="button" style={control} onClick={() => {
                dialog.current?.close();
                onOpenHistory();
              }}>자동승인 내역 보기</button>
            </div>}
          </div>
        ) : activeTab === "all" ? (
          <div role="tabpanel" aria-label="세션별 설정">
            <SessionAutoApproveManager
              currentSessionId={sessionId}
              open={open}
              refreshSignal={managerRefreshSignal}
              onCurrentSessionChanged={() => void policyState.run("GET")}
              onOpenDelegationTab={() => {
                setActiveTab("delegations");
                setDelegationRefreshSignal(prev => prev + 1);
              }}
            />
          </div>
        ) : (
          <div role="tabpanel" aria-label="조건부 사전 위임">
            <ApprovalDelegationSettings
              currentSessionId={sessionId}
              open={open}
              refreshSignal={delegationRefreshSignal}
            />
          </div>
        )}
      </section>
    </dialog>
  </>;
}
