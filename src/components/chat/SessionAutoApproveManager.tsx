"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { chatApi, ChatApiError } from "@/app/chat/api";
import {
  formatCategoryLabel,
  formatKst,
  formatManualLabel,
  isHighRiskCategory,
  SessionAutoApproveEditor,
} from "./SessionAutoApproveCard";

export type AutoApproveScope = "work" | "term" | "test";
export type BulkAction = "unlimited" | "disable";
export type PolicyStatusFilter = "all" | "active" | "inactive" | "unset" | "unlimited" | "sensitive";

export type SessionAutoApproveSummary = {
  session_id: string;
  title: string;
  workspace_id: string;
  workspace_name: string;
  project_key: string;
  policy_id: string | null;
  enabled: boolean;
  used_count: number;
  expires_at: string | null;
  max_count: number | null;
  allowed_categories: string[];
  excluded_categories: string[];
  allow_any: boolean;
  allowed_always_manual: string[];
};

export type AutoApprovePolicyListResponse = {
  items: SessionAutoApproveSummary[];
  next_after: string | null;
};

export type BulkTargetPayload = {
  session_id: string;
  policy_id: string | null;
  enabled: boolean;
  used_count: number;
};

export type BulkAutoApproveRequest = {
  scope: "work";
  action: BulkAction;
  targets: BulkTargetPayload[];
  include_inactive: boolean;
  confirm_sensitive: boolean;
};

export type BulkAutoApproveResponse = {
  changed: number;
  unchanged: number;
};

type BulkConfirmationSnapshot = {
  scope: "work";
  action: BulkAction;
  listGeneration: number;
  items: SessionAutoApproveSummary[];
  targets: BulkTargetPayload[];
};

function cloneSummary(item: SessionAutoApproveSummary): SessionAutoApproveSummary {
  return {
    ...item,
    allowed_categories: [...item.allowed_categories],
    excluded_categories: [...item.excluded_categories],
    allowed_always_manual: [...item.allowed_always_manual],
  };
}

const PAGE_LIMIT = 100;
const MAX_BULK_TARGETS = 500;
const MAX_WORK_PAGES = 100;

const SCOPE_META: Record<AutoApproveScope, { label: string; description: string }> = {
  work: {
    label: "일반 업무",
    description: "TERM·TEST를 제외한 일반 업무 전체 세션을 모두 불러와 프로젝트·세션별로 검색하고 일반 무제한 또는 일괄 해제를 적용합니다.",
  },
  term: {
    label: "TERM",
    description: "터미널(TERM) 세션은 별도로 페이지 단위로 조회하며 개별 세션 설정만 허용됩니다(일괄 변경 제외).",
  },
  test: {
    label: "TEST",
    description: "테스트(TEST) 세션은 별도로 페이지 단위로 조회하며 개별 세션 설정만 허용됩니다(일괄 변경 제외).",
  },
};

const STATUS_FILTER_OPTIONS: { value: PolicyStatusFilter; label: string }[] = [
  { value: "all", label: "전체 상태" },
  { value: "active", label: "켜짐" },
  { value: "inactive", label: "꺼짐·만료·소진" },
  { value: "unset", label: "미설정" },
  { value: "unlimited", label: "무기한·무제한" },
  { value: "sensitive", label: "민감 권한(고위험·미분류·수동예외)" },
];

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

export type DerivedStatus = "unset" | "active" | "expired" | "exhausted" | "off";

export function deriveSessionStatus(item: SessionAutoApproveSummary, nowMs = Date.now()): DerivedStatus {
  if (item.policy_id === null) return "unset";
  if (item.enabled) return "active";
  if (item.max_count !== null && item.used_count >= item.max_count) return "exhausted";
  if (item.expires_at !== null) {
    const expiresMs = Date.parse(item.expires_at);
    if (Number.isFinite(expiresMs) && expiresMs <= nowMs) return "expired";
  }
  return "off";
}

export function statusLabel(status: DerivedStatus): string {
  switch (status) {
    case "unset": return "미설정";
    case "active": return "켜짐";
    case "expired": return "만료";
    case "exhausted": return "소진";
    case "off": return "꺼짐";
  }
}

export function isAlreadyActiveUnlimited(item: SessionAutoApproveSummary): boolean {
  return item.policy_id !== null && item.enabled && item.expires_at === null && item.max_count === null;
}

export function getSensitiveReasons(item: SessionAutoApproveSummary): string[] {
  const reasons: string[] = [];
  for (const key of item.allowed_categories) {
    if (isHighRiskCategory(key)) reasons.push(formatCategoryLabel(key));
  }
  if (item.allow_any) reasons.push("분류되지 않은 작업까지 전부 자동승인");
  for (const key of item.allowed_always_manual) {
    reasons.push(`수동 예외: ${formatManualLabel(key)}`);
  }
  return reasons;
}

export function isSensitiveSession(item: SessionAutoApproveSummary): boolean {
  return getSensitiveReasons(item).length > 0;
}

export function parseApiDetail(error: unknown): string | undefined {
  if (!(error instanceof ChatApiError)) return undefined;
  const raw = error.message.replace(/^\d{3}:\s*/, "");
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed.detail === "string") return parsed.detail;
    if (parsed.detail) return JSON.stringify(parsed.detail);
  } catch {
    if (raw && raw !== error.message) return raw;
  }
  return undefined;
}

function shortSessionId(sessionId: string): string {
  return sessionId.length > 12 ? `${sessionId.slice(0, 8)}…${sessionId.slice(-4)}` : sessionId;
}

function displayTitle(title: string): string {
  const trimmed = (title ?? "").trim();
  return trimmed.length > 0 ? trimmed : "제목 없는 세션";
}

function normalizeProjectKey(projectKey: string | null | undefined): string {
  const trimmed = (projectKey ?? "").trim().toUpperCase();
  return trimmed.length > 0 ? trimmed : "미지정";
}

