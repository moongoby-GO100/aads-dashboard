"use client";

import { useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { chatApi, ChatApiError } from "@/app/chat/api";
import { CANONICAL_NAV_PROJECTS } from "@/lib/canonicalProjects";
import { formatKst } from "./SessionAutoApproveCard";
import { parseApiDetail, type AutoApprovePolicyListResponse, type SessionAutoApproveSummary } from "./SessionAutoApproveManager";

export const DELEGATION_ACTIONS = [
  "continue_goal",
  "auto_rework",
  "approve_push",
  "change_policy",
  "deploy",
  "rotate_secret",
  "extra_retry",
  "model_fallback",
  "rollback",
] as const;

export type DelegationAction = (typeof DELEGATION_ACTIONS)[number];

export const DELEGATION_ACTION_META: Record<DelegationAction, { label: string; description: string }> = {
  continue_goal: {
    label: "목표 다음 단계 재개 (continue_goal)",
    description: "지정된 세션·목표의 다음 업무 단계를 한도 내에서 이어서 진행합니다.",
  },
  auto_rework: {
    label: "검증 실패 자동 재작업 (auto_rework)",
    description: "검수 반려 또는 검증 실패 시 재시도·비용 한도 내에서 자동 재작업을 제출합니다.",
  },
  approve_push: {
    label: "검수 통과 푸시 승인 (approve_push)",
    description: "후보 커밋·diff 결속 검증이 연결된 경로에서만 푸시 전용 후속 실행을 허용합니다.",
  },
  change_policy: {
    label: "자동승인 정책 변경 (change_policy)",
    description: "자동승인 정책 변경은 사전 위임할 수 없습니다.",
  },
  deploy: {
    label: "서비스 배포 (deploy)",
    description: "지정한 대상 서비스(service)에 한해 배포를 수행합니다.",
  },
  rotate_secret: {
    label: "승인된 비밀값 교체 (rotate_secret)",
    description: "이미 건별로 승인된 비밀 변경 참조(secret_change_id)에 한해 교체를 수행합니다.",
  },
  extra_retry: {
    label: "추가 재시도 부여 (extra_retry)",
    description: "재시도 상한(retry_limit)과 비용 한도 내에서 추가 재시도를 허용합니다.",
  },
  model_fallback: {
    label: "대체 모델 폴백 (model_fallback)",
    description: "한도 소진·오류 시 미리 지정한 허용 모델 목록(models) 내에서만 대체 호출합니다.",
  },
  rollback: {
    label: "직전 정상 버전 롤백 (rollback)",
    description: "지정한 대상 서비스(service)의 직전 정상 릴리스로 복구합니다.",
  },
};

export const DURATION_PRESET_HOURS = [1, 4, 8, 24, 72, 168] as const;
export const MAX_DELEGATION_HOURS = 90 * 24;
export const MAX_DELEGATION_COUNT = 1000;
export const MAX_RETRY_LIMIT = 10;
export const MAX_COST_LIMIT_USD = 1000;
export const MAX_SESSION_TARGETS = 100;
const MAX_MODELS = 20;

export const FALLBACK_MODEL_PRESETS = [
  "claude-sonnet-4-5",
  "gpt-5.2",
  "gemini-2.5-pro",
] as const;

export type ApprovedSecretChangeRef = {
  id: string;
  label?: string;
  project?: string;
  service?: string | null;
};

export type DelegationGrant = {
  id?: string;
  project: string;
  session_ids: string[];
  goal_id: string | null;
  actions: string[];
  service: string | null;
  secret_change_id: string | null;
  retry_limit: number;
  cost_limit_usd: number;
  models: string[];
  expires_at: string;
  max_count: number;
  used_count?: number;
  created_at?: string | null;
};

export type DelegationStateResponse = {
  paused: boolean;
  version: string;
  items: DelegationGrant[];
  connected_actions?: string[];
  approved_secret_changes?: ApprovedSecretChangeRef[];
};

export type DelegationMutationAction = "grant" | "revoke" | "pause" | "resume";

export type DelegationMutationRequest = {
  expected_version: string;
  action: DelegationMutationAction;
  grant?: DelegationGrant;
  id?: string;
};

type DelegationError = {
  kind: "permission" | "unsupported" | "conflict" | "validation" | "network";
  message: string;
  retry: boolean;
};

const PROJECT_KEY_RE = /^[A-Z0-9][A-Z0-9_-]{0,63}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SERVICE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const MODEL_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/;
const WILDCARD_RE = /^(?:all|any|\*)$/i;
const RAW_SECRET_LIKE_RE = /^(?:sk-|ghp_|gho_|xox[baprs]-|AIza|Bearer\s|-----BEGIN)/i;

const control: CSSProperties = {
  minHeight: 44,
  minWidth: 44,
  padding: "6px 10px",
  borderRadius: 6,
  border: "1px solid var(--ct-border)",
  background: "var(--ct-hover)",
  color: "var(--ct-text)",
  font: "inherit",
  whiteSpace: "normal",
  maxWidth: "100%",
};
const row: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" };
const checkLabel: CSSProperties = { display: "flex", gap: 8, alignItems: "center", minHeight: 44 };
const badge: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  padding: "2px 6px",
  borderRadius: 5,
  fontSize: 12,
  border: "1px solid var(--ct-border)",
};
const warningBadge: CSSProperties = {
  ...badge,
  color: "var(--ct-warning)",
  borderColor: "var(--ct-warning)",
};

function isValidDelegationAction(value: string): value is DelegationAction {
  return (DELEGATION_ACTIONS as readonly string[]).includes(value);
}

function isDelegationState(value: DelegationStateResponse | null): value is DelegationStateResponse {
  const strings = (items: unknown) => Array.isArray(items) && items.every(item => typeof item === "string");
  return !!value && typeof value.paused === "boolean"
    && typeof value.version === "string" && value.version.trim().length > 0
    && Array.isArray(value.items) && value.items.every(item =>
      item && typeof item.project === "string" && (item.id === undefined || typeof item.id === "string")
      && strings(item.actions) && strings(item.session_ids) && strings(item.models)
      && typeof item.expires_at === "string" && Number.isFinite(Date.parse(item.expires_at))
      && (item.used_count === undefined || Number.isInteger(item.used_count))
      && Number.isInteger(item.max_count)
      && Number.isFinite(item.cost_limit_usd) && Number.isInteger(item.retry_limit)
      && [item.goal_id, item.service, item.secret_change_id].every(field => field === null || typeof field === "string"));
}

// The approval list is optional for other actions. Only offer verified, project-bound references.
function approvedRefsForProject(refs: readonly ApprovedSecretChangeRef[] | undefined, project: string) {
  if (!Array.isArray(refs) || !refs.every(ref =>
    ref && typeof ref.id === "string" && UUID_RE.test(ref.id)
    && typeof ref.project === "string" && PROJECT_KEY_RE.test(ref.project.toUpperCase())
    && (ref.label === undefined || typeof ref.label === "string")
    && (ref.service == null || (typeof ref.service === "string" && SERVICE_ID_RE.test(ref.service)
      && !WILDCARD_RE.test(ref.service) && !RAW_SECRET_LIKE_RE.test(ref.service)))
  )) return [];
  if (new Set(refs.map(ref => ref.id.toLowerCase())).size !== refs.length) return [];
  return refs.filter(ref => ref.project?.toUpperCase() === project);
}