function formatRemainingCount(item: SessionAutoApproveSummary): string {
  if (item.policy_id === null) return "미설정";
  if (item.max_count === null) return item.enabled ? "무제한" : `무제한(사용 ${item.used_count}건)`;
  const remaining = Math.max(0, item.max_count - item.used_count);
  return `${remaining}/${item.max_count} (사용 ${item.used_count})`;
}

function formatExpiry(item: SessionAutoApproveSummary): string {
  if (item.policy_id === null) return "—";
  if (item.expires_at === null) return "무기한";
  return formatKst(item.expires_at);
}

export type ListError = {
  kind: "permission" | "unsupported" | "conflict" | "validation" | "network";
  message: string;
  retry: boolean;
};

function classifyError(error: unknown, context: "list" | "bulk"): ListError {
  const status = error instanceof ChatApiError ? error.status : undefined;
  if (status === 401 || status === 403) {
    return {
      kind: "permission",
      message: context === "list"
        ? "대표님 계정으로 로그인해야 전체 세션 자동승인 목록을 조회할 수 있습니다."
        : "대표님 계정으로 로그인해야 전체 세션 자동승인을 일괄 변경할 수 있습니다.",
      retry: false,
    };
  }
  if (status === 404 || status === 405 || status === 501) {
    return {
      kind: "unsupported",
      message: "전체 세션 자동승인 API가 아직 서버에 배포되지 않았습니다. 현재 세션 설정은 계속 사용할 수 있습니다.",
      retry: false,
    };
  }
  if (status === 409) {
    return {
      kind: "conflict",
      message: "다른 곳에서 세션 자동승인 상태가 변경되어 충돌(409)이 발생했습니다. 최신 목록을 다시 불러왔습니다.",
      retry: true,
    };
  }
  if (status === 422) {
    return {
      kind: "validation",
      message: parseApiDetail(error) || "요청 입력 또는 비활성 포함 동의 항목이 누락되었습니다(422).",
      retry: false,
    };
  }
  const isOffline = error instanceof TypeError || (typeof navigator !== "undefined" && navigator.onLine === false);
  return {
    kind: "network",
    message: context === "list"
      ? (isOffline ? "네트워크 연결(오프라인)을 확인한 뒤 세션별 자동승인 목록을 다시 불러와 주세요." : "세션별 자동승인 목록을 불러오지 못했습니다.")
      : (isOffline ? "네트워크 연결(오프라인) 오류로 일괄 자동승인 요청을 전송하지 못했습니다." : "일괄 자동승인 요청을 처리하지 못했습니다."),
    retry: status === undefined || status >= 500,
  };
}

export default function SessionAutoApproveManager({
  currentSessionId,
  open = true,
  refreshSignal = 0,
  onCurrentSessionChanged,
  onOpenDelegationTab,
}: {
  currentSessionId: string;
  open?: boolean;
  refreshSignal?: number;
  onCurrentSessionChanged?: () => void;
  onOpenDelegationTab?: () => void;
}) {
  const searchInputId = useId();
  const projectSelectId = useId();
  const workspaceSelectId = useId();
  const statusSelectId = useId();

  const epoch = useRef(0);
  const listController = useRef<AbortController | null>(null);
  const bulkController = useRef<AbortController | null>(null);
  const listGenerationRef = useRef(0);
  const listCompleteRef = useRef(false);
  const editorGenerationRef = useRef(0);
  const contextRef = useRef({ currentSessionId, open, refreshSignal });
  if (
    contextRef.current.currentSessionId !== currentSessionId
    || contextRef.current.open !== open
    || contextRef.current.refreshSignal !== refreshSignal
  ) {
    contextRef.current = { currentSessionId, open, refreshSignal };
    editorGenerationRef.current += 1;
    listCompleteRef.current = false;
  }
  const isOpenRef = useRef(open);
  isOpenRef.current = open;

  const [scope, setScope] = useState<AutoApproveScope>("work");
  const [items, setItems] = useState<SessionAutoApproveSummary[]>([]);
  const [nextAfter, setNextAfter] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadedPages, setLoadedPages] = useState(0);
  const [listComplete, setListComplete] = useState(false);
  const [listError, setListError] = useState<ListError | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [projectFilter, setProjectFilter] = useState("all");
  const [workspaceFilter, setWorkspaceFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<PolicyStatusFilter>("all");

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkSnapshot, setBulkSnapshot] = useState<BulkConfirmationSnapshot | null>(null);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<ListError | null>(null);
  const [bulkResult, setBulkResult] = useState<{ action: BulkAction; changed: number; unchanged: number } | null>(null);

  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);

  function clearBulkConfirmation(options?: { keepError?: boolean }) {
    setBulkSnapshot(null);
    setIncludeInactive(false);
    if (!options?.keepError) {
      setBulkError(null);
    }
  }

  useLayoutEffect(() => () => {
    epoch.current += 1;
    listController.current?.abort();
    listController.current = null;
    bulkController.current?.abort();
    bulkController.current = null;
  }, []);

  async function fetchScope(targetScope: AutoApproveScope, options?: { appendAfter?: string; preserveBulkNotice?: boolean }) {
    const isAppend = Boolean(options?.appendAfter);
    if (isAppend && (loading || loadingMore)) return;
    if (!isAppend) {
      listController.current?.abort();
    }
    const requestEpoch = ++epoch.current;
    const controller = new AbortController();
    listController.current = controller;
    // Immediately invalidate any open editor or confirmation dialog as soon as a refresh starts.
    listGenerationRef.current += 1;
    editorGenerationRef.current += 1;
    setEditingSessionId(null);
    clearBulkConfirmation({ keepError: options?.preserveBulkNotice });
    if (isAppend) {
      setLoadingMore(true);
      setListError(null);
    } else {
      listCompleteRef.current = false;
      setListComplete(false);
      setLoading(true);
      setListError(null);
    }

    try {
      if (targetScope === "work" && !isAppend) {
        const collected: SessionAutoApproveSummary[] = [];
        const seenIds = new Set<string>();
        const seenCursors = new Set<string>();
        let cursor: string | null = null;
        let pages = 0;
        let cursorLoopDetected = false;
        let completedAllPages = false;

        while (pages < MAX_WORK_PAGES) {
          const query: string = cursor
            ? `/chat/auto-approve-policies?scope=work&limit=${PAGE_LIMIT}&after=${encodeURIComponent(cursor)}`
            : `/chat/auto-approve-policies?scope=work&limit=${PAGE_LIMIT}`;
          const res: AutoApprovePolicyListResponse = await chatApi<AutoApprovePolicyListResponse>(query, {
            cache: "no-store",
            signal: controller.signal,
          });
          if (epoch.current !== requestEpoch || controller.signal.aborted) return;
          pages += 1;
          for (const item of res.items ?? []) {
            if (!seenIds.has(item.session_id)) {
              seenIds.add(item.session_id);
              collected.push(item);
            }
          }
          setLoadedPages(pages);
          setItems([...collected]);
          const next: string | null = res.next_after ?? null;
          if (!next) {
            cursor = null;
            completedAllPages = true;
            break;
          }
          if (seenCursors.has(next)) {
            cursorLoopDetected = true;
            cursor = next;
            break;
          }
          seenCursors.add(next);
          cursor = next;
        }
        setNextAfter(cursor);
        setSelectedIds(prev => prev.filter(id => seenIds.has(id)));
        if (cursorLoopDetected) {
          listCompleteRef.current = false;
          setListComplete(false);
          setListError({
            kind: "network",
            message: "일반 업무 목록의 다음 페이지 커서가 순환되어 전체 목록을 완료하지 못했습니다. 다시 시도해 주세요.",
            retry: true,
          });
          return;
        }
        if (!completedAllPages) {
          listCompleteRef.current = false;
          setListComplete(false);
          setListError({
            kind: "network",
            message: "일반 업무 목록 페이지 상한에 도달하여 전체 목록을 완료하지 못했습니다. 다시 시도해 주세요.",
            retry: true,
          });
          return;
        }
        listGenerationRef.current += 1;
        listCompleteRef.current = true;
        setListComplete(true);
      } else {
        const cursor = options?.appendAfter ?? null;
        const query = cursor
          ? `/chat/auto-approve-policies?scope=${targetScope}&limit=${PAGE_LIMIT}&after=${encodeURIComponent(cursor)}`
          : `/chat/auto-approve-policies?scope=${targetScope}&limit=${PAGE_LIMIT}`;
        const res = await chatApi<AutoApprovePolicyListResponse>(query, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (epoch.current !== requestEpoch || controller.signal.aborted) return;
        const nextItems = res.items ?? [];
        if (isAppend) {
          setItems(prev => {
            const seen = new Set(prev.map(item => item.session_id));
            const merged = [...prev];
            for (const item of nextItems) {
              if (!seen.has(item.session_id)) {
                seen.add(item.session_id);
                merged.push(item);
              }
            }
            return merged;
          });
          setLoadedPages(prev => prev + 1);
        } else {
          const deduped: SessionAutoApproveSummary[] = [];
          const seen = new Set<string>();
          for (const item of nextItems) {
            if (!seen.has(item.session_id)) {
              seen.add(item.session_id);
              deduped.push(item);
            }
          }
          setItems(deduped);
          setLoadedPages(1);
          setSelectedIds(prev => prev.filter(id => seen.has(id)));
        }
        setNextAfter(res.next_after ?? null);
        listGenerationRef.current += 1;
        listCompleteRef.current = true;
        setListComplete(true);
      }
    } catch (error) {
      if (epoch.current !== requestEpoch || controller.signal.aborted) return;
      if (!isAppend) {
        listCompleteRef.current = false;
        setListComplete(false);
      }
      setListError(classifyError(error, "list"));
    } finally {
      if (epoch.current === requestEpoch) {
        if (listController.current === controller) listController.current = null;
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }

  useEffect(() => {
    clearBulkConfirmation();
    setEditingSessionId(null);
    if (!open) {
      epoch.current += 1;
      listController.current?.abort();
      listController.current = null;
      listCompleteRef.current = false;
      setListComplete(false);
      setLoading(false);
      setLoadingMore(false);
      return;
    }
    void fetchScope(scope);
    // Re-fetch and invalidate confirmation/editor state when scope, currentSessionId, dialog open state, or explicit refreshSignal changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, currentSessionId, open, refreshSignal]);

  function switchScope(nextScope: AutoApproveScope) {
    if (nextScope === scope) return;
    bulkController.current?.abort();
    bulkController.current = null;
    listCompleteRef.current = false;
    setListComplete(false);
    setBulkBusy(false);
    setSelectedIds([]);
    clearBulkConfirmation();
    setBulkResult(null);
    setEditingSessionId(null);
    setSearchQuery("");
    setProjectFilter("all");
    setWorkspaceFilter("all");
    setStatusFilter("all");
    setItems([]);
    setNextAfter(null);
    setLoadedPages(0);
    setListError(null);
    setScope(nextScope);
  }

  const nowMs = Date.now();

  // Duplicate title detection for disambiguation
  const titleCounts = new Map<string, number>();
  for (const item of items) {
    const key = displayTitle(item.title);
    titleCounts.set(key, (titleCounts.get(key) ?? 0) + 1);
  }

  // Unique projects (with counts) and workspaces for filter/selection
  const projectCounts = new Map<string, number>();
  const workspaceMap = new Map<string, string>();
  for (const item of items) {
    const pKey = normalizeProjectKey(item.project_key);
    projectCounts.set(pKey, (projectCounts.get(pKey) ?? 0) + 1);
    const label = item.workspace_name || item.workspace_id || "워크스페이스 미지정";
    if (!workspaceMap.has(item.workspace_id)) {
      workspaceMap.set(item.workspace_id, label);
    }
  }
  const projects = Array.from(projectCounts.entries()).sort((a, b) => a[0].localeCompare(b[0], "ko"));
  const workspaces = Array.from(workspaceMap.entries()).sort((a, b) => a[1].localeCompare(b[1], "ko"));

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredItems = items
    .filter(item => {
      if (projectFilter !== "all" && normalizeProjectKey(item.project_key) !== projectFilter) return false;
      if (workspaceFilter !== "all" && item.workspace_id !== workspaceFilter) return false;
      const derived = deriveSessionStatus(item, nowMs);
      if (statusFilter === "active" && derived !== "active") return false;
      if (statusFilter === "inactive" && !(derived === "off" || derived === "expired" || derived === "exhausted")) return false;
      if (statusFilter === "unset" && derived !== "unset") return false;
      if (statusFilter === "unlimited" && !isAlreadyActiveUnlimited(item)) return false;
      if (statusFilter === "sensitive" && !isSensitiveSession(item)) return false;
      if (normalizedQuery) {
        const haystack = `${item.title} ${item.workspace_name} ${item.project_key} ${item.session_id}`.toLowerCase();
        if (!haystack.includes(normalizedQuery)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.session_id === currentSessionId && b.session_id !== currentSessionId) return -1;
      if (b.session_id === currentSessionId && a.session_id !== currentSessionId) return 1;
      return 0;
    });

  const itemById = new Map(items.map(item => [item.session_id, item]));
  const selectedSet = new Set(selectedIds);
  const selectedItems = selectedIds.map(id => itemById.get(id)).filter((item): item is SessionAutoApproveSummary => Boolean(item));
  const overBulkLimit = selectedItems.length > MAX_BULK_TARGETS;

  const filteredAllSelected = filteredItems.length > 0 && filteredItems.every(item => selectedSet.has(item.session_id));
  const filteredSelectedCount = filteredItems.filter(item => selectedSet.has(item.session_id)).length;

  const listReadyForEditor = listComplete && !loading && !loadingMore && !listError;
  const listReadyForBulk = scope === "work" && listReadyForEditor;

  function toggleSelection(sessionId: string, checked: boolean) {
    setSelectedIds(prev => {
      if (checked) return prev.includes(sessionId) ? prev : [...prev, sessionId];
      return prev.filter(id => id !== sessionId);
    });
    clearBulkConfirmation();
  }

  function selectAllFiltered(checked: boolean) {
    if (checked) {
      const next = new Set(selectedIds);
      for (const item of filteredItems) next.add(item.session_id);
      setSelectedIds(Array.from(next));
    } else {
      const filteredSet = new Set(filteredItems.map(item => item.session_id));
      setSelectedIds(prev => prev.filter(id => !filteredSet.has(id)));
    }
    clearBulkConfirmation();
  }

  function toggleProjectSelection(projectKey: string) {
    const projectIds = items
      .filter(item => normalizeProjectKey(item.project_key) === projectKey)
      .map(item => item.session_id);
    if (projectIds.length === 0) return;
    const allInProjectSelected = projectIds.every(id => selectedSet.has(id));
    if (allInProjectSelected) {
      const removeSet = new Set(projectIds);
      setSelectedIds(prev => prev.filter(id => !removeSet.has(id)));
    } else {
      const next = new Set(selectedIds);
      for (const id of projectIds) next.add(id);
      setSelectedIds(Array.from(next));
    }
    clearBulkConfirmation();
  }

  function openBulkConfirm(action: BulkAction) {
    if (!listReadyForBulk || !listCompleteRef.current || scope !== "work" || selectedItems.length === 0 || overBulkLimit || bulkBusy) return;
    const snapshotItems: SessionAutoApproveSummary[] = [];
    const snapshotTargets: BulkTargetPayload[] = [];
    const seen = new Set<string>();
    for (const item of selectedItems) {
      if (seen.has(item.session_id)) continue;
      seen.add(item.session_id);
      const cloned = cloneSummary(item);
      snapshotItems.push(cloned);
      snapshotTargets.push({
        session_id: cloned.session_id,
        policy_id: cloned.policy_id,
        enabled: cloned.enabled,
        used_count: cloned.used_count,
      });
    }
    if (snapshotTargets.length === 0 || snapshotTargets.length > MAX_BULK_TARGETS) return;
    setBulkError(null);
    setBulkResult(null);
    setIncludeInactive(false);
    setBulkSnapshot({
      scope: "work",
      action,
      listGeneration: listGenerationRef.current,
      items: snapshotItems,
      targets: snapshotTargets,
    });
  }

  function cancelBulkConfirm() {
    clearBulkConfirmation();
  }

  // Option 2 ("2안 일반 무제한"):
  // - Preserves allowed scope and used_count on normal policies.
  // - Unset sessions, when separately included via include_inactive, start read-only.
  // - Sensitive policies (high-risk categories, allow_any, manual exceptions) are FORBIDDEN from converting to unlimited.
  const bulkAction = bulkSnapshot?.action ?? null;
  const snapshotItems = bulkSnapshot?.items ?? [];
  const sensitiveInSnapshot = snapshotItems.filter(isSensitiveSession);
  const sensitiveReasonsSummary = Array.from(new Set(sensitiveInSnapshot.flatMap(getSensitiveReasons)));
  const nonSensitiveInSnapshot = snapshotItems.filter(item => !isSensitiveSession(item));

  const normalActiveSelected = nonSensitiveInSnapshot.filter(item => item.policy_id !== null && item.enabled);
  const alreadyUnlimitedSelected = normalActiveSelected.filter(isAlreadyActiveUnlimited);
  const normalUnsetSelected = nonSensitiveInSnapshot.filter(item => item.policy_id === null);
  const normalDisabledSelected = nonSensitiveInSnapshot.filter(item => item.policy_id !== null && !item.enabled);
  const normalInactiveTotalCount = normalUnsetSelected.length + normalDisabledSelected.length;

  const activeAllInSnapshot = snapshotItems.filter(item => item.policy_id !== null && item.enabled);
  const unsetAllInSnapshot = snapshotItems.filter(item => item.policy_id === null);
  const disabledAllInSnapshot = snapshotItems.filter(item => item.policy_id !== null && !item.enabled);

  const eligibleForUnlimited = bulkAction === "unlimited"
    ? nonSensitiveInSnapshot.filter(item => (item.policy_id !== null && item.enabled) || includeInactive)
    : [];
  const appliedItems = bulkAction === "unlimited" ? eligibleForUnlimited : snapshotItems;
  const excludedInactiveItems = bulkAction === "unlimited" && !includeInactive
    ? [...normalUnsetSelected, ...normalDisabledSelected]
    : [];
  const excludedSensitiveItems = bulkAction === "unlimited" ? sensitiveInSnapshot : [];
  const totalExcludedCount = excludedInactiveItems.length + excludedSensitiveItems.length;

  const onlySensitiveSelected = bulkAction === "unlimited" && snapshotItems.length > 0 && nonSensitiveInSnapshot.length === 0;
  const needsInactiveAck = bulkAction === "unlimited" && !onlySensitiveSelected && normalActiveSelected.length === 0 && normalInactiveTotalCount > 0 && !includeInactive;
  const snapshotValid = Boolean(
    bulkSnapshot
    && bulkSnapshot.scope === "work"
    && scope === "work"
    && bulkSnapshot.listGeneration === listGenerationRef.current
    && listReadyForBulk
    && listCompleteRef.current,
  );
  const canConfirmBulk = snapshotValid && appliedItems.length > 0 && appliedItems.length <= MAX_BULK_TARGETS && !bulkBusy && !needsInactiveAck;

  async function executeBulk() {
    if (!bulkSnapshot || !canConfirmBulk || bulkController.current) return;
    if (bulkSnapshot.scope !== "work" || scope !== "work" || bulkSnapshot.listGeneration !== listGenerationRef.current || !listCompleteRef.current) {
      clearBulkConfirmation();
      return;
    }
    const appliedIds = new Set(appliedItems.map(item => item.session_id));
    const dedupedTargets = bulkSnapshot.targets.filter(target => appliedIds.has(target.session_id));
    if (dedupedTargets.length === 0 || dedupedTargets.length > MAX_BULK_TARGETS) return;

    const actionToRun = bulkSnapshot.action;
    const includesCurrent = dedupedTargets.some(target => target.session_id === currentSessionId);
    const controller = new AbortController();
    bulkController.current = controller;
    setBulkBusy(true);
    setBulkError(null);
    setBulkResult(null);

    try {
      const payload: BulkAutoApproveRequest = {
        scope: "work",
        action: actionToRun,
        targets: dedupedTargets,
        include_inactive: actionToRun === "unlimited" ? includeInactive : false,
        confirm_sensitive: false,
      };
      const result = await chatApi<BulkAutoApproveResponse>("/chat/auto-approve-policies/bulk", {
        method: "POST",
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setBulkResult({ action: actionToRun, changed: result.changed, unchanged: result.unchanged });
      clearBulkConfirmation();
      setEditingSessionId(null);
      setSelectedIds([]);
      if (includesCurrent) onCurrentSessionChanged?.();
      if (isOpenRef.current) {
        await fetchScope("work", { preserveBulkNotice: true });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      const classified = classifyError(error, "bulk");
      setBulkError(classified);
      if (classified.kind === "conflict") {
        clearBulkConfirmation({ keepError: true });
        setEditingSessionId(null);
        if (isOpenRef.current) {
          await fetchScope("work", { preserveBulkNotice: true });
        }
      }
    } finally {
      if (bulkController.current === controller) {
        bulkController.current = null;
        setBulkBusy(false);
      }
    }
  }

  const editingItem = editingSessionId ? itemById.get(editingSessionId) ?? null : null;

  return (
    <section aria-label="세션별 자동승인 관리" style={{ display: "grid", gap: 12, fontSize: 14 }}>
      <div style={{ ...row, justifyContent: "space-between" }}>
        <div role="group" aria-label="세션 범위 선택" style={row}>
          {(["work", "term", "test"] as const).map(value => (
            <button
              key={value}
              type="button"
              aria-pressed={scope === value}
              style={{
                ...control,
                fontWeight: scope === value ? 700 : 400,
                borderColor: scope === value ? "var(--ct-accent, var(--ct-text))" : "var(--ct-border)",
              }}
              disabled={bulkBusy}
              onClick={() => switchScope(value)}
            >
              {SCOPE_META[value].label}
            </button>
          ))}
        </div>
        <button
          type="button"
          style={control}
          disabled={loading || loadingMore || bulkBusy}
          onClick={() => void fetchScope(scope)}
        >
          목록 새로고침
        </button>
      </div>

      <p style={{ margin: 0, fontSize: 13 }}>
        {SCOPE_META[scope].description} 새 세션은 목록 갱신으로 포함되며 권한이 자동 부여되지 않습니다. 민감 권한은 일반 무제한 전환이 금지되며 조건부 사전 위임에서만 기간·횟수·대상을 한정해 허용합니다.
      </p>

      {listError && (
        <div role="alert" style={{ ...row, padding: 10, borderRadius: 8, border: "1px solid var(--ct-warning)" }}>
          <span>{listError.message}</span>
          {listError.retry && (
            <button type="button" style={control} disabled={loading} onClick={() => void fetchScope(scope)}>
              목록 다시 시도
            </button>
          )}
        </div>
      )}

      {bulkError && (
        <div role="alert" style={{ ...row, padding: 10, borderRadius: 8, border: "1px solid var(--ct-warning)" }}>
          <span>{bulkError.message}</span>
          {bulkError.retry && bulkSnapshot && canConfirmBulk && (
            <button type="button" style={control} disabled={bulkBusy} onClick={() => void executeBulk()}>
              일괄 적용 다시 시도
            </button>
          )}
        </div>
      )}

      {bulkResult && (
        <div role="status" style={{ padding: 10, borderRadius: 8, border: "1px solid var(--ct-border)" }}>
          {bulkResult.action === "unlimited" ? "일반 무제한 일괄 적용 완료" : "일괄 해제 완료"}: 변경 {bulkResult.changed}건 · 무변경 {bulkResult.unchanged}건 (기존 대기 카드 소급 실행 없음)
        </div>
      )}

      {loading && (
        <p role="status" style={{ margin: 0 }}>
          {SCOPE_META[scope].label} 세션을 불러오는 중입니다.{loadedPages > 0 ? ` (${items.length}개 수집됨)` : ""}
        </p>
      )}

      {/* Search, Project, Workspace & Status filters */}
      <div style={row}>
        <label htmlFor={searchInputId} style={{ display: "grid", gap: 4, flex: "1 1 180px", minWidth: 160 }}>
          <span>세션·프로젝트 검색</span>
          <input
            id={searchInputId}
            type="search"
            value={searchQuery}
            placeholder="세션 이름, 프로젝트, 워크스페이스, ID 검색"
            style={control}
            onChange={event => setSearchQuery(event.target.value)}
          />
        </label>
        <label htmlFor={projectSelectId} style={{ display: "grid", gap: 4, flex: "0 1 160px", minWidth: 130 }}>
          <span>프로젝트</span>
          <select
            id={projectSelectId}
            value={projectFilter}
            style={control}
            onChange={event => setProjectFilter(event.target.value)}
          >
            <option value="all">전체 프로젝트</option>
            {projects.map(([key, count]) => (
              <option key={key} value={key}>{key} ({count})</option>
            ))}
          </select>
        </label>
        <label htmlFor={workspaceSelectId} style={{ display: "grid", gap: 4, flex: "0 1 160px", minWidth: 130 }}>
          <span>워크스페이스</span>
          <select
            id={workspaceSelectId}
            value={workspaceFilter}
            style={control}
            onChange={event => setWorkspaceFilter(event.target.value)}
          >
            <option value="all">전체 워크스페이스</option>
            {workspaces.map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </select>
        </label>
        <label htmlFor={statusSelectId} style={{ display: "grid", gap: 4, flex: "0 1 180px", minWidth: 140 }}>
          <span>상태 필터</span>
          <select
            id={statusSelectId}
            value={statusFilter}
            style={control}
            onChange={event => setStatusFilter(event.target.value as PolicyStatusFilter)}
          >
            {STATUS_FILTER_OPTIONS.map(option => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
      </div>

      {/* Quick project selection chips for work scope */}
      {scope === "work" && projects.length > 0 && (
        <div role="group" aria-label="프로젝트별 빠른 선택" style={row}>
          <span style={{ fontSize: 12, opacity: 0.85 }}>프로젝트 단위 선택:</span>
          {projects.map(([key, count]) => {
            const projectIds = items.filter(item => normalizeProjectKey(item.project_key) === key).map(item => item.session_id);
            const allSelectedInProject = projectIds.length > 0 && projectIds.every(id => selectedSet.has(id));
            return (
              <button
                key={key}
                type="button"
                aria-pressed={allSelectedInProject}
                disabled={bulkBusy || !listReadyForBulk}
                style={{
                  ...control,
                  fontSize: 13,
                  fontWeight: allSelectedInProject ? 700 : 400,
                  borderColor: allSelectedInProject ? "var(--ct-accent, var(--ct-text))" : "var(--ct-border)",
                }}
                onClick={() => toggleProjectSelection(key)}
              >
                {key} 선택 ({count})
              </button>
            );
          })}
        </div>
      )}

      {/* Selection & Bulk actions toolbar */}
      <div style={{ ...row, justifyContent: "space-between", padding: "8px 10px", borderRadius: 8, border: "1px solid var(--ct-border)" }}>
        <div style={row}>
          <label style={checkLabel}>
            <input
              type="checkbox"
              checked={filteredAllSelected}
              disabled={filteredItems.length === 0 || bulkBusy || scope !== "work"}
              ref={element => {
                if (element) element.indeterminate = filteredSelectedCount > 0 && !filteredAllSelected;
              }}
              onChange={event => selectAllFiltered(event.target.checked)}
            />
            {`검색 결과 전체 선택 (${filteredItems.length}개)`}
          </label>
          <span role="status">
            선택 {selectedItems.length}개 / 총 {items.length}개
          </span>
          {selectedItems.length > 0 && (
            <button
              type="button"
              style={control}
              disabled={bulkBusy}
              onClick={() => {
                setSelectedIds([]);
                cancelBulkConfirm();
              }}
            >
              선택 해제
            </button>
          )}
        </div>
        <div style={row}>
          <button
            type="button"
            style={control}
            disabled={selectedItems.length === 0 || overBulkLimit || bulkBusy || !listReadyForBulk}
            onClick={() => openBulkConfirm("unlimited")}
          >
            선택 일반 무제한 적용
          </button>
          <button
            type="button"
            style={control}
            disabled={selectedItems.length === 0 || overBulkLimit || bulkBusy || !listReadyForBulk}
            onClick={() => openBulkConfirm("disable")}
          >
            선택 일괄 해제
          </button>
        </div>
      </div>

      {scope !== "work" && (
        <p role="note" style={{ margin: 0, fontSize: 13 }}>
          일괄 무제한·일괄 해제는 일반 업무(work) 범위 전용입니다. {SCOPE_META[scope].label} 세션은 아래 목록의 「세션 설정」에서 개별 변경하세요.
        </p>
      )}

      {overBulkLimit && (
        <p role="alert" style={{ margin: 0 }}>
          한 번의 일괄 적용은 고유 대상 최대 {MAX_BULK_TARGETS}개 세션까지만 가능합니다. 현재 {selectedItems.length}개가 선택되어 있습니다. 선택을 {MAX_BULK_TARGETS}개 이하로 줄여 주세요.
        </p>
      )}

      {/* Bulk confirmation & actual transmission target preview panel */}
      {bulkSnapshot && bulkAction && (
        <section
          aria-label={bulkAction === "unlimited" ? "일반 무제한 일괄 적용 확인" : "일괄 해제 확인"}
          style={{ display: "grid", gap: 10, padding: 12, borderRadius: 10, border: "2px solid var(--ct-warning)" }}
        >
          <strong style={{ fontSize: 15 }}>
            {bulkAction === "unlimited"
              ? `일반 업무 실제 전송 대상 ${appliedItems.length}개 세션에 일반 무제한을 적용할까요?`
              : `일반 업무 실제 전송 대상 ${appliedItems.length}개 세션의 자동승인을 일괄 해제할까요?`}
          </strong>
          <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4 }}>
            <li>
              선택 {snapshotItems.length}개 중 <strong>실제 전송 대상: {appliedItems.length}개</strong>
              {totalExcludedCount > 0 ? ` · 전송 제외: ${totalExcludedCount}개` : ""}
            </li>
            {bulkAction === "unlimited" ? (
              <>
                <li>
                  일반 활성 대상: {normalActiveSelected.length}개
                  {alreadyUnlimitedSelected.length > 0 ? ` (이미 무기한·무제한 ${alreadyUnlimitedSelected.length}개는 무변경)` : ""}
                </li>
                <li>
                  일반 비활성 대상 — 꺼짐·만료·소진: {normalDisabledSelected.length}개 · 미설정: {normalUnsetSelected.length}개
                  {includeInactive ? " (포함 동의됨)" : " (미동의 시 전송 제외)"}
                </li>
                <li>각 일반 세션의 기존 허용·제외 범위와 사용량(used_count)은 그대로 보존됩니다.</li>
                {includeInactive && normalUnsetSelected.length > 0 && (
                  <li>미설정 세션은 별도 포함 시 읽기 전용으로만 시작합니다.</li>
                )}
                <li>민감 권한(고위험·전부 자동승인·수동 예외)이 있는 세션은 일반 무제한 전환이 금지되어 전송 대상에서 제외됩니다.</li>
              </>
            ) : (
              <li>
                현재 켜짐: {activeAllInSnapshot.length}개 · 꺼짐/만료/소진: {disabledAllInSnapshot.length}개 · 미설정: {unsetAllInSnapshot.length}개
              </li>
            )}
            <li>일괄 조작은 기존 대기 중인 승인 카드를 소급 승인하거나 소급 실행하지 않습니다.</li>
          </ul>

          {bulkAction === "unlimited" && excludedSensitiveItems.length > 0 && (
            <div
              role={onlySensitiveSelected ? "alert" : "note"}
              style={{ display: "grid", gap: 6, padding: 8, borderRadius: 6, border: "1px solid var(--ct-warning)" }}
            >
              <strong style={{ color: "var(--ct-warning)" }}>
                민감 권한 무제한 전환 금지 — {excludedSensitiveItems.length}개 세션 전송 제외
              </strong>
              <p style={{ margin: 0, fontSize: 13 }}>
                제외 사유({sensitiveReasonsSummary.join(", ")}):{" "}
                {excludedSensitiveItems.slice(0, 5).map(item => `${displayTitle(item.title)}(${normalizeProjectKey(item.project_key)})`).join(", ")}
                {excludedSensitiveItems.length > 5 ? ` 외 ${excludedSensitiveItems.length - 5}개` : ""}
              </p>
              <div style={{ ...row, fontSize: 13 }}>
                <span>민감 권한은 일반 무제한으로 전환할 수 없으며, 조건부 사전 위임에서 기간·횟수·대상을 한정해 설정해야 합니다.</span>
                {onOpenDelegationTab && (
                  <button type="button" style={control} onClick={onOpenDelegationTab}>
                    조건부 사전 위임 열기
                  </button>
                )}
              </div>
            </div>
          )}

          {bulkAction === "unlimited" && excludedInactiveItems.length > 0 && (
            <p style={{ margin: 0, fontSize: 13 }}>
              비활성 미동의 제외 {excludedInactiveItems.length}개: 미설정 {normalUnsetSelected.length}개 · 꺼짐/만료/소진 {normalDisabledSelected.length}개
            </p>
          )}

          {bulkAction === "unlimited" && normalInactiveTotalCount > 0 && (
            <label style={checkLabel}>
              <input
                type="checkbox"
                checked={includeInactive}
                disabled={bulkBusy}
                onChange={event => setIncludeInactive(event.target.checked)}
              />
              <span>
                미설정({normalUnsetSelected.length}개)·꺼짐/만료/소진({normalDisabledSelected.length}개) 일반 세션도 함께 활성화합니다 (미설정은 읽기 전용으로만 시작)
              </span>
            </label>
          )}

          {/* Actual transmission target preview */}
          <div style={{ display: "grid", gap: 6, padding: 8, borderRadius: 6, border: "1px solid var(--ct-border)", fontSize: 13 }}>
            <strong>실제 전송대상 미리보기 ({appliedItems.length}개):</strong>
            {appliedItems.length === 0 ? (
              <span>실제 전송될 대상 세션이 없습니다.</span>
            ) : (
              <>
                <div>
                  {appliedItems.slice(0, 10).map(item => `${displayTitle(item.title)}(${normalizeProjectKey(item.project_key)} · ${shortSessionId(item.session_id)})`).join(", ")}
                </div>
                {appliedItems.length > 10 && (
                  <details>
                    <summary style={{ cursor: "pointer", minHeight: 44, display: "inline-flex", alignItems: "center" }}>
                      나머지 {appliedItems.length - 10}개 전송 대상 모두 보기
                    </summary>
                    <div style={{ marginTop: 4 }}>
                      {appliedItems.slice(10).map(item => `${displayTitle(item.title)}(${normalizeProjectKey(item.project_key)} · ${shortSessionId(item.session_id)})`).join(", ")}
                    </div>
                  </details>
                )}
              </>
            )}
          </div>

          {needsInactiveAck && (
            <p role="alert" style={{ margin: 0 }}>
              일반 활성 세션이 없습니다. 미설정·비활성 일반 세션을 포함하려면 위의 비활성 포함 동의 체크란을 선택하세요.
            </p>
          )}

          <div style={row}>
            <button
              type="button"
              style={control}
              disabled={!canConfirmBulk}
              onClick={() => void executeBulk()}
            >
              {bulkBusy ? "적용 중..." : bulkAction === "unlimited" ? "확인 후 일괄 적용" : "확인 후 일괄 해제"}
            </button>
            <button type="button" style={control} disabled={bulkBusy} onClick={cancelBulkConfirm}>
              취소
            </button>
          </div>
        </section>
      )}

      {/* Selected session inline editor (reuses single-session editor without navigating away) */}
      {editingItem && (
        <section
          aria-label={`선택 세션 자동승인 편집: ${displayTitle(editingItem.title)}`}
          style={{ display: "grid", gap: 10, padding: 12, borderRadius: 10, border: "2px solid var(--ct-border)" }}
        >
          <div style={{ ...row, justifyContent: "space-between" }}>
            <div>
              <strong>개별 세션 설정: {displayTitle(editingItem.title)}</strong>
              <div style={{ fontSize: 12 }}>
                {editingItem.workspace_name || "워크스페이스 미지정"} · {normalizeProjectKey(editingItem.project_key)} · ID {shortSessionId(editingItem.session_id)}
                {editingItem.session_id === currentSessionId ? " · 현재 세션" : ""}
              </div>
            </div>
            <button type="button" style={control} onClick={() => { editorGenerationRef.current += 1; setEditingSessionId(null); }}>
              편집 닫기
            </button>
          </div>
          <SessionAutoApproveEditor
            key={editingItem.session_id}
            sessionId={editingItem.session_id}
            sessionLabel={`${displayTitle(editingItem.title)} (${editingItem.workspace_name || normalizeProjectKey(editingItem.project_key)})`}
            isOtherSession={true}
            active={open}
            isValid={(() => {
              const generation = listGenerationRef.current;
              const editorGeneration = editorGenerationRef.current;
              return () => isOpenRef.current && listCompleteRef.current && listGenerationRef.current === generation && editorGenerationRef.current === editorGeneration;
            })()}
            onConflict={() => {
              clearBulkConfirmation({ keepError: true });
              setEditingSessionId(null);
              if (editingItem.session_id === currentSessionId) onCurrentSessionChanged?.();
              if (isOpenRef.current) {
                void fetchScope(scope, { preserveBulkNotice: true });
              }
            }}
            onSaved={() => {
              clearBulkConfirmation({ keepError: true });
              if (editingItem.session_id === currentSessionId) onCurrentSessionChanged?.();
              void fetchScope(scope, { preserveBulkNotice: true });
            }}
          />
        </section>
      )}

      {/* Session list */}
      {!loading && filteredItems.length === 0 && !listError && (
        <p style={{ margin: 0 }}>조건에 맞는 세션이 없습니다.</p>
      )}

      <div style={{ display: "grid", gap: 8 }}>
        {filteredItems.map(item => {
          const derived = deriveSessionStatus(item, nowMs);
          const isCurrent = item.session_id === currentSessionId;
          const title = displayTitle(item.title);
          const isDuplicateTitle = (titleCounts.get(title) ?? 0) > 1;
          const sensitiveReasons = getSensitiveReasons(item);
          const readExcluded = item.excluded_categories.includes("read_only");
          const nonHighAllowed = item.allowed_categories.filter(key => !isHighRiskCategory(key));
          const projectLabel = normalizeProjectKey(item.project_key);

          return (
            <article
              key={item.session_id}
              style={{
                display: "grid",
                gap: 6,
                padding: 10,
                borderRadius: 8,
                border: isCurrent ? "2px solid var(--ct-accent, var(--ct-text))" : "1px solid var(--ct-border)",
              }}
            >
              <div style={{ ...row, justifyContent: "space-between" }}>
                <label style={{ ...checkLabel, flex: "1 1 220px" }}>
                  <input
                    type="checkbox"
                    checked={selectedSet.has(item.session_id)}
                    disabled={bulkBusy || scope !== "work"}
                    aria-label={`${title} (${item.workspace_name || projectLabel}, ${item.session_id}) 선택`}
                    onChange={event => toggleSelection(item.session_id, event.target.checked)}
                  />
                  <span style={{ display: "grid", gap: 2 }}>
                    <span style={{ ...row, gap: 6 }}>
                      <strong>{title}</strong>
                      {isCurrent && <span style={badge}>현재 세션</span>}
                      <span style={derived === "active" ? badge : { ...badge, opacity: 0.8 }}>{statusLabel(derived)}</span>
                    </span>
                    <span style={{ fontSize: 12, opacity: 0.85 }}>
                      {item.workspace_name || "워크스페이스 미지정"} · {projectLabel}
                      {isDuplicateTitle ? ` · 동명 구분 ID ${shortSessionId(item.session_id)}` : ` · ID ${shortSessionId(item.session_id)}`}
                    </span>
                  </span>
                </label>
                <button
                  type="button"
                  style={control}
                  disabled={!listReadyForEditor || bulkBusy}
                  onClick={() => { editorGenerationRef.current += 1; setEditingSessionId(prev => prev === item.session_id ? null : item.session_id); }}
                >
                  {editingSessionId === item.session_id ? "편집 중" : "세션 설정"}
                </button>
              </div>

              <div style={{ ...row, fontSize: 12 }}>
                <span>만료 {formatExpiry(item)}</span>
                <span>잔여 횟수 {formatRemainingCount(item)}</span>
                {item.policy_id === null && <span>기본 미설정</span>}
                {readExcluded && <span style={warningBadge}>읽기 도구 제외</span>}
                {nonHighAllowed.map(key => (
                  <span key={key} style={badge}>{formatCategoryLabel(key)}</span>
                ))}
                {sensitiveReasons.map(reason => (
                  <span key={reason} style={warningBadge}>민감(무제한 전환 제외): {reason}</span>
                ))}
              </div>
            </article>
          );
        })}
      </div>

      {scope !== "work" && nextAfter && (
        <div style={row}>
          <button
            type="button"
            style={control}
            disabled={loading || loadingMore || bulkBusy}
            onClick={() => void fetchScope(scope, { appendAfter: nextAfter })}
          >
            {loadingMore ? "불러오는 중..." : "다음 페이지 더 보기"}
          </button>
          <span style={{ fontSize: 12 }}>현재 {items.length}개 표시됨</span>
        </div>
      )}
    </section>
  );
}