function connectedExecutors(actions: readonly string[] | undefined): DelegationAction[] {
  if (!Array.isArray(actions)) return [];
  if (!actions.every(isValidDelegationAction) || new Set(actions).size !== actions.length) return [];
  return actions.filter(action => action !== "change_policy");
}

export function resolveConnectedActions(state: DelegationStateResponse | null): DelegationAction[] {
  return isDelegationState(state) ? connectedExecutors(state.connected_actions) : [];
}

function classifyDelegationError(error: unknown, context: "load" | "mutate"): DelegationError {
  const status = error instanceof ChatApiError ? error.status : undefined;
  if (status === 401 || status === 403) {
    return {
      kind: "permission",
      message: context === "load"
        ? "대표님 계정으로 로그인해야 조건부 사전 위임 목록을 조회할 수 있습니다."
        : "대표님 계정으로 로그인해야 조건부 사전 위임을 저장·철회·긴급 중지할 수 있습니다.",
      retry: false,
    };
  }
  if (status === 404 || status === 405 || status === 501) {
    return {
      kind: "unsupported",
      message: "조건부 사전 위임 API가 아직 서버에 배포되지 않았습니다.",
      retry: false,
    };
  }
  if (status === 409) {
    return {
      kind: "conflict",
      message: "사전 위임 버전이 변경되어 충돌(409)이 발생했습니다. 최신 목록을 확인 후 다시 진행해 주세요.",
      retry: false,
    };
  }
  if (status === 422) {
    return {
      kind: "validation",
      message: parseApiDetail(error) || "사전 위임 입력값 검증에 실패했습니다(422).",
      retry: false,
    };
  }
  const isOffline = error instanceof TypeError || (typeof navigator !== "undefined" && navigator.onLine === false);
  return {
    kind: "network",
    message: context === "load"
      ? (isOffline ? "네트워크 연결(오프라인)을 확인한 뒤 조건부 사전 위임 상태를 다시 불러와 주세요." : "조건부 사전 위임 상태를 불러오지 못했습니다.")
      : (isOffline ? "네트워크 연결(오프라인) 오류로 사전 위임 요청을 처리하지 못했습니다." : "조건부 사전 위임 요청을 처리하지 못했습니다."),
    retry: status === undefined || status >= 500,
  };
}

export type DelegationDraftInput = {
  project: string;
  sessionIds: string[];
  goalId: string;
  actions: DelegationAction[];
  service: string;
  secretChangeId: string;
  retryLimitRaw: string;
  costLimitRaw: string;
  models: string[];
  durationMode: "preset" | "custom";
  durationHours: number;
  customExpiresAt: string;
  maxCountRaw: string;
};

export function validateAndBuildGrant(
  draft: DelegationDraftInput,
  options: {
    connectedActions: readonly DelegationAction[];
    approvedSecretChanges?: readonly ApprovedSecretChangeRef[];
    nowMs?: number;
    pinnedExpiresAt?: string | null;
  },
): { errors: string[]; grant: DelegationGrant | null } {
  const errors: string[] = [];
  const nowMs = options.nowMs ?? Date.now();
  const connectedSet = new Set(connectedExecutors(options.connectedActions));

  const project = draft.project.trim().toUpperCase();
  if (!project || !PROJECT_KEY_RE.test(project) || project === "TERM" || project === "TEST") {
    errors.push("유효한 일반 업무 프로젝트(TERM·TEST 제외)를 선택해 주세요.");
  }

  const sessionIds = draft.sessionIds.map(id => id.trim());
  if (sessionIds.length < 1 || sessionIds.length > MAX_SESSION_TARGETS) {
    errors.push(`대상 한정 필수: 세션을 1~${MAX_SESSION_TARGETS}개 지정해 주세요.`);
  }
  if (sessionIds.some(id => !UUID_RE.test(id))) {
    errors.push("세션 ID는 UUID 형식이어야 합니다.");
  }
  if (new Set(sessionIds.map(id => id.toLowerCase())).size !== sessionIds.length) {
    errors.push("중복된 세션 ID를 제거해 주세요.");
  }

  const trimmedGoal = draft.goalId.trim();
  const goalId = trimmedGoal.length > 0 ? trimmedGoal : null;
  if (goalId !== null && !UUID_RE.test(goalId)) {
    errors.push("목표 ID(goal_id)는 UUID 형식이어야 합니다.");
  }

  const actions: DelegationAction[] = [];
  const seenActions = new Set<string>();
  for (const act of draft.actions) {
    if (!isValidDelegationAction(act)) {
      errors.push(`알 수 없는 권한 항목입니다: ${String(act)}`);
      continue;
    }
    if (!connectedSet.has(act)) {
      errors.push(`아직 실행 경로가 연결되지 않은 권한은 위임할 수 없습니다: ${act}`);
      continue;
    }
    if (!seenActions.has(act)) {
      seenActions.add(act);
      actions.push(act);
    }
  }
  if (actions.length === 0) {
    errors.push("최소 1개 이상의 실제 연결된 위임 권한을 선택해 주세요.");
  }

  // Duration / expires_at (finite future timestamp required; unlimited forbidden)
  let expiresAtIso = "";
  if (options.pinnedExpiresAt != null) {
    const pinnedMs = Date.parse(options.pinnedExpiresAt);
    if (!Number.isFinite(pinnedMs) || pinnedMs <= nowMs) {
      errors.push("위임 만료 시각은 현재 시각 이후여야 합니다(무기한 금지).");
    } else if (pinnedMs > nowMs + MAX_DELEGATION_HOURS * 3_600_000) {
      errors.push(`위임 기간은 최대 ${MAX_DELEGATION_HOURS}시간(90일)을 초과할 수 없습니다.`);
    } else {
      expiresAtIso = new Date(pinnedMs).toISOString();
    }
  } else if (draft.durationMode === "preset") {
    if (!Number.isInteger(draft.durationHours) || draft.durationHours < 1 || draft.durationHours > MAX_DELEGATION_HOURS) {
      errors.push(`위임 기간은 1~${MAX_DELEGATION_HOURS}시간 범위여야 합니다.`);
    } else {
      expiresAtIso = new Date(nowMs + draft.durationHours * 3_600_000).toISOString();
    }
  } else {
    const rawCustom = draft.customExpiresAt.trim();
    const parsedMs = rawCustom ? Date.parse(rawCustom) : NaN;
    if (!Number.isFinite(parsedMs) || parsedMs <= nowMs) {
      errors.push("직접 입력한 만료 시각은 현재 시각 이후여야 합니다(무기한 금지).");
    } else if (parsedMs > nowMs + MAX_DELEGATION_HOURS * 3_600_000) {
      errors.push(`위임 기간은 최대 ${MAX_DELEGATION_HOURS}시간(90일) 이내로 한정해야 합니다.`);
    } else {
      expiresAtIso = new Date(parsedMs).toISOString();
    }
  }

  // max_count (finite positive integer required; unlimited forbidden)
  const trimmedMaxCount = draft.maxCountRaw.trim();
  const maxCount = /^\d+$/.test(trimmedMaxCount) ? Number(trimmedMaxCount) : NaN;
  if (!Number.isInteger(maxCount) || maxCount < 1 || maxCount > MAX_DELEGATION_COUNT) {
    errors.push(`최대 허용 횟수(max_count)는 1~${MAX_DELEGATION_COUNT} 사이의 정수여야 합니다(무제한 금지).`);
  }

  // retry_limit
  const needsRetry = actions.includes("auto_rework") || actions.includes("extra_retry");
  const trimmedRetry = draft.retryLimitRaw.trim();
  const retryLimit = /^\d+$/.test(trimmedRetry) ? Number(trimmedRetry) : NaN;
  if (!Number.isInteger(retryLimit) || retryLimit < 0 || retryLimit > MAX_RETRY_LIMIT) {
    errors.push(`재시도 상한(retry_limit)은 0~${MAX_RETRY_LIMIT} 사이의 정수여야 합니다.`);
  } else if (needsRetry && retryLimit < 1) {
    errors.push("자동 재작업(auto_rework) 또는 추가 재시도(extra_retry) 위임 시 재시도 상한은 1회 이상이어야 합니다.");
  }

  // cost_limit_usd
  const trimmedCost = draft.costLimitRaw.trim();
  const costLimitUsd = /^\d+(?:\.\d{1,4})?$/.test(trimmedCost) ? Number(trimmedCost) : NaN;
  if (!Number.isFinite(costLimitUsd) || costLimitUsd < 0 || costLimitUsd > MAX_COST_LIMIT_USD) {
    errors.push(`비용 상한(cost_limit_usd)은 $0~$${MAX_COST_LIMIT_USD} 범위에서 소수점 넷째 자리까지 입력해 주세요.`);
  }

  // service (required for deploy / rollback)
  const needsService = requiresService(actions);
  const trimmedService = draft.service.trim();
  let service: string | null = needsService ? trimmedService : null;
  if (needsService && !service) {
    errors.push("배포(deploy) 또는 롤백(rollback) 위임 시 대상 서비스(service)를 반드시 지정해야 합니다.");
  } else if (service !== null && (!SERVICE_ID_RE.test(service) || WILDCARD_RE.test(service) || RAW_SECRET_LIKE_RE.test(service))) {
    errors.push("대상 서비스(service) 이름 형식이 올바르지 않습니다.");
  }

  // secret_change_id (ONLY allowed for rotate_secret, and ONLY pre-approved secret change reference IDs)
  const needsSecretRef = actions.includes("rotate_secret");
  const trimmedSecretRef = draft.secretChangeId.trim();
  const secretChangeId = needsSecretRef ? (trimmedSecretRef.length > 0 ? trimmedSecretRef : null) : null;
  if (needsSecretRef) {
    if (secretChangeId === null) {
      errors.push("비밀값 교체(rotate_secret) 위임 시 이미 건별로 승인된 비밀 변경 참조(secret_change_id)가 필수입니다.");
    } else if (RAW_SECRET_LIKE_RE.test(secretChangeId)) {
      errors.push("원시 비밀값·토큰은 입력할 수 없습니다. 이미 건별 승인된 비밀 변경 참조 ID만 지정하세요.");
    } else if (!UUID_RE.test(secretChangeId)) {
      errors.push("승인된 비밀 변경 참조(secret_change_id)는 UUID 형식이어야 합니다.");
    } else {
      const matched = approvedRefsForProject(options.approvedSecretChanges, project).find(
        ref => ref.id === secretChangeId && (!needsService || ref.service === service),
      );
      if (!matched) {
        errors.push("선택한 프로젝트에서 이미 건별로 승인된 비밀 변경 참조(secret_change_id)만 선택할 수 있습니다.");
      } else if (!needsService) {
        service = matched.service ?? null;
      }
    }
  }

  // models (required for model_fallback)
  const needsModels = actions.includes("model_fallback");
  const models = draft.models.map(model => model.trim());
  if (models.length > MAX_MODELS || new Set(models).size !== models.length) {
    errors.push(`모델은 중복 없이 최대 ${MAX_MODELS}개까지 지정할 수 있습니다.`);
  }
  if (models.some(model => !MODEL_ID_RE.test(model) || WILDCARD_RE.test(model) || RAW_SECRET_LIKE_RE.test(model))) {
    errors.push("유효하지 않은 모델 식별자가 있습니다.");
  }
  if (needsModels && models.length === 0) {
    errors.push("대체 모델 폴백(model_fallback) 위임 시 허용할 대체 모델을 최소 1개 이상 지정해야 합니다.");
  }

  if (errors.length > 0 || !expiresAtIso) {
    return { errors, grant: null };
  }

  return {
    errors: [],
    grant: {
      project,
      session_ids: sessionIds,
      goal_id: goalId,
      actions,
      service,
      secret_change_id: secretChangeId,
      retry_limit: retryLimit,
      cost_limit_usd: costLimitUsd,
      models,
      expires_at: expiresAtIso,
      max_count: maxCount,
    },
  };
}

function requiresService(actions: readonly DelegationAction[]) {
  return actions.includes("deploy") || actions.includes("rollback");
}

function shortId(id: string): string {
  return id.length > 14 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id;
}

function initialDraft(project: string, sessionIds: string[]): DelegationDraftInput {
  return {
    project,
    sessionIds,
    goalId: "",
    actions: [],
    service: "",
    secretChangeId: "",
    retryLimitRaw: "2",
    costLimitRaw: "5",
    models: [],
    durationMode: "preset",
    durationHours: 8,
    customExpiresAt: "",
    maxCountRaw: "5",
  };
}

export default function ApprovalDelegationSettings({
  currentSessionId,
  currentProjectKey,
  open = true,
  refreshSignal = 0,
}: {
  currentSessionId: string;
  currentProjectKey?: string;
  open?: boolean;
  refreshSignal?: number;
}) {
  const projectSelectId = useId();
  const sessionSearchId = useId();
  const manualSessionId = useId();
  const goalInputId = useId();
  const durationSelectId = useId();
  const customExpiresId = useId();
  const maxCountId = useId();
  const retryLimitId = useId();
  const costLimitId = useId();
  const serviceInputId = useId();
  const secretRefInputId = useId();
  const customModelInputId = useId();

  const epoch = useRef(0);
  const loadController = useRef<AbortController | null>(null);
  const mutateController = useRef<AbortController | null>(null);
  const sessionsController = useRef<AbortController | null>(null);
  const generationRef = useRef(0);
  const generation = generationRef.current;
  const isOpenRef = useRef(open);
  isOpenRef.current = open;

  const projectKey = currentProjectKey?.trim().toUpperCase();
  const initialProject = projectKey && PROJECT_KEY_RE.test(projectKey)
    && projectKey !== "TERM" && projectKey !== "TEST"
    ? projectKey
    : "AADS";
  const scopeRef = useRef({ currentSessionId, currentProjectKey, project: initialProject });
  const inferProject = useRef(!currentProjectKey);

  const [delegationState, setDelegationState] = useState<DelegationStateResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState<DelegationError | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [workSessions, setWorkSessions] = useState<SessionAutoApproveSummary[]>([]);
  const [sessionSearch, setSessionSearch] = useState("");
  const [manualSessionInput, setManualSessionInput] = useState("");
  const [customModelInput, setCustomModelInput] = useState("");

  const [draft, setDraft] = useState(initialDraft(initialProject, currentSessionId ? [currentSessionId] : []));

  // Explicit consent & inline confirmation states (immediately wiped on any field edit, refresh start, 409, or session switch)
  const [explicitConsent, setExplicitConsent] = useState(false);
  const [pinnedExpiresAt, setPinnedExpiresAt] = useState<string | null>(null);
  const [consentVersion, setConsentVersion] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [confirmResume, setConfirmResume] = useState(false);

  function invalidateConfirmations() {
    generationRef.current += 1;
    setExplicitConsent(false);
    setPinnedExpiresAt(null);
    setConsentVersion(null);
    setConfirmRevokeId(null);
    setConfirmResume(false);
  }

  function updateDraft(updater: (prev: DelegationDraftInput) => DelegationDraftInput) {
    setDraft(updater);
    invalidateConfirmations();
  }

  function resetDraft(project: string, sessionIds: string[]) {
    scopeRef.current.project = project;
    setSessionSearch("");
    setManualSessionInput("");
    setCustomModelInput("");
    updateDraft(() => initialDraft(project, sessionIds));
  }

  useLayoutEffect(() => () => {
    epoch.current += 1;
    loadController.current?.abort();
    loadController.current = null;
    mutateController.current?.abort();
    mutateController.current = null;
    sessionsController.current?.abort();
    sessionsController.current = null;
  }, []);

  async function loadWorkSessionsHelper() {
    sessionsController.current?.abort();
    const controller = new AbortController();
    sessionsController.current = controller;
    try {
      const collected: SessionAutoApproveSummary[] = [];
      const seen = new Set<string>();
      const seenCursors = new Set<string>();
      let cursor: string | null = null;
      let pages = 0;
      while (pages < 20) {
        const path: string = cursor
          ? `/chat/auto-approve-policies?scope=work&limit=100&after=${encodeURIComponent(cursor)}`
          : "/chat/auto-approve-policies?scope=work&limit=100";
        const res = await chatApi<AutoApprovePolicyListResponse>(path, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        pages += 1;
        if (!res || !Array.isArray(res.items)) break;
        for (const item of res.items) {
          if (!seen.has(item.session_id)) {
            seen.add(item.session_id);
            collected.push(item);
          }
        }
        const next = res.next_after ?? null;
        if (!next || seenCursors.has(next)) break;
        seenCursors.add(next);
        cursor = next;
      }
      if (!controller.signal.aborted) {
        setWorkSessions(collected);
        const currentFound = collected.find(s => s.session_id === currentSessionId);
        if (inferProject.current && currentFound?.project_key) {
          const normProj = currentFound.project_key.trim().toUpperCase();
          if (PROJECT_KEY_RE.test(normProj) && normProj !== "TERM" && normProj !== "TEST" && normProj !== scopeRef.current.project) {
            resetDraft(normProj, [currentSessionId]);
          }
        }
      }
    } catch {
      // Optional session-picker helper; never blocks delegation GET/POST if policies list endpoint is unavailable.
    } finally {
      if (sessionsController.current === controller) {
        sessionsController.current = null;
      }
    }
  }

  async function fetchDelegations(options?: { preserveNotice?: boolean }) {
    loadController.current?.abort();
    const requestEpoch = ++epoch.current;
    const controller = new AbortController();
    loadController.current = controller;
    // Immediately invalidate any open consent or confirmation dialog when refresh begins.
    invalidateConfirmations();
    setDelegationState(null);
    setLoading(true);
    if (!options?.preserveNotice) {
      setError(null);
      setStatusMessage(null);
    }

    try {
      const next = await chatApi<DelegationStateResponse>("/chat/auto-approve-delegations", {
        cache: "no-store",
        signal: controller.signal,
      });
      if (epoch.current !== requestEpoch || controller.signal.aborted) return;
      if (!isDelegationState(next)) {
        setError({ kind: "validation", message: "위임 상태 응답을 확인할 수 없습니다. 다시 조회해 주세요.", retry: true });
        return;
      }
      setDelegationState(next);
      const nextConnected = new Set(connectedExecutors(next.connected_actions));
      setDraft(prev => {
        const refs = approvedRefsForProject(next.approved_secret_changes, prev.project);
        const filteredActions = prev.actions.filter(act =>
          nextConnected.has(act) && (act !== "rotate_secret" || refs.length > 0));
        return {
          ...prev,
          actions: filteredActions,
          service: requiresService(filteredActions) ? prev.service : "",
          secretChangeId: filteredActions.includes("rotate_secret") && refs.some(ref => ref.id === prev.secretChangeId)
            ? prev.secretChangeId : "",
        };
      });
    } catch (err) {
      if (epoch.current !== requestEpoch || controller.signal.aborted) return;
      setError(classifyDelegationError(err, "load"));
    } finally {
      if (epoch.current === requestEpoch) {
        if (loadController.current === controller) loadController.current = null;
        setLoading(false);
      }
    }
  }

  useLayoutEffect(() => {
    const projectChanged = scopeRef.current.currentProjectKey !== currentProjectKey;
    const sessionChanged = scopeRef.current.currentSessionId !== currentSessionId;
    if (projectChanged || sessionChanged) {
      scopeRef.current = { currentSessionId, currentProjectKey, project: initialProject };
      inferProject.current = !currentProjectKey || !projectChanged;
      setWorkSessions([]);
      resetDraft(initialProject, currentSessionId ? [currentSessionId] : []);
    } else {
      invalidateConfirmations();
    }
    mutateController.current?.abort();
    mutateController.current = null;
    setMutating(false);
    if (!open) {
      setDelegationState(null);
      epoch.current += 1;
      loadController.current?.abort();
      loadController.current = null;
      sessionsController.current?.abort();
      sessionsController.current = null;
      setLoading(false);
      return;
    }
    void fetchDelegations();
    void loadWorkSessionsHelper();
    // Invalidate confirmations and reload on open, scope changes, or explicit refreshSignal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, currentSessionId, currentProjectKey, refreshSignal]);

  const connectedActions = open && !loading && !mutating ? resolveConnectedActions(delegationState) : [];
  const connectedSet = new Set<string>(connectedActions);
  const approvedRefs = approvedRefsForProject(delegationState?.approved_secret_changes, draft.project);
  const missingApprovals = connectedSet.has("rotate_secret") && approvedRefs.length === 0;

  // Project options: canonical projects + projects discovered from work sessions (excluding TERM/TEST)
  const projectSet = new Set<string>(CANONICAL_NAV_PROJECTS);
  projectSet.add(draft.project);
  for (const s of workSessions) {
    const key = (s.project_key ?? "").trim().toUpperCase();
    if (PROJECT_KEY_RE.test(key) && key !== "TERM" && key !== "TEST") {
      projectSet.add(key);
    }
  }
  const projectOptions = Array.from(projectSet);

  // Sessions matching selected project
  const projectSessions = workSessions.filter(
    s => (s.project_key ?? "").trim().toUpperCase() === draft.project,
  );
  const normalizedSearch = sessionSearch.trim().toLowerCase();
  const visibleProjectSessions = projectSessions.filter(s => {
    if (!normalizedSearch) return true;
    return `${s.title} ${s.workspace_name} ${s.project_key} ${s.session_id}`.toLowerCase().includes(normalizedSearch);
  });

  const validation = validateAndBuildGrant(draft, {
    connectedActions,
    approvedSecretChanges: delegationState?.approved_secret_changes,
    pinnedExpiresAt,
  });

  const consentMatchesCurrentVersion = Boolean(
    explicitConsent
    && delegationState
    && consentVersion === delegationState.version
    && validation.errors.length === 0
    && validation.grant !== null,
  );

  async function executeMutation(payload: DelegationMutationRequest, successNotice: string) {
    if (!delegationState || generationRef.current !== generation || mutating || mutateController.current) return;
    if (payload.expected_version !== delegationState.version) {
      invalidateConfirmations();
      return;
    }
    const controller = new AbortController();
    mutateController.current = controller;
    const mutationEpoch = ++epoch.current;
    invalidateConfirmations();
    setDelegationState(null);
    setMutating(true);
    setError(null);
    setStatusMessage(null);

    try {
      await chatApi<DelegationStateResponse>("/chat/auto-approve-delegations", {
        method: "POST",
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (controller.signal.aborted || epoch.current !== mutationEpoch) return;

      if (payload.action === "grant") {
        setDraft(prev => ({ ...prev, actions: [], service: "", secretChangeId: "" }));
      }
      setStatusMessage(successNotice);
      await fetchDelegations({ preserveNotice: true });
    } catch (err) {
      if (controller.signal.aborted || epoch.current !== mutationEpoch) return;
      const classified = classifyDelegationError(err, "mutate");
      setError({ ...classified, retry: classified.kind === "validation" || classified.retry });
      if (classified.kind === "conflict" && isOpenRef.current) {
        await fetchDelegations({ preserveNotice: true });
      }
    } finally {
      if (mutateController.current === controller) {
        mutateController.current = null;
        setMutating(false);
      }
    }
  }

  function handleToggleConsent(checked: boolean) {
    if (generationRef.current !== generation) return;
    if (!checked || !delegationState) {
      setExplicitConsent(false);
      setPinnedExpiresAt(null);
      setConsentVersion(null);
      return;
    }
    const checkResult = validateAndBuildGrant(draft, {
      connectedActions,
      approvedSecretChanges: delegationState.approved_secret_changes,
    });
    if (checkResult.errors.length > 0 || !checkResult.grant) {
      setExplicitConsent(false);
      setPinnedExpiresAt(null);
      setConsentVersion(null);
      return;
    }
    setPinnedExpiresAt(checkResult.grant.expires_at);
    setConsentVersion(delegationState.version);
    setExplicitConsent(true);
  }

  function handleSaveGrant() {
    if (!delegationState || !consentMatchesCurrentVersion || !validation.grant) return;
    if (Date.parse(validation.grant.expires_at) <= Date.now()) {
      invalidateConfirmations();
      setError({ kind: "validation", message: "만료 시각이 지났습니다. 기간을 다시 확인해 주세요.", retry: false });
      return;
    }
    void executeMutation(
      {
        expected_version: delegationState.version,
        action: "grant",
        grant: validation.grant,
      },
      "조건부 사전 위임을 저장했습니다.",
    );
  }

  function handleEmergencyPause() {
    if (!delegationState) return;
    void executeMutation(
      {
        expected_version: delegationState.version,
        action: "pause",
      },
      "긴급 중지가 적용되었습니다. 모든 사전 위임 자동 실행이 중단되었습니다.",
    );
  }

  function handleConfirmResume() {
    if (!delegationState) return;
    void executeMutation(
      {
        expected_version: delegationState.version,
        action: "resume",
      },
      "긴급 중지가 해제되어 유효한 조건부 사전 위임이 재개되었습니다.",
    );
  }

  function handleConfirmRevoke(grantId: string) {
    if (!delegationState || !grantId) return;
    void executeMutation(
      {
        expected_version: delegationState.version,
        action: "revoke",
        id: grantId,
      },
      "선택한 사전 위임 권한을 즉시 철회했습니다.",
    );
  }

  const formDisabled = !open || loading || mutating || !delegationState;
  const allProjectSessionsSelected = visibleProjectSessions.length > 0
    && visibleProjectSessions.every(s => draft.sessionIds.includes(s.session_id));

  return (
    <section aria-label="조건부 사전 위임 및 긴급 중지" style={{
      display: "grid", gap: 14, fontSize: 14, minWidth: 0, gridTemplateColumns: "minmax(0, 1fr)",
    }}>
      {/* Emergency Pause / Kill-Switch Banner */}
      <div
        role="region"
        aria-label="사전 위임 긴급 중지 제어"
        style={{
          display: "grid",
          gap: 8,
          padding: 12,
          borderRadius: 10,
          border: delegationState?.paused ? "2px solid var(--ct-warning)" : "1px solid var(--ct-border)",
        }}
      >
        <div style={{ ...row, justifyContent: "space-between" }}>
          <div>
            <strong>
              {delegationState?.paused
                ? "긴급 중지됨 — 모든 조건부 사전 위임 자동 실행이 중단되었습니다"
                : delegationState ? "조건부 사전 위임 상태: 정상 동작 중" : loading || mutating ? "위임 상태 확인 중" : "위임 상태 미확인"}
            </strong>
            <div style={{ fontSize: 12, opacity: 0.85 }}>
              민감 권한은 기간·횟수·대상·비용 한도 내에서만 실행되며 긴급 중지로 즉시 전체 차단할 수 있습니다.
              {delegationState ? ` (활성 위임 ${delegationState.items.length}건)` : ""}
            </div>
          </div>
          <div style={row}>
            <button
              type="button"
              style={control}
              disabled={loading || mutating}
              onClick={() => void fetchDelegations()}
            >
              위임 새로고침
            </button>
            {delegationState && !delegationState.paused && (
              <button
                type="button"
                style={{ ...control, fontWeight: 700, borderColor: "var(--ct-warning)", color: "var(--ct-warning)" }}
                disabled={loading || mutating}
                onClick={handleEmergencyPause}
              >
                긴급 중지
              </button>
            )}
            {delegationState && delegationState.paused && !confirmResume && (
              <button
                type="button"
                style={control}
                disabled={loading || mutating}
                onClick={() => {
                  invalidateConfirmations();
                  setConfirmResume(true);
                }}
              >
                위임 재개
              </button>
            )}
          </div>
        </div>

        {delegationState?.paused && confirmResume && (
          <div role="alert" style={{ ...row, justifyContent: "space-between", padding: 8, borderRadius: 6, border: "1px solid var(--ct-warning)" }}>
            <span>긴급 중지를 해제하고 만료 전인 조건부 사전 위임을 다시 활성화할까요?</span>
            <div style={row}>
              <button type="button" style={control} disabled={mutating} onClick={handleConfirmResume}>
                재개 확인
              </button>
              <button type="button" style={control} disabled={mutating} onClick={() => setConfirmResume(false)}>
                취소
              </button>
            </div>
          </div>
        )}
      </div>

      {loading && <p role="status" style={{ margin: 0 }}>조건부 사전 위임 상태를 불러오는 중입니다.</p>}

      {error && (
        <div role="alert" style={{ ...row, padding: 10, borderRadius: 8, border: "1px solid var(--ct-warning)" }}>
          <span>{error.message}</span>
          {error.retry && (
            <button type="button" style={control} disabled={loading || mutating} onClick={() => void fetchDelegations()}>
              다시 시도
            </button>
          )}
        </div>
      )}

      {statusMessage && (
        <div role="status" style={{ padding: 10, borderRadius: 8, border: "1px solid var(--ct-border)" }}>
          {statusMessage}
        </div>
      )}

      {/* Active Delegation Grants List */}
      <section aria-label="등록된 사전 위임 목록" style={{ display: "grid", gap: 8 }}>
        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
          등록된 사전 위임 ({delegationState?.items.length ?? 0}건)
        </h3>
        {!loading && delegationState && delegationState.items.length === 0 && (
          <p style={{ margin: 0, fontSize: 13 }}>현재 등록된 조건부 사전 위임이 없습니다.</p>
        )}
        {delegationState?.items.map((grant, idx) => {
          const grantKey = grant.id ?? `${grant.project}-${idx}`;
          const isConfirmingRevoke = Boolean(grant.id && confirmRevokeId === grant.id);
          return (
            <article
              key={grantKey}
              style={{ display: "grid", gap: 6, padding: 10, borderRadius: 8, border: "1px solid var(--ct-border)" }}
            >
              <div style={{ ...row, justifyContent: "space-between" }}>
                <div style={{ display: "grid", gap: 2 }}>
                  <div style={row}>
                    <strong>프로젝트: {grant.project}</strong>
                    {delegationState.paused && <span style={warningBadge}>긴급 중지 상태</span>}
                    {grant.actions.map(act => {
                      const label = isValidDelegationAction(act) ? DELEGATION_ACTION_META[act].label : act;
                      const isConn = connectedSet.has(act);
                      return (
                        <span key={act} style={isConn ? badge : warningBadge}>
                          {label}{!isConn ? " (미연결)" : ""}
                        </span>
                      );
                    })}
                  </div>
                  <div style={{ fontSize: 12, opacity: 0.9 }}>
                    대상 세션:{" "}
                    {grant.session_ids.length > 0
                      ? grant.session_ids.map(shortId).join(", ")
                      : "지정 안 됨"}
                    {grant.goal_id ? ` · 목표 ID: ${grant.goal_id}` : ""}
                    {grant.service ? ` · 서비스: ${grant.service}` : ""}
                    {grant.secret_change_id ? ` · 승인 비밀변경 참조: ${grant.secret_change_id}` : ""}
                  </div>
                  <div style={{ fontSize: 12, opacity: 0.9 }}>
                    만료: {formatKst(grant.expires_at)} · 횟수 상한: {grant.used_count !== undefined ? `${grant.used_count}/${grant.max_count}회` : `최대 ${grant.max_count}회`}
                    {" · "}재시도 상한: {grant.retry_limit}회 · 비용 상한: ${grant.cost_limit_usd}
                    {grant.models.length > 0 ? ` · 허용 모델: ${grant.models.join(", ")}` : ""}
                  </div>
                </div>
                {grant.id && !isConfirmingRevoke && (
                  <button
                    type="button"
                    style={control}
                    disabled={mutating || loading}
                    onClick={() => {
                      invalidateConfirmations();
                      setConfirmRevokeId(grant.id!);
                    }}
                  >
                    권한 철회
                  </button>
                )}
              </div>

              {grant.id && isConfirmingRevoke && (
                <div role="alert" style={{ ...row, justifyContent: "space-between", padding: 8, borderRadius: 6, border: "1px solid var(--ct-warning)" }}>
                  <span>이 조건부 사전 위임({grant.project})을 즉시 철회할까요? 철회된 권한은 재전송되지 않습니다.</span>
                  <div style={row}>
                    <button
                      type="button"
                      style={control}
                      disabled={mutating}
                      onClick={() => handleConfirmRevoke(grant.id!)}
                    >
                      철회 확인
                    </button>
                    <button
                      type="button"
                      style={control}
                      disabled={mutating}
                      onClick={() => setConfirmRevokeId(null)}
                    >
                      취소
                    </button>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </section>

      {/* New Conditional Delegation Grant Form */}
      <section
        aria-label="새 조건부 사전 위임 등록"
        style={{
          display: "grid", gap: 12, padding: 12, borderRadius: 10,
          border: "1px solid var(--ct-border)", gridTemplateColumns: "minmax(0, 1fr)",
        }}
      >
        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>새 조건부 사전 위임 등록</h3>
        <p style={{ margin: 0, fontSize: 13 }}>
          실제 실행 경로가 연결된 권한만 활성화되며, 서버에서도 매 실행 시점에 위임 유효성·대상·한도·긴급 중지 여부를 다시 검증합니다. 무기한·무제한·전체 와일드카드 위임은 금지됩니다.
        </p>

        {/* Project & Goal Target */}
        <div style={row}>
          <label htmlFor={projectSelectId} style={{ display: "grid", gap: 4, flex: "0 1 180px", minWidth: 140 }}>
            <span>대상 프로젝트 (필수)</span>
            <select
              id={projectSelectId}
              value={draft.project}
              disabled={formDisabled}
              style={control}
              onChange={event => {
                const nextProj = event.target.value;
                const allowedInProj = new Set(
                  workSessions
                    .filter(s => (s.project_key ?? "").trim().toUpperCase() === nextProj)
                    .map(s => s.session_id),
                );
                inferProject.current = false;
                resetDraft(nextProj, draft.sessionIds.filter(id => allowedInProj.has(id)));
              }}
            >
              {projectOptions.map(proj => (
                <option key={proj} value={proj}>{proj}</option>
              ))}
            </select>
          </label>

          <label htmlFor={goalInputId} style={{ display: "grid", gap: 4, flex: "1 1 220px", minWidth: 180 }}>
            <span>한정 목표 ID (goal_id, 선택)</span>
            <input
              id={goalInputId}
              type="text"
              value={draft.goalId}
              disabled={formDisabled}
              placeholder="목표 UUID 입력"
              style={control}
              onChange={event => updateDraft(prev => ({ ...prev, goalId: event.target.value }))}
            />
          </label>
        </div>

        {/* Target Sessions Picker & Search */}
        <fieldset style={{ margin: 0, padding: 10, borderRadius: 8, border: "1px solid var(--ct-border)", minWidth: 0, display: "grid", gap: 8 }}>
          <legend>대상 세션 한정 ({draft.sessionIds.length}개 선택됨)</legend>
          <div style={row}>
            <label htmlFor={sessionSearchId} style={{ flex: "1 1 180px", minWidth: 150, display: "grid", gap: 4 }}>
              <span>{draft.project} 프로젝트 세션 검색</span>
              <input
                id={sessionSearchId}
                type="search"
                value={sessionSearch}
                disabled={formDisabled}
                placeholder="세션 제목, 워크스페이스, 세션 ID 검색"
                style={control}
                onChange={event => setSessionSearch(event.target.value)}
              />
            </label>
            {currentSessionId && (
              <button
                type="button"
                style={control}
                disabled={formDisabled || draft.sessionIds.includes(currentSessionId)}
                onClick={() => updateDraft(prev => ({
                  ...prev,
                  sessionIds: prev.sessionIds.includes(currentSessionId) ? prev.sessionIds : [...prev.sessionIds, currentSessionId],
                }))}
              >
                현재 세션 추가
              </button>
            )}
            {visibleProjectSessions.length > 0 && (
              <label style={checkLabel}>
                <input
                  type="checkbox"
                  checked={allProjectSessionsSelected}
                  disabled={formDisabled}
                  onChange={event => {
                    const checked = event.target.checked;
                    updateDraft(prev => {
                      if (checked) {
                        const next = new Set(prev.sessionIds);
                        for (const s of visibleProjectSessions) next.add(s.session_id);
                        return { ...prev, sessionIds: Array.from(next) };
                      }
                      const remove = new Set(visibleProjectSessions.map(s => s.session_id));
                      return { ...prev, sessionIds: prev.sessionIds.filter(id => !remove.has(id)) };
                    });
                  }}
                />
                <span>{draft.project} 검색 결과 전체 선택 ({visibleProjectSessions.length}개)</span>
              </label>
            )}
          </div>

          {visibleProjectSessions.length > 0 && (
            <div style={{ display: "grid", gap: 4, maxHeight: 160, overflow: "auto", padding: 4 }}>
              {visibleProjectSessions.map(s => (
                <label key={s.session_id} style={checkLabel}>
                  <input
                    type="checkbox"
                    checked={draft.sessionIds.includes(s.session_id)}
                    disabled={formDisabled}
                    onChange={event => {
                      const checked = event.target.checked;
                      updateDraft(prev => ({
                        ...prev,
                        sessionIds: checked
                          ? (prev.sessionIds.includes(s.session_id) ? prev.sessionIds : [...prev.sessionIds, s.session_id])
                          : prev.sessionIds.filter(id => id !== s.session_id),
                      }));
                    }}
                  />
                  <span>
                    {(s.title || "제목 없는 세션").trim()} ({s.workspace_name || s.project_key} · {shortId(s.session_id)})
                    {s.session_id === currentSessionId ? " [현재 세션]" : ""}
                  </span>
                </label>
              ))}
            </div>
          )}

          <div style={row}>
            <label htmlFor={manualSessionId} style={{ flex: "1 1 180px", minWidth: 150, display: "grid", gap: 4 }}>
              <span>세션 ID 직접 추가</span>
              <input
                id={manualSessionId}
                type="text"
                value={manualSessionInput}
                disabled={formDisabled}
                placeholder="세션 UUID 입력"
                style={control}
                onChange={event => setManualSessionInput(event.target.value)}
              />
            </label>
            <button
              type="button"
              style={control}
              disabled={formDisabled || !manualSessionInput.trim()}
              onClick={() => {
                const trimmed = manualSessionInput.trim();
                if (!trimmed) return;
                updateDraft(prev => ({
                  ...prev,
                  sessionIds: prev.sessionIds.includes(trimmed) ? prev.sessionIds : [...prev.sessionIds, trimmed],
                }));
                setManualSessionInput("");
              }}
            >
              세션 ID 추가
            </button>
          </div>

          {draft.sessionIds.length > 0 && (
            <div style={row}>
              {draft.sessionIds.map(sid => (
                <button
                  key={sid}
                  type="button"
                  style={{ ...control, fontSize: 12 }}
                  disabled={formDisabled}
                  aria-label={`선택 세션 ${sid} 제거`}
                  onClick={() => updateDraft(prev => ({ ...prev, sessionIds: prev.sessionIds.filter(id => id !== sid) }))}
                >
                  {shortId(sid)} ✕
                </button>
              ))}
            </div>
          )}
        </fieldset>

        {/* Actions Picker — only actually connected actions enabled */}
        <fieldset style={{ margin: 0, padding: 10, borderRadius: 8, border: "1px solid var(--ct-border)", minWidth: 0, display: "grid", gap: 6 }}>
          <legend>위임 권한 선택 (실제 연결된 권한만 활성화)</legend>
          {DELEGATION_ACTIONS.map(actionKey => {
            const meta = DELEGATION_ACTION_META[actionKey];
            const approvalUnavailable = actionKey === "rotate_secret" && missingApprovals;
            const isConnected = connectedSet.has(actionKey) && !approvalUnavailable;
            const checked = isConnected && draft.actions.includes(actionKey);
            return (
              <label key={actionKey} style={{ ...checkLabel, opacity: isConnected ? 1 : 0.65 }}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={formDisabled || !isConnected}
                  onChange={event => {
                    if (formDisabled || !isConnected) return;
                    const nextChecked = event.target.checked;
                    updateDraft(prev => {
                      const actions = nextChecked ? [...prev.actions, actionKey] : prev.actions.filter(a => a !== actionKey);
                      return {
                        ...prev,
                        actions,
                        service: requiresService(actions) ? prev.service : "",
                        secretChangeId: actions.includes("rotate_secret") ? prev.secretChangeId : "",
                      };
                    });
                  }}
                />
                <span style={{ display: "grid", gap: 2 }}>
                  <span style={row}>
                    <strong>{meta.label}</strong>
                    <span style={isConnected ? badge : warningBadge}>
                      {approvalUnavailable ? "이 프로젝트의 건별 승인 목록을 확인할 수 없어 선택할 수 없습니다."
                        : isConnected ? "실행 연결됨" : "실행 경로 미연결 — 연결 후 활성화"}
                    </span>
                  </span>
                  <span style={{ fontSize: 12, opacity: 0.85 }}>{meta.description}</span>
                </span>
              </label>
            );
          })}
        </fieldset>

        {/* Period, Max Count, Retry Limit, Cost Limit */}
        <div style={row}>
          <label htmlFor={durationSelectId} style={{ display: "grid", gap: 4, flex: "0 1 170px", minWidth: 140 }}>
            <span>유효 기간 (무기한 금지)</span>
            <select
              id={durationSelectId}
              value={draft.durationMode === "custom" ? "custom" : String(draft.durationHours)}
              disabled={formDisabled}
              style={control}
              onChange={event => {
                const val = event.target.value;
                if (val === "custom") {
                  updateDraft(prev => ({ ...prev, durationMode: "custom" }));
                } else {
                  updateDraft(prev => ({ ...prev, durationMode: "preset", durationHours: Number(val) }));
                }
              }}
            >
              {DURATION_PRESET_HOURS.map(h => (
                <option key={h} value={h}>{h >= 24 ? `${h}시간 (${h / 24}일)` : `${h}시간`}</option>
              ))}
              <option value="custom">만료 시각 직접 입력</option>
            </select>
          </label>

          {draft.durationMode === "custom" && (
            <label htmlFor={customExpiresId} style={{ display: "grid", gap: 4, flex: "1 1 200px", minWidth: 180 }}>
              <span>만료 시각 (최대 90일 이내)</span>
              <input
                id={customExpiresId}
                type="datetime-local"
                value={draft.customExpiresAt}
                disabled={formDisabled}
                style={control}
                onChange={event => updateDraft(prev => ({ ...prev, customExpiresAt: event.target.value }))}
              />
            </label>
          )}

          <label htmlFor={maxCountId} style={{ display: "grid", gap: 4, flex: "0 1 150px", minWidth: 130 }}>
            <span>최대 횟수 (1~{MAX_DELEGATION_COUNT})</span>
            <input
              id={maxCountId}
              type="number"
              min={1}
              max={MAX_DELEGATION_COUNT}
              step={1}
              value={draft.maxCountRaw}
              disabled={formDisabled}
              style={control}
              onChange={event => updateDraft(prev => ({ ...prev, maxCountRaw: event.target.value }))}
            />
          </label>

          <label htmlFor={retryLimitId} style={{ display: "grid", gap: 4, flex: "0 1 150px", minWidth: 130 }}>
            <span>재시도 상한 (0~{MAX_RETRY_LIMIT})</span>
            <input
              id={retryLimitId}
              type="number"
              min={0}
              max={MAX_RETRY_LIMIT}
              step={1}
              value={draft.retryLimitRaw}
              disabled={formDisabled}
              style={control}
              onChange={event => updateDraft(prev => ({ ...prev, retryLimitRaw: event.target.value }))}
            />
          </label>

          <label htmlFor={costLimitId} style={{ display: "grid", gap: 4, flex: "0 1 160px", minWidth: 130 }}>
            <span>비용 상한 USD ($)</span>
            <input
              id={costLimitId}
              type="number"
              min={0}
              max={MAX_COST_LIMIT_USD}
              step={0.0001}
              value={draft.costLimitRaw}
              disabled={formDisabled}
              style={control}
              onChange={event => updateDraft(prev => ({ ...prev, costLimitRaw: event.target.value }))}
            />
          </label>
        </div>

        {/* Conditional Resource Bindings: service, secret_change_id, models */}
        <div style={row}>
          <label htmlFor={serviceInputId} style={{ display: "grid", gap: 4, flex: "1 1 180px", minWidth: 150 }}>
            <span>대상 서비스 (deploy·rollback 필수)</span>
            <input
              id={serviceInputId}
              type="text"
              value={draft.service}
              disabled={formDisabled || !requiresService(draft.actions)}
              placeholder="예: aads-dashboard"
              style={control}
              onChange={event => updateDraft(prev => ({ ...prev, service: event.target.value }))}
            />
          </label>

          {draft.actions.includes("rotate_secret") && (
            <label htmlFor={secretRefInputId} style={{ display: "grid", gap: 4, flex: "1 1 220px", minWidth: 180 }}>
              <span>승인된 비밀 변경 참조 (secret_change_id, 필수)</span>
              <select
                id={secretRefInputId}
                value={draft.secretChangeId}
                disabled={formDisabled || !approvedRefs.length}
                style={control}
                onChange={event => updateDraft(prev => ({ ...prev, secretChangeId: event.target.value }))}
              >
                <option value="">승인된 비밀 변경 건 선택</option>
                {approvedRefs.map(ref => (
                  <option key={ref.id} value={ref.id}>
                    {ref.id} · 서비스: {ref.service ?? "미지정"}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {/* Fallback models selector */}
        <fieldset style={{ margin: 0, padding: 10, borderRadius: 8, border: "1px solid var(--ct-border)", minWidth: 0, display: "grid", gap: 8 }}>
          <legend>허용 대체 모델 (model_fallback 선택 시 최소 1개 필수)</legend>
          <div style={row}>
            {FALLBACK_MODEL_PRESETS.map(modelId => (
              <label key={modelId} style={checkLabel}>
                <input
                  type="checkbox"
                  checked={draft.models.includes(modelId)}
                  disabled={formDisabled}
                  onChange={event => {
                    const checked = event.target.checked;
                    updateDraft(prev => ({
                      ...prev,
                      models: checked
                        ? (prev.models.includes(modelId) ? prev.models : [...prev.models, modelId])
                        : prev.models.filter(m => m !== modelId),
                    }));
                  }}
                />
                <span>{modelId}</span>
              </label>
            ))}
          </div>
          <div style={row}>
            <label htmlFor={customModelInputId} style={{ flex: "1 1 180px", minWidth: 150, display: "grid", gap: 4 }}>
              <span>모델 ID 직접 추가</span>
              <input
                id={customModelInputId}
                type="text"
                value={customModelInput}
                disabled={formDisabled}
                placeholder="예: claude-haiku-4-5"
                style={control}
                onChange={event => setCustomModelInput(event.target.value)}
              />
            </label>
            <button
              type="button"
              style={control}
              disabled={formDisabled || !customModelInput.trim()}
              onClick={() => {
                const trimmed = customModelInput.trim();
                if (!trimmed) return;
                updateDraft(prev => ({
                  ...prev,
                  models: prev.models.includes(trimmed) ? prev.models : [...prev.models, trimmed],
                }));
                setCustomModelInput("");
              }}
            >
              모델 추가
            </button>
          </div>
          {draft.models.length > 0 && (
            <div style={row}>
              {draft.models.map(m => (
                <button
                  key={m}
                  type="button"
                  style={{ ...control, fontSize: 12 }}
                  disabled={formDisabled}
                  aria-label={`허용 모델 ${m} 제거`}
                  onClick={() => updateDraft(prev => ({ ...prev, models: prev.models.filter(item => item !== m) }))}
                >
                  {m} ✕
                </button>
              ))}
            </div>
          )}
        </fieldset>

        {/* Validation feedback */}
        {validation.errors.length > 0 && (
          <ul role="alert" style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4, color: "var(--ct-warning)", fontSize: 13 }}>
            {validation.errors.map(msg => (
              <li key={msg}>{msg}</li>
            ))}
          </ul>
        )}

        {/* Actual Transmission Preview & Explicit Consent */}
        <div
          aria-label="사전 위임 실제 전송대상 미리보기"
          style={{ display: "grid", gap: 6, padding: 10, borderRadius: 8, border: "1px solid var(--ct-border)", fontSize: 13 }}
        >
          <strong>실제 전송대상 및 위임 조건 미리보기</strong>
          {validation.grant ? (
            <div style={{ display: "grid", gap: 4 }}>
              <div>
                프로젝트: <strong>{validation.grant.project}</strong>
                {" · "}대상 세션: {validation.grant.session_ids.length > 0 ? `${validation.grant.session_ids.length}개 (${validation.grant.session_ids.map(shortId).join(", ")})` : "없음"}
                {" · "}목표 ID: {validation.grant.goal_id ?? "없음"}
              </div>
              <div>
                허용 권한: {validation.grant.actions.map(a => (isValidDelegationAction(a) ? DELEGATION_ACTION_META[a].label : a)).join(", ")}
              </div>
              <div>
                만료 시각: {formatKst(validation.grant.expires_at)} · 최대 횟수: {validation.grant.max_count}회 · 재시도 상한: {validation.grant.retry_limit}회 · 비용 상한: ${validation.grant.cost_limit_usd}
                {validation.grant.secret_change_id || validation.grant.service ? ` · 서비스: ${validation.grant.service ?? "미지정"}` : ""}
                {validation.grant.secret_change_id ? ` · 승인 비밀변경 참조: ${validation.grant.secret_change_id}` : ""}
                {validation.grant.models.length > 0 ? ` · 대체 모델: ${validation.grant.models.join(", ")}` : ""}
              </div>
            </div>
          ) : (
            <span>필수 입력과 한도 조건을 모두 충족하면 실제 전송 대상 요약이 표시됩니다.</span>
          )}

          <label style={checkLabel}>
            <input
              type="checkbox"
              checked={consentMatchesCurrentVersion}
              disabled={formDisabled || validation.errors.length > 0 || !validation.grant}
              onChange={event => handleToggleConsent(event.target.checked)}
            />
            <span>
              위 대상·기간·횟수·비용 한도 내에서만 선택한 민감 권한을 사전 위임하며, 조건 변경 시 재동의가 필요하고 기존 대기 카드는 소급 실행되지 않음을 확인합니다
            </span>
          </label>
        </div>

        <div style={row}>
          <button
            type="button"
            style={control}
            disabled={formDisabled || !consentMatchesCurrentVersion}
            onClick={handleSaveGrant}
          >
            {mutating ? "저장 중..." : "사전 위임 저장"}
          </button>
        </div>
      </section>
    </section>
  );
}
