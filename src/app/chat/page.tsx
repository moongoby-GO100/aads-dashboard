// AADS-dashboard-rebuild: refactored
"use client";
import { endDirectSend, hasNewFinalAi as isNewFinalAi, isDirectSendProtected, type DirectSend } from "@/features/chat/turn-status/turnStatus";
import { type SessionCanonicalDocument } from "@/lib/canonicalDocumentWorkflow";

import DesignIntakeCard from "@/components/chat/DesignIntakeCard";
import CanonicalApprovalCards, { canonicalReferencesFromTools } from "@/components/chat/CanonicalApprovalCards";

import React, { useState, useEffect, useLayoutEffect, useRef, startTransition, useCallback, useMemo, memo } from "react";
import { createPortal } from "react-dom";
import ChatInput, { ChatInputHandle } from "./ChatInput";
import ChatSidebar from "./ChatSidebar";
import SessionEffortControl from "./SessionEffortControl";
import { agyDisplayName, groupAgyModels } from "@/lib/agyModelDisplay";
import SessionAutoApproveCard from "@/components/chat/SessionAutoApproveCard";
import QueuedRelayList from "@/components/chat/QueuedRelayList";
import AutoApproveExpiredCard from "@/components/chat/AutoApproveExpiredCard";
import InterruptReceiptCard from "./InterruptReceiptCard";
import { useInterruptLifecycle } from "./useInterruptLifecycle";
import type { InterruptLifecycleItem } from "@/lib/chat/interruptLifecycle";
import ChatArtifactPanel from "./ChatArtifactPanel";
import { ChatModelSaveQueue, saveChatModelFenced } from "@/lib/chatModelSave";
import { readCache as readModelRegistryCache, writeCache as writeModelRegistryCache } from "@/lib/modelRegistry";
import { filterLatestModels, type ModelLatestMetadata } from "@/lib/modelLatest";
import { orderChatModels, type ChatModelDates } from "@/lib/chatModelOrder";
import { useModelLatestPreference } from "@/components/ModelLatestToggle";
import { CodePanel } from "@/components/CodePanel";
import { GoalPanel } from "@/components/GoalPanel";
import { MockupReviewPanel } from "@/components/MockupReviewPanel";
import { returnToMockupComposer } from "@/lib/mockupComposerReturn";
import { MockupTargetBar } from "@/components/MockupTargetBar";
import { mockupTargetStore, registerMockupChangeAfterSend, captureMockupUiFence } from "@/lib/mockupTargetStore";
import { useMockupChatTargets } from "@/app/chat/useMockupChatTargets";
import { MockupReviewBadge } from "@/components/MockupReviewBadge";
import { GoalStrip } from "@/components/chat/GoalStrip";
import { DormancyCard } from "@/components/chat/DormancyCard";
import {
  STRIP_OPEN_STATUSES, cleanupCandidates, dormancyCardState, freshSignals, mergeStripSignals, pausedAutoApprovalGoals,
  shouldShowGoalStrip, summarizeOpenGoals,
  type GoalSignal, type StripGoal,
} from "@/lib/goalStrip";
import { candidatesVersionOf, type TriageApplyBody } from "@/lib/goalTriage";
import { useDiffApproval } from "@/hooks/useDiffApproval";
import "@/styles/code-editor.css";
import MemoryContextBar from "@/components/chat/MemoryContextBar";
import SessionSummaryCard from "@/components/chat/SessionSummaryCard";
import ConfidenceBadge from "@/components/chat/ConfidenceBadge";
import VaultCredentialCard, { type VaultCredentialCardData } from "@/components/chat/VaultCredentialCard";
import { ApprovalCardError, HighRiskConfirmDialog } from "@/components/chat/ApprovalHighRisk";
import { ApprovalSelectAll } from "@/components/chat/ApprovalSelectAll";
import {
  enqueueHighRisk, getApprovalSelection, pruneHighRisk, runApprovalDecision, SINGLE_APPROVAL_GRANT,
  toggleApprovalSelection, type HighRiskRequest,
} from "@/lib/approvalDecision";
import AutomationDraftCard from "@/components/chat/AutomationDraftCard";
import { useAutomationDraftCards } from "@/features/chat/automation/useAutomationDraftCards";
import { parseRunConfirmationText, type RunConfirmation } from "@/lib/automationRunConfirm";
import ChatOpsDock from "@/components/chat/ChatOpsDock";
import ShortcutHelp from "@/components/chat/ShortcutHelp";
import UsageBar from "@/components/chat/UsageBar";
import DiscussionPanel from "@/components/chat/DiscussionPanel";
import { useVersionCheck } from "@/hooks/useVersionCheck";
import UpdateBanner from "@/components/UpdateBanner";
import { getMe, type CurrentUser } from "@/lib/auth";
import {
  getBrowserPushPermission,
  registerOhvisPushNotifications,
  showLocalChatNotification,
  type PushNotificationStatus,
} from "@/services/pushNotifications";
import {
  cancelVoiceAlerts,
  getVoiceAlertsEnabled,
  isVoiceAlertSupported,
  setVoiceAlertsEnabled,
  speakChatAlert,
  warmUpVoiceAlerts,
  type VoiceAlertKind,
} from "@/services/voiceAlerts";
import { Workspace, ChatSession, ChatMessage, Artifact, Theme, ArtifactMode, ArtifactTab, ScreenSize, DARK, LIGHT } from "./types";
import TodoPanel from "./TodoPanel";
import { useSessionTodos } from "./useSessionTodos";
import { BASE_URL, authHdrs, chatApi, chatApiThrottled, releaseChatBootGate, uploadChatFile } from "./api";
import type { ChatResponseMode } from "@/services/chatApi";
import { processInline, MarkdownBlock, StreamingMarkdownBlock, type DocumentLinkHandler } from "./MarkdownRenderer";
import SectionCardContent, { detectCrfSections } from "@/components/chat/SectionCardContent";
import { emitChatSessionTitleChange } from "@/lib/pageTitleEvents";
import { allowReplyReplacement, shouldQueueAdditionalInstruction } from "@/lib/chatReplacementGuard";
import {
  removeFirstQueuedInterrupt,
  removeOptimisticInterruptMessage,
} from "@/lib/chatInterruptReceipt";
import { isPreviewableTextFile, normalizeDocumentRouteParams } from "@/lib/documentLinks";
import {
  canonicalContentPath,
  canonicalDetailPath,
  canonicalDisplayTitle,
  canonicalStatusLabel,
  contentFromDetail,
  parseCanonicalDocHref,
  type CanonicalContentResponse,
  type CanonicalDetailResponse,
  type CanonicalDocRef,
} from "@/lib/canonicalDocLinks";
import { artifactMatchesTab, artifactTabForArtifact, isDirectiveDraftArtifact } from "./directiveArtifacts";
import { type ChatFollowMode } from "@/lib/chatScrollPolicy";
import { useToolLogFollow } from "@/features/chat/viewport/useToolLogFollow";
import {
  ChatViewportController,
  createDomChatViewportAdapter,
  type ChatViewportReason,
  type MessageViewportAnchor,
} from "@/features/chat/viewport/chatViewportController";
import { captureChatRuntimeFeatures, adaptLegacyExecutionPhase, deriveChatCapabilities } from "@/features/chat/domain/capabilities";
import { mergeMessageProjection } from "@/features/chat/domain/messageReducer";
import type { ExecutionPhase } from "@/features/chat/domain/runtimeTypes";
import { createChatRuntime } from "@/features/chat/runtime/createChatRuntime";
import { SingleFlightStatusScheduler } from "@/features/chat/runtime/statusScheduler";
import { runChatCommand } from "@/features/chat/commands/durableCommandClient";
import { collectClientEnv } from "@/lib/clientEnv";
import { PANEL_BODY_FONT_PX, PANEL_SIDE_PADDING_PX, readPanelSurface } from "@/lib/chatPanelSurface";
import { chatHashSessionId, parseGoalDeepLink, stripGoalFromUrl } from "@/lib/chatDeepLink";
import { findMockupArtifact, parseMockupDeepLink, stripMockupFromUrl, type MockupDeepLink } from "@/lib/mockupReviewModel";

const CHAT_ARTIFACT_RENDER_LIMIT = 60;
// 단계 렌더(30→80→전체). 2026-11-05 위쪽에 이전 메시지를 끼울 때 스크롤이 따라가지 않아 화면이 위로
// 밀렸다(맨 아래보다 4,497px 위). 이제 단계를 넓히기 직전에 보던 위치(앵커)를 잡고, 그린 직후 그 위치로
// 되돌린다(chatViewportController 'prepend' — 이전 대화 불러오기와 같은 방식).
// 2026-11-05 다시 끔: 위치 유지(앵커·맨 아래 따라가기)를 붙여도 헤드리스 3회 중 1회가 맨 아래보다
// 20,375px 위로 밀렸다(61fd87a6). 화면 위치 안정이 로딩 단축보다 중요하다 — 원인을 밝히기 전까지 끈다.
const PROGRESSIVE_RENDER_STEPS: readonly number[] = [];
const CHAT_ARTIFACT_FETCH_LIMIT = CHAT_ARTIFACT_RENDER_LIMIT + 1;
const AUTO_RECOVERY_DRAFT_GRACE_MS = 120000;
const COMPLETION_ALERT_DEDUPE_MAX = 200;
const COMPLETION_ACK_STORAGE_PREFIX = "aads.chat.completionAck.";
const COMPLETION_ACK_STORAGE_TTL_MS = 30 * 60 * 1000;
const ENABLE_STANDALONE_RECOVERY_BUBBLE = true;
const RECOVERABLE_RESUME_EVENT_TYPES = new Set(["resume_unavailable", "resume_timeout", "resume_error"]);
const RECOVERY_BUBBLE_TIMEOUT_MS = 90 * 1000;
const VERSION_REFRESH_VIEWPORT_KEY = "aads.chat.versionRefreshViewport.v1";

type StreamingStatusPayload = {
  is_streaming: boolean;
  just_completed?: boolean;
  stream_status?: "generating" | "tool_running" | "recovering" | "finalizing" | "completed" | "needs_continuation";
  stream_status_label?: string;
  auto_resume_seconds?: number | null;
  completion_token?: string | null;
  content_length?: number;
  tool_count?: number;
  last_tool?: string;
  partial_content?: string;
  execution_id?: string | null;
  last_event_id?: string | null;
  server_high_watermark?: string | null;
  covers_through_event_id?: string | null;
  contract_version?: number | null;
  capabilities?: string[] | null;
  placeholder_message_id?: string | null;
  placeholder_ready?: boolean;
  last_message_id?: string | null;
  message_revision?: string | null;
  placeholder_revision?: string | null;
  artifact_revision?: string | null;
  final_message_id?: string | null;
  final_message_ready?: boolean;
};

type ProjectDocContentResponse = {
  project?: string;
  file_path?: string;
  full_path?: string;
  content?: string;
  encoding?: string;
  mime_type?: string;
  format?: string;
  is_binary?: boolean;
};

type DirectiveDraftCreateResponse = {
  id: string;
  project_key: string;
  risk_level: "low" | "medium" | "high";
  current_revision: number;
  classification?: {
    generation_mode?: "generated" | "fallback";
    requires_human_review?: boolean;
  };
  artifact: Artifact;
};

type DirectiveDraftListItem = {
  id: string;
  artifact_id?: string | null;
  session_id?: string;
  project_key?: string;
  title: string;
  content: string;
  risk_level?: "low" | "medium" | "high";
  current_revision?: number;
  status?: string;
  created_at?: string;
  updated_at?: string;
};

type SessionArtifactSnapshot = {
  items: Artifact[];
  truncated: boolean;
};

function directiveDraftListArtifact(item: DirectiveDraftListItem, sessionId: string): Artifact | null {
  if (!item.artifact_id) return null;
  return {
    id: item.artifact_id,
    session_id: item.session_id || sessionId,
    artifact_type: "report",
    title: item.title.startsWith("지시 초안:") ? item.title : `지시 초안: ${item.title}`,
    content: item.content,
    metadata: {
      subtype: "directive_draft",
      draft_id: item.id,
      revision: item.current_revision || 1,
      status: item.status || "draft",
      project_key: item.project_key,
      risk_level: item.risk_level,
      requires_human_review: true,
    },
    created_at: item.updated_at || item.created_at || new Date(0).toISOString(),
  };
}

function retainArtifactWindow(items: Artifact[]): Artifact[] {
  const directives = items.filter(isDirectiveDraftArtifact);
  const recentOthers = items.filter((item) => !isDirectiveDraftArtifact(item)).slice(0, CHAT_ARTIFACT_RENDER_LIMIT);
  const byId = new Map<string, Artifact>();
  for (const item of [...directives, ...recentOthers]) {
    if (!byId.has(item.id)) byId.set(item.id, item);
  }
  return Array.from(byId.values()).sort(
    (left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime(),
  );
}

async function fetchSessionArtifactSnapshot(sessionId: string): Promise<SessionArtifactSnapshot> {
  const encodedSessionId = encodeURIComponent(sessionId);
  const [recent, directiveResponse] = await Promise.all([
    chatApi<Artifact[]>(`/chat/artifacts?session_id=${encodedSessionId}&limit=${CHAT_ARTIFACT_FETCH_LIMIT}`),
    chatApi<{ items: DirectiveDraftListItem[] }>(
      `/chat/sessions/${encodedSessionId}/directive-drafts?limit=100`,
    ).catch(() => ({ items: [] })),
  ]);
  const directives = directiveResponse.items
    .map((item) => directiveDraftListArtifact(item, sessionId))
    .filter((item): item is Artifact => item !== null);
  return {
    items: retainArtifactWindow([...recent, ...directives]),
    truncated: recent.length > CHAT_ARTIFACT_RENDER_LIMIT,
  };
}

function titleFromHref(href: string, fallback: string): string {
  const cleanFallback = fallback.trim();
  try {
    const url = new URL(href, typeof window !== "undefined" ? window.location.origin : "https://aads.newtalk.kr");
    const path = url.searchParams.get("file_path") || url.searchParams.get("path") || url.pathname;
    const name = decodeURIComponent((path.split("/").filter(Boolean).pop() || cleanFallback || "문서").replace(/\+/g, " "));
    return name || cleanFallback || "문서";
  } catch {
    const name = href.split(/[/?#]/).filter(Boolean).pop() || cleanFallback || "문서";
    try {
      return decodeURIComponent(name);
    } catch {
      return name;
    }
  }
}

function parseDocsPreviewHref(href: string): { project: string; basePath: string; filePath: string } | null {
  if (!href.startsWith("/docs?")) return null;
  const query = href.slice(href.indexOf("?") + 1).split("#", 1)[0];
  const params = new URLSearchParams(query);
  const project = params.get("project") || "";
  const basePath = params.get("base_path") || "";
  const filePath = params.get("file_path") || "";
  if (!project || !basePath || !filePath) return null;
  // AADS-CHATFILE(2026-09-10): 과거 세션 링크는 GO100/KIS/SF/NTV2 문서까지 전부 AADS
  // `/app/docs`·`/app/reports` 로 굳어져 있다. /docs 페이지와 동일한 보정을 태워
  // 옛 대화에서도 같은 문서가 열리게 한다.
  return normalizeDocumentRouteParams({ project, basePath, filePath });
}

// ── 채팅 파일 링크 로딩 보조 (AADS-CHATFILE 2026-09-10) ─────────────────────
const DOCUMENT_LINK_RETRY_DELAYS_MS = [400, 1200];
const DOCUMENT_INLINE_IMAGE_MAX_BYTES = 8 * 1024 * 1024;
const DOCUMENT_UNSUPPORTED_MESSAGE =
  "이 형식은 아티팩트 패널에서 미리보기할 수 없습니다. 메시지의 파일 링크로 내려받아 확인해 주세요.";

/** 재시도해도 소용없는 실패(권한·부재·형식)와 일시 실패를 구분하기 위한 오류 */
class DocumentLoadError extends Error {
  retryable: boolean;
  status?: number;
  constructor(message: string, retryable: boolean, status?: number) {
    super(message);
    this.name = "DocumentLoadError";
    this.retryable = retryable;
    this.status = status;
  }
}

type DocumentFailureKind = "auth" | "forbidden" | "notfound" | "network" | "server" | "unsupported" | "empty" | "other";

function documentFailureKind(error: DocumentLoadError): DocumentFailureKind {
  if (error.status === 401) return "auth";
  if (error.status === 403) return "forbidden";
  if (error.status === 404) return "notfound";
  if (error.status && error.status >= 500) return "server";
  if (error.status === undefined && error.retryable) return "network";
  if (error.message === DOCUMENT_UNSUPPORTED_MESSAGE) return "unsupported";
  if (error.message.includes("내용이 비어")) return "empty";
  return "other";
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

function describeDocumentStatus(status: number): string {
  if (status === 401) return "로그인이 만료되었습니다. 페이지를 새로고침한 뒤 다시 열어 주세요.";
  if (status === 403) return "이 문서를 열람할 권한이 없습니다.";
  if (status === 404) return "문서를 찾을 수 없습니다. 파일이 옮겨졌거나 삭제되었을 수 있습니다.";
  if (status === 413) return "문서가 너무 커서 미리보기를 만들 수 없습니다.";
  if (status === 429) return "요청이 많아 문서를 불러오지 못했습니다.";
  if (status >= 500) return "문서 서버가 일시적으로 응답하지 않습니다.";
  return `문서를 불러오지 못했습니다 (HTTP ${status}).`;
}

function toDocumentLoadError(error: unknown): DocumentLoadError {
  if (error instanceof DocumentLoadError) return error;
  if (error instanceof TypeError) {
    return new DocumentLoadError("네트워크가 끊겨 문서를 불러오지 못했습니다.", true);
  }
  const message = error instanceof Error ? error.message : "";
  const status = Number(/^(\d{3})\b/.exec(message)?.[1] || 0);
  if (status) return new DocumentLoadError(describeDocumentStatus(status), isRetryableStatus(status), status);
  return new DocumentLoadError("문서를 불러오지 못했습니다.", false);
}

/** Content-Type 이 텍스트 계열인지 (확장자 판정이 우선, 여기서는 보조로만 쓴다) */
function isTextualContentType(contentType: string): boolean {
  const value = contentType.toLowerCase();
  if (value.startsWith("text/")) return true;
  return /(json|xml|javascript|yaml|csv|markdown|x-sh|x-python|x-sql)/.test(value);
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new DocumentLoadError("이미지를 읽지 못했습니다.", false));
    reader.readAsDataURL(blob);
  });
}

function artifactTypeForDocument(title: string, mimeType?: string, format?: string): Artifact["artifact_type"] {
  const lower = title.toLowerCase();
  const mime = (mimeType || "").toLowerCase();
  const fmt = (format || "").toLowerCase();
  if (mime.includes("html") || fmt.includes("html") || lower.endsWith(".html") || lower.endsWith(".htm")) return "html_preview";
  if (lower.endsWith(".json") || lower.endsWith(".sql") || lower.endsWith(".py") || lower.endsWith(".ts") || lower.endsWith(".tsx")) return "code";
  return "report";
}

function languageForDocument(title: string, format?: string): string {
  const ext = title.toLowerCase().split(".").pop() || "";
  const fmt = (format || "").toLowerCase();
  if (fmt.includes("typescript") || ext === "ts" || ext === "tsx") return "ts";
  if (fmt.includes("javascript") || ext === "js" || ext === "jsx") return "js";
  if (fmt.includes("python") || ext === "py") return "py";
  if (fmt.includes("sql") || ext === "sql") return "sql";
  if (fmt.includes("shell") || ext === "sh") return "sh";
  if (ext === "json") return "json";
  if (ext === "css") return "css";
  return "text";
}

function buildProjectDocContentPath(params: { project: string; basePath: string; filePath: string }): string {
  const q = new URLSearchParams();
  q.set("project", params.project);
  q.set("base_path", params.basePath);
  q.set("file_path", params.filePath);
  return `/project-docs/content?${q.toString()}`;
}

function documentArtifactIdFromHref(href: string): string {
  // 긴 문서 키·개정 번호가 120자 절단으로 서로 같은 id 가 되지 않도록 전체 href 해시를 붙인다.
  let hash = 5381;
  for (let i = 0; i < href.length; i += 1) hash = ((hash * 33) ^ href.charCodeAt(i)) >>> 0;
  return `doc-link-${href.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 100)}-${hash.toString(36)}`;
}

const DOCUMENT_ATTEMPT_TIMEOUT_MS = 20_000;
const DOCUMENT_DOWNLOAD_MAX_BYTES = 25 * 1024 * 1024;
const DOCUMENT_BLOB_URL_KEEP = 3;
const documentBlobUrls: string[] = [];

/** 인증 fetch 로 받은 이진 문서를 패널 링크로 연다. 오래된 blob 은 반납해 메모리가 쌓이지 않게 한다. */
function documentBlobUrl(bytes: Uint8Array<ArrayBuffer>, mime: string): string {
  const url = URL.createObjectURL(new Blob([bytes], { type: mime || "application/octet-stream" }));
  documentBlobUrls.push(url);
  while (documentBlobUrls.length > DOCUMENT_BLOB_URL_KEEP) {
    const stale = documentBlobUrls.shift();
    if (stale) URL.revokeObjectURL(stale);
  }
  return url;
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** 정본 본문 읽기. `/content` 가 아직 배포되지 않은 서버(라우트 부재 404)면 상세 API 로 대신 읽는다. */
async function readCanonicalContent(ref: CanonicalDocRef, signal: AbortSignal): Promise<CanonicalContentResponse> {
  try {
    return await chatApi<CanonicalContentResponse>(canonicalContentPath(ref), { signal });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const routeMissing = /^404\b/.test(message) && !/document_not_found|revision_not_found/.test(message);
    if (!routeMissing) {
      if (/^404\b/.test(message)) {
        throw new DocumentLoadError(
          `정본 문서를 찾을 수 없습니다. 프로젝트(${ref.project})와 문서 키(${ref.documentKey})${ref.revision !== undefined ? `, 개정 ${ref.revision}` : ""}를 확인해 주세요.`,
          false,
          404,
        );
      }
      throw error;
    }
  }
  const detail = await chatApi<CanonicalDetailResponse>(canonicalDetailPath(ref), { signal });
  const mapped = contentFromDetail(ref, detail);
  if (!mapped) {
    throw new DocumentLoadError(
      ref.revision !== undefined
        ? `정본 문서의 개정 ${ref.revision} 본문을 지금 서버에서 열람할 수 없습니다. 최신 개정 링크로 열어 주세요.`
        : "정본 문서에 열람할 개정이 없습니다.",
      false,
      404,
    );
  }
  return mapped;
}

// 유휴 세션의 streaming-status 조회 간격 = 스케줄러 tick(1.5초) × 이 값.
// 13 → 약 19.5초. 진행 중인 세션에는 적용하지 않는다.
const IDLE_STATUS_POLL_TICKS = 13;

// ── 첫 메시지 선요청 ────────────────────────────────────────────────
//
// 2026-09-14 /chat 실측. 메시지가 화면에 뜨기까지 **세 번 왕복** 했다.
//
//   1,921 ─ 5,109  /chat/workspaces
//   5,311 ─ 8,060  /chat/sessions/{id}        ← 어느 워크스페이스인지 확인
//   8,706 ─ 9,475  /chat/messages
//
// 앞의 두 번은 "이 세션이 어느 워크스페이스에 속하나" 를 알아내는 과정이다.
// 그런데 **세션 id 는 처음부터 URL 해시에 있다**(`/chat#5090a247-...`).
// 메시지는 워크스페이스를 몰라도 바로 부를 수 있다.
//
// 그래서 해시가 있으면 즉시 요청을 걸어 두고, 나중에 세션이 정해졌을 때
// 이미 받아 둔 것을 쓴다. 앞의 두 왕복(약 6.8초)과 겹쳐진다.
//
// 결과를 못 쓰게 되는 경우(해시 세션이 삭제됐거나 다른 세션으로 전환)에는
// 조용히 버린다. 잘못된 세션의 메시지를 화면에 올리는 것보다 낫다.
type PrefetchedMessages = {
  sid: string;
  at: number;
  promise: Promise<{ messages: ChatMessage[]; next_cursor: string | null; has_more: boolean }>;
};
let _messagePrefetch: PrefetchedMessages | null = null;

function startMessagePrefetch(): void {
  if (typeof window === "undefined" || _messagePrefetch) return;
  const sid = chatHashSessionId(window.location.hash);
  // UUID 모양이 아니면 세션 id 가 아니다.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sid)) return;
  _messagePrefetch = {
    sid,
    at: Date.now(),
    promise: chatApi<{ messages: ChatMessage[]; next_cursor: string | null; has_more: boolean }>(
      `/chat/messages?session_id=${sid}&limit=120&include_streaming=true&fields=render`
    ),
  };
  // 실패해도 여기서 삼킨다. 본 경로가 다시 부른다.
  void _messagePrefetch.promise.catch(() => { _messagePrefetch = null; });
}

// PERF 2026-11-05: 한 번 쓰고 버리던 선행 조회를 짧게 재사용한다. 세션 진입 effect 가
// activeSession 갱신으로 다시 돌면(취소 후 재실행) 두 번째 실행이 같은 메시지를 또 받아,
// 메시지 표시가 약 0.8초 늦었다(헤드리스 실측: 1.23s 선행 조회 후 3.21s 재조회).
const MESSAGE_PREFETCH_REUSE_MS = 8_000;

function takeMessagePrefetch(sid: string) {
  if (_messagePrefetch && _messagePrefetch.sid === sid && Date.now() - _messagePrefetch.at < MESSAGE_PREFETCH_REUSE_MS) {
    return _messagePrefetch.promise;
  }
  _messagePrefetch = null;
  return null;
}

function streamingStatusPath(sessionId: string, ackedCompletionToken?: string | null): string {
  const ack = ackedCompletionToken ? `?acked_completion_token=${encodeURIComponent(ackedCompletionToken)}` : "";
  return `/chat/sessions/${sessionId}/streaming-status${ack}`;
}

function isCompletionStatusReadyForUi(status?: StreamingStatusPayload | null): boolean {
  if (!status?.just_completed) return false;
  if (status.final_message_ready === false) return false;
  return status.final_message_ready === true || Boolean(status.final_message_id);
}

function normalizedStreamStatusLabel(status?: StreamingStatusPayload | null, fallback = "생성중"): string {
  const label = String(status?.stream_status_label || "").trim();
  if (label) return label;
  switch (status?.stream_status) {
    case "tool_running":
      return "도구실행중";
    case "recovering":
      return "복구중";
    case "finalizing":
      return "최종저장중";
    case "completed":
      return "완료";
    case "needs_continuation":
      return "이어쓰기필요";
    case "generating":
      return "생성중";
    default:
      return fallback;
  }
}

function isAutoResumeStatus(status?: StreamingStatusPayload | null): boolean {
  return status?.stream_status === "recovering" || status?.stream_status === "needs_continuation";
}

function isLiveStreamStatusHint(status?: string | null): boolean {
  return /생성|작성|분석|사고|도구|실행|복구|재연결|이어쓰기|최종|저장/i.test(String(status || ""));
}

function loadPersistedCompletionAck(sessionId: string): string | null {
  if (typeof window === "undefined" || !sessionId) return null;
  try {
    const raw = window.localStorage.getItem(`${COMPLETION_ACK_STORAGE_PREFIX}${sessionId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string; at?: number };
    if (!parsed.token || !parsed.at || Date.now() - parsed.at > COMPLETION_ACK_STORAGE_TTL_MS) {
      window.localStorage.removeItem(`${COMPLETION_ACK_STORAGE_PREFIX}${sessionId}`);
      return null;
    }
    return parsed.token;
  } catch {
    return null;
  }
}

function savePersistedCompletionAck(sessionId: string, completionToken: string): void {
  if (typeof window === "undefined" || !sessionId || !completionToken) return;
  try {
    window.localStorage.setItem(
      `${COMPLETION_ACK_STORAGE_PREFIX}${sessionId}`,
      JSON.stringify({ token: completionToken, at: Date.now() })
    );
  } catch {
    // localStorage can be blocked in private/webview contexts; in-memory dedupe still applies.
  }
}

type AuthKeyStatus = {
  label?: string;
  key_name?: string;
  slot?: string;
  priority?: number;
  rate_limited_until?: string | null;
  is_rate_limited?: boolean;
  last_used_at?: string | null;
  last_verified_at?: string | null;
  notes?: string;
  is_current?: boolean;
};

type ApiKeyInfoState = {
  litellm?: string;
  type?: string;
  label?: string;
  cliLabel?: string;
  keyName?: string;
  slot?: string;
  relayStatus?: string;
  relayTokenAvailable?: boolean;
  keys?: AuthKeyStatus[];
};

type LlmRegistryModel = ModelLatestMetadata & ChatModelDates & {
  provider: string;
  model_id: string;
  display_name?: string;
  input_cost?: string | number | null;
  output_cost?: string | number | null;
  is_active?: boolean;
  is_selectable?: boolean;
  is_executable?: boolean;
  metadata?: Record<string, unknown> | null;
};

type ChatModelPreference = {
  preference_key?: string;
  provider?: string;
  model_id: string;
  display_order: number;
  is_hidden: boolean;
  is_favorite: boolean;
  is_pinned: boolean;
};

type SelectableModelOption = {
  id: string;
  modelId: string;
  preferenceKey: string;
  name: string;
  provider: string;
  cost: string;
  isActive: boolean;
  isPinned?: boolean;
  isFavorite?: boolean;
  isHidden?: boolean;
};

type DesignScreenOption = {
  id: string;
  route?: string;
  name?: string;
  purpose?: string;
  component_paths?: unknown[];
};

type DesignRequestCreateResponse = {
  request?: {
    id: string;
    project_key?: string;
    screen_id?: string | null;
    user_prompt?: string;
    request_type?: string;
    status?: string;
  };
};

// 스트리밍 표시 주기. 초당 약 10회 — 사람 눈에 "이어서 써진다" 고 보이는
// 하한이 대략 초당 8회다 (2026-09-16 대표님 지적으로 450/900ms 에서 내렸다).
const STREAM_DRAIN_TICK_MS = 100;
const STREAM_FLUSH_MIN_INTERVAL_MS = 90;

const INITIAL_GATEWAY_RETRY_LIMIT = 30;
const INITIAL_GATEWAY_RETRY_DELAY_MS = 5000;
const PROVIDER_CAPACITY_OR_LIMIT_MARKERS = [
  "selected model is at capacity",
  "model is at capacity",
  "please try a different model",
  "you've hit your limit",
  "you have hit your limit",
  "hit your limit",
  "limit reached",
  "rate limit reached",
  "insufficient quota",
  "current quota",
];

function isProviderCapacityOrLimitText(value: string): boolean {
  const lowered = String(value || "").toLowerCase();
  return PROVIDER_CAPACITY_OR_LIMIT_MARKERS.some((marker) => lowered.includes(marker))
    || (lowered.includes("resets ") && lowered.includes("limit"));
}

function formatChatDocumentTitle(session?: ChatSession | null): string {
  const title = String(session?.title || "").replace(/\s+/g, " ").trim();
  return `${title || "AI Chat"} | AADS Chat`;
}

const LEGACY_CANONICAL_DISPLAY_MODEL_ID: Record<string, string> = {
  "claude-sonnet": "claude-sonnet-4-6",
  "claude-opus": "claude-opus-5",
  "claude-opus-46": "claude-opus-4-6",
  "claude-haiku": "claude-haiku-4-5-20251001",
};
const LEGACY_MODEL_ID_ALIASES: Record<string, string> = {
  auto: "mixture",
  mixture: "mixture",
  "claude-sonnet-4-6": "claude-sonnet",
  "claude-sonnet-4-5": "claude-sonnet",
  "claude-3-5-sonnet-20241022": "claude-sonnet",
  "claude-3-sonnet-20240229": "claude-sonnet",
  "claude-2.1": "claude-sonnet",
  "claude-opus-5": "claude-opus",
  "claude-opus-4-8": "claude-opus",
  "claude-opus-4-7": "claude-opus",
  "claude-opus-4-5": "claude-opus",
  "claude-3-opus-20240229": "claude-opus",
  "claude-opus-4-6": "claude-opus-46",
  "claude-haiku-4-5": "claude-haiku",
  "claude-haiku-4-5-20251001": "claude-haiku",
  "claude-3-5-haiku-20241022": "claude-haiku",
  "claude-3-haiku-20240307": "claude-haiku",
};
const DEFAULT_RUNTIME_MODEL = "claude-sonnet";

const DESIGN_REQUEST_TYPE_LABELS: Record<string, string> = {
  spacing_density: "밀도/간격",
  visual_hierarchy: "시각 위계",
  color_brand: "색상/브랜드",
  typography: "타이포그래피",
  component_consistency: "컴포넌트 일관성",
  responsive: "반응형",
  interaction: "인터랙션",
  content_clarity: "문구 명확성",
  workflow_layout: "업무 흐름",
  other: "기타",
};

const RESPONSE_MODE_PLAN_HINT = "읽기·분석·계획만 수행하며 파일 수정, 명령 실행 등 실행은 차단됩니다.";

const DEFAULT_ROLE_OPTIONS = [
  { id: "GeneralAssistant", label: "General" },
  { id: "CEO", label: "CEO" },
  { id: "CTO", label: "CTO" },
  { id: "PM", label: "PM" },
  { id: "VibeCodingLead", label: "VibeCoding" },
  { id: "GrowthContentStrategist", label: "Growth" },
  { id: "ResearchAnalyst", label: "Analyst" },
  { id: "UXProductDesigner", label: "UX" },
  { id: "Developer", label: "Dev" },
  { id: "QA", label: "QA" },
  { id: "Ops", label: "Ops" },
  { id: "AIMLEngineer", label: "AI/ML" },
  { id: "DataEngineer", label: "Data" },
  { id: "JudgeEvaluator", label: "Judge" },
  { id: "PromptContextHarnessEngineer", label: "Harness" },
  { id: "PromptEngineer", label: "Prompt" },
  { id: "SRE", label: "SRE" },
  { id: "RiskComplianceOfficer", label: "Risk" },
  { id: "SecurityPrivacyOfficer", label: "Security" },
  { id: "BrandMarketingLead", label: "Brand" },
  { id: "CustomerSuccessLead", label: "CS" },
  { id: "FinanceFundraisingLead", label: "Finance" },
  { id: "GTMStrategist", label: "GTM" },
  { id: "LegalIPAdvisor", label: "Legal" },
  { id: "PricingMonetizationStrategist", label: "Pricing" },
  { id: "RevenueOperationsAnalyst", label: "RevOps" },
  { id: "SalesPartnershipLead", label: "Sales" },
  { id: "AIImageGenerationAdmin", label: "ImageAdmin" },
  { id: "RealTradingExpert", label: "Trading" },
];

function isChatSendTargetAligned(
  target: string | null | undefined,
  hashSessionId: string | null,
  messageSessionIds: string[],
): boolean {
  if (!target) return !hashSessionId && messageSessionIds.length === 0;
  return hashSessionId === target && messageSessionIds.every((id) => id === target);
}

const LOCAL_MESSAGE_PREFIXES = ["tmp-", "ai-", "stopped-", "interrupt-"];
type ChatToolEvent = NonNullable<ChatMessage["tools_called"]>[number];

function normalizeQueuedInterruptDisplayContent(content: string): string {
  return String(content || "")
    .replace(/^💬\s*\*\*\[추가 지시\]\*\*\s*/, "")
    .replace(/^\[추가 지시\]\s*/, "")
    .replace(/\s*📎\s*\d+개 파일\s*$/, "")
    .trim();
}

function isUserInterruptMessage(message: ChatMessage): boolean {
  if (message.role !== "user") return false;
  if (
    message.intent === "queued_interrupt" ||
    message.intent === "interrupt_queued" ||
    message.intent === "interrupt_applied" ||
    message.intent === "interrupt_completed" ||
    message.intent === "recovered_interrupt" ||
    message.intent === "interrupt_cancelled" ||
    message.intent === "interrupt_needs_confirm" ||
    message.intent === "interrupt_confirmed" ||
    message.intent === "interrupt_expired"
  ) return true;
  // An interrupt the server has not classified yet is still a 추가 지시 bubble to
  // the reader.  Leaving these out is why roughly half of them showed no status
  // at all and there was no way to tell whether the instruction had landed.
  // A recovered interrupt is hidden as its own bubble (displayData drops
  // intent === "recovered_interrupt") because the server already prepended its
  // text to the next turn as "[이전 추가 지시]".  Rendering both would print the
  // instruction twice, so the badge has to travel with the carrying message.
  // Without this the cyan "반영됨" state added for recovered_interrupt is dead
  // code and the 추가 지시 looks like it was silently dropped.
  if (String(message.content || "").trimStart().startsWith("[이전 추가 지시]")) return true;
  return !message.intent && String(message.content || "").trimStart().startsWith("[추가 지시]");
}

// 스트림이 끝난 뒤 이 시간 안에 상태 전이가 없으면 '미반영'으로 본다.
// 주황색 '대기' 배지로 조용히 남겨두면 읽는 사람은 지시가 들어간 줄 안다 —
// 2026-09-15 실측에서 24시간 인터럽트 46건이 전부 execution_id NULL 이었고,
// 그중 상당수가 그렇게 대기 배지인 채로 사라졌다.
const INTERRUPT_UNRESOLVED_GRACE_MS = 60_000;

function interruptStatusBadge(
  message: ChatMessage,
  unresolved = false,
): { label: string; color: string; bg: string; border: string } | null {
  if (!isUserInterruptMessage(message)) return null;
  // The carrying message already contains the recovered instruction text, so
  // this is the only place the reader can be told it landed.
  if (String(message.content || "").trimStart().startsWith("[이전 추가 지시]")) {
    return {
      label: "이전 추가 지시 반영됨",
      color: "#0891b2",
      bg: "rgba(8,145,178,0.10)",
      border: "rgba(8,145,178,0.24)",
    };
  }
  if (message.intent === "interrupt_completed") {
    return {
      label: "응답 포함 완료",
      color: "#16a34a",
      bg: "rgba(22,163,74,0.10)",
      border: "rgba(22,163,74,0.22)",
    };
  }
  if (message.intent === "interrupt_applied") {
    return {
      label: "응답 반영 중",
      color: "#2563eb",
      bg: "rgba(37,99,235,0.10)",
      border: "rgba(37,99,235,0.22)",
    };
  }
  if (message.intent === "recovered_interrupt") {
    // The stream had already ended when this arrived, so the server prepended it
    // to the next turn as "[이전 추가 지시]".  It did land — just one turn later —
    // and saying so is the difference between a trustworthy queue and a silent one.
    return {
      label: "다음 응답에 반영됨",
      color: "#0891b2",
      bg: "rgba(8,145,178,0.10)",
      border: "rgba(8,145,178,0.24)",
    };
  }
  if (message.intent === "interrupt_cancelled") {
    return {
      label: "취소됨",
      color: "#6b7280",
      bg: "rgba(107,114,128,0.10)",
      border: "rgba(107,114,128,0.24)",
    };
  }
  if (message.intent === "interrupt_needs_confirm") {
    // 30분을 넘겼다. 자동으로 얹으면 사고이고(어제 08:56 의 "배포해" 가
    // 오늘 답변에 끼어드는 일), 조용히 버리면 지시가 사라진다. 사람이 고른다.
    return {
      label: "미반영 — 지금 반영할까요?",
      color: "#b45309",
      bg: "rgba(180,83,9,0.12)",
      border: "rgba(180,83,9,0.30)",
    };
  }
  if (message.intent === "interrupt_confirmed") {
    return {
      label: "다음 응답에 반영 예정",
      color: "#0891b2",
      bg: "rgba(8,145,178,0.10)",
      border: "rgba(8,145,178,0.24)",
    };
  }
  if (message.intent === "interrupt_expired") {
    // 24시간 창을 넘겨 수거 대상에서 내려온 지시. 조용히 사라지면
    // 보낸 사람은 반영된 줄 안다.
    return {
      label: "만료됨 — 미반영",
      color: "#f59e0b",
      bg: "rgba(245,158,11,0.10)",
      border: "rgba(245,158,11,0.26)",
    };
  }
  if (unresolved) {
    // 조용한 큐는 신뢰를 잃는다. 어느 응답도 먹지 않았다는 사실을 드러내고,
    // 옆의 버튼으로 곧바로 다시 보낼 수 있게 한다.
    return {
      label: "미반영 — 다시 보내기",
      color: "#dc2626",
      bg: "rgba(220,38,38,0.12)",
      border: "rgba(220,38,38,0.28)",
    };
  }
  return {
    label: "추가 지시 대기",
    color: "#d97706",
    bg: "rgba(217,119,6,0.12)",
    border: "rgba(217,119,6,0.26)",
  };
}

/** 지시 버블과 응답 버블을 execution_id 로 묶는다.
 *
 * 서버가 지시를 소비하는 순간 그 지시 메시지에 소비한 실행/세대를 찍는다
 * (chat_service `_fetch_persisted_interrupts`). 같은 execution_id 를 가진
 * 응답 버블이 그 지시를 먹은 응답이다 — 새 컬럼도, 별도 조회도 필요 없다.
 */
type InterruptRef = { id: string; text: string };

function buildInterruptIndex(
  messages: ChatMessage[],
  opts: { streamingSessionActive: boolean; now: number },
): { appliedByExecution: Map<string, InterruptRef[]>; unresolvedIds: Set<string> } {
  const appliedByExecution = new Map<string, InterruptRef[]>();
  const unresolvedIds = new Set<string>();
  for (const m of messages) {
    if (!isUserInterruptMessage(m)) continue;
    const intent = String(m.intent || "");
    const landed =
      intent === "interrupt_applied" ||
      intent === "interrupt_completed" ||
      intent === "recovered_interrupt" ||
      String(m.content || "").trimStart().startsWith("[이전 추가 지시]");
    if (landed) {
      const execId = String(m.execution_id || "");
      if (execId) {
        const ref: InterruptRef = {
          id: m.id,
          text: normalizeQueuedInterruptDisplayContent(String(m.content || "")),
        };
        const bucket = appliedByExecution.get(execId);
        if (bucket) bucket.push(ref);
        else appliedByExecution.set(execId, [ref]);
      }
      continue;
    }
    // 취소·만료된 지시는 '미반영'이 아니다. 무른 것이므로 다시 보내라고
    // 권하면 안 된다 — 취소한 지시에 빨간 재전송 배지가 뜨는 꼴이 된다.
    if (intent === "interrupt_cancelled" || intent === "interrupt_expired") continue;
    // 스트림이 도는 동안의 대기는 정상이다. 오탐으로 재전송을 부추기면
    // 같은 지시가 두 번 들어간다.
    if (opts.streamingSessionActive) continue;
    const created = m.created_at ? new Date(m.created_at).getTime() : 0;
    if (!created || opts.now - created < INTERRUPT_UNRESOLVED_GRACE_MS) continue;
    unresolvedIds.add(m.id);
  }
  return { appliedByExecution, unresolvedIds };
}

function isRunnerChatMessage(message: ChatMessage): boolean {
  const head = String(message.content || "").trimStart().slice(0, 240);
  return message.role === "assistant" && (
    message.intent === "pipeline_runner" ||
    message.intent === "runner_notification" ||
    // AI 리뷰 결과도 러너 진행이다. 2026-09-17 실측: 20분 침묵의 내용물이
    // 정확히 이것이었다 — 리뷰가 REQUEST_CHANGES 를 두 번 내고 그때마다
    // 고쳐 올리는 중이었다. 이것을 닫아 두면 "왜 오래 걸리나" 가 안 보인다.
    message.intent === "ai_review_warning" ||
    // 세션 자동보고·스톨 감지. 본문이 "[Pipeline Runner 시작]"·"[Pipeline Runner 스톨 감지]"
    // 라 아래 head 문자열 판정으로는 안 잡힌다 — 서버가 내려보내는 순간 접기를 타려면 intent 로 잡아야 한다.
    message.intent === "pipeline_c" ||
    head.includes("[Pipeline Runner]") ||
    head.includes("[Runner]") ||
    (head.startsWith("Step ") && head.includes("runner-")) ||
    head.includes("pipeline_runner_approve") ||
    head.includes("배포 검증 5단계")
  );
}

function isHiddenSystemChatMessage(message: ChatMessage): boolean {
  // A superseded answer with saved text is still part of the conversation.
  // Short partials must survive the next DB refresh too.
  if (message.role === "assistant" && message.intent === "_archived_partial" && hasMeaningfulDisplayContent(message)) return false;
  if (message.role === "assistant" && (message.content?.length || 0) > 50) return false;
  return (
    message.intent === "auto_reaction" ||
    message.intent === "_archived_partial" ||
    isRunnerChatMessage(message) ||
    (message.role === "user" && message.intent === "system_trigger") ||
    (message.role === "user" && message.content?.startsWith("[시스템]"))
  );
}

/** 러너 진행 구간을 한 줄로 접어 보여준다.
 *
 * 2026-09-17 실측: 최근 7일 러너 메시지 525건(21개 세션)이 숨김률 100% 였다.
 * 세션 9fa305c5 에서 대표님이 08:14 에 지시한 뒤 32분 동안 화면에 보인 것은
 * 본인 메시지 하나뿐이었고, 그동안 AI 리뷰 경고(1,209자)·작업 완료
 * 보고(3,888자)·배포 시작이 전부 숨겨져 있었다. 대표님은 그것을 "응답을
 * 못한다" 로 보셨다.
 *
 * 전부 펼치면 대화가 러너 로그로 덮이므로 접어서 보여주고, 누르면 펼친다.
 */
function RunnerProgressGroup({
  head, rest, expanded, onToggle,
}: {
  head: ChatMessage;
  rest: ChatMessage[];
  expanded: boolean;
  onToggle: () => void;
}) {
  const all = [head, ...rest];
  const count = all.length;
  // 요약은 마지막 것으로 쓴다 — 읽는 사람이 궁금한 것은 "지금 어디까지" 다.
  const summarize = (m: ChatMessage) =>
    String(m.content || "")
      .replace(/^[^\p{L}\p{N}]*/u, "")
      .replace(/\[(Pipeline )?Runner\]\s*/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 72);
  const last = summarize(all[count - 1]);
  // 리뷰 재요청 횟수를 앞에 세운다. "왜 오래 걸리나" 에 바로 답하는 숫자다 —
  // 2026-09-17 세션 9fa305c5 의 20분 침묵은 REQUEST_CHANGES 2회였다.
  const reviewRetries = all.filter(
    (m) => m.intent === "ai_review_warning" ||
      String(m.content || "").includes("REQUEST_CHANGES")
  ).length;
  const at = all[count - 1].created_at
    ? new Date(all[count - 1].created_at as string).toLocaleTimeString("ko-KR", {
        timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit",
      })
    : "";

  return (
    <div style={{ margin: "6px 0" }}>
      <button
        type="button"
        onClick={onToggle}
        title={expanded ? "러너 진행 접기" : "러너 진행 펼치기"}
        style={{
          display: "flex", alignItems: "center", gap: "8px", width: "100%",
          textAlign: "left", padding: "6px 10px", borderRadius: "10px",
          background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.24)",
          color: "var(--ct-text2)", fontSize: "12px", cursor: "pointer",
        }}
      >
        <span style={{ fontSize: "13px" }}>🤖</span>
        <span style={{ fontWeight: 700, color: "#b45309", whiteSpace: "nowrap" }}>
          러너 진행 {count}건
        </span>
        {reviewRetries > 0 && (
          <span style={{
            whiteSpace: "nowrap", fontWeight: 700, color: "#dc2626",
            background: "rgba(220,38,38,0.10)", border: "1px solid rgba(220,38,38,0.26)",
            borderRadius: "8px", padding: "0 6px", fontSize: "11px",
          }}>
            리뷰 재요청 {reviewRetries}회
          </span>
        )}
        <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {last}
        </span>
        {at && <span style={{ opacity: 0.7, whiteSpace: "nowrap" }}>{at}</span>}
        <span style={{ opacity: 0.6 }}>{expanded ? "▾" : "▸"}</span>
      </button>
      {expanded && (
        <div style={{
          marginTop: "4px", padding: "8px 12px", borderRadius: "10px",
          background: "var(--ct-bg2)", border: "1px solid var(--ct-border)",
          display: "flex", flexDirection: "column", gap: "8px",
        }}>
          {all.map((m) => (
            <div key={m.id} style={{ fontSize: "12px", lineHeight: 1.6 }}>
              <div style={{ opacity: 0.6, fontSize: "11px", marginBottom: "2px" }}>
                {m.created_at
                  ? new Date(m.created_at).toLocaleTimeString("ko-KR", {
                      timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", second: "2-digit",
                    })
                  : ""}
              </div>
              <div style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                {String(m.content || "").slice(0, 4000)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

class ChatErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("[ChatErrorBoundary]", error, info.componentStack);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: "2rem", textAlign: "center" }}>
          <p style={{ color: "#ef4444", fontWeight: 600 }}>채팅 렌더링 오류가 발생했습니다</p>
          <button
            onClick={() => this.setState({ hasError: false, error: null })}
            style={{ marginTop: "1rem", padding: "0.5rem 1.5rem", borderRadius: "0.5rem",
                     border: "1px solid #d1d5db", cursor: "pointer", background: "#f9fafb" }}
          >다시 시도</button>
        </div>
      );
    }
    return this.props.children;
  }
}


function classifyDesignRequest(text: string): string {
  const value = text.toLowerCase();
  if (/간격|여백|좁|넓|밀도|카드|row|compact|spacing|density/.test(value)) return "spacing_density";
  if (/위계|강조|눈에|정렬|hierarchy|emphasis/.test(value)) return "visual_hierarchy";
  if (/색|컬러|브랜드|톤|color|brand/.test(value)) return "color_brand";
  if (/글씨|폰트|타이포|typography|font/.test(value)) return "typography";
  if (/컴포넌트|버튼|카드|테이블|component|button|table/.test(value)) return "component_consistency";
  if (/모바일|반응형|viewport|responsive|겹침/.test(value)) return "responsive";
  if (/클릭|전환|hover|focus|interaction/.test(value)) return "interaction";
  if (/문구|라벨|설명|copy|label|content/.test(value)) return "content_clarity";
  if (/흐름|단계|업무|workflow|layout/.test(value)) return "workflow_layout";
  return "other";
}

function splitDesignLines(text: string): string[] {
  return text.split("\n").map((line) => line.trim()).filter(Boolean);
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error || new Error("file read failed"));
    reader.onload = () => {
      const result = String(reader.result || "");
      const commaIndex = result.indexOf(",");
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.readAsDataURL(file);
  });
}

function projectKeyFromWorkspace(workspace?: Workspace | null): string {
  const directProjectKey = String(workspace?.project_key || "").trim().toUpperCase();
  if (directProjectKey) return directProjectKey;
  const settings = getWorkspaceSettings(workspace);
  const configured = String(settings.project_key || settings.active_project || settings.project || "").trim().toUpperCase();
  if (configured) return configured;
  const nameMatch = String(workspace?.name || "").match(/\[([A-Z0-9_-]+)\]/);
  return (nameMatch?.[1] || "AADS").toUpperCase();
}

function compactAlertPart(value: unknown, fallback: string, maxLength = 48): string {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  const safe = text || fallback;
  return safe.length > maxLength ? `${safe.slice(0, maxLength - 1)}…` : safe;
}

function chatAlertProjectLabel(workspace?: Workspace | null): string {
  const projectKey = projectKeyFromWorkspace(workspace);
  return compactAlertPart(projectKey, "AADS", 24);
}

function messageTime(message: ChatMessage): number {
  const time = new Date(message.created_at || 0).getTime();
  return Number.isFinite(time) ? time : 0;
}

const PERSISTED_MESSAGE_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function directiveSourceMessageIds(
  allMessages: ChatMessage[],
  selectedResponse: ChatMessage,
): [string, string] | null {
  if (
    selectedResponse.role !== "assistant" ||
    !PERSISTED_MESSAGE_ID_RE.test(selectedResponse.id) ||
    !isFinalAssistantMessage(selectedResponse)
  ) {
    return null;
  }
  const sessionMessages = allMessages
    .filter((message) =>
      message.session_id === selectedResponse.session_id &&
      (message.role === "user" || message.role === "assistant") &&
      PERSISTED_MESSAGE_ID_RE.test(message.id)
    )
    .sort((left, right) => {
      const timeDifference = messageTime(left) - messageTime(right);
      if (timeDifference !== 0) return timeDifference;
      if (left.role === right.role) return 0;
      return left.role === "user" ? -1 : 1;
    });
  const responseIndex = sessionMessages.findIndex((message) => message.id === selectedResponse.id);
  if (responseIndex < 0) return null;
  const directQuestion = selectedResponse.reply_to_id
    ? sessionMessages.find((message) =>
        message.id === selectedResponse.reply_to_id &&
        message.role === "user" &&
        message.intent !== "system_trigger"
      )
    : undefined;
  const precedingQuestion = sessionMessages
    .slice(0, responseIndex)
    .reverse()
    .find((message) => message.role === "user" && message.intent !== "system_trigger");
  const sourceQuestion = directQuestion || precedingQuestion;
  return sourceQuestion ? [sourceQuestion.id, selectedResponse.id] : null;
}

function normalizedMessageContent(message: ChatMessage): string {
  return (message.content || "").trim();
}

// Legacy messages may lack execution_id. A user instruction still separates
// their turns: text overlap or a longer body is never evidence of ownership.
function messagesBelongToSameTurn(left: ChatMessage, right: ChatMessage, context: ChatMessage[]): boolean {
  if (left.session_id !== right.session_id || left.role !== right.role) return false;
  if (left.execution_id && right.execution_id) return left.execution_id === right.execution_id;
  if (left.generation_id && right.generation_id && left.generation_id !== right.generation_id) return false;
  if (left.id === right.id || (left.render_id && left.render_id === (right.render_id || right.id))) return true;
  const leftTime = Date.parse(left.created_at || "");
  const rightTime = Date.parse(right.created_at || "");
  if (!Number.isFinite(leftTime) || !Number.isFinite(rightTime)) return false;
  const start = Math.min(leftTime, rightTime);
  const end = Math.max(leftTime, rightTime);
  // The two messages being compared are not separators of their own turn; without
  // this, a local user echo never matched its own saved copy (duplicate bubble).
  return !context.some((message) => message.session_id === left.session_id && message.role === "user"
    && message.id !== left.id && message.id !== right.id
    && messageTime(message) > start && messageTime(message) <= end);
}

function appendSseDeltaWithoutReplayDuplication(existing: string, delta: string): string {
  if (!delta) return existing;
  if (!existing) return delta;
  if (existing.endsWith(delta)) return existing;
  const maxOverlap = Math.min(existing.length, delta.length, 2000);
  for (let overlap = maxOverlap; overlap > 0; overlap--) {
    if (existing.endsWith(delta.slice(0, overlap))) {
      return existing + delta.slice(overlap);
    }
  }
  return existing + delta;
}

function isFinalizedSyntheticAssistantMessage(message: ChatMessage): boolean {
  if (message.role !== "assistant") return false;
  if (!message.id.startsWith("ai-")) return false;
  if (message.intent === "streaming_placeholder" || message.intent === "rate_limited") return false;
  if (message.intent?.startsWith("streaming")) return false;
  const content = normalizedMessageContent(message);
  return content.length > 0 && !isPlaceholderOnlyContent(content);
}

function isLocalTransientMessage(message: ChatMessage): boolean {
  if (!LOCAL_MESSAGE_PREFIXES.some((prefix) => message.id.startsWith(prefix))) return false;
  // SSE done 직후 DB UUID가 오기 전까지는 client synthetic ai-* ID를 유지한다.
  // 이 상태의 최종 assistant 응답을 transient/draft로 재분류하면 후속 병합에서 사라질 수 있다.
  if (isFinalizedSyntheticAssistantMessage(message)) return false;
  return true;
}

function isStreamingPlaceholderMessage(message: ChatMessage): boolean {
  if (message.intent === "streaming_placeholder") return true;
  if (!(message.id.startsWith("ai-streaming-") || message.id.startsWith("ai-partial-"))) return false;
  return !isFinalizedSyntheticAssistantMessage(message);
}

function activeStreamingMessageId(messages: ChatMessage[], sessionId?: string | null, executionId?: string | null): string | undefined {
  const drafts = messages.filter((message) => message.session_id === sessionId && message.role === "assistant" && isStreamingPlaceholderMessage(message));
  const exact = executionId ? drafts.filter((message) => message.execution_id === executionId) : [];
  const candidates = exact.length ? exact : drafts.filter((message) => (!executionId || !message.execution_id)
    && !messages.some((item) => item.session_id === sessionId && item.role === "user" && messageTime(item) > messageTime(message)));
  return candidates.sort((a, b) => messageTime(b) - messageTime(a))[0]?.id;
}

function isAssistantDraftMessage(message: ChatMessage): boolean {
  if (message.role !== "assistant") return false;
  if (isFinalizedSyntheticAssistantMessage(message)) return false;
  if (message.id.startsWith("ai-streaming-") || message.id.startsWith("ai-partial-")) return true;
  if (message.intent === "streaming_placeholder") {
    const content = normalizedMessageContent(message);
    return content.length <= 200 || isPlaceholderOnlyContent(content);
  }
  if (message.intent === "interrupted_partial" && hasMeaningfulDisplayContent(message)) {
    return false;
  }
  if (isInterruptedLikeMessage(message) && hasMeaningfulDisplayContent(message) && !isShortInterruptionPlaceholder(message)) {
    return false;
  }
  const isInterruptedType =
    message.intent === "interruption_notice" ||
    message.model_used === "interrupted" ||
    message.model_used === "recovered";
  if (!isInterruptedType) return false;
  return isShortInterruptionPlaceholder(message) || (message.content || "").trim().length === 0;
}

function hasMeaningfulDisplayContent(message: ChatMessage): boolean {
  const content = normalizedMessageContent(message);
  return content.length > 0 && !isPlaceholderOnlyContent(content);
}

function endsWithProgressOnlyStatement(message: ChatMessage): boolean {
  const tail = normalizedMessageContent(message).slice(-500);
  return /(?:이제|먼저|다음으로|추가로|바로|곧)?\s*.{0,80}(?:확인|조회|점검|분석|파악|조사|검토|진행|실행|처리|수정|패치|적용|반영|준비)(?:하겠습니다|합니다)\.?\s*$/.test(tail);
}

function qualityDetailsObject(message: ChatMessage): Record<string, unknown> {
  const details = message.quality_details;
  if (!details) return {};
  if (typeof details === "string") {
    try {
      const parsed = JSON.parse(details);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return details;
}

function hasIncompleteQualityFlag(message: ChatMessage): boolean {
  const details = qualityDetailsObject(message);
  const violations = Array.isArray(details.completion_contract_violations)
    ? details.completion_contract_violations
    : [];
  const category = String(details.category || details.interrupt_category || "").trim();
  const reasonGroup = String(details.interruption_reason_group || "").trim();
  const reason = String(details.interruption_reason || details.interrupt_reason || "").trim();
  const explicitIncompleteInterruption =
    ["producer_incomplete", "process_interrupt", "final_save_missing", "completion_guard", "watchdog_timeout"]
      .includes(category) ||
    /background_producer_incomplete_exit|terminal_execution_closed|missing_done_event|cancelled/i.test(`${reasonGroup} ${reason}`);
  return (
    details.completion_gate_missing === true ||
    details.completion_contract_adjusted === true ||
    violations.includes("final_report_missing") ||
    explicitIncompleteInterruption ||
    (details.interrupted_saw_done === false && Boolean(reasonGroup || reason))
  );
}

function numericDetail(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function responseDurationMs(message: ChatMessage): number | null {
  const details = qualityDetailsObject(message);
  const directMs = numericDetail(message.response_duration_ms ?? message.duration_ms);
  if (directMs !== null) return Math.round(directMs);
  const detailMs = numericDetail(details.response_duration_ms ?? details.duration_ms);
  if (detailMs !== null) return Math.round(detailMs);
  const directSec = numericDetail(message.response_duration_sec ?? message.duration_sec);
  if (directSec !== null) return Math.round(directSec * 1000);
  const detailSec = numericDetail(details.response_duration_sec ?? details.duration_sec);
  if (detailSec !== null) return Math.round(detailSec * 1000);
  return null;
}

function formatResponseDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(sec < 10 ? 1 : 0)}초`;
  const min = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return `${min}분 ${rem}초`;
}

function isContinuedMessage(message: ChatMessage): boolean {
  return message.intent === "continued";
}

function isTerminalIncompleteAssistantMessage(message: ChatMessage): boolean {
  if (message.role !== "assistant") return false;
  // 스트리밍 진행 중인 메시지는 중단 판정 제외 (조기 배지 방지)
  if (isStreamingPlaceholderMessage(message)) return false;
  return (
    message.intent === "interrupted_partial" ||
    message.intent === "interruption_notice" ||
    message.intent === "_archived_partial" ||
    message.model_used === "interrupted" ||
    message.model_used === "stopped" ||
    hasIncompleteQualityFlag(message)
  );
}

function shouldShowCompletedBadge(message: ChatMessage): boolean {
  if (!hasMeaningfulDisplayContent(message)) return false;
  if (message.intent === "rate_limited" || message.intent === "streaming_placeholder") return false;
  if (isContinuedMessage(message) || message.intent === "regenerated" || message.intent === "_archived_partial") return false;
  if (isTerminalIncompleteAssistantMessage(message)) return false;
  if (endsWithProgressOnlyStatement(message)) return false;
  return message.status === undefined || message.status === "completed";
}

function shouldEmitCompletionAlertForMessage(message?: ChatMessage | null): boolean {
  if (!message) return true;
  if (!isFinalAssistantMessage(message)) return false;
  if (endsWithProgressOnlyStatement(message)) return false;
  if (hasIncompleteQualityFlag(message)) return false;
  return true;
}

// 한 버블에서 한 번에 그릴 도구 칩 수. 나머지는 버튼으로 늘린다.
const TOOL_CHIP_PAGE = 20;

function streamingPlaceholderStatus(
  message: ChatMessage,
  isActive: boolean,
  activeStatusHint?: string | null,
): { label: string; color: string; bg: string; border: string; recoverable: boolean } | null {
  if (message.intent !== "streaming_placeholder" && !message.intent?.startsWith("streaming")) return null;
  if (isActive) {
    const hint = String(activeStatusHint || "");
    const label = /도구실행중|도구|실행/.test(hint)
      ? "도구실행중"
      : /이어쓰기/.test(hint)
        ? "이어쓰기필요"
        : /복구중/.test(hint)
          ? "복구중"
          : /최종저장중|저장/.test(hint)
            ? "최종저장중"
            : "생성중";
    return {
      label,
      color: "#3b82f6",
      bg: "rgba(59,130,246,0.12)",
      border: "rgba(59,130,246,0.25)",
      recoverable: false,
    };
  }
  const details = qualityDetailsObject(message);
  const reason = String(details.interruption_reason || details.interrupt_reason || "");
  const body = normalizedMessageContent(message);
  const hasContent = body.length > 0 && !isPlaceholderOnlyContent(body);
  // 파이프라인 상태를 응답 본문 단어로 추정하면 안 된다. "확인"·"복구"·"중단" 은
  // 평범한 한국어 응답에 늘 나오는 단어라, 도구를 203회 돌리며 정상 진행 중인
  // 턴이 "최종저장중" 으로 표시되고 멈춘 것처럼 보였다(2026-09-12 세션 5090a247).
  // 서버가 붙이는 진행 마커(⏳ _..._)만 상태 근거로 삼고, 사용자에게 보이는
  // 본문은 판단에서 제외한다.
  const marker = (body.match(/⏳\s*_([^_]*)_\s*$/) || [])[1] || "";
  const content = marker;
  if (reason === "orphan_placeholder_no_execution") {
    return {
      label: hasContent ? "이어쓰기필요" : "생성중",
      color: "#3b82f6",
      bg: "rgba(59,130,246,0.08)",
      border: "rgba(59,130,246,0.20)",
      recoverable: hasContent,
    };
  }
  if (/재시도|retry|rate/i.test(content)) {
    return {
      label: "복구중",
      color: "#3b82f6",
      bg: "rgba(59,130,246,0.08)",
      border: "rgba(59,130,246,0.20)",
      recoverable: hasContent,
    };
  }
  // 사용자 화면에는 내부 재시도/복구 상태를 노출하지 않고 같은 작성 흐름으로 유지한다.
  if (/중단|interrupt|stop/i.test(content) || /중단|interrupt/i.test(reason)) {
    return {
      label: hasContent ? "이어쓰기필요" : "복구중",
      color: "#3b82f6",
      bg: "rgba(59,130,246,0.08)",
      border: "rgba(59,130,246,0.20)",
      recoverable: hasContent,
    };
  }
  if (/재연결|reconnect|복구/i.test(content)) {
    return {
      label: "복구중",
      color: "#3b82f6",
      bg: "rgba(59,130,246,0.08)",
      border: "rgba(59,130,246,0.20)",
      recoverable: hasContent,
    };
  }
  if (/최종저장|저장 중/.test(content)) {
    return {
      label: "최종저장중",
      color: "#3b82f6",
      bg: "rgba(59,130,246,0.08)",
      border: "rgba(59,130,246,0.20)",
      recoverable: hasContent,
    };
  }
  // 진행 마커가 살아 있으면 아직 작성 중이다. 도구 횟수를 같이 보여주지 않으면
  // 긴 작업(백테스트 등 수십 분)이 멈춘 것과 구분되지 않는다.
  const toolHit = content.match(/도구\s*(\d+)\s*회/);
  if (toolHit) {
    return {
      label: `도구실행중 (${toolHit[1]}회)`,
      color: "#3b82f6",
      bg: "rgba(59,130,246,0.08)",
      border: "rgba(59,130,246,0.20)",
      recoverable: false,
    };
  }
  if (/생성 중/.test(content)) {
    return {
      label: "생성중",
      color: "#3b82f6",
      bg: "rgba(59,130,246,0.08)",
      border: "rgba(59,130,246,0.20)",
      recoverable: false,
    };
  }
  return {
    label: hasContent ? "이어쓰기필요" : "생성중",
    color: "#3b82f6",
    bg: "rgba(59,130,246,0.08)",
    border: "rgba(59,130,246,0.20)",
    recoverable: hasContent,
  };
}

function userFacingStreamToolStatus(status?: string | null): string {
  const text = String(status || "").trim();
  if (!text) return "";
  if (/이어쓰기/.test(text)) return "응답을 자동으로 이어 쓰는 중...";
  if (/최종|저장/.test(text)) return "최종 응답을 저장하는 중...";
  if (/재시도|용량|한도|rate|limit|서버|복구|재연결|중단|interrupt|최종|저장|확인|상태/i.test(text)) {
    if (/복구|재연결|재시도|retry|rate|limit|서버|중단|interrupt/i.test(text)) return "복구중";
    return "생성중";
  }
  return text;
}

function shouldKeepDraftAsRecovering(message: ChatMessage, now = Date.now()): boolean {
  if (!isStreamingPlaceholderMessage(message)) return false;
  const createdAt = messageTime(message);
  if (!createdAt) return false;
  return now - createdAt < AUTO_RECOVERY_DRAFT_GRACE_MS;
}

function interruptedBadgeLabel(message: ChatMessage): string {
  if (message.model_used === "interrupted" && message.intent !== "interruption_notice") {
    return "임시 저장됨";
  }
  if (message.intent === "interrupted_partial") return "임시 저장됨";
  return "이어가기 가능";
}

function textDetail(value: unknown): string {
  return String(value ?? "").trim();
}

function interruptionCategoryLabel(category: string): string {
  const normalized = category.toLowerCase();
  if (normalized === "relay_503") return "모델 릴레이 혼잡";
  if (normalized === "watchdog_timeout") return "장시간 무응답";
  if (normalized === "superseded") return "새 지시 우선";
  if (normalized === "user_action") return "사용자 중지";
  if (normalized === "auto_recovery") return "자동 복구";
  if (normalized === "process_interrupt") return "프로세스 중단";
  if (normalized === "final_save_missing") return "최종 저장 누락";
  if (normalized === "unknown") return "원인 미분류";
  return category || "원인 미분류";
}

function interruptionDiagnosticSummary(message: ChatMessage): { summary: string; title: string } | null {
  if (!isInterruptedLikeMessage(message) && !hasIncompleteQualityFlag(message)) return null;
  const details = qualityDetailsObject(message);
  const category = textDetail(
    details.category ||
    details.interruption_reason_group ||
    details.interrupt_category
  );
  const subreason = textDetail(details.interruption_subreason);
  const reason = textDetail(details.reason || details.interruption_reason || details.interrupt_reason);
  const idleSeconds = numericDetail(details.interrupted_idle_seconds ?? details.idle_seconds);
  const ageSeconds = numericDetail(details.interrupted_age_seconds ?? details.age_seconds);
  const contentLen = numericDetail(details.interrupted_content_len ?? details.partial_len);
  const lastEvent = textDetail(details.interrupted_last_event ?? details.last_event);
  const lastTool = textDetail(details.interrupted_last_tool ?? details.last_tool);
  const autoResume = details.auto_resume_scheduled === true;
  const sawDone = details.interrupted_saw_done === true || details.saw_done === true;
  const parts: string[] = [];
  if (category) parts.push(`원인 ${interruptionCategoryLabel(category)}`);
  if (subreason && subreason !== "-") parts.push(`상세 ${subreason}`);
  if (idleSeconds !== null && idleSeconds > 0) parts.push(`무응답 ${formatResponseDuration(idleSeconds * 1000)}`);
  if (ageSeconds !== null && ageSeconds > 0 && parts.length < 3) parts.push(`진행 ${formatResponseDuration(ageSeconds * 1000)}`);
  if (lastEvent && lastEvent !== "-" && parts.length < 3) parts.push(`마지막 ${lastEvent}`);
  if (lastTool && lastTool !== "-" && parts.length < 3) parts.push(`도구 ${lastTool}`);
  if (autoResume) parts.push("자동 이어쓰기 예약");
  if (sawDone && parts.length < 4) parts.push("done 수신");
  if (contentLen !== null && contentLen > 0 && parts.length < 4) parts.push(`${contentLen.toLocaleString()}자 보존`);
  const summary = parts.slice(0, 4).join(" · ");
  if (!summary) return null;
  const title = [
    reason ? `reason=${reason}` : "",
    category ? `category=${category}` : "",
    idleSeconds !== null ? `idle=${idleSeconds}s` : "",
    ageSeconds !== null ? `age=${ageSeconds}s` : "",
    lastEvent ? `last_event=${lastEvent}` : "",
    lastTool ? `last_tool=${lastTool}` : "",
    autoResume ? "auto_resume=true" : "",
  ].filter(Boolean).join("\n");
  return { summary, title };
}

function isInterruptedLikeMessage(message: ChatMessage): boolean {
  if (isContinuedMessage(message)) return false;
  return (
    message.intent === "interrupted_partial" ||
    message.intent === "interruption_notice" ||
    message.intent === "_archived_partial" ||
    message.intent === "regenerated" ||
    message.model_used === "interrupted" ||
    message.model_used === "recovered"
  );
}

function isCollapsedAssistantHistoryMessage(message: ChatMessage): boolean {
  if (message.role !== "assistant") return false;
  if (!hasMeaningfulDisplayContent(message)) return false;
  return (
    message.intent === "regenerated" ||
    message.intent === "_archived_partial" ||
    message.intent === "interrupted_partial" ||
    message.model_used === "interrupted"
  );
}

function isShortInterruptionPlaceholder(message: ChatMessage): boolean {
  if (!isInterruptedLikeMessage(message)) return false;
  if (message.intent === "interrupted_partial" && hasMeaningfulDisplayContent(message)) {
    return false;
  }
  const content = normalizedMessageContent(message);
  if (!content || content.length >= 200) return false;
  return (
    content.includes("_응답 생성이 중단") ||
    content.includes("응답 생성이 중단") ||
    content.includes("복구 응답을 만들지 못했습니다") ||
    content.includes("최신 지시를 다시 처리할 수 있습니다") ||
    content.includes("같은 질문으로 다시 이어서 처리")
  );
}

function assistantMergePriority(message: ChatMessage): number {
  if (message.role !== "assistant") return 0;
  if (isStreamingPlaceholderMessage(message) || isLocalTransientMessage(message)) return 1;
  if (isShortInterruptionPlaceholder(message)) return 1;
  if (isInterruptedLikeMessage(message)) return hasMeaningfulDisplayContent(message) ? 2 : 1;
  return hasMeaningfulDisplayContent(message) ? 3 : 1;
}

function isPlaceholderOnlyContent(content?: string | null): boolean {
  const normalized = String(content || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) return true;
  return [
    "⏳ 세션 생성 중...",
    "⏳ 분석 중...",
    "분석 중...",
    "⏳ AI가 응답을 생성 중입니다...",
    "AI가 응답을 생성 중입니다...",
  ].includes(normalized);
}

function freezeStreamingPlaceholders(messages: ChatMessage[], fallbackContent = ""): ChatMessage[] {
  return messages.map((message) => {
    if (message.intent !== "streaming_placeholder") return message;
    return convertDraftMessage(message, { fallbackContent });
  }).filter(Boolean) as ChatMessage[];
}

function convertDraftMessage(
  message: ChatMessage,
  options: {
    fallbackContent?: string;
    note?: string;
    modelUsed?: string;
  } = {},
): ChatMessage | null {
  const rawContent = (message.content || options.fallbackContent || "").trim();
  const preservedContent = isPlaceholderOnlyContent(rawContent) ? "" : rawContent;
  const note = (options.note || "").trim();
  const nextContent = [preservedContent, note].filter(Boolean).join("\n\n").trim();
  if (!nextContent) return null;
  return {
    ...message,
    content: nextContent,
    intent: "interrupted_partial",
    model_used: options.modelUsed || message.model_used || "interrupted",
    render_id: message.render_id || message.id,
  };
}

const RETRYABLE_INCOMPLETE_RESPONSE_NOTE = "응답이 완료 전 종료되었습니다. 이어서 작성하거나 다시 생성할 수 있습니다.";

function markStreamingAsRetryableIncomplete(
  messages: ChatMessage[],
  options: {
    sessionId: string;
    executionId?: string | null;
    fallbackContent?: string | null;
    reason?: string | null;
    messageId?: string;
  },
): ChatMessage[] {
  const fallbackContent = String(options.fallbackContent || "").trim();
  const safeContent = fallbackContent && !isPlaceholderOnlyContent(fallbackContent)
    ? fallbackContent
    : RETRYABLE_INCOMPLETE_RESPONSE_NOTE;
  const reason = String(options.reason || "recoverable_stream_error").trim();
  let touched = false;
  const next: ChatMessage[] = messages.map((message): ChatMessage => {
    const sameExecution = Boolean(options.executionId && message.execution_id === options.executionId);
    const isCandidate =
      message.session_id === options.sessionId &&
      message.role === "assistant" &&
      (isStreamingPlaceholderMessage(message) || sameExecution || message.id === options.messageId);
    if (!isCandidate) return message;
    touched = true;
    const existingDetails = qualityDetailsObject(message);
    const content = normalizedMessageContent(message);
    return {
      ...message,
      content: content && !isPlaceholderOnlyContent(content) ? message.content : safeContent,
      intent: "interrupted_partial",
      model_used: "interrupted",
      render_id: message.render_id || message.id,
      execution_id: message.execution_id || options.executionId || undefined,
      quality_details: {
        ...existingDetails,
        interruption_reason: reason,
        recoverable_retry: true,
        frontend_marked_retryable: true,
      },
    };
  });
  if (touched) return next;
  return [
    ...next,
    {
      id: options.messageId || `ai-retryable-${options.executionId || Date.now()}`,
      render_id: options.messageId || `ai-retryable-${options.executionId || Date.now()}`,
      session_id: options.sessionId,
      execution_id: options.executionId || undefined,
      role: "assistant" as const,
      content: safeContent,
      intent: "interrupted_partial",
      model_used: "interrupted",
      quality_details: {
        interruption_reason: reason,
        recoverable_retry: true,
        frontend_marked_retryable: true,
      },
      created_at: new Date().toISOString(),
    },
  ];
}

function keepStreamingBubbleRecovering(
  messages: ChatMessage[],
  options: {
    sessionId: string;
    executionId?: string | null;
    fallbackContent?: string | null;
    reason?: string | null;
    messageId?: string;
  },
): ChatMessage[] {
  const fallbackContent = String(options.fallbackContent || "").trim();
  const safeContent = fallbackContent && !isPlaceholderOnlyContent(fallbackContent)
    ? fallbackContent
    : "AI가 응답을 생성 중입니다...";
  const reason = String(options.reason || "auto_resume_pending").trim();
  let touched = false;
  const next: ChatMessage[] = messages.map((message): ChatMessage => {
    const sameExecution = Boolean(options.executionId && message.execution_id === options.executionId);
    const isCandidate =
      message.session_id === options.sessionId &&
      message.role === "assistant" &&
      (isStreamingPlaceholderMessage(message) || sameExecution || message.id === options.messageId);
    if (!isCandidate) return message;
    touched = true;
    const existingDetails = qualityDetailsObject(message);
    const existingContent = normalizedMessageContent(message);
    return {
      ...message,
      content: existingContent && !isPlaceholderOnlyContent(existingContent) ? message.content : safeContent,
      intent: "streaming_placeholder",
      model_used: "streaming",
      render_id: message.render_id || message.id,
      execution_id: message.execution_id || options.executionId || undefined,
      quality_details: {
        ...existingDetails,
        interruption_reason: reason,
        recoverable_retry: true,
        auto_resume_pending: true,
        frontend_preserved_bubble: true,
      },
    };
  });
  if (touched) return next;
  const fallbackId = options.messageId || `ai-streaming-recovery-${options.executionId || Date.now()}`;
  return [
    ...next,
    {
      id: fallbackId,
      render_id: fallbackId,
      session_id: options.sessionId,
      execution_id: options.executionId || undefined,
      role: "assistant" as const,
      content: safeContent,
      intent: "streaming_placeholder",
      model_used: "streaming",
      quality_details: {
        interruption_reason: reason,
        recoverable_retry: true,
        auto_resume_pending: true,
        frontend_preserved_bubble: true,
      },
      created_at: new Date().toISOString(),
    },
  ].sort((a, b) => messageTime(a) - messageTime(b));
}

function surfaceDbSavedStreamingPlaceholders(
  messages: ChatMessage[],
  options: { keepEmpty?: boolean; fallbackContent?: string; executionId?: string | null } = {},
): ChatMessage[] {
  return messages
    .map((message) => {
      if (message.intent !== "streaming_placeholder") return message;
      const fallbackContent = options.executionId && message.execution_id === options.executionId ? options.fallbackContent || "" : "";
      const persistedContent = (message.content || fallbackContent || "").trim();
      if (persistedContent.length > 0 && !isPlaceholderOnlyContent(persistedContent)) {
        // 내용 있는 placeholder는 intent 유지 → SSE 재연결이 앵커를 찾아 이어쓸 수 있음
        return { ...message, content: persistedContent };
      }
      if (options.keepEmpty) {
        return {
          ...message,
          content: message.content || fallbackContent || "⏳ AI가 응답을 생성 중입니다...",
        };
      }
      return null;
    })
    .filter(Boolean) as ChatMessage[];
}

function reconcileMessagesForActiveStreaming(
  messages: ChatMessage[],
  options: {
    sessionId: string;
    executionId?: string | null;
    partialContent?: string | null;
    toolCount?: number;
    lastTool?: string;
  },
): ChatMessage[] {
  const executionId = options.executionId || null;
  const matchesActiveExecution = (message: ChatMessage) =>
    Boolean(executionId && message.execution_id === executionId);
  const hasCompletedForExecution = executionId
    ? messages.some((message) =>
      message.role === "assistant" &&
      message.execution_id === executionId &&
      isFinalAssistantMessage(message)
    )
    : false;
  if (hasCompletedForExecution) return messages;

  const candidates = messages
    .map((message, index) => ({ message, index }))
    .filter(({ message }) => {
      if (message.session_id !== options.sessionId || message.role !== "assistant") return false;
      if (executionId) return matchesActiveExecution(message) || (
        !message.execution_id && isStreamingPlaceholderMessage(message) &&
        !messages.some((item) => item.session_id === options.sessionId && item.role === "user" && messageTime(item) > messageTime(message))
      );
      return isStreamingPlaceholderMessage(message) || isTerminalIncompleteAssistantMessage(message);
    });

  const preferred = candidates
    .slice()
    .sort((a, b) => {
      const aExact = matchesActiveExecution(a.message) ? 1 : 0;
      const bExact = matchesActiveExecution(b.message) ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      const aStreaming = isStreamingPlaceholderMessage(a.message) ? 1 : 0;
      const bStreaming = isStreamingPlaceholderMessage(b.message) ? 1 : 0;
      if (aStreaming !== bStreaming) return bStreaming - aStreaming;
      return messageTime(b.message) - messageTime(a.message);
    })[0];

  const partial = String(options.partialContent || "").trim();
  const fallbackContent =
    partial ||
    (preferred?.message.content && !isPlaceholderOnlyContent(preferred.message.content)
      ? preferred.message.content
      : "") ||
    "⏳ AI가 응답을 생성 중입니다...";
  const tools = preferred?.message.tools_called;
  const placeholder: ChatMessage = {
    ...(preferred?.message || {}),
    id: preferred?.message.id || `ai-execution-${executionId || Date.now()}`,
    render_id: preferred?.message.render_id || preferred?.message.id || `ai-execution-${executionId || Date.now()}`,
    session_id: options.sessionId,
    execution_id: executionId || preferred?.message.execution_id || undefined,
    role: "assistant",
    content: fallbackContent,
    intent: "streaming_placeholder",
    model_used: "streaming",
    tools_called: tools,
    has_tools: Boolean(preferred?.message.has_tools) || Boolean(options.toolCount && options.toolCount > 0),
    tool_count: preferred?.message.tool_count ?? options.toolCount,
    tool_names: preferred?.message.tool_names ?? (options.lastTool ? [options.lastTool] : undefined),
    created_at: preferred?.message.created_at || new Date(Date.now() + 1).toISOString(),
  };

  const staleActiveDraftIds = new Set(
    candidates
      .filter(({ index, message }) =>
        index !== preferred?.index &&
        (
          isStreamingPlaceholderMessage(message) ||
          (executionId && matchesActiveExecution(message) && isTerminalIncompleteAssistantMessage(message))
        )
      )
      .map(({ message }) => message.id)
  );

  if (preferred) {
    const current = messages[preferred.index];
    const unchanged =
      staleActiveDraftIds.size === 0 &&
      current.content === placeholder.content &&
      current.execution_id === placeholder.execution_id &&
      current.intent === placeholder.intent &&
      current.model_used === placeholder.model_used &&
      current.tool_count === placeholder.tool_count &&
      JSON.stringify(current.tool_names || []) === JSON.stringify(placeholder.tool_names || []);
    if (unchanged) return messages;
    return messages
      .map((message, index) => index === preferred.index ? placeholder : message)
      .filter((message) => !staleActiveDraftIds.has(message.id))
      .sort((a, b) => messageTime(a) - messageTime(b));
  }

  return [...messages, placeholder].sort((a, b) => messageTime(a) - messageTime(b));
}

function normalizeToolEventsForRender(value: unknown): ChatToolEvent[] {
  const raw = typeof value === "string"
    ? (() => { try { return JSON.parse(value); } catch { return value ? [value] : []; } })()
    : value;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === "string") {
        const name = item.trim();
        return name ? { type: "tool_use", tool_name: name, tool_use_id: "", tool_input: {} } : null;
      }
      if (!item || typeof item !== "object") return null;
      const ev = item as Record<string, unknown>;
      const toolName = String(ev.tool_name || ev.name || "").trim();
      const type = String(ev.type || (toolName ? "tool_use" : "thinking")).trim();
      if (type === "tool_use" && toolName) {
        return { ...ev, type, tool_name: toolName, tool_input: ev.tool_input && typeof ev.tool_input === "object" ? ev.tool_input as Record<string, unknown> : {} };
      }
      if (type === "tool_result" && toolName) {
        return { ...ev, type, tool_name: toolName, content: String(ev.content || "") };
      }
      if (type === "thinking") {
        const text = String(ev.thinking || ev.content || "").trim();
        return text ? { type: "thinking", content: text } : null;
      }
      return null;
    })
    .filter(Boolean) as ChatToolEvent[];
}

function getToolNamesFromMessage(msg: ChatMessage): string[] {
  const names = Array.isArray(msg.tool_names)
    ? msg.tool_names.map((name) => String(name || "").trim()).filter(Boolean)
    : [];
  if (names.length > 0) return Array.from(new Set(names));
  return Array.from(new Set(
    normalizeToolEventsForRender(msg.tools_called)
      .map((ev) => String(ev.tool_name || "").trim())
      .filter(Boolean)
  ));
}

function messageHasToolSummary(msg: ChatMessage): boolean {
  return Boolean(
    msg.has_tools ||
    Number(msg.tool_count || 0) > 0 ||
    getToolNamesFromMessage(msg).length > 0
  );
}

function buildSummaryToolEvents(msg: ChatMessage): ChatToolEvent[] {
  return getToolNamesFromMessage(msg).map((name) => ({
    type: "tool_use",
    tool_name: name,
    tool_use_id: "",
    tool_input: {},
    summary_only: true,
  }));
}

function mergeServerMessageWithExisting(existing: ChatMessage | undefined, serverMessage: ChatMessage): ChatMessage {
  if (!existing) return mergeMessageProjection(undefined, serverMessage) as ChatMessage;
  const versioned = mergeMessageProjection(existing, serverMessage) as ChatMessage;
  const serverTools = normalizeToolEventsForRender(serverMessage.tools_called);
  const existingTools = normalizeToolEventsForRender(existing.tools_called);
  const mergedTools = serverTools.length > 0 ? serverTools : existingTools;
  return {
    ...versioned,
    tools_called: mergedTools as ChatMessage["tools_called"],
    has_tools: Boolean(serverMessage.has_tools) || Boolean(existing.has_tools) || mergedTools.length > 0,
    tool_count: serverMessage.tool_count ?? existing.tool_count ?? mergedTools.filter((ev) => ev.type === "tool_use").length,
    tool_names: serverMessage.tool_names ?? existing.tool_names ?? Array.from(new Set(mergedTools.map((ev) => String(ev.tool_name || "")).filter(Boolean))),
    attachments: serverMessage.attachments || existing.attachments,
    attachmentPreviews: serverMessage.attachmentPreviews || existing.attachmentPreviews,
    sources: serverMessage.sources || existing.sources,
    artifact_id: serverMessage.artifact_id || existing.artifact_id,
    thinking_summary: serverMessage.thinking_summary || existing.thinking_summary,
    thought_summary: serverMessage.thought_summary || existing.thought_summary,
  };
}

function shouldPreserveAssistantBubbleIdentity(existingMessage: ChatMessage): boolean {
  if (existingMessage.role !== "assistant") return false;
  return (
    isStreamingPlaceholderMessage(existingMessage) ||
    isLocalTransientMessage(existingMessage) ||
    existingMessage.model_used === "streaming"
  );
}

function findAssistantMessageIndexForFinalization(messages: ChatMessage[], finalMessage: ChatMessage): number {
  const finalContent = normalizedMessageContent(finalMessage);
  // P0-FIX (2026-05-26): 1차 패스 — ID/render_id/execution_id 정확 매치 + draft 매치
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message.role !== "assistant") continue;
    if (!messagesBelongToSameTurn(message, finalMessage, messages)) continue;
    if (finalMessage.id && message.id === finalMessage.id) return i;
    if (finalMessage.render_id && (message.render_id === finalMessage.render_id || message.id === finalMessage.render_id)) return i;
    if (finalMessage.execution_id && message.execution_id === finalMessage.execution_id) return i;
    if (!isAssistantDraftMessage(message)) continue;
    if (isStreamingPlaceholderMessage(message)) {
      if (finalMessage.execution_id && message.execution_id && finalMessage.execution_id !== message.execution_id) continue;
      return i;
    }
    const draftContent = normalizedMessageContent(message);
    if (!draftContent || !finalContent) continue;
    const overlapLen = Math.min(120, draftContent.length, finalContent.length);
    if (overlapLen >= 30 && draftContent.slice(0, overlapLen) === finalContent.slice(0, overlapLen)) {
      return i;
    }
  }
  // P0-FIX (2026-05-26): 2차 패스 — pure content prefix match (finalized 메시지도 매칭)
  // 이유: SSE done 후 local 메시지는 ai-* ID로 finalized됨. 폴링이 DB UUID 메시지를 fetch 시
  //       ID/execution_id/render_id 모두 불일치 → 중복 버블 생성됨. content prefix로 dedup.
  if (finalContent && finalContent.length >= 30) {
    for (let i = messages.length - 1; i >= 0; i--) {
      const message = messages[i];
      if (message.role !== "assistant") continue;
      if (!messagesBelongToSameTurn(message, finalMessage, messages)) continue;
      if (message.intent === "streaming_placeholder" || message.intent === "rate_limited") continue;
      const msgContent = normalizedMessageContent(message);
      if (!msgContent || msgContent.length < 30) continue;
      const overlapLen = Math.min(200, msgContent.length, finalContent.length);
      if (overlapLen >= 30 && msgContent.slice(0, overlapLen) === finalContent.slice(0, overlapLen)) {
        return i;
      }
    }
  }
  return -1;
}

function findMessageIndexForUpsert(messages: ChatMessage[], nextMessage: ChatMessage): number {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message.role !== nextMessage.role) continue;
    if (nextMessage.id && message.id === nextMessage.id) return i;
    if (nextMessage.render_id && (message.render_id === nextMessage.render_id || message.id === nextMessage.render_id)) {
      return i;
    }
    if (message.render_id && nextMessage.id && message.render_id === nextMessage.id) return i;
    if (nextMessage.execution_id && message.execution_id === nextMessage.execution_id) return i;
  }
  return -1;
}

function finalizeAssistantMessage(existingMessage: ChatMessage, finalMessage: ChatMessage): ChatMessage {
  const mergedMessage = mergeServerMessageWithExisting(existingMessage, finalMessage);
  const preserveBubbleIdentity = shouldPreserveAssistantBubbleIdentity(existingMessage);
  const existingRenderId = existingMessage.render_id || existingMessage.id;
  const finalRenderId = finalMessage.render_id || mergedMessage.render_id || finalMessage.id;
  const nextIntent = finalMessage.intent === "streaming_placeholder"
    ? undefined
    : finalMessage.intent ?? (existingMessage.intent === "streaming_placeholder" ? undefined : existingMessage.intent);
  return {
    ...existingMessage,
    ...mergedMessage,
    id: preserveBubbleIdentity
      ? existingMessage.id
      : (finalMessage.id || mergedMessage.id || existingMessage.id),
    session_id: finalMessage.session_id || mergedMessage.session_id || existingMessage.session_id,
    execution_id: finalMessage.execution_id || existingMessage.execution_id,
    role: "assistant",
    content: mergedMessage.content ?? existingMessage.content ?? "",
    intent: nextIntent,
    render_id: preserveBubbleIdentity
      ? existingRenderId
      // AADS-BUBBLE-FLASH-P0: server UUID promotion changes React key -> bubble remount
      : (existingMessage.render_id || existingMessage.id || finalRenderId || finalMessage.id),
    created_at: existingMessage.created_at || finalMessage.created_at,
  };
}

function replaceStreamingPlaceholderWithFinal(prev: ChatMessage[], finalMessage: ChatMessage): ChatMessage[] {
  const replaceIndex = findAssistantMessageIndexForFinalization(prev, finalMessage);
  if (replaceIndex >= 0) {
    return prev.map((message, index) => (
      index === replaceIndex ? finalizeAssistantMessage(message, finalMessage) : message
    ));
  }

  const upsertIndex = findMessageIndexForUpsert(prev, finalMessage);
  if (upsertIndex >= 0) {
    return prev.map((message, index) => (
      index === upsertIndex ? finalizeAssistantMessage(message, finalMessage) : message
    ));
  }

  const fallbackId = finalMessage.id || `ai-${Date.now()}`;
  const appendedMessage: ChatMessage = {
    ...finalMessage,
    id: fallbackId,
    role: "assistant",
    content: finalMessage.content || "",
    intent: finalMessage.intent === "streaming_placeholder" ? undefined : finalMessage.intent,
    render_id: finalMessage.render_id || fallbackId,
  };
  // ★ DEDUP: placeholder 미존재 시 동일 메시지가 이미 있으면 append 차단 (다중 핸들러 경합 방지)
  const _fc = (finalMessage.content || "").trim();
  let sameSessionPlaceholderIndex = -1;
  for (let i = prev.length - 1; i >= 0; i--) {
    const message = prev[i];
    if (!finalMessage.session_id || message.session_id !== finalMessage.session_id) continue;
    if (!isStreamingPlaceholderMessage(message)) continue;
    if (!messagesBelongToSameTurn(message, finalMessage, prev)) continue;
    sameSessionPlaceholderIndex = i;
    break;
  }
  if (sameSessionPlaceholderIndex >= 0 && _fc) {
    return prev.map((message, index) => (
      index === sameSessionPlaceholderIndex ? finalizeAssistantMessage(message, finalMessage) : message
    ));
  }
  const _dupExists = prev.some((m) =>
    m.role === "assistant" && messagesBelongToSameTurn(m, finalMessage, prev) &&
    !isStreamingPlaceholderMessage(m) && (
      (m.id === finalMessage.id) ||
      (finalMessage.render_id && m.render_id && m.render_id === finalMessage.render_id) ||
      (finalMessage.execution_id && m.execution_id === finalMessage.execution_id && (m.content || "").trim() && !isInterruptedLikeMessage(m)) ||
      (_fc.length >= 10 && (m.content || "").trim() === _fc)
    )
  );
  if (_dupExists) return prev;
  return [
    ...prev.filter((message) =>
      !message.id.startsWith("ai-partial-")
    ),
    appendedMessage,
  ].sort((a, b) => messageTime(a) - messageTime(b));
}

function getLatestFinalAssistantId(messages: ChatMessage[]): string | null {
  return messages
    .filter((message) => isFinalAssistantMessage(message))
    .sort((a, b) => messageTime(b) - messageTime(a))[0]?.id || null;
}

function isFinalAssistantMessage(message: ChatMessage): boolean {
  return (
    message.role === "assistant" &&
    message.intent !== "streaming_placeholder" &&
    message.intent !== "rate_limited" &&
    !isTerminalIncompleteAssistantMessage(message) &&
    Boolean((message.content || "").trim())
  );
}

function latestFinalAssistantForExecution(messages: ChatMessage[], executionId?: string | null): ChatMessage | undefined {
  const finals = messages.filter(isFinalAssistantMessage);
  if (executionId) {
    return finals
      .filter((message) => message.execution_id === executionId)
      .sort((a, b) => messageTime(b) - messageTime(a))[0];
  }
  return finals
    .sort((a, b) => messageTime(b) - messageTime(a))[0];
}

function findLocalMatchForServerMessage(
  localMessages: ChatMessage[],
  serverMessage: ChatMessage,
  incomingMessages: ChatMessage[],
  context: ChatMessage[] = incomingMessages,
): ChatMessage | undefined {
  // User receipts belong to a request, not to an assistant execution or a
  // client/server clock interval. Several interrupts can share an execution.
  if (serverMessage.role === "user" && serverMessage.idempotency_key) {
    const receiptMatch = localMessages.find((message) => message.role === "user"
      && message.session_id === serverMessage.session_id
      && message.idempotency_key === serverMessage.idempotency_key);
    if (receiptMatch) return receiptMatch;
    localMessages = localMessages.filter((message) => !message.idempotency_key);
  }
  if (serverMessage.role === "user" && !serverMessage.idempotency_key) {
    localMessages = localMessages.filter((message) => !message.idempotency_key);
  }
  localMessages = localMessages.filter((message) => messagesBelongToSameTurn(message, serverMessage, context));
  if (serverMessage.execution_id) {
    const execMatch = localMessages.find((m) =>
      m.role === serverMessage.role && m.execution_id === serverMessage.execution_id
    );
    if (execMatch) return execMatch;
  }
  const serverContent = normalizedMessageContent(serverMessage);
  const exactContentMatch = localMessages.find((localMessage) =>
    localMessage.role === serverMessage.role &&
    normalizeQueuedInterruptDisplayContent(normalizedMessageContent(localMessage)) !== "" &&
    normalizeQueuedInterruptDisplayContent(normalizedMessageContent(localMessage)) ===
      normalizeQueuedInterruptDisplayContent(serverContent)
  );
  if (exactContentMatch) return exactContentMatch;

  if (serverMessage.intent === "streaming_placeholder" && !getLatestFinalAssistantId(incomingMessages)) {
    return localMessages.find((localMessage) => localMessage.role === "assistant" && isStreamingPlaceholderMessage(localMessage));
  }

  if (serverMessage.role === "assistant" && serverMessage.intent !== "rate_limited") {
    const latestAssistantId = getLatestFinalAssistantId(incomingMessages);
    if (serverMessage.id === latestAssistantId) {
      const placeholder = localMessages.find((localMessage) => localMessage.role === "assistant" && isStreamingPlaceholderMessage(localMessage));
      if (placeholder) return placeholder;
    }

    return localMessages.find((localMessage) => {
      if (localMessage.role !== "assistant") return false;
      const localContent = normalizedMessageContent(localMessage);
      return localContent !== "" && serverContent !== "" && (localContent.startsWith(serverContent) || serverContent.startsWith(localContent));
    });
  }

  return undefined;
}

function promoteUserEchoByReceipt(
  messages: ChatMessage[], localId: string, sessionId: string, savedId: string,
): ChatMessage[] {
  const echo = messages.find((message) => message.id === localId && message.role === "user"
    && message.session_id === sessionId && isLocalTransientMessage(message));
  if (!echo || !savedId || LOCAL_MESSAGE_PREFIXES.some((prefix) => savedId.startsWith(prefix))) return messages;
  const saved = messages.find((message) => message.id === savedId && message.session_id === sessionId
    && message.role === "user");
  // Polling can win the race against the POST receipt. Remove its extra copy
  // atomically while keeping the original React key, attachments and previews.
  return messages.filter((message) => message !== saved).map((message) => message === echo ? {
    ...echo, ...saved, id: savedId, render_id: echo.render_id || echo.id,
    attachmentPreviews: saved?.attachmentPreviews || echo.attachmentPreviews,
  } : message);
}

function mergeServerMessagesPreservingLocal(
  prev: ChatMessage[],
  incomingMessages: ChatMessage[],
  options: { preserveStreamingPlaceholders?: boolean } = {},
): ChatMessage[] {
  if (incomingMessages.length === 0) return prev;

  const incomingSessionId = incomingMessages[0]?.session_id;
  const hasIncomingStreamingPlaceholder = incomingMessages.some((message) => isStreamingPlaceholderMessage(message));
  const hasIncomingFinalAssistant = incomingMessages.some((message) =>
    message.role === "assistant" &&
    message.intent !== "rate_limited" &&
    !isAssistantDraftMessage(message)
  );
  const preserveStreamingPlaceholders = options.preserveStreamingPlaceholders
    || (
      prev.some((message) => message.session_id === incomingSessionId && isStreamingPlaceholderMessage(message)) &&
      !hasIncomingStreamingPlaceholder &&
      !hasIncomingFinalAssistant
    );

  const localMessages = prev.filter((message) =>
    isLocalTransientMessage(message) &&
    (!incomingSessionId || message.session_id === incomingSessionId)
  );
  const turnContext = [...prev, ...incomingMessages];
  const matchedLocalIds = new Set<string>();
  const incomingIds = new Set(incomingMessages.map((message) => message.id));
  const finalizedExecutionIds = new Set(
    incomingMessages
      .filter((message) =>
        message.role === "assistant" &&
        message.intent !== "streaming_placeholder" &&
        Boolean(message.execution_id) &&
        Boolean(message.content?.trim())
      )
      .map((message) => message.execution_id as string)
  );
  const hasServerAssistantAtOrAfter = (localMessage: ChatMessage) => {
    const localTime = messageTime(localMessage);
    return incomingMessages.some((message) =>
      message.role === "assistant" &&
      message.intent !== "rate_limited" &&
      messageTime(message) >= localTime - 30000 &&
      messagesBelongToSameTurn(localMessage, message, turnContext)
    );
  };
  const mergedIncoming = incomingMessages.map((serverMessage) => {
    const existingMessage = prev.find((message) => message.id === serverMessage.id);
    const serverMessageWithPreservedContent = mergeServerMessageWithExisting(existingMessage, serverMessage);
    // A user message already on screen is not the server copy of a new local echo,
    // even when the text is identical (intentional repeat).
    const hasExactUserReceipt = serverMessage.role === "user" && Boolean(serverMessage.idempotency_key)
      && localMessages.some((message) => message.role === "user"
        && message.session_id === serverMessage.session_id
        && message.idempotency_key === serverMessage.idempotency_key);
    const localMatch = existingMessage && serverMessage.role === "user" && !hasExactUserReceipt ? undefined : findLocalMatchForServerMessage(
      localMessages.filter((localMessage) => !matchedLocalIds.has(localMessage.id)),
      serverMessageWithPreservedContent,
      incomingMessages,
      turnContext,
    );
    if (!localMatch) return serverMessageWithPreservedContent;

    matchedLocalIds.add(localMatch.id);
    const localContent = localMatch.content || "";
    const serverContent = serverMessageWithPreservedContent.content || "";
    return {
      ...serverMessageWithPreservedContent,
      content: localContent.length > serverContent.length ? localContent : serverContent,
      render_id: localMatch.render_id || localMatch.id,
    };
  });

  const merged = [
    ...prev.filter((message) =>
      !incomingIds.has(message.id) &&
      !((isAssistantDraftMessage(message) || (isLocalTransientMessage(message) && message.role === "assistant")) && message.execution_id && finalizedExecutionIds.has(message.execution_id)) &&
      !(
        !preserveStreamingPlaceholders &&
        isLocalTransientMessage(message) &&
        isStreamingPlaceholderMessage(message) &&
        hasServerAssistantAtOrAfter(message)
      ) &&
      !(isLocalTransientMessage(message) && matchedLocalIds.has(message.id))
    ),
    ...mergedIncoming,
  ].sort((a, b) => messageTime(a) - messageTime(b));
  // Collapse duplicate anchors only within their own turn. Older executions
  // retain their own text and tools instead of donating them to a new bubble.
  for (let i = merged.length - 1; i >= 0; i--) {
    if (merged[i].intent === "streaming_placeholder" || isStreamingPlaceholderMessage(merged[i])) {
      const targetIndex = merged.findIndex((message, index) => index > i && isStreamingPlaceholderMessage(message)
        && messagesBelongToSameTurn(merged[i], message, merged));
      if (targetIndex >= 0) {
        if (hasMeaningfulDisplayContent(merged[i])) {
          if (targetIndex >= 0) {
            const currentContent = merged[targetIndex].content || "";
            const duplicateContent = merged[i].content || "";
            merged[targetIndex] = {
              ...merged[targetIndex],
              content: duplicateContent.length > currentContent.length ? duplicateContent : currentContent,
              thinking_summary: merged[targetIndex].thinking_summary || merged[i].thinking_summary,
              thought_summary: merged[targetIndex].thought_summary || merged[i].thought_summary,
              tools_called: merged[targetIndex].tools_called || merged[i].tools_called,
              has_tools: Boolean(merged[targetIndex].has_tools) || Boolean(merged[i].has_tools),
              tool_count: merged[targetIndex].tool_count ?? merged[i].tool_count,
              tool_names: merged[targetIndex].tool_names ?? merged[i].tool_names,
            };
          }
        }
        merged.splice(i, 1);
      }
    }
  }
  // ★ DEDUP: assistant 중복 제거 — 최종 응답을 partial/interrupted보다 우선 보존
  // 기존 로직은 ASC 순회 중 partial이 먼저 나오면 같은 execution_id의 최종 응답을 제거할 수 있었다.
  const _seenExec = new Map<string, number>();
  const _seenCont = new Map<string, number>();
  for (let i = 0; i < merged.length; i++) {
    const _m = merged[i];
    if (_m.role !== "assistant" || isStreamingPlaceholderMessage(_m)) continue;
    const _ct = (_m.content || "").trim();
    if (!_ct) continue;
    let _dupIndex: number | undefined;
    let _dupKey: { type: "exec" | "content"; value: string } | null = null;
    if (_m.execution_id && _seenExec.has(_m.execution_id)) {
      _dupIndex = _seenExec.get(_m.execution_id);
      _dupKey = { type: "exec", value: _m.execution_id };
    }
    if (_dupIndex === undefined && _ct.length >= 20) {
      const _ck = _ct;
      if (_seenCont.has(_ck) && messagesBelongToSameTurn(merged[_seenCont.get(_ck)!], _m, merged)) {
        _dupIndex = _seenCont.get(_ck);
        _dupKey = { type: "content", value: _ck };
      } else {
        _seenCont.set(_ck, i);
      }
    }
    if (_dupIndex === undefined) {
      if (_m.execution_id) _seenExec.set(_m.execution_id, i);
      continue;
    }

    const _existing = merged[_dupIndex];
    const _mPriority = assistantMergePriority(_m);
    const _existingPriority = assistantMergePriority(_existing);
    const _mLen = normalizedMessageContent(_m).length;
    const _existingLen = normalizedMessageContent(_existing).length;
    const _keepIncoming = _mPriority > _existingPriority || (_mPriority === _existingPriority && _mLen > _existingLen);
    if (_keepIncoming) {
      merged[_dupIndex] = {
        ..._existing,
        ..._m,
        render_id: _existing.render_id || _m.render_id || _existing.id || _m.id,
        tools_called: _m.tools_called || _existing.tools_called,
        has_tools: Boolean(_m.has_tools) || Boolean(_existing.has_tools),
      };
      if (_dupKey?.type === "exec") _seenExec.set(_dupKey.value, _dupIndex);
      if (_dupKey?.type === "content") _seenCont.set(_dupKey.value, _dupIndex);
    }
    merged.splice(i, 1);
    i--;
  }
  const _finalExecIds = new Set(
    merged
      .filter((m) => m.role === "assistant" && !isAssistantDraftMessage(m) && Boolean(m.execution_id))
      .map((m) => m.execution_id as string)
  );
  const _collapsed: ChatMessage[] = [];
  const _draftByExec = new Map<string, number>();
  const _draftPriority = (m: ChatMessage) => {
    if (isStreamingPlaceholderMessage(m)) return 3;
    if (isLocalTransientMessage(m)) return 2;
    return 1;
  };
  for (const message of merged) {
    if (!message.execution_id || !isAssistantDraftMessage(message)) {
      _collapsed.push(message);
      continue;
    }
    const executionId = message.execution_id;
    if (_finalExecIds.has(executionId)) continue;
    const existingIndex = _draftByExec.get(executionId);
    if (existingIndex === undefined) {
      _draftByExec.set(executionId, _collapsed.length);
      _collapsed.push(message);
      continue;
    }
    const existing = _collapsed[existingIndex];
    const existingContent = existing.content || "";
    const incomingContent = message.content || "";
    const keepIncoming =
      _draftPriority(message) > _draftPriority(existing) ||
      (_draftPriority(message) === _draftPriority(existing) && incomingContent.length > existingContent.length);
    const preferred = keepIncoming ? message : existing;
    const fallback = keepIncoming ? existing : message;
    _collapsed[existingIndex] = {
      ...preferred,
      content: incomingContent.length > existingContent.length ? incomingContent : existingContent,
      render_id: existing.render_id || fallback.render_id || existing.id || fallback.id,
      tools_called: preferred.tools_called || fallback.tools_called,
      has_tools: Boolean(preferred.has_tools) || Boolean(fallback.has_tools),
    };
  }
  return _collapsed;
}

function getWorkspaceSettings(workspace?: Workspace | null): Record<string, unknown> {
  const settings = workspace?.settings;
  return settings && typeof settings === "object" && !Array.isArray(settings) ? settings : {};
}

function coerceModelMetadata(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function collectMetadataAliases(metadata: Record<string, unknown>): string[] {
  const aliases = new Set<string>();
  for (const key of ["execution_model_id", "canonical_model"]) {
    const value = String(metadata[key] || "").trim();
    if (value) aliases.add(value);
  }
  for (const key of ["aliases", "accepted_aliases"]) {
    const values = metadata[key];
    if (!Array.isArray(values)) continue;
    for (const value of values) {
      const alias = String(value || "").trim();
      if (alias) aliases.add(alias);
    }
  }
  return Array.from(aliases);
}

function buildRuntimeModelAliasMap(rows: LlmRegistryModel[]): Map<string, string> {
  const aliasMap = new Map<string, string>();
  for (const row of rows) {
    const metadata = coerceModelMetadata(row.metadata);
    const aliasOf = String(metadata.alias_of || metadata.canonical_model || "").trim();
    const canonicalModelId = aliasOf || String(row.model_id || "").trim();
    if (!canonicalModelId) continue;
    const rowModelId = String(row.model_id || "").trim();
    if (rowModelId) aliasMap.set(rowModelId, canonicalModelId);
    aliasMap.set(canonicalModelId, canonicalModelId);
    for (const alias of collectMetadataAliases(metadata)) {
      aliasMap.set(alias, canonicalModelId);
    }
  }
  return aliasMap;
}

function isSelectableRegistryModel(row: LlmRegistryModel): boolean {
  const metadata = coerceModelMetadata(row.metadata);
  if (metadata.alias_of || metadata.model_source === "accepted_alias") return false;
  return row.is_executable === true && row.is_active !== false;
}

function normalizeModelIdForSelector(modelId?: string | null, aliasMap?: Map<string, string>): string {
  const trimmed = (modelId || "").trim();
  if (!trimmed) return trimmed;
  // Provider-scoped IDs are transport identities, never catalog aliases.
  if (trimmed.includes(":")) return trimmed;
  if (aliasMap?.has(trimmed)) return aliasMap.get(trimmed) || trimmed;
  return LEGACY_MODEL_ID_ALIASES[trimmed] ?? trimmed;
}

function formatCostLabel(inputCost?: string | number | null, outputCost?: string | number | null): string {
  const input = Number(inputCost);
  const output = Number(outputCost);
  if (!Number.isFinite(input) || !Number.isFinite(output)) return "변동";
  if (input === 0 && output === 0) return "무료";
  return `$${input}/$${output}`;
}

function buildChatPreferenceKey(provider: string | undefined, modelId: string): string {
  const normalizedModel = (modelId || "").trim();
  if (!normalizedModel || normalizedModel === "mixture" || normalizedModel === "auto") return "mixture";
  const normalizedProvider = (provider || "legacy").trim().toLowerCase();
  return `${normalizedProvider}:${normalizedModel}`;
}

function preferenceKeyForSelectorId(optionId: string, provider?: string, aliasMap?: Map<string, string>): string {
  if (!optionId || optionId === "mixture" || optionId === "auto") return "mixture";
  if (optionId.includes(":")) return optionId;
  return buildChatPreferenceKey(provider, normalizeModelIdForSelector(optionId, aliasMap));
}

function buildSelectableModelOption(row: LlmRegistryModel, duplicateModelIds: Set<string>): SelectableModelOption {
  const modelId = String(row.model_id || "").trim();
  const optionId = row.provider === "antigravity" || duplicateModelIds.has(modelId) ? `${row.provider}:${modelId}` : modelId;
  const costLabel = formatCostLabel(row.input_cost, row.output_cost);
  const isActive = Boolean(row.is_active || row.is_selectable || row.is_executable);
  return {
    id: optionId,
    modelId,
    preferenceKey: buildChatPreferenceKey(row.provider, row.model_id),
    name: agyDisplayName(row.provider, modelId, row.display_name),
    provider: row.provider || "legacy",
    cost: costLabel,
    isActive,
  };
}

function buildNormalizedPreferenceMap(
  preferences: ChatModelPreference[],
  aliasMap?: Map<string, string>,
): Map<string, ChatModelPreference> {
  const normalized = new Map<string, ChatModelPreference>();
  for (const item of preferences) {
    const preferenceKey = item.preference_key || buildChatPreferenceKey(item.provider, item.model_id);
    normalized.set(preferenceKey, item);
    if (!item.preference_key) {
      normalized.set(item.model_id, item);
      normalized.set(normalizeModelIdForSelector(item.model_id, aliasMap), item);
    }
  }
  return normalized;
}

function StreamingCaret({ height = 14, color = "var(--ct-accent)" }: { height?: number; color?: string }) {
  return (
    <span
      aria-hidden="true"
      data-streaming-caret="true"
      style={{
        display: "inline-block",
        width: "2px",
        height: `${height}px`,
        background: color,
        marginLeft: "3px",
        animation: "ct-blink 0.9s ease-in-out infinite",
        verticalAlign: "text-bottom",
        borderRadius: "2px",
        flexShrink: 0,
      }}
    />
  );
}

const RESPONSE_OVERVIEW_MIN_CHARS = 1200;
const RESPONSE_OVERVIEW_MAX_SECTIONS = 7;
const RESPONSE_OVERVIEW_SOURCE_TAG_RE = /\[(?:DB\s*조회|코드\s*확인|로그|명령|도구|검증|실측|출처|공식문서|미측정)[^\]]*\]/gi;

type ApprovalScope = "single" | "mission" | "session" | "project";

// 승인 범위별 시간·횟수 상한.
//
// 2026-09-15 대표님 지시 — "세션별, 프로젝트별 승인부분을 주고 진행하게".
// 그전에는 이번 건만 / 같은 대상 둘뿐이라, 대상이 바뀔 때마다 새 카드가 떴다
// (12시간 카드 89장에 실사용 18회). 범위를 넓히되 **무제한은 두지 않는다** —
// 넓을수록 오래 가지만 시간과 횟수가 둘 다 걸려 있다.
const APPROVAL_GRANTS: Record<ApprovalScope, { hours: number; max: number; label: string; hint: string }> = {
  single: { ...SINGLE_APPROVAL_GRANT, label: "이번 건만", hint: "이 요청 하나만 1회 허용 (2시간)" },
  mission: { hours: 2, max: 20, label: "같은 대상", hint: "이 대화에서 같은 도구로 같은 대상을 최대 20회 (2시간)" },
  session: { hours: 4, max: 50, label: "이 대화 동안", hint: "이 대화에서 같은 도구를 대상 구분 없이 최대 50회 (4시간)" },
  project: { hours: 8, max: 100, label: "이 프로젝트 동안", hint: "다른 대화까지 포함해 같은 프로젝트에서 같은 도구를 최대 100회 (8시간)" },
};

// 주문·자금(critical)에는 넓은 범위를 **그리지 않는다.** 서버도 눌린 뒤에
// 미션으로 낮추지만, 누를 수 있게 두면 언젠가 눌린다.
function approvalScopesFor(risk?: string): ApprovalScope[] {
  return risk === "critical"
    ? ["single", "mission"]
    : ["single", "mission", "session", "project"];
}

const RESPONSE_OVERVIEW_WORKFLOW_RE = /(목표|요청|목적|계획|플랜|진행|수행\s*내역|조치\s*내역|결과|완료|검증|테스트|리스크|문제점|다음\s*단계|권장\s*조치)/;

type ResponseOverview = {
  leadLines: string[];
  sections: string[];
  nextAction: string;
  hasBrief: boolean;
  hasGoal: boolean;
  hasPlan: boolean;
  hasSteps: boolean;
  hasProgress: boolean;
  hasResult: boolean;
  hasVerification: boolean;
  hasRisk: boolean;
  hasEvidence: boolean;
  sourceTagCount: number;
  tableCount: number;
  codeBlockCount: number;
};

function cleanOverviewLine(line: string): string {
  return line
    .replace(/^#{1,6}\s+/, "")
    .replace(/^[-*]\s+/, "")
    .replace(/^\d+\.\s+/, "")
    .replace(/\*\*/g, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .trim();
}

function summarizeLeadLines(content: string): string[] {
  const lines = content
    .split("\n")
    .map(cleanOverviewLine)
    .filter((line) => line.length > 0 && !/^\|/.test(line) && !/^[-:|\s]+$/.test(line));

  const preferred = lines.filter((line) => /^(✅|⚠️|❌|결론|요약|판정|현황|답변|지시 파악|지시파악|요청 파악|목표|계획|플랜|실행순서|실행 순서|진행|수행 내역|결과|검증|리스크|다음)/.test(line));
  const source = preferred.length > 0 ? preferred : lines;
  return source.slice(0, 2).map((line) => line.length > 150 ? `${line.slice(0, 147)}...` : line);
}

function extractResponseSections(content: string): string[] {
  const sections: string[] = [];
  const headingRe = /^\s{0,3}#{2,4}\s+(.+)$/gm;
  let match: RegExpExecArray | null;
  while ((match = headingRe.exec(content)) !== null) {
    const title = cleanOverviewLine(match[1] || "");
    if (title && !sections.includes(title)) sections.push(title);
    if (sections.length >= RESPONSE_OVERVIEW_MAX_SECTIONS) break;
  }
  return sections;
}

function extractNextAction(content: string): string {
  const lines = content.split("\n").map(cleanOverviewLine).filter(Boolean);
  const direct = lines.find((line) => /^(→\s*)?(다음 단계|권장 조치|즉시 실행|후속 조치)/.test(line));
  if (direct) return direct.length > 150 ? `${direct.slice(0, 147)}...` : direct;
  const arrow = lines.find((line) => line.startsWith("→"));
  return arrow ? (arrow.length > 150 ? `${arrow.slice(0, 147)}...` : arrow) : "";
}

function buildResponseOverview(content: string): ResponseOverview | null {
  const sections = extractResponseSections(content);
  const tableCount = (content.match(/\|[^\n]+\|\s*\n\s*\|[\s\-:|]+\|/g) || []).length;
  const codeBlockCount = (content.match(/```/g) || []).length / 2;
  const sourceTagCount = (content.match(RESPONSE_OVERVIEW_SOURCE_TAG_RE) || []).length;
  const hasWorkflowSignals = RESPONSE_OVERVIEW_WORKFLOW_RE.test(content);
  const hasOverviewSignals = hasWorkflowSignals || sections.length > 1 || tableCount > 0 || codeBlockCount > 0 || sourceTagCount > 0;
  if (content.length < RESPONSE_OVERVIEW_MIN_CHARS && !hasWorkflowSignals) return null;
  if (!hasOverviewSignals && content.length < 3000) return null;

  return {
    leadLines: summarizeLeadLines(content),
    sections,
    nextAction: extractNextAction(content),
    hasBrief: /(지시\s*(?:확인|파악|정리|요약|범위)|요청\s*(?:확인|파악|정리|요약|범위)|질문\s*(?:확인|파악))/.test(content),
    hasGoal: /(목표|요청|목적|완료\s*기준|성공\s*기준)/.test(content),
    hasPlan: /(계획|플랜|작업\s*순서|수행\s*계획|조치\s*계획|진행\s*방식)/.test(content),
    hasSteps: /(실행\s*순서|작업\s*순서|진행\s*순서|실행\s*단계|수행\s*단계|수행\s*내역|조치\s*내역|\d\s*단계)/.test(content),
    hasProgress: /(진행|수행\s*내역|조치\s*내역|작업\s*내역|적용\s*범위|반영\s*상태)/.test(content),
    hasResult: /(결과|완료|반영|적용|성공|실패|미완료|처리됨|해소)/.test(content),
    hasVerification: /(검증|테스트|완료기준|성공 기준|health|build|lint|py_compile)/i.test(content),
    hasRisk: /(리스크|문제|문제점|이상 항목|미완료|주의|한계)/.test(content),
    hasEvidence: /(근거|출처|실측|DB|로그|코드 확인|명령)/.test(content),
    sourceTagCount,
    tableCount,
    codeBlockCount: Math.floor(codeBlockCount),
  };
}

function ResponseOverviewPanel({
  overview,
  isMobile,
  onJumpTo,
}: {
  overview: ResponseOverview;
  isMobile: boolean;
  onJumpTo?: (target: string) => void;
}) {
  const indicators = [
    { label: "지시파악", ok: overview.hasBrief },
    { label: "목표", ok: overview.hasGoal },
    { label: "계획", ok: overview.hasPlan },
    { label: "실행순서", ok: overview.hasSteps || overview.hasProgress },
    { label: "결과", ok: overview.hasResult },
    { label: "검증", ok: overview.hasVerification },
    { label: "리스크", ok: overview.hasRisk },
    { label: "다음", ok: Boolean(overview.nextAction) },
  ];

  return (
    <div
      aria-label="응답 개요"
      style={{
        marginBottom: "10px",
        padding: isMobile ? "10px" : "10px 12px",
        borderRadius: "8px",
        border: "1px solid rgba(94, 234, 212, 0.28)",
        borderLeft: "3px solid #14b8a6",
        background: "rgba(20, 184, 166, 0.08)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "7px" }}>
        <div style={{ fontSize: "12px", fontWeight: 700, color: "#5eead4" }}>답변 빠른 확인</div>
        <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", justifyContent: "flex-end" }}>
          {indicators.map((item) => (
            <button
              type="button"
              key={item.label}
              title={item.ok ? `${item.label} 항목 확인됨` : `${item.label} 항목이 본문에서 명확하지 않음`}
              disabled={!item.ok}
              onClick={() => item.ok && onJumpTo?.(item.label)}
              style={{
                fontSize: "10px",
                lineHeight: 1,
                padding: "4px 6px",
                borderRadius: "999px",
                color: item.ok ? "#ccfbf1" : "var(--ct-text2)",
                background: item.ok ? "rgba(20, 184, 166, 0.18)" : "rgba(148, 163, 184, 0.10)",
                border: `1px solid ${item.ok ? "rgba(94, 234, 212, 0.24)" : "rgba(148, 163, 184, 0.16)"}`,
                cursor: item.ok && onJumpTo ? "pointer" : "default",
                opacity: item.ok ? 1 : 0.72,
              }}
            >
              {item.ok ? "✓" : "!"} {item.label}
            </button>
          ))}
        </div>
      </div>

      {overview.leadLines.length > 0 && (
        <div style={{ display: "grid", gap: "4px", marginBottom: overview.sections.length > 0 ? "8px" : "0" }}>
          {overview.leadLines.map((line, lineIdx) => (
            <div key={`${lineIdx}-${line}`} style={{ fontSize: isMobile ? "13px" : "12.5px", lineHeight: 1.55, color: "var(--ct-text)" }}>
              {line}
            </div>
          ))}
        </div>
      )}

      {overview.sections.length > 0 && (
        <div style={{ display: "flex", gap: "5px", flexWrap: "wrap", marginBottom: overview.nextAction ? "8px" : "0" }}>
          {overview.sections.map((section) => (
            <button
              type="button"
              key={section}
              onClick={() => onJumpTo?.(section)}
              style={{
                maxWidth: isMobile ? "100%" : "220px",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                fontSize: "11px",
                padding: "4px 7px",
                borderRadius: "6px",
                color: "var(--ct-text)",
                background: "rgba(15, 23, 42, 0.22)",
                border: "1px solid rgba(148, 163, 184, 0.16)",
                cursor: onJumpTo ? "pointer" : "default",
                textAlign: "left",
              }}
            >
              {section}
            </button>
          ))}
        </div>
      )}

      {overview.nextAction && (
        <button
          type="button"
          onClick={() => onJumpTo?.("다음")}
          style={{
            display: "block",
            width: "100%",
            fontSize: "11.5px",
            lineHeight: 1.5,
            color: "var(--ct-text2)",
            background: "transparent",
            border: 0,
            padding: 0,
            textAlign: "left",
            cursor: onJumpTo ? "pointer" : "default",
          }}
        >
          {overview.nextAction}
        </button>
      )}

      {(overview.tableCount > 0 || overview.codeBlockCount > 0 || overview.sourceTagCount > 0) && (
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px", fontSize: "10.5px", color: "var(--ct-text2)" }}>
          {overview.tableCount > 0 && <span>표 {overview.tableCount}개</span>}
          {overview.codeBlockCount > 0 && <span>코드 {overview.codeBlockCount}개</span>}
          {overview.sourceTagCount > 0 && <span>출처태그 {overview.sourceTagCount}개</span>}
        </div>
      )}
    </div>
  );
}

// ── MessageItem: React.memo로 개별 메시지 리렌더링 최적화 ──
interface MessageItemProps {
  msg: ChatMessage;
  idx: number;
  historyActionsLocked: boolean;
  editingMsgId: string | null;
  editText: string;
  setEditingMsgId: (id: string | null) => void;
  setEditText: (text: string) => void;
  handleDeleteMessage: (id: string, role: string) => void;
  handleCopyToInput: (content: string) => void;
  handleEditResend: (msgId: string, newContent: string) => void;
  onRegenerate?: (msgId: string, mode?: "regenerate" | "continue") => void;
  onCreateDirectiveFromResponse?: (msg: ChatMessage) => void;
  directiveDrafting?: boolean;
  onReplyTo?: (msg: ChatMessage) => void;
  onBranch?: (msg: ChatMessage) => void;
  replyTarget?: ChatMessage | null;
  isActiveStreaming?: boolean;
  streamingContent?: string;
  streamingThinking?: string;
  streamToolStatus?: string | null;
  streamToolLogs?: Array<{icon: string; text: string; sub?: string}>;
  onStopStreaming?: () => void;
  stopRequesting?: boolean;
  onResumeInterrupted?: (modelOverride?: string) => void;
  selectedResumeModel?: string;
  onViewReport?: () => void;
  linkedArtifact?: { id: string; title: string; artifact_type: string; content: string };
  onViewArtifact?: (artifactId: string) => void;
  onDocumentLinkClick?: DocumentLinkHandler;
  onOpenLightbox?: (srcs: string[], idx: number) => void;
  isLastAssistantMsg?: boolean;
  onRequestToolHydration?: (msg: ChatMessage) => void;
  onViewportTarget?: (element: HTMLElement) => void;
  screenSize: ScreenSize;
  mobileFontPx: number;
  /** 이 응답 버블이 반영한 추가 지시 (assistant 전용) */
  appliedInterrupts?: InterruptRef[];
  /** 어느 응답도 먹지 않은 추가 지시 (user 전용) */
  interruptUnresolved?: boolean;
  onJumpToMessage?: (messageId: string) => void;
  onResendInterrupt?: (msg: ChatMessage) => void;
  /** 30분을 넘긴 대기 지시를 다음 응답에 반영 */
  onApplyPendingInterrupt?: (messageId: string) => void;
  /** 대기 지시를 무름 */
  onCancelPendingInterrupt?: (messageId: string) => void;
  /** 잘못 보낸 지시 회수 — 실행 중단 + 대화에서 내림 */
  onRetractMessage?: (messageId: string) => void;
  /** 서버 스냅샷 기반 추가 지시 접수 카드 */
  interruptLifecycle?: InterruptLifecycleItem;
  /** 이 답변이 올린 승인 대기 — 버블 아래에 승인/추가지시 버튼으로 붙는다 */
  bubbleApprovals?: Array<{
    id: string; tool: string; summary: string; at: string; risk?: string;
    gate_source?: string; source_message_id?: string | null;
  }>;
  approvalBusyId?: string | null;
  /** 카드별 실패 안내 — 해당 카드 안쪽에 role=alert 로 그린다 */
  approvalErrors?: Record<string, string>;
  onDismissApprovalError?: (id: string) => void;
  onRefreshApprovals?: () => void;
  onDecideApproval?: (id: string, decision: "approved" | "rejected", scope?: ApprovalScope) => void;
  onOpenApproval?: (id: string) => void;
  /** Vault 보안 입력 카드 — 승인 버튼 대신 아이디·비밀번호 폼으로 그린다 */
  bubbleVaultCards?: VaultCredentialCardData[];
  onDismissVaultCard?: (id: string) => void;
  /** 승인 대신 말로 고쳐 주실 때 — 카드는 대기 상태로 남는다 */
  onExtraInstruction?: (text: string) => void;
}

const MessageItem = memo(function MessageItem({
  msg, idx, historyActionsLocked, editingMsgId, editText,
  setEditingMsgId, setEditText, handleDeleteMessage, handleCopyToInput, handleEditResend,
  onRegenerate, onCreateDirectiveFromResponse, directiveDrafting = false, onReplyTo, onBranch, replyTarget,
  isActiveStreaming, streamingContent, streamingThinking, streamToolStatus, streamToolLogs, onStopStreaming, stopRequesting,
  onResumeInterrupted, selectedResumeModel,
  onViewReport, linkedArtifact, onViewArtifact, onDocumentLinkClick, onOpenLightbox, isLastAssistantMsg,
  onRequestToolHydration,
  onViewportTarget,
  screenSize, mobileFontPx,
  appliedInterrupts, interruptUnresolved = false, onJumpToMessage, onResendInterrupt,
  onApplyPendingInterrupt, onCancelPendingInterrupt, onRetractMessage, interruptLifecycle,
  bubbleApprovals, approvalBusyId, approvalErrors, onDismissApprovalError, onRefreshApprovals, onDecideApproval, onOpenApproval, onExtraInstruction,
  bubbleVaultCards, onDismissVaultCard,
}: MessageItemProps) {
  const [extraOpen, setExtraOpen] = useState(false);
  const [extraText, setExtraText] = useState("");
  const [interruptListOpen, setInterruptListOpen] = useState(false);
  const [interruptListOpenBottom, setInterruptListOpenBottom] = useState(false);
  // 같은 요약줄을 버블 위아래 두 곳에 건다. 긴 보고에서는 상단 줄이 화면 밖으로
  // 밀려나, 다 읽고 났을 때 "무엇이 반영된 답인지" 확인할 방법이 없었다.
  const renderAppliedInterrupts = (placement: "top" | "bottom") => {
    if (msg.role !== "assistant" || !appliedInterrupts || appliedInterrupts.length === 0) return null;
    const open = placement === "top" ? interruptListOpen : interruptListOpenBottom;
    const setOpen = placement === "top" ? setInterruptListOpen : setInterruptListOpenBottom;
    return (
      <div style={placement === "top"
        ? { marginBottom: "6px", marginLeft: "4px" }
        : { marginTop: "6px", marginLeft: "4px" }}>
        <button
          type="button"
          title="이 응답이 반영한 추가지시 목록"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen((v) => !v); }}
          style={{
            display: "inline-flex", alignItems: "center", gap: "4px",
            padding: "2px 8px", borderRadius: "10px",
            fontSize: "11px", fontWeight: 700, cursor: "pointer",
            background: "rgba(37,99,235,0.10)", color: "#2563eb",
            border: "1px solid rgba(37,99,235,0.24)",
          }}
        >↳ 반영된 추가지시 {appliedInterrupts.length}건 {open ? "\u25b2" : "\u25bc"}</button>
        {open && (
          <div style={{ marginTop: "4px", display: "flex", flexDirection: "column", gap: "3px" }}>
            {appliedInterrupts.map((ref, i) => (
              <button
                key={`${placement}-${ref.id}`}
                type="button"
                title="원문 지시로 이동"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); onJumpToMessage?.(ref.id); }}
                style={{
                  textAlign: "left", padding: "3px 8px", borderRadius: "8px",
                  fontSize: "11px", cursor: onJumpToMessage ? "pointer" : "default",
                  background: "rgba(37,99,235,0.05)", color: "var(--ct-text2)",
                  border: "1px solid rgba(37,99,235,0.16)",
                }}
              >{i + 1}. {ref.text.slice(0, 120)}{ref.text.length > 120 ? "\u2026" : ""}</button>
            ))}
          </div>
        )}
      </div>
    );
  };
  const isMobileMessage = screenSize === "mobile";
  const mobileReadableText = isMobileMessage ? `${mobileFontPx}px` : "14px";
  const mobileReadableLineHeight = isMobileMessage ? "1.78" : "1.6";
  const CrfMarkdown = useCallback(
    ({ content }: { content: string }) => (
      <MarkdownBlock text={content} onDocumentLinkClick={onDocumentLinkClick} />
    ),
    [onDocumentLinkClick],
  );
  // reply_to_id가 있으면 원본 메시지 찾기

  const isStreamingPlaceholder = msg.intent === "streaming_placeholder" || msg.intent?.startsWith("streaming");
  const isInterruptedAssistant = msg.role === "assistant" && (msg.intent === "interrupted_partial" || msg.model_used === "interrupted");
  const hasLiveStreamingContent = Boolean(streamingContent && isStreamingPlaceholder);
  const hasLiveTransitionStatus = Boolean(isStreamingPlaceholder && isLiveStreamStatusHint(streamToolStatus));
  const canRequestStop = Boolean(onStopStreaming && isStreamingPlaceholder);
  const isActiveStreamingPlaceholder = Boolean(isActiveStreaming || hasLiveStreamingContent || hasLiveTransitionStatus || canRequestStop);
  const placeholderStatus = streamingPlaceholderStatus(msg, isActiveStreamingPlaceholder, streamToolStatus);
  const isRecoverablePlaceholder = Boolean(placeholderStatus?.recoverable && !isActiveStreamingPlaceholder);
  const assistantBubbleOpacity = (msg.intent === "regenerated" || msg.intent === "continued") ? ((msg.content?.length ?? 0) > 200 ? 0.82 : 0.6) : isStreamingPlaceholder ? 0.92 : 1;
  const isVisiblyStreaming = isActiveStreamingPlaceholder;
  const [durationTick, setDurationTick] = useState(() => Date.now());
  useEffect(() => {
    if (msg.role !== "assistant" || !isVisiblyStreaming) return;
    const timer = window.setInterval(() => setDurationTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [isVisiblyStreaming, msg.role]);
  const persistedDurationMs = msg.role === "assistant" ? responseDurationMs(msg) : null;
  const liveDurationMs = msg.role === "assistant" && isVisiblyStreaming
    ? Math.max(0, durationTick - messageTime(msg))
    : null;
  const durationMs = isVisiblyStreaming ? liveDurationMs : persistedDurationMs;
  const durationLabel = isVisiblyStreaming ? "진행" : "소요";
  const interruptionDiagnostics = msg.role === "assistant"
    ? interruptionDiagnosticSummary(msg)
    : null;
  const finalThinkingSummary = msg.role === "assistant" && !isVisiblyStreaming
    ? String(msg.thinking_summary || msg.thought_summary || "").trim()
    : "";
  const normalizedToolEvents = normalizeToolEventsForRender(msg.tools_called);
  // 진행 중에도 도구 목록을 보여준다.
  //
  // 2026-09-14 이전에는 `!isVisiblyStreaming` 조건이 붙어 **끝난 뒤에만**
  // 펼쳐졌다. 정작 필요한 것은 도는 동안이다. 22분간 도구를 89번 부르는데
  // 화면에는 "생성 중 (도구 45회)" 한 줄뿐이었다.
  //
  // 스트리밍 중에는 본문이 따로 흐르므로 자동으로 펼치지는 않는다 —
  // 접힌 채로 두고 개수를 보여주면 필요할 때 열어보면 된다.
  const hasToolSummary = msg.role === "assistant" && !streamingContent && messageHasToolSummary(msg);
  const toolEventsForRender = normalizedToolEvents.length > 0 ? normalizedToolEvents : buildSummaryToolEvents(msg);
  const toolHydrationStatus = String(msg.tool_hydration_status || "");

  const [toolsOpen, setToolsOpen] = useState(() => Boolean(isLastAssistantMsg));
  // 도구 칩은 한 버블에 수백 개가 들어올 수 있다. 세션 5090a247 의 한 메시지는
  // 본문이 245자인데 도구 기록이 676개(279KB)였고, 이런 버블이 여러 개면
  // DOM 이 폭발해 페이지가 멈춘다. 처음 일부만 그리고 나머지는 요청 시 늘린다.
  const [toolChipLimit, setToolChipLimit] = useState(TOOL_CHIP_PAGE);
  const forceToolsOpen = Boolean(isLastAssistantMsg && !isVisiblyStreaming);
  const effectiveToolsOpen = forceToolsOpen || toolsOpen;
  // P1: 긴 보고서 접이식 상태
  const [contentCollapseTouched, setContentCollapseTouched] = useState(false);
  const [contentCollapsed, setContentCollapsed] = useState(
    () => msg.role === "assistant" && msg.content.length > 800 && !isStreamingPlaceholder && !isLastAssistantMsg
  );
  // AADS-SCROLL-JUMP-P2: 한 번이라도 "마지막 어시스턴트 메시지"로 펼쳐져 있던 보고서는
  // 이후 새 메시지가 붙어 isLastAssistantMsg가 false로 바뀌어도 되접지 않는다.
  // 이 자동 접힘은 뷰포트 앵커 경로를 타지 않고 overflowAnchor:none 때문에
  // 브라우저 기본 보정도 없어, 수천 px 높이가 한 번에 사라지며 scrollTop이 0쪽으로 클램프된다.
  const wasEverLastAssistantRef = useRef(isLastAssistantMsg);
  useEffect(() => {
    if (isLastAssistantMsg) wasEverLastAssistantRef.current = true;
  }, [isLastAssistantMsg]);
  useEffect(() => {
    // A server refresh can change the content length while an older report is
    // open. Never discard the reader's explicit expand/collapse choice then:
    // collapsing the row removes its height and jumps the outer viewport up.
    if (contentCollapseTouched || (wasEverLastAssistantRef.current && !isLastAssistantMsg)) return;
    const timeout = window.setTimeout(() => {
      setContentCollapsed(msg.role === "assistant" && msg.content.length > 800 && !isStreamingPlaceholder && !isLastAssistantMsg);
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [contentCollapseTouched, isLastAssistantMsg, isStreamingPlaceholder, msg.content.length, msg.id, msg.role]);
  const forceContentOpen = Boolean(isLastAssistantMsg && !isStreamingPlaceholder && msg.role === "assistant" && !contentCollapseTouched);
  const effectiveContentCollapsed = isStreamingPlaceholder || forceContentOpen ? false : contentCollapsed;
  const activeStreamingContent = isActiveStreamingPlaceholder
    ? (streamingContent || msg.content || "")
    : streamingContent;
  // 2026-09-16: 라이브 본문을 더 이상 잘라내지 않는다.
  //
  // 예전에는 8,000자를 넘으면 앞부분을 버리고 꼬리만 그렸다(BUBBLE-FLASH-P1).
  // 재파싱 비용 때문이었는데, 대표님이 읽고 계시던 윗부분이 스트리밍 도중
  // 사라지는 부작용이 있었다. 이제 StreamingMarkdownBlock 이 확정 블록을
  // 얼리고 꼬리만 다시 파싱하므로 자를 이유가 없다. 높이도 단조 증가만 해서
  // SCROLL-JUMP 경로를 건드리지 않는다.
  const displayedStreamingContent = activeStreamingContent;
  // 2026-09-16: 도구 구간에는 본문이 비어 진행 패널만 남는다.
  //
  // 모델이 도구를 부르는 동안에는 텍스트 토큰이 나오지 않는다. 직전 턴은
  // 도구 67회에 본문 496자였다. 그 구간의 버블에는 이 패널이 전부인데,
  // 패널이 맨 위에 멈춰 있어 방금 무엇을 했는지가 화면 밖으로 밀렸다.
  // 새 기록이 붙을 때마다 최신 줄로 따라 내려가고, 본문이 없는 동안에는
  // 패널을 더 높게 쓴다.
  const toolLogCount = streamToolLogs?.length || 0;
  const lastToolLogText = streamToolLogs?.[toolLogCount - 1]?.text || "";
  const toolLogViewport = useToolLogFollow(
    String(msg.id), `${toolLogCount}:${lastToolLogText}:${streamToolStatus || ""}`,
  );
  const responseOverview = useMemo(
    () => (msg.role === "assistant" && !isVisiblyStreaming ? buildResponseOverview(msg.content || "") : null),
    [isVisiblyStreaming, msg.content, msg.role],
  );
  const bubbleContentRef = useRef<HTMLDivElement | null>(null);
  const jumpToResponseOverviewTarget = useCallback((target: string) => {
    if (!target) return;
    setContentCollapseTouched(true);
    setContentCollapsed(false);
    const normalizedTarget = target.replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
    const aliases: Record<string, string[]> = {
      지시파악: ["지시파악", "지시확인", "지시정리", "요청확인", "요청파악", "요청정리", "요청범위", "질문파악"],
      목표: ["목표", "요청", "목적", "완료기준", "성공기준"],
      계획: ["계획", "플랜", "작업순서", "수행계획", "조치계획", "진행방식"],
      실행순서: ["실행순서", "작업순서", "진행순서", "실행단계", "수행단계", "수행내역", "조치내역", "작업내역", "적용범위", "반영상태"],
      결과: ["결과", "완료", "반영", "적용", "성공", "실패", "미완료", "처리됨", "해소"],
      검증: ["검증", "테스트", "완료기준", "성공기준", "health", "build", "lint", "pycompile"],
      리스크: ["리스크", "문제", "문제점", "이상항목", "미완료", "주의", "한계"],
      다음: ["다음", "다음단계", "권장조치", "즉시실행", "후속조치"],
    };
    const candidates = [normalizedTarget, ...(aliases[target] || [])]
      .map((value) => value.replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase())
      .filter(Boolean);
    window.setTimeout(() => {
      const root = bubbleContentRef.current;
      if (!root) return;
      const body = root.querySelector<HTMLElement>("[data-response-body='true']") || root;
      const nodes = Array.from(
        body.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6,p,li,summary,div")
      );
      const targetNode = nodes.find((node) => {
        const text = (node.textContent || "").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
        return text && candidates.some((candidate) => text.includes(candidate));
      }) || body;
      const previousOutline = targetNode.style.outline;
      const previousOffset = targetNode.style.scrollMarginTop;
      targetNode.style.scrollMarginTop = "96px";
      targetNode.style.outline = "2px solid rgba(20, 184, 166, 0.55)";
      onViewportTarget?.(targetNode);
      window.setTimeout(() => {
        targetNode.style.outline = previousOutline;
        targetNode.style.scrollMarginTop = previousOffset;
      }, 1200);
    }, 80);
  }, [onViewportTarget]);

  return (
    <div
      data-message-id={msg.id}
      data-message-render-id={msg.render_key || msg.render_id || msg.id}
      data-history-actions-locked={historyActionsLocked ? "true" : "false"}
      className="ct-msg-enter group"
      style={{
        display: "flex",
        justifyContent: msg.role === "user" ? "flex-end" : "flex-start",
        overflowAnchor: "none" as never,
        ...(msg.branch_id ? { marginLeft: "24px", borderLeft: "2px solid rgba(34,197,94,0.4)", paddingLeft: "12px" } : {}),
      }}
    >
      {/* P2-2: 분기 배지 */}
      {msg.branch_point_id && msg.role === "user" && (
        <div style={{ marginBottom: "4px", marginRight: "4px", textAlign: "right" }}>
          <span style={{
            display: "inline-flex", alignItems: "center", gap: "4px",
            padding: "2px 8px", borderRadius: "12px", fontSize: "11px", fontWeight: 600,
            background: "rgba(34,197,94,0.15)", color: "#22c55e", border: "1px solid #22c55e33",
          }}>🔀 분기</span>
        </div>
      )}
      {/* 방식A/B 버튼: 사용자 메시지 왼쪽에 호버 시 표시 */}
      {msg.role === "user" && msg.intent === "system_trigger" && (
        <div style={{ marginBottom: "4px", marginRight: "4px", textAlign: "right" }}>
          <span style={{
            display: "inline-flex", alignItems: "center", gap: "4px",
            padding: "2px 8px", borderRadius: "12px", fontSize: "11px", fontWeight: 600,
            background: "rgba(59,130,246,0.15)", color: "#3b82f6", border: "1px solid #3b82f633",
          }}>⚙️ 시스템 트리거</span>
        </div>
      )}
      {/* user buttons moved to bottom */ false && !historyActionsLocked && !msg.id.startsWith("tmp-") && msg.intent !== "system_trigger" && (
        <div className="flex items-center gap-1 mr-2 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            onClick={() => {
              setEditingMsgId(msg.id);
              setEditText(msg.content);
            }}
            title="수정 후 재전송"
            style={{
              width: "28px", height: "28px", borderRadius: "50%",
              background: "var(--ct-ai)", border: "1px solid var(--ct-border)",
              color: "var(--ct-text2)", fontSize: "13px",
              display: "flex", alignItems: "center", justifyContent: "center",
              cursor: "pointer",
            }}
          >✏️</button>
          <button
            onClick={() => handleCopyToInput(msg.content)}
            title="입력창에 복사 (재지시)"
            style={{
              width: "28px", height: "28px", borderRadius: "50%",
              background: "var(--ct-ai)", border: "1px solid var(--ct-border)",
              color: "var(--ct-text2)", fontSize: "13px",
              display: "flex", alignItems: "center", justifyContent: "center",
              cursor: "pointer",
            }}
          >🔄</button>
          {onBranch && (
            <button
              onClick={() => onBranch?.(msg)}
              title="여기서 분기 (다른 질문으로 대화 분기)"
              style={{
                width: "28px", height: "28px", borderRadius: "50%",
                background: "rgba(34,197,94,0.1)", border: "1px solid rgba(34,197,94,0.3)",
                color: "#22c55e", fontSize: "13px",
                display: "flex", alignItems: "center", justifyContent: "center",
                cursor: "pointer",
              }}
            >🔀</button>
          )}
          <button
            onClick={() => handleDeleteMessage(msg.id, "user")}
            title="메시지 삭제 (AI 응답 포함)"
            style={{
              width: "28px", height: "28px", borderRadius: "50%",
              background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)",
              color: "#ef4444", fontSize: "13px",
              display: "flex", alignItems: "center", justifyContent: "center",
              cursor: "pointer",
            }}
          >🗑️</button>
        </div>
      )}

      <div style={{ maxWidth: isMobileMessage ? "100%" : "min(98%, calc(100vw - 20px))", width: isMobileMessage ? "100%" : undefined }}>
        {/* Reply-to 인용 표시 */}
        {replyTarget && (
          <div style={{
            marginBottom: "4px", marginLeft: "4px", padding: "4px 10px",
            borderLeft: "3px solid var(--ct-accent)", background: "rgba(99,102,241,0.08)",
            borderRadius: "0 8px 8px 0", fontSize: "12px", color: "var(--ct-text2)",
            maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          }}>
            ↩ {replyTarget.content.slice(0, 100)}{replyTarget.content.length > 100 ? "..." : ""}
          </div>
        )}
        {/* 반영된 추가지시 — 답을 읽기 전에 몇 건이 들어갔는지 먼저 보여준다.
            원문 버블은 시간순 자리에 그대로 두고 참조만 올린다(PRD 2.3 2안). */}
        {renderAppliedInterrupts("top")}
        {/* 출처 배지: Pipeline Runner / Agent / System */}
        {msg.role === "assistant" && (() => {
          const badgeMap: Record<string, { icon: string; label: string; color: string; bg: string }> = {
            pipeline_runner: { icon: "🤖", label: "Pipeline Runner", color: "#f59e0b", bg: "rgba(245,158,11,0.15)" },
            agent_result: { icon: "⚡", label: "Agent", color: "#8b5cf6", bg: "rgba(139,92,246,0.15)" },
            system_recovery: { icon: "🔧", label: "System", color: "#ef4444", bg: "rgba(239,68,68,0.15)" },
            regenerated: { icon: "🔄", label: "이전 응답", color: "#6b7280", bg: "rgba(107,114,128,0.15)" },
            continued: { icon: "▶", label: "이어서 생성됨", color: "#f59e0b", bg: "rgba(245,158,11,0.12)" },
          };
          const badge = msg.intent ? badgeMap[msg.intent] : null;
          return badge ? (
            <div style={{ marginBottom: "4px", marginLeft: "4px" }}>
              <span style={{
                display: "inline-flex", alignItems: "center", gap: "4px",
                padding: "2px 8px", borderRadius: "12px", fontSize: "11px", fontWeight: 600,
                background: badge.bg, color: badge.color, border: `1px solid ${badge.color}33`,
              }}>{badge.icon} {badge.label}</span>
            </div>
          ) : null;
        })()}
        {/* 인라인 편집 모드 (방식A) */}
        {msg.role === "user" && editingMsgId === msg.id ? (
          <div style={{
            borderRadius: "18px", overflow: "hidden",
            border: "2px solid var(--ct-accent)", borderBottomRightRadius: "4px",
          }}>
            <textarea
              autoFocus
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleEditResend(msg.id, editText.trim()); }
                if (e.key === "Escape") { setEditingMsgId(null); setEditText(""); }
              }}
              style={{
                width: "100%", padding: "12px 16px", fontSize: "14px",
                background: "rgba(109,40,217,0.15)", color: "#fff",
                border: "none", outline: "none", resize: "none",
                minHeight: "120px", maxHeight: "400px", lineHeight: "1.6",
              }}
              rows={Math.min(editText.split("\n").length + 1, 8)}
            />
            <div style={{
              display: "flex", justifyContent: "flex-end", gap: "8px",
              padding: "8px 12px", background: "rgba(0,0,0,0.3)",
            }}>
              <button
                onClick={() => { setEditingMsgId(null); setEditText(""); }}
                style={{
                  fontSize: "12px", padding: "4px 12px", borderRadius: "8px",
                  background: "var(--ct-ai)", color: "var(--ct-text2)", border: "none", cursor: "pointer",
                }}
              >취소</button>
              <button
                onClick={() => handleEditResend(msg.id, editText.trim())}
                style={{
                  fontSize: "12px", padding: "4px 12px", borderRadius: "8px",
                  background: "var(--ct-accent)", color: "#fff", border: "none", cursor: "pointer",
                  fontWeight: 600,
                }}
              >수정 후 재전송</button>
            </div>
          </div>
        ) : (
        <div
          ref={bubbleContentRef}
          style={{
            padding: isMobileMessage ? "14px 15px" : "12px 16px",
            borderRadius: isMobileMessage ? "14px" : "18px",
            lineHeight: mobileReadableLineHeight,
            overflowWrap: "anywhere" as const,
            wordBreak: "break-word" as const,
            ...(msg.role === "user"
              ? msg.is_system_group
                ? {
                    background: "transparent",
                    color: "var(--ct-text2)",
                    border: "1px dashed rgba(99,102,241,0.3)",
                    borderBottomRightRadius: "4px",
                    fontSize: isMobileMessage ? "15px" : "12px",
                    opacity: 0.75,
                  }
                : msg.intent === "system_trigger"
                ? {
                    background: "linear-gradient(135deg, var(--ct-ai), rgba(59,130,246,0.1))",
                    color: "var(--ct-text)",
                    border: "1px solid #3b82f644",
                    borderBottomRightRadius: "4px",
                    fontSize: isMobileMessage ? mobileReadableText : "14px",
                    whiteSpace: "pre-wrap" as const,
                    fontStyle: "italic" as const,
                  }
                : {
                    background: "var(--ct-user)",
                    color: "#fff",
                    borderBottomRightRadius: "4px",
                    fontSize: isMobileMessage ? mobileReadableText : "14px",
                    whiteSpace: "pre-wrap",
                  }
              : {
                  background: msg.intent === "streaming_placeholder"
                    ? "linear-gradient(135deg, var(--ct-ai), rgba(59,130,246,0.15))"
                    : msg.intent === "rate_limited"
                    ? "linear-gradient(135deg, var(--ct-ai), rgba(245,158,11,0.15))"
                    : msg.intent && ["pipeline_runner","agent_result","system_recovery"].includes(msg.intent)
                    ? `linear-gradient(135deg, var(--ct-ai), ${msg.intent === "pipeline_runner" ? "rgba(245,158,11,0.1)" : msg.intent === "agent_result" ? "rgba(139,92,246,0.1)" : "rgba(239,68,68,0.1)"})`
                    : "var(--ct-ai)",
                  color: "var(--ct-text)",
                  border: msg.intent === "streaming_placeholder"
                    ? "1px solid #3b82f666"
                    : msg.intent === "rate_limited"
                    ? "1px solid #f59e0b66"
                    : msg.intent && ["pipeline_runner","agent_result","system_recovery"].includes(msg.intent)
                    ? `1px solid ${msg.intent === "pipeline_runner" ? "#f59e0b44" : msg.intent === "agent_result" ? "#8b5cf644" : "#ef444444"}`
                    : "1px solid var(--ct-border)",
                  opacity: assistantBubbleOpacity,
                  fontSize: isMobileMessage ? mobileReadableText : "14px",
                  transition: "opacity 100ms ease, background 100ms ease, border-color 100ms ease",
                  borderBottomLeftRadius: "4px",
                }),
          }}
        >
          {/* 첨부 이미지 표시: 그리드 레이아웃 + 라이트박스 */}
          {msg.role === "user" && (() => {
            const previews = msg.attachmentPreviews || [];
            const serverAtts = (msg.attachments || []).filter(
              (a) => (a.type === "image" || a.mime_type?.startsWith("image/") || a.media_type?.startsWith("image/")) && (a.file_url || a.base64)
            );
            const allImgs: string[] = [
              ...previews,
              ...serverAtts.map(att => att.file_url
                ? `${process.env.NEXT_PUBLIC_API_URL || "https://aads.newtalk.kr/api/v1"}${att.file_url}`
                : att.base64
                  ? `data:${att.mime_type || att.media_type || att.mime || "image/png"};base64,${att.base64}`
                  : ""
              ),
            ].filter(Boolean) as string[];
            if (allImgs.length === 0) return null;

            const maxVisible = Math.min(allImgs.length, 4);
            const hiddenCount = allImgs.length - 4;
            const cols = allImgs.length === 1 ? 1 : 2;
            const cellSize = allImgs.length === 1 ? "280px" : "136px";

            return (
              <div style={{
                display: "grid",
                gridTemplateColumns: `repeat(${cols}, ${cellSize})`,
                gap: "4px",
                marginBottom: "8px",
              }}>
                {allImgs.slice(0, maxVisible).map((url, imgIdx) => (
                  <div key={imgIdx} style={{ position: "relative", width: cellSize, height: cellSize, cursor: "pointer" }}
                    onClick={() => onOpenLightbox?.(allImgs, imgIdx)}>
                    <img src={url} alt="첨부 이미지"
                      style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "8px",
                        border: "1px solid rgba(255,255,255,0.1)" }} />
                    {imgIdx === 3 && hiddenCount > 0 && (
                      <div style={{ position: "absolute", inset: 0,
                        background: "rgba(0,0,0,0.65)", display: "flex",
                        alignItems: "center", justifyContent: "center",
                        color: "#fff", fontSize: "22px", fontWeight: 700, borderRadius: "8px" }}>
                        +{hiddenCount}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            );
          })()}
          {msg.role === "user" ? (
            msg.is_system_group ? (
              <details style={{ cursor: "pointer" }}>
                <summary style={{ listStyle: "none", userSelect: "none", outline: "none", display: "flex", alignItems: "center", gap: "5px" }}>
                  <span style={{ fontSize: "10px", opacity: 0.5 }}>▶</span>
                  <span style={{ opacity: 0.7 }}>{msg.content.split("\n")[0]}</span>
                </summary>
                <div style={{ marginTop: "6px", paddingLeft: "10px", borderLeft: "2px solid rgba(99,102,241,0.3)" }}>
                <MarkdownBlock text={msg.content.split("\n").slice(1).join("\n")} onDocumentLinkClick={onDocumentLinkClick} />
                </div>
              </details>
            ) : msg.intent === "system_trigger" ? <MarkdownBlock text={msg.content} onDocumentLinkClick={onDocumentLinkClick} /> : processInline(msg.content, { linkColor: "#fff", onDocumentLinkClick })
          ) : (isActiveStreaming || Boolean(streamingContent)) ? (
            <>
              {isActiveStreaming && (
                <div role="status" style={{ fontSize: "12px", color: "var(--ct-text2)", marginBottom: "8px" }}>
                  응답 생성 중 · 확인된 도구 실행 {Math.max(Number(msg.tool_count || 0), streamToolLogs?.length || 0)}회
                  <span style={{ display: "block" }}>입력창으로 추가 지시를 보내면 현재 응답을 이어서 처리합니다.</span>
                </div>
              )}
              {(streamToolLogs && streamToolLogs.length > 0 || streamToolStatus) && (
                <div ref={toolLogViewport.ref} onScroll={toolLogViewport.onScroll} data-testid="tool-log-viewport" style={{
                  fontSize: "12px", borderRadius: "8px",
                  background: "rgba(108,99,255,0.06)",
                  border: "1px solid rgba(108,99,255,0.2)",
                  padding: "8px 10px",
                  marginBottom: streamingContent ? "8px" : "0",
                  // 본문이 아직 없으면 이 패널이 버블의 전부다. 그때는 더 높게 쓴다.
                  maxHeight: displayedStreamingContent ? "180px" : "340px",
                  overflowY: "auto" as const,
                }}>
                  {streamToolLogs?.map((log, i) => (
                    <div key={i} style={{ marginBottom: "4px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "5px", color: log.icon === "✅" ? "#4ade80" : "var(--ct-accent)" }}>
                        <span>{log.icon}</span>
                        <span style={{ fontWeight: 500 }}>{log.text}</span>
                      </div>
                      {log.sub && (
                        <div style={{ color: "#888", fontSize: "11px", marginLeft: "18px", fontFamily: "monospace", wordBreak: "break-all" as const }}>
                          {log.sub}
                        </div>
                      )}
                    </div>
                  ))}
                  {streamToolStatus && (
                    <div style={{ display: "flex", alignItems: "center", gap: "5px", color: "var(--ct-accent)", marginTop: (streamToolLogs?.length || 0) > 0 ? "4px" : "0" }}>
                      <span style={{ width: "6px", height: "6px", borderRadius: "50%", background: "var(--ct-accent)", animation: "ct-bounce 1.2s infinite", display: "inline-block" }} />
                      <span>{userFacingStreamToolStatus(streamToolStatus)}</span>
                      {hasLiveTransitionStatus && <StreamingCaret height={11} />}
                    </div>
                  )}
                </div>
              )}
              {streamingThinking ? (
                <details open style={{
                  fontSize: "12px",
                  borderRadius: "8px",
                  background: "rgba(255,200,100,0.05)",
                  border: "1px solid rgba(255,200,100,0.2)",
                  padding: "6px 10px",
                  marginBottom: "8px",
                }}>
                  <summary style={{ cursor: "pointer", color: "#f4b557", fontWeight: 500, userSelect: "none" }}>
                    진행 과정 (실시간)
                  </summary>
                  <div style={{
                    marginTop: "6px",
                    color: "var(--ct-text2)",
                    fontFamily: "ui-monospace, monospace",
                    fontSize: "11.5px",
                    whiteSpace: "pre-wrap" as const,
                    wordBreak: "break-word" as const,
                    maxHeight: "240px",
                    overflowY: "auto" as const,
                    lineHeight: 1.5,
                  }}>
                    {streamingThinking}
                    <StreamingCaret height={12} color="#f4b557" />
                  </div>
                </details>
              ) : null}
              {displayedStreamingContent ? (
                <>
                  <StreamingMarkdownBlock
                    text={displayedStreamingContent}
                    onDocumentLinkClick={onDocumentLinkClick}
                  />
                  <StreamingCaret />
                </>
              ) : !streamToolStatus && (!streamToolLogs || streamToolLogs.length === 0) ? (
                <div style={{ display: "flex", gap: "4px", alignItems: "center", height: "20px" }}>
                  {[0, 1, 2].map((i) => (
                    <span key={i} style={{
                      width: "7px", height: "7px", borderRadius: "50%",
                      background: "var(--ct-accent)", display: "inline-block",
                      animation: "ct-bounce 1.2s infinite",
                      animationDelay: `${i * 0.2}s`,
                    }} />
                  ))}
                  <StreamingCaret />
                </div>
              ) : null}
              {isActiveStreamingPlaceholder && !displayedStreamingContent && !streamingThinking && (streamToolStatus || (streamToolLogs && streamToolLogs.length > 0)) ? (
                <div style={{ display: "flex", alignItems: "center", minHeight: "18px", marginTop: "6px" }}>
                  <StreamingCaret />
                </div>
              ) : null}
            </>
          ) : (
            <>
              {hasToolSummary && (() => {
                const toolIcons: Record<string, string> = {
                  read_remote_file: "📄", read_github_file: "📄", list_remote_dir: "📁",
                  write_remote_file: "✏️", patch_remote_file: "✏️",
                  run_remote_command: "⚡", query_database: "🗄️", query_project_database: "🗄️",
                  web_search: "🔍", web_search_brave: "🔍", search_naver: "🔍", search_kakao: "🔍",
                  jina_read: "🌐", crawl4ai_fetch: "🌐", deep_crawl: "🌐", deep_research: "🔬",
                  health_check: "💊", get_all_service_status: "📊",
                  pipeline_runner_submit: "🚀", delegate_to_agent: "🤖",
                  save_note: "📝", recall_notes: "🧠", generate_image: "🎨",
                  send_telegram: "📨", fact_check: "🔎", evaluate_alerts: "🔔",
                };
                const getIcon = (name: string) => toolIcons[name] || "🔧";
                const getParam = (inp: unknown) => {
                  if (!inp || typeof inp !== 'object') return '';
                  const input = inp as Record<string, unknown>;
                  const v = input.path || input.query || input.url || input.command || input.file_path || input.task || input.project
                    || (Object.values(input).filter((x: unknown) => typeof x === 'string')[0] as string) || '';
                  return String(v).slice(0, 80);
                };
                const toolUseCount = toolEventsForRender.filter((e) => e.type === 'tool_use').length
                  || Number(msg.tool_count || 0)
                  || getToolNamesFromMessage(msg).length
                  || toolEventsForRender.length;
                const lastEvent = [...toolEventsForRender].reverse().find((e) => e.type === 'tool_use' || e.type === 'tool_result');
                const isHydrating = normalizedToolEvents.length === 0 && toolHydrationStatus === "loading";
                const hydrateFailed = normalizedToolEvents.length === 0 && toolHydrationStatus === "error";
                const needsHydrate = normalizedToolEvents.length === 0 && !toolHydrationStatus && Boolean(msg.has_tools);
                return (
                  <details open={effectiveToolsOpen} onToggle={(e) => {
                    const opened = (e.target as HTMLDetailsElement).open;
                    setToolsOpen(opened);
                    // AADS-RENDER-HYDRATION-P0: 펼칠 때만 도구 원본을 1건 받아온다.
                    if (opened && needsHydrate) onRequestToolHydration?.(msg);
                  }} style={{marginBottom: '8px'}}>
                    <summary style={{
                      cursor: 'pointer', fontSize: '12px', padding: '6px 10px',
                      borderRadius: '8px', background: 'rgba(108,99,255,0.06)',
                      border: '1px solid rgba(108,99,255,0.2)',
                      display: 'flex', alignItems: 'center', gap: '6px',
                      listStyle: 'none', userSelect: 'none' as const,
                    }}>
                      <span style={{fontSize: '10px', opacity: 0.6, transition: 'transform 0.2s'}}>▶</span>
                      <span style={{fontWeight: 500, color: 'var(--ct-accent)'}}>도구 {toolUseCount}개 사용</span>
                      {lastEvent && (
                        <span style={{opacity: 0.6, fontSize: '11px', marginLeft: '4px'}}>
                          — {lastEvent.type === 'tool_result' ? '✅' : getIcon(lastEvent.tool_name)} {lastEvent.tool_name}
                        </span>
                      )}
                      {isHydrating && (
                        <span style={{opacity: 0.6, fontSize: '11px', marginLeft: '4px'}}>상세 불러오는 중</span>
                      )}
                    </summary>
                    <div style={{
                      padding: '8px 10px', marginTop: '4px',
                      borderRadius: '8px', background: 'rgba(108,99,255,0.06)',
                      border: '1px solid rgba(108,99,255,0.2)',
                      fontSize: '12px', maxHeight: '240px', overflowY: 'auto',
                    }}>
                      {(isHydrating || needsHydrate) && (
                        <div style={{marginBottom: '6px', color: 'var(--ct-text2)', fontSize: '11px'}}>
                          도구 상세 기록을 불러오는 중입니다.
                        </div>
                      )}
                      {hydrateFailed && toolEventsForRender.length === 0 && (
                        <div style={{marginBottom: '6px', color: 'var(--ct-text2)', fontSize: '11px'}}>
                          도구 상세 기록을 불러오지 못했습니다.
                        </div>
                      )}
                      {toolEventsForRender.length > toolChipLimit && (
                        <button
                          type="button"
                          onClick={() => setToolChipLimit((n) => n + TOOL_CHIP_PAGE)}
                          style={{
                            marginBottom: '6px', fontSize: '11px', cursor: 'pointer',
                            color: 'var(--ct-accent)', background: 'transparent',
                            border: '1px solid rgba(108,99,255,0.3)', borderRadius: '6px',
                            padding: '3px 8px',
                          }}
                        >
                          나머지 {toolEventsForRender.length - toolChipLimit}개 더 보기
                        </button>
                      )}
                      {toolEventsForRender.slice(0, toolChipLimit).map((ev, i: number) => (
                        <div key={i} style={{marginBottom: '4px'}}>
                          {ev.type === 'tool_use' && (
                            <>
                              <div style={{display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--ct-accent)'}}>
                                <span>{getIcon(ev.tool_name)}</span>
                                <span style={{fontWeight: 500}}>{ev.tool_name} {ev.summary_only ? "기록됨" : "실행"}</span>
                              </div>
                              {ev.tool_input && getParam(ev.tool_input) && (
                                <div style={{color: '#888', fontSize: '11px', marginLeft: '18px', fontFamily: 'monospace', wordBreak: 'break-all' as const}}>
                                  {getParam(ev.tool_input)}
                                </div>
                              )}
                            </>
                          )}
                          {ev.type === 'tool_result' && (
                            <>
                              <div style={{display: 'flex', alignItems: 'center', gap: '5px', color: '#4ade80'}}>
                                <span>✅</span>
                                <span style={{fontWeight: 500}}>{ev.tool_name} 완료</span>
                              </div>
                              {ev.content && (
                                <div style={{color: '#888', fontSize: '11px', marginLeft: '18px', fontFamily: 'monospace', wordBreak: 'break-all' as const}}>
                                  {String(ev.content).slice(0, 120).replace(/\n/g, ' ')}
                                </div>
                              )}
                            </>
                          )}
                          {ev.type === 'thinking' && (
                            <div style={{display: 'flex', alignItems: 'center', gap: '5px'}}>
                              <span>💭</span>
                              <span style={{opacity: 0.7, fontSize: '11px'}}>
                                {String(ev.thinking || ev.content || '').slice(0, 100)}
                              </span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </details>
                );
              })()}
              {finalThinkingSummary && (
                <details open={isInterruptedAssistant} style={{marginBottom: '8px'}}>
                  <summary style={{
                    cursor: 'pointer', fontSize: '12px', padding: '6px 10px',
                    borderRadius: '8px', background: 'rgba(255,200,100,0.06)',
                    border: '1px solid rgba(255,200,100,0.22)',
                    display: 'flex', alignItems: 'center', gap: '6px',
                    listStyle: 'none', userSelect: 'none' as const,
                    color: '#f4b557',
                  }}>
                    <span style={{fontSize: '10px', opacity: 0.65}}>▶</span>
                    <span style={{fontWeight: 500}}>{isInterruptedAssistant ? "진행 과정 (중단 전)" : "진행 과정"}</span>
                    <span style={{opacity: 0.6, fontSize: '11px'}}>— {finalThinkingSummary.length.toLocaleString()}자</span>
                  </summary>
                  <div style={{
                    padding: '8px 10px', marginTop: '4px',
                    borderRadius: '8px', background: 'rgba(255,200,100,0.05)',
                    border: '1px solid rgba(255,200,100,0.18)',
                    color: 'var(--ct-text2)',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                    fontSize: '11.5px',
                    lineHeight: 1.5,
                    whiteSpace: 'pre-wrap' as const,
                    wordBreak: 'break-word' as const,
                    maxHeight: '240px',
                    overflowY: 'auto',
                  }}>
                    {finalThinkingSummary}
                  </div>
                </details>
              )}
              {responseOverview && (
                <ResponseOverviewPanel
                  overview={responseOverview}
                  isMobile={isMobileMessage}
                  onJumpTo={jumpToResponseOverviewTarget}
                />
              )}
              {/* P1: 인라인 아티팩트 카드 — 긴 메시지 접이식 */}
              {msg.role === "assistant" && effectiveContentCollapsed && msg.content.length > 800 ? (
                <div data-response-body="true">
                  {/* 아티팩트 카드 미리보기 */}
                  <div style={{
                    background: "linear-gradient(135deg, rgba(108,99,255,0.08), rgba(108,99,255,0.02))",
                    border: "1px solid rgba(108,99,255,0.25)",
                    borderLeft: "3px solid var(--ct-accent)",
                    borderRadius: "0 10px 10px 0",
                    padding: "10px 14px",
                    marginBottom: "4px",
                  }}>
                    {linkedArtifact && (
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "6px" }}>
                        <span style={{ fontSize: "14px" }}>
                          {linkedArtifact.artifact_type === "code" ? "💻" : linkedArtifact.artifact_type === "chart" ? "📊" : "📄"}
                        </span>
                        <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--ct-accent)" }}>
                          {linkedArtifact.title}
                        </span>
                      </div>
                    )}
                    <div style={{ fontSize: "13px", color: "var(--ct-text)", lineHeight: "1.6" }}>
                      <MarkdownBlock text={msg.content.substring(0, 300) + "\n\n..."} onDocumentLinkClick={onDocumentLinkClick} />
                    </div>
                    <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
                      <button
                        onClick={() => {
                          setContentCollapseTouched(true);
                          setContentCollapsed(false);
                        }}
                        style={{
                          fontSize: "11px", padding: "3px 10px", borderRadius: "6px",
                          background: "rgba(108,99,255,0.1)", color: "var(--ct-accent)",
                          border: "1px solid rgba(108,99,255,0.3)", cursor: "pointer",
                          fontWeight: 500,
                        }}
                      >
                        전체 펼치기 ▾
                      </button>
                      {onViewArtifact && linkedArtifact && (
                        <button
                          onClick={() => onViewArtifact(linkedArtifact.id)}
                          style={{
                            fontSize: "11px", padding: "3px 10px", borderRadius: "6px",
                            background: "var(--ct-accent)", color: "#fff",
                            border: "none", cursor: "pointer",
                            fontWeight: 500,
                          }}
                        >
                          우측 패널에서 보기 →
                        </button>
                      )}
                      {onViewReport && !linkedArtifact && (
                        <button
                          onClick={onViewReport}
                          style={{
                            fontSize: "11px", padding: "3px 10px", borderRadius: "6px",
                            background: "var(--ct-accent)", color: "#fff",
                            border: "none", cursor: "pointer",
                            fontWeight: 500,
                          }}
                        >
                          우측 패널에서 보기 →
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div data-response-body="true">
                  {detectCrfSections(msg.content) ? (<SectionCardContent content={msg.content} MarkdownRenderer={CrfMarkdown} modelUsed={msg.model_used} createdAt={msg.created_at} onScrollToSection={onViewportTarget} />) : (<MarkdownBlock text={msg.content} onDocumentLinkClick={onDocumentLinkClick} />)}
                  {msg.role === "assistant" && msg.content.length > 800 && !effectiveContentCollapsed && (
                    <div style={{ textAlign: "right", marginTop: "4px" }}>
                      <button
                        onClick={() => {
                          setContentCollapseTouched(true);
                          setContentCollapsed(true);
                        }}
                        style={{
                          fontSize: "11px", padding: "2px 8px", borderRadius: "6px",
                          background: "rgba(108,99,255,0.08)", color: "var(--ct-text2)",
                          border: "1px solid var(--ct-border)", cursor: "pointer",
                        }}
                      >
                        접기 ▴
                      </button>
                    </div>
                  )}
                </div>
              )}
              {/* 3번: rate_limited 안내 — 자동 재개 중임을 사용자에게 표시 */}
              {msg.intent === "rate_limited" && (
                <div style={{ fontSize: "12px", color: "#f59e0b", marginTop: "8px", opacity: 0.85 }}>
                  ⏳ API 한도 도달 — 자동으로 이어집니다...
                </div>
              )}
            </>
          )}
        </div>
        )}
        {/* P1: 기존 pipeline_runner 카드 — 접이식으로 통합됨 */}
        {/* 사용자 메시지 타임스탬프 + (수정됨) 표시 */}
        {msg.role === "user" && msg.created_at && (
          <div style={{
            fontSize: "11px",
            color: "var(--ct-text2)",
            marginTop: "4px",
            marginRight: "4px",
            display: "flex",
            justifyContent: "flex-end",
            alignItems: "center",
            gap: "6px",
            flexWrap: "wrap",
          }}>
            {(() => {
              const badge = interruptStatusBadge(msg, interruptUnresolved);
              return badge ? (
                <span style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "3px",
                  padding: "1px 6px",
                  borderRadius: "8px",
                  fontSize: "10px",
                  fontWeight: 700,
                  background: badge.bg,
                  color: badge.color,
                  border: `1px solid ${badge.border}`,
                }}>{badge.label}</span>
              ) : null;
            })()}
            {interruptUnresolved && onResendInterrupt && (
              <button
                type="button"
                title="이 추가 지시를 입력창으로 되돌려 다시 보냅니다"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); onResendInterrupt(msg); }}
                style={{
                  padding: "1px 6px",
                  borderRadius: "8px",
                  fontSize: "10px",
                  fontWeight: 700,
                  cursor: "pointer",
                  background: "rgba(220,38,38,0.08)",
                  color: "#dc2626",
                  border: "1px solid rgba(220,38,38,0.28)",
                }}
              >↻ 다시 보내기</button>
            )}
            {msg.intent === "interrupt_needs_confirm" && onApplyPendingInterrupt && (
              <>
                <button
                  type="button"
                  title="이 지시를 다음 응답에 반영합니다"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); onApplyPendingInterrupt(msg.id); }}
                  style={{
                    padding: "1px 6px", borderRadius: "8px", fontSize: "10px", fontWeight: 700,
                    cursor: "pointer", background: "rgba(8,145,178,0.10)", color: "#0891b2",
                    border: "1px solid rgba(8,145,178,0.30)",
                  }}
                >지금 반영</button>
                {onCancelPendingInterrupt && (
                  <button
                    type="button"
                    title="이 지시를 무릅니다"
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); onCancelPendingInterrupt(msg.id); }}
                    style={{
                      padding: "1px 6px", borderRadius: "8px", fontSize: "10px", fontWeight: 700,
                      cursor: "pointer", background: "rgba(107,114,128,0.10)", color: "#6b7280",
                      border: "1px solid rgba(107,114,128,0.26)",
                    }}
                  >취소</button>
                )}
              </>
            )}
            {onRetractMessage && (
              <button
                type="button"
                title="잘못 보낸 지시를 회수합니다 — 진행 중인 응답을 멈추고 대화에서 내립니다"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); onRetractMessage(msg.id); }}
                style={{
                  padding: "1px 6px", borderRadius: "8px", fontSize: "10px", fontWeight: 700,
                  cursor: "pointer", background: "transparent", color: "var(--ct-text2)",
                  border: "1px solid var(--ct-border)",
                }}
              >↩ 회수</button>
            )}
            {msg.edited_at && <span style={{ color: "var(--ct-accent)" }}>(수정됨) </span>}
            {new Date(msg.created_at).toLocaleTimeString("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit" })}
          </div>
        )}
        {msg.role === "user" && interruptLifecycle && <InterruptReceiptCard item={interruptLifecycle} />}
        {placeholderStatus && isActiveStreamingPlaceholder && (
          <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "4px", marginLeft: "4px" }}>
            <span style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "3px",
              padding: "1px 6px",
              borderRadius: "8px",
              fontSize: "10px",
              fontWeight: 600,
              background: placeholderStatus.bg,
              color: placeholderStatus.color,
              border: `1px solid ${placeholderStatus.border}`,
              animation: isActiveStreamingPlaceholder ? "pulse 1.5s ease-in-out infinite" : undefined,
            }}>{placeholderStatus.label}</span>
            {canRequestStop && (
              <button
                type="button"
                title={stopRequesting ? "응답 중단 요청 중" : "응답 생성 중단"}
                aria-label={stopRequesting ? "응답 중단 요청 중" : "응답 생성 중단"}
                disabled={stopRequesting}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (stopRequesting) return;
                  onStopStreaming?.();
                }}
                style={{
                minHeight: "26px",
                padding: "2px 9px",
                fontSize: "11px", fontWeight: 700,
                background: stopRequesting ? "rgba(239, 68, 68, 0.12)" : "transparent",
                color: stopRequesting ? "#ef4444" : "var(--ct-muted)",
                border: `1px solid ${stopRequesting ? "rgba(239, 68, 68, 0.35)" : "var(--ct-border)"}`,
                borderRadius: "10px",
                cursor: stopRequesting ? "wait" : "pointer",
                opacity: stopRequesting ? 0.82 : 1,
                transition: "all 0.15s",
              }}
              onMouseEnter={(e) => {
                if (stopRequesting) return;
                e.currentTarget.style.background = "#ef4444";
                e.currentTarget.style.color = "#fff";
                e.currentTarget.style.borderColor = "#ef4444";
              }}
              onMouseLeave={(e) => {
                if (stopRequesting) return;
                e.currentTarget.style.background = "transparent";
                e.currentTarget.style.color = "var(--ct-muted)";
                e.currentTarget.style.borderColor = "var(--ct-border)";
              }}
              >{stopRequesting ? "중지중" : "■ 중지"}</button>
            )}
          </div>
        )}
        {/* 하단에도 같은 요약줄 — 응답을 끝까지 읽은 자리에서 바로 확인한다. */}
        {renderAppliedInterrupts("bottom")}
        {/* 이 답변이 올린 승인 대기 — 표를 읽은 자리에서 바로 결정하신다.
            2026-09-17 CEO 지시. 그전에는 화면 구석 팝업으로만 떠서, 어느
            제안에 대한 승인인지 표와 대조해야 알 수 있었다.

            critical 은 인라인 버튼을 만들지 않는다. 버블 안에서 습관적으로
            누르시는 순간 게이트가 무력해진다 — 주문·자금 경로는 팝업에서
            개별 승인만 받는다. */}
        {msg.role === "assistant" && (bubbleVaultCards?.length ?? 0) > 0 && bubbleVaultCards!.map((vc) => (
          <VaultCredentialCard key={vc.id} card={vc} onDismiss={onDismissVaultCard} />
        ))}
        {msg.role === "assistant" && (bubbleApprovals?.length ?? 0) > 0 && (
          <div style={{
            marginTop: 10, padding: "10px 12px", borderRadius: 10,
            background: "rgba(234,179,8,.07)", border: "1px solid rgba(234,179,8,.34)",
            borderLeft: "4px solid #eab308",
          }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ct-text)", marginBottom: 6 }}>
              🟡 승인 필요 {bubbleApprovals!.length}건 — 누르시면 이어서 진행합니다
            </div>
            {bubbleApprovals!.map((a) => (
              <div
                key={a.id}
                data-approval-id={a.id}
                tabIndex={-1}
                style={{ padding: "7px 0", borderTop: "1px solid rgba(234,179,8,.22)", scrollMarginTop: 96 }}
              >
                <div style={{
                  fontSize: 12, color: "var(--ct-text2)", lineHeight: 1.55,
                  whiteSpace: "pre-wrap", wordBreak: "break-word",
                  maxHeight: 132, overflowY: "auto", marginBottom: 8,
                }}>{a.summary}</div>
                {a.risk === "critical" ? (
                  <div>
                    <div style={{ fontSize: 11.5, color: "#f87171", fontWeight: 600, marginBottom: 8 }}>
                      ⛔ 주문·자금 등급입니다 — 승인 창에서 내용을 확인하고 개별 승인합니다.
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenApproval?.(a.id)}
                      disabled={approvalBusyId === a.id}
                      style={{ minHeight: 44, padding: "8px 16px", borderRadius: 8, border: "1px solid #eab308", background: "transparent", color: "var(--ct-text)", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}
                    >승인 창 열기</button>
                  </div>
                ) : (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
                    {approvalScopesFor(a.risk).map((sc, i) => (
                      <button
                        key={sc}
                        onClick={() => onDecideApproval?.(a.id, "approved", sc)}
                        disabled={approvalBusyId === a.id}
                        title={APPROVAL_GRANTS[sc].hint}
                        style={{
                          minHeight: 36, padding: "6px 14px", borderRadius: 8,
                          fontSize: 12.5, fontWeight: 700,
                          border: i === 0 ? "none" : "1px solid #16a34a",
                          background: i === 0 ? "#16a34a" : "transparent",
                          color: i === 0 ? "#fff" : "#16a34a",
                          cursor: approvalBusyId === a.id ? "default" : "pointer",
                          opacity: approvalBusyId === a.id ? .6 : 1,
                        }}
                      >
                        {i === 0 && approvalBusyId === a.id ? "처리 중..." : APPROVAL_GRANTS[sc].label}
                      </button>
                    ))}
                    <button
                      onClick={() => setExtraOpen((v) => !v)}
                      style={{
                        minHeight: 36, padding: "6px 14px", borderRadius: 8,
                        fontSize: 12.5, fontWeight: 600,
                        border: "1px solid #38bdf8", background: "transparent", color: "#38bdf8",
                        cursor: "pointer",
                      }}
                    >추가지시</button>
                    <button
                      onClick={() => onDecideApproval?.(a.id, "rejected")}
                      disabled={approvalBusyId === a.id}
                      style={{
                        minHeight: 36, padding: "6px 14px", borderRadius: 8,
                        fontSize: 12.5, fontWeight: 600,
                        border: "1px solid var(--ct-border)", background: "transparent",
                        color: "var(--ct-text2)",
                        cursor: approvalBusyId === a.id ? "default" : "pointer",
                        opacity: approvalBusyId === a.id ? .6 : 1,
                      }}
                    >거절</button>
                  </div>
                )}
                <ApprovalCardError
                  message={approvalErrors?.[a.id]}
                  onRefresh={onRefreshApprovals}
                  onDismiss={() => onDismissApprovalError?.(a.id)}
                />
              </div>
            ))}
            {extraOpen && (
              <div style={{ marginTop: 9, display: "flex", gap: 7, flexWrap: "wrap" }}>
                <textarea
                  value={extraText}
                  onChange={(e) => setExtraText(e.target.value)}
                  placeholder="이대로 말고 이렇게 해라 — 적어 주시면 지금 진행 중인 답변에 반영됩니다."
                  rows={2}
                  style={{
                    flex: "1 1 240px", minWidth: 0, padding: "7px 9px", borderRadius: 8,
                    fontSize: 12.5, lineHeight: 1.5, resize: "vertical",
                    border: "1px solid var(--ct-border)", background: "var(--ct-bg)",
                    color: "var(--ct-text)",
                  }}
                />
                <button
                  onClick={() => {
                    const t = extraText.trim();
                    if (!t) return;
                    onExtraInstruction?.(t);
                    setExtraText("");
                    setExtraOpen(false);
                  }}
                  disabled={!extraText.trim()}
                  style={{
                    minHeight: 36, padding: "6px 16px", borderRadius: 8,
                    fontSize: 12.5, fontWeight: 700, border: "none",
                    background: "#38bdf8", color: "#04293a",
                    cursor: extraText.trim() ? "pointer" : "default",
                    opacity: extraText.trim() ? 1 : .5,
                  }}
                >보내기</button>
              </div>
            )}
            {/* 추가지시는 거절이 아니다. 카드는 대기 상태로 남는다. */}
          </div>
        )}
        {msg.role === "assistant" && (
          <div
            data-message-actions="assistant"
            style={{
              fontSize: "11px",
              color: "var(--ct-text2)",
              marginTop: "4px",
              marginLeft: "4px",
              display: "flex",
              alignItems: "center",
              gap: "4px",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", flexWrap: "wrap", gap: "4px" }}>
              {placeholderStatus ? (
                <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", padding: "1px 6px", borderRadius: "8px", fontSize: "10px", fontWeight: 600, background: placeholderStatus.bg, color: placeholderStatus.color, border: `1px solid ${placeholderStatus.border}` }}>{placeholderStatus.label}</span>
              ) : !isContinuedMessage(msg) && (msg.model_used === "interrupted" || msg.intent === "interrupted_partial" || (msg.intent === "interruption_notice" && (msg.content || "").length > 50)) ? (
                <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", padding: "1px 6px", borderRadius: "8px", fontSize: "10px", fontWeight: 600, background: "rgba(59,130,246,0.08)", color: "#3b82f6", border: "1px solid rgba(59,130,246,0.20)" }}>{interruptedBadgeLabel(msg)}</span>
              ) : msg.model_used === "recovered" ? (
                <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", padding: "1px 6px", borderRadius: "8px", fontSize: "10px", fontWeight: 600, background: "rgba(59,130,246,0.12)", color: "#3b82f6", border: "1px solid rgba(59,130,246,0.25)" }}>🔄 복구됨</span>
              ) : msg.model_used === "stopped" ? (
                <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", padding: "1px 6px", borderRadius: "8px", fontSize: "10px", fontWeight: 600, background: "rgba(239,68,68,0.12)", color: "#ef4444", border: "1px solid rgba(239,68,68,0.25)" }}>■ 사용자 중지</span>
              ) : !isStreamingPlaceholder && hasIncompleteQualityFlag(msg) ? (
                <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", padding: "1px 6px", borderRadius: "8px", fontSize: "10px", fontWeight: 600, background: "rgba(245,158,11,0.12)", color: "#f59e0b", border: "1px solid rgba(245,158,11,0.25)" }}>⚠️ 완료 전 중단</span>
              ) : shouldShowCompletedBadge(msg) ? (
                <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", padding: "1px 6px", borderRadius: "8px", fontSize: "10px", fontWeight: 600, background: "rgba(34,197,94,0.10)", color: "#22c55e", border: "1px solid rgba(34,197,94,0.20)" }}>✅ 완료</span>
              ) : null}
              {msg.model_used && !['recovered','streaming','stopped','interrupted','semantic_cache'].includes(msg.model_used) && <span>[{msg.model_used}</span>}
              {(msg.input_tokens || msg.tokens_in) ? ` · ${(msg.input_tokens || msg.tokens_in || 0).toLocaleString()}in` : ""}
              {(msg.output_tokens || msg.tokens_out) ? ` · ${(msg.output_tokens || msg.tokens_out || 0).toLocaleString()}out` : ""}
              {(() => { const c = msg.cost_usd || msg.cost; return c && Number(c) > 0 ? ` · $${Number(c).toFixed(4)}` : ""; })()}
              {msg.model_used && !['recovered','streaming','stopped','interrupted','semantic_cache'].includes(msg.model_used) && <span>]</span>}
              {durationMs !== null && (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "3px",
                    padding: "1px 6px",
                    borderRadius: "8px",
                    fontSize: "10px",
                    fontWeight: 600,
                    background: isVisiblyStreaming ? "rgba(59,130,246,0.12)" : "rgba(34,197,94,0.10)",
                    color: isVisiblyStreaming ? "#3b82f6" : "#22c55e",
                    border: isVisiblyStreaming ? "1px solid rgba(59,130,246,0.22)" : "1px solid rgba(34,197,94,0.20)",
                  }}
                >
                  {durationLabel} {formatResponseDuration(durationMs)}
                </span>
              )}
              {interruptionDiagnostics && (
                <span
                  title={interruptionDiagnostics.title}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "3px",
                    padding: "1px 6px",
                    borderRadius: "8px",
                    fontSize: "10px",
                    fontWeight: 600,
                    background: "rgba(14,165,233,0.10)",
                    color: "#0284c7",
                    border: "1px solid rgba(14,165,233,0.22)",
                  }}
                >
                  {interruptionDiagnostics.summary}
                </span>
              )}
              {(isInterruptedAssistant || isRecoverablePlaceholder) && onResumeInterrupted && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", marginLeft: "4px" }}>
                  <button
                    type="button"
                    onClick={() => onResumeInterrupted(undefined)}
                    style={{ padding: "2px 8px", fontSize: "10px", borderRadius: "9px", cursor: "pointer", color: "var(--ct-text)", background: "transparent", border: "1px solid var(--ct-border)" }}
                  >원 모델로 이어쓰기</button>
                  {selectedResumeModel && (
                    <button
                      type="button"
                      title={`${selectedResumeModel} 모델로 이어서 생성`}
                      onClick={() => onResumeInterrupted(selectedResumeModel)}
                      style={{ padding: "2px 8px", fontSize: "10px", borderRadius: "9px", cursor: "pointer", color: "white", background: "var(--ct-accent)", border: "1px solid var(--ct-accent)" }}
                    >선택 모델로 이어쓰기</button>
                  )}
                </span>
              )}
              {msg.created_at && (
                <span style={{ marginLeft: msg.model_used ? "6px" : "0" }}>
                  {new Date(msg.created_at).toLocaleString("ko-KR", {
                    timeZone: "Asia/Seoul",
                    month: "numeric", day: "numeric",
                    hour: "2-digit", minute: "2-digit", second: "2-digit",
                  })}
                </span>
              )}
              {msg.confidence_label && (
                <ConfidenceBadge label={msg.confidence_label} />
              )}
            </span>
            {onReplyTo && !msg.id.startsWith("tmp-") && (
              <button
                onClick={() => {
                  if (!historyActionsLocked) onReplyTo(msg);
                }}
                title="이 응답에 답글"
                aria-hidden={historyActionsLocked}
                disabled={historyActionsLocked}
                tabIndex={historyActionsLocked ? -1 : 0}
                style={{
                  width: "28px", height: "28px", borderRadius: "6px",
                  background: "rgba(99,102,241,0.08)", border: "1px solid rgba(99,102,241,0.2)",
                  color: "#6366f1", fontSize: "14px", fontWeight: "bold",
                  display: "inline-flex", alignItems: "center", justifyContent: "center",
                  cursor: historyActionsLocked ? "default" : "pointer", opacity: 0.7, transition: "all 0.2s",
                  marginLeft: "4px",
                  visibility: historyActionsLocked ? "hidden" : "visible",
                  pointerEvents: historyActionsLocked ? "none" : "auto",
                }}
                onMouseEnter={(e) => { (e.target as HTMLElement).style.opacity = "1"; (e.target as HTMLElement).style.background = "rgba(99,102,241,0.15)"; (e.target as HTMLElement).style.borderColor = "#6366f1"; }}
                onMouseLeave={(e) => { (e.target as HTMLElement).style.opacity = "0.7"; (e.target as HTMLElement).style.background = "rgba(99,102,241,0.08)"; (e.target as HTMLElement).style.borderColor = "rgba(99,102,241,0.2)"; }}
              >↩</button>
            )}
            {onRegenerate && !msg.id.startsWith("tmp-") && (msg.intent !== "streaming_placeholder" || isRecoverablePlaceholder) && msg.intent !== "rate_limited" && (
              <span
                aria-hidden={historyActionsLocked && !isInterruptedAssistant && !isRecoverablePlaceholder}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  visibility: historyActionsLocked && !isInterruptedAssistant && !isRecoverablePlaceholder ? "hidden" : "visible",
                  pointerEvents: historyActionsLocked && !isInterruptedAssistant && !isRecoverablePlaceholder ? "none" : "auto",
                }}
              >
                {(isInterruptedAssistant || isRecoverablePlaceholder) && !onResumeInterrupted && (
                  <button
                    onClick={() => onRegenerate(msg.id, "continue")}
                    title="이 응답을 이어서 작성"
                    style={{
                      height: "24px", borderRadius: "6px", padding: "0 8px",
                      background: "rgba(245,158,11,0.10)", border: "1px solid rgba(245,158,11,0.25)",
                      color: "#f59e0b", fontSize: "11px", fontWeight: 600,
                      display: "inline-flex", alignItems: "center", gap: "3px",
                      cursor: "pointer", opacity: 0.8, transition: "all 0.2s",
                      marginLeft: "4px",
                    }}
                    onMouseEnter={(e) => { (e.target as HTMLElement).style.opacity = "1"; (e.target as HTMLElement).style.background = "rgba(245,158,11,0.20)"; }}
                    onMouseLeave={(e) => { (e.target as HTMLElement).style.opacity = "0.8"; (e.target as HTMLElement).style.background = "rgba(245,158,11,0.10)"; }}
                  >▶ 이어서</button>
                )}
                <button
                  onClick={() => {
                    if (!historyActionsLocked || isInterruptedAssistant || isRecoverablePlaceholder) {
                      onRegenerate(msg.id, "regenerate");
                    }
                  }}
                  title="다시 생성"
                  disabled={historyActionsLocked && !isInterruptedAssistant && !isRecoverablePlaceholder}
                  tabIndex={historyActionsLocked && !isInterruptedAssistant && !isRecoverablePlaceholder ? -1 : 0}
                  style={{
                    width: "28px", height: "28px", borderRadius: "6px",
                    background: "rgba(34,197,94,0.08)", border: "1px solid rgba(34,197,94,0.2)",
                    color: "#22c55e", fontSize: "14px",
                    display: "inline-flex", alignItems: "center", justifyContent: "center",
                    cursor: "pointer", opacity: 0.7, transition: "all 0.2s",
                    marginLeft: "4px",
                  }}
                  onMouseEnter={(e) => { (e.target as HTMLElement).style.opacity = "1"; (e.target as HTMLElement).style.background = "rgba(34,197,94,0.15)"; (e.target as HTMLElement).style.borderColor = "#22c55e"; }}
                  onMouseLeave={(e) => { (e.target as HTMLElement).style.opacity = "0.7"; (e.target as HTMLElement).style.background = "rgba(34,197,94,0.08)"; (e.target as HTMLElement).style.borderColor = "rgba(34,197,94,0.2)"; }}
                >🔄</button>
              </span>
            )}
            {onCreateDirectiveFromResponse && isFinalAssistantMessage(msg) && PERSISTED_MESSAGE_ID_RE.test(msg.id) && (
              <button
                type="button"
                onClick={() => onCreateDirectiveFromResponse(msg)}
                disabled={directiveDrafting}
                title={directiveDrafting ? "지시 초안 생성 중" : "이 AI 응답으로 지시서 만들기"}
                aria-label={directiveDrafting ? "지시 초안 생성 중" : "이 AI 응답으로 지시서 만들기"}
                style={{
                  minWidth: isMobileMessage ? "32px" : undefined, minHeight: "28px", borderRadius: "6px", padding: isMobileMessage ? "0 6px" : "0 8px",
                  background: "rgba(139,92,246,0.10)", border: "1px solid rgba(139,92,246,0.28)",
                  color: "#8b5cf6", fontSize: "11px", fontWeight: 700,
                  display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "4px",
                  cursor: directiveDrafting ? "wait" : "pointer", opacity: directiveDrafting ? 0.55 : 0.82,
                  transition: "all 0.2s", marginLeft: "4px", whiteSpace: "nowrap",
                }}
                onMouseEnter={(e) => {
                  if (directiveDrafting) return;
                  e.currentTarget.style.opacity = "1";
                  e.currentTarget.style.background = "rgba(139,92,246,0.18)";
                  e.currentTarget.style.borderColor = "#8b5cf6";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.opacity = directiveDrafting ? "0.55" : "0.82";
                  e.currentTarget.style.background = "rgba(139,92,246,0.10)";
                  e.currentTarget.style.borderColor = "rgba(139,92,246,0.28)";
                }}
              >{directiveDrafting ? "…" : "📝"}{isMobileMessage ? null : " 지시서"}</button>
            )}
            <button
              onClick={() => handleDeleteMessage(msg.id, "assistant")}
              title="이 응답 삭제"
              style={{
                width: "20px", height: "20px", borderRadius: "50%",
                background: "transparent", border: "1px solid transparent",
                color: "var(--ct-text2)", fontSize: "11px",
                display: "inline-flex", alignItems: "center", justifyContent: "center",
                cursor: "pointer", opacity: 0.4, transition: "opacity 0.2s",
              }}
              onMouseEnter={(e) => { (e.target as HTMLElement).style.opacity = "1"; (e.target as HTMLElement).style.color = "#ef4444"; }}
              onMouseLeave={(e) => { (e.target as HTMLElement).style.opacity = "0.4"; (e.target as HTMLElement).style.color = "var(--ct-text2)"; }}
            >🗑️</button>
          </div>
        )}
        {/* user bottom action buttons */}
        {msg.role === "user" && !msg.id.startsWith("tmp-") && msg.intent !== "system_trigger" && editingMsgId !== msg.id && (
          <div
            data-message-actions="user"
            aria-hidden={historyActionsLocked}
            style={{
            display: "flex", justifyContent: "flex-end", gap: "4px",
            marginTop: "4px", marginRight: "4px",
            visibility: historyActionsLocked ? "hidden" : "visible",
            pointerEvents: historyActionsLocked ? "none" : "auto",
          }}>
            <button
              onClick={() => {
                if (historyActionsLocked) return;
                setEditingMsgId(msg.id);
                setEditText(msg.content);
              }}
              title="수정 후 재전송"
              disabled={historyActionsLocked}
              tabIndex={historyActionsLocked ? -1 : 0}
              style={{
                width: "26px", height: "26px", borderRadius: "6px",
                background: "rgba(109,40,217,0.08)", border: "1px solid rgba(109,40,217,0.2)",
                color: "var(--ct-text2)", fontSize: "12px",
                display: "flex", alignItems: "center", justifyContent: "center",
                cursor: "pointer", opacity: 0.7, transition: "all 0.2s",
              }}
              onMouseEnter={(e) => { (e.target as HTMLElement).style.opacity = "1"; (e.target as HTMLElement).style.background = "rgba(109,40,217,0.15)"; }}
              onMouseLeave={(e) => { (e.target as HTMLElement).style.opacity = "0.7"; (e.target as HTMLElement).style.background = "rgba(109,40,217,0.08)"; }}
            >✏️</button>
            <button
              onClick={() => {
                if (!historyActionsLocked) handleCopyToInput(msg.content);
              }}
              title="입력창에 복사 (재지시)"
              disabled={historyActionsLocked}
              tabIndex={historyActionsLocked ? -1 : 0}
              style={{
                width: "26px", height: "26px", borderRadius: "6px",
                background: "rgba(59,130,246,0.08)", border: "1px solid rgba(59,130,246,0.2)",
                color: "var(--ct-text2)", fontSize: "12px",
                display: "flex", alignItems: "center", justifyContent: "center",
                cursor: "pointer", opacity: 0.7, transition: "all 0.2s",
              }}
              onMouseEnter={(e) => { (e.target as HTMLElement).style.opacity = "1"; (e.target as HTMLElement).style.background = "rgba(59,130,246,0.15)"; }}
              onMouseLeave={(e) => { (e.target as HTMLElement).style.opacity = "0.7"; (e.target as HTMLElement).style.background = "rgba(59,130,246,0.08)"; }}
            >🔄</button>
            {onBranch && (
              <button
                onClick={() => {
                  if (!historyActionsLocked) onBranch?.(msg);
                }}
                title="여기서 분기"
                disabled={historyActionsLocked}
                tabIndex={historyActionsLocked ? -1 : 0}
                style={{
                  width: "26px", height: "26px", borderRadius: "6px",
                  background: "rgba(34,197,94,0.08)", border: "1px solid rgba(34,197,94,0.2)",
                  color: "#22c55e", fontSize: "12px",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  cursor: "pointer", opacity: 0.7, transition: "all 0.2s",
                }}
                onMouseEnter={(e) => { (e.target as HTMLElement).style.opacity = "1"; (e.target as HTMLElement).style.background = "rgba(34,197,94,0.15)"; }}
                onMouseLeave={(e) => { (e.target as HTMLElement).style.opacity = "0.7"; (e.target as HTMLElement).style.background = "rgba(34,197,94,0.08)"; }}
              >🔀</button>
            )}
            <button
              onClick={() => {
                if (!historyActionsLocked) handleDeleteMessage(msg.id, "user");
              }}
              title="메시지 삭제 (AI 응답 포함)"
              disabled={historyActionsLocked}
              tabIndex={historyActionsLocked ? -1 : 0}
              style={{
                width: "26px", height: "26px", borderRadius: "6px",
                background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.2)",
                color: "#ef4444", fontSize: "12px",
                display: "flex", alignItems: "center", justifyContent: "center",
                cursor: "pointer", opacity: 0.7, transition: "all 0.2s",
              }}
              onMouseEnter={(e) => { (e.target as HTMLElement).style.opacity = "1"; (e.target as HTMLElement).style.background = "rgba(239,68,68,0.15)"; }}
              onMouseLeave={(e) => { (e.target as HTMLElement).style.opacity = "0.7"; (e.target as HTMLElement).style.background = "rgba(239,68,68,0.08)"; }}
            >🗑️</button>
          </div>
        )}
      </div>
    </div>
  );
}, (prev, next) =>
  prev.msg.id === next.msg.id &&
  prev.msg.content === next.msg.content &&
  prev.msg.role === next.msg.role &&
  prev.msg.intent === next.msg.intent &&
  prev.screenSize === next.screenSize &&
  prev.mobileFontPx === next.mobileFontPx &&
  prev.msg.reply_to_id === next.msg.reply_to_id &&
  prev.historyActionsLocked === next.historyActionsLocked &&
  prev.isLastAssistantMsg === next.isLastAssistantMsg &&
  prev.editingMsgId === next.editingMsgId &&
  (prev.editingMsgId === prev.msg.id ? prev.editText === next.editText : true) &&
  prev.msg.tools_called === next.msg.tools_called &&
  prev.msg.has_tools === next.msg.has_tools &&
  prev.msg.tool_count === next.msg.tool_count &&
  prev.msg.tool_names === next.msg.tool_names &&
  prev.msg.tool_hydration_status === next.msg.tool_hydration_status &&
  prev.msg.quality_details === next.msg.quality_details &&
  prev.msg.duration_ms === next.msg.duration_ms &&
  prev.msg.duration_sec === next.msg.duration_sec &&
  prev.msg.response_duration_ms === next.msg.response_duration_ms &&
  prev.msg.response_duration_sec === next.msg.response_duration_sec &&
  prev.isActiveStreaming === next.isActiveStreaming &&
  prev.streamingContent === next.streamingContent &&
  prev.streamingThinking === next.streamingThinking &&
  prev.streamToolStatus === next.streamToolStatus &&
  prev.streamToolLogs?.length === next.streamToolLogs?.length &&
  prev.streamToolLogs?.[prev.streamToolLogs.length - 1]?.text === next.streamToolLogs?.[next.streamToolLogs.length - 1]?.text
);

// Main component
// ══════════════════════════════════════════════════════════════════
export default function ChatPage() {
  // ── Theme / layout ──
  const [theme, setTheme] = useState<Theme>("dark");
  const [autoApproveOpenSignal, setAutoApproveOpenSignal] = useState(0);
  const [leftOpen, setLeftOpen] = useState(true);
  // Open at the compact 420px artifact view shown in the reference UI.
  // This intentionally does not restore a previously expanded panel on reload.
  const [artifactMode, setArtifactMode] = useState<ArtifactMode>("full");
  const [artifactTab, setArtifactTab] = useState<ArtifactTab>("agenda");
  const [unreadLogCount, setUnreadLogCount] = useState(0);
  const [screenSize, setScreenSize] = useState<ScreenSize>("desktop");
  // Chrome 사이드패널 iframe 전용 축소 모드 (?surface=panel, 탭 단위로 기억). 일반 /chat 은 항상 false.
  const [panelMode, setPanelMode] = useState(false);
  const [panelMenuOpen, setPanelMenuOpen] = useState(false);
  useEffect(() => {
    setPanelMode(readPanelSurface());
  }, []);
  const [composerWidthPx, setComposerWidthPx] = useState(0);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const isInternalAdmin = Boolean(currentUser?.is_internal_admin);

  useEffect(() => {
    let cancelled = false;
    getMe().then((user) => {
      if (!cancelled) setCurrentUser(user);
    });
    return () => { cancelled = true; };
  }, []);

  // ── Data ──
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWs, setActiveWs] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [sidebarSessionsByWorkspace, setSidebarSessionsByWorkspace] = useState<Record<string, ChatSession[]>>({});
  const [expandedWorkspaceIds, setExpandedWorkspaceIds] = useState<string[]>([]);
  const [workspaceSessionLoading, setWorkspaceSessionLoading] = useState<Record<string, boolean>>({});
  const [workspaceSessionErrors, setWorkspaceSessionErrors] = useState<Record<string, string | null>>({});
  const [activeSession, setActiveSession] = useState<ChatSession | null>(null);
  const [effortCompletion, setEffortCompletion] = useState<Record<string, number>>({});
  const { map: interruptLifecycleMap, refresh: refreshInterruptLifecycle } = useInterruptLifecycle(activeSession?.id);
  const [messages, setMessagesState] = useState<ChatMessage[]>([]);
  // Capture the committed list, independently of the session selected for loading.
  const renderedMessageSessionIdsRef = useRef<string[]>([]);
  useLayoutEffect(() => {
    renderedMessageSessionIdsRef.current = [...new Set(messages.map((message) => message.session_id))];
  }, [messages]);
  const messagesSnapshotRef = useRef(messages);
  messagesSnapshotRef.current = messages;
  const setMessages = useCallback((updater: React.SetStateAction<ChatMessage[]>) => {
    const previous = messagesSnapshotRef.current;
    const next = typeof updater === "function"
      ? (updater as (value: ChatMessage[]) => ChatMessage[])(previous)
      : updater;
    if (Object.is(previous, next)) return;
    messagesSnapshotRef.current = next;
    setMessagesState(next);
  }, []);
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [artifactListTruncated, setArtifactListTruncated] = useState(false);
  const activeWsObj = useMemo(
    () => workspaces.find((w) => w.id === activeWs),
    [activeWs, workspaces],
  );
  const mockupProjectKey = projectKeyFromWorkspace(activeWsObj);
  const activeWsName = activeWsObj?.display_name || activeWsObj?.name || "워크스페이스";

  useEffect(() => {
    document.title = formatChatDocumentTitle(activeSession);
  }, [activeSession]);

  // ── Chat state ──
  const [input, setInput] = useState("");
  const [hasInput, setHasInput] = useState(false);
  const [model, setModel] = useState(DEFAULT_RUNTIME_MODEL);
  const [responseMode, setResponseMode] = useState<ChatResponseMode>("quality");
  const [savedMobileChatFontPx, setMobileChatFontPx] = useState(19);
  const mobileChatFontPx = panelMode ? PANEL_BODY_FONT_PX : savedMobileChatFontPx;
  const [roleKey, setRoleKey] = useState("CEO");
  const [roleOptions, setRoleOptions] = useState(DEFAULT_ROLE_OPTIONS);
  const roleLabels = useMemo(() => new Map(roleOptions.map((role) => [role.id, role.label])), [roleOptions]);
  const roleIds = useMemo(() => roleOptions.map((role) => role.id), [roleOptions]);
  const [runtimeModels, setRuntimeModels] = useState<LlmRegistryModel[] | null>(null);
  const [modelPreferences, setModelPreferences] = useState<ChatModelPreference[]>([]);
  const [showPreviousModels] = useModelLatestPreference();
  useEffect(() => {
    const savedMode = localStorage.getItem("aads-chat-response-mode");
    if (savedMode === "fast" || savedMode === "quality" || savedMode === "plan") {
      setResponseMode(savedMode);
    }
  }, []);
  useEffect(() => {
    const savedFont = Number(localStorage.getItem("aads-chat-mobile-font-px"));
    if (Number.isFinite(savedFont) && savedFont >= 17 && savedFont <= 24) {
      setMobileChatFontPx(savedFont);
    }
  }, []);
  const changeMobileChatFont = useCallback((delta: number) => {
    setMobileChatFontPx((current) => {
      const next = Math.min(24, Math.max(17, current + delta));
      localStorage.setItem("aads-chat-mobile-font-px", String(next));
      return next;
    });
  }, []);
  const [streaming, setStreaming] = useState(false);
  const runtimeFeatureDefaultsRef = useRef(captureChatRuntimeFeatures({
    runtimeV2: process.env.NEXT_PUBLIC_CHAT_RUNTIME_V2 === "1",
    protocolV2: process.env.NEXT_PUBLIC_CHAT_PROTOCOL_V2 === "1",
  }));
  const advertisedRuntimeCapabilitiesRef = useRef<Map<string, readonly string[]>>(new Map());
  const chatRuntimeRef = useRef(createChatRuntime({ features: runtimeFeatureDefaultsRef.current }));
  const [chatFollowMode, setChatFollowMode] = useState<ChatFollowMode>("auto");
  const [viewportUnreadCount, setViewportUnreadCount] = useState(0);
  const [streamBuf, setStreamBuf] = useState("");
  const [thinkingBuf, setThinkingBuf] = useState("");
  const streamBufRef = useRef("");
  const thinkingBufRef = useRef("");
  const [toolStatus, setToolStatus] = useState<string | null>(null);
  const [toolLogs, setToolLogs] = useState<{icon:string; text:string; sub?:string}[]>([]);

  // 이 대화가 참여 중인 목표.
  //
  // 2026-09-14 대표님 요청: "해당 채팅창에도 참여 진행중 골들이 표시되었으면
  // 좋겠다". 담당이 지시를 받아도 **그것이 무엇의 일부인지** 알 수가 없었다.
  // 맡은 마일스톤과 목표 진행률을 대화 위에 얇게 둔다.
  // 목표 제목을 띠에 들어갈 길이로 줄인다.
  //
  // 실측(2026-09-15): 담당 세션 대부분이 목표 3개를 진다. 제목은
  // "#119 상한가따라잡기 일일 수익률 3% 이상 달성 (1차 목표)" 처럼 33자까지
  // 간다. 셋을 그대로 그리면 띠가 두세 줄이 되어 대화를 가린다.
  //
  // 규칙은 둘이다 — `#번호` 로 시작하면 그 번호가 이름이다(대표님도 그렇게
  // 부르신다). 아니면 괄호 부연을 떼고 12자에서 자른다. 전체 제목은
  // 마우스를 올리면 나온다.
  const [sessionGoals, setSessionGoals] = useState<StripGoal[]>([]);
  const [goalRefreshTick, setGoalRefreshTick] = useState(0);
  // 띠의 자동승인·마지막 활동·정리 후보는 GET /goals 의 파생 신호를 목표 id 로 합친다.
  // 이 조회가 실패해도 띠는 기존대로 그려진다(칩만 빠진다).
  const [goalSignals, setGoalSignals] = useState<GoalSignal[] | null>(null);
  const [goalSignalsError, setGoalSignalsError] = useState(false);
  const [goalSignalsRetrying, setGoalSignalsRetrying] = useState(false);
  const [unlinkedGoalJobs, setUnlinkedGoalJobs] = useState(0);
  const [dormancyCardOpen, setDormancyCardOpen] = useState(false);
  // 목표 드롭다운은 항상 닫힌 채 시작한다. 대화(세션)가 바뀌면 다시 닫는다.
  const [goalStripOpen, setGoalStripOpen] = useState(false);
  useEffect(() => { setGoalStripOpen(false); }, [activeSession?.id]);
  const [goalsHalted, setGoalsHalted] = useState(false);
  // 띠를 누르면 우측 패널이 열린다. 대화는 그대로 있다 — 창을 떠나지
  // 않고 근거를 보고 그 자리에서 판정하고 바로 되물을 수 있다.
  const [panelGoalId, setPanelGoalId] = useState<string | null>(null);
  // /chat?goal=<uuid>#<sid> 또는 /chat#<sid>?goal=<uuid> 로 들어오면 세션이 잡힌 뒤 한 번 연다.
  const pendingDeepLinkGoalRef = useRef<string | null>(null);
  useEffect(() => {
    pendingDeepLinkGoalRef.current = parseGoalDeepLink(window.location.search, window.location.hash);
  }, []);
  useEffect(() => {
    const goalId = pendingDeepLinkGoalRef.current;
    if (!goalId || !activeSession) return;
    pendingDeepLinkGoalRef.current = null;
    setPanelGoalId(goalId);
  }, [activeSession]);
  // 패널을 닫으면(또는 값이 잘못됐으면) 주소에서 goal 을 지워 새로고침 시 다시 열리지 않게 한다.
  useEffect(() => {
    if (panelGoalId || pendingDeepLinkGoalRef.current) return;
    const next = stripGoalFromUrl(window.location.pathname, window.location.search, window.location.hash);
    if (next) window.history.replaceState(null, "", next);
  }, [panelGoalId]);

  // 목업 검토 패널 — /chat?mockup_review=<id>&mockup_project=<P>[&mockup_revision=<rev>] 로 열린다.
  // 서버 알림(ohvis_notifications.link)이 이 주소를 만든다. 세션 없이도 열린다.
  const [panelMockup, setPanelMockup] = useState<MockupDeepLink | null>(null);
  const [mockupUrlRead, setMockupUrlRead] = useState(false);
  useEffect(() => {
    setPanelMockup(parseMockupDeepLink(window.location.search));
    setMockupUrlRead(true);
  }, []);
  useEffect(() => {
    if (!mockupUrlRead || panelMockup) return;
    const next = stripMockupFromUrl(window.location.pathname, window.location.search, window.location.hash);
    if (next) window.history.replaceState(null, "", next);
  }, [mockupUrlRead, panelMockup]);

  const loadGoalSignals = useCallback(async (): Promise<boolean> => {
    try {
      const list = await chatApi<GoalSignal[]>("/goals");
      setGoalSignals(Array.isArray(list) ? list : []);
      setGoalSignalsError(false);
      return true;
    } catch {
      setGoalSignalsError(true);
      return false;
    }
  }, []);

  useEffect(() => {
    const sid = activeSession?.id;
    if (!sid) {
      setSessionGoals([]); setGoalsHalted(false); setUnlinkedGoalJobs(0); setDormancyCardOpen(false);
      return;
    }
    let alive = true;
    const load = async () => {
      try {
        const r = await chatApi<{ halted?: boolean; goals?: StripGoal[]; unlinked_count?: number }>(
          `/goals/for-session/${encodeURIComponent(sid)}`,
        );
        if (!alive) return;
        setSessionGoals(r.goals || []);
        setGoalsHalted(Boolean(r.halted));
        setUnlinkedGoalJobs(Number(r.unlinked_count || 0));
      } catch {
        // 목표 조회 실패가 대화를 막으면 안 된다.
      }
      if (alive) await loadGoalSignals();
    };
    void load();
    const iv = window.setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void load();
    }, 30_000);
    return () => { alive = false; window.clearInterval(iv); };
  }, [activeSession?.id, loadGoalSignals, goalRefreshTick]);

  // 조회가 실패하면 이전 신호는 최신이 아니다 — 자동승인·요약·정리 후보에 쓰지 않는다.
  const liveSignals = useMemo(() => freshSignals(goalSignals, goalSignalsError), [goalSignals, goalSignalsError]);
  const stripGoals = useMemo(() => mergeStripSignals(sessionGoals, liveSignals), [sessionGoals, liveSignals]);
  const stripSummary = useMemo(() => summarizeOpenGoals(liveSignals), [liveSignals]);
  const cleanupPool = useMemo(() => cleanupCandidates(liveSignals), [liveSignals]);
  const pausedAutoApproval = useMemo(() => pausedAutoApprovalGoals(liveSignals), [liveSignals]);
  const triageOpenGoals = useMemo(
    () => (liveSignals || []).filter((s) => STRIP_OPEN_STATUSES.includes(String(s.status || "").toLowerCase())),
    [liveSignals],
  );
  const triageVersion = useMemo(() => candidatesVersionOf(liveSignals), [liveSignals]);
  const applyGoalTriage = useCallback(
    (body: TriageApplyBody, idempotencyKey: string) =>
      chatApi<unknown>("/goals/triage/apply", {
        method: "POST", headers: { "Idempotency-Key": idempotencyKey }, body: JSON.stringify(body),
      }),
    [],
  );
  const finishGoalTriage = useCallback(async () => {
    setGoalRefreshTick((t) => t + 1);
    await loadGoalSignals();
    setDormancyCardOpen(false);
  }, [loadGoalSignals]);
  const showGoalStrip = shouldShowGoalStrip({
    sessionGoalCount: sessionGoals.length, cleanupTotal: cleanupPool.total, unlinkedCount: unlinkedGoalJobs,
    signalsError: goalSignalsError,
  }) || dormancyCardOpen;
  const dormancyState = dormancyCardState({
    loaded: goalSignals !== null, error: goalSignalsError, candidates: cleanupPool,
  });

  // 실매매 승인 대기 — 이 대화가 올린 요청만 띄운다.
  //
  // 2026-09-14 CEO 지시로 실매매 경로 변경이 도구 실행 전에 막힌다
  // (`live_trading_guard`). 막히면 요청이 남고, 담당은 대기한다.
  // 승인 화면(/approvals)까지 가지 않고 **대화 안에서 바로** 결정할 수
  // 있어야 한다 — 대화를 보던 흐름이 끊기면 승인이 밀린다.
  //
  // 승인 호출은 이 브라우저가 CEO 인증으로 직접 한다. 에이전트를 거치지
  // 않는다 — 에이전트가 자기 요청을 스스로 승인하면 게이트가 무의미하다.
  const [approvals, setApprovals] = useState<Array<{
    id: string; tool: string; summary: string; at: string; risk?: string;
    // 2026-09-17 CEO 지시 — "승인건은 승인 또는 추가지시 버튼 반영해서
    // 적용할수 있음 좋겠다 ... 응답 버블에 반영하는걸로".
    //
    // 어느 답변이 올린 제안인지 서버가 알려준다. 있으면 그 버블 아래에
    // 붙이고, 없으면 지금까지처럼 팝업·하단 카드로만 띄운다.
    gate_source?: string; source_message_id?: string | null;
  }>>([]);
  const [approvalBusy, setApprovalBusy] = useState<string | null>(null);
  const approvalInFlightRef = useRef(new Set<string>());
  const approvalSessionRef = useRef<string | null>(null);
  const [approvalError, setApprovalError] = useState("");
  // 결정 실패는 해당 카드 안에 붙인다. 카드가 사라진 뒤에도 남겨야 하는 안내
  // (만료·이미 처리됨)는 approvalNotice 로 화면 고정 영역에 둔다.
  const [approvalCardErrors, setApprovalCardErrors] = useState<Record<string, string>>({});
  const [approvalNotice, setApprovalNotice] = useState("");
  const [highRiskQueue, setHighRiskQueue] = useState<HighRiskRequest[]>([]);
  const [highRiskBusy, setHighRiskBusy] = useState(false);
  const highRiskQueueRef = useRef<HighRiskRequest[]>([]);
  const highRiskSubmittingRef = useRef(false);
  useLayoutEffect(() => { highRiskQueueRef.current = highRiskQueue; }, [highRiskQueue]);
  const approvalViewRef = useRef({ sid: activeSession?.id || null, epoch: 0 });
  const approvalViewToken = useMemo(() => ({ sid: activeSession?.id || null }), [activeSession?.id]);
  const committedApprovalToken = useRef(approvalViewToken);
  useLayoutEffect(() => {
    committedApprovalToken.current = approvalViewToken;
    approvalViewRef.current = { sid: approvalViewToken.sid, epoch: approvalViewRef.current.epoch + 1 };
    approvalSessionRef.current = null;
    return () => { approvalViewRef.current = { sid: null, epoch: approvalViewRef.current.epoch + 1 }; };
  }, [approvalViewToken]);
  const approvalRequestRef = useRef(0);
  const bulkApprovalInFlightRef = useRef<number | null>(null);
  const approvalsRef = useRef(approvals);
  useLayoutEffect(() => { approvalsRef.current = approvals; }, [approvals]);
  // Vault 보안 입력 카드는 제출하면 서버의 승인 대기 목록에서 빠진다. 로그인 확인
  // 결과까지 보여 줘야 하므로 한 번 본 카드는 사용자가 닫을 때까지 여기에 남긴다.
  const [vaultCards, setVaultCards] = useState<VaultCredentialCardData[]>([]);
  const dismissVaultCard = useCallback((id: string) => {
    setVaultCards((prev) => prev.filter((c) => c.id !== id));
  }, []);
  // 여러 건을 한 번에 처리하는 체크박스 선택 — critical 등급은 실수 방지를
  // 위해 선택 대상에서 제외하고 개별 클릭만 받는다 (2026-09-15).
  const [selectedApprovalIds, setSelectedApprovalIds] = useState<Set<string>>(new Set());
  const [bulkApprovalBusy, setBulkApprovalBusy] = useState(false);
  const toggleApprovalSelected = useCallback((ids: readonly string[]) => {
    setSelectedApprovalIds((prev) => toggleApprovalSelection(prev, ids));
  }, []);

  // 승인 팝업 — 대화 스크롤 위치와 무관하게 화면 위로 올린다.
  //
  // 2026-09-15 CEO 지시. 승인 카드를 응답 버블 하단으로 옮겼지만(f9f7b22)
  // 스크롤을 올려 읽고 있으면 여전히 보이지 않는다. 승인 대기는 실행이 멈춘
  // 상태다 — 사용자가 찾아가야 하는 자리에 두면 안 된다.
  // 닫으면 사라지지 않고 하단 카드 + 플로팅 배지로 남아 다시 열 수 있다.
  const [dismissedApprovalIds, setDismissedApprovalIds] = useState<string[]>([]);
  // 우측 승인 배지를 반복해서 누르면 대기 카드들을 오래된 순서로 순회한다.
  // 팝업을 다시 여는 대신 원래 맥락(응답 버블)으로 보내야 무엇을 승인하는지
  // 보고 결정할 수 있다.
  const approvalJumpCursorRef = useRef(0);
  // 결정 직후 서버 기록을 당겨오기 위한 신호.
  const [approvalDecisionTick, setApprovalDecisionTick] = useState(0);
  const approvalAlertedRef = useRef<Set<string>>(new Set<string>());
  // 어느 답변 아래에 붙일지 서버가 알려준 것만 버블에 붙인다.
  // 붙일 자리를 모르는 카드(source_message_id 없음)는 지금까지처럼
  // 팝업·하단 카드로 간다 — 아무 버블에나 붙이면 회장님이 다른 답변의
  // 제안을 승인하시게 된다.
  // 붙을 버블이 **지금 화면에 그려지는 것**일 때만 인라인으로 돌린다.
  //
  // 2026-09-18 실측. 지워진 메시지·숨김 메시지·러너 진행 묶음에 붙은
  // 카드는 인라인으로도 안 뜨고, source_message_id 가 있다는 이유로
  // 팝업·하단 카드에서도 빠져 **어느 화면에도 없었다**(48시간 11장).
  // 붙을 자리가 없으면 못 붙이는 것이 아니라 **팝업으로 되돌려야** 한다.
  const attachableMessageIds = useMemo(() => {
    const ids = new Set<string>();
    for (const m of messages) {
      if (m.role !== "assistant") continue;
      // 러너 진행은 한 줄로 접히므로(runnerGroup) 카드가 붙을 자리가 없다.
      if (isRunnerChatMessage(m)) continue;
      if (m.id) ids.add(m.id);
    }
    return ids;
  }, [messages]);
  const approvalsByMessage = useMemo(() => {
    const m = new Map<string, typeof approvals>();
    for (const a of approvals) {
      const mid = a.source_message_id || "";
      if (!mid || !attachableMessageIds.has(mid)) continue;
      const cur = m.get(mid);
      if (cur) cur.push(a); else m.set(mid, [a]);
    }
    return m;
  }, [approvals, attachableMessageIds]);
  const vaultCardsByMessage = useMemo(() => {
    const m = new Map<string, VaultCredentialCardData[]>();
    for (const c of vaultCards) {
      const mid = c.sourceMessageId || "";
      if (!mid || !attachableMessageIds.has(mid)) continue;
      const cur = m.get(mid);
      if (cur) cur.push(c); else m.set(mid, [c]);
    }
    return m;
  }, [vaultCards, attachableMessageIds]);
  const bottomVaultCards = useMemo(
    () => vaultCards.filter((c) => !(c.sourceMessageId && attachableMessageIds.has(c.sourceMessageId))),
    [vaultCards, attachableMessageIds],
  );
  const inlineApprovalIds = useMemo(
    () => new Set(
      approvals
        .filter((a) => a.source_message_id && attachableMessageIds.has(a.source_message_id))
        .map((a) => a.id),
    ),
    [approvals, attachableMessageIds],
  );
  // 버블에 이미 붙은 카드는 팝업으로 또 띄우지 않는다. 같은 것을 두 군데서
  // 물으면 회장님이 두 번 누르셔야 하는 것처럼 보인다.
  // 한 번 팝업에 띄운 카드는 인라인이 뒤늦게 붙어도 팝업에서 빼지 않는다.
  // 2026-09-18 회장님 지적 — "승인팝업이 잠깐 나오고 사라진다. 누를 틈이
  // 없어". 카드가 먼저 도착하고 그 답변 버블이 몇 초 뒤에 그려지면
  // attachableMessageIds 가 그때서야 채워지고, inlineApprovalIds 가 카드를
  // 가져가면서 팝업이 통째로 닫힌다. 누르시려던 손이 갈 곳을 잃는다.
  // 그래서 이미 띄운 것은 결정하시거나 닫으실 때까지 그대로 둔다.
  const popupStickyRef = useRef<Set<string>>(new Set<string>());
  const popupApprovals = useMemo(
    () => approvals.filter((a) => {
      if (dismissedApprovalIds.includes(a.id)) return false;
      // 이미 띄운 카드 — 인라인이 붙었더라도 유지한다.
      if (popupStickyRef.current.has(a.id)) return true;
      // Critical cards have no inline decision buttons. Always offer their
      // individual dialog, regardless of message/approval arrival order.
      if (a.risk === "critical") return true;
      // 처음부터 붙을 버블이 화면에 있던 카드는 인라인에 맡긴다.
      if (inlineApprovalIds.has(a.id)) return false;
      popupStickyRef.current.add(a.id);
      return true;
    }),
    [approvals, dismissedApprovalIds, inlineApprovalIds],
  );
  // 대화 하단 묶음 카드도 같은 이유로 제외한다.
  const bottomApprovals = useMemo(
    () => approvals.filter((a) => a.risk === "critical" || !inlineApprovalIds.has(a.id)),
    [approvals, inlineApprovalIds],
  );
  const popupSelection = useMemo(
    () => getApprovalSelection(popupApprovals, selectedApprovalIds),
    [popupApprovals, selectedApprovalIds],
  );
  const bottomSelection = useMemo(
    () => getApprovalSelection(bottomApprovals, selectedApprovalIds),
    [bottomApprovals, selectedApprovalIds],
  );
  const closeApprovalPopup = useCallback(() => {
    setDismissedApprovalIds(approvals.map((a) => a.id));
  }, [approvals]);
  const openApprovalPopup = useCallback((id: string) => {
    if (approvalSessionRef.current !== activeSessionRef.current || !approvalsRef.current.some((a) => a.id === id)) return;
    popupStickyRef.current.add(id);
    setDismissedApprovalIds((prev) => prev.filter((dismissed) => dismissed !== id));
  }, []);

  useEffect(() => {
    if (popupApprovals.length === 0) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeApprovalPopup(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [popupApprovals.length, closeApprovalPopup]);

  const refreshApprovals = useCallback(async (sid: string) => {
    if (!sid) { setApprovals([]); return; }
    const epoch = approvalViewRef.current.epoch;
    const request = ++approvalRequestRef.current;
    try {
      // 이 페이지의 관례대로 chatApi 를 쓴다 — 같은 GET 이 겹치면 합쳐진다.
      const r = await chatApi<{
        pending?: Array<{
          id: string; tool: string; summary: string; at: string; risk?: string;
          gate_source?: string; source_message_id?: string | null;
          credential_request?: { id?: string | null; host?: string; login_url?: string } | null;
        }>;
      }>(`/approvals/pending?session_id=${encodeURIComponent(sid)}`);
      if (approvalViewRef.current.sid !== sid || approvalViewRef.current.epoch !== epoch || approvalRequestRef.current !== request) return;
      setApprovalError("");
      const pending = r.pending || [];
      const regular: typeof pending = [];
      const vault: VaultCredentialCardData[] = [];
      for (const a of pending) {
        if (a.gate_source === "vault_credential_input" || a.tool === "vault_credential_input") {
          const cr = a.credential_request;
          if (cr?.id) {
            vault.push({
              id: a.id, requestId: cr.id, host: cr.host || "", loginUrl: cr.login_url || "",
              sourceMessageId: a.source_message_id ?? null,
            });
          }
          continue;
        }
        regular.push(a);
      }
      approvalSessionRef.current = sid;
      setApprovals(regular);
      if (vault.length > 0) {
        setVaultCards((prev) => {
          const known = new Set(prev.map((c) => c.id));
          const added = vault.filter((c) => !known.has(c.id));
          return added.length > 0 ? [...prev, ...added] : prev;
        });
      }
    } catch (e) {
      if (approvalViewRef.current.sid !== sid || approvalViewRef.current.epoch !== epoch || approvalRequestRef.current !== request) return;
      approvalSessionRef.current = null;
      setApprovals([]);
      setSelectedApprovalIds(new Set());
      setApprovalError(`승인 목록 조회 실패: ${e instanceof Error ? e.message : String(e)}. 다시 조회하세요.`);
    }
  }, []);

  // 승인은 세 갈래다 — 이번 건만 / 이 미션 동안 / 거부.
  //
  // 2026-09-15. 그전에는 승인이 무조건 1회·2시간이었다. 같은 작업을 이어서
  // 하려면 대표님이 매번 다시 누르셔야 했고, 그 피로가 곧 승인 지연이었다.
  // 미션 승인도 무제한은 아니다 — 횟수 상한과 시간 상한을 둘 다 건다.
  const setApprovalCardError = useCallback((id: string, message: string) => {
    setApprovalCardErrors((prev) => {
      if (!message) {
        if (!(id in prev)) return prev;
        const next = { ...prev }; delete next[id]; return next;
      }
      return prev[id] === message ? prev : { ...prev, [id]: message };
    });
  }, []);
  const dismissApprovalCardError = useCallback((id: string) => setApprovalCardError(id, ""), [setApprovalCardError]);
  const refreshActiveApprovals = useCallback(() => {
    const sid = approvalViewRef.current.sid;
    if (sid) void refreshApprovals(sid);
  }, [refreshApprovals]);

  // 외부 쓰기 포함(WRITE_EXTERNAL 이상) 레시피 승인은 서버가 409
  // high_risk_confirmation_required 로 한 번 되돌린다. 이 경우에만 재확인
  // 대화상자를 열고, 사용자가 확인한 그 카드 한 건에만 confirm_high_risk=true 를 보낸다.
  const decideApprovalCore = useCallback(async (
    id: string,
    decision: "approved" | "rejected",
    scope: ApprovalScope = "single",
    confirmHighRisk = false,
  ): Promise<"ok" | "needs_confirm" | "failed" | "stopped" | "skipped"> => {
    const sid = activeSessionRef.current;
    const epoch = approvalViewRef.current.epoch;
    const flightKey = `${epoch}:${id}`;
    if (approvalInFlightRef.current.has(flightKey)) return "skipped";
    if (!sid || committedApprovalToken.current !== approvalViewToken || approvalViewRef.current.sid !== sid || approvalSessionRef.current !== sid || !approvalsRef.current.some(a => a.id === id)) {
      setApprovalNotice("대화 또는 승인 목록이 변경되었습니다. 승인 목록을 다시 조회한 뒤 시도하세요.");
      return "stopped";
    }
    const card = approvalsRef.current.find(a => a.id === id);
    approvalInFlightRef.current.add(flightKey);
    setApprovalBusy(id);
    setApprovalCardError(id, "");
    try {
      const grant = APPROVAL_GRANTS[scope] ?? APPROVAL_GRANTS.single;
      const outcome = await runApprovalDecision(
        (path) => chatApi(path, { method: "POST" }),
        { id, decision, grant: { scope, hours: grant.hours, max: grant.max }, confirmHighRisk },
      );
      if (approvalViewRef.current.sid !== sid || approvalViewRef.current.epoch !== epoch) return "stopped";
      if (outcome.status === "ok") {
        ++approvalRequestRef.current;
        setApprovalError("");
        setApprovals((prev) => prev.filter((a) => a.id !== id));
        setHighRiskQueue((prev) => prev.filter((q) => q.id !== id));
        // 서버가 결정을 대화에 기록하고 막힌 작업을 이어서 돌린다.
        // 유휴 세션은 메시지를 폴링하지 않으므로 여기서 직접 당겨온다 —
        // 그러지 않으면 버튼을 눌러도 화면에 아무 일도 안 일어난 것처럼 보인다.
        setApprovalDecisionTick((n) => n + 1);
        return "ok";
      }
      const { failure } = outcome;
      if (outcome.status === "needs_confirm" && card) {
        setHighRiskQueue((prev) => enqueueHighRisk(prev, {
          id, epoch, scope, tool: card.tool, summary: card.summary, risk: card.risk,
        }));
        setApprovalCardError(id, failure.message);
        return "needs_confirm";
      }
      if (failure.refresh) {
        setApprovalCardError(id, "");
        setApprovalNotice(failure.message);
        void refreshApprovals(sid);
      } else {
        setApprovalCardError(id, failure.message);
      }
      return failure.stopBatch ? "stopped" : "failed";
    } finally {
      approvalInFlightRef.current.delete(flightKey);
      if (approvalViewRef.current.epoch === epoch) setApprovalBusy(prev => prev === id ? null : prev);
    }
  }, [approvalViewToken, refreshApprovals, setApprovalCardError]);

  const decideApproval = useCallback(async (
    id: string,
    decision: "approved" | "rejected",
    scope: ApprovalScope = "single",
  ) => (await decideApprovalCore(id, decision, scope)) === "ok", [decideApprovalCore]);

  const confirmHighRiskApproval = useCallback(async () => {
    const req = highRiskQueueRef.current[0];
    if (!req || highRiskSubmittingRef.current) return;
    if (req.epoch !== approvalViewRef.current.epoch || !approvalsRef.current.some((a) => a.id === req.id)) {
      setHighRiskQueue((prev) => prev.filter((q) => q.id !== req.id));
      setApprovalNotice("확인 요청이 만료되어 닫았습니다. 승인 목록을 다시 조회한 뒤 시도하세요.");
      return;
    }
    highRiskSubmittingRef.current = true;
    setHighRiskBusy(true);
    try {
      await decideApprovalCore(req.id, "approved", req.scope as ApprovalScope, true);
    } finally {
      highRiskSubmittingRef.current = false;
      setHighRiskBusy(false);
      setHighRiskQueue((prev) => prev.filter((q) => q.id !== req.id));
    }
  }, [decideApprovalCore]);

  const cancelHighRiskApproval = useCallback(() => {
    if (highRiskSubmittingRef.current) return;
    const req = highRiskQueueRef.current[0];
    if (!req) return;
    setHighRiskQueue((prev) => prev.filter((q) => q.id !== req.id));
    setApprovalCardError(req.id, "");
  }, [setApprovalCardError]);

  // 체크박스로 고른 여러 건을 순서대로 처리한다. 동시 요청이 아니라
  // 순차 처리다 — 같은 세션 상태를 동시에 두 번 건드리지 않기 위함.
  // 재확인이 필요한 건은 일괄 승인하지 않고 개별 확인 대화상자로 넘긴다.
  const decideApprovalBulk = useCallback(async (
    ids: string[],
    decision: "approved" | "rejected",
    scope: "single" | "mission" = "single",
  ) => {
    if (ids.length === 0) return;
    const sid = activeSessionRef.current;
    const epoch = approvalViewRef.current.epoch;
    if (bulkApprovalInFlightRef.current === epoch) return;
    bulkApprovalInFlightRef.current = epoch;
    setBulkApprovalBusy(true);
    try {
      for (const id of ids) {
        if (approvalViewRef.current.sid !== sid || approvalViewRef.current.epoch !== epoch) break;
        const result = await decideApprovalCore(id, decision, scope);
        if (result === "ok") {
          if (approvalViewRef.current.epoch === epoch) setSelectedApprovalIds(prev => {
            const next = new Set(prev); next.delete(id); return next;
          });
        } else if (result !== "needs_confirm") break;
      }
    } finally {
      if (bulkApprovalInFlightRef.current === epoch) bulkApprovalInFlightRef.current = null;
      if (approvalViewRef.current.epoch === epoch) setBulkApprovalBusy(false);
    }
  }, [decideApprovalCore]);

  // 이미 결정됐거나 만료돼 목록에서 빠진 항목은 선택에서도 지운다.
  useEffect(() => {
    setSelectedApprovalIds((prev) => {
      if (prev.size === 0) return prev;
      const validIds = new Set(approvals.map((a) => a.id));
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id); else changed = true;
      });
      return changed ? next : prev;
    });
    const live = new Set(approvals.map((a) => a.id));
    setHighRiskQueue((prev) => pruneHighRisk(prev, approvalViewRef.current.epoch, live));
    setApprovalCardErrors((prev) => {
      const keys = Object.keys(prev);
      if (keys.every((k) => live.has(k))) return prev;
      const next: Record<string, string> = {};
      for (const k of keys) if (live.has(k)) next[k] = prev[k];
      return next;
    });
  }, [approvals]);

  useEffect(() => {
    const sid = activeSession?.id;
    setVaultCards([]);
    setApprovals([]);
    setSelectedApprovalIds(new Set());
    setDismissedApprovalIds([]);
    popupStickyRef.current.clear();
    setApprovalBusy(null);
    setBulkApprovalBusy(false);
    setApprovalError("");
    setApprovalNotice("");
    setApprovalCardErrors({});
    setHighRiskQueue([]);
    setHighRiskBusy(false);
    highRiskSubmittingRef.current = false;
    approvalSessionRef.current = null;
    if (!sid) { setApprovals([]); return; }
    void refreshApprovals(sid);
    const iv = window.setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void refreshApprovals(sid);
    }, 15_000);
    return () => window.clearInterval(iv);
  }, [activeSession?.id, refreshApprovals]);

  // 진행 로그를 서버 기록에서 복원한다.
  //
  // 2026-09-14. `toolLogs` 는 SSE 를 받으며 쌓는 **브라우저 메모리**다.
  // 새로고침하거나 SSE 가 한 번 끊기면 전부 사라진다. 22분짜리 작업에서
  // 그 사이 재연결이 없을 리 없고, 그러면 화면에 남는 것은 "도구 45회" 라는
  // 숫자 하나뿐이다. 실제로는 89번 불렀는데 그 숫자마저 낡아 있었다.
  //
  // 서버는 진행 중 버블(`streaming_placeholder`)에 도구 기록을 계속 쌓는다.
  // 로컬이 비어 있으면 그걸로 채운다. 로컬이 있으면 그게 더 최신이므로
  // 건드리지 않는다.
  const restoreToolLogsFromServer = useCallback((msgs: ChatMessage[]) => {
    const ph = msgs.find((m) => m.intent === "streaming_placeholder");
    const events = ph?.tools_called;
    if (!Array.isArray(events) || events.length === 0) return;
    setToolLogs((prev) => {
      if (prev.length > 0) return prev;
      const rebuilt: { icon: string; text: string; sub?: string }[] = [];
      for (const ev of events as Array<Record<string, unknown>>) {
        if (ev?.type !== "tool_use") continue;
        const name = String(ev.tool_name || "");
        if (!name) continue;
        const inp = (ev.tool_input && typeof ev.tool_input === "object")
          ? (ev.tool_input as Record<string, unknown>) : {};
        const param = inp.path || inp.query || inp.url || inp.command
          || inp.file_path || inp.task || inp.project
          || (Object.values(inp).filter((v) => typeof v === "string")[0] as string) || "";
        rebuilt.push({
          icon: "🔧",
          text: `${name} 실행`,
          sub: param ? String(param).slice(0, 80) : undefined,
        });
      }
      return rebuilt;
    });
  }, []);
  // AADS-190: 세션 비용/턴 + Yellow 경고 + 도구턴 한도
  const [sessionCost, setSessionCost] = useState<string | null>(null);
  const [sessionTurns, setSessionTurns] = useState<number | null>(null);
  const [yellowWarning, setYellowWarning] = useState<string | null>(null);
  const [toolTurnInfo, setToolTurnInfo] = useState<string | null>(null);
  const msgQueueRef = useRef<string[]>([]);
  const [queueCount, setQueueCount] = useState(0);
  // API 키 상태 표시
  const [apiKeyInfo, setApiKeyInfo] = useState<ApiKeyInfoState | null>(null);
  const [showAuthPanel, setShowAuthPanel] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [messagesLoading, setMessagesLoading] = useState(false);
  // PERF 2026-11-05: 세션을 열 때 메시지 120개를 한 번에 그리면 브라우저가 1.2초 멈췄다(실측,
  // 메시지 표시 4.0초). 최근 것부터 단계적으로 그린다: 30 → 80 → 전체(MAX_RENDER).
  // startTransition 은 쓰지 않는다 — 스트리밍 갱신에 밀려 확장이 굶을 수 있다(8934행 교훈).
  const [progressiveRenderCap, setProgressiveRenderCap] = useState<number | null>(PROGRESSIVE_RENDER_STEPS[0] ?? null);
  const [showImageGen, setShowImageGen] = useState(false);
  const [showMobileActions, setShowMobileActions] = useState(false);
  const [showMobileControls, setShowMobileControls] = useState(false);
  const [showMobileComposerContext, setShowMobileComposerContext] = useState(false);
  const [imageGenPrompt, setImageGenPrompt] = useState("");
  const [imageGenLoading, setImageGenLoading] = useState(false);
  const [showDesignOps, setShowDesignOps] = useState(false);
  const [designScreens, setDesignScreens] = useState<DesignScreenOption[]>([]);
  const [designScreensLoading, setDesignScreensLoading] = useState(false);
  const [designScreenId, setDesignScreenId] = useState("");
  const [designPrompt, setDesignPrompt] = useState("");
  const [designAllowedScope, setDesignAllowedScope] = useState("선택한 화면의 레이아웃, 간격, 컴포넌트 표현만 수정");
  const [designForbiddenScope, setDesignForbiddenScope] = useState("인증, API 호출, 데이터 구조, 사이드바 네비게이션 변경 금지");
  const [designCriteria, setDesignCriteria] = useState("데스크톱에서 핵심 정보가 더 잘 보여야 함\n모바일에서 버튼/텍스트 겹침이 없어야 함\n기존 색상 토큰과 컴포넌트 패턴을 유지해야 함");
  const [designSubmitting, setDesignSubmitting] = useState(false);
  const [designError, setDesignError] = useState("");
  const [lastDesignRequest, setLastDesignRequest] = useState<{ id: string; contextUrl: string; workbenchUrl: string } | null>(null);
  // 메시지 수정/재지시
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [editMode, setEditMode] = useState<string | null>(null);  // 재지시 배너용
  const [replyToMessage, setReplyToMessage] = useState<ChatMessage | null>(null);
  // P2-2: 대화 분기
  const [branchPoint, setBranchPoint] = useState<ChatMessage | null>(null);
  const branchPointRef = useRef(branchPoint);
  useEffect(() => { branchPointRef.current = branchPoint; }, [branchPoint]);

  // 라이트박스
  const [lightboxSrcs, setLightboxSrcs] = useState<string[]>([]);
  const [lightboxIdx, setLightboxIdx] = useState(0);

  // 배포 버전 체크 (30초 간격)
  const { updateAvailable, doRefresh, setStreaming: setVersionStreaming } = useVersionCheck(30000);

  // ── UI state ──
  const [search, setSearch] = useState("");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [tagEditSession, setTagEditSession] = useState<{ id: string; tags: string[] } | null>(null);
  const [tagInput, setTagInput] = useState("");
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; session: ChatSession } | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null);
  const [mobileOverlay, setMobileOverlay] = useState<"sidebar" | "artifact" | null>(null);
  const [showShortcutHelp, setShowShortcutHelp] = useState(false);
  const [showDiscussion, setShowDiscussion] = useState(false);
  const swipeRef = useRef<{ startX: number; startY: number; t: number } | null>(null);
  const [selectedArtifactIdx, setSelectedArtifactIdx] = useState(0);

  const getWorkspaceDefaultRole = useCallback((workspace?: Workspace | null) => {
    const configured = String(getWorkspaceSettings(workspace).default_role_key || "").trim();
    return roleLabels.has(configured) ? configured : "CEO";
  }, [roleLabels]);

  const getRoleLabel = useCallback((nextRoleKey?: string | null) => {
    if (!nextRoleKey) return "Role";
    return roleLabels.get(nextRoleKey) || nextRoleKey;
  }, [roleLabels]);

  // ── 프로젝트 추가 모달 ──
  const [showAddProject, setShowAddProject] = useState(false);
  const [newProjectCode, setNewProjectCode] = useState("");
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectIcon, setNewProjectIcon] = useState("📁");
  const [newProjectDefaultRole, setNewProjectDefaultRole] = useState("CEO");
  const [showCreateSession, setShowCreateSession] = useState(false);
  const [newSessionTitle, setNewSessionTitle] = useState("");
  const [newSessionRoleKey, setNewSessionRoleKey] = useState("CEO");
  const [newSessionModel, setNewSessionModel] = useState(DEFAULT_RUNTIME_MODEL);

  // ── Prompt Templates (P2-10) ──
  const [showTemplates, setShowTemplates] = useState(false);
  const [templates, setTemplates] = useState<Array<{ id: string; title: string; content: string; category: string; usage_count: number; created_at: string; updated_at: string }>>([]);
  const [templateTab, setTemplateTab] = useState("전체");
  const [showNewTemplate, setShowNewTemplate] = useState(false);
  const [newTplTitle, setNewTplTitle] = useState("");
  const [newTplCategory, setNewTplCategory] = useState("일반");
  const [directiveDrafting, setDirectiveDrafting] = useState(false);
  const [directiveDraftError, setDirectiveDraftError] = useState<string | null>(null);
  const pendingDirectiveDraftRef = useRef<{
    draftId: string;
    artifactId: string;
    sessionId: string;
    revision: number;
    insertedContent: string;
  } | null>(null);

  // ── Proactive Briefing ──
  const [briefing, setBriefing] = useState<{ message: string; collapsed: boolean; scope?: string } | null>(null);
  const briefingShownRef = useRef<Set<string>>(new Set());

  // ── AADS-188D: diff_preview 승인 패널 ──
  const diffApproval = useDiffApproval();

  const modelAliasMap = useMemo(
    () => buildRuntimeModelAliasMap(runtimeModels || []),
    [runtimeModels],
  );

  const allSelectableModels = useMemo<SelectableModelOption[]>(() => {
    const preferenceMap = buildNormalizedPreferenceMap(modelPreferences, modelAliasMap);
    const selectableRows = (runtimeModels || []).filter(isSelectableRegistryModel);
    const modelIdCounts = selectableRows.reduce((acc, row) => {
      acc.set(row.model_id, (acc.get(row.model_id) || 0) + 1);
      return acc;
    }, new Map<string, number>());
    const duplicateModelIds = new Set(
      Array.from(modelIdCounts.entries())
        .filter(([, count]) => count > 1)
        .map(([modelId]) => modelId),
    );
    const autoOption = {
      id: "mixture",
      name: "자동 라우팅 (혼합)",
      provider: "auto",
      cost: "자동",
      modelId: "mixture",
      preferenceKey: "mixture",
      isActive: true,
      isPinned: preferenceMap.get("mixture")?.is_pinned ?? false,
      isFavorite: preferenceMap.get("mixture")?.is_favorite ?? false,
      isHidden: preferenceMap.get("mixture")?.is_hidden ?? false,
    };

    if (runtimeModels === null) {
      const currentModelId = normalizeModelIdForSelector(model || DEFAULT_RUNTIME_MODEL, modelAliasMap);
      const currentPreferenceKey = preferenceKeyForSelectorId(currentModelId, undefined, modelAliasMap);
      const currentPref = preferenceMap.get(currentPreferenceKey) || preferenceMap.get(currentModelId);
      return currentModelId && currentModelId !== "mixture"
        ? [
            autoOption,
            {
              id: currentModelId,
              modelId: currentModelId.includes(":") ? currentModelId.split(":").slice(1).join(":") : currentModelId,
              preferenceKey: currentPreferenceKey,
              name: currentModelId,
              provider: "legacy",
              cost: "변동",
              isActive: true,
              isPinned: currentPref?.is_pinned ?? false,
              isFavorite: currentPref?.is_favorite ?? false,
              isHidden: currentPref?.is_hidden ?? false,
            },
          ]
        : [autoOption];
    }

    const currentModelId = normalizeModelIdForSelector(model, modelAliasMap);
    const activeOptions = selectableRows.map((row) => {
      const option = buildSelectableModelOption(row, duplicateModelIds);
      const preference = preferenceMap.get(option.preferenceKey) || (!duplicateModelIds.has(row.model_id) ? preferenceMap.get(option.modelId) : undefined);
      return {
        ...option,
        release_date: row.release_date,
        first_seen_at: row.first_seen_at,
        displayOrder: preference?.display_order,
        isPinned: preference?.is_pinned ?? false,
        isFavorite: preference?.is_favorite ?? false,
        isHidden: preference?.is_hidden ?? false,
      };
    });
    const activeOptionsMap = new Map(activeOptions.map((option) => [option.id, option]));
    const available = Array.from(activeOptionsMap.values())
      .filter((option) => !option.isHidden || option.id === currentModelId || option.modelId === currentModelId);
    const { automatic, mine, others } = orderChatModels(available, (option) => ({
      model_id: option.modelId, provider: option.provider, display_name: option.name,
      release_date: option.release_date, first_seen_at: option.first_seen_at,
      display_order: option.displayOrder, is_hidden: option.isHidden,
      is_pinned: option.isPinned, is_favorite: option.isFavorite,
    }));
    const orderedOptions = [...automatic, ...mine, ...others]
      .map((option) => ({
        ...option,
        name: `${mine.includes(option) ? "★ " : ""}${option.name}${option.isActive ? "" : " (비활성)"}`,
      }));

    const options: SelectableModelOption[] = [autoOption, ...orderedOptions];
    if (
      currentModelId &&
      currentModelId !== "mixture" &&
      !options.some((option) => option.id === currentModelId || option.modelId === currentModelId)
    ) {
      const currentPreferenceKey = preferenceKeyForSelectorId(currentModelId, undefined, modelAliasMap);
      const currentPref = preferenceMap.get(currentPreferenceKey) || preferenceMap.get(currentModelId);
      options.push({
        id: currentModelId,
        modelId: currentModelId.includes(":") ? currentModelId.split(":").slice(1).join(":") : currentModelId,
        preferenceKey: currentPreferenceKey,
        name: `${currentModelId} (비활성)`,
        provider: "legacy",
        cost: "변동",
        isActive: false,
        isPinned: currentPref?.is_pinned ?? false,
        isFavorite: currentPref?.is_favorite ?? false,
        isHidden: currentPref?.is_hidden ?? false,
      });
    }
    return options;
  }, [model, modelAliasMap, modelPreferences, runtimeModels]);

  const latestModels = useMemo(() => {
    const preferenceMap = buildNormalizedPreferenceMap(modelPreferences, modelAliasMap);
    return filterLatestModels((runtimeModels || []).filter(isSelectableRegistryModel), {
      showPrevious: showPreviousModels,
      currentModels: [normalizeModelIdForSelector(model, modelAliasMap),
        ...(showCreateSession ? [normalizeModelIdForSelector(newSessionModel, modelAliasMap)] : [])],
      preferences: Array.from(preferenceMap.values()),
    });
  }, [runtimeModels, modelPreferences, modelAliasMap, model, showPreviousModels, showCreateSession, newSessionModel]);
  const selectableModels = useMemo(() => allSelectableModels.filter(
    (option) => !latestModels.hiddenKeys.has(option.preferenceKey),
  ), [allSelectableModels, latestModels.hiddenKeys]);

  const selectedModelValue = useMemo(() => {
    const normalized = normalizeModelIdForSelector(model, modelAliasMap);
    if (selectableModels.some((option) => option.id === normalized)) return normalized;
    const matching = selectableModels.filter((option) => option.modelId === normalized && option.isActive);
    if (matching.length === 1) return matching[0].id;
    const codexMatch = matching.find((option) => option.provider === "codex");
    return codexMatch?.id || matching[0]?.id || normalized;
  }, [model, modelAliasMap, selectableModels]);

  const displayedModels = groupAgyModels(selectableModels, (option) => ({
    ...option, selected: option.id === selectedModelValue,
  }));
  const displayedNewSessionModels = groupAgyModels(
    selectableModels.filter((option) => option.isActive),
    (option) => ({ ...option, selected: option.id === newSessionModel || option.modelId === newSessionModel }),
  );

  // ── Refs ──
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const composerContainerRef = useRef<HTMLDivElement>(null);
  const isInitialLoadRef = useRef(true);
  const versionRefreshViewportRef = useRef<({ sessionId: string; savedAt: number; anchor: MessageViewportAnchor }) | null>(null);
  const localQuestionEchoIdsRef = useRef<Set<string>>(new Set());
  const prevMessagesCountRef = useRef(0);
  const suppressOlderLoadUntilRef = useRef(0);
  const chatViewportControllerRef = useRef<ChatViewportController | null>(null);
  if (!chatViewportControllerRef.current) {
    chatViewportControllerRef.current = new ChatViewportController(
      createDomChatViewportAdapter(() => messagesContainerRef.current),
      {
        onFollowModeChange: setChatFollowMode,
        onUnreadCountChange: setViewportUnreadCount,
      },
    );
  }
  const chatViewportController = chatViewportControllerRef.current;
  useLayoutEffect(() => {
    chatViewportController.resetSession(activeSession?.id || null);
  }, [activeSession?.id, chatViewportController]);
  const scrollMessageElementIntoView = useCallback((element: HTMLElement) => {
    chatViewportController.scrollElementIntoView(element);
  }, [chatViewportController]);
  const jumpToPendingApproval = useCallback(() => {
    if (typeof document === "undefined" || approvals.length === 0) return;
    const start = approvalJumpCursorRef.current % approvals.length;
    for (let offset = 0; offset < approvals.length; offset += 1) {
      const index = (start + offset) % approvals.length;
      const approval = approvals[index];
      const card = Array.from(document.querySelectorAll<HTMLElement>("[data-approval-id]"))
        .find((element) => element.dataset.approvalId === approval.id);
      const sourceBubble = approval.source_message_id
        ? document.querySelector<HTMLElement>(`[data-message-id="${approval.source_message_id}"]`)
        : null;
      const target = card || sourceBubble;
      if (approval.risk === "critical" || !target) {
        approvalJumpCursorRef.current = (index + 1) % approvals.length;
        openApprovalPopup(approval.id);
        return;
      }
      approvalJumpCursorRef.current = (index + 1) % approvals.length;
      scrollMessageElementIntoView(target);
      target.focus({ preventScroll: true });
      const previousOutline = target.style.outline;
      const previousBoxShadow = target.style.boxShadow;
      target.style.outline = "3px solid rgba(214,53,59,.82)";
      target.style.boxShadow = "0 0 0 6px rgba(214,53,59,.16)";
      window.setTimeout(() => {
        target.style.outline = previousOutline;
        target.style.boxShadow = previousBoxShadow;
      }, 1800);
      return;
    }

    // 연결 정보가 없는 구형 승인도 하단 카드에는 항상 표시된다.
    // DOM 갱신 직후라 아직 카드가 없으면 하단으로 이동해 사용자가 찾을 수 있게 한다.
    // 맨 아래로 가는 것이므로 요소 이동(따라가기 해제)이 아니라 '최신으로' 와 같은 경로를 쓴다.
    if (messagesEndRef.current) chatViewportController.jumpToLatest();
  }, [approvals, chatViewportController, openApprovalPopup, scrollMessageElementIntoView]);
  const scrollToMessagesBottom = useCallback((force = false) => {
    chatViewportController.requestBottom(force, force ? "user-send" : "message-commit");
  }, [chatViewportController]);
  const jumpToLatestMessage = useCallback(() => {
    chatViewportController.jumpToLatest();
  }, [chatViewportController]);
  const handleAutomationCardAdded = useCallback(() => {
    scrollToMessagesBottom(true);
  }, [scrollToMessagesBottom]);
  const handleAutomationCardLayout = useCallback(() => {
    scrollToMessagesBottom(false);
  }, [scrollToMessagesBottom]);
  const {
    ids: automationCardIds,
    remove: removeAutomationCard,
    replace: replaceAutomationCard,
  } = useAutomationDraftCards(handleAutomationCardAdded);
  const [runConfirmCards, setRunConfirmCards] = useState<Array<{ confirmation: RunConfirmation; sessionId: string }>>([]);
  const dismissRunConfirmCard = useCallback((draftId: string) => {
    setRunConfirmCards((prev) => prev.filter((c) => c.confirmation.draftId !== draftId));
  }, []);
  const settleScrollAfterMessageMerge = useCallback(() => {
    chatViewportController.settleAfterMessageChange(
      streamingRef.current || waitingBgRef.current,
      true,
    );
  }, [chatViewportController]);
  const captureMessageViewportAnchor = useCallback((): MessageViewportAnchor | null => {
    return chatViewportController.captureAnchor();
  }, [chatViewportController]);
  const restoreMessageViewportAnchor = useCallback((anchor: MessageViewportAnchor | null) => {
    if (!anchor) return;
    chatViewportController.restoreSessionAnchor(anchor);
    chatViewportController.commitPendingIntent();
  }, [chatViewportController]);
  const setMessagesPreservingViewport = useCallback((
    updater: React.SetStateAction<ChatMessage[]>,
    reason: ChatViewportReason = "message-commit",
  ) => {
    // Compute before React's updater: the updater remains replay-safe and DOM-free in Strict Mode.
    const previous = messagesSnapshotRef.current;
    const next = typeof updater === "function"
      ? (updater as (value: ChatMessage[]) => ChatMessage[])(previous)
      : updater;
    if (Object.is(previous, next)) return;
    chatViewportController.enqueueMutationAnchor(chatViewportController.captureAnchor(), reason);
    setMessages(next);
  }, [chatViewportController, setMessages]);

  // 승인/거절 직후 — 서버가 남긴 결정 기록을 바로 화면에 올린다.
  // 이어지는 재개 턴은 기존 streaming-status 폴링이 잡아 버블로 띄운다.
  useEffect(() => {
    if (approvalDecisionTick === 0) return;
    const sid = activeSessionRef.current;
    if (!sid) return;
    let alive = true;
    const pull = () => {
      chatApi<{ messages: ChatMessage[] }>(
        `/chat/messages?session_id=${sid}&limit=60&include_streaming=true&fields=render`
      )
        .then((r) => {
          if (!alive || activeSessionRef.current !== sid) return;
          const fresh = r?.messages || [];
          if (fresh.length === 0) return;
          setMessagesPreservingViewport((prev) => mergeServerMessagesPreservingLocal(prev, fresh));
        })
        .catch(() => { /* 폴링이 다음 주기에 다시 가져온다 */ });
    };
    const t1 = window.setTimeout(pull, 500);
    const t2 = window.setTimeout(pull, 3000);
    return () => { alive = false; window.clearTimeout(t1); window.clearTimeout(t2); };
  }, [approvalDecisionTick, setMessagesPreservingViewport]);
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(VERSION_REFRESH_VIEWPORT_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed?.sessionId && parsed?.anchor && Date.now() - Number(parsed.savedAt || 0) < 5 * 60 * 1000) {
        versionRefreshViewportRef.current = parsed;
      } else if (raw) {
        sessionStorage.removeItem(VERSION_REFRESH_VIEWPORT_KEY);
      }
    } catch {
      sessionStorage.removeItem(VERSION_REFRESH_VIEWPORT_KEY);
    }
    const persistVersionRefreshViewport = () => {
      const sessionId = activeSessionRef.current;
      const anchor = captureMessageViewportAnchor();
      if (!sessionId || !anchor) return;
      const snapshot = { sessionId, savedAt: Date.now(), anchor };
      versionRefreshViewportRef.current = snapshot;
      try {
        sessionStorage.setItem(VERSION_REFRESH_VIEWPORT_KEY, JSON.stringify(snapshot));
      } catch {
        // Storage can be unavailable in strict privacy mode; reload still proceeds.
      }
    };
    window.addEventListener("aads:before-version-refresh", persistVersionRefreshViewport);
    return () => window.removeEventListener("aads:before-version-refresh", persistVersionRefreshViewport);
  }, [captureMessageViewportAnchor]);
  useLayoutEffect(() => {
    // The controller consumes a committed intent once synchronously and once in
    // the next frame. React state updaters never schedule DOM work.
    chatViewportController.commitPendingIntent();
  }, [chatViewportController, messages]);
  const updateInterruptBubbleStatus = useCallback((
    interruptContent: string,
    nextIntent: "interrupt_applied" | "interrupt_completed",
  ) => {
    const normalizedTarget = normalizeQueuedInterruptDisplayContent(interruptContent);
    if (!normalizedTarget) return;
    setMessagesPreservingViewport((prev) => prev.map((message) => {
      if (!isUserInterruptMessage(message)) return message;
      const normalizedMessage = normalizeQueuedInterruptDisplayContent(message.content);
      const sameInterrupt =
        normalizedMessage === normalizedTarget ||
        normalizedMessage.startsWith(normalizedTarget) ||
        normalizedTarget.startsWith(normalizedMessage.slice(0, 160));
      if (!sameInterrupt) return message;
      if (message.intent === "interrupt_completed") return message;
      return {
        ...message,
        intent: nextIntent,
        quality_details: {
          ...qualityDetailsObject(message),
          interrupt_status: nextIntent,
          interrupt_status_updated_at: new Date().toISOString(),
        },
      };
    }));
  }, [setMessagesPreservingViewport]);
  const markAppliedInterruptsCompleted = useCallback(() => {
    setMessagesPreservingViewport((prev) => prev.map((message) => {
      if (!isUserInterruptMessage(message)) return message;
      if (message.intent !== "interrupt_applied" && message.intent !== "queued_interrupt" && message.intent !== "interrupt_queued") {
        return message;
      }
      return {
        ...message,
        intent: "interrupt_completed",
        quality_details: {
          ...qualityDetailsObject(message),
          interrupt_status: "interrupt_completed",
          interrupt_status_updated_at: new Date().toISOString(),
        },
      };
    }));
  }, [setMessagesPreservingViewport]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const chatInputRef = useRef<ChatInputHandle>(null);
  const companyIntelligencePrefillAppliedRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingAttachments = useRef<Array<Record<string, unknown>>>([]);
  const [pendingPreviewFiles, setPendingPreviewFiles] = useState<File[]>([]);
  const [screenHiddenMode] = useState(true);
  const screenContextRef = useRef<File | null>(null);
  const aiCaptureRequestedRef = useRef(false);
  // C-2: Object URL 캐싱 + 메모리 누수 방지
  const pendingPreviewUrls = useMemo(
    () => pendingPreviewFiles.map((f) => f.type.startsWith("image/") ? URL.createObjectURL(f) : null),
    [pendingPreviewFiles]
  );
  useEffect(() => {
    return () => { pendingPreviewUrls.forEach((u) => u && URL.revokeObjectURL(u)); };
  }, [pendingPreviewUrls]);
  // Public Company Intelligence reports may hand an arbitrary follow-up topic to
  // authenticated chat as a draft. Never submit it automatically: the user must
  // review and send the draft. Keep a session-scoped copy so a login redirect or
  // reload does not discard it after the sensitive query value is removed.
  useEffect(() => {
    if (companyIntelligencePrefillAppliedRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("source") !== "company-intelligence") return;

    const company = (params.get("company") || "general").replace(/[^0-9A-Za-z_-]/g, "").slice(0, 32) || "general";
    const storageKey = `aads.company-intelligence.prefill.${company}`;
    const queryPrefill = (params.get("prefill") || "").trim().slice(0, 4000);
    let savedPrefill = "";
    try {
      savedPrefill = (window.sessionStorage.getItem(storageKey) || "").trim().slice(0, 4000);
      if (queryPrefill) window.sessionStorage.setItem(storageKey, queryPrefill);
    } catch {
      // Storage can be unavailable in privacy-restricted browsers; the URL draft
      // still works for the current page load.
    }
    const prefill = queryPrefill || savedPrefill;
    if (!prefill) return;

    companyIntelligencePrefillAppliedRef.current = true;
    setInput(prefill);
    setHasInput(true);
    chatInputRef.current?.setValue(prefill);
    if (queryPrefill) {
      params.delete("prefill");
      const query = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);
    }
  }, []);
  // P2-2: 분기 모드 활성화 시 입력창 포커스
  useEffect(() => { if (branchPoint) textareaRef.current?.focus(); }, [branchPoint]);
  const abortCtrl = useRef<AbortController | null>(null);
  const sessionSwitchRef = useRef(false);
  const activeSessionRef = useRef<string | null>(null);
  const userStopRequestedRef = useRef(false);
  const [stopRequesting, setStopRequesting] = useState(false);
  const todos = useSessionTodos(activeSessionRef);
  const refreshTodos = todos.refresh;
  const refreshTodosSoon = useCallback((sessionId?: string | null) => {
    const sid = sessionId || activeSessionRef.current;
    if (!sid) return;
    [600, 1800, 4200].forEach((delay) => {
      window.setTimeout(() => {
        if (activeSessionRef.current === sid) void refreshTodos(sid);
      }, delay);
    });
  }, [refreshTodos]);
  // BUG-2 FIX: 초기 로드와 워크스페이스 전환 구분
  const initialWsLoadRef = useRef(true);
  // BUG-REFRESH FIX: 초기 마운트 시 hash 삭제 방지
  const isFirstMountRef = useRef(true);
  // 스트리밍 중인 세션 ID 추적 — 세션 전환 시 다른 세션 내용 깜빡임 방지
  const streamingSessionRef = useRef<string | null>(null);

  const refreshChatModelCatalog = useCallback(async () => {
    const [modelsRes, preferencesRes] = await Promise.allSettled([
      chatApi<{ models: LlmRegistryModel[] }>("/llm-models?view=selector"),
      chatApi<{ preferences: ChatModelPreference[] }>("/llm-models/chat-preferences"),
    ]);
    if (modelsRes.status === "fulfilled") {
      const fetched = Array.isArray(modelsRes.value.models) ? modelsRes.value.models : [];
      setRuntimeModels(fetched);
      if (fetched.length > 0) writeModelRegistryCache(fetched);
    } else {
      // 마지막 성공 목록(localStorage) 사용 — 이미 목록이 있으면 유지.
      const cached = readModelRegistryCache() as LlmRegistryModel[] | null;
      if (cached) setRuntimeModels((prev) => prev ?? cached);
    }
    if (preferencesRes.status === "fulfilled") {
      setModelPreferences(Array.isArray(preferencesRes.value.preferences) ? preferencesRes.value.preferences : []);
    } else {
      setModelPreferences([]);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const [modelsRes, preferencesRes] = await Promise.allSettled([
        chatApi<{ models: LlmRegistryModel[] }>("/llm-models?view=selector"),
        chatApi<{ preferences: ChatModelPreference[] }>("/llm-models/chat-preferences"),
      ]);
      if (cancelled) return;
      if (modelsRes.status === "fulfilled") {
        const fetched = Array.isArray(modelsRes.value.models) ? modelsRes.value.models : [];
        setRuntimeModels(fetched);
        if (fetched.length > 0) writeModelRegistryCache(fetched);
      } else {
        const cached = readModelRegistryCache() as LlmRegistryModel[] | null;
        if (cached) setRuntimeModels((prev) => prev ?? cached);
      }
      if (preferencesRes.status === "fulfilled") {
        setModelPreferences(Array.isArray(preferencesRes.value.preferences) ? preferencesRes.value.preferences : []);
      } else {
        setModelPreferences([]);
      }
    };
    void load();

    let _catalogDebounce: ReturnType<typeof setTimeout> | null = null;
    const _debouncedRefresh = () => {
      if (_catalogDebounce) clearTimeout(_catalogDebounce);
      _catalogDebounce = setTimeout(() => { void refreshChatModelCatalog(); }, 300);
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") _debouncedRefresh();
    };
    const handleFocus = () => {
      _debouncedRefresh();
    };
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [refreshChatModelCatalog]);

  // 세션 이동 시 생성 중이던 세션 ID 추적 (돌아오면 빠른 폴링)
  const pendingResponseSessions = useRef<Set<string>>(new Set());
  const [waitingBgResponse, setWaitingBgResponse] = useState(false);
  const [bgPartialContent, setBgPartialContent] = useState("");
  const bgPartialContentRef = useRef(bgPartialContent);
  useEffect(() => { bgPartialContentRef.current = bgPartialContent; }, [bgPartialContent]);
  const [completionToast, setCompletionToast] = useState<string | null>(null);
  const [completionToastKind, setCompletionToastKind] = useState<VoiceAlertKind>("completed");
  const [pushStatus, setPushStatus] = useState<PushNotificationStatus>("default");
  // 초기값은 서버 렌더와 같아야 한다. getVoiceAlertsEnabled() 는 SSR 에서 false,
  // 브라우저에서 true 를 돌려주므로 첫 렌더의 "🔊"/"🔇" 텍스트가 어긋나 hydration
  // 이 깨진다(React #418 — 2026-09-13 프론트 진단기가 /chat 에서 잡았다).
  // 실제 값은 마운트 effect 의 syncVoiceAlertState() 가 곧바로 맞춘다.
  // 바로 아래 voiceAlertsSupported 가 이미 같은 방식이다.
  const [voiceAlertsEnabled, setVoiceAlertsEnabledState] = useState(false);
  const [voiceAlertsSupported, setVoiceAlertsSupported] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const lastToastTimeRef = useRef<number>(0);
  const lastToastedAiIdRef = useRef<string>("");   // 토스트 발생한 AI 메시지 ID — 동일 메시지 이중 토스트 차단
  const completionAlertKeysRef = useRef<Set<string>>(new Set());
  const lastInterruptedAiIdRef = useRef<string>("");   // 중단 알림 발생한 AI 메시지 ID — 동일 메시지 이중 알림 차단
  const lastChatStatusAlertRef = useRef<{ key: string; at: number }>({ key: "", at: 0 });
  const ackedCompletionTokenBySessionRef = useRef<Map<string, string>>(new Map());
  // 서버가 마지막 조회에서 "생성 중" 이라고 했는지. SSE 가 끊겨 로컬 플래그가
  // 꺼져도 이 값이 켜져 있으면 유휴 간격으로 떨어뜨리지 않는다.
  const serverSaidStreamingRef = useRef(false);
  const lastKnownMsgIdRef = useRef<string | null>(null);  // PERF: 폴링 최적화 — streaming-status의 last_message_id 변경 감지
  const lastKnownMessageRevisionRef = useRef<string | null>(null);  // DB 저장 메시지/placeholder 변경 감지
  const completedExecutionKeysRef = useRef<Set<string>>(new Set());

  const streamingStatusPathFor = useCallback((sessionId: string) => {
    const ackedToken =
      ackedCompletionTokenBySessionRef.current.get(sessionId) ||
      loadPersistedCompletionAck(sessionId);
    if (ackedToken && !ackedCompletionTokenBySessionRef.current.has(sessionId)) {
      ackedCompletionTokenBySessionRef.current.set(sessionId, ackedToken);
    }
    return streamingStatusPath(sessionId, ackedToken);
  }, []);

  const observeStreamingStatusRuntime = useCallback((sessionId: string, status: StreamingStatusPayload) => {
    if (Array.isArray(status.capabilities)) {
      advertisedRuntimeCapabilitiesRef.current.set(sessionId, status.capabilities);
    }
    const runtime = chatRuntimeRef.current;
    if (runtime.snapshot.scope.sessionId !== sessionId) return;
    let phase: ExecutionPhase | undefined;
    if (isCompletionStatusReadyForUi(status)) phase = "completed";
    else if (status.just_completed || status.stream_status === "finalizing") phase = "finalizing";
    else if (status.stream_status === "recovering" || status.stream_status === "needs_continuation") phase = "recovering";
    else if (status.is_streaming) phase = "running";
    runtime.observeExecutionStatus({
      executionId: status.execution_id,
      phase,
      revision: status.message_revision || status.placeholder_revision,
      finalMessageReady: status.final_message_ready,
      // v1 last_event_id is an advertised server watermark, never an applied cursor.
      serverHighWatermark: status.server_high_watermark || status.last_event_id,
    });
  }, []);

  const markCompletionSeen = useCallback((sessionId: string, status?: StreamingStatusPayload | null) => {
    if (status?.completion_token) {
      ackedCompletionTokenBySessionRef.current.set(sessionId, status.completion_token);
      savePersistedCompletionAck(sessionId, status.completion_token);
    }
  }, []);

  const settledExecutionKey = useCallback((sessionId?: string | null, executionId?: string | null) => {
    if (!sessionId || !executionId) return "";
    return `${sessionId}:${executionId}`;
  }, []);

  const isExecutionSettled = useCallback((sessionId?: string | null, executionId?: string | null) => {
    const key = settledExecutionKey(sessionId, executionId);
    return Boolean(key && completedExecutionKeysRef.current.has(key));
  }, [settledExecutionKey]);

  const markExecutionSettled = useCallback((sessionId?: string | null, executionId?: string | null) => {
    const key = settledExecutionKey(sessionId, executionId);
    if (!key) return;
    if (!completedExecutionKeysRef.current.has(key) && sessionId) {
      setEffortCompletion(previous => ({ ...previous, [sessionId]: (previous[sessionId] || 0) + 1 }));
    }
    completedExecutionKeysRef.current.add(key);
    if (completedExecutionKeysRef.current.size > COMPLETION_ALERT_DEDUPE_MAX) {
      const [oldest] = completedExecutionKeysRef.current;
      if (oldest) completedExecutionKeysRef.current.delete(oldest);
    }
    if (currentExecutionIdRef.current === executionId) currentExecutionIdRef.current = null;
  }, [settledExecutionKey]);

  const completionAlertKey = useCallback((
    aiMsgId?: string | null,
    sessionId?: string | null,
    executionId?: string | null,
    completionToken?: string | null,
  ) => {
    const stable = completionToken || executionId || aiMsgId;
    return stable ? `${sessionId || activeSessionRef.current || "session"}:${stable}` : "";
  }, []);

  // 탭 복귀 시 DB에서 메시지 재조회 — 백그라운드 저장된 응답을 화면에 반영
  useEffect(() => {
    let lastRefetch = 0;
    const handleTabFocusRefetch = async () => {
      if (document.visibilityState !== "visible") return;
      const sid = activeSessionRef.current;
      if (!sid) return;
      const now = Date.now();
      if (now - lastRefetch < 3000) return;
      lastRefetch = now;
      // P1-c: streaming-status check on tab return
      let status: StreamingStatusPayload | null = null;
      try {
        status = await chatApi<StreamingStatusPayload>(streamingStatusPathFor(sid));
        if (activeSessionRef.current !== sid) return;
        const currentStatus = status;
        observeStreamingStatusRuntime(sid, currentStatus);
        const statusExecutionId = currentStatus.execution_id || currentExecutionIdRef.current;
        const alreadySettled = isExecutionSettled(sid, statusExecutionId);
        const completionReady = isCompletionStatusReadyForUi(currentStatus);
        if (completionReady) markExecutionSettled(sid, statusExecutionId);
        if (completionReady || (!currentStatus.just_completed && !currentStatus.is_streaming) || alreadySettled) {
          streamingRef.current = false;
          finalizingRef.current = false;
        } else {
          streamingSessionRef.current = sid;
          setStreaming(true);
          setWaitingBgResponse(true);
          pendingResponseSessions.current.add(sid);
          if (currentStatus.execution_id && !alreadySettled) currentExecutionIdRef.current = currentStatus.execution_id;
          if (currentStatus.partial_content) {
            setBgPartialContent(currentStatus.partial_content);
            setStreamBuf(currentStatus.partial_content);
          }
          setMessagesPreservingViewport((prev) => reconcileMessagesForActiveStreaming(prev, {
            sessionId: sid,
            executionId: alreadySettled ? null : (currentStatus.execution_id || currentExecutionIdRef.current),
            partialContent: currentStatus.partial_content || bgPartialContentRef.current,
            toolCount: currentStatus.tool_count,
            lastTool: currentStatus.last_tool,
          }));
        }
      } catch {}
      chatApi<{ messages: ChatMessage[]; next_cursor: string | null; has_more: boolean }>(
        `/chat/messages?session_id=${sid}&limit=120&include_streaming=true&fields=render`
      ).then((result) => {
        if (activeSessionRef.current !== sid) return;
        const shouldKeepPlaceholder = streamingRef.current || waitingBgRef.current || Boolean(bgPartialContentRef.current);
        const processed = surfaceDbSavedStreamingPlaceholders(result.messages, {
          keepEmpty: shouldKeepPlaceholder,
          fallbackContent: bgPartialContentRef.current || "",
          executionId: currentExecutionIdRef.current,
        });
        const finalMsgs = processed.length > 0 ? processed : result.messages;
        if (finalMsgs.some((message) => isFinalAssistantMessage(message))) {
          markCompletionSeen(sid, status);
        }
        setMessagesPreservingViewport((prev) => {
          if (Date.now() < mergeCooldownUntilRef.current) return prev;
          const hasServerDraft = result.messages.some((m) =>
            m.intent === "streaming_placeholder" && hasMeaningfulDisplayContent(m)
          ) || finalMsgs.some((m) =>
            m.intent === "streaming_placeholder" && hasMeaningfulDisplayContent(m)
          );
          if (streamingRef.current && !hasServerDraft) return prev;
          return prev.length > 0 ? mergeServerMessagesPreservingLocal(prev, finalMsgs) : finalMsgs;
        });
        settleScrollAfterMessageMerge();
      }).catch(() => {});
    };
    document.addEventListener("visibilitychange", handleTabFocusRefetch);
    return () => document.removeEventListener("visibilitychange", handleTabFocusRefetch);
  }, [isExecutionSettled, markCompletionSeen, markExecutionSettled, observeStreamingStatusRuntime, setMessagesPreservingViewport, settleScrollAfterMessageMerge, streamingStatusPathFor]);
  const rateLimitedPollRef = useRef(false);
  const mergeCooldownUntilRef = useRef(0);  // 2번: rate_limited 메시지 감지 시 자동 폴링 활성 추적
  const finalizingRef = useRef(false);  // finalization lock — SSE done과 polling 경합 방지
  const [expandedDupeGroups, setExpandedDupeGroups] = useState<Set<string>>(new Set());  // 4번: 중복 메시지 그룹 펼침 상태
  const directSendRef = useRef<DirectSend | null>(null);
  const currentExecutionIdRef = useRef<string | null>(null);
  const finalizationTimeoutIdsRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const executionAttachAbortRef = useRef<AbortController | null>(null);
  const resumeRequestInFlightRef = useRef<Set<string>>(new Set());
  const resumeRequestLastAtRef = useRef<Map<string, number>>(new Map());
  const completionToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const yellowWarningTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [artifactToast, setArtifactToast] = useState<string | null>(null);
  const artifactToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const artifactFetchingRef = useRef(false); // 중복 re-fetch 방지
  const artifactFetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const documentPreviewAbortRef = useRef<AbortController | null>(null);
  const documentPreviewRequestRef = useRef(0);
  const toolHydrationRequestedRef = useRef<Set<string>>(new Set());

  const needsToolHydration = useCallback((msg: ChatMessage): boolean => {
    if (msg.role !== "assistant") return false;
    if (msg.intent === "streaming_placeholder" || msg.intent?.startsWith("streaming")) return false;
    if (!messageHasToolSummary(msg)) return false;
    if (normalizeToolEventsForRender(msg.tools_called).length > 0) return false;
    if (msg.tool_hydration_status === "loaded" || msg.tool_hydration_status === "error") return false;
    return Boolean(msg.has_tools || Number(msg.tool_count || 0) > 0);
  }, []);

  const hydrateMessageTools = useCallback(async (msg: ChatMessage) => {
    if (!msg.id || toolHydrationRequestedRef.current.has(msg.id)) return;
    toolHydrationRequestedRef.current.add(msg.id);
    setMessagesPreservingViewport((prev) => prev.map((m) =>
      m.id === msg.id ? { ...m, tool_hydration_status: "loading" } as ChatMessage : m
    ));
    try {
      const fullMsg = await chatApi<ChatMessage>(`/chat/messages/${msg.id}`);
      setMessagesPreservingViewport((prev) => prev.map((m) => {
        if (m.id !== msg.id) return m;
        return {
          ...mergeServerMessageWithExisting(m, fullMsg),
          tool_hydration_status: "loaded",
        } as ChatMessage;
      }));
    } catch {
      setMessagesPreservingViewport((prev) => prev.map((m) =>
        m.id === msg.id ? { ...m, tool_hydration_status: "error" } as ChatMessage : m
      ));
    }
  }, [setMessagesPreservingViewport]);

  // AADS-RENDER-HYDRATION-P0 (2026-09-12)
  // fields=render 는 tools_called 를 항상 빈 배열로 내려준다. 기존 구현은 도구를 쓴
  // 모든 메시지를 자동 하이드레이션 대상으로 잡았고, setMessages 가 이 effect 를 다시
  // 깨우며 3건씩 연쇄 호출했다. 그 결과 GET /chat/messages/{id} 가 20분간 1,389회
  // (distinct 315건, 분당 피크 118회) 발생해 화면이 멈췄다.
  // 기본 펼침 상태인 마지막 assistant 메시지만 자동으로 받고, 나머지는 사용자가
  // 도구 박스를 펼칠 때 requestToolHydration 으로 1건씩 받는다.
  const requestToolHydration = useCallback((msg: ChatMessage) => {
    if (!needsToolHydration(msg)) return;
    void hydrateMessageTools(msg);
  }, [needsToolHydration, hydrateMessageTools]);

  useEffect(() => {
    if (!activeSession?.id) return;
    let lastAssistant: ChatMessage | undefined;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === "assistant") { lastAssistant = messages[i]; break; }
    }
    if (lastAssistant && needsToolHydration(lastAssistant)) {
      void hydrateMessageTools(lastAssistant);
    }
  }, [activeSession?.id, messages, needsToolHydration, hydrateMessageTools]);

  // PERF: 이전 메시지 로드 — cursor 기반 페이지네이션
  const loadOlderMessages = useCallback(async () => {
    if (!activeSession?.id || messages.length === 0 || !nextCursor) return;
    const result = await chatApi<{ messages: ChatMessage[]; next_cursor: string | null; has_more: boolean }>(
      `/chat/messages?session_id=${activeSession.id}&limit=120&cursor=${encodeURIComponent(nextCursor)}&include_streaming=true&fields=render`
    ).catch(() => null);
    if (result && result.messages.length > 0) {
      setHasMoreMessages(result.has_more);
      setNextCursor(result.next_cursor);
      const filtered = surfaceDbSavedStreamingPlaceholders(result.messages, { keepEmpty: true });
      // AADS-SCROLL-JUMP-P2: 공용 앵커 시스템(ResizeObserver 재시도 + force 폴백)에 위임한다.
      setMessagesPreservingViewport(prev => {
        const existingIds = new Set(prev.map(m => m.id));
        const unique = filtered.filter(m => !existingIds.has(m.id));
        return [...unique, ...prev];
      }, "prepend");
    } else {
      setHasMoreMessages(false);
      setNextCursor(null);
    }
  }, [activeSession?.id, messages.length, nextCursor, setMessagesPreservingViewport]);

  const mergeLatestAssistantFromServer = useCallback(async (sessionId: string): Promise<ChatMessage | null> => {
    if (!sessionId) return null;
    try {
      const expectedExecutionId = currentExecutionIdRef.current;
      const resp = await chatApi<{ found: boolean; generating?: boolean; message?: ChatMessage }>(
        `/chat/sessions/${sessionId}/last-response`
      );
      let finalMessage = resp.found && resp.message ? resp.message : null;
      if (
        finalMessage &&
        expectedExecutionId &&
        finalMessage.execution_id &&
        finalMessage.execution_id !== expectedExecutionId
      ) {
        finalMessage = null;
      }
      if (!finalMessage) {
        const latest = await chatApi<ChatMessage[]>(
          `/chat/messages?session_id=${sessionId}&limit=8&sort=desc&include_streaming=true`
        ).catch(() => [] as ChatMessage[]);
        const savedAssistant = (expectedExecutionId
          ? latest.find((m) =>
            m.execution_id === expectedExecutionId &&
            m.role === "assistant" &&
            m.intent !== "rate_limited" &&
            (
              m.intent !== "streaming_placeholder" ||
              Boolean(m.content && m.content.trim().length > 10)
            )
          )
          : null) || latest.find((m) =>
            m.role === "assistant" &&
            m.intent !== "rate_limited" &&
            (
              m.intent !== "streaming_placeholder" ||
              Boolean(m.content && m.content.trim().length > 10)
            )
          );
        if (savedAssistant) {
          finalMessage = savedAssistant.intent === "streaming_placeholder"
            ? convertDraftMessage(savedAssistant, {
              modelUsed: savedAssistant.model_used === "streaming" ? "recovered" : savedAssistant.model_used,
            })
            : savedAssistant;
        }
      }
      if (activeSessionRef.current !== sessionId || !finalMessage) return null;
      markExecutionSettled(sessionId, finalMessage.execution_id || currentExecutionIdRef.current);
      setMessagesPreservingViewport((prev) => replaceStreamingPlaceholderWithFinal(prev, finalMessage));
      lastKnownMsgIdRef.current = finalMessage.id;
      pendingResponseSessions.current.delete(sessionId);
      setWaitingBgResponse(false);
      setBgPartialContent("");
      setStreaming(false);
      setStreamBuf("");
      return finalMessage;
    } catch {
      return null;
    }
  }, [markExecutionSettled, setMessagesPreservingViewport]);

  const requestServerFinalization = useCallback((sessionId: string, delays: number[] = [0, 500, 1500, 3500, 5000]) => {
    finalizationTimeoutIdsRef.current.forEach(id => clearTimeout(id));
    finalizationTimeoutIdsRef.current = [];
    const execIdAtSchedule = currentExecutionIdRef.current;
    for (const delay of delays) {
      const tid = setTimeout(() => {
        if (activeSessionRef.current !== sessionId) return;
        if (currentExecutionIdRef.current !== execIdAtSchedule) return;
        void mergeLatestAssistantFromServer(sessionId)
          .then((message) => {
            if (!message || activeSessionRef.current !== sessionId) return;
            mergeCooldownUntilRef.current = Date.now() + 5000;
            pendingResponseSessions.current.delete(sessionId);
            setWaitingBgResponse(false);
            setBgPartialContent("");
            if (streamingSessionRef.current === sessionId) streamingSessionRef.current = null;
            setStreaming(false);
            setStreamBuf("");
            void refreshTodos(sessionId);
          })
          .catch(() => {});
      }, delay);
      finalizationTimeoutIdsRef.current.push(tid);
    }
  }, [mergeLatestAssistantFromServer, refreshTodos]);

  const requestResumeOnce = useCallback((sessionId: string, options: {
    cooldownMs?: number;
    modelOverride?: string;
    resetRetryCount?: boolean;
    force?: boolean;
  } = {}) => {
    if (!sessionId) return Promise.resolve(null);
    const executionId = currentExecutionIdRef.current || "session";
    const key = `${sessionId}:${executionId}:${options.modelOverride || "original"}`;
    const now = Date.now();
    const cooldownMs = options.cooldownMs ?? 5000;
    const lastRequestedAt = resumeRequestLastAtRef.current.get(key) || 0;
    if (resumeRequestInFlightRef.current.has(key) || (!options.force && now - lastRequestedAt < cooldownMs)) {
      return Promise.resolve(null);
    }
    resumeRequestInFlightRef.current.add(key);
    resumeRequestLastAtRef.current.set(key, now);
    const payload = {
      model_override: options.modelOverride || null,
      reset_retry_count: Boolean(options.resetRetryCount),
    };
    const advertisedCapabilities = advertisedRuntimeCapabilitiesRef.current.get(sessionId) || [];
    return runChatCommand<{ resumed?: boolean }>({
      sessionId,
      commandType: "resume",
      payload,
      advertisedCapabilities,
      legacyRequest: () => fetch(`${BASE_URL}/chat/sessions/${sessionId}/resume`, {
        method: "POST",
        credentials: "include",
        headers: { ...authHdrs(), "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }).then((response) => response.ok ? response.json() : null),
    })
      .finally(() => {
        resumeRequestInFlightRef.current.delete(key);
      });
  }, []);

  const preservePartialAndContinueStreaming = useCallback((message: ChatMessage, fallbackSessionId?: string | null) => {
    const continuationSessionId = message.session_id || fallbackSessionId || activeSessionRef.current || activeSession?.id || "";
    const continuationCreatedAt = new Date(Date.now() + 1).toISOString();
    const savedPartial = convertDraftMessage(message, {
      modelUsed: "streaming",
    });
    setMessagesPreservingViewport((prev) => {
      let hasPlaceholder = false;
      const resetPrev = prev
        .filter((m) => {
          if (m.id === message.id) return false;
          if (
            message.execution_id &&
            m.execution_id === message.execution_id &&
            m.intent === "streaming_placeholder"
          ) return false;
          return true;
        })
        .map((m) => {
          if (m.intent !== "streaming_placeholder") return m;
          hasPlaceholder = true;
          return {
            ...m,
            content: savedPartial?.content || m.content || "",
            intent: "streaming_placeholder",
            model_used: "streaming",
            created_at: continuationCreatedAt,
            execution_id: currentExecutionIdRef.current || m.execution_id,
            render_id: m.render_id || m.id,
          };
        });
      const base = resetPrev;
      if (hasPlaceholder) return base.sort((a, b) => messageTime(a) - messageTime(b));
      return [
        ...base,
        {
          id: `ai-streaming-${continuationSessionId}`,
          session_id: continuationSessionId,
          execution_id: currentExecutionIdRef.current || undefined,
          role: "assistant" as const,
          content: savedPartial?.content || "",
          intent: "streaming_placeholder",
          model_used: "streaming",
          created_at: continuationCreatedAt,
        },
      ].sort((a, b) => messageTime(a) - messageTime(b));
    });
  }, [activeSession?.id, setMessagesPreservingViewport]);

  const attachExecutionReplay = useCallback(async (attachSessionId: string, executionId: string, replayFromStart = false) => {
    if (!attachSessionId || !executionId) return;
    if (
      executionAttachAbortRef.current &&
      currentExecutionIdRef.current === executionId &&
      activeSessionRef.current === attachSessionId
    ) {
      return;
    }
    executionAttachAbortRef.current?.abort();
    const controller = new AbortController();
    executionAttachAbortRef.current = controller;
    currentExecutionIdRef.current = executionId;
    streamingSessionRef.current = attachSessionId;
    setStreaming(true);
    setWaitingBgResponse(true);
    setMessagesPreservingViewport((prev) => {
      const hasPlaceholder = prev.some((m) => m.intent === "streaming_placeholder");
      if (hasPlaceholder) {
        return prev.map((m) =>
          m.intent === "streaming_placeholder" ? { ...m, execution_id: executionId } : m,
        );
      }
      // Keep DB-saved partial answers visible while replay attaches a continuation stream.
      const cleaned = prev;
      return [
        ...cleaned,
        {
          id: `ai-execution-${executionId}`,
          session_id: attachSessionId,
          execution_id: executionId,
          role: "assistant",
          content: bgPartialContentRef.current || "",
          intent: "streaming_placeholder",
          created_at: new Date().toISOString(),
        },
      ];
    });
    mergeCooldownUntilRef.current = Date.now() + 5000;
    chatRuntimeRef.current.setTransport("connecting", "replay");

    try {
      const existingRenderedContent = (streamBufRef.current || bgPartialContentRef.current || "").trim();
      const knownLastEventId = chatRuntimeRef.current.snapshot.cursors.lastAppliedEventId.trim();
      if (replayFromStart && existingRenderedContent) {
        replayFromStart = false;
      }
      if (!replayFromStart && !knownLastEventId && existingRenderedContent) {
        return;
      }
      const replayLastEventId = replayFromStart ? "0" : knownLastEventId;
      if (!replayLastEventId) return;
      const resp = await fetch(
        `${BASE_URL}/chat/executions/${executionId}/events?last_event_id=${encodeURIComponent(replayLastEventId)}`,
        { credentials: "include", headers: authHdrs(), signal: controller.signal },
      );
      if (!resp.ok || !resp.body) throw new Error("execution attach failed");

      const reader = resp.body.getReader();
      let full = streamBufRef.current || bgPartialContentRef.current || "";
      const replayEventStream = chatRuntimeRef.current.createEventStream("replay");

      while (true) {
        const { done, value } = await reader.read();
        if (done || activeSessionRef.current !== attachSessionId) break;
        for (const parsedEvent of replayEventStream.push(value)) {
          if (parsedEvent.status !== "applied") continue;
          const ev = parsedEvent.event.legacy;
          try {
            // [PATCH-B] attachExecutionReplay full SSE 핸들러 — sendMessage와 동등
            if (ev.type === "stream_start") {
              if (ev.execution_id) {
                currentExecutionIdRef.current = ev.execution_id;
              }
              if (!full && !streamBufRef.current) setStreamBuf("분석 중...");
            } else if (ev.type === "partial_preserved" && ev.message) {
              preservePartialAndContinueStreaming(ev.message as ChatMessage, attachSessionId);
              full = "";
              setStreamBuf("");
              setToolStatus("응답 작성 중...");
            } else if (ev.type === "stream_reset") {
              const visibleDraft = full || streamBufRef.current || bgPartialContentRef.current || "";
              full = "";
              setStreamBuf(visibleDraft);
              setBgPartialContent(visibleDraft);
              setToolStatus("응답 작성 중...");
            } else if (ev.type === "retry_progress") {
              if (activeSessionRef.current === attachSessionId) setToolStatus(ev.content || `⏳ 재시도 중 (${ev.attempt}/${ev.max_attempts})...`);
              continue;
            } else if (ev.type === "model_fallback") {
              if (activeSessionRef.current === attachSessionId) setToolStatus(ev.content || `⚠️ ${ev.from_model} → ${ev.to_model} 전환 중...`);
              continue;
            } else if (ev.type === "task_plan") {
              if (activeSessionRef.current === attachSessionId) {
                const planMsg = ev.content || "\u2705 요청을 수신했습니다. 분석 중...";
                setStreamBuf(planMsg);
                setToolStatus(planMsg);
              }
              continue;
            } else if (ev.type === "delta" && typeof ev.content === "string") {
              if (isProviderCapacityOrLimitText(ev.content)) {
                setToolStatus("응답 작성 중...");
                continue;
              }
              full = appendSseDeltaWithoutReplayDuplication(full, ev.content);
              setStreamBuf(full);
              if (toolStatusRef.current) setToolStatus(null);
            } else if (ev.type === "heartbeat") {
              if (ev.tool_count && ev.last_tool) {
                setToolStatus(`🔧 ${ev.last_tool} 실행 중... (도구 ${ev.tool_count}회)`);
              }
            } else if (ev.type === "tool_use" && ev.tool_name) {
              const toolIcons: Record<string, string> = {
                read_remote_file: "📄", read_github_file: "📄", list_remote_dir: "📁",
                write_remote_file: "✏️", patch_remote_file: "✏️",
                run_remote_command: "⚡", query_database: "🗄️", query_project_database: "🗄️",
                web_search: "🔍", web_search_brave: "🔍", jina_read: "🌐",
                crawl4ai_fetch: "🌐", deep_crawl: "🌐", deep_research: "🔬",
                health_check: "💊", get_all_service_status: "📊",
                pipeline_runner_submit: "🚀", delegate_to_agent: "🤖",
                save_note: "📝", recall_notes: "🧠",
              };
              const icon = toolIcons[ev.tool_name] || "🔧";
              const inp = ev.tool_input || {};
              const paramText = inp.path || inp.query || inp.url || inp.command
                || inp.file_path || inp.task || inp.project
                || (Object.values(inp).filter((v: unknown) => typeof v === "string")[0] as string)
                || "";
              const sub = paramText ? String(paramText).slice(0, 80) : undefined;
              setToolLogs(prev => [...prev, { icon, text: `${ev.tool_name} 실행 중`, sub }]);
              setToolStatus(`${icon} ${ev.tool_name} 실행 중...`);
            } else if (ev.type === "tool_result" && ev.tool_name) {
              const toolName = ev.tool_name;
              const canonicalRefs = canonicalReferencesFromTools([ev]);
              if (canonicalRefs.length && activeSessionRef.current === attachSessionId) {
                setStreamCanonicalRefs(previous => ({ sessionId: attachSessionId,
                  documents: [...(previous?.sessionId === attachSessionId ? previous.documents : []), ...canonicalRefs].slice(-100) }));
              }
              const resultPreview = ev.content ? String(ev.content).slice(0, 60).replace(/\n/g, " ") : "";
              setToolLogs(prev => {
                const updated = [...prev];
                const lastIdx = [...updated].reverse().findIndex(l => l.text.includes(toolName));
                if (lastIdx >= 0) {
                  const realIdx = updated.length - 1 - lastIdx;
                  updated[realIdx] = { ...updated[realIdx], icon: "✅", text: `${ev.tool_name} 완료`, sub: resultPreview || undefined };
                }
                return updated;
              });
              setToolStatus(`✅ ${ev.tool_name} 완료 — 응답 생성 중...`);
            } else if (ev.type === "thinking" && (ev.thinking || ev.content)) {
              setToolStatus("💭 사고 중...");
              const thinkText = String(ev.thinking || ev.content || "");
              if (thinkText) setThinkingBuf(prev => prev + thinkText);
            } else if (ev.type === "yellow_limit") {
              setYellowWarning(ev.content || `쓰기 도구 연속 ${ev.consecutive_count || 5}회 호출`);
            } else if (ev.type === "model_info" || ev.type === "sdk_session" || ev.type === "sdk_complete") {
              // 무해 — 표시 없음
            } else if (ev.type === "error") {
              setToolStatus("응답 작성 중...");
            } else if (RECOVERABLE_RESUME_EVENT_TYPES.has(String(ev.type))) {
              const preserved = full || streamBufRef.current || bgPartialContentRef.current || String(ev.content || "");
              setWaitingBgResponse(true);
              setBgPartialContent(preserved);
              setStreamBuf(preserved || streamBufRef.current || "");
              setThinkingBuf("");
              setStreaming(true);
              streamingSessionRef.current = attachSessionId;
              pendingResponseSessions.current.add(attachSessionId);
              setToolStatus("복구중");
              setToolLogs([]);
              setMessagesPreservingViewport((prev) => keepStreamingBubbleRecovering(prev, {
                sessionId: attachSessionId,
                executionId: currentExecutionIdRef.current || executionId,
                fallbackContent: preserved,
                reason: String(ev.reason || ev.type),
              }));
              requestServerFinalization(attachSessionId, [0, 1500, 3500]);
              return;
            } else if (ev.type === "resume_done" || ev.type === "done") {
              const fresh = await chatApi<ChatMessage[]>(`/chat/messages?session_id=${attachSessionId}&limit=50&sort=desc&include_streaming=true`)
                .then((msgs) => surfaceDbSavedStreamingPlaceholders(msgs, { fallbackContent: full, executionId: currentExecutionIdRef.current }).reverse());
              if (activeSessionRef.current !== attachSessionId) return;
              setMessagesPreservingViewport((prev) => mergeServerMessagesPreservingLocal(prev, fresh));
              mergeCooldownUntilRef.current = Date.now() + 5000;
              setStreaming(false);
              setWaitingBgResponse(false);
              setStreamBuf("");
              setThinkingBuf("");
              setToolStatus(null);
              setToolLogs([]);
              settleScrollAfterMessageMerge();
              return;
            }
          } catch {
            // ignore malformed chunks
          }
        }
      }
      replayEventStream.finish();
      if (activeSessionRef.current === attachSessionId) {
        chatRuntimeRef.current.setTransport("reconnecting", "replay");
      }
    } catch {
      // attach 실패 시 polling fallback 유지
    } finally {
      if (executionAttachAbortRef.current === controller) {
        executionAttachAbortRef.current = null;
      }
    }
  }, [preservePartialAndContinueStreaming, requestServerFinalization, setMessagesPreservingViewport, settleScrollAfterMessageMerge]);

  // 개선2: 자동 트리거 응답 판별 함수 — 3곳 중복 제거
  const isAutoTriggerResponse = (lastUser: ChatMessage | undefined, lastAi: ChatMessage | undefined): boolean => {
    return !!(lastUser?.content?.startsWith("[시스템]") || lastUser?.intent === "auto_reaction" || lastUser?.intent === "system_trigger" || lastAi?.intent === "auto_reaction" || lastAi?.intent === "interrupted");
  };

  // ── Performance: ref로 폴링 useEffect 의존성 폭탄 방지 ──
  const streamingRef = useRef(streaming);
  const waitingBgRef = useRef(waitingBgResponse);
  const waitingBgTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { streamingRef.current = streaming; }, [streaming]);
  useEffect(() => { waitingBgRef.current = waitingBgResponse; }, [waitingBgResponse]);
  useEffect(() => {
    if (!waitingBgResponse || !activeSession?.id) return;
    const sid = activeSession.id;
    setMessagesPreservingViewport((prev) => reconcileMessagesForActiveStreaming(prev, {
      sessionId: sid,
      executionId: currentExecutionIdRef.current,
      partialContent: bgPartialContentRef.current || streamBufRef.current || "분석 중...",
    }));
  }, [activeSession?.id, setMessagesPreservingViewport, waitingBgResponse]);

  // ── H-3: sendMessage useCallback 안정화용 ref ──
  const activeSessionObjRef = useRef(activeSession);
  const modelRef = useRef(model);
  const modelSaveQueue = useRef(new ChatModelSaveQueue());
  const [, refreshModelSave] = useState(0);
  const modelSaveState = activeSession ? modelSaveQueue.current.get(activeSession.id) : undefined;
  const saveSelectedModel = (newModel: string) => {
    const session = activeSessionObjRef.current;
    modelRef.current = newModel;
    setModel(newModel);
    if (!session) return;
    const update = (item: ChatSession) => item.id === session.id ? { ...item, current_model: newModel } : item;
    activeSessionObjRef.current = update(session);
    setActiveSession((prev) => prev ? update(prev) : prev);
    setSessions((prev) => prev.map(update));
    setSidebarSessionsByWorkspace((prev) => ({
      ...prev, [session.workspace_id]: (prev[session.workspace_id] || []).map(update),
    }));
    void modelSaveQueue.current.save(session.id, newModel, async (signal) => {
      const saved = await saveChatModelFenced<ChatSession>(session.id, newModel, signal, chatApi);
      if (modelSaveQueue.current.get(session.id)?.model !== newModel) return;
      const confirm = (item: ChatSession) => item.id === session.id
        ? { ...item, current_model: newModel, updated_at: saved.updated_at } : item;
      setActiveSession((prev) => prev ? confirm(prev) : prev);
      setSessions((prev) => prev.map(confirm));
      setSidebarSessionsByWorkspace((prev) => ({
        ...prev, [session.workspace_id]: (prev[session.workspace_id] || []).map(confirm),
      }));
    }, () => refreshModelSave((version) => version + 1));
  };
  const responseModeRef = useRef(responseMode);
  const roleKeyRef = useRef(roleKey);
  const activeWsRef = useRef(activeWs);
  const pendingPreviewFilesRef = useRef(pendingPreviewFiles);
  const replyToMessageRef = useRef(replyToMessage);
  const inputRef = useRef(input);
  const toolStatusRef = useRef(toolStatus);
  const screenSizeRef = useRef(screenSize);
  const uploadingRef = useRef(uploading);
  const queueCountRef = useRef(queueCount);
  useLayoutEffect(() => {
    activeSessionObjRef.current = activeSession;
    if (!activeSession) return;
    const pendingSelection = modelSaveQueue.current.get(activeSession.id);
    const desired = pendingSelection?.status !== "saved" ? pendingSelection?.model : undefined;
    const selected = desired || activeSession.current_model || DEFAULT_RUNTIME_MODEL;
    modelRef.current = normalizeModelIdForSelector(selected, modelAliasMap);
    setModel(modelRef.current);
    if (desired && activeSession.current_model !== desired) {
      setActiveSession((prev) => prev?.id === activeSession.id ? { ...prev, current_model: desired } : prev);
    }
    if (desired) {
      setSessions((prev) => prev.some((item) => item.id === activeSession.id && item.current_model !== desired)
        ? prev.map((item) => item.id === activeSession.id ? { ...item, current_model: desired } : item) : prev);
      setSidebarSessionsByWorkspace((prev) => {
        const items = prev[activeSession.workspace_id] || [];
        return items.some((item) => item.id === activeSession.id && item.current_model !== desired)
          ? { ...prev, [activeSession.workspace_id]: items.map((item) => item.id === activeSession.id ? { ...item, current_model: desired } : item) } : prev;
      });
    }
  }, [activeSession, modelAliasMap]);
  useEffect(() => { modelRef.current = model; }, [model]);
  useEffect(() => { responseModeRef.current = responseMode; }, [responseMode]);
  useEffect(() => { roleKeyRef.current = roleKey; }, [roleKey]);
  useEffect(() => { activeWsRef.current = activeWs; }, [activeWs]);
  useEffect(() => { pendingPreviewFilesRef.current = pendingPreviewFiles; }, [pendingPreviewFiles]);
  useEffect(() => { replyToMessageRef.current = replyToMessage; }, [replyToMessage]);
  useEffect(() => { inputRef.current = input; }, [input]);
  useEffect(() => { toolStatusRef.current = toolStatus; }, [toolStatus]);
  useEffect(() => { screenSizeRef.current = screenSize; }, [screenSize]);
  useEffect(() => {
    if (screenSize !== "mobile") {
      setShowMobileActions(false);
      setShowMobileControls(false);
    }
  }, [screenSize]);
  useEffect(() => { uploadingRef.current = uploading; }, [uploading]);
  useEffect(() => { queueCountRef.current = queueCount; }, [queueCount]);

  const recordPendingDirectiveSent = useCallback(async (content: string, sessionId: string) => {
    const pending = pendingDirectiveDraftRef.current;
    if (!pending || pending.sessionId !== sessionId) return;
    const finalContent = content.trim();
    if (!finalContent.includes(">>>DIRECTIVE_START") || !finalContent.includes(">>>DIRECTIVE_END")) {
      pendingDirectiveDraftRef.current = null;
      return;
    }

    // The message was accepted by the send endpoint. Clear first so retries cannot duplicate the audit event.
    pendingDirectiveDraftRef.current = null;
    try {
      let revision = pending.revision;
      const contentChanged = finalContent !== pending.insertedContent.trim();
      if (contentChanged) {
        const updated = await chatApi<{ current_revision: number }>(
          `/chat/directive-drafts/${encodeURIComponent(pending.draftId)}`,
          {
            method: "PATCH",
            body: JSON.stringify({
              content: finalContent,
              expected_revision: pending.revision,
            }),
          },
        );
        revision = updated.current_revision;
      }
      await chatApi(`/chat/directive-drafts/${encodeURIComponent(pending.draftId)}/events`, {
        method: "POST",
        body: JSON.stringify({
          action: "sent",
          metadata: {
            artifact_id: pending.artifactId,
            session_id: sessionId,
            revision,
            content_changed_after_insert: contentChanged,
          },
        }),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "전송 이력 저장 실패";
      setDirectiveDraftError(`메시지는 전송됐지만 지시 초안 전송 이력을 저장하지 못했습니다: ${message}`);
    }
  }, []);

  const cacheWorkspaceSessions = useCallback((workspaceId: string, nextSessions: ChatSession[]) => {
    setSidebarSessionsByWorkspace((prev) => ({
      ...prev,
      [workspaceId]: nextSessions,
    }));
  }, []);

  const patchCachedSession = useCallback((session: ChatSession) => {
    setSidebarSessionsByWorkspace((prev) => {
      const next = { ...prev };
      const workspaceId = session.workspace_id;
      const current = next[workspaceId] || [];
      next[workspaceId] = current.some((item) => item.id === session.id)
        ? current.map((item) => (item.id === session.id ? session : item))
        : [session, ...current];
      return next;
    });
  }, []);

  const removeCachedSession = useCallback((sessionId: string) => {
    setSidebarSessionsByWorkspace((prev) => {
      const next: Record<string, ChatSession[]> = {};
      for (const [workspaceId, workspaceSessions] of Object.entries(prev)) {
        next[workspaceId] = workspaceSessions.filter((session) => session.id !== sessionId);
      }
      return next;
    });
  }, []);

  const loadSidebarWorkspaceSessions = useCallback(async (workspaceId: string) => {
    setWorkspaceSessionLoading((prev) => ({ ...prev, [workspaceId]: true }));
    setWorkspaceSessionErrors((prev) => ({ ...prev, [workspaceId]: null }));
    try {
      const loaded = await chatApi<ChatSession[]>(`/chat/sessions?workspace_id=${workspaceId}`);
      cacheWorkspaceSessions(workspaceId, loaded);
      if (activeWsRef.current === workspaceId) setSessions(loaded);
      return loaded;
    } catch (err) {
      const detail = err instanceof Error ? err.message : "세션 목록 로드 실패";
      setWorkspaceSessionErrors((prev) => ({ ...prev, [workspaceId]: detail }));
      return null;
    } finally {
      setWorkspaceSessionLoading((prev) => ({ ...prev, [workspaceId]: false }));
    }
  }, [cacheWorkspaceSessions]);

  // 접힌 워크스페이스도 최초 세션 목록을 확보하여 승인 합계에 포함한다.
  const approvalWorkspaceLoads = useRef(new Set<string>());
  useEffect(() => {
    for (const workspace of workspaces) {
      if (sidebarSessionsByWorkspace[workspace.id] || approvalWorkspaceLoads.current.has(workspace.id)) continue;
      approvalWorkspaceLoads.current.add(workspace.id);
      void loadSidebarWorkspaceSessions(workspace.id);
    }
  }, [workspaces, sidebarSessionsByWorkspace, loadSidebarWorkspaceSessions]);

  const toggleSidebarWorkspace = useCallback((workspaceId: string) => {
    setExpandedWorkspaceIds((prev) => {
      const expanded = prev.includes(workspaceId);
      if (expanded && workspaceId !== activeWsRef.current) {
        return prev.filter((id) => id !== workspaceId);
      }
      if (expanded) return prev;
      return [...prev, workspaceId];
    });
    if (!sidebarSessionsByWorkspace[workspaceId]) {
      void loadSidebarWorkspaceSessions(workspaceId);
    }
  }, [loadSidebarWorkspaceSessions, sidebarSessionsByWorkspace]);

  const selectSidebarSession = useCallback((session: ChatSession) => {
    const workspaceId = session.workspace_id;
    if (typeof window !== "undefined") {
      localStorage.setItem("aads-chat-activeWs", workspaceId);
      localStorage.setItem(`aads-chat-activeSession-${workspaceId}`, session.id);
      window.history.replaceState(null, "", `#${session.id}`);
    }
    patchCachedSession(session);
    setExpandedWorkspaceIds((prev) => prev.includes(workspaceId) ? prev : [...prev, workspaceId]);
    if (activeWsRef.current !== workspaceId) {
      const cached = sidebarSessionsByWorkspace[workspaceId];
      if (cached) setSessions(cached);
      setActiveWs(workspaceId);
    }
    isInitialLoadRef.current = true;
    setActiveSession(session);
    if (session.role_key) setRoleKey(session.role_key);
    if (session.current_model) {
      modelRef.current = normalizeModelIdForSelector(modelSaveQueue.current.pendingModel(session.id) || session.current_model, modelAliasMap);
      setModel(modelRef.current);
    }
  }, [modelAliasMap, patchCachedSession, sidebarSessionsByWorkspace]);

  // Runner 응답 판별 — intent 또는 컨텐츠 패턴으로 소급 적용
  const isRunnerMsg = isRunnerChatMessage;

  // 시스템 메시지 목록 (로그 탭용)
  const systemMessages = messages.filter(
    (m) => m.intent === "auto_reaction" || m.intent === "pipeline_c" || isRunnerMsg(m) || (m.role === "user" && m.intent === "system_trigger")
  );
  // ── 로그 탭 unread 카운트 ──
  const prevSystemMsgCountRef = useRef(0);
  useEffect(() => {
    if (artifactTab === "log") setUnreadLogCount(0);
  }, [artifactTab]);
  useEffect(() => {
    const current = messages.filter(
      (m) => m.intent === "auto_reaction" || m.intent === "pipeline_c" || isRunnerMsg(m) || (m.role === "user" && m.intent === "system_trigger")
    ).length;
    if (current > prevSystemMsgCountRef.current && artifactTab !== "log") {
      setUnreadLogCount(n => n + (current - prevSystemMsgCountRef.current));
    }
    prevSystemMsgCountRef.current = current;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length]);

  // ── 타이머 ref 언마운트 정리 ──
  useEffect(() => {
    return () => {
      if (completionToastTimerRef.current) clearTimeout(completionToastTimerRef.current);
      if (yellowWarningTimerRef.current) clearTimeout(yellowWarningTimerRef.current);
      cancelVoiceAlerts();
    };
  }, []);

  const showChatStatusAlert = useCallback((
    kind: VoiceAlertKind,
    msg: string,
    options: { sessionId?: string | null; dedupeKey?: string | null } = {},
  ) => {
    const now = Date.now();
    const notificationSessionId = options.sessionId || activeSessionRef.current;
    const knownSessions = [
      ...(activeSessionObjRef.current ? [activeSessionObjRef.current] : []),
      ...sessions,
      ...Object.values(sidebarSessionsByWorkspace).flat(),
    ];
    const notificationSession = notificationSessionId
      ? knownSessions.find((session) => session.id === notificationSessionId)
      : activeSessionObjRef.current;
    const notificationWorkspace = (
      notificationSession
        ? workspaces.find((workspace) => workspace.id === notificationSession.workspace_id)
        : undefined
    ) || activeWsObj;
    const projectLabel = chatAlertProjectLabel(notificationWorkspace);
    const sessionTitle = compactAlertPart(
      notificationSession?.title || notificationSessionId?.slice(0, 8),
      "새 대화",
      56,
    );
    const notificationTitle = `${projectLabel} · ${sessionTitle}`;
    const displayMsg = `${notificationTitle}: ${msg}`;
    const voiceText = `${projectLabel} 프로젝트, ${sessionTitle} 대화, ${msg}`;
    const dedupeKey = `${kind}:${options.dedupeKey || notificationSessionId || ""}`;
    if (lastChatStatusAlertRef.current.key === dedupeKey && now - lastChatStatusAlertRef.current.at < 8000) return;
    lastChatStatusAlertRef.current = { key: dedupeKey, at: now };
    if (now - lastToastTimeRef.current < 3000) return;
    lastToastTimeRef.current = now;
    setCompletionToast(displayMsg);
    setCompletionToastKind(kind);
    showLocalChatNotification({
      kind,
      title: notificationTitle,
      body: msg,
      targetUrl: notificationSessionId ? `/chat#${encodeURIComponent(notificationSessionId)}` : undefined,
      data: {
        project: projectLabel,
        session_id: notificationSessionId,
        session_title: sessionTitle,
      },
    });
    speakChatAlert(kind, { text: voiceText, dedupeKey, enabled: voiceAlertsEnabled });
    if (completionToastTimerRef.current) clearTimeout(completionToastTimerRef.current);
    completionToastTimerRef.current = setTimeout(() => setCompletionToast(null), 3000);
  }, [activeWsObj, sessions, sidebarSessionsByWorkspace, voiceAlertsEnabled, workspaces]);

  const showCompletionToast = useCallback((msg: string, sessionId?: string | null) => {
    showChatStatusAlert("completed", msg, { sessionId, dedupeKey: msg });
  }, [showChatStatusAlert]);

  // 승인 요청이 새로 걸리면 한 번 알린다 — 화면을 안 보고 있어도 안다.
  useEffect(() => {
    for (const a of approvals) {
      if (approvalAlertedRef.current.has(a.id)) continue;
      approvalAlertedRef.current.add(a.id);
      showChatStatusAlert("interrupted", `승인 대기 — ${a.tool} 실행이 막혀 있습니다`, {
        dedupeKey: `approval:${a.id}`,
      });
    }
  }, [approvals, showChatStatusAlert]);

  const showCompletionToastOnce = useCallback(function showCompletionToastOnce(
    aiMsgId?: string | null,
    sessionId?: string | null,
    executionId?: string | null,
    completionToken?: string | null,
    finalMessage?: ChatMessage | null,
  ) {
    if (!aiMsgId) return;
    if (!shouldEmitCompletionAlertForMessage(finalMessage)) return;
    const key = completionAlertKey(aiMsgId, sessionId, executionId, completionToken);
    if (key && completionAlertKeysRef.current.has(key)) return;
    if (lastToastedAiIdRef.current === aiMsgId) return;
    if (key) {
      completionAlertKeysRef.current.add(key);
      if (completionAlertKeysRef.current.size > COMPLETION_ALERT_DEDUPE_MAX) {
        const [oldest] = completionAlertKeysRef.current;
        if (oldest) completionAlertKeysRef.current.delete(oldest);
      }
    }
    if (sessionId && completionToken) {
      ackedCompletionTokenBySessionRef.current.set(sessionId, completionToken);
      savePersistedCompletionAck(sessionId, completionToken);
    }
    if (sessionId && executionId) markExecutionSettled(sessionId, executionId);
    lastToastedAiIdRef.current = aiMsgId;
    showChatStatusAlert("completed", "응답이 완료되었습니다.", {
      sessionId,
      dedupeKey: key || aiMsgId,
    });
  }, [completionAlertKey, markExecutionSettled, showChatStatusAlert]);

  const showInterruptionAlertOnce = useCallback((aiMsgId?: string | null, sessionId?: string | null, message?: string) => {
    if (!aiMsgId) return;
    if (lastInterruptedAiIdRef.current === aiMsgId) return;
    lastInterruptedAiIdRef.current = aiMsgId;
    showChatStatusAlert("interrupted", message || "응답 연결을 확인 중입니다. 완료되면 같은 버블에 이어 표시됩니다.", {
      sessionId,
      dedupeKey: aiMsgId,
    });
  }, [showChatStatusAlert]);

  useEffect(() => {
    const status = getBrowserPushPermission();
    setPushStatus(status);
    if (status === "granted") {
      registerOhvisPushNotifications({ requestPermission: false })
        .then(setPushStatus)
        .catch(() => setPushStatus("error"));
    }
  }, []);

  useEffect(() => {
    const syncVoiceAlertState = () => {
      setVoiceAlertsSupported(isVoiceAlertSupported());
      setVoiceAlertsEnabledState(getVoiceAlertsEnabled());
    };
    syncVoiceAlertState();

    if (typeof window === "undefined") return;
    window.addEventListener("storage", syncVoiceAlertState);
    const speech = window.speechSynthesis;
    if (speech) {
      speech.addEventListener?.("voiceschanged", syncVoiceAlertState);
      const voiceReadyTimer = window.setTimeout(syncVoiceAlertState, 500);
      return () => {
        window.removeEventListener("storage", syncVoiceAlertState);
        speech.removeEventListener?.("voiceschanged", syncVoiceAlertState);
        window.clearTimeout(voiceReadyTimer);
      };
    }
    return () => window.removeEventListener("storage", syncVoiceAlertState);
  }, []);

  const enablePushNotifications = useCallback(() => {
    registerOhvisPushNotifications({ requestPermission: true, sendTest: true })
      .then(setPushStatus)
      .catch(() => setPushStatus("error"));
  }, []);

  const toggleVoiceAlerts = useCallback(() => {
    if (!voiceAlertsSupported) {
      setCompletionToast("이 브라우저는 음성 안내를 지원하지 않습니다.");
      setCompletionToastKind("interrupted");
      if (completionToastTimerRef.current) clearTimeout(completionToastTimerRef.current);
      completionToastTimerRef.current = setTimeout(() => setCompletionToast(null), 3000);
      return;
    }
    setVoiceAlertsEnabledState((prev) => {
      const next = !prev;
      setVoiceAlertsEnabled(next);
      if (next) {
        warmUpVoiceAlerts();
        speakChatAlert("completed", { text: "음성 안내가 켜졌습니다.", dedupeKey: "voice-enabled", enabled: true });
      } else {
        cancelVoiceAlerts();
      }
      setCompletionToast(next ? "음성 안내가 켜졌습니다." : "음성 안내가 꺼졌습니다.");
      setCompletionToastKind("completed");
      if (completionToastTimerRef.current) clearTimeout(completionToastTimerRef.current);
      completionToastTimerRef.current = setTimeout(() => setCompletionToast(null), 3000);
      return next;
    });
  }, [voiceAlertsSupported]);

  // ── Init theme ──
  useEffect(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem("aads-chat-theme") : null;
    if (saved === "dark" || saved === "light") {
      setTheme(saved);
    } else if (typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: light)").matches) {
      setTheme("light");
    }
  }, []);

  // ── API 키 상태 조회 (5분 간격) ──
  const fetchKeyStatus = useCallback(async () => {
    try {
      const BASE = process.env.NEXT_PUBLIC_API_URL || "https://aads.newtalk.kr/api/v1";
      const res = await fetch(`${BASE}/health/api-keys`);
      if (!res.ok) return;
      const data = await res.json();
      const lt = data?.anthropic?.litellm;
      const cli = data?.anthropic?.cli;
      if (lt || cli) {
        setApiKeyInfo({
          litellm: lt?.prefix,
          type: lt?.type || cli?.type,
          label: cli?.label || lt?.label,
          cliLabel: cli?.label,
          keyName: data?.anthropic?.db_keys?.find((key: AuthKeyStatus) => key?.is_current)?.key_name,
          slot: cli?.account,
          relayStatus: cli?.status,
          relayTokenAvailable: cli?.token_available,
          keys: data?.anthropic?.db_keys || [],
        });
      }
    } catch {}
  }, []);

  useEffect(() => {
    fetchKeyStatus();
    const iv = setInterval(fetchKeyStatus, 300_000);
    return () => clearInterval(iv);
  }, [fetchKeyStatus]);

  // ── 버전 체크: 스트리밍 상태 동기화 ──
  useEffect(() => {
    setVersionStreaming(streaming);
  }, [streaming, setVersionStreaming]);

  // ── Ctrl+V 클립보드 파일 붙여넣기 (이미지 포함 모든 파일) ──
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedFiles: File[] = [];
      for (const item of items) {
        if (item.kind === "file") {
          const file = item.getAsFile();
          if (file) pastedFiles.push(file);
        }
      }
      if (pastedFiles.length > 0) {
        handleFiles(pastedFiles);
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWs]);

  // ── Responsive ──
  useEffect(() => {
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    function check() {
      const w = window.innerWidth;
      const size: ScreenSize = panelMode ? "mobile" : w >= 1280 ? "desktop" : w >= 768 ? "tablet" : "mobile";
      setScreenSize(size);
      if (size === "mobile") { setLeftOpen(false); setArtifactMode("hidden"); }
      else if (size === "tablet") { setLeftOpen(false); }
      else { setLeftOpen(true); }
    }
    function debouncedCheck() {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(check, 300);
    }
    check();
    window.addEventListener("resize", debouncedCheck);
    return () => { window.removeEventListener("resize", debouncedCheck); if (debounceTimer) clearTimeout(debounceTimer); };
  }, [panelMode]);

  useEffect(() => {
    const el = composerContainerRef.current;
    if (!el) return;

    const update = () => {
      const width = Math.round(el.getBoundingClientRect().width || 0);
      setComposerWidthPx((prev) => (Math.abs(prev - width) >= 4 ? width : prev));
    };

    update();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }

    const observer = new ResizeObserver((entries) => {
      const width = Math.round(entries[0]?.contentRect.width || 0);
      setComposerWidthPx((prev) => (Math.abs(prev - width) >= 4 ? width : prev));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // ── Load workspaces (restore last active from localStorage) ──
  useEffect(() => {
    // 워크스페이스 응답을 기다리지 않고 메시지를 먼저 건다. 위 주석 참고.
    startMessagePrefetch();
    chatApi<Workspace[]>("/chat/workspaces")
      .then(async (ws) => {
        setWorkspaces(ws);
        if (ws.length === 0) return;

        // 1. URL hash에서 세션 ID 추출
        const hashSid = typeof window !== "undefined" && window.location.hash
          ? chatHashSessionId(window.location.hash)
          : null;

        // 2. hash 세션이 있으면 해당 세션의 워크스페이스를 먼저 확인
        if (hashSid) {
          try {
            const session = await chatApi<ChatSession>(`/chat/sessions/${hashSid}`);
            if (session && session.workspace_id) {
              const wsMatch = ws.find((w) => w.id === session.workspace_id);
              if (wsMatch) {
                setActiveWs(wsMatch.id);
                return;
              }
            }
          } catch {
            // 세션이 삭제된 경우 무시하고 fallback
          }
        }

        // 3. hash 세션 없으면 기존 localStorage 복원
        const savedWs = localStorage.getItem("aads-chat-activeWs");
        const match = savedWs && ws.find((w) => w.id === savedWs);
        setActiveWs(match ? match.id : ws[0].id);
      })
      .catch((err) => {
        console.error("워크스페이스 로드 실패:", err);
        const detail = err?.status ? `(${err.status})` : "(네트워크 오류)";
        setYellowWarning(`워크스페이스 목록 로드 실패 ${detail}`);
        if (yellowWarningTimerRef.current) clearTimeout(yellowWarningTimerRef.current);
        yellowWarningTimerRef.current = setTimeout(() => setYellowWarning(null), 5000);
      });
  }, []);

  useEffect(() => {
    if (!activeWs) {
      setRoleOptions(DEFAULT_ROLE_OPTIONS);
      return;
    }

    let cancelled = false;
    const BASE = process.env.NEXT_PUBLIC_API_URL || "https://aads.newtalk.kr/api/v1";

    fetch(`${BASE}/chat/workspaces/${activeWs}/roles`, {
      credentials: "include",
      headers: authHdrs(),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { roles?: Array<{ value?: string; role?: string; label?: string }> } | null) => {
        if (cancelled) return;
        const nextRoleOptions = (data?.roles || [])
          .map((role) => {
            const id = String(role.value || role.role || "").trim();
            const label = String(role.label || id).trim();
            return id ? { id, label } : null;
          })
          .filter(Boolean) as Array<{ id: string; label: string }>;
        setRoleOptions(nextRoleOptions.length > 0 ? nextRoleOptions : DEFAULT_ROLE_OPTIONS);
      })
      .catch(() => {
        if (!cancelled) {
          setRoleOptions(DEFAULT_ROLE_OPTIONS);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeWs]);

  // ── Load sessions on workspace change (restore last session from localStorage) ──
  useEffect(() => {
    if (!activeWs) return;
    let cancelled = false;
    const isCurrent = () => !cancelled && activeWsRef.current === activeWs;
    localStorage.setItem("aads-chat-activeWs", activeWs);
    // BUG-2 FIX: 초기 로드 시에는 세션/메시지 초기화 생략 (새로고침 시 세션 유지)
    const isInitial = initialWsLoadRef.current;
    if (isInitial) {
      initialWsLoadRef.current = false;
    } else {
      // 실제 워크스페이스 전환 시에만 이전 세션 해제 — 프로젝트 컨텍스트 분리
      isInitialLoadRef.current = true;
      setActiveSession(null);
      setMessages([]);
    }
    chatApi<ChatSession[]>(`/chat/sessions?workspace_id=${activeWs}`)
      .then(async (loaded) => {
        if (!isCurrent()) return;
        setSessions(loaded);
        cacheWorkspaceSessions(activeWs, loaded);
        setExpandedWorkspaceIds((prev) => prev.includes(activeWs) ? prev : [...prev, activeWs]);
        if (loaded.length === 0) {
          setActiveSession(null);
          setMessages([]);
          return;
        }
        // localStorage에 저장된 세션 복원 시도
        const hashSid = typeof window !== "undefined" && window.location.hash ? chatHashSessionId(window.location.hash) : null;
        const lsSid = localStorage.getItem(`aads-chat-activeSession-${activeWs}`);
        const savedSid = hashSid || lsSid;
        const match = savedSid ? loaded.find((s) => s.id === savedSid) : null;
        // BUG-REFRESH FIX: 목록에 없으면 직접 API로 조회 시도
        if (savedSid && !match) {
          try {
            const directSession = await chatApi<ChatSession>(`/chat/sessions/${savedSid}`);
            if (!isCurrent()) return;
            if (directSession && directSession.workspace_id === activeWs) {
              loaded.unshift(directSession);
              setSessions([directSession, ...loaded.filter(s => s.id !== directSession.id)]);
              cacheWorkspaceSessions(activeWs, [directSession, ...loaded.filter(s => s.id !== directSession.id)]);
              setActiveSession(directSession);
              return;
            }
          } catch {
            // 세션이 삭제된 경우 무시하고 fallback
          }
        }
        if (!isCurrent()) return;
        // An explicit hash for another workspace must never fall back to this list.
        if (hashSid && !match) return;
        // BUG-2 FIX: updated_at 기준 정렬 후 최신 세션 선택
        const sorted = [...loaded].sort((a, b) =>
          new Date(b.updated_at || b.created_at).getTime() - new Date(a.updated_at || a.created_at).getTime()
        );
        const chosen = match || sorted[0];
        setActiveSession(chosen);
      })
      .catch((err) => {
        if (!isCurrent()) return;
        console.error("세션 목록 로드 실패:", err);
        const detail = err?.status ? `(${err.status})` : "(네트워크 오류)";
        setYellowWarning(`세션 목록 로드 실패 ${detail}`);
        if (yellowWarningTimerRef.current) clearTimeout(yellowWarningTimerRef.current);
        yellowWarningTimerRef.current = setTimeout(() => setYellowWarning(null), 5000);
      });
    return () => { cancelled = true; };
  }, [activeWs, cacheWorkspaceSessions, setMessages]);

  // ── Load messages & artifacts on session change ──
  useEffect(() => {
    // BUG-REFRESH FIX: 초기 마운트 시 activeSession이 null이면 hash 클리어 없이 리턴
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      if (!activeSession) return;
    }
    // 먼저 이전 세션ID 저장 (ref 업데이트 전에 읽어야 함)
    const prevSid = activeSessionRef.current;
    const nextSid = activeSession?.id || null;
    const isSessionIdChange = prevSid !== nextSid;
    activeSessionRef.current = nextSid;
    // 세션 ID를 localStorage에 저장 (페이지 새로고침 시 복원용)
    if (activeSession?.id && activeWs) {
      localStorage.setItem(`aads-chat-activeSession-${activeWs}`, activeSession.id);
      if (typeof window !== "undefined") {
        const currentHash = chatHashSessionId(window.location.hash);
        if (currentHash !== activeSession.id) {
          window.history.replaceState(null, "", `#${activeSession.id}`);
        }
      }
    }
    // 세션 ID가 실제로 바뀔 때만 진행 중인 스트리밍 중단
    // activeSession 객체의 current_execution_id/model/role 갱신만으로 버블이 사라지는 것을 방지
    if (streaming && isSessionIdChange) {
      // 생성 중이던 세션 기록 — 돌아올 때 빠른 폴링으로 응답 감지
      if (prevSid) pendingResponseSessions.current.add(prevSid);
      sessionSwitchRef.current = true;
      streamingSessionRef.current = null;
      abortCtrl.current?.abort();
      executionAttachAbortRef.current?.abort();
      setStreaming(false);
      setStreamBuf("");
      setToolStatus(null);
      setYellowWarning(null);
      setToolTurnInfo(null);
      msgQueueRef.current = [];
      setQueueCount(0);
    }
    if (isSessionIdChange) {
      documentPreviewRequestRef.current += 1;
      documentPreviewAbortRef.current?.abort();
      documentPreviewAbortRef.current = null;
      // Every session opens with the compact 420px artifact view. Do not carry
      // an expanded or collapsed panel over from the previously viewed session.
      setArtifactMode("full");
      setArtifactTab("agenda");
      // 세션 전환 시 edit state 초기화
      setEditingMsgId(null);
      setEditText("");
      // FIX: 세션 전환 시 즉시 초기화 (이전 세션 메시지/버블 flash 방지)
      setMessages([]);
      setNextCursor(null);
      // 이전 세션의 pending 상태 제거 — 다른 세션에 '응답중' 버블 잔류 방지
      if (activeSessionRef.current) {
        pendingResponseSessions.current.delete(activeSessionRef.current);
      }
      setMessagesLoading(true);
      if (waitingBgTimeoutRef.current) { clearTimeout(waitingBgTimeoutRef.current); waitingBgTimeoutRef.current = null; }
      // A-3: 세션 전환 시 모든 타이머 정리
      if (completionToastTimerRef.current) { clearTimeout(completionToastTimerRef.current); completionToastTimerRef.current = null; }
      if (yellowWarningTimerRef.current) { clearTimeout(yellowWarningTimerRef.current); yellowWarningTimerRef.current = null; }
      setCompletionToast(null);
      setWaitingBgResponse(false); setBgPartialContent(""); bgPartialContentRef.current = "";
      setStreamBuf("");
      setToolStatus(null);
      const advertised = advertisedRuntimeCapabilitiesRef.current.get(nextSid || "") || [];
      chatRuntimeRef.current.openSession(nextSid, captureChatRuntimeFeatures({
        runtimeV2: runtimeFeatureDefaultsRef.current.runtimeV2,
        protocolV2: process.env.NEXT_PUBLIC_CHAT_PROTOCOL_V2 === "1",
        advertised,
      }));
      lastKnownMsgIdRef.current = null;
      lastKnownMessageRevisionRef.current = null;
      lastToastedAiIdRef.current = "";
      lastInterruptedAiIdRef.current = "";
    } else {
      setMessagesLoading(true);
    }
    currentExecutionIdRef.current = activeSession?.current_execution_id || null;
    setSelectedArtifactIdx(0);
    if (!activeSession) {
      setArtifacts([]); setSessionCost(null); setSessionTurns(null); setBriefing(null);
      setArtifactListTruncated(false);
      if (typeof window !== "undefined" && window.location.hash) {
        window.history.replaceState(null, "", window.location.pathname);
      }
      return;
    }
    // 백그라운드 생성 중이던 세션이면 빠른 폴링 시작
    const isPending = pendingResponseSessions.current.has(activeSession.id);
    // FIX: streaming-status API 확인 전까지 false 유지 (엉뚱한 세션에 버블 표시 방지)
    // isPending이어도 API로 재확인 후 설정
    // 세션 진입 시: streaming-status를 먼저 확인 → 결과에 따라 messages fetch
    // (병렬 실행하면 race condition으로 빈 화면 발생하므로 순차 실행)
    const fetchSid = activeSession.id;
    // BUG-1 FIX: cancelled 클로저로 race condition 방지 (activeSessionRef 대신)
    let cancelled = false;
    const loadMessages = (filterPlaceholder: boolean) =>
      (takeMessagePrefetch(fetchSid) ??
        chatApi<{ messages: ChatMessage[]; next_cursor: string | null; has_more: boolean }>(
          `/chat/messages?session_id=${fetchSid}&limit=120&include_streaming=true&fields=render`
        ))
        .then((result) => {
          const msgs = result.messages;
          if (cancelled) return msgs;
          setHasMoreMessages(result.has_more);
          setNextCursor(result.next_cursor);
          const processed = surfaceDbSavedStreamingPlaceholders(msgs, {
            keepEmpty: !filterPlaceholder,
            fallbackContent: bgPartialContentRef.current || bgPartialContent,
            executionId: currentExecutionIdRef.current,
          });
          {
            const finalMsgs = processed.length > 0 ? processed : msgs;
            // 새로고침·재연결 뒤에도 진행 상황이 보이게 한다.
            restoreToolLogsFromServer(finalMsgs);
            setMessagesPreservingViewport((prev) => (
              prev.length > 0
                ? mergeServerMessagesPreservingLocal(prev, finalMsgs)
                : mergeServerMessagesPreservingLocal([], finalMsgs)
            ));
            // 2번: rate_limited 메시지가 있으면 자동 폴링 활성화 (CEO 수동 재전송 불필요)
            if (processed.some(m => m.intent === "rate_limited") && !waitingBgRef.current) {
              rateLimitedPollRef.current = true;
              setWaitingBgResponse(true);
              if (waitingBgTimeoutRef.current) clearTimeout(waitingBgTimeoutRef.current);
              waitingBgTimeoutRef.current = setTimeout(() => { rateLimitedPollRef.current = false; setWaitingBgResponse(false); setBgPartialContent(""); }, 300000);
            }
          }
          setMessagesLoading(false);
          return processed;
        })
        .catch((err) => {
          console.error("메시지 로드 실패:", err);
          const detail = err?.status ? `(${err.status})` : "(네트워크 오류)";
          setMessagesLoading(false);
          setYellowWarning(`메시지 로드 실패 ${detail}`);
          if (yellowWarningTimerRef.current) clearTimeout(yellowWarningTimerRef.current);
          yellowWarningTimerRef.current = setTimeout(() => setYellowWarning(null), 5000);
          return [] as ChatMessage[];
        });

    chatApi<StreamingStatusPayload>(
      streamingStatusPathFor(fetchSid)
    ).then(async (status) => {
      if (cancelled) return;
      observeStreamingStatusRuntime(fetchSid, status);
      const initialStatusExecutionId = status.execution_id || activeSession.current_execution_id || null;
      const initialStatusSettled = isExecutionSettled(fetchSid, initialStatusExecutionId);
      if (isCompletionStatusReadyForUi(status)) markExecutionSettled(fetchSid, initialStatusExecutionId);
      currentExecutionIdRef.current = initialStatusSettled ? null : initialStatusExecutionId;
      if (status.is_streaming && !initialStatusSettled) {
        streamingSessionRef.current = fetchSid;
        setStreaming(true);
        setWaitingBgResponse(true);
        pendingResponseSessions.current.add(fetchSid);
        // [PATCH-A] partial_content/tool_count/last_tool 즉시 화면 표시 (재진입 빈 버블 방지)
        if (status.partial_content) {
          setBgPartialContent(status.partial_content);
          setStreamBuf(status.partial_content);
        }
        if (status.tool_count && status.last_tool) {
          setToolStatus(`도구실행중 (${status.last_tool}, ${status.tool_count}회)`);
        } else if (status.stream_status && status.stream_status !== "completed") {
          setToolStatus(normalizedStreamStatusLabel(status));
        }
        if (waitingBgTimeoutRef.current) clearTimeout(waitingBgTimeoutRef.current);
        waitingBgTimeoutRef.current = null; // 서버가 is_streaming=true이면 UI 진행 상태는 status 폴링으로만 종료
        // 스트리밍 중 → placeholder 포함하여 메시지 로드
        await loadMessages(false);
        // [PATCH-C] BUG #4: streaming-status가 execution_id=null 반환 시 activeSession.current_execution_id 폴백
        // 백엔드 in-memory _streaming_state에 execution_id가 누락된 경우 (state↔_active_bg_tasks 비일관성)
        const _exec_id_for_attach = initialStatusSettled ? null : (status.execution_id || activeSession?.current_execution_id || null);
        setMessagesPreservingViewport((prev) => reconcileMessagesForActiveStreaming(prev, {
          sessionId: fetchSid,
          executionId: _exec_id_for_attach,
          partialContent: status.partial_content || bgPartialContentRef.current,
          toolCount: status.tool_count,
          lastTool: status.last_tool,
        }));
        if (_exec_id_for_attach && (status.last_event_id || status.partial_content)) {
          attachExecutionReplay(fetchSid, _exec_id_for_attach, false);
        }
      } else if (status.just_completed) {
        if (!isCompletionStatusReadyForUi(status)) {
          streamingSessionRef.current = fetchSid;
          setStreaming(true);
          setToolStatus(normalizedStreamStatusLabel(status, "생성중"));
          setWaitingBgResponse(true);
          pendingResponseSessions.current.add(fetchSid);
          setMessagesPreservingViewport((prev) => reconcileMessagesForActiveStreaming(prev, {
            sessionId: fetchSid,
            executionId: status.execution_id || activeSession?.current_execution_id || null,
            partialContent: status.partial_content || bgPartialContentRef.current || streamBufRef.current,
            toolCount: status.tool_count,
            lastTool: status.last_tool,
          }));
          requestServerFinalization(fetchSid, [0, 1000, 2500, 5000]);
          await loadMessages(false);
          return;
        }
        // 방금 완료 → placeholder 제외하고 메시지 로드
        pendingResponseSessions.current.delete(fetchSid);
        const msgs = await loadMessages(true);
        // 완료 직후인데 최종 응답이 아직 DB에 없을 수 있음 → 빠른 폴링 + 1.5초 후 재시도
        if (msgs && msgs.length > 0 && msgs[msgs.length - 1].role === "user") {
          setWaitingBgResponse(true); // 빠른 폴링(1초) 활성화하여 최종 응답 캐치
          void mergeLatestAssistantFromServer(fetchSid);
          setTimeout(() => {
            if (cancelled) return;
            loadMessages(true).then((retryMsgs) => {
              if (retryMsgs && retryMsgs.length > 0 && retryMsgs[retryMsgs.length - 1].role === "assistant") {
                markCompletionSeen(fetchSid, status);
                markExecutionSettled(fetchSid, initialStatusExecutionId);
                setWaitingBgResponse(false); setBgPartialContent("");
                // B1-FIX: 폴링 완료 감지 시 streaming 인디케이터 + sessionRef 즉시 해제 (30s 타이머 오버라이드 방지)
                if (streamingSessionRef.current === fetchSid) { streamingSessionRef.current = null; setStreaming(false); setStreamBuf(""); }
              }
              // 여전히 없으면 폴링이 계속 잡아줌 (60초 타임아웃)
            });
          }, 1500);
          if (waitingBgTimeoutRef.current) clearTimeout(waitingBgTimeoutRef.current);
          waitingBgTimeoutRef.current = setTimeout(() => { setWaitingBgResponse(false); setBgPartialContent(""); }, 60000);
        } else {
          markCompletionSeen(fetchSid, status);
          markExecutionSettled(fetchSid, initialStatusExecutionId);
          setWaitingBgResponse(false); setBgPartialContent("");
          // B1-FIX: 즉시 완료 경로에서도 streaming 해제
          if (streamingSessionRef.current === fetchSid) { streamingSessionRef.current = null; setStreaming(false); setStreamBuf(""); }
        }
      } else {
        // 스트리밍 아님 → 일반 로드
        const msgs = await loadMessages(true);
        // pending 세션이었는데 assistant 응답이 없으면 → 재시도 (placeholder 삭제~응답 저장 gap)
        if (isPending && msgs && msgs.length > 0 && msgs[msgs.length - 1].role === "user") {
          setWaitingBgResponse(true);
          void mergeLatestAssistantFromServer(fetchSid);
          void requestResumeOnce(fetchSid, { cooldownMs: 5000 });
          setTimeout(() => {
            if (cancelled) return;
            loadMessages(true).then((retryMsgs) => {
              if (retryMsgs && retryMsgs.length > 0 && retryMsgs[retryMsgs.length - 1].role === "assistant") {
                setWaitingBgResponse(false); setBgPartialContent("");
                pendingResponseSessions.current.delete(fetchSid);
              }
            });
          }, 2000);
        } else if (isPending) {
          pendingResponseSessions.current.delete(fetchSid);
        }
        // 서버 재시작으로 인한 미완료 대화 감지: 마지막 메시지가 user이고 10분 이내
        if (!isPending && msgs && msgs.length > 0 && msgs[msgs.length - 1].role === "user") {
          const lastMsg = msgs[msgs.length - 1];
          const msgAge = Date.now() - new Date(lastMsg.created_at || Date.now()).getTime();
          if (msgAge < 10 * 60 * 1000) {
            setToolStatus("응답 작성 중...");
            setWaitingBgResponse(true);
            pendingResponseSessions.current.add(fetchSid);
            void requestResumeOnce(fetchSid, { cooldownMs: 5000 });
            // 서버 백그라운드 auto_resume이 처리 중일 수 있으므로 폴링으로 응답 대기
            setTimeout(() => {
              if (cancelled) return;
              setToolStatus(null);
              loadMessages(true).then((retryMsgs) => {
                if (retryMsgs && retryMsgs.length > 0 && retryMsgs[retryMsgs.length - 1].role === "assistant") {
                  setWaitingBgResponse(false); setBgPartialContent("");
                  pendingResponseSessions.current.delete(fetchSid);
                }
                // 여전히 user가 마지막이면 폴링이 계속 잡아줌
              });
            }, 5000);
            if (waitingBgTimeoutRef.current) clearTimeout(waitingBgTimeoutRef.current);
            waitingBgTimeoutRef.current = setTimeout(() => {
              setWaitingBgResponse(false); setBgPartialContent("");
              pendingResponseSessions.current.delete(fetchSid);
            }, 120000);
          }
        }
      }
    }).catch(() => {
      // streaming-status API 실패 시 폴백: 일반 메시지 로드
      loadMessages(isPending ? false : true);
    });
    fetchSessionArtifactSnapshot(fetchSid)
      .then((snapshot) => {
        if (cancelled) return;
        setArtifactListTruncated(snapshot.truncated);
        setArtifacts(snapshot.items);
      })
      .catch(() => {
        if (cancelled) return;
        setArtifactListTruncated(false);
        setArtifacts([]);
      });
    // Sync model from session (세션별 분리: current_model 있으면 사용, 없으면 기본 모델)
    {
      const sessionModel = normalizeModelIdForSelector(modelSaveQueue.current.pendingModel(activeSession.id) || activeSession.current_model || DEFAULT_RUNTIME_MODEL, modelAliasMap);
      modelRef.current = sessionModel;
      setModel(sessionModel);
    }
    {
      const sessionRole = activeSession.role_key || getWorkspaceDefaultRole(activeWsObj);
      setRoleKey(sessionRole);
      if (activeWs) localStorage.setItem(`aads-chat-role-${activeWs}`, sessionRole);
    }
    // AADS-190: 세션 전환 시 누적비용 즉시 표시
    const ct = activeSession.cost_total;
    if (ct && Number(ct) > 0) {
      setSessionCost(`$${Number(ct).toFixed(2)}`);
      setSessionTurns(activeSession.message_count || null);
    } else {
      setSessionCost(null);
      setSessionTurns(null);
    }
    // 프로액티브 브리핑: 세션 진입 시 1회만 표시
    const sid = activeSession.id;
    const shownKey = `briefing_${sid}`;
    if (!briefingShownRef.current.has(sid) && !sessionStorage.getItem(shownKey)) {
      chatApi<{ has_briefing: boolean; briefing_message: string; scope?: string }>(`/briefing?session_id=${sid}`)
        .then((res) => {
          if (res.has_briefing && res.briefing_message) {
            setBriefing({ message: res.briefing_message, collapsed: false, scope: res.scope });
            briefingShownRef.current.add(sid);
            sessionStorage.setItem(shownKey, "1");
          } else {
            setBriefing(null);
          }
        })
        .catch(() => setBriefing(null));
    } else {
      setBriefing(null);
    }
    // BUG-1 FIX: cleanup — 세션 전환 시 이전 fetch 응답 폐기
    return () => { cancelled = true; };
  }, [activeSession?.id, isExecutionSettled, markCompletionSeen, markExecutionSettled, setMessagesPreservingViewport, streamingStatusPathFor]);

  useEffect(() => {
    const sid = activeSession?.id;
    if (!sid) {
      todos.reset();
      return;
    }
    refreshTodos(sid);
    const intervalMs = streaming || waitingBgResponse ? 4000 : 30000;
    const timer = window.setInterval(() => refreshTodos(sid), intervalMs);
    return () => window.clearInterval(timer);
  }, [activeSession?.id, refreshTodos, streaming, waitingBgResponse, todos.reset]);

  // ── 안전장치: 메시지가 빈 배열로 렌더링될 때 500ms 후 자동 재시도 ──
  useEffect(() => {
    if (!activeSession?.id || messages.length > 0) return;
    const sid = activeSession.id;
    const timer = setTimeout(() => {
      if (activeSessionRef.current !== sid) return;
      // 3초 안에 같은 요청을 이미 받았으면 건너뛴다. 이 안전망은 messages 가
      // 비어 보일 때 도는데, 최초 로드가 방금 같은 393KB 를 받아온 경우가 있다.
      chatApiThrottled<{ messages: ChatMessage[]; has_more: boolean; next_cursor: string | null }>(
        `/chat/messages?session_id=${sid}&limit=120&include_streaming=true&fields=render`, 3000)
        .then((result) => result?.messages ?? [])
        .then((msgs) => {
          if (activeSessionRef.current !== sid) return;
          if (msgs.length > 0) {
            const processed = surfaceDbSavedStreamingPlaceholders(msgs, { keepEmpty: true });
            setMessagesPreservingViewport((prev) => mergeServerMessagesPreservingLocal(prev, processed));
          }
        })
        .catch(() => {});
    }, 500);
    return () => clearTimeout(timer);
  }, [activeSession?.id, messages.length, setMessagesPreservingViewport, streaming]);

  // 스크롤 이벤트로 near-bottom 감지. 과거 메시지는 버튼으로만 로드해 대형 세션의 scroll anchoring 루프를 막는다.
  const loadingOlderRef = useRef(false);
  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;
    const markUserScrollIntent = (direction?: "up" | "down") => {
      chatViewportController.markUserGesture(1_000, direction);
    };
    // 위로 향한 입력(휠·손가락 내림·키)은 보낸 직후의 하단 고정을 거리와 무관하게 즉시 끝낸다.
    const markWheelIntent = (event: WheelEvent) => {
      markUserScrollIntent(event.deltaY < 0 ? "up" : event.deltaY > 0 ? "down" : undefined);
    };
    let lastTouchY: number | null = null;
    const markTouchStartIntent = (event: TouchEvent) => {
      lastTouchY = event.touches[0]?.clientY ?? null;
      markUserScrollIntent();
    };
    const markTouchMoveIntent = (event: TouchEvent) => {
      const y = event.touches[0]?.clientY ?? null;
      // 손가락이 아래로 움직이면 화면은 위(과거 메시지)로 간다.
      const direction = y !== null && lastTouchY !== null && y !== lastTouchY
        ? (y > lastTouchY ? "up" : "down")
        : undefined;
      if (y !== null) lastTouchY = y;
      markUserScrollIntent(direction);
    };
    let scrollbarPointerActive = false;
    const markScrollbarPointerIntent = (event: PointerEvent) => {
      // 버블/이어쓰기 버튼 클릭은 스크롤 의도가 아니다. 실제 스크롤바를 누른 경우만
      // 복원 방어를 해제해 상태 전환 직후의 상단 점프를 놓치지 않게 한다.
      const rect = container.getBoundingClientRect();
      const nativeScrollbarWidth = Math.max(0, container.offsetWidth - container.clientWidth);
      const scrollbarHitWidth = Math.max(16, nativeScrollbarWidth + 4);
      if (event.clientX >= rect.right - scrollbarHitWidth) {
        scrollbarPointerActive = true;
        markUserScrollIntent();
      }
    };
    const markScrollbarPointerMove = () => {
      if (scrollbarPointerActive) markUserScrollIntent();
    };
    const releaseScrollbarPointer = () => { scrollbarPointerActive = false; };
    const markKeyboardScrollIntent = (event: KeyboardEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest("input, textarea, [contenteditable='true']")) return;
      if (["Home", "PageUp", "ArrowUp"].includes(event.key) || (event.key === " " && event.shiftKey)) {
        markUserScrollIntent("up");
      } else if (["End", "PageDown", "ArrowDown", " "].includes(event.key)) {
        markUserScrollIntent("down");
      }
    };
    const restoreIfUnexpectedTopReset = (source: "scroll" | "mutation") => {
      if (!isInitialLoadRef.current && chatViewportController.restoreUnexpectedTopReset()) {
        console.warn("[chat-scroll] unexpected top reset restored", {
          sessionId: activeSessionRef.current,
          source,
        });
        return true;
      }
      return false;
    };
    const handleScroll = () => {
      if (restoreIfUnexpectedTopReset("scroll")) return;
      chatViewportController.recordScroll(chatViewportController.hasActiveGesture);
    };
    let mutationAuditFrame = 0;
    // ResizeObserver delivers once per frame after layout and before paint.
    // Deferring the correction to the next animation frame painted one frame
    // with the reader's row displaced by the full height change (a late image
    // or an expanded report above the row flashed by hundreds of px).
    const resizeObserver = new ResizeObserver(() => {
      chatViewportController.correctContentResize();
    });
    const observedRows = new WeakSet<HTMLElement>();
    const observeMessageRows = () => {
      container.querySelectorAll<HTMLElement>("[data-message-id]").forEach((row) => {
        if (observedRows.has(row)) return;
        observedRows.add(row);
        resizeObserver.observe(row);
      });
    };
    // characterData:true means a streaming reply fires this observer on every
    // token.  Re-scanning and re-observing every rendered row that often
    // starved the scroll handler, so the rescan is coalesced into the audit
    // frame and already-observed rows are skipped.
    const mutationObserver = new MutationObserver(() => {
      if (mutationAuditFrame) return;
      mutationAuditFrame = requestAnimationFrame(() => {
        mutationAuditFrame = 0;
        observeMessageRows();
        restoreIfUnexpectedTopReset("mutation");
      });
    });
    observeMessageRows();
    mutationObserver.observe(container, { childList: true, subtree: true, characterData: true });
    container.addEventListener("scroll", handleScroll, { passive: true });
    container.addEventListener("wheel", markWheelIntent, { passive: true });
    container.addEventListener("touchstart", markTouchStartIntent, { passive: true });
    container.addEventListener("touchmove", markTouchMoveIntent, { passive: true });
    container.addEventListener("pointerdown", markScrollbarPointerIntent, { passive: true });
    window.addEventListener("pointermove", markScrollbarPointerMove, { passive: true });
    window.addEventListener("pointerup", releaseScrollbarPointer, { passive: true });
    window.addEventListener("pointercancel", releaseScrollbarPointer, { passive: true });
    window.addEventListener("keydown", markKeyboardScrollIntent);
    return () => {
      mutationObserver.disconnect();
      resizeObserver.disconnect();
      if (mutationAuditFrame) cancelAnimationFrame(mutationAuditFrame);
      container.removeEventListener("scroll", handleScroll);
      container.removeEventListener("wheel", markWheelIntent);
      container.removeEventListener("touchstart", markTouchStartIntent);
      container.removeEventListener("touchmove", markTouchMoveIntent);
      container.removeEventListener("pointerdown", markScrollbarPointerIntent);
      window.removeEventListener("pointermove", markScrollbarPointerMove);
      window.removeEventListener("pointerup", releaseScrollbarPointer);
      window.removeEventListener("pointercancel", releaseScrollbarPointer);
      window.removeEventListener("keydown", markKeyboardScrollIntent);
    };
  }, [chatViewportController]);

  // ── Auto-scroll (초기 로드: instant, 이후: near-bottom일 때만) ──
  useLayoutEffect(() => {
    const container = messagesContainerRef.current;
    const _grew = messages.length > prevMessagesCountRef.current; prevMessagesCountRef.current = messages.length;
    if (!container) return;
    const versionRefreshViewport = versionRefreshViewportRef.current;
    if (
      messages.length > 0 &&
      versionRefreshViewport?.sessionId === activeSessionRef.current
    ) {
      isInitialLoadRef.current = false;
      restoreMessageViewportAnchor(versionRefreshViewport.anchor);
      versionRefreshViewportRef.current = null;
      try {
        sessionStorage.removeItem(VERSION_REFRESH_VIEWPORT_KEY);
      } catch {
        // no-op
      }
      return;
    }
    if (isInitialLoadRef.current) {
      if (messages.length === 0) return; // FIX-2: 빈 DOM에서 stabilizer 낭비 방지
      chatViewportController.requestBottom(true, "initial");
      // PERF: ResizeObserver로 DOM 변화 감지 (setInterval 50ms → 이벤트 기반)
      const observer = new ResizeObserver(() => {
        if (!isInitialLoadRef.current) return;
        chatViewportController.requestBottom(false, "initial");
      });
      observer.observe(container);
      const releaseInitialScrollLock = () => {
        observer.disconnect();
        isInitialLoadRef.current = false;
        chatViewportController.recordScroll(false);
      };
      container.addEventListener("wheel", releaseInitialScrollLock, { passive: true, once: true });
      container.addEventListener("touchstart", releaseInitialScrollLock, { passive: true, once: true });
      container.addEventListener("touchmove", releaseInitialScrollLock, { passive: true, once: true });
      container.addEventListener("pointerdown", releaseInitialScrollLock, { passive: true, once: true });
      const timeout = setTimeout(releaseInitialScrollLock, 800);
      return () => {
        observer.disconnect();
        clearTimeout(timeout);
        container.removeEventListener("wheel", releaseInitialScrollLock);
        container.removeEventListener("touchstart", releaseInitialScrollLock);
        container.removeEventListener("touchmove", releaseInitialScrollLock);
        container.removeEventListener("pointerdown", releaseInitialScrollLock);
      };
    } else {
      chatViewportController.settleAfterMessageChange(
        streamingRef.current || waitingBgRef.current,
        _grew,
      );
    }
  }, [chatViewportController, messages, restoreMessageViewportAnchor]); // streamBuf 의존성 제거!

  // 스트리밍 중 스크롤 (200ms interval, near-bottom일 때만, streamBuf 의존성 제거로 렌더 감소)
  useEffect(() => {
    if (!streaming) return;
    const iv = setInterval(() => {
      chatViewportController.requestBottom(false, "message-commit");
    }, 300);
    return () => clearInterval(iv);
  }, [chatViewportController, streaming]);

  // ★ streamBufRef 동기화 — SSE finally에서 streamBuf 값 참조용
  useEffect(() => { streamBufRef.current = streamBuf; }, [streamBuf]);
  useEffect(() => { thinkingBufRef.current = thinkingBuf; }, [thinkingBuf]);


  // PERSIST-FIX: streaming 중 4초마다 streamBuf를 message.content에 동기화 (PERF: 2s→4s)
  // SSE 끊김/streaming 해제 시에도 버블에 텍스트가 남아있게 보장
  useEffect(() => {
    if (!streaming) return;
    const sessionId = activeSessionRef.current;
    const syncContent = (prev: ChatMessage[], buf: string, thinking: string) => {
      if (activeSessionRef.current !== sessionId) return prev;
      const activeId = activeStreamingMessageId(prev, sessionId, currentExecutionIdRef.current);
      return prev.map((message) => message.id === activeId
        ? { ...message, content: buf || message.content, thinking_summary: thinking || message.thinking_summary }
        : message);
    };
    const syncTimer = setInterval(() => {
      const buf = streamBufRef.current;
      const thinking = thinkingBufRef.current;
      if (!buf && !thinking) return;
      startTransition(() => {
      setMessagesPreservingViewport(prev => {
        const activeId = activeStreamingMessageId(prev, sessionId, currentExecutionIdRef.current);
        const ph = prev.find(m => m.id === activeId);
        if (!ph || (ph.content === buf && (ph.thinking_summary || "") === thinking)) return prev;
        return syncContent(prev, buf, thinking);
      });
      });
    }, 4000);
    return () => {
      clearInterval(syncTimer);
      // cleanup: streaming 종료 시 마지막 한번 동기화
      const buf = streamBufRef.current;
      const thinking = thinkingBufRef.current;
      if (buf || thinking) {
        setMessagesPreservingViewport(prev => syncContent(prev, buf, thinking));
      }
    };
  }, [streaming, mergeLatestAssistantFromServer, setMessagesPreservingViewport]);

  // ── SAFETY-NET: streaming→false 전환 후 placeholder 잔류 방지 + 스크롤 복구 ──
  const prevStreamingForSafetyRef = useRef(false);
  useEffect(() => {
    const wasStreaming = prevStreamingForSafetyRef.current;
    prevStreamingForSafetyRef.current = streaming;
    if (!wasStreaming || streaming) return;
    const sid = activeSessionRef.current;
    if (!sid) return;
    const timer = setTimeout(async () => {
      if (activeSessionRef.current !== sid || streamingRef.current) return;
      // safety-net은 cooldown 무시 — placeholder 잔류 시 반드시 복구
      try {
        const msgs = await chatApi<ChatMessage[]>(
          `/chat/messages?session_id=${sid}&limit=50&sort=desc&include_streaming=true`
        );
        if (activeSessionRef.current !== sid || streamingRef.current) return;
        const processed = surfaceDbSavedStreamingPlaceholders(msgs, {}).reverse();
        const latestAi = latestFinalAssistantForExecution(processed, currentExecutionIdRef.current);
        if (latestAi) {
          setMessagesPreservingViewport(prev => {
            const hasPlaceholder = prev.some(m => m.intent === "streaming_placeholder");
            if (hasPlaceholder) return replaceStreamingPlaceholderWithFinal(prev, latestAi);
            const alreadyHas = prev.some(m => m.id === latestAi.id || (latestAi.execution_id && m.execution_id === latestAi.execution_id));
            if (alreadyHas) return prev;
            return replaceStreamingPlaceholderWithFinal(prev, latestAi);
          });
        }
      } catch { /* polling fallback */ }
    }, 800);
    return () => clearTimeout(timer);
  }, [
    captureMessageViewportAnchor,
    restoreMessageViewportAnchor,
    setMessagesPreservingViewport,
    streaming,
  ]);

  // FIX-4: 브리핑 렌더 후 재스크롤 (브리핑이 DOM에 추가되면 scrollHeight 변경됨)
  useEffect(() => {
    if (!briefing || isInitialLoadRef.current) return;
    settleScrollAfterMessageMerge();
  }, [briefing, settleScrollAfterMessageMerge]);

  // ── 백그라운드 메시지 폴링 (Pipeline Runner / Agent 완료 메시지 실시간 수신) ──
  // P1-FIX: waitingBgResponse=true→빠른 폴링, idle은 내부 skip으로 부하 제한
  // + just_completed 감지 시 자동 reload + 토스트 표시
  // PERF: streaming/waitingBgResponse를 ref로 참조하여 의존성 폭탄 방지
  useEffect(() => {
    if (!activeSession?.id) return;
    const sid = activeSession.id;
    // BUG-SESSION-MIX FIX: cancelled 클로저로 세션 전환 시 in-flight 폴링 응답 폐기
    let cancelled = false;
    // P0: 복구/최종저장 상태를 5~10초 안에 화면에 반영하기 위해 1.5초 tick.
    // 진행 중일 때만 1.5초다. 유휴 세션은 아래 skip 으로 약 19.5초마다 조회한다.
    //
    // 2026-09-14 실측: streaming-status 가 24시간 63,031회 호출됐다. 같은 기간
    // 실제로 보낸 메시지는 111건이다. 유휴 폴링이 대부분이었다.
    // 유휴 간격을 7.5초에서 19.5초로 늘리고, 탭이 안 보이는 동안에는 건너뛴다
    // — 탭 복귀 시 handleTabFocusRefetch 가 한 번 조회하므로 놓치지 않는다.
    // 진행 중(streaming/waitingBg)에는 종전대로 매 tick 조회한다. 응답을
    // 기다리는 중에 간격을 늘리면 완료가 늦게 보인다.
    let tickCount = 0;
    let prevWaitingBg = false; // waitingBg 전환 감지용
    let streamingStuckCount = 0; // streaming stuck 안전장치 카운터
    let lastStreamingProgressKey = ""; // 진행 변화가 없을 때만 stuck으로 본다.
    let stuckCooldownUntil = 0;
    const statusScheduler = new SingleFlightStatusScheduler({ initialDelayMs: 1_500, delayMs: 1_500 });
    const stopStatusScheduler = statusScheduler.start(sid, async (statusTick) => {
      if (cancelled) return;
      // FIX-3: 초기 스크롤 완료 전까지 폴링 skip (간섭 방지)
      if (isInitialLoadRef.current) return;
      const _streaming = streamingRef.current;
      const _waitingBg = waitingBgRef.current;
      // PERF-FIX: waitingBg true->false 전환 시 tickCount 리셋
      // 대기 중 카운터가 증가하여 false 전환 직후 즉시 실행되는 현상 방지
      if (prevWaitingBg && !_waitingBg) { tickCount = 0; }
      prevWaitingBg = _waitingBg;
      tickCount++;
      if (!_waitingBg && !_streaming) {
        // 유휴 + 화면에 안 보임 → 조회하지 않는다.
        if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
        // 직전 조회에서 서버가 "생성 중" 이라고 했으면 유휴로 보지 않는다.
        //
        // SSE 가 끊기면 로컬 플래그 둘이 다 꺼지는데, 그렇다고 턴이 끝난 것은
        // 아니다. 그 상태로 유휴 간격(19.5초)에 떨어지면 서버가 5초마다 쌓는
        // 내용이 화면에 20초씩 늦게 나타난다. 서버가 아직 돌고 있다고 말한
        // 뒤에는 빠른 주기를 유지해 끊김을 사용자에게 넘기지 않는다.
        if (!serverSaidStreamingRef.current && tickCount % IDLE_STATUS_POLL_TICKS !== 0) return;
      }
      // ── just_completed 감지: streaming-status 폴링 (스트리밍 중에도 항상 체크) ──
      let ss: StreamingStatusPayload | null = null;
      try {
        ss = await chatApi<StreamingStatusPayload>(streamingStatusPathFor(sid), { signal: statusTick.signal });
        if (cancelled || !statusTick.isCurrent()) return;
        // Revisions are decimal counters. Event IDs and phase labels are not
        // orderable revisions and must not be folded into this guard.
        const statusRevision = ss.message_revision || ss.placeholder_revision;
        if (!statusTick.acceptRevision(statusRevision)) return;
        const statusExecutionId = ss.execution_id || currentExecutionIdRef.current;
        const statusAlreadySettled = isExecutionSettled(sid, statusExecutionId);
        if (isCompletionStatusReadyForUi(ss)) markExecutionSettled(sid, statusExecutionId);
        if (statusAlreadySettled && !ss.just_completed) {
          ss = { ...ss, is_streaming: false, partial_content: undefined };
        }
        observeStreamingStatusRuntime(sid, ss);
        if (ss.execution_id && !statusAlreadySettled) currentExecutionIdRef.current = ss.execution_id;
        if (ss.partial_content) {
          setBgPartialContent(ss.partial_content);
          // 판정 기준은 **서버가 방금 알려준 사실**이지, 이 틱을 시작할 때 읽은
          // 로컬 플래그가 아니다.
          //
          // 2026-09-16. SSE 가 끊기면 _streaming·_waitingBg 가 둘 다 false 가
          // 되는데, 서버는 그대로 생성 중이고 5초마다 내용을 쌓는다. 그런데 이
          // 조건이 그 둘을 보는 바람에, 서버가 is_streaming=true 와 함께
          // partial_content 를 돌려준 바로 그 틱에서 화면을 갱신하지 않았다.
          // 플래그는 아래에서 켜지므로 **다음 틱까지 기다려야** 보였고,
          // 그 사이 폴링은 유휴 간격(19.5초)이라 최대 20초 넘게 빈 화면이었다.
          // 대표님 지적: "시간이 지나도 중간중간 내용이 출력되어야하는데 안된다".
          if (ss.is_streaming || (_streaming && _waitingBg)) {
            setStreamBuf(ss.partial_content);
          }
        }
        serverSaidStreamingRef.current = Boolean(ss.is_streaming && !statusAlreadySettled);
        if (ss.is_streaming && !statusAlreadySettled) {
          const streamingStatus = ss;
          streamingSessionRef.current = sid;
          setStreaming(true);
          setWaitingBgResponse(true);
          pendingResponseSessions.current.add(sid);
          if (streamingStatus.tool_count && streamingStatus.last_tool) {
            setToolStatus(`도구실행중 (${streamingStatus.last_tool}, ${streamingStatus.tool_count}회)`);
          } else if (streamingStatus.stream_status && streamingStatus.stream_status !== "completed") {
            setToolStatus(normalizedStreamStatusLabel(streamingStatus));
          }
          setMessagesPreservingViewport((prev) => reconcileMessagesForActiveStreaming(prev, {
            sessionId: sid,
            executionId: streamingStatus.execution_id || currentExecutionIdRef.current,
            partialContent: streamingStatus.partial_content || bgPartialContentRef.current || streamBufRef.current,
            toolCount: streamingStatus.tool_count,
            lastTool: streamingStatus.last_tool,
          }));
        }
        const activeStatus = ss;
        if (
          !activeStatus.is_streaming &&
          !isCompletionStatusReadyForUi(activeStatus) &&
          (isAutoResumeStatus(activeStatus) || activeStatus.stream_status === "finalizing")
        ) {
          streamingSessionRef.current = sid;
          setStreaming(true);
          setToolStatus(normalizedStreamStatusLabel(activeStatus));
          setWaitingBgResponse(true);
          pendingResponseSessions.current.add(sid);
          setMessagesPreservingViewport((prev) => reconcileMessagesForActiveStreaming(prev, {
            sessionId: sid,
            executionId: activeStatus.execution_id || currentExecutionIdRef.current,
            partialContent: activeStatus.partial_content || bgPartialContentRef.current || streamBufRef.current,
            toolCount: activeStatus.tool_count,
            lastTool: activeStatus.last_tool,
          }));
          if (isAutoResumeStatus(activeStatus)) {
            void requestResumeOnce(sid, { cooldownMs: 5000 });
          } else {
            requestServerFinalization(sid, [0, 1000, 2500, 5000]);
          }
          return;
        }
        if (activeStatus.just_completed) {
          if (!isCompletionStatusReadyForUi(activeStatus)) {
            streamingSessionRef.current = sid;
            setStreaming(true);
            setToolStatus(normalizedStreamStatusLabel(activeStatus, "생성중"));
            setWaitingBgResponse(true);
            pendingResponseSessions.current.add(sid);
            setMessagesPreservingViewport((prev) => reconcileMessagesForActiveStreaming(prev, {
              sessionId: sid,
              executionId: activeStatus.execution_id || currentExecutionIdRef.current,
              partialContent: activeStatus.partial_content || bgPartialContentRef.current || streamBufRef.current,
              toolCount: activeStatus.tool_count,
              lastTool: activeStatus.last_tool,
            }));
            requestServerFinalization(sid, [0, 1000, 2500, 5000]);
            return;
          }
          if (finalizingRef.current) {
            const completionStatus = ss;
            const completionToken = ss.completion_token;
            const completionExecutionId = statusExecutionId || ss.execution_id || currentExecutionIdRef.current;
            void mergeLatestAssistantFromServer(sid)
              .then((message) => {
                if (cancelled) return;
                if (!message) {
                  pendingResponseSessions.current.delete(sid);
                  setWaitingBgResponse(false);
                  setBgPartialContent("");
                  setStreaming(false);
                  setStreamBuf("");
                  setToolStatus(null);
                  if (streamingSessionRef.current === sid) streamingSessionRef.current = null;
                  setMessagesPreservingViewport((prev) => markStreamingAsRetryableIncomplete(prev, {
                    sessionId: sid,
                    executionId: completionExecutionId,
                    fallbackContent: streamBufRef.current || bgPartialContentRef.current,
                    reason: "completion_without_visible_final_message",
                  }));
                  showInterruptionAlertOnce(
                    completionExecutionId || `retryable-${sid}`,
                    sid,
                    "완료 신호와 최종 버블 연결이 맞지 않아 이어서 작성할 수 있습니다.",
                  );
                  return;
                }
                markCompletionSeen(sid, completionStatus);
                showCompletionToastOnce(
                  message.id,
                  sid,
                  message.execution_id || completionExecutionId,
                  completionToken,
                  message,
                );
              });
            return;
          }
          finalizingRef.current = true; setTimeout(() => { finalizingRef.current = false; }, 5000);  // P0-FIX: 5s lock (완료 알림 중복 방지)
          streamingSessionRef.current = sid;
          pendingResponseSessions.current.add(sid);
          setWaitingBgResponse(true);
          setStreaming(true);
          setToolStatus(normalizedStreamStatusLabel(ss, "생성중"));
          const freshMsgs = await chatApi<ChatMessage[]>(`/chat/messages?session_id=${sid}&limit=50&sort=desc&include_streaming=true`)
            .then(msgs => surfaceDbSavedStreamingPlaceholders(msgs, { fallbackContent: bgPartialContent, executionId: currentExecutionIdRef.current }).reverse());
          if (cancelled) return;
          mergeCooldownUntilRef.current = Date.now() + 5000;
          let completedAi: ChatMessage | undefined;
          if (freshMsgs && freshMsgs.length > 0) {
            const latestAi = (
              ss?.final_message_id
                ? freshMsgs.find((m) => m.id === ss?.final_message_id && isFinalAssistantMessage(m))
                : undefined
            ) || latestFinalAssistantForExecution(freshMsgs, statusExecutionId || ss?.execution_id || currentExecutionIdRef.current);
            if (latestAi) {
              completedAi = latestAi;
              setMessagesPreservingViewport(prev => replaceStreamingPlaceholderWithFinal(prev, latestAi));
            } else {
              const recoverablePartial = freshMsgs
                .slice()
                .reverse()
                .find((m) =>
                  m.role === "assistant" &&
                  hasMeaningfulDisplayContent(m) &&
                  (
                    isTerminalIncompleteAssistantMessage(m) ||
                    isStreamingPlaceholderMessage(m)
                  )
                );
              if (recoverablePartial) {
                setMessagesPreservingViewport(prev => mergeServerMessagesPreservingLocal(prev, freshMsgs, { preserveStreamingPlaceholders: true }));
                pendingResponseSessions.current.delete(sid);
                setWaitingBgResponse(false);
                setBgPartialContent(recoverablePartial.content || bgPartialContent);
                setStreaming(false);
                setStreamBuf("");
                setToolStatus(null);
                if (streamingSessionRef.current === sid) streamingSessionRef.current = null;
                showInterruptionAlertOnce(
                  statusExecutionId || ss.execution_id || currentExecutionIdRef.current || `retryable-${sid}`,
                  sid,
                  "응답이 완료 전 종료되어 이어서 작성할 수 있습니다.",
                );
                return;
              }
              setMessagesPreservingViewport(prev => mergeServerMessagesPreservingLocal(prev, freshMsgs));
            }
          }
          if (!completedAi) {
            setWaitingBgResponse(false);
            setBgPartialContent("");
            pendingResponseSessions.current.delete(sid);
            setStreaming(false);
            setStreamBuf("");
            setToolStatus(null);
            if (streamingSessionRef.current === sid) streamingSessionRef.current = null;
            setMessagesPreservingViewport((prev) => markStreamingAsRetryableIncomplete(prev, {
              sessionId: sid,
              executionId: statusExecutionId || ss?.execution_id || currentExecutionIdRef.current,
              fallbackContent: bgPartialContentRef.current || streamBufRef.current,
              reason: "completion_without_visible_final_message",
            }));
            showInterruptionAlertOnce(
              statusExecutionId || ss?.execution_id || currentExecutionIdRef.current || `retryable-${sid}`,
              sid,
              "완료 신호와 최종 버블 연결이 맞지 않아 이어서 작성할 수 있습니다.",
            );
            return;
          }
          markCompletionSeen(sid, ss);
          pendingResponseSessions.current.delete(sid);
          setWaitingBgResponse(false);
          setBgPartialContent("");
          setToolStatus(null);
          if (streamingSessionRef.current === sid) streamingSessionRef.current = null;
          setStreaming(false); setStreamBuf("");
          // setMessagesPreservingViewport가 React 커밋 기준으로 사용자 위치를 복원한다.
          // 자동 트리거(시스템 메시지) 응답이면 토스트 생략
          // freshMsgs는 ASC(시간순) → .slice().reverse()로 DESC(최신순) 후 최신 user/ai 기준 판단
          const _lastUser979 = freshMsgs?.slice().reverse().find((m: ChatMessage) => m.role === "user");
          const _lastAi979 = completedAi;
          if (!isAutoTriggerResponse(_lastUser979, _lastAi979)) {
            showCompletionToastOnce(_lastAi979?.id, sid, statusExecutionId || ss.execution_id || currentExecutionIdRef.current, ss.completion_token, _lastAi979);
          }
          return;
        }
        // SSE 끊김 감지: 서버 is_streaming=false + 프론트 streaming=true
        if (!ss.is_streaming && !ss.just_completed && _streaming && !isDirectSendProtected(directSendRef.current, sid, Date.now())) {
          if (finalizingRef.current) {
            void mergeLatestAssistantFromServer(sid);
            return;
          }
          finalizingRef.current = true; setTimeout(() => { finalizingRef.current = false; }, 5000);  // P0-FIX: 5s lock (완료 알림 중복 방지)
          streamingSessionRef.current = null;
          setWaitingBgResponse(false); setBgPartialContent("");
          const freshMsgs = await chatApi<ChatMessage[]>(`/chat/messages?session_id=${sid}&limit=50&sort=desc&include_streaming=true`)
            .then(msgs => surfaceDbSavedStreamingPlaceholders(msgs, { fallbackContent: bgPartialContent, executionId: currentExecutionIdRef.current }).reverse());
          if (cancelled) return;
          mergeCooldownUntilRef.current = Date.now() + 5000;
          if (freshMsgs && freshMsgs.length > 0) {
            const latestAi = latestFinalAssistantForExecution(freshMsgs, statusExecutionId || ss.execution_id || currentExecutionIdRef.current);
            if (latestAi) {
              setMessagesPreservingViewport(prev => replaceStreamingPlaceholderWithFinal(prev, latestAi));
            } else {
              setMessagesPreservingViewport(prev => mergeServerMessagesPreservingLocal(prev, freshMsgs));
            }
          }
          setStreaming(false); setStreamBuf("");
          // setMessagesPreservingViewport가 React 커밋 기준으로 사용자 위치를 복원한다.
          return;
        }
        // 서버에서 스트리밍 아님 + waitingBg=true → 강제 해제 (placeholder 삭제 등으로 stuck 방지)
        // 단, rate_limited 자동 폴링 중에는 강제 해제 금지 (2번: 서버 재시도 대기 중)
        if (!ss.is_streaming && !ss.just_completed && _waitingBg && !_streaming && !rateLimitedPollRef.current) {
          setWaitingBgResponse(false); setBgPartialContent("");
          pendingResponseSessions.current.delete(sid);
          if (waitingBgTimeoutRef.current) { clearTimeout(waitingBgTimeoutRef.current); waitingBgTimeoutRef.current = null; }
        }
        // 스트리밍 중인데 waitingBgResponse가 꺼져 있으면 활성화 (세션 복귀 시)
        if (ss.is_streaming && !statusAlreadySettled && !_waitingBg && !_streaming && Date.now() >= stuckCooldownUntil) {
          streamingSessionRef.current = sid;
          setStreaming(true);
          setWaitingBgResponse(true);
          pendingResponseSessions.current.add(sid);
          setToolStatus(normalizedStreamStatusLabel(ss));
          if (ss.partial_content) {
            const statusPartialContent = ss.partial_content;
            setStreamBuf(statusPartialContent);
            setMessagesPreservingViewport(prev => {
              const placeholderIndex = prev.findIndex((m) => m.intent === "streaming_placeholder");
              const placeholder: ChatMessage = {
                id: placeholderIndex >= 0 ? prev[placeholderIndex].id : `ai-streaming-${Date.now()}`,
                session_id: sid,
                role: "assistant",
                content: statusPartialContent || "⏳ 생성 중...",
                intent: "streaming_placeholder",
                model_used: "streaming",
                execution_id: statusExecutionId || prev[placeholderIndex]?.execution_id,
                created_at: prev[placeholderIndex]?.created_at || new Date(Date.now() + 1).toISOString(),
                render_id: prev[placeholderIndex]?.render_id || prev[placeholderIndex]?.id || `ai-streaming-${Date.now()}`,
              };
              if (placeholderIndex >= 0) {
                const updated = [...prev];
                updated[placeholderIndex] = {
                  ...prev[placeholderIndex],
                  ...placeholder,
                  id: prev[placeholderIndex].id,
                  render_id: prev[placeholderIndex].render_id || prev[placeholderIndex].id,
                };
                return updated;
              }
              return [...prev, placeholder];
            });
          }
          if (waitingBgTimeoutRef.current) clearTimeout(waitingBgTimeoutRef.current);
          waitingBgTimeoutRef.current = null; // 서버가 is_streaming=true이면 UI 진행 상태는 status 폴링으로만 종료
          const _exec_id_for_attach = statusAlreadySettled ? null : (ss.execution_id || (activeSessionRef.current === sid ? currentExecutionIdRef.current : null));
          if (_exec_id_for_attach && (ss.last_event_id || ss.partial_content)) {
            attachExecutionReplay(sid, _exec_id_for_attach, false);
          }
        }
        // STREAMING-STUCK 안전장치: 서버/프론트가 streaming이어도 토큰/이벤트/placeholder
        // 진행 변화가 있으면 정상 장시간 응답으로 보고 카운터를 리셋한다.
        if (ss.is_streaming && !statusAlreadySettled && _streaming) {
          const streamingProgressKey = [
            ss.execution_id || "",
            ss.last_event_id || "",
            ss.placeholder_revision || "",
            ss.message_revision || "",
            String((ss.partial_content || "").length),
          ].join("|");
          if (streamingProgressKey && streamingProgressKey !== lastStreamingProgressKey) {
            lastStreamingProgressKey = streamingProgressKey;
            streamingStuckCount = 0;
          } else {
            streamingStuckCount++;
          }
          // P0-FIX: 90초(30 ticks×3s) 무변화 시 서버 finalization 트리거
          if (streamingStuckCount >= 30) {
            const freshMsgs = await chatApi<ChatMessage[]>(`/chat/messages?session_id=${sid}&limit=50&sort=desc&include_streaming=true`)
              .then(msgs => surfaceDbSavedStreamingPlaceholders(msgs, { fallbackContent: bgPartialContent, executionId: currentExecutionIdRef.current }).reverse());
            if (!cancelled && freshMsgs && freshMsgs.length > 0) {
              const latestFinal = latestFinalAssistantForExecution(freshMsgs, statusExecutionId || ss.execution_id || currentExecutionIdRef.current);
              if (latestFinal) {
                // 이미 완료된 응답 발견 → 즉시 반영
                setMessagesPreservingViewport(prev => replaceStreamingPlaceholderWithFinal(prev, latestFinal));
                markCompletionSeen(sid, ss);
                setStreaming(false); setStreamBuf("");
                setWaitingBgResponse(false); setBgPartialContent("");
                pendingResponseSessions.current.delete(sid);
                showCompletionToastOnce(latestFinal.id, sid, statusExecutionId || ss.execution_id, undefined, latestFinal);
                streamingStuckCount = 0;
                stuckCooldownUntil = Date.now() + 30000;
                return;
              }
              if (Date.now() >= mergeCooldownUntilRef.current) { setMessagesPreservingViewport(prev => mergeServerMessagesPreservingLocal(prev, freshMsgs)); mergeCooldownUntilRef.current = Date.now() + 5000; }
            }
            // 서버에 finalization 요청
            requestServerFinalization(sid, [0, 1500, 3500]);
            setToolStatus("응답 작성 중...");
            streamingStuckCount = 0;
            stuckCooldownUntil = Date.now() + 60000;
          }
        } else {
          streamingStuckCount = 0;
        }
      } catch { /* streaming-status 실패 시 아래 메시지 폴링으로 폴백 */ }
      if (cancelled || !statusTick.isCurrent()) return;
      // PERF: DB 저장 상태 기준 변경 감지. placeholder_revision까지 봐야 새로고침 후 진행 버블이 누락되지 않는다.
      const _ssLastMsgId = ss?.last_message_id || null;
      const _ssRevisionParts = [
        _ssLastMsgId || "",
        ss?.message_revision || "",
        ss?.placeholder_revision || "",
      ];
      const _ssMessageRevision = _ssRevisionParts.some(Boolean) ? _ssRevisionParts.join("|") : "";
      if (_ssMessageRevision && _ssMessageRevision === lastKnownMessageRevisionRef.current && !_waitingBg) return;
      if (_ssMessageRevision) lastKnownMessageRevisionRef.current = _ssMessageRevision;
      if (_ssLastMsgId) lastKnownMsgIdRef.current = _ssLastMsgId;
      // 메시지 폴링은 스트리밍 중이면 생략 (SSE로 수신 중)
      if (_streaming && !_waitingBg) return;
      // safety-net은 cooldown 무시 — placeholder 잔류 시 반드시 복구
      try {
        const rawLatest = await chatApi<ChatMessage[]>(
          `/chat/messages?session_id=${sid}&limit=5&sort=desc&fields=minimal&include_streaming=true`
        );
        if (cancelled) return;
        if (!rawLatest || rawLatest.length === 0) return;
        const latest = surfaceDbSavedStreamingPlaceholders(rawLatest, {
          keepEmpty: _waitingBg || Boolean(ss?.is_streaming),
          fallbackContent: bgPartialContent,
          executionId: currentExecutionIdRef.current,
        });
        if (latest.length === 0) return;
        if (_waitingBg) {
          const hasPlaceholder = rawLatest.some((m) => m.intent === "streaming_placeholder");
          const _latestFinalAi = rawLatest.find((m) => isFinalAssistantMessage(m));
          const hasNewFinalAi = isNewFinalAi(_latestFinalAi?.id, lastToastedAiIdRef.current, ss?.is_streaming, isDirectSendProtected(directSendRef.current, sid, Date.now()));
          // PERF: AI 메시지 도착 즉시 waitingBgResponse 해제 (placeholder 잔존 여부 무관)
          if (hasNewFinalAi) {
            rateLimitedPollRef.current = false;  // 2번: rate_limited 해소 시 ref 초기화
            pendingResponseSessions.current.delete(sid);
            setWaitingBgResponse(false); setBgPartialContent("");
            mergeCooldownUntilRef.current = Date.now() + 5000;
            setStreaming(false); setStreamBuf("");
            try {
              const allMsgs = await chatApi<ChatMessage[]>(`/chat/messages?session_id=${sid}&limit=50&sort=desc&include_streaming=true`)
                .then(msgs => surfaceDbSavedStreamingPlaceholders(msgs, { fallbackContent: bgPartialContent, executionId: currentExecutionIdRef.current }).reverse());
              if (cancelled) return;
              mergeCooldownUntilRef.current = Date.now() + 5000;
              if (allMsgs && allMsgs.length > 0) {
                const fallbackExecutionId = ss?.execution_id || currentExecutionIdRef.current;
                const latestAi2 = (
                  ss?.final_message_id
                    ? allMsgs.find((m) => m.id === ss.final_message_id && isFinalAssistantMessage(m))
                    : undefined
                ) || latestFinalAssistantForExecution(allMsgs, fallbackExecutionId);
                if (latestAi2) {
                  markCompletionSeen(sid, ss);
                  markExecutionSettled(sid, latestAi2.execution_id || fallbackExecutionId);
                  setMessagesPreservingViewport(prev => replaceStreamingPlaceholderWithFinal(prev, latestAi2));
                } else {
                  setMessagesPreservingViewport(prev => mergeServerMessagesPreservingLocal(prev, allMsgs));
                }
                // setMessagesPreservingViewport가 React 커밋 기준으로 사용자 위치를 복원한다.
              }
            } catch { /* 재조회 실패 무시 */ }
            // 자동 트리거(시스템 메시지) 응답이면 토스트 생략
            // rawLatest는 이미 DESC(최신순) — .reverse() 제거하여 최신 user 메시지 기준 판단
            const _lastUser1029 = rawLatest?.find((m: ChatMessage) => m.role === "user");
            const _lastAi1029 = rawLatest?.find((m: ChatMessage) => isFinalAssistantMessage(m));
            if (!isAutoTriggerResponse(_lastUser1029, _lastAi1029)) {
              showCompletionToastOnce(_lastAi1029?.id, sid, ss?.execution_id || currentExecutionIdRef.current, ss?.completion_token, _lastAi1029);
            }
            return;
          }
          if (hasPlaceholder && !_streaming) {
            const phMsg = rawLatest.find((m) => m.intent === "streaming_placeholder");
            if (phMsg) {
              setMessagesPreservingViewport(prev => {
                const idx = prev.findIndex((m) => m.intent === "streaming_placeholder");
                if (idx >= 0) {
                  const existing = prev[idx];
                  const updated = [...prev];
                  // ★ FIX: 로컬 placeholder ID 보존 → React 리마운트 방지
                  updated[idx] = { ...phMsg, id: existing.id, content: phMsg.content || existing.content || bgPartialContent || "⏳ 생성 중...", render_id: existing.render_id || existing.id, execution_id: phMsg.execution_id || existing.execution_id };
                  return updated;
                }
                return [...prev, { ...phMsg, content: phMsg.content || bgPartialContent || "⏳ 생성 중...", render_id: phMsg.render_id || phMsg.id }];
              });
              return;
            }
          }
        }
        setMessagesPreservingViewport((prev) => {
          if (Date.now() < mergeCooldownUntilRef.current) return prev;
          const hasStoppedMsg = prev.some((m) => m.id.startsWith("stopped-"));
          const latestFinalAssistant = latest.find((m) => isFinalAssistantMessage(m));
          if (hasStoppedMsg && !_waitingBg && !latestFinalAssistant) return prev;
          if (hasStoppedMsg && latestFinalAssistant) {
            return replaceStreamingPlaceholderWithFinal(prev, latestFinalAssistant);
          }
          if (_streaming) return prev;
          return mergeServerMessagesPreservingLocal(prev, latest);
        });
      } catch { /* 폴링 실패 무시 */ }
    });
    return () => { cancelled = true; stopStatusScheduler(); };
  }, [
    activeSession?.id,
    attachExecutionReplay,
    bgPartialContent,
    captureMessageViewportAnchor,
    isExecutionSettled,
    markCompletionSeen,
    markExecutionSettled,
    mergeLatestAssistantFromServer,
    observeStreamingStatusRuntime,
    requestResumeOnce,
    requestServerFinalization,
    restoreMessageViewportAnchor,
    settleScrollAfterMessageMerge,
    setMessagesPreservingViewport,
    showInterruptionAlertOnce,
    showCompletionToastOnce,
    streamingStatusPathFor,
  ]);

  // ── Toggle theme ──
  function toggleTheme() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    if (typeof window !== "undefined") localStorage.setItem("aads-chat-theme", next);
  }

  // ── Session management ──
  const createSession = useCallback(async function createSession(options?: string | { workspaceId?: string; title?: string; roleKey?: string; model?: string }) {
    const opts = typeof options === "string" ? { workspaceId: options } : (options || {});
    const wsId = opts.workspaceId || activeWsRef.current;
    if (!wsId) return null;
    const nextRoleKey = (opts.roleKey || roleKeyRef.current || "CEO").trim();
    const nextModel = opts.model || modelRef.current;
    const nextTitle = opts.title?.trim() || "새 대화";
    try {
      const s = await chatApi<ChatSession>("/chat/sessions", {
        method: "POST",
        body: JSON.stringify({
          workspace_id: wsId,
          title: nextTitle,
          current_model: nextModel,
          role_key: nextRoleKey,
        }),
      });
      setSessions((prev) => [s, ...prev]);
      patchCachedSession(s);
      isInitialLoadRef.current = true;
      setActiveSession(s);
      setRoleKey(s.role_key || nextRoleKey);
      setModel(normalizeModelIdForSelector(s.current_model || nextModel || DEFAULT_RUNTIME_MODEL, modelAliasMap));
      setMessages([]);
      if (screenSizeRef.current !== "desktop") setMobileOverlay(null);
      return s;
    } catch {
      return null;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function addProject() {
    const code = newProjectCode.trim().toUpperCase();
    const name = newProjectName.trim();
    if (!code || !name) return;
    try {
      const ws = await chatApi<Workspace>("/chat/workspaces", {
        method: "POST",
        body: JSON.stringify({
          name: `[${code}] ${name}`,
          icon: newProjectIcon || "📁",
          color: "#6366F1",
          settings: {
            project_key: code,
            default_role_key: newProjectDefaultRole,
            allowed_roles: roleIds,
            role_routing_enabled: true,
          },
        }),
      });
      setWorkspaces((prev) => [...prev, ws]);
      setActiveWs(ws.id);
      setExpandedWorkspaceIds((prev) => prev.includes(ws.id) ? prev : [...prev, ws.id]);
      setRoleKey(newProjectDefaultRole);
      setShowAddProject(false);
      setNewProjectCode("");
      setNewProjectName("");
      setNewProjectIcon("📁");
      setNewProjectDefaultRole("CEO");
    } catch { /* ignore */ }
  }

  async function deleteSession(id: string) {
    try {
      await chatApi(`/chat/sessions/${id}`, { method: "DELETE" });
      setSessions((prev) => prev.filter((s) => s.id !== id));
      removeCachedSession(id);
      emitChatSessionTitleChange({ sessionId: id, deleted: true });
      if (activeSession?.id === id) { setActiveSession(null); setMessages([]); }
    } catch { /* ignore */ }
    setContextMenu(null);
  }

  async function deleteWorkspace(id: string) {
    try {
      await chatApi(`/chat/workspaces/${id}`, { method: "DELETE" });
      setWorkspaces((prev) => prev.filter((w) => w.id !== id));
      if (activeWs === id) { setActiveSession(null); setMessages([]); }
    } catch { /* ignore */ }
  }

  async function renameWorkspace(id: string, current: string) {
    // name 은 [CEO] 통합지시 처럼 프로젝트 키를 담은 식별용 이름이라 바꾸면
    // project_key 가 재파생되고 다른 동작이 딸려 온다. 표시용 별칭만 바꾼다.
    const next = window.prompt("프로젝트 별칭을 입력하세요. (비우면 원래 이름으로 표시)", current);
    if (next === null) return;
    const value = next.trim();
    try {
      const updated = await chatApi<Workspace>(`/chat/workspaces/${id}`, {
        method: "PUT",
        body: JSON.stringify({ display_name: value || null }),
      });
      setWorkspaces((prev) => prev.map((w) =>
        w.id === id ? { ...w, display_name: updated.display_name ?? (value || undefined) } : w));
    } catch (e) {
      alert(`별칭 변경 실패: ${(e as Error).message}`);
    }
  }

  async function togglePin(session: ChatSession) {
    try {
      const updated = await chatApi<ChatSession>(`/chat/sessions/${session.id}`, {
        method: "PUT",
        body: JSON.stringify({ pinned: !session.pinned }),
      });
      setSessions((prev) => prev.map((s) => (s.id === session.id ? { ...s, pinned: updated.pinned } : s)));
      patchCachedSession(updated);
    } catch { /* ignore */ }
    setContextMenu(null);
  }

  async function updateSessionTags(sessionId: string, tags: string[]) {
    try {
      const updated = await chatApi<ChatSession>(`/chat/sessions/${sessionId}`, {
        method: "PUT",
        body: JSON.stringify({ tags }),
      });
      setSessions((prev) => prev.map((s) => (s.id === sessionId ? { ...s, tags: updated.tags || [] } : s)));
      patchCachedSession(updated);
    } catch { /* ignore */ }
  }

  async function commitRename() {
    if (!renaming) return;
    try {
      const updated = await chatApi<ChatSession>(`/chat/sessions/${renaming.id}`, {
        method: "PUT",
        body: JSON.stringify({ title: renaming.value }),
      });
      setSessions((prev) => prev.map((s) => (s.id === renaming.id ? updated : s)));
      patchCachedSession(updated);
      emitChatSessionTitleChange({ sessionId: updated.id, title: updated.title });
      if (activeSession?.id === renaming.id) setActiveSession(updated);
    } catch { /* ignore */ }
    setRenaming(null);
    setContextMenu(null);
  }

  // ── Image generation ──
  const handleImageGen = async () => {
    if (!imageGenPrompt.trim() || !activeSession) return;
    setImageGenLoading(true);
    try {
      const res = await fetch(`${BASE_URL}/image/generate`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", ...authHdrs() },
        body: JSON.stringify({ prompt: imageGenPrompt }),
      });
      const data = await res.json();
      if (data.url) {
        setMessagesPreservingViewport((prev) => [
          ...prev,
          {
            id: `user-img-${Date.now()}`,
            session_id: activeSession.id,
            role: "user",
            content: `🎨 이미지 생성: ${imageGenPrompt}`,
            created_at: new Date().toISOString(),
          },
          {
            id: `ai-img-${Date.now()}`,
            session_id: activeSession.id,
            role: "assistant",
            content: `![generated](${data.url})\n\n> 🖼️ **${data.provider}** 생성 완료`,
            created_at: new Date().toISOString(),
          },
        ]);
        setShowImageGen(false);
        setImageGenPrompt("");
      } else {
        setYellowWarning(data.detail || "이미지 생성 실패");
      }
    } catch {
      setYellowWarning("이미지 생성 중 오류가 발생했습니다");
    } finally {
      setImageGenLoading(false);
    }
  };

  const loadDesignScreens = useCallback(async () => {
    const projectKey = projectKeyFromWorkspace(activeWsObj);
    setDesignScreensLoading(true);
    setDesignError("");
    try {
      const data = await chatApi<{ screens?: DesignScreenOption[] }>(
        `/admin/design/projects/${encodeURIComponent(projectKey)}/screens`
      );
      const nextScreens = Array.isArray(data?.screens) ? data.screens : [];
      setDesignScreens(nextScreens);
      if (!designScreenId && nextScreens[0]?.id) setDesignScreenId(nextScreens[0].id);
    } catch (err) {
      setDesignError(err instanceof Error ? err.message : "디자인 화면 목록을 불러오지 못했습니다.");
    } finally {
      setDesignScreensLoading(false);
    }
  }, [activeWsObj, designScreenId]);

  const openDesignOps = useCallback(() => {
    const currentText = (chatInputRef.current?.getValue() || inputRef.current || "").trim();
    if (currentText && !designPrompt.trim()) setDesignPrompt(currentText);
    setShowDesignOps((prev) => !prev);
    if (designScreens.length === 0 && !designScreensLoading) {
      void loadDesignScreens();
    }
  }, [designPrompt, designScreens.length, designScreensLoading, loadDesignScreens]);

  const buildDesignOperationPrompt = useCallback((requestId?: string) => {
    const selectedScreen = designScreens.find((screen) => screen.id === designScreenId);
    const promptText = designPrompt.trim() || (chatInputRef.current?.getValue() || inputRef.current || "").trim();
    const route = selectedScreen?.route || "화면 미지정";
    return [
      "[디자인 수정 운영]",
      `요청 ID: ${requestId || lastDesignRequest?.id || "(아직 생성 전)"}`,
      `대상 화면: ${route}`,
      `수정 요청: ${promptText}`,
      `허용 범위: ${splitDesignLines(designAllowedScope).join(" / ") || "선택 화면의 디자인 표현만"}`,
      `금지 범위: ${splitDesignLines(designForbiddenScope).join(" / ") || "기능/API/데이터 구조 변경 금지"}`,
      `검수 기준: ${splitDesignLines(designCriteria).join(" / ") || "데스크톱/모바일에서 겹침 없이 기존 디자인 맥락 유지"}`,
      "",
      "위 Design Studio 요청의 컨텍스트팩을 기준으로 구현 범위를 확인하고, 필요한 경우 러너 투입 또는 직접 수정 계획을 보고한 뒤 진행하세요.",
    ].join("\n");
  }, [designAllowedScope, designCriteria, designForbiddenScope, designPrompt, designScreenId, designScreens, lastDesignRequest?.id]);

  const copyDesignOperationToInput = useCallback((requestId?: string) => {
    const nextPrompt = buildDesignOperationPrompt(requestId);
    setInput(nextPrompt);
    chatInputRef.current?.setValue(nextPrompt);
    setHasInput(Boolean(nextPrompt.trim()));
    setEditMode(null);
  }, [buildDesignOperationPrompt]);

  const submitDesignRequestFromChat = useCallback(async () => {
    const promptText = designPrompt.trim() || (chatInputRef.current?.getValue() || inputRef.current || "").trim();
    if (!promptText) {
      setDesignError("디자인 수정 요청 내용을 입력해야 합니다.");
      return;
    }
    const projectKey = projectKeyFromWorkspace(activeWsObj);
    const selectedScreen = designScreens.find((screen) => screen.id === designScreenId);
    const requestType = classifyDesignRequest(promptText);
    setDesignSubmitting(true);
    setDesignError("");
    try {
      const created = await chatApi<DesignRequestCreateResponse>("/admin/design/modification-requests", {
        method: "POST",
        body: JSON.stringify({
          project_key: projectKey,
          screen_id: designScreenId || null,
          user_prompt: promptText,
          request_type: requestType,
          status: "ready",
          normalized_card: {
            source: "chat",
            chat_session_id: activeSessionObjRef.current?.id || activeSession?.id || null,
            workspace_id: activeWs || null,
            target_route: selectedScreen?.route || null,
            screen_name: selectedScreen?.name || null,
            request_type: requestType,
            summary: promptText.slice(0, 240),
          },
          allowed_scope: { notes: splitDesignLines(designAllowedScope) },
          forbidden_scope: { notes: splitDesignLines(designForbiddenScope) },
          acceptance_criteria: splitDesignLines(designCriteria),
        }),
      });
      const requestId = created?.request?.id;
      if (!requestId) throw new Error("요청 ID가 반환되지 않았습니다.");
      await chatApi(`/admin/design/modification-requests/${encodeURIComponent(requestId)}/build-context`, { method: "POST" });
      const next = {
        id: requestId,
        contextUrl: `/design/modifications/${requestId}/context`,
        workbenchUrl: `/design/modifications/${requestId}/workbench`,
      };
      setLastDesignRequest(next);
      copyDesignOperationToInput(requestId);
      showCompletionToast("Design Studio 요청과 컨텍스트팩을 생성했습니다");
    } catch (err) {
      setDesignError(err instanceof Error ? err.message : "디자인 수정 요청 생성에 실패했습니다.");
    } finally {
      setDesignSubmitting(false);
    }
  }, [
    activeSession?.id,
    activeWs,
    activeWsObj,
    copyDesignOperationToInput,
    designAllowedScope,
    designCriteria,
    designForbiddenScope,
    designPrompt,
    designScreenId,
    designScreens,
    showCompletionToast,
  ]);

  // ── Send message (SSE streaming) ──
  const sendMessage = useCallback(async function sendMessage(queuedContent?: string, _unused?: undefined, retryCount?: number, _existingMsgId?: string, _existingIdempotencyKey?: string) {
    const savingSessionId = activeSessionObjRef.current?.id;
    if (!isChatSendTargetAligned(
      savingSessionId,
      chatHashSessionId(window.location.hash),
      renderedMessageSessionIdsRef.current,
    )) {
      setYellowWarning("보던 세션과 전송 대상이 달라 보내지 않았습니다");
      return;
    }
    const selection = savingSessionId ? modelSaveQueue.current.get(savingSessionId) : undefined;
    if (selection && selection.status !== "saved") {
      setYellowWarning("모델 저장을 완료한 뒤 다시 전송해 주세요.");
      return;
    }
    const sendModel = modelRef.current;
    const content = queuedContent || (chatInputRef.current?.getValue() || inputRef.current).trim();
    const hasFiles = pendingAttachments.current.length > 0;
    if (!content && !hasFiles) return;
    // 메시지마다 현재 접속 환경을 새로 계산한다(PC·모바일 혼용). 어느 return 분기보다 먼저 수집해
    // 스트리밍 중 추가 지시(interrupt)에도 같은 값이 실린다. 실패하면 필드를 생략한다.
    const _clientEnv = collectClientEnv();
    if (mockupTargetStore.sendResolution().kind === "ambiguous") {
      setYellowWarning("수정 요청 대상이 둘 이상입니다. 입력창 위에서 대상을 고른 뒤 다시 보내 주세요.");
      if (yellowWarningTimerRef.current) clearTimeout(yellowWarningTimerRef.current);
      yellowWarningTimerRef.current = setTimeout(() => setYellowWarning(null), 5000);
      return;
    }
    sessionSwitchRef.current = false;
    suppressOlderLoadUntilRef.current = Date.now() + 8000;
    isInitialLoadRef.current = false;
    chatViewportController.noteUserSend();

    // 이미지 생성 명령 감지: "이미지: [설명]" 또는 "/img [설명]"
    const imgMatch = content.match(/^(?:이미지[:：]\s*|\/img\s+)(.+)/i);
    if (imgMatch && !queuedContent) {
      const imgPrompt = imgMatch[1].trim();
      setInput(""); chatInputRef.current?.clear();
      setImageGenLoading(true);
      // 유저 메시지로 표시
      const userImgMsg: ChatMessage = {
        id: `tmp-img-${Date.now()}`,
        session_id: activeSessionObjRef.current?.id || "",
        role: "user",
        content: content,
        created_at: new Date().toISOString(),
      };
      setMessagesPreservingViewport((prev) => [...prev, userImgMsg]);
      scrollToMessagesBottom(true);
      try {
        const imgData = await chatApi<{ url?: string; data?: string; error?: string }>("/image/generate", {
          method: "POST",
          body: JSON.stringify({ prompt: imgPrompt }),
        });
        const imgSrc = imgData.url || (imgData.data ? `data:image/png;base64,${imgData.data}` : null);
        const aiImgMsg: ChatMessage = {
          id: `img-${Date.now()}`,
          session_id: activeSessionObjRef.current?.id || "",
          role: "assistant",
          content: imgSrc
            ? `![생성된 이미지](${imgSrc})

> 프롬프트: ${imgPrompt}`
            : "이미지 생성에 실패했습니다.",
          created_at: new Date().toISOString(),
        };
        setMessagesPreservingViewport((prev) => [...prev, aiImgMsg]);
        scrollToMessagesBottom(true);
      } catch {
        // 이미지 생성 오류
      } finally {
        setImageGenLoading(false);
      }
      return;
    }

    // streaming 중이면 백엔드 인터럽트 큐에 push (CEO 인터럽트)
    if (shouldQueueAdditionalInstruction(streamingRef.current || waitingBgRef.current, Boolean(_existingMsgId || _existingIdempotencyKey || retryCount))) {
      const interruptContent = content || "(파일 첨부)";
      const interruptLocalId = `interrupt-${Date.now()}`;
      localQuestionEchoIdsRef.current.add(interruptLocalId);
      // 첨부파일 캡처 후 즉시 클리어
      const interruptAttachments = pendingAttachments.current.length > 0
        ? [...pendingAttachments.current] : [];
      const interruptPreviewFiles = [...pendingPreviewFiles];
      pendingAttachments.current = [];
      setPendingPreviewFiles([]);
      msgQueueRef.current.push(interruptContent);
      setQueueCount(msgQueueRef.current.length);
      setInput(""); chatInputRef.current?.clear();
      if (textareaRef.current) textareaRef.current.style.height = "auto";
      // 대화창에 추가 지시를 user 메시지로 즉시 표시 (첨부파일 포함)
      const attachLabel = interruptAttachments.length > 0
        ? ` 📎 ${interruptAttachments.length}개 파일` : "";
      setMessagesPreservingViewport(prev => {
        const displayContent = `${interruptContent}${attachLabel}`.trim();
        const duplicatePending = prev.some((m) =>
          m.id.startsWith("interrupt-") &&
          m.role === "user" &&
          normalizeQueuedInterruptDisplayContent(m.content) === displayContent
        );
        if (duplicatePending) return prev;
        return [...prev, {
          id: interruptLocalId,
          render_id: interruptLocalId,
          session_id: activeSessionObjRef.current?.id || "",
          role: "user" as const,
          content: displayContent,
          intent: "queued_interrupt",
          created_at: new Date().toISOString(),
          ...(_clientEnv ? { client_context: { ..._clientEnv } } : {}),
        }];
      });
      scrollToMessagesBottom(true);
      // 백엔드 인터럽트 큐에 push (첨부파일 포함)
      if (activeSessionObjRef.current?.id) {
        const interruptSessionId = savingSessionId!;
        const interruptPayload = { content: interruptContent, attachments: interruptAttachments, ...(_clientEnv ? { client_env: _clientEnv } : {}) };
        runChatCommand<{ queued: boolean; message?: string; message_id?: string | null }>({
          sessionId: interruptSessionId,
          commandType: "interrupt",
          payload: interruptPayload,
          advertisedCapabilities: advertisedRuntimeCapabilitiesRef.current.get(interruptSessionId) || [],
          legacyRequest: () => chatApi<{ queued: boolean; message?: string; message_id?: string | null }>(
            `/chat/sessions/${interruptSessionId}/interrupt`,
            { method: "POST", body: JSON.stringify(interruptPayload) },
          ),
        }).then((res) => {
          if (!res?.queued) {
            const idx = msgQueueRef.current.indexOf(interruptContent);
            if (idx !== -1) msgQueueRef.current.splice(idx, 1);
            setQueueCount(msgQueueRef.current.length);
            // Stale streaming runtime: DB에는 실행이 없으므로 추가 지시를 일반 메시지로 즉시 재전송한다.
            streamingSessionRef.current = null;
            streamingRef.current = false;
            waitingBgRef.current = false;
            finalizingRef.current = false;
            currentExecutionIdRef.current = null;
            setStreaming(false);
            setWaitingBgResponse(false);
            setStreamBuf("");
            setYellowWarning("이전 응답 상태를 정리하고 일반 메시지로 즉시 재전송합니다.");
            window.setTimeout(() => {
              void sendMessage(interruptContent, undefined, undefined, interruptLocalId);
            }, 0);
            return;
          }
          if (res.message_id && activeSessionRef.current === interruptSessionId) {
            setMessagesPreservingViewport((prev) => promoteUserEchoByReceipt(
              prev, interruptLocalId, interruptSessionId, res.message_id!,
            ));
          }
          void recordPendingDirectiveSent(interruptContent, interruptSessionId);
          refreshInterruptLifecycle();
          void chatApi<{ messages: ChatMessage[]; has_more: boolean; next_cursor: string | null }>(
            `/chat/messages?session_id=${interruptSessionId}&limit=10&include_streaming=true`
          )
            .then((result) => {
              if (activeSessionRef.current !== interruptSessionId) return;
              const fresh = surfaceDbSavedStreamingPlaceholders(result.messages || [], { keepEmpty: true });
              setMessagesPreservingViewport((prev) => mergeServerMessagesPreservingLocal(prev, fresh));
            })
            .catch(() => {});
          // API 접수와 실제 LLM 반영은 다르다. 큐 제거는 interrupt_applied SSE에서만 한다.
          setQueueCount(msgQueueRef.current.length);
        }).catch((e: unknown) => {
          console.warn("interrupt receipt failed; rolling back optimistic queue state:", e);
          const rolledBackQueue = removeFirstQueuedInterrupt(
            msgQueueRef.current,
            interruptContent,
          );
          msgQueueRef.current = rolledBackQueue;
          setQueueCount(rolledBackQueue.length);
          localQuestionEchoIdsRef.current.delete(interruptLocalId);
          setMessagesPreservingViewport((prev) =>
            removeOptimisticInterruptMessage(prev, interruptLocalId)
          );
          pendingAttachments.current = [
            ...interruptAttachments,
            ...pendingAttachments.current,
          ];
          setPendingPreviewFiles((current) => [
            ...interruptPreviewFiles,
            ...current,
          ]);
          setInput(interruptContent);
          chatInputRef.current?.setValue(interruptContent);
          setYellowWarning("추가 지시 저장 실패 — 입력창에 복원했습니다. 다시 전송해 주십시오.");
          if (yellowWarningTimerRef.current) clearTimeout(yellowWarningTimerRef.current);
          yellowWarningTimerRef.current = setTimeout(() => setYellowWarning(null), 7000);
        });
      }
      // 추가 지시 접수 안내
      setYellowWarning(`추가 지시 접수됨 (대기 ${msgQueueRef.current.length}건)${attachLabel}`);
      if (yellowWarningTimerRef.current) clearTimeout(yellowWarningTimerRef.current);
      yellowWarningTimerRef.current = setTimeout(() => setYellowWarning(null), 5000);
      return;
    }

    // Auto-create session if none active
    let sessionId = activeSessionObjRef.current?.id;
    if (!_existingMsgId) { setInput(""); chatInputRef.current?.clear(); }
    let _optimisticPending: string | null = null;
    if (!sessionId) {
      if (!activeWsRef.current) return;
      setStreaming(true);
      _optimisticPending = `pending-${Date.now()}`;
      const _optPhId = `ai-streaming-${_optimisticPending}`;
      if (!_existingMsgId) {
        setMessagesPreservingViewport(prev => [...prev,
          { id: `tmp-${Date.now()}`, session_id: _optimisticPending!, role: "user" as const, content, created_at: new Date().toISOString() },
          { id: _optPhId, render_id: _optPhId, session_id: _optimisticPending!, role: "assistant" as const, content: "⏳ 세션 생성 중...", intent: "streaming_placeholder", created_at: new Date(Date.now() + 1).toISOString() }
        ]);
      } else {
        setMessagesPreservingViewport(prev => [...prev,
          { id: _optPhId, render_id: _optPhId, session_id: _optimisticPending!, role: "assistant" as const, content: "⏳ 세션 생성 중...", intent: "streaming_placeholder", created_at: new Date(Date.now() + 1).toISOString() }
        ]);
      }
      const s = await createSession();
      if (!s) { setStreaming(false); setMessagesPreservingViewport(prev => prev.filter(m => m.session_id !== _optimisticPending)); return; }
      sessionId = s.id;
      setMessagesPreservingViewport(prev => prev.map(m => m.session_id === _optimisticPending
        ? { ...m, session_id: sessionId!, ...(m.role === "assistant" ? { id: `ai-streaming-${sessionId}` } : {}) }
        : m
      ));
    }

    setEditMode(null);
    setReplyToMessage(null);
    // P2-2: 분기 모드 캡처 후 초기화
    const _capturedBranch = branchPointRef.current;
    setBranchPoint(null);
    finalizationTimeoutIdsRef.current.forEach(id => clearTimeout(id));
    finalizationTimeoutIdsRef.current = [];
    setStreaming(true);
    setStreamBuf("");
    setThinkingBuf("");
    setBgPartialContent("");
    streamBufRef.current = "";
    thinkingBufRef.current = "";
    bgPartialContentRef.current = "";
    setToolLogs([]);
    streamingSessionRef.current = sessionId;
    const advertised = advertisedRuntimeCapabilitiesRef.current.get(sessionId) || [];
    chatRuntimeRef.current.openSession(sessionId, captureChatRuntimeFeatures({
      runtimeV2: runtimeFeatureDefaultsRef.current.runtimeV2,
      protocolV2: process.env.NEXT_PUBLIC_CHAT_PROTOCOL_V2 === "1",
      advertised,
    }));
    currentExecutionIdRef.current = null;
    chatRuntimeRef.current.beginExecution(null, "direct");
    // 스트리밍 placeholder ID 생성 (messages 추가는 userMsg 생성 후 단일 호출로 순서 보장)
    const streamingPlaceholderId = `ai-streaming-${sessionId}`;
    if (textareaRef.current) { textareaRef.current.style.height = "auto"; }

    // C-3: stale closure 방지 — state 초기화 전에 로컬 변수로 캡처
    const filesToSend = [...pendingPreviewFilesRef.current];
    setPendingPreviewFiles([]);

    // 첨부 이미지 미리보기 URL 캡처 (메시지 버블 표시용)
    const _previewUrls = filesToSend
      .filter((f) => f.type.startsWith("image/"))
      .map((f) => URL.createObjectURL(f));
    // P2-12: schedule Object URL cleanup (5min max — covers SSE lifetime)
    if (_previewUrls.length > 0) {
      setTimeout(() => { _previewUrls.forEach((u) => URL.revokeObjectURL(u)); }, 300_000);
    }

    // 이 요청의 세션 ID 캡처 — 세션 전환 감지용
    const requestSessionId = sessionId;
    const directSend: DirectSend = { sessionId: requestSessionId, startedAt: Date.now(), alive: true, confirmed: false };
    directSendRef.current = directSend;
    const endSend = () => { directSendRef.current = endDirectSend(directSendRef.current, directSend); };
    const isStale = () => activeSessionRef.current !== requestSessionId;

    const _capturedReplyTo = replyToMessageRef.current;
    const requestIdempotencyKey = _existingIdempotencyKey || crypto.randomUUID();
    const _mockupTarget = (() => {
      const r = mockupTargetStore.sendResolution();
      return r.kind === "target" && r.target.sessionId === requestSessionId ? r.target : null;
    })();
    const _mockupSentAt = Date.now();
    // 수정 요청 모드는 한 번만 쓴다 — 접수 결과를 기다리는 동안 다음 메시지가 또 수정 요청이 되지 않게 바로 푼다.
    if (_mockupTarget) mockupTargetStore.disarm();
    const _mockupUiFence = _mockupTarget ? captureMockupUiFence(_mockupTarget.sessionId) : undefined;
    const userMsg: ChatMessage = {
      id: _existingMsgId || `tmp-${Date.now()}`,
      idempotency_key: requestIdempotencyKey,
      session_id: sessionId,
      role: "user",
      content,
      created_at: new Date().toISOString(),
      ...(_clientEnv ? { client_context: { ..._clientEnv } } : {}),
      attachmentPreviews: _previewUrls.length > 0 ? _previewUrls : undefined,
      ...(_capturedReplyTo ? { reply_to_id: _capturedReplyTo.id } : {}),
      ...(_capturedBranch ? { branch_point_id: _capturedBranch.id, branch_id: `tmp-branch-${Date.now()}` } : {}),
    };
    if (userMsg.id.startsWith("tmp-") || userMsg.id.startsWith("interrupt-")) {
      localQuestionEchoIdsRef.current.add(userMsg.id);
    }
    // ★ FIX: user 메시지 → AI placeholder 순서로 단일 setMessages (새 버블 방지 + 순서 보장)
    if (_optimisticPending) {
      setMessagesPreservingViewport(prev => {
        const currentPlaceholder = prev.find((m) => m.id === streamingPlaceholderId);
        const frozen = freezeStreamingPlaceholders(
          prev.filter((m) => m.id !== streamingPlaceholderId),
          streamBufRef.current || bgPartialContent,
        ).map((m) => (
          m.session_id === sessionId && m.role === "user" && m.id.startsWith("tmp-")
            ? { ...userMsg }
            : m
        ));
        return [
          ...frozen,
          currentPlaceholder
            ? { ...currentPlaceholder, render_id: currentPlaceholder.render_id || currentPlaceholder.id, session_id: sessionId!, content: "\u23F3 분석 중...", intent: "streaming_placeholder" }
            : { id: streamingPlaceholderId, render_id: streamingPlaceholderId, session_id: sessionId!, role: "assistant" as const, content: "\u23F3 분석 중...", intent: "streaming_placeholder", created_at: new Date(Date.now() + 1).toISOString() },
        ].sort((a, b) => messageTime(a) - messageTime(b));
      });
    } else if (!_existingMsgId) {
      setMessagesPreservingViewport(prev => [
        ...freezeStreamingPlaceholders(prev, streamBufRef.current || bgPartialContent),
        userMsg,
        { id: streamingPlaceholderId, render_id: streamingPlaceholderId, session_id: sessionId!, role: "assistant" as const, content: "\u23F3 분석 중...", intent: "streaming_placeholder", created_at: new Date(Date.now() + 1).toISOString() }
      ]);
    } else {
      setMessagesPreservingViewport(prev => {
        const hasActivePlaceholder = prev.some((message) =>
          message.session_id === sessionId && isStreamingPlaceholderMessage(message)
        );
        if (hasActivePlaceholder) {
          return reconcileMessagesForActiveStreaming(prev, {
            sessionId: sessionId!,
            executionId: currentExecutionIdRef.current,
            partialContent: streamBufRef.current || bgPartialContent || "분석 중...",
          });
        }
        return [
          ...freezeStreamingPlaceholders(prev, streamBufRef.current || bgPartialContent),
          { id: streamingPlaceholderId, render_id: streamingPlaceholderId, session_id: sessionId!, role: "assistant" as const, content: "\u23F3 분석 중...", intent: "streaming_placeholder", created_at: new Date(Date.now() + 1).toISOString() }
        ];
      });
    }
    mergeCooldownUntilRef.current = Date.now() + 5000;
    scrollToMessagesBottom(true);
    refreshTodosSoon(sessionId);

    abortCtrl.current = new AbortController();
    // 90초 비활성 타임아웃 → heartbeat(5초) + 실제 데이터 모두 리셋
    // 절대 타임아웃(300초)이 무한 연장 방지 안전망
    let sseTimeout = setTimeout(() => {
      abortCtrl.current?.abort();
    }, 150000);
    const resetSseTimeout = () => {
      clearTimeout(sseTimeout);
      sseTimeout = setTimeout(() => {
        abortCtrl.current?.abort();
      }, 150000);
    };

    // 절대 타임아웃 1시간 — heartbeat와 무관하게 streaming 강제 종료
    const maxStreamTimeout = setTimeout(() => {
      abortCtrl.current?.abort();
    }, 3600000);

    let full = "";
    let _invisibleRecoveryActivated = false;
    let streamGotFinal = false;
    // 수정 요청 접수는 스트림이 어떻게 끝나든(완료·중단·오류) 한 번 시도한다. 저장된 내 메시지를 못 찾으면 실패 안내가 뜬다.
    const registerMockupIntake = () => {
      if (!_mockupTarget || !requestSessionId) return;
      const sid = requestSessionId;
      void registerMockupChangeAfterSend({
        uiFence: _mockupUiFence, target: _mockupTarget, content, sentAt: _mockupSentAt, replyToId: _capturedReplyTo?.id ?? null,
        loadMessages: async () => (await chatApi<{ messages: Array<{ id: string; role: string; content: string; created_at?: string }> }>(
          `/chat/messages?session_id=${sid}&limit=30&fields=render`)).messages,
      });
    };
    try {
      // 히든 스크린 컨텍스트: 화면 관련 키워드 있을 때 첨부
      const SCREEN_KEYWORDS = ["화면", "보이지", "버튼", "UI", "여기", "이거", "이것", "클릭", "탭", "창", "팝업", "오른쪽", "왼쪽"];
      const hasScreenKeyword = SCREEN_KEYWORDS.some((kw) => content.includes(kw));
      if (screenContextRef.current && hasScreenKeyword) {
        const screenFile = screenContextRef.current;
        screenContextRef.current = null;
        try {
          const b64 = await fileToBase64(screenFile);
          pendingAttachments.current.push({ type: "image", name: screenFile.name, media_type: "image/png", base64: b64, _hidden: true });
        } catch {}
      }

      const rawFiles = filesToSend;
      const attachments = pendingAttachments.current.length > 0
        ? [...pendingAttachments.current] : [];
      pendingAttachments.current = [];

      let fetchBody: BodyInit;
      const fetchHeaders: Record<string, string> = { ...authHdrs() };
      let fetchUrl = `${BASE_URL}/chat/messages/send`;
      // Stage 3: idempotency key — 502 재시도 시 동일 메시지 중복 저장 방지
      const _idempotencyKey = requestIdempotencyKey;

      // P2-2: 분기 모드일 때 branch endpoint 사용
      if (_capturedBranch) {
        fetchHeaders["Content-Type"] = "application/json";
        fetchBody = JSON.stringify({ content, model_override: sendModel, response_mode: responseModeRef.current, attachments, idempotency_key: _idempotencyKey, ...(_clientEnv ? { client_env: _clientEnv } : {}) });
        fetchUrl = `${BASE_URL}/chat/messages/${_capturedBranch.id}/branch`;
      } else if (rawFiles.length > 0) {
        // FormData: raw File 객체로 전송 (서버에서 base64 변환)
        const formData = new FormData();
        formData.append("session_id", sessionId!);
        formData.append("content", content);
        if (sendModel) formData.append("model_override", sendModel);
        formData.append("response_mode", responseModeRef.current);
        rawFiles.forEach((f) => formData.append("files", f));
        if (replyToMessageRef.current) formData.append("reply_to_id", replyToMessageRef.current.id);
        formData.append("idempotency_key", _idempotencyKey);
        if (_clientEnv) formData.append("client_env", JSON.stringify(_clientEnv));
        fetchBody = formData;
        // Content-Type 헤더는 브라우저가 multipart/form-data + boundary 자동 설정
      } else {
        fetchHeaders["Content-Type"] = "application/json";
        fetchBody = JSON.stringify({ session_id: sessionId, content, model_override: sendModel, response_mode: responseModeRef.current, attachments, idempotency_key: _idempotencyKey, ...(_clientEnv ? { client_env: _clientEnv } : {}), ...(replyToMessageRef.current ? { reply_to_id: replyToMessageRef.current.id } : {}) });
      }

      const res = await fetch(fetchUrl, {
        method: "POST",
        headers: fetchHeaders,
        body: fetchBody,
        signal: abortCtrl.current.signal,
      });

      if (!res.ok) {
        endSend();
        const statusCode = res.status;
        // 502/503/504: 서버 재시작/게이트웨이 오류 — 자동 재시도 (5초 간격, 최대 30회)
        if ((statusCode === 502 || statusCode === 503 || statusCode === 504) && (retryCount || 0) < INITIAL_GATEWAY_RETRY_LIMIT) {
          // 사용자 메시지 버블 유지 — 깜빡임 방지 (재시도 중에도 화면에 남음)
          const attempt = (retryCount || 0) + 1;
          const delay = INITIAL_GATEWAY_RETRY_DELAY_MS;
          setStreaming(true);
          setStreamBuf(streamBufRef.current || bgPartialContentRef.current || "분석 중...");
          setToolStatus("응답 작성 중...");
          await new Promise((r) => setTimeout(r, delay));
          return sendMessage(content, undefined, attempt, userMsg.id, _idempotencyKey);
        }
        const _errMap: Record<number, string> = {
          502: "서버가 재시작 중입니다.",
          503: "서버가 일시적으로 과부하 상태입니다.",
          504: "응답 시간이 초과되었습니다.",
          429: "요청이 너무 많습니다.",
        };
        // 실패 시 사용자 메시지를 입력창에 복원
        setInput(content); chatInputRef.current?.setValue(content);
        if (!_existingMsgId) {
          // 프론트엔드에 추가한 사용자 메시지 제거 (DB 미저장이므로)
          setMessagesPreservingViewport((prev) => prev.filter((m) => m.id !== userMsg.id));
        }
        throw new Error((_errMap[statusCode] || `서버 오류 (${statusCode})`) + " 메시지가 입력창에 복원되었습니다.");
      }

      void recordPendingDirectiveSent(content, sessionId!);

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No response body");

      let accumulatedToolCalls: ChatToolEvent[] = [];
      const directEventStream = chatRuntimeRef.current.createEventStream("direct");
      let retryableStreamErrorHandled = false;

      // Phase4: 토큰 버퍼링 — SSE 끊김 시에도 표시 지속 (2초 분량 선행 버퍼)
      const _tokenQueue: string[] = [];
      let _displayedText = "";
      let _drainTimer: ReturnType<typeof setInterval> | null = null;
      let _lastDrainFlushAt = 0;
      // 2026-09-16: 길이에 따라 450/900ms 로 벌리던 것을 90ms 고정으로 바꿨다.
      //
      // 초당 1~2회 갱신이면 글이 이어서 써지는 게 아니라 문단이 통째로
      // 튀어나온다(대표님 지적). 사람 눈에 "이어진다" 고 보이는 하한이
      // 대략 초당 8회다. 간격을 좁혀도 되는 이유는 StreamingMarkdownBlock
      // 이 확정 블록을 얼려 재파싱을 꼬리로 한정하기 때문이다 — 길이에
      // 따라 간격을 벌리던 이유 자체가 없어졌다.
      //
      // startTransition 도 뺐다. 전환 업데이트는 React 가 다른 일에 밀리면
      // 뒤로 미뤄서, 긴 대화에서는 실제 간격이 450ms 보다 더 벌어졌다.
      // 스트리밍 텍스트는 미룰 대상이 아니다.
      const _flushDrain = (force = false) => {
        if (_tokenQueue.length === 0) return;
        const now = Date.now();
        if (!force && now - _lastDrainFlushAt < STREAM_FLUSH_MIN_INTERVAL_MS) return;
        while (_tokenQueue.length > 0) _displayedText += _tokenQueue.shift()!;
        _lastDrainFlushAt = now;
        if (!isStale()) {
          setStreamBuf(_displayedText);
        }
      };
      const _startDrain = () => {
        if (_drainTimer) return;
        _drainTimer = setInterval(() => {
          _flushDrain();
        }, STREAM_DRAIN_TICK_MS);
      };

      const _stopDrain = () => {
        if (_drainTimer) { clearInterval(_drainTimer); _drainTimer = null; }
        _flushDrain(true);
      };
      const _resetDrain = () => {
        if (_drainTimer) { clearInterval(_drainTimer); _drainTimer = null; }
        _tokenQueue.length = 0;
        _displayedText = "";
        _lastDrainFlushAt = 0;
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) { endSend(); break; }
        // 세션이 전환되었으면 남은 스트림 무시
        if (isStale()) { endSend(); reader.cancel(); break; }
        for (const parsedEvent of directEventStream.push(value)) {
          if (isStale()) break;
          if (parsedEvent.status !== "applied") continue;
          const ev = parsedEvent.event.legacy;
          if (String(ev.type || "").startsWith("interrupt_")) refreshInterruptLifecycle();
          let sseError: Error | null = null;
          try {
            // P0-FIX: heartbeat도 timeout 리셋 — 도구 30s+ 실행 시 연결 유지 필수
            // 절대 타임아웃(300s)이 무한 연장 방지 안전망 역할
            if (ev.type === "stream_start") {
              // stream_start follows the committed user save. Read the bounded
              // full projection once: render/minimal intentionally omit the key.
              // Match the request key, never the text, even after a clock skew
              // or a competing history poll has already rendered the UUID.
              void chatApi<{ messages: ChatMessage[] }>(
                `/chat/messages?session_id=${requestSessionId}&limit=10&fields=full&include_streaming=true`,
              ).then((result) => {
                if (isStale()) return;
                const saved = result.messages?.find((message) => message.role === "user"
                  && message.idempotency_key === requestIdempotencyKey);
                if (saved) setMessagesPreservingViewport((prev) => promoteUserEchoByReceipt(
                  prev, userMsg.id, requestSessionId, saved.id,
                ));
              }).catch(() => { /* normal history polling remains the fallback */ });
              // SSE 재연결 프로토콜: stream_id 저장 (복구 시 사용)
              if (ev.execution_id) {
                directSend.confirmed = true;
                currentExecutionIdRef.current = ev.execution_id;
                setMessagesPreservingViewport((prev) => prev.map((m) =>
                  m.intent === "streaming_placeholder" ? { ...m, execution_id: ev.execution_id } : m,
                ));
              }
              resetSseTimeout();
              // 즉시 typing placeholder — 첫 delta 수신 전 빈 버블 방지
              if (!isStale()) setStreamBuf("분석 중...");
              continue;
            }
            if (ev.type === "heartbeat") {
              resetSseTimeout();
              // 도구 실행 중 진행상황 표시 (서버가 tool_count/last_tool 포함 시)
              if (ev.tool_count && ev.last_tool) {
                setToolStatus(`🔧 ${ev.last_tool} 실행 중... (도구 ${ev.tool_count}회)`);
              }
              continue;
            }
            // real data events도 timeout 리셋
            resetSseTimeout();
            if (ev.type === "partial_preserved" && ev.message) {
              preservePartialAndContinueStreaming(ev.message as ChatMessage, requestSessionId);
              _resetDrain();
              full = normalizedMessageContent(ev.message as ChatMessage);
              setStreamBuf(full);
              setBgPartialContent(full);
              setToolStatus("응답 작성 중...");
              continue;
            }
            if (ev.type === "stream_reset") {
              // F8: 출력 검증 실패 → 재시도 시 이전 텍스트 초기화
              const visibleDraft = full || streamBufRef.current || bgPartialContentRef.current || "";
              if (ev.reason === "interrupt_applied" && visibleDraft.trim() && !isPlaceholderOnlyContent(visibleDraft)) {
                const preservedExecutionId = currentExecutionIdRef.current || undefined;
                const nextPlaceholderAt = new Date().toISOString();
                setMessagesPreservingViewport((prev) => {
                  const hasPlaceholder = prev.some((m) => isStreamingPlaceholderMessage(m));
                  const next = prev.map((m) => {
                    if (!isStreamingPlaceholderMessage(m)) return m;
                    return {
                      ...m,
                      execution_id: preservedExecutionId || m.execution_id,
                      content: visibleDraft,
                      intent: "streaming_placeholder",
                      model_used: "streaming",
                      created_at: nextPlaceholderAt,
                    };
                  });
                  return [
                    ...next,
                    ...(hasPlaceholder ? [] : [{
                      id: `ai-streaming-${requestSessionId}`,
                      session_id: requestSessionId!,
                      execution_id: preservedExecutionId,
                      role: "assistant" as const,
                      content: visibleDraft,
                      intent: "streaming_placeholder",
                      model_used: "streaming",
                      created_at: nextPlaceholderAt,
                    }]),
                  ].sort((a, b) => messageTime(a) - messageTime(b));
                });
              }
              _resetDrain();
              full = "";
              if (ev.reason === "llm_retry") accumulatedToolCalls = [];
              setStreamBuf(visibleDraft);
              setBgPartialContent(visibleDraft);
              setToolStatus("응답 작성 중...");
              continue;
            } else if (ev.type === "retry_progress") {
              if (!isStale()) setToolStatus(ev.content || `⏳ 재시도 중 (${ev.attempt}/${ev.max_attempts})...`);
              continue;
            } else if (ev.type === "model_fallback") {
              if (!isStale()) setToolStatus(ev.content || `⚠️ ${ev.from_model} → ${ev.to_model} 전환 중...`);
              continue;
            } else if (ev.type === "task_plan") {
              if (!isStale()) {
                const planMsg = ev.content || "\u2705 요청을 수신했습니다. 분석 중...";
                setStreamBuf(planMsg);
                setToolStatus(planMsg);
              }
              continue;
            } else if (ev.type === "delta" && typeof ev.content === "string") {
              let deltaContent = ev.content;
              if (isProviderCapacityOrLimitText(deltaContent)) {
                if (!isStale()) setToolStatus("응답 작성 중...");
                continue;
              }
              if (deltaContent.includes("[SCREEN_CAPTURE_REQUEST]")) {
                aiCaptureRequestedRef.current = true;
                deltaContent = deltaContent.replace(/\[SCREEN_CAPTURE_REQUEST\]/g, "");
              }
              const nextFull = appendSseDeltaWithoutReplayDuplication(full, deltaContent);
              const appendedDelta = nextFull.length > full.length ? nextFull.slice(full.length) : "";
              full = nextFull;
              // Phase4: 버퍼에 토큰 추가 → 드레인 타이머가 30ms 간격으로 표시
              if (appendedDelta) {
                _tokenQueue.push(appendedDelta);
                _startDrain();
              }
              if (toolStatusRef.current && !isStale()) setToolStatus(null);
            } else if (ev.type === "token" && typeof ev.text === "string") {
              // legacy fallback
              full = appendSseDeltaWithoutReplayDuplication(full, ev.text);
              if (!isStale()) setStreamBuf(full);
            } else if (ev.type === "done") {
              streamGotFinal = true;
              let locallyRenderedFinalAiId: string | null = null;
              let localFinalMessageForAlert: ChatMessage | null = null;
              finalizingRef.current = true; setTimeout(() => { finalizingRef.current = false; }, 5000);  // P0-FIX: 5s lock (완료 알림 중복 방지)
              _stopDrain();  // Phase4: 버퍼 즉시 플러시
              setToolStatus(null);
              setToolLogs([]);
              setYellowWarning(null);
              setToolTurnInfo(null);
              // AADS-190: 세션 비용/턴 업데이트
              if (ev.session_cost) setSessionCost(ev.session_cost);
              if (ev.session_turns) setSessionTurns(ev.session_turns);
              // UX: 스트리밍 완료 시 아티팩트 자동 갱신 + 신규 저장 토스트
              // 500ms 딜레이: 서버 DB 저장 완료 대기 / 중복 호출 방지
              if (requestSessionId && !artifactFetchingRef.current) {
                artifactFetchingRef.current = true;
                if (artifactFetchTimerRef.current) clearTimeout(artifactFetchTimerRef.current);
                const sessionIdAtDone = requestSessionId;
                artifactFetchTimerRef.current = setTimeout(() => {
                  fetchSessionArtifactSnapshot(sessionIdAtDone)
                    .then((snapshot) => {
                      const newArtifacts = snapshot.items;
                      setArtifacts((prev) => {
                        const prevIds = new Set(prev.map((a) => a.id));
                        const visibleArtifacts = retainArtifactWindow(newArtifacts);
                        const added = visibleArtifacts.filter((a) => !prevIds.has(a.id));
                        setArtifactListTruncated(snapshot.truncated);
                        if (added.length > 0) {
                          const typeLabels: Record<string, string> = {
                            report: "📄 보고서가 저장되었습니다",
                            text: "📄 보고서가 저장되었습니다",
                            code: "💻 코드가 저장되었습니다",
                            chart: "📊 차트가 저장되었습니다",
                            image: "🖼️ 이미지가 저장되었습니다",
                            file: "📎 파일이 저장되었습니다",
                            table: "📋 테이블이 저장되었습니다",
                            html_preview: "🖼️ HTML 미리보기가 저장되었습니다",
                            task_card: "📋 작업 카드가 저장되었습니다",
                          };
                          const firstType = added[0].artifact_type;
                          const msg = typeLabels[firstType] ?? "📁 아티팩트가 저장되었습니다";
                          if (firstType === "html_preview") {
                            setArtifactTab("html_preview");
                          }
                          setArtifactToast(msg);
                          if (artifactToastTimerRef.current) clearTimeout(artifactToastTimerRef.current);
                          artifactToastTimerRef.current = setTimeout(() => setArtifactToast(null), 3000);
                        }
                        return visibleArtifacts;
                      });
                    })
                    .catch(() => {})
                    .finally(() => { artifactFetchingRef.current = false; });
                }, 500);
              }
              // full이 비어있으면 빈 버블 방지 — 도구만 실행된 경우
              if (full.trim()) {
                // ★ in-place 업데이트: placeholder를 최종 응답으로 교체 (새 버블 방지)
                locallyRenderedFinalAiId = typeof ev.message_id === "string" ? ev.message_id : null;
                localFinalMessageForAlert = locallyRenderedFinalAiId
                  ? {
                    id: locallyRenderedFinalAiId,
                    session_id: requestSessionId!,
                    execution_id: currentExecutionIdRef.current || undefined,
                    role: "assistant" as const,
                    content: full,
                    model_used: ev.model || undefined,
                    requested_model: ev.requested_model || undefined,
                    fallback_reason: ev.fallback_reason || undefined,
                    intent: ev.intent || undefined,
                    created_at: new Date().toISOString(),
                  }
                  : null;
                setMessagesPreservingViewport((prev) => {
                  const existingPh = prev.find(m => m.intent === "streaming_placeholder");
                  const hasPlaceholder = Boolean(existingPh);
                  const finalMsg = {
                    id: hasPlaceholder
                      ? (existingPh?.id || `ai-${Date.now()}`)
                      : `ai-${Date.now()}`,
                    render_id: existingPh?.render_id || existingPh?.id,
                    session_id: requestSessionId!,
                    execution_id: currentExecutionIdRef.current || undefined,
                    role: "assistant" as const,
                    content: full,
                    model_used: ev.model || undefined,
                    requested_model: ev.requested_model || undefined,
                    fallback_reason: ev.fallback_reason || undefined,
                    intent: ev.intent || undefined,
                    input_tokens: ev.input_tokens || undefined,
                    output_tokens: ev.output_tokens || undefined,
                    cost_usd: ev.cost ? parseFloat(String(ev.cost)) : undefined,
                    duration_sec: ev.duration_sec || undefined,
                    duration_ms: ev.duration_ms || undefined,
                    response_duration_sec: ev.duration_sec || undefined,
                    response_duration_ms: ev.duration_ms || undefined,
                    quality_details: {
                      ...(existingPh ? qualityDetailsObject(existingPh) : {}),
                      response_duration_sec: ev.duration_sec || undefined,
                      response_duration_ms: ev.duration_ms || undefined,
                      duration_sec: ev.duration_sec || undefined,
                      duration_ms: ev.duration_ms || undefined,
                    },
                    confidence_label: ev.confidence_label || undefined,
                    tools_called: accumulatedToolCalls as ChatMessage["tools_called"],
                    has_tools: accumulatedToolCalls.length > 0,
                    tool_count: accumulatedToolCalls.filter((toolEv) => toolEv.type === "tool_use").length,
                    tool_names: Array.from(new Set(accumulatedToolCalls.map((toolEv) => String(toolEv.tool_name || "")).filter(Boolean))),
                    created_at: new Date().toISOString(),
                  };
                  return replaceStreamingPlaceholderWithFinal(prev, finalMsg);
                });
                requestServerFinalization(requestSessionId!);
              } else {
                // P0-FIX: tools-only → DB에서 최종 메시지 fetch (retry with backoff)
                requestServerFinalization(requestSessionId!, [0, 1500, 3000, 6000]);
              }
              // P0-FIX: setMessages 후 스트리밍 상태 클리어 (깜빡임 방지)
              mergeCooldownUntilRef.current = Date.now() + 5000;
              setStreamBuf("");
              setThinkingBuf("");
              setStreaming(false);
              streamingSessionRef.current = null;  // B2-FIX: done 이벤트 시 sessionRef 즉시 정리
              markAppliedInterruptsCompleted();
              // 완료 토스트는 서버 저장 메시지 ID가 확인된 최종 버블에만 표시한다.
              // DB 저장 ID가 없는 로컬 합성 버블은 직후 finalization/폴링에서 내용이 바뀔 수 있다.
              if (locallyRenderedFinalAiId) {
                showCompletionToastOnce(locallyRenderedFinalAiId, requestSessionId, currentExecutionIdRef.current, undefined, localFinalMessageForAlert);
              }
            } else if (RECOVERABLE_RESUME_EVENT_TYPES.has(String(ev.type))) {
              const errorReason = String(ev.reason || ev.type);
              const preserved = full || streamBufRef.current || bgPartialContentRef.current || String(ev.content || "");
              retryableStreamErrorHandled = true;
              _invisibleRecoveryActivated = true;
              _stopDrain();
              if (!isStale()) {
                pendingResponseSessions.current.add(requestSessionId!);
                setWaitingBgResponse(true);
                setBgPartialContent(preserved);
                setStreamBuf(preserved || streamBufRef.current || "");
                setThinkingBuf("");
                setStreaming(true);
                streamingSessionRef.current = requestSessionId!;
                setToolStatus("복구중");
                setToolLogs([]);
                setMessagesPreservingViewport((prev) => keepStreamingBubbleRecovering(prev, {
                  sessionId: requestSessionId!,
                  executionId: currentExecutionIdRef.current,
                  fallbackContent: preserved,
                  reason: errorReason,
                }));
                requestServerFinalization(requestSessionId!, [0, 1500, 3500]);
              }
              break;
            } else if (ev.type === "tool_use" && ev.tool_name) {
              accumulatedToolCalls = [
                ...accumulatedToolCalls,
                ...normalizeToolEventsForRender([{
                  type: "tool_use",
                  tool_name: ev.tool_name,
                  tool_use_id: ev.tool_use_id || "",
                  tool_input: ev.tool_input || {},
                }]),
              ];
              const toolIcons: Record<string, string> = {
                read_remote_file: "📄", read_github_file: "📄", list_remote_dir: "📁",
                write_remote_file: "✏️", patch_remote_file: "✏️",
                run_remote_command: "⚡", query_database: "🗄️", query_project_database: "🗄️",
                web_search: "🔍", web_search_brave: "🔍", jina_read: "🌐",
                crawl4ai_fetch: "🌐", deep_crawl: "🌐", deep_research: "🔬",
                health_check: "💊", get_all_service_status: "📊",
                pipeline_runner_submit: "🚀", delegate_to_agent: "🤖",
                save_note: "📝", recall_notes: "🧠",
              };
              const icon = toolIcons[ev.tool_name] || "🔧";
              const inp = ev.tool_input || {};
              const paramText = inp.path || inp.query || inp.url || inp.command
                || inp.file_path || inp.task || inp.project
                || (Object.values(inp).filter((v: unknown) => typeof v === "string")[0] as string)
                || "";
              const sub = paramText ? String(paramText).slice(0, 80) : undefined;
              if (!isStale()) {
                setToolLogs(prev => [...prev, { icon, text: `${ev.tool_name} 실행 중`, sub }]);
                setToolStatus(`${icon} ${ev.tool_name} 실행 중...`);
              }
            } else if (ev.type === "tool_result" && ev.tool_name) {
              const toolName = ev.tool_name;
              const canonicalRefs = canonicalReferencesFromTools([ev]);
              if (canonicalRefs.length && !isStale()) {
                setStreamCanonicalRefs(previous => ({ sessionId: requestSessionId,
                  documents: [...(previous?.sessionId === requestSessionId ? previous.documents : []), ...canonicalRefs].slice(-100) }));
              }
              accumulatedToolCalls = [
                ...accumulatedToolCalls,
                ...normalizeToolEventsForRender([{
                  type: "tool_result",
                  tool_name: ev.tool_name,
                  tool_use_id: ev.tool_use_id || "",
                  content: ev.content || "",
                  canonical_document_cards: ev.canonical_document_cards,
                  is_error: ev.is_error,
                  error_type: ev.error_type,
                  cancel_scope: ev.cancel_scope,
                  raw_error: ev.raw_error,
                }]),
              ];
              const resultPreview = ev.content ? String(ev.content).slice(0, 60).replace(/\n/g, " ") : "";
              const runConfirmation = parseRunConfirmationText(ev.content, content);
              if (runConfirmation && requestSessionId && !isStale()) {
                setRunConfirmCards((prev) => (
                  prev.some((c) => c.confirmation.draftId === runConfirmation.draftId)
                    ? prev
                    : [...prev, { confirmation: runConfirmation, sessionId: requestSessionId }].slice(-3)
                ));
                scrollToMessagesBottom(false);
              }
              if (!isStale()) {
                setToolLogs(prev => {
                  const updated = [...prev];
                  const lastIdx = [...updated].reverse().findIndex(l => l.text.includes(toolName));
                  if (lastIdx >= 0) {
                    const realIdx = updated.length - 1 - lastIdx;
                    updated[realIdx] = { ...updated[realIdx], icon: "✅", text: `${ev.tool_name} 완료`, sub: resultPreview || undefined };
                  }
                  return updated;
                });
                setToolStatus(`✅ ${ev.tool_name} 완료 — 응답 생성 중...`);
              }
            } else if (ev.type === "thinking" && (ev.thinking || ev.content)) {
              // P1-FIX: backend yields {type:'thinking', thinking:'...'} — old code only saw ev.content
              setToolStatus("💭 사고 중...");
              const thinkText = String(ev.thinking || ev.content || "");
              if (!isStale() && thinkText) setThinkingBuf(prev => prev + thinkText);
            } else if (ev.type === "sdk_session") {
              setToolStatus("🤖 Agent SDK 연결됨");
            } else if (ev.type === "sdk_complete") {
              setToolStatus(null);
            } else if (ev.type === "diff_preview") {
              diffApproval.onDiffPreview({
                type: "diff_preview",
                file_path: ev.file_path || "",
                tool_use_id: ev.tool_use_id || "",
                original_content: ev.original_content,
                modified_content: ev.modified_content,
              });
            } else if (ev.type === "message_done" && ev.message) {
              // legacy fallback
              streamGotFinal = true;
              setStreamBuf("");
              setStreaming(false);
              setToolStatus(null);
              // ★ in-place 업데이트
              setMessagesPreservingViewport((prev) => {
                const eventMessage = ev.message as ChatMessage;
                const mergedMessage = {
                  ...eventMessage,
                  tools_called: normalizeToolEventsForRender(eventMessage.tools_called).length > 0
                    ? eventMessage.tools_called
                    : accumulatedToolCalls as ChatMessage["tools_called"],
                  has_tools: Boolean(eventMessage.has_tools) || accumulatedToolCalls.length > 0,
                  tool_count: eventMessage.tool_count ?? accumulatedToolCalls.filter((toolEv) => toolEv.type === "tool_use").length,
                  tool_names: eventMessage.tool_names ?? Array.from(new Set(accumulatedToolCalls.map((toolEv) => String(toolEv.tool_name || "")).filter(Boolean))),
                } as ChatMessage;
                return replaceStreamingPlaceholderWithFinal(prev, mergedMessage);
              });
              markAppliedInterruptsCompleted();
              if (requestSessionId) {
                mergeCooldownUntilRef.current = Date.now() + 5000;
                requestServerFinalization(requestSessionId, [0, 500, 1500, 3500]);
              }
              break; // done → for 루프 탈출
            } else if (ev.type === "yellow_limit") {
              // Yellow 도구 연속 실행 경고
              setYellowWarning(ev.content || `쓰기 도구 연속 ${ev.consecutive_count || 5}회 호출`);
            } else if (ev.type === "tool_turn_limit") {
              // 도구 턴 한도 자동 연장 알림
              setToolTurnInfo(ev.content || `도구 턴 ${ev.current_turn}회 → ${ev.extended_to}회 연장`);
            } else if (ev.type === "interrupt_applied") {
              // CEO 인터럽트가 LLM에 반영됨 → 큐에서 해당 지시 제거 (완료 후 중복 전송 방지)
              const applied = String(ev.content || "");
              if (msgQueueRef.current.length > 0) {
                const idx = msgQueueRef.current.findIndex((item) =>
                  item === applied || item.startsWith(applied) || applied.startsWith(item.slice(0, 100))
                );
                if (idx >= 0) msgQueueRef.current.splice(idx, 1);
                else msgQueueRef.current.shift();
              }
              // 무조건 큐 카운트 동기화 (배지 확실 해제)
              setQueueCount(msgQueueRef.current.length);
              updateInterruptBubbleStatus(applied, "interrupt_applied");
              // 토스트로만 알림 (assistant 메시지 추가 안 함 → 중복 방지)
              setYellowWarning(`✅ 추가 지시 반영됨 (대기 ${msgQueueRef.current.length}건)`);
              if (yellowWarningTimerRef.current) clearTimeout(yellowWarningTimerRef.current);
              yellowWarningTimerRef.current = setTimeout(() => setYellowWarning(null), 3000);
            } else if (ev.type === "error") {
              const recoverable = ev.recoverable !== false;
              const errorReason = String(ev.reason || ev.error_code || "recoverable_stream_error");
              const preserved = full || streamBufRef.current || bgPartialContentRef.current || String(ev.content || "");
              if (recoverable) {
                retryableStreamErrorHandled = true;
                _invisibleRecoveryActivated = true;
                _stopDrain();
                if (!isStale()) {
                  pendingResponseSessions.current.add(requestSessionId!);
                  setWaitingBgResponse(true);
                  setBgPartialContent(preserved);
                  setStreamBuf(preserved || streamBufRef.current || "");
                  setThinkingBuf("");
                  setStreaming(true);
                  streamingSessionRef.current = requestSessionId!;
                  setToolStatus("복구중");
                  setMessagesPreservingViewport((prev) => keepStreamingBubbleRecovering(prev, {
                    sessionId: requestSessionId!,
                    executionId: currentExecutionIdRef.current,
                    fallbackContent: preserved,
                    reason: errorReason,
                  }));
                  requestServerFinalization(requestSessionId!, [0, 1500, 3500]);
                }
                break;
              }
              // 서버 재시작/LLM 장애 → Invisible Recovery로 처리 (버블 생성 없이 자동 복구)
              if (!isStale()) setToolStatus("응답 작성 중...");
              sseError = new Error("SSE_SERVER_RESTART");
            }
          } catch {
            // ignore malformed SSE lines (JSON parse 실패 등)
          }
          // SSE error 이벤트는 outer catch로 전파
          if (sseError) throw sseError;
        }
        if (retryableStreamErrorHandled) break;
        if (streamGotFinal) break; // done 이벤트 수신 → while 루프 탈출
      }
      endSend();
      directEventStream.finish();
      if (!streamGotFinal && !isStale()) chatRuntimeRef.current.setTransport("reconnecting", "direct");

      if (retryableStreamErrorHandled) return;

      // AI 트리거 캡처: AI가 [SCREEN_CAPTURE_REQUEST]를 응답에 포함한 경우 자동 캡처 + 재전송
      if (streamGotFinal && aiCaptureRequestedRef.current && !isStale()) {
        aiCaptureRequestedRef.current = false;
        const captureFile = screenContextRef.current;
        if (captureFile) {
          // 연속 캡처에서 이미 저장된 파일 사용
          screenContextRef.current = null;
          setTimeout(async () => {
            try {
              const b64 = await fileToBase64(captureFile);
              pendingAttachments.current.push({ type: "image", name: captureFile.name, media_type: "image/png", base64: b64 });
              sendMessage("[AI 요청 화면 캡처]");
            } catch { /* ignore */ }
          }, 300);
        } else {
          // 연속 캡처 미사용 시 즉시 캡처 → screenContextRef 업데이트 대기 → 자동 전송
          chatInputRef.current?.captureNow();
          setTimeout(async () => {
            const f = screenContextRef.current;
            if (f) {
              screenContextRef.current = null;
              try {
                const b64 = await fileToBase64(f);
                pendingAttachments.current.push({ type: "image", name: f.name, media_type: "image/png", base64: b64 });
                sendMessage("[AI 요청 화면 캡처]");
              } catch { /* ignore */ }
            }
          }, 1000);
        }
      }

      if (isStale()) { /* 세션 전환됨 — UI 업데이트 안 함 */ }
      else if (!streamGotFinal && full) {
        setStreamBuf("");
        setMessagesPreservingViewport((prev) => {
          const hasPlaceholder = prev.some((message) => message.intent === "streaming_placeholder");
          if (hasPlaceholder) {
            return prev.map((message) => (
              message.intent === "streaming_placeholder"
                ? {
                  ...message,
                  execution_id: message.execution_id || currentExecutionIdRef.current || undefined,
                  content: full || message.content,
                  tools_called: (accumulatedToolCalls.length > 0 ? accumulatedToolCalls : message.tools_called) as ChatMessage["tools_called"],
                  has_tools: Boolean(message.has_tools) || accumulatedToolCalls.length > 0,
                  tool_count: message.tool_count ?? accumulatedToolCalls.filter((toolEv) => toolEv.type === "tool_use").length,
                  tool_names: message.tool_names ?? Array.from(new Set(accumulatedToolCalls.map((toolEv) => String(toolEv.tool_name || "")).filter(Boolean))),
                }
                : message
            ));
          }
          return [
            ...prev,
            {
              id: `ai-streaming-recovery-${Date.now()}`,
              session_id: requestSessionId!,
              execution_id: currentExecutionIdRef.current || undefined,
              role: "assistant" as const,
              content: full,
              intent: "streaming_placeholder",
              tools_called: accumulatedToolCalls as ChatMessage["tools_called"],
              has_tools: accumulatedToolCalls.length > 0,
              tool_count: accumulatedToolCalls.filter((toolEv) => toolEv.type === "tool_use").length,
              tool_names: Array.from(new Set(accumulatedToolCalls.map((toolEv) => String(toolEv.tool_name || "")).filter(Boolean))),
              created_at: new Date().toISOString(),
            },
          ].sort((a, b) => messageTime(a) - messageTime(b));
        });
        mergeCooldownUntilRef.current = Date.now() + 5000;
        // SSE 무음 종료 — 서버가 응답을 이어서 생성 중일 수 있으므로 폴링 활성화
        if (sessionId && !streamGotFinal) {
          _invisibleRecoveryActivated = true;
          setWaitingBgResponse(true);
          pendingResponseSessions.current.add(sessionId);
          setToolStatus("응답 작성 중...");
          if (waitingBgTimeoutRef.current) clearTimeout(waitingBgTimeoutRef.current);
          waitingBgTimeoutRef.current = setTimeout(() => {
            setWaitingBgResponse(false); setBgPartialContent("");
            pendingResponseSessions.current.delete(sessionId!);
            setToolStatus(null);
          }, 60000);  // 1분 후 자동 해제
        }
      } else if (!streamGotFinal && !full) {
        // 도구만 실행되고 텍스트 없이 스트림 종료 — DB에서 응답 복구 시도
        setStreamBuf("");
        setToolStatus("응답 작성 중...");
        for (let retry = 0; retry < 3; retry++) {
          await new Promise((r) => setTimeout(r, 3000 * (retry + 1)));
          try {
            const msgs = await chatApi<ChatMessage[]>(
              `/chat/messages?session_id=${requestSessionId}&limit=5&sort=desc&include_streaming=true`
            ).then((items) => surfaceDbSavedStreamingPlaceholders(items, { fallbackContent: streamBufRef.current, executionId: currentExecutionIdRef.current }));
            const aiMsg = msgs.find((m) => isFinalAssistantMessage(m));
            if (aiMsg) {
              setMessagesPreservingViewport((prev) => replaceStreamingPlaceholderWithFinal(prev, aiMsg));
              mergeCooldownUntilRef.current = Date.now() + 5000;
              break;
            }
          } catch { /* retry */ }
        }
        setToolStatus(null);
      }
    } catch (e: unknown) {
      endSend();
      streamGotFinal = false;
      const err = e as Error;
      const isAbort = err.name === "AbortError";
      const isNetwork = err.message?.includes("fetch") || err.message?.includes("network") || err.message?.includes("Failed") || err.message === "SSE_SERVER_RESTART";
      // 세션 전환으로 인한 abort → 이전 응답을 새 세션에 추가하지 않음
      if (sessionSwitchRef.current) {
        sessionSwitchRef.current = false;
        return;
      }
      if (isAbort && userStopRequestedRef.current) {
        return;
      }
      if (isAbort || isNetwork) {
        // ── Invisible Recovery: 같은 버블 유지 + 무음 재연결 ──
        // SSE가 끊겨도 streaming=true 유지, streamBuf에 기존 텍스트 보존 (버블 사라짐 방지)
        // toolStatus는 설정하지 않음 (무음 재연결)
        const frozenContent = full;  // 끊기 직전까지의 텍스트 캡처
        // PERSIST-FIX: SSE 끊김 즉시 message content에 캡처 (버블 사라짐 방지)
        if (frozenContent) {
          setMessagesPreservingViewport(prev => prev.map(m =>
            m.intent === "streaming_placeholder" ? { ...m, content: frozenContent } : m
          ));
        }
        // A-2: 복구 중 표시 (사용자에게 끊김 대신 "복구 중" 인식)
        if (!isStale()) setToolStatus("응답 작성 중...");
        // streaming=true 유지 → AI 버블 그대로 보임

        if (sessionId) {
          pendingResponseSessions.current.add(sessionId);
        }

        // SSE resume 시도 — 서버 UP까지 무한 재시도 (최대 5분)
        let resumed = false;
        let skipToPolling = false;
        let resumeReceivedDelta = false;
        const resumeStartTime = Date.now();
        const MAX_RESUME_DURATION = 300000; // 5분(300초)

        let _resumeRetryCount = 0;
        while (!resumed && !streamGotFinal && !isStale() && !skipToPolling) {
          // exponential backoff: 2s, 4s, 8s, 16s, max 30s
          if (_resumeRetryCount > 0) {
            const _backoffMs = Math.min(2000 * Math.pow(2, _resumeRetryCount - 1), 30000);
            await new Promise(r => setTimeout(r, _backoffMs));
          }
          _resumeRetryCount++;
          // 5분 초과 시 안내 메시지 후 종료
          if (Date.now() - resumeStartTime > MAX_RESUME_DURATION) {
            if (!isStale()) {
                  setMessagesPreservingViewport(prev => prev.map((m) =>
                    m.intent === "streaming_placeholder"
                      ? convertDraftMessage(m, {
                        fallbackContent: frozenContent,
                    note: "🔧 서버 점검 중입니다. 잠시 후 새로고침해주세요.",
                  }) || m
                  : m
              ));
              setStreaming(false);
              setStreamBuf("");
              setToolStatus(null);
            }
            break;
          }

          try {
            const resumeAbort = new AbortController();
            const resumeTimeout = setTimeout(() => resumeAbort.abort(), 120000);
            let resumeResp: Response;
            try {
              const knownLastEventId = chatRuntimeRef.current.snapshot.cursors.lastAppliedEventId.trim();
              const resumeUrl = currentExecutionIdRef.current && knownLastEventId
                ? `${BASE_URL}/chat/executions/${currentExecutionIdRef.current}/events?last_event_id=${encodeURIComponent(knownLastEventId)}`
                : `${BASE_URL}/chat/sessions/${sessionId}/stream-resume?offset=${full.length}&last_event_id=${encodeURIComponent(knownLastEventId)}`;
              resumeResp = await fetch(
                resumeUrl,
                { credentials: "include", headers: authHdrs(), signal: resumeAbort.signal }
              );
            } catch (resumeFetchErr) {
              clearTimeout(resumeTimeout);
              throw resumeFetchErr;
            }
            clearTimeout(resumeTimeout);
            if (!resumeResp.ok || !resumeResp.body) throw new Error("resume failed");

            const resumeReader = resumeResp.body.getReader();
            const resumeEventStream = chatRuntimeRef.current.createEventStream("resume");
            chatRuntimeRef.current.setTransport("connecting", "resume");

            while (true) {
              const { done: rDone, value: rVal } = await resumeReader.read();
              if (rDone) break;
              for (const parsedEvent of resumeEventStream.push(rVal)) {
                if (parsedEvent.status !== "applied") continue;
                const rev = parsedEvent.event.legacy;
                try {
                  if (rev.type === "delta" && rev.content) {
                    if (isProviderCapacityOrLimitText(String(rev.content))) {
                      if (!isStale()) setToolStatus("응답 작성 중...");
                      continue;
                    }
                    full = appendSseDeltaWithoutReplayDuplication(full, rev.content);
                    if (!isStale()) {
                      setStreamBuf(full);
                      setToolStatus(null); // 재연결 성공 — 인디케이터 제거
                    }
                    resumeReceivedDelta = true;
                  } else if (rev.type === "resume_done") {
                    streamGotFinal = true;
                    setToolStatus(null);
                    if (full.trim()) {
                      // ★ in-place 업데이트: placeholder를 최종 응답으로 교체
                      setMessagesPreservingViewport((prev) => replaceStreamingPlaceholderWithFinal(prev, {
                        id: `ai-${Date.now()}`,
                        session_id: sessionId!,
                        role: "assistant" as const,
                        content: full,
                        created_at: new Date().toISOString(),
                      }));
                      mergeCooldownUntilRef.current = Date.now() + 5000;
                      setStreamBuf("");
                      setStreaming(false);
                      streamingSessionRef.current = null;  // B4-FIX: resume 성공 시 sessionRef 정리
                    } else {
                      setStreamBuf(""); setStreaming(false);
                      streamingSessionRef.current = null;  // B4-FIX: resume 성공 시 sessionRef 정리
                    }
                    resumed = true;
                    break;
                  } else if (rev.type === "resume_generating") {
                    // 서버에서 아직 생성 중 — 폴링 전환
                    skipToPolling = true;
                    break;
                  } else if (rev.type === "resume_unavailable" || rev.type === "resume_timeout") {
                    skipToPolling = true;
                    break;
                  } else if (rev.type === "heartbeat") {
                    // heartbeat 수신 = 서버 생존 확인, 무음 유지
                    if (rev.tool_count && rev.last_tool) {
                      setToolStatus(`🔧 ${rev.last_tool} 실행 중... (도구 ${rev.tool_count}회)`);
                    }
                  }
                } catch { /* skip malformed */ }
              }
              if (streamGotFinal) break;
            }
            resumeEventStream.finish();
            if (!streamGotFinal && !isStale()) chatRuntimeRef.current.setTransport("reconnecting", "resume");
            if (resumeReceivedDelta && !streamGotFinal) {
              skipToPolling = true;
            }
            if (resumed) break;
          } catch {
            // 재연결 실패 → health-check 폴링으로 서버 UP 대기
            if (!isStale()) setToolStatus("응답 작성 중...");

            // health-check 폴링 (2초 간격, 서버 UP까지)
            let serverUp = false;
            while (!serverUp && !isStale() && (Date.now() - resumeStartTime < MAX_RESUME_DURATION)) {
              await new Promise(r => setTimeout(r, 2000));
              if (isStale()) break;
              try {
                const hcAbort = new AbortController();
                const hcTimeout = setTimeout(() => hcAbort.abort(), 3000);
                const hcResp = await fetch(
                  `/api/v1/ops/health-check`,
                  { signal: hcAbort.signal }
                );
                clearTimeout(hcTimeout);
                if (hcResp.ok) { serverUp = true; }
              } catch { /* server still down */ }
            }
            if (!serverUp || isStale()) break;
            // 서버 UP 감지 — 즉시 재시도 (백오프 없이)
          }
        }

        // resume 실패 → polling 모드 전환 (Invisible: 같은 버블에서 partial_content 이어쓰기)
        if (!resumed && !streamGotFinal) {
          // A-3: frozenContent를 streamBuf에 유지 (버블 사라짐 방지)
          // 드레인 타이머는 try 스코프에서 종료되었으므로 직접 설정
          if (!isStale()) setStreamBuf(frozenContent);

          // waitingBgResponse 활성화하되 streaming도 유지 → 폴링이 partial_content를 streamBuf에 주입
          setWaitingBgResponse(true);
          _invisibleRecoveryActivated = true;
          setBgPartialContent(frozenContent);  // 폴링에서 비교 기준점
          if (sessionId && !isStale()) {
            requestResumeOnce(sessionId)
              .then((r) => {
                if (r?.resumed && !isStale()) {
                  setToolStatus("응답 작성 중...");
                }
              })
              .catch(() => {});
          }
          if (waitingBgTimeoutRef.current) clearTimeout(waitingBgTimeoutRef.current);
          waitingBgTimeoutRef.current = setTimeout(() => {
            pendingResponseSessions.current.delete(sessionId!);
            setWaitingBgResponse(false); setBgPartialContent("");
            // 자동 복구 대기 타임아웃은 사용자 중단이 아니다. 같은 버블을 진행 상태로 유지한다.
            setMessagesPreservingViewport((prev) => prev.map((m) =>
              m.intent === "streaming_placeholder"
                ? {
                  ...m,
                  content: m.content || "⏳ AI가 응답을 생성 중입니다...",
                  intent: "streaming_placeholder",
                  model_used: "streaming",
                }
                : m
            ));
            setStreaming(false);
            setStreamBuf("");
          }, RECOVERY_BUBBLE_TIMEOUT_MS);

          // last-response 폴백도 시도 (조용히)
          for (let retry = 0; retry < 3; retry++) {
            await new Promise((r) => setTimeout(r, 2000 * Math.pow(1.5, retry)));
            if (isStale()) break;
            try {
              const resp = await chatApi<{found: boolean; generating?: boolean; message?: ChatMessage}>(
                `/chat/sessions/${sessionId}/last-response`
              );
              // generating=true can be stale when the DB already has a saved
              // placeholder with content. Try the same DB merge fallback used
              // by the completion path before giving polling control back.
              if (resp.generating) {
                requestServerFinalization(sessionId, [0, 1500, 3500]);
                break;
              }
              if (resp.found && resp.message) {
                if (!frozenContent || resp.message.content.length > frozenContent.length) {
                  // ★ in-place 업데이트
                  if (!isStale()) setStreamBuf(resp.message.content);
                  setMessagesPreservingViewport((prev) => replaceStreamingPlaceholderWithFinal(prev, resp.message!));
                  mergeCooldownUntilRef.current = Date.now() + 5000;
                  requestServerFinalization(sessionId, [0, 1500]);
                  setStreaming(false);
                  setStreamBuf("");
                  setWaitingBgResponse(false); setBgPartialContent("");
                  markAppliedInterruptsCompleted();
                  streamGotFinal = true;
                }
                break;
              }
            } catch { /* retry */ }
          }
          // 최종 폴백 실패 시에도 버블 유지 — 서버 finalization/watchdog이 이어붙일 시간을 준다.
          if (!streamGotFinal && frozenContent) {
            _invisibleRecoveryActivated = true;
            pendingResponseSessions.current.add(sessionId!);
            setWaitingBgResponse(true);
            setBgPartialContent(frozenContent);
            setStreamBuf(frozenContent);
            setThinkingBuf("");
            setStreaming(true);
            streamingSessionRef.current = sessionId!;
            setToolStatus("복구중");
            setMessagesPreservingViewport((prev) => keepStreamingBubbleRecovering(prev, {
              sessionId: sessionId!,
              executionId: currentExecutionIdRef.current,
              fallbackContent: frozenContent,
              reason: "resume_polling_exhausted",
            }));
            requestServerFinalization(sessionId!, [0, 1500, 3500]);
          }
        }
      } else {
          setMessagesPreservingViewport((prev) => [
            ...prev,
            {
              id: `err-${Date.now()}`,
            session_id: sessionId!,
            role: "assistant",
            content: `⚠️ 오류: ${err.message}`,
          },
        ]);
      }
    } finally {
      endSend();
      clearTimeout(sseTimeout);
      clearTimeout(maxStreamTimeout);
      registerMockupIntake();
      // Invisible Recovery: waitingBgResponse 활성화 중이면 streaming 유지 (버블 보존)
      // 폴링이 just_completed 감지 시 streaming을 해제함
      const _isInvisibleRecovery = !streamGotFinal && (_invisibleRecoveryActivated || waitingBgRef.current);  // B3-FIX: 완료 시 항상 cleanup
      if (streamingSessionRef.current === sessionId) {
        if (!_isInvisibleRecovery) streamingSessionRef.current = null;  // invisible recovery 시 유지
        if (!_isInvisibleRecovery) {
          setStreaming(false);
          setStreamBuf("");
        } else {
          // invisible recovery: 폴링이 완료 감지할 때까지 streaming 유지
          // 하지만 30초 안전장치 — 폴링도 실패하면 강제 해제
          if (waitingBgTimeoutRef.current) clearTimeout(waitingBgTimeoutRef.current);
          waitingBgTimeoutRef.current = setTimeout(() => {
            if (waitingBgRef.current || streamingRef.current) {
              setWaitingBgResponse(false);
              setBgPartialContent("");
              streamingSessionRef.current = null;
              setMessagesPreservingViewport((prev) => prev.map((m) =>
                m.intent === "streaming_placeholder"
                  ? {
                    ...m,
                    content: m.content || "⏳ AI가 응답을 생성 중입니다...",
                    intent: "streaming_placeholder",
                    model_used: "streaming",
                  }
                  : m
              ));
              setStreaming(false);
              setStreamBuf("");
            }
          }, RECOVERY_BUBBLE_TIMEOUT_MS);
        }
      }
      setToolStatus(null);
      if (!isStale() && !_isInvisibleRecovery) {
        // streaming_placeholder 잔여물 정리 — 내용 있으면 버블 유지 (사라짐 방지)
        setMessagesPreservingViewport((prev) => {
          const capturedBuf = streamBufRef.current;
          const capturedThinking = thinkingBufRef.current;
          const cleanupAt = Date.now();
          return prev.map((m) => {
            if (m.intent !== "streaming_placeholder") return m;
            const preserved = capturedBuf || m.content || "";
            const preservedThinking = capturedThinking || m.thinking_summary || "";
            if (preserved.trim() || preservedThinking.trim()) {
              if (shouldKeepDraftAsRecovering(m, cleanupAt)) {
                return {
                  ...m,
                  content: preserved,
                  thinking_summary: preservedThinking || m.thinking_summary,
                  intent: "streaming_placeholder",
                  model_used: "streaming",
                };
              }
              return {
                ...m,
                content: preserved,
                thinking_summary: preservedThinking || m.thinking_summary,
                intent: "streaming_placeholder",
                model_used: "streaming",
              };
            }
            if (shouldKeepDraftAsRecovering(m, cleanupAt)) {
              return {
                ...m,
                content: m.content || "⏳ AI가 응답을 생성 중입니다...",
                intent: "streaming_placeholder",
                model_used: "streaming",
              };
            }
            return null;
          }).filter(Boolean) as ChatMessage[];
        });

        // P1-FIX: SSE 종료 직후 즉시 just_completed 체크 (interval 대기 없이)
        // 백그라운드 완료 메시지를 놓치지 않도록 300ms/2s/5s 3회 원샷 체크
        if (sessionId) {
          const _sid = sessionId;
          const _checkCompletion = async (delay: number) => {
            await new Promise((r) => setTimeout(r, delay));
            if (activeSessionRef.current !== _sid) return;
            try {
              const ss = await chatApi<StreamingStatusPayload>(streamingStatusPathFor(_sid));
              observeStreamingStatusRuntime(_sid, ss);
              const statusExecutionId = ss.execution_id || currentExecutionIdRef.current;
              const alreadySettled = isExecutionSettled(_sid, statusExecutionId);
              if (isCompletionStatusReadyForUi(ss)) markExecutionSettled(_sid, statusExecutionId);
              if (ss.execution_id && !alreadySettled) currentExecutionIdRef.current = ss.execution_id;
              if (ss.just_completed) {
                pendingResponseSessions.current.delete(_sid);
                setWaitingBgResponse(false); setBgPartialContent("");
                const freshMsgs = await chatApi<ChatMessage[]>(`/chat/messages?session_id=${_sid}&limit=50&sort=desc&include_streaming=true`)
                  .then(msgs => surfaceDbSavedStreamingPlaceholders(msgs, { fallbackContent: streamBufRef.current, executionId: currentExecutionIdRef.current }).reverse());
                let completedAi: ChatMessage | undefined;
                if (freshMsgs) {
                  const filtered = freshMsgs;
                  if (filtered.length > 0) {
                    const latestAi = (
                      ss.final_message_id
                        ? filtered.find((m) => m.id === ss.final_message_id && isFinalAssistantMessage(m))
                        : undefined
                    ) || latestFinalAssistantForExecution(filtered, statusExecutionId || ss.execution_id || currentExecutionIdRef.current);
                    if (latestAi) {
                      completedAi = latestAi;
                      setMessagesPreservingViewport(prev => replaceStreamingPlaceholderWithFinal(prev, latestAi));
                    } else {
                      setMessagesPreservingViewport(prev => mergeServerMessagesPreservingLocal(prev, filtered));
                    }
                    requestServerFinalization(_sid, [0, 1500]);
                  }
                }
                if (!completedAi) {
                  pendingResponseSessions.current.delete(_sid);
                  setWaitingBgResponse(false);
                  setBgPartialContent("");
                  setStreaming(false);
                  setStreamBuf("");
                  setToolStatus(null);
                  if (streamingSessionRef.current === _sid) streamingSessionRef.current = null;
                  setMessagesPreservingViewport((prev) => markStreamingAsRetryableIncomplete(prev, {
                    sessionId: _sid,
                    executionId: statusExecutionId || ss.execution_id || currentExecutionIdRef.current,
                    fallbackContent: streamBufRef.current || bgPartialContentRef.current,
                    reason: "completion_without_visible_final_message",
                  }));
                  showInterruptionAlertOnce(
                    statusExecutionId || ss.execution_id || currentExecutionIdRef.current || `retryable-${_sid}`,
                    _sid,
                    "완료 신호와 최종 버블 연결이 맞지 않아 이어서 작성할 수 있습니다.",
                  );
                  return;
                }
                markCompletionSeen(_sid, ss);
                markExecutionSettled(_sid, completedAi.execution_id || statusExecutionId);
                if (streamingSessionRef.current === _sid) streamingSessionRef.current = null;
                setStreaming(false);
                setStreamBuf("");
                markAppliedInterruptsCompleted();
                void refreshTodos(_sid);
                // 자동 트리거(시스템 메시지) 응답이면 토스트 생략
                const _lastUser1696 = freshMsgs?.slice().reverse().find((m: ChatMessage) => m.role === "user");
                const _lastAi1696 = completedAi;
                if (!isAutoTriggerResponse(_lastUser1696, _lastAi1696)) {
                  showCompletionToastOnce(_lastAi1696?.id, _sid, statusExecutionId || ss.execution_id || currentExecutionIdRef.current, ss.completion_token, _lastAi1696);
                }
              }
            } catch { /* 원샷 체크 실패 — 기존 interval 폴링이 대신 감지 */ }
          };
          void _checkCompletion(300);
          void _checkCompletion(2000);
          void _checkCompletion(5000);
        }

        setQueueCount(msgQueueRef.current.length);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    captureMessageViewportAnchor,
    createSession,
    isExecutionSettled,
    markCompletionSeen,
    markExecutionSettled,
    mergeLatestAssistantFromServer,
    requestResumeOnce,
    requestServerFinalization,
    restoreMessageViewportAnchor,
    settleScrollAfterMessageMerge,
    setMessagesPreservingViewport,
    chatViewportController,
    showCompletionToastOnce,
    streamingStatusPathFor,
    recordPendingDirectiveSent,
  ]);

  function stopStreaming() {
    const sid = activeSessionObjRef.current?.id || activeSessionRef.current || activeSession?.id;
    if (!sid || stopRequesting) return;
    userStopRequestedRef.current = true;
    setStopRequesting(true);
    chatRuntimeRef.current.observeExecutionStatus({
      executionId: currentExecutionIdRef.current,
      phase: "stopping",
    });
    const buf = streamBufRef.current || streamBuf || bgPartialContentRef.current || bgPartialContent || "";
    const stoppedContent = buf.trim()
      ? `${buf}\n\n_(응답 중지됨)_`
      : "응답 생성을 중지했습니다. 생성된 내용이 아직 없습니다.";
    const stoppedAt = new Date().toISOString();
    const stoppedExecutionId = currentExecutionIdRef.current || undefined;
    abortCtrl.current?.abort();
    setStreaming(false);
    setStreamBuf("");
    setThinkingBuf("");
    setWaitingBgResponse(false);
    setBgPartialContent("");
    setToolStatus(null);
    setToolLogs([]);
    setYellowWarning(null);
    setToolTurnInfo(null);
    pendingResponseSessions.current.delete(sid);
    // 중단 버튼은 현재 읽는 위치를 보존해야 한다. 강제 하단 이동은 상단 점프처럼 보인다.
    setMessagesPreservingViewport((prev) => {
      const hasPlaceholder = prev.some((m) => m.session_id === sid && isStreamingPlaceholderMessage(m));
      const stoppedId = hasPlaceholder
        ? (prev.find((m) => m.session_id === sid && isStreamingPlaceholderMessage(m))?.id || `stopped-${Date.now()}`)
        : `stopped-${Date.now()}`;
      const stoppedMsg: ChatMessage = {
        id: stoppedId,
        render_id: stoppedId,
        session_id: sid,
        execution_id: stoppedExecutionId,
        role: "assistant",
        content: stoppedContent,
        model_used: "stopped",
        created_at: stoppedAt,
      };
      if (hasPlaceholder) {
        return prev.map((m) => (
          m.session_id === sid && isStreamingPlaceholderMessage(m) ? stoppedMsg : m
        ));
      }
      return [...prev, stoppedMsg];
    });
    const stoppedAlertId = stoppedExecutionId || `stopped-${sid}`;
    showInterruptionAlertOnce(stoppedAlertId, sid, "사용자 요청으로 응답을 중지했습니다.");
    // 백엔드 프로세스도 강제 중단. 네트워크가 멈춰도 버튼 상태가 고착되지 않게 짧은 타임아웃을 둔다.
    const stopAbort = new AbortController();
    const stopTimeout = window.setTimeout(() => stopAbort.abort(), 8000);
    runChatCommand<{ stopped?: boolean }>({
        sessionId: sid,
        commandType: "stop",
        advertisedCapabilities: advertisedRuntimeCapabilitiesRef.current.get(sid) || [],
        signal: stopAbort.signal,
        legacyRequest: () => fetch(`${BASE_URL}/chat/sessions/${sid}/stop`, {
          method: "POST",
          credentials: "include",
          headers: { ...authHdrs() },
          signal: stopAbort.signal,
        }).then((res) => res.ok ? res.json() : Promise.reject(new Error(`stop failed ${res.status}`))),
      })
        .then((result) => {
          if (!result?.stopped) {
            console.warn("[chat-stop] backend did not confirm stop", { sessionId: sid, result });
          }
        })
        .catch((error) => {
          console.warn("[chat-stop] backend stop request failed", { sessionId: sid, error });
        })
        .finally(() => {
          window.clearTimeout(stopTimeout);
          if (activeSessionRef.current === sid) {
            setStopRequesting(false);
            window.setTimeout(() => { userStopRequestedRef.current = false; }, 1500);
          }
        });
    if (activeSession) {
      // 중지 후 DB에서 최신 상태를 한 번 fetch하여 동기화 (폴링 중복 방지)
      setTimeout(() => {
        if (activeSessionRef.current !== sid) return;
        chatApi<ChatMessage[]>(`/chat/messages?session_id=${sid}&limit=120&sort=desc&include_streaming=true`)
          .then((msgs) => msgs.reverse())
          .then((msgs) => {
            if (activeSessionRef.current !== sid) return;
            const filtered = surfaceDbSavedStreamingPlaceholders(msgs, { keepEmpty: true });
            // FIX: placeholder 삭제 금지 — stopped/interrupt 메시지가 있으면 유지하면서 DB 메시지와 병합
            setMessagesPreservingViewport((prev) => {
              const localMsgs = prev.filter((m) => m.id.startsWith("stopped-") || m.id.startsWith("interrupt-"));
              const dbIds = new Set(filtered.map((m) => m.id));
              // DB에 없는 로컬 메시지만 끝에 추가
              const merged = [...filtered, ...localMsgs.filter((m) => !dbIds.has(m.id))];
              return merged.sort(
                (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
              );
            });
          })
          .catch(() => {});
      }, 1500);
    }
  }

  /** 백그라운드 생성 중(waitingBgResponse) 전용 — 서버 /stop + 플래그·타이머 정리 (UI에 중지 버튼 없을 때 대비) */
  function stopBackgroundStreaming() {
    if (!activeSession || stopRequesting) return;
    setStopRequesting(true);
    chatRuntimeRef.current.observeExecutionStatus({
      executionId: currentExecutionIdRef.current,
      phase: "stopping",
    });
    if (waitingBgTimeoutRef.current) {
      clearTimeout(waitingBgTimeoutRef.current);
      waitingBgTimeoutRef.current = null;
    }
    setWaitingBgResponse(false);
    setBgPartialContent("");
    const sid = activeSession.id;
    const stopAbort = new AbortController();
    const stopTimeout = window.setTimeout(() => stopAbort.abort(), 8000);
    runChatCommand<{ stopped?: boolean }>({
      sessionId: sid,
      commandType: "stop",
      advertisedCapabilities: advertisedRuntimeCapabilitiesRef.current.get(sid) || [],
      signal: stopAbort.signal,
      legacyRequest: () => fetch(`${BASE_URL}/chat/sessions/${sid}/stop`, {
        method: "POST",
        credentials: "include",
        headers: { ...authHdrs() },
        signal: stopAbort.signal,
      }).then((response) => response.ok ? response.json() : Promise.reject(new Error(`stop failed ${response.status}`))),
    }).catch(() => {}).finally(() => {
      window.clearTimeout(stopTimeout);
      if (activeSessionRef.current === sid) {
        setStopRequesting(false);
        window.setTimeout(() => { userStopRequestedRef.current = false; }, 1500);
      }
    });
    setTimeout(() => {
      if (activeSessionRef.current !== sid) return;
      chatApi<{ messages: ChatMessage[]; has_more: boolean; next_cursor: string | null }>(`/chat/messages?session_id=${sid}&limit=120&include_streaming=true&fields=render`)
        .then((result) => result.messages)
        .then((msgs) => {
          if (activeSessionRef.current !== sid) return;
          const filtered = surfaceDbSavedStreamingPlaceholders(msgs, { keepEmpty: true });
          // FIX: placeholder 삭제 금지
          setMessagesPreservingViewport((prev) => {
            const localMsgs = prev.filter((m) => m.id.startsWith("stopped-") || m.id.startsWith("interrupt-"));
            const dbIds = new Set(filtered.map((m) => m.id));
            const merged = [...filtered, ...localMsgs.filter((m) => !dbIds.has(m.id))];
            return merged.sort(
              (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
            );
          });
        })
        .catch(() => {});
    }, 1200);
  }

  const replacementPendingRef = useRef(false);
  const prepareReplyReplacement = useCallback(async (sessionId: string) => {
    try {
      const allowed = await allowReplyReplacement({
        isCurrentSession: () => activeSessionRef.current === sessionId,
        isLocallyActive: () => streamingRef.current || waitingBgRef.current,
        readActive: async () => {
          const status = await chatApi<StreamingStatusPayload>(streamingStatusPathFor(sessionId));
          if (typeof status.is_streaming !== "boolean") throw new Error("Invalid streaming status");
          return status.is_streaming;
        },
        confirm: () => window.confirm("기존 응답이 아직 진행 중입니다. 현재 응답을 중단하고 다시 전송할까요? 취소하면 응답이 유지됩니다. 내용만 추가하려면 입력창에서 추가 지시를 보내세요."),
        stop: async () => {
          await runChatCommand({
            sessionId,
            commandType: "stop",
            advertisedCapabilities: advertisedRuntimeCapabilitiesRef.current.get(sessionId) || [],
            legacyRequest: () => chatApi(`/chat/sessions/${sessionId}/stop`, { method: "POST" }),
          });
        },
      });
      if (!allowed) return false;
      if (streamingRef.current || waitingBgRef.current) {
        const partial = streamBufRef.current || bgPartialContentRef.current;
        if (partial) setMessagesPreservingViewport(prev => prev.map(m =>
          m.session_id === sessionId && m.intent === "streaming_placeholder"
            ? { ...m, content: m.content.length > partial.length ? m.content : partial }
            : m
        ));
        userStopRequestedRef.current = true;
        abortCtrl.current?.abort();
        // Let the cancelled reader settle before a replacement takes ownership.
        await new Promise(resolve => window.setTimeout(resolve, 150));
        userStopRequestedRef.current = false;
        if (activeSessionRef.current !== sessionId) return false;
        streamingRef.current = false;
        waitingBgRef.current = false;
        streamingSessionRef.current = null;
        userStopRequestedRef.current = false;
        setStreaming(false);
        setWaitingBgResponse(false);
        setStreamBuf("");
        setToolStatus(null);
      }
      return true;
    } catch {
      setYellowWarning("진행 중인 응답 상태를 확인하지 못해 재전송하지 않았습니다. 기존 응답과 입력 내용은 유지됩니다.");
      return false;
    }
  }, [setMessagesPreservingViewport, streamingStatusPathFor]);

  // ── 방식A: 수정 후 재전송 ──
  const handleEditResend = useCallback(async (msgId: string, newContent: string) => {
    const sessionId = activeSessionObjRef.current?.id;
    if (!sessionId || replacementPendingRef.current) return;
    replacementPendingRef.current = true;
    try {
      if (!(await prepareReplyReplacement(sessionId))) return;
      // 1) 기존 메시지 + AI 응답 삭제
      const res = await fetch(`${BASE_URL}/chat/messages/${msgId}`, {
        method: "DELETE",
        credentials: "include",
        headers: { ...authHdrs() },
      });
      if (res.ok) {
        const data = await res.json();
        const deletedCount = data.deleted_count || 0;
        // 프론트에서도 해당 메시지 + 바로 다음 AI 메시지 제거
        setMessagesPreservingViewport((prev) => {
          const idx = prev.findIndex((m) => m.id === msgId);
          if (idx < 0) return prev;
          // 해당 메시지 + 바로 다음 assistant 메시지 제거
          const next = prev[idx + 1];
          const idsToRemove = new Set([msgId]);
          if (next && next.role === "assistant") idsToRemove.add(next.id);
          return prev.filter((m) => !idsToRemove.has(m.id));
        });
      }
      if (!res.ok) throw new Error(`메시지 수정 실패 (${res.status})`);
      // 2) 수정된 내용으로 재전송
      await sendMessage(newContent);
      setEditingMsgId(null);
      setEditText("");
    } catch {
      setYellowWarning("메시지 수정에 실패해 재전송하지 않았습니다. 입력 내용을 확인해 주세요.");
    } finally {
      replacementPendingRef.current = false;
    }
  }, [prepareReplyReplacement, sendMessage, setMessagesPreservingViewport]);

  // ── 메시지 삭제 (user: 메시지+AI응답 삭제, assistant: 해당 응답만 삭제) ──
  const handleDeleteMessage = useCallback(async (msgId: string, role: string) => {
    if (!confirm(role === "user" ? "이 메시지와 AI 응답을 삭제할까요?" : "이 응답을 삭제할까요?")) return;
    try {
      const res = await fetch(`${BASE_URL}/chat/messages/${msgId}`, {
        method: "DELETE",
        credentials: "include",
        headers: { ...authHdrs() },
      });
      if (res.ok) {
        setMessagesPreservingViewport((prev) => {
          if (role === "user") {
            const idx = prev.findIndex((m) => m.id === msgId);
            if (idx < 0) return prev;
            const idsToRemove = new Set([msgId]);
            const next = prev[idx + 1];
            if (next && next.role === "assistant") idsToRemove.add(next.id);
            return prev.filter((m) => !idsToRemove.has(m.id));
          } else {
            return prev.filter((m) => m.id !== msgId);
          }
        });
      }
    } catch {
    }
  }, [setMessagesPreservingViewport]);

  // ── AI 응답 재생성 (Regenerate) ──
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const handleRegenerate = useCallback(async (msgId: string, mode: "regenerate" | "continue" = "regenerate") => {
    const sessionId = activeSessionObjRef.current?.id;
    if (!sessionId || replacementPendingRef.current) return;
    replacementPendingRef.current = true;
    if (!(await prepareReplyReplacement(sessionId))) {
      replacementPendingRef.current = false;
      return;
    }
    const regenPlaceholderId = `ai-streaming-regen-${msgId}`;

    setRegeneratingId(msgId);
    setStreaming(true);
    setStreamBuf("");
    setThinkingBuf("");
    setToolLogs([]);
    streamingSessionRef.current = sessionId;
    chatRuntimeRef.current.beginExecution(null, "regenerate");
    setMessagesPreservingViewport((prev) => {
      if (prev.some((m) => m.id === regenPlaceholderId)) return prev;
      const placeholder: ChatMessage = {
        id: regenPlaceholderId,
        render_id: regenPlaceholderId,
        session_id: sessionId,
        role: "assistant",
        content: "⏳ 이어서 생성 중...",
        intent: "streaming_placeholder",
        created_at: new Date(Date.now() + 1).toISOString(),
      };
      const idx = prev.findIndex((m) => m.id === msgId);
      if (idx < 0) return [...prev, placeholder];
      const next = [...prev];
      next.splice(idx + 1, 0, placeholder);
      return next;
    });

    const requestSessionId = sessionId;
    const isStale = () => activeSessionRef.current !== requestSessionId;

    abortCtrl.current = new AbortController();
    let sseTimeout = setTimeout(() => { abortCtrl.current?.abort(); }, 150000);
    const resetSseTimeout = () => { clearTimeout(sseTimeout); sseTimeout = setTimeout(() => { abortCtrl.current?.abort(); }, 150000); };
    const maxStreamTimeout = setTimeout(() => { abortCtrl.current?.abort(); }, 3600000);

    let full = "";
    let regenGotFinal = false;
    try {
      const res = await fetch(`${BASE_URL}/chat/messages/${msgId}/regenerate?mode=${encodeURIComponent(mode)}${responseModeRef.current === "plan" ? "&response_mode=plan" : ""}`, {
        method: "POST",
        credentials: "include",
        headers: { ...authHdrs() },
        signal: abortCtrl.current.signal,
      });
      if (!res.ok) throw new Error(`서버 오류 (${res.status})`);

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No response body");

      const regenerateEventStream = chatRuntimeRef.current.createEventStream("regenerate");

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (isStale()) { reader.cancel(); break; }
        for (const parsedEvent of regenerateEventStream.push(value)) {
          if (isStale()) break;
          if (parsedEvent.status !== "applied") continue;
          const ev = parsedEvent.event.legacy;
          try {
            if (ev.type === "stream_start") {
              if (ev.execution_id) {
                currentExecutionIdRef.current = ev.execution_id;
                setMessagesPreservingViewport((prev) => reconcileMessagesForActiveStreaming(prev, {
                  sessionId,
                  executionId: ev.execution_id,
                  partialContent: full || streamBufRef.current || bgPartialContentRef.current,
                }));
              }
              resetSseTimeout();
              continue;
            }
            if (ev.type === "heartbeat") { resetSseTimeout(); continue; }
            resetSseTimeout();
            if (ev.type === "task_plan") {
              if (!isStale()) {
                const planMsg = ev.content || "\u2705 요청을 수신했습니다. 분석 중...";
                setStreamBuf(planMsg);
                setToolStatus(planMsg);
              }
              continue;
            }
            if (ev.type === "delta" && typeof ev.content === "string") {
              if (isProviderCapacityOrLimitText(ev.content)) {
                if (!isStale()) setToolStatus("응답 작성 중...");
                continue;
              }
              full = appendSseDeltaWithoutReplayDuplication(full, ev.content);
              if (!isStale()) setStreamBuf(full);
            } else if (ev.type === "token" && typeof ev.text === "string") {
              full = appendSseDeltaWithoutReplayDuplication(full, ev.text);
              if (!isStale()) setStreamBuf(full);
            } else if (ev.type === "done") {
              regenGotFinal = true;
              setStreamBuf("");
              setThinkingBuf("");
              setStreaming(false);
              setToolStatus(null);
              setToolLogs([]);
              if (ev.session_cost) setSessionCost(ev.session_cost);
              if (ev.session_turns) setSessionTurns(ev.session_turns);
              // 기존 AI 메시지 intent를 regenerated로 표시 + 새 메시지 추가
              const finalMsg: ChatMessage = (ev.message as ChatMessage | undefined) || {
                id: ev.message_id || `regen-${Date.now()}`,
                session_id: sessionId,
                role: "assistant",
                content: full,
                created_at: new Date().toISOString(),
                model_used: ev.model,
                input_tokens: ev.input_tokens,
                output_tokens: ev.output_tokens,
                cost_usd: ev.cost_usd,
                duration_sec: ev.duration_sec,
                duration_ms: ev.duration_ms,
                response_duration_sec: ev.duration_sec,
                response_duration_ms: ev.duration_ms,
                quality_details: {
                  response_duration_sec: ev.duration_sec,
                  response_duration_ms: ev.duration_ms,
                  duration_sec: ev.duration_sec,
                  duration_ms: ev.duration_ms,
                },
              };
              setMessagesPreservingViewport((prev) => {
                // 기존 메시지의 intent를 regenerated로 변경
                const updated = prev.map((m) =>
                  m.id === msgId ? { ...m, intent: mode === "continue" ? "continued" : "regenerated" } : m
                );
                return replaceStreamingPlaceholderWithFinal(updated, {
                  ...finalMsg,
                  render_id: regenPlaceholderId,
                });
              });
              break;
            }
          } catch {}
        }
      }
      regenerateEventStream.finish();
      if (!regenGotFinal && !isStale()) chatRuntimeRef.current.setTransport("reconnecting", "regenerate");
    } catch (e: unknown) {
      const errMsg = e instanceof Error ? e.message : "재생성 실패";
      console.error("regenerate error:", errMsg);
    } finally {
      clearTimeout(sseTimeout);
      clearTimeout(maxStreamTimeout);
      if (!regenGotFinal) {
        const recovered = await mergeLatestAssistantFromServer(sessionId);
        if (!recovered) {
          pendingResponseSessions.current.delete(sessionId);
          setWaitingBgResponse(false);
          setBgPartialContent("");
          setMessagesPreservingViewport((prev) => markStreamingAsRetryableIncomplete(prev, {
            sessionId,
            executionId: currentExecutionIdRef.current,
            fallbackContent: full || bgPartialContentRef.current,
            reason: mode === "continue" ? "continue_retry_stream_incomplete" : "regenerate_stream_incomplete",
            messageId: regenPlaceholderId,
          }));
          showInterruptionAlertOnce(
            currentExecutionIdRef.current || regenPlaceholderId,
            sessionId,
            mode === "continue"
              ? "이어쓰기 응답이 완료 전 종료되어 다시 이어서 작성할 수 있습니다."
              : "재생성 응답이 완료 전 종료되어 다시 생성할 수 있습니다.",
          );
        }
      }
      if (regenGotFinal) {
        setStreaming(false);
        setStreamBuf("");
      } else {
        setStreaming(false);
        setStreamBuf("");
        streamingSessionRef.current = null;
        setToolStatus(null);
      }
      setRegeneratingId(null);
      replacementPendingRef.current = false;
    }
  }, [attachExecutionReplay, mergeLatestAssistantFromServer, prepareReplyReplacement, requestResumeOnce, setMessagesPreservingViewport, showInterruptionAlertOnce]);

  // ── 방식B: 입력창에 복사 (재지시) ──
  const handleCopyToInput = useCallback((content: string) => {
    setInput(content); chatInputRef.current?.setValue(content);
    setEditMode("resend");
    // 포커스
    setTimeout(() => {
      const ta = document.querySelector("textarea");
      if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
    }, 100);
  }, []);

  // ── 히든 스크린 컨텍스트 캡처 핸들러 ──
  const handleHiddenScreenCapture = useCallback((file: File) => {
    screenContextRef.current = file;
  }, []);

  // ── File attachment (클라이언트 측 inline 변환 — 서버 업로드 불필요) ──
  async function handleFiles(files: FileList | File[] | null) {
    if (!files || files.length === 0) return;
    const fileArray = Array.from(files);
    // 로컬 미리보기용 File 객체 즉시 저장
    setPendingPreviewFiles((prev) => [...prev, ...fileArray]);

    const IMAGE_EXTS = new Set(["jpg", "jpeg", "png", "gif", "webp"]);
    const TEXT_EXTS = new Set([
      "txt", "md", "csv", "json", "py", "js", "ts", "tsx", "jsx",
      "html", "css", "yaml", "yml", "toml", "sh", "sql", "log",
      "xml", "ini", "conf", "cfg", "rs", "go", "java", "c", "cpp",
      "h", "rb", "php", "swift", "kt",
    ]);
    const VIDEO_EXTS = new Set(["mp4", "webm", "mov", "avi", "mkv", "flv", "m4v"]);
    const VIDEO_MAX_BYTES = 20 * 1024 * 1024; // 20MB
    const _sid = activeSession?.id;

    for (const file of fileArray) {
      const ext = file.name.split(".").pop()?.toLowerCase() || "";
      const isImage = IMAGE_EXTS.has(ext) || file.type.startsWith("image/");
      const isText = TEXT_EXTS.has(ext) || file.type.startsWith("text/");
      const isVideo = VIDEO_EXTS.has(ext) || file.type.startsWith("video/");

      // 이미지: 서버 업로드 → file_id 기반 (fallback: base64)
      if (isImage && _sid) {
        try {
          const result = await uploadChatFile(file, _sid);
          pendingAttachments.current.push({
            type: "image", file_id: result.file_id,
            media_type: result.mime_type, name: result.original_name,
            file_url: result.file_url, thumbnail_url: result.thumbnail_url,
          });
        } catch {
          // fallback: base64
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve((reader.result as string).split(",")[1] ?? "");
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
          const mediaType = file.type || `image/${ext === "jpg" ? "jpeg" : ext}`;
          pendingAttachments.current.push({ type: "image", base64, media_type: mediaType, name: file.name });
        }
      } else if (isImage) {
        // 세션 없으면 기존 base64 방식
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve((reader.result as string).split(",")[1] ?? "");
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        const mediaType = file.type || `image/${ext === "jpg" ? "jpeg" : ext}`;
        pendingAttachments.current.push({ type: "image", base64, media_type: mediaType, name: file.name });
      } else if (isText) {
        // 텍스트 파일: 서버 업로드 시도 → fallback: 로컬 읽기
        if (_sid) {
          try {
            const result = await uploadChatFile(file, _sid);
            pendingAttachments.current.push({
              type: "text", file_id: result.file_id, name: result.original_name,
              file_url: result.file_url, file_size: result.file_size,
            });
          } catch {
            // fallback: 로컬 읽기
            const content = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result as string);
              reader.onerror = () => resolve("");
              reader.readAsText(file.slice(0, 500_000));
            });
            pendingAttachments.current.push({ type: "text", name: file.name, content });
          }
        } else {
          const content = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = () => resolve("");
            reader.readAsText(file.slice(0, 500_000));
          });
          pendingAttachments.current.push({ type: "text", name: file.name, content });
        }
      } else if (ext === "pdf" || file.type === "application/pdf") {
        // PDF: 서버 업로드 시도 → fallback base64
        if (_sid) {
          try {
            const result = await uploadChatFile(file, _sid);
            pendingAttachments.current.push({
              type: "pdf", file_id: result.file_id, name: result.original_name,
              media_type: "application/pdf", file_url: result.file_url,
            });
          } catch {
            const base64 = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onload = () => resolve((reader.result as string).split(",")[1] ?? "");
              reader.onerror = () => resolve("");
              reader.readAsDataURL(file);
            });
            pendingAttachments.current.push({ type: "pdf", base64, name: file.name, media_type: "application/pdf" });
          }
        } else {
          const base64 = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve((reader.result as string).split(",")[1] ?? "");
            reader.onerror = () => resolve("");
            reader.readAsDataURL(file);
          });
          pendingAttachments.current.push({ type: "pdf", base64, name: file.name, media_type: "application/pdf" });
        }
      } else if (isVideo) {
        // 동영상: 20MB 이하 → 서버 업로드 시도 → fallback base64
        if (file.size > VIDEO_MAX_BYTES) {
          pendingAttachments.current.push({ type: "file", name: file.name, error: `동영상 파일이 너무 큽니다 (최대 20MB). 현재: ${(file.size / 1024 / 1024).toFixed(1)}MB` });
        } else if (_sid) {
          try {
            const result = await uploadChatFile(file, _sid);
            pendingAttachments.current.push({
              type: "video", file_id: result.file_id, name: result.original_name,
              media_type: result.mime_type, file_url: result.file_url,
            });
          } catch {
            const base64 = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onload = () => resolve((reader.result as string).split(",")[1] ?? "");
              reader.onerror = () => resolve("");
              reader.readAsDataURL(file);
            });
            const mediaType = file.type || `video/${ext}`;
            pendingAttachments.current.push({ type: "video", base64, name: file.name, media_type: mediaType });
          }
        } else {
          const base64 = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve((reader.result as string).split(",")[1] ?? "");
            reader.onerror = () => resolve("");
            reader.readAsDataURL(file);
          });
          const mediaType = file.type || `video/${ext}`;
          pendingAttachments.current.push({ type: "video", base64, name: file.name, media_type: mediaType });
        }
      } else {
        // 기타 파일: 서버 업로드 시도
        if (_sid) {
          try {
            const result = await uploadChatFile(file, _sid);
            pendingAttachments.current.push({
              type: "file", file_id: result.file_id, name: result.original_name,
              file_url: result.file_url, file_size: result.file_size,
            });
          } catch {
            pendingAttachments.current.push({ type: "file", name: file.name });
          }
        } else {
          pendingAttachments.current.push({ type: "file", name: file.name });
        }
      }
    }
    textareaRef.current?.focus();
  }


  // Ctrl+V 클립보드 붙여넣기 — 위(activeWs 의존) 핸들러가 모든 파일 타입 처리

  // 개별 첨부 파일 제거
  function removePendingFile(idx: number) {
    setPendingPreviewFiles((prev) => prev.filter((_, i) => i !== idx));
    pendingAttachments.current = pendingAttachments.current.filter((_, i) => i !== idx);
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    handleFiles(e.dataTransfer.files);
  }

  // ── Action chips ──
  function applyChip(prefix: string) {
    setInput((prev) => (prev ? `${prefix} ${prev}` : `${prefix} `)); setHasInput(true);
    textareaRef.current?.focus();
  }

  // ── P2-10: 템플릿 함수들 ──
  async function fetchTemplates() {
    try {
      const list = await chatApi<Array<{ id: string; title: string; content: string; category: string; usage_count: number; created_at: string; updated_at: string }>>("/chat/templates");
      setTemplates(list);
    } catch { /* ignore */ }
  }
  async function handleUseTemplate(tpl: { id: string; content: string }) {
    try { await chatApi(`/chat/templates/${tpl.id}/use`, { method: "POST" }); } catch { /* ignore */ }
    setShowTemplates(false);
    chatInputRef.current?.setValue(tpl.content);
    setInput(tpl.content);
    setHasInput(true);
    chatInputRef.current?.focus();
  }
  async function handleCreateTemplate() {
    const content = chatInputRef.current?.getValue()?.trim() || "";
    if (!newTplTitle.trim() || !content) return;
    try {
      await chatApi("/chat/templates", {
        method: "POST",
        body: JSON.stringify({ title: newTplTitle.trim(), content, category: newTplCategory }),
      });
      setNewTplTitle("");
      setNewTplCategory("일반");
      setShowNewTemplate(false);
      fetchTemplates();
    } catch { /* ignore */ }
  }
  async function handleDeleteTemplate(id: string) {
    try { await chatApi(`/chat/templates/${id}`, { method: "DELETE" }); fetchTemplates(); } catch { /* ignore */ }
  }

  async function handleCreateDirectiveDraft(selectedResponse?: ChatMessage) {
    const sessionId = activeSessionObjRef.current?.id;
    if (!sessionId || directiveDrafting) {
      if (!sessionId) setDirectiveDraftError("지시 초안을 만들 채팅 세션을 먼저 선택해주세요.");
      return;
    }
    const messageIds = selectedResponse
      ? directiveSourceMessageIds(messages, selectedResponse)
      : null;
    const composerDraft = chatInputRef.current?.getValue()?.trim() || "";
    if (selectedResponse && !messageIds) {
      setDirectiveDraftError("선택한 AI 응답과 직전 사용자 질문을 연결할 수 없습니다. 메시지를 새로고침한 뒤 다시 시도해주세요.");
      return;
    }
    setDirectiveDrafting(true);
    setDirectiveDraftError(null);
    try {
      const draft = await chatApi<DirectiveDraftCreateResponse>(
        `/chat/sessions/${encodeURIComponent(sessionId)}/directive-drafts`,
        {
          method: "POST",
          body: JSON.stringify({
            context_window: messageIds ? 2 : 8,
            ...(messageIds ? { message_ids: messageIds } : {}),
            ...(composerDraft ? { composer_draft: composerDraft } : {}),
          }),
        },
      );
      const artifact = draft.artifact;
      setArtifacts((prev) => retainArtifactWindow([artifact, ...prev.filter((item) => item.id !== artifact.id)]));
      setArtifactTab("directive");
      setSelectedArtifactIdx(0);
      setArtifactMode("full");
      if (screenSize !== "desktop") setMobileOverlay("artifact");
      if (screenSize === "mobile") setShowMobileActions(false);
      showCompletionToast(
        draft.classification?.generation_mode === "fallback"
          ? selectedResponse
            ? "선택한 AI 응답으로 안전 폴백 지시 초안을 만들었습니다."
            : "LLM 생성을 사용할 수 없어 안전 폴백 지시 초안을 만들었습니다."
          : selectedResponse
            ? "선택한 AI 응답으로 지시 초안을 만들었습니다. 확인 후 입력창에 넣어주세요."
            : "최근 문답으로 지시 초안을 만들었습니다. 확인 후 입력창에 넣어주세요.",
        sessionId,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "지시 초안 생성에 실패했습니다.";
      setDirectiveDraftError(message);
    } finally {
      setDirectiveDrafting(false);
    }
  }

  // 취소는 화면에서 지우는 일이 아니라 접수를 무르는 일이다.
  // 2026-09-16 이전의 "✕ 취소" 는 로컬 카운터만 지웠고, 서버 행과
  // 프로세스 큐는 그대로 남아 취소한 지시가 답변에 그대로 들어갔다.
  const cancelQueuedInterrupts = useCallback(async () => {
    const sid = activeSessionObjRef.current?.id;
    if (!sid) {
      msgQueueRef.current = [];
      setQueueCount(0);
      return;
    }
    try {
      const res = await chatApi<{ cancelled: number; already_applied: number }>(
        `/chat/sessions/${sid}/interrupt/cancel`,
        { method: "POST", body: JSON.stringify({}) },
      );
      msgQueueRef.current = [];
      setQueueCount(0);
      setYellowWarning(
        res.already_applied > 0
          ? `추가지시 ${res.cancelled}건 취소 — ${res.already_applied}건은 이미 반영되어 취소할 수 없습니다.`
          : `추가지시 ${res.cancelled}건을 취소했습니다.`,
      );
      void chatApi<{ messages: ChatMessage[]; has_more: boolean; next_cursor: string | null }>(
        `/chat/messages?session_id=${sid}&limit=10&include_streaming=true`
      )
        .then((result) => {
          const fresh = surfaceDbSavedStreamingPlaceholders(result.messages || [], { keepEmpty: true });
          setMessagesPreservingViewport((prev) => mergeServerMessagesPreservingLocal(prev, fresh));
        })
        .catch(() => {});
    } catch (e) {
      console.warn("interrupt cancel failed:", e);
      setYellowWarning("추가지시 취소에 실패했습니다 — 서버 큐에 그대로 남아 있을 수 있습니다.");
    }
    if (yellowWarningTimerRef.current) clearTimeout(yellowWarningTimerRef.current);
    yellowWarningTimerRef.current = setTimeout(() => setYellowWarning(null), 7000);
  }, []);

  // 30분을 넘겨 대기 중인 지시를 "다음 응답에 반영" 으로 올린다.
  // 서버가 여기서 턴을 시작하지는 않는다 — 하루 지난 "배포해" 를 서버가
  // 스스로 실행하는 것과, 사람이 보고 고른 것을 다음 대화에 얹는 것은
  // 다른 일이다.
  const applyPendingInterrupt = useCallback(async (messageId: string) => {
    const sid = activeSessionObjRef.current?.id;
    if (!sid) return;
    try {
      const res = await chatApi<{ confirmed: number }>(
        `/chat/sessions/${sid}/interrupt/apply`,
        { method: "POST", body: JSON.stringify({ message_ids: [messageId] }) },
      );
      setYellowWarning(
        res.confirmed > 0
          ? "다음 응답에 반영됩니다. 이어서 지시를 보내시면 함께 처리됩니다."
          : "이미 처리된 지시입니다.",
      );
      setMessages((prev) => prev.map((m) =>
        m.id === messageId ? { ...m, intent: "interrupt_confirmed" } : m
      ));
    } catch (e) {
      console.warn("interrupt apply failed:", e);
      setYellowWarning("반영 요청에 실패했습니다.");
    }
    if (yellowWarningTimerRef.current) clearTimeout(yellowWarningTimerRef.current);
    yellowWarningTimerRef.current = setTimeout(() => setYellowWarning(null), 7000);
  }, []);

  // 건별 취소. 전체 취소(cancelQueuedInterrupts)와 같은 엔드포인트를 쓰되
  // message_ids 를 지정한다 — 한 건만 무르려다 전부 날리는 일이 없게.
  const cancelOnePendingInterrupt = useCallback(async (messageId: string) => {
    const sid = activeSessionObjRef.current?.id;
    if (!sid) return;
    try {
      const res = await chatApi<{ cancelled: number; already_applied: number }>(
        `/chat/sessions/${sid}/interrupt/cancel`,
        { method: "POST", body: JSON.stringify({ message_ids: [messageId] }) },
      );
      setYellowWarning(
        res.cancelled > 0 ? "지시를 무렀습니다." : "이미 반영되어 무를 수 없습니다.",
      );
      setMessages((prev) => prev.map((m) =>
        m.id === messageId && res.cancelled > 0
          ? { ...m, intent: "interrupt_cancelled" } : m
      ));
    } catch (e) {
      console.warn("interrupt cancel(one) failed:", e);
      setYellowWarning("취소에 실패했습니다.");
    }
    if (yellowWarningTimerRef.current) clearTimeout(yellowWarningTimerRef.current);
    yellowWarningTimerRef.current = setTimeout(() => setYellowWarning(null), 7000);
  }, []);

  // 잘못 보낸 지시를 회수한다. 삭제와 다르다 — 삭제는 행만 지우고 진행 중인
  // 실행은 그대로 둬, 지운 뒤에도 그 턴이 계속 돌며 도구를 더 실행한다.
  // 회수는 실행 중단 · 소프트 삭제 · 딸린 추가지시 취소 · 모델 기억(CLI
  // resume) 차단을 함께 한다.
  const retractMessage = useCallback(async (messageId: string) => {
    if (!window.confirm(
      "이 지시를 회수할까요?\n\n" +
      "진행 중인 응답을 멈추고, 지시와 답변을 대화에서 내립니다.\n" +
      "이미 실행된 작업(배포·파일 수정 등)은 되돌아가지 않습니다."
    )) return;
    try {
      const res = await chatApi<{
        hidden_messages: number;
        stopped_executions: number;
        cancelled_interrupts: number;
        tools_already_run: string[];
      }>(`/chat/messages/${messageId}/retract`, { method: "POST" });

      setMessages((prev) => prev.filter((m) => m.id !== messageId));
      // 이미 실행된 도구는 되돌지 않는다. 숨기면 회수된 줄 안다.
      const ran = res.tools_already_run || [];
      setYellowWarning(
        ran.length > 0
          ? `회수했습니다 (응답 ${res.stopped_executions}건 중단). 다만 이미 실행된 작업이 있습니다 — ${ran.slice(0, 5).join(", ")}${ran.length > 5 ? " 외" : ""}. 이것은 되돌아가지 않습니다.`
          : `회수했습니다. 응답 ${res.stopped_executions}건 중단, 대기 지시 ${res.cancelled_interrupts}건 함께 취소.`,
      );
      void chatApi<{ messages: ChatMessage[] }>(
        `/chat/messages?session_id=${activeSessionObjRef.current?.id}&limit=30&include_streaming=true`
      )
        .then((result) => {
          const fresh = surfaceDbSavedStreamingPlaceholders(result.messages || [], { keepEmpty: true });
          setMessagesPreservingViewport((prev) => mergeServerMessagesPreservingLocal(prev, fresh));
        })
        .catch(() => {});
    } catch (e) {
      console.warn("retract failed:", e);
      setYellowWarning("회수에 실패했습니다.");
    }
    if (yellowWarningTimerRef.current) clearTimeout(yellowWarningTimerRef.current);
    yellowWarningTimerRef.current = setTimeout(() => setYellowWarning(null), 12000);
  }, []);

  // ── Keyboard (useCallback으로 안정화 → ChatInput memo 유효화, IME 깨짐 방지) ──
  const onKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // 한글 IME 조합 중이면 키 이벤트 무시 (깨짐 방지)
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (!uploadingRef.current) sendMessage(); return; }
    // Ctrl+Z: 마지막 큐 메시지 취소
    if (e.ctrlKey && e.key === "z" && queueCountRef.current > 0) {
      e.preventDefault();
      const removed = msgQueueRef.current[msgQueueRef.current.length - 1];
      void cancelQueuedInterrupts();
      if (removed) { setInput(removed); chatInputRef.current?.setValue(removed); }
      return;
    }
    if (e.ctrlKey && e.key === "]") {
      e.preventDefault();
      setArtifactMode((m) => (m === "full" ? "mini" : m === "mini" ? "hidden" : "full"));
    }
  }, [sendMessage, cancelQueuedInterrupts]);

  // ── Context menu ──
  function onSessionContextMenu(e: React.MouseEvent, session: ChatSession) {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, session });
  }

  // ── Artifacts ──
  function copyArtifact(content: string) {
    navigator.clipboard?.writeText(content).catch(() => {});
  }
  async function toDirective(artifact: Artifact) {
    const isDraft = artifact.metadata?.subtype === "directive_draft" && artifact.metadata?.draft_id;
    if (!isDraft) {
      const text = `TITLE: ${artifact.title}\nDESCRIPTION: |\n  ${artifact.content.split("\n").join("\n  ")}`;
      await navigator.clipboard?.writeText(text).catch(() => {});
      showCompletionToast("지시서 형식이 클립보드에 복사되었습니다");
      return;
    }

    const existing = chatInputRef.current?.getValue()?.trim() || "";
    if (existing && existing !== artifact.content.trim()) {
      const replace = window.confirm("현재 입력 내용을 저장된 지시 초안으로 교체할까요? 자동 전송되지 않습니다.");
      if (!replace) return;
    }
    chatInputRef.current?.setValue(artifact.content);
    setInput(artifact.content);
    setHasInput(true);
    pendingDirectiveDraftRef.current = {
      draftId: String(artifact.metadata?.draft_id),
      artifactId: artifact.id,
      sessionId: activeSessionObjRef.current?.id || "",
      revision: Number(artifact.metadata?.revision || 1),
      insertedContent: artifact.content,
    };
    chatInputRef.current?.focus();
    setDirectiveDraftError(null);
    try {
      await chatApi(`/chat/directive-drafts/${encodeURIComponent(String(artifact.metadata?.draft_id))}/events`, {
        method: "POST",
        body: JSON.stringify({ action: "inserted", metadata: { artifact_id: artifact.id } }),
      });
      showCompletionToast("지시 초안을 입력창에 넣었습니다. 검토 후 전송해주세요.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "이벤트 기록 실패";
      setDirectiveDraftError(`입력창에는 반영했지만 사용 이력을 저장하지 못했습니다: ${message}`);
    }
  }

  async function sendDirectiveNow(artifact: Artifact) {
    const draftId = String(artifact.metadata?.draft_id || "");
    const sessionId = activeSessionObjRef.current?.id || "";
    if (!draftId || !sessionId || !isDirectiveDraftArtifact(artifact)) {
      throw new Error("전송할 지시 초안 정보를 찾을 수 없습니다.");
    }
    if (!window.confirm("이 지시서를 현재 채팅에 바로 전송할까요?")) return;
    pendingDirectiveDraftRef.current = {
      draftId,
      artifactId: artifact.id,
      sessionId,
      revision: Number(artifact.metadata?.revision || 1),
      insertedContent: artifact.content,
    };
    setDirectiveDraftError(null);
    await sendMessage(artifact.content);
  }

  async function regenerateDirective(artifact: Artifact) {
    const draftId = String(artifact.metadata?.draft_id || "");
    const sessionId = activeSessionObjRef.current?.id || "";
    if (!draftId || !sessionId || !isDirectiveDraftArtifact(artifact)) {
      throw new Error("다시 생성할 지시 초안 정보를 찾을 수 없습니다.");
    }
    setDirectiveDrafting(true);
    setDirectiveDraftError(null);
    try {
      const response = await chatApi<{ items: Array<{
        id: string;
        source_message_ids?: string[];
        classification?: { composer_draft_content?: string | null };
      }> }>(
        `/chat/sessions/${encodeURIComponent(sessionId)}/directive-drafts?limit=100`,
      );
      const source = response.items.find((item) => item.id === draftId);
      const savedComposerDraft = source?.classification?.composer_draft_content?.trim() || "";
      if (!source || (!source.source_message_ids?.length && !savedComposerDraft)) {
        throw new Error("원본 문답이나 입력창 맥락을 찾을 수 없어 지시서를 다시 생성할 수 없습니다.");
      }
      const sourceMessageIds = (source.source_message_ids || []).slice(0, 16);
      const currentComposerDraft = chatInputRef.current?.getValue()?.trim() || "";
      const composerDraft = currentComposerDraft || savedComposerDraft;
      const draft = await chatApi<DirectiveDraftCreateResponse>(
        `/chat/sessions/${encodeURIComponent(sessionId)}/directive-drafts`,
        {
          method: "POST",
          body: JSON.stringify({
            context_window: Math.max(2, sourceMessageIds.length),
            ...(sourceMessageIds.length ? { message_ids: sourceMessageIds } : {}),
            ...(composerDraft ? { composer_draft: composerDraft } : {}),
          }),
        },
      );
      setArtifacts((prev) => retainArtifactWindow([draft.artifact, ...prev.filter((item) => item.id !== draft.artifact.id)]));
      setArtifactTab("directive");
      setSelectedArtifactIdx(0);
      showCompletionToast("같은 원본 문답으로 지시서를 다시 생성했습니다. 이전 초안도 보존됩니다.", sessionId);
    } catch (error) {
      const message = error instanceof Error ? error.message : "지시서 다시 생성에 실패했습니다.";
      setDirectiveDraftError(message);
      throw error;
    } finally {
      setDirectiveDrafting(false);
    }
  }

  async function deleteDirective(artifact: Artifact) {
    const draftId = String(artifact.metadata?.draft_id || "");
    if (!isDirectiveDraftArtifact(artifact)) throw new Error("삭제할 지시 초안이 아닙니다.");
    if (!window.confirm("이 지시 초안을 삭제할까요? 감사 이력은 보존됩니다.")) return;
    setDirectiveDraftError(null);
    try {
      if (draftId) {
        await chatApi(`/chat/directive-drafts/${encodeURIComponent(draftId)}/events`, {
          method: "POST",
          body: JSON.stringify({ action: "archived", metadata: { artifact_id: artifact.id, source: "artifact_panel_delete" } }),
        });
      }
      await chatApi(`/chat/artifacts/${encodeURIComponent(artifact.id)}`, { method: "DELETE" });
      setArtifacts((prev) => prev.filter((item) => item.id !== artifact.id));
      setSelectedArtifactIdx(0);
      showCompletionToast("지시 초안을 삭제했습니다. 감사 이력은 보존됩니다.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "지시서 삭제에 실패했습니다.";
      setDirectiveDraftError(message);
      throw error;
    }
  }

  // ── Derived ──
  const vars = theme === "dark" ? DARK : LIGHT;
  const filteredSessions = sessions.filter(
    (s) => {
      if (search && !s.title.toLowerCase().includes(search.toLowerCase())) return false;
      if (tagFilter && !(s.tags || []).includes(tagFilter)) return false;
      return true;
    }
  );
  // 전체 세션에서 사용 중인 태그 목록 수집
  const allTags = Array.from(new Set(sessions.flatMap((s) => s.tags || [])));
  const filteredArtifacts = useMemo(
    () => artifacts.filter((artifact) => artifactMatchesTab(artifact, artifactTab)),
    [artifacts, artifactTab],
  );
  const activeArtifact = filteredArtifacts[selectedArtifactIdx] || filteredArtifacts[0] || null;

  // PERF: React.memo 안정화 — 인라인 화살표 함수 제거로 MessageItem 불필요 재렌더 방지
  const filteredArtifactsRef = useRef(filteredArtifacts);
  useEffect(() => { filteredArtifactsRef.current = filteredArtifacts; }, [filteredArtifacts]);
  const handleViewArtifactStable = useCallback((artifactId: string) => {
    const artifact = artifacts.find((item) => item.id === artifactId);
    if (!artifact) return;
    const tab = artifactTabForArtifact(artifact);
    const idx = artifacts.filter((item) => artifactMatchesTab(item, tab)).findIndex((item) => item.id === artifactId);
    if (idx >= 0) setSelectedArtifactIdx(idx);
    setArtifactMode("full");
    setArtifactTab(tab);
    if (screenSize !== "desktop") setMobileOverlay("artifact");
  }, [artifacts, screenSize]);
  const handleOpenLightboxStable = useCallback((srcs: string[], i: number) => {
    setLightboxSrcs(srcs);
    setLightboxIdx(i);
  }, []);
  const handleViewReportStable = useCallback(() => {
    setArtifactMode("full");
    setArtifactTab("report");
  }, []);
  const handleDocumentLinkClickStable = useCallback<DocumentLinkHandler>(async (href, label) => {
    const requestSessionId = activeSessionRef.current;
    const requestWorkspaceId = activeWs;
    const requestId = documentPreviewRequestRef.current + 1;
    documentPreviewRequestRef.current = requestId;
    documentPreviewAbortRef.current?.abort();
    const controller = new AbortController();
    documentPreviewAbortRef.current = controller;
    const isStale = () => (
      controller.signal.aborted ||
      documentPreviewRequestRef.current !== requestId ||
      activeSessionRef.current !== requestSessionId
    );
    const docsParams = parseDocsPreviewHref(href);
    const canonicalRef = docsParams ? null : parseCanonicalDocHref(href);
    // 정본 링크는 파일명이 없다 — 링크 문구(한글 제목)를 먼저 쓰고, 본문을 받으면 저장된 제목으로 바꾼다.
    const title = canonicalRef
      ? (label || "").trim() || canonicalRef.documentKey
      : titleFromHref(href, label);
    const id = documentArtifactIdFromHref(href);
    const now = new Date().toISOString();
    const showArtifact = (artifact: Artifact) => {
      if (isStale()) return;
      const nextTab: ArtifactTab =
        artifactTabForArtifact(artifact);
      setArtifacts((prev) => retainArtifactWindow([artifact, ...prev.filter((item) => item.id !== artifact.id)]));
      setArtifactTab(nextTab);
      setSelectedArtifactIdx(0);
      setArtifactMode("full");
      if (screenSize !== "desktop") setMobileOverlay("artifact");
    };

    const baseArtifact = {
      id,
      session_id: requestSessionId ?? "",
      workspace_id: requestWorkspaceId ?? undefined,
      created_at: now,
    };

    showArtifact({
      ...baseArtifact,
      artifact_type: "report",
      title,
      content: `### ${title}\n\n문서를 불러오는 중입니다…`,
      metadata: { source_url: href, transient: true, loading: true },
    });

    // 한 번의 열람 시도. 내용을 실제로 읽지 못하면 반드시 throw 한다 —
    // 빈 패널을 성공으로 처리하지 않기 위한 계약이다.
    const readDocument = async (signal: AbortSignal): Promise<Artifact> => {
      if (canonicalRef) {
        const response = await readCanonicalContent(canonicalRef, signal);
        const meta = response.canonical || {};
        const docTitle = canonicalDisplayTitle(canonicalRef, response);
        const content = response.content || "";
        if (!content.trim()) throw new DocumentLoadError("문서를 열었지만 내용이 비어 있습니다.", false);
        const sourceName = meta.source_path || `${canonicalRef.documentKey}.md`;
        return {
          ...baseArtifact,
          artifact_type: artifactTypeForDocument(sourceName, response.mime_type, response.format),
          title: docTitle,
          content,
          metadata: {
            source_url: href,
            project: canonicalRef.project,
            document_key: canonicalRef.documentKey,
            canonical: {
              revision: meta.revision ?? null,
              version: meta.version ?? null,
              status: meta.status ?? null,
              status_label: canonicalStatusLabel(meta.status, meta.authoritative),
              authoritative: Boolean(meta.authoritative),
            },
            language: languageForDocument(sourceName, response.format),
            transient: true,
          },
        };
      }

      if (docsParams) {
        const doc = await chatApi<ProjectDocContentResponse>(buildProjectDocContentPath(docsParams), { signal });
        const docTitle = titleFromHref(doc.full_path || doc.file_path || href, title);
        const docMeta = {
          source_url: href,
          project: doc.project || docsParams.project,
          base_path: docsParams.basePath,
          file_path: doc.file_path || docsParams.filePath,
          full_path: doc.full_path,
          mime_type: doc.mime_type,
          format: doc.format,
          transient: true,
        };
        if (doc.is_binary) {
          if (!doc.content) throw new DocumentLoadError("문서 내용을 읽지 못했습니다.", false);
          const mime = (doc.mime_type || "").toLowerCase();
          if (mime.startsWith("image/")) {
            return {
              ...baseArtifact,
              artifact_type: "image",
              title: docTitle,
              content: `data:${doc.mime_type};base64,${doc.content}`,
              metadata: docMeta,
            };
          }
          // PDF 등 패널이 직접 그리지 못하는 형식: 이미 인증 fetch 로 받은 본문을 내려받기 링크로 연다.
          if (doc.content.length > (DOCUMENT_DOWNLOAD_MAX_BYTES * 4) / 3) {
            throw new DocumentLoadError("파일이 너무 커서 패널에서 열 수 없습니다.", false);
          }
          let bytes: Uint8Array<ArrayBuffer>;
          try {
            bytes = base64ToBytes(doc.content);
          } catch {
            throw new DocumentLoadError(DOCUMENT_UNSUPPORTED_MESSAGE, false);
          }
          return {
            ...baseArtifact,
            artifact_type: "file",
            title: docTitle,
            content: documentBlobUrl(bytes, mime),
            metadata: { ...docMeta, download: true },
          };
        }
        const content = doc.content || "";
        if (!content.trim()) throw new DocumentLoadError("문서를 열었지만 내용이 비어 있습니다.", false);
        return {
          ...baseArtifact,
          artifact_type: artifactTypeForDocument(docTitle, doc.mime_type, doc.format),
          title: docTitle,
          content,
          metadata: { ...docMeta, language: languageForDocument(docTitle, doc.format) },
        };
      }

      const url = new URL(href, window.location.origin);
      if (url.origin !== window.location.origin) {
        throw new DocumentLoadError("허용되지 않은 문서 호스트입니다.", false);
      }
      let response: Response;
      try {
        response = await fetch(url.toString(), {
          credentials: "include",
          headers: authHdrs(),
          cache: "no-store",
          signal,
        });
      } catch (error) {
        throw toDocumentLoadError(error);
      }
      if (!response.ok) {
        throw new DocumentLoadError(describeDocumentStatus(response.status), isRetryableStatus(response.status), response.status);
      }
      const contentType = (response.headers.get("content-type") || "").toLowerCase();

      if (contentType.startsWith("image/")) {
        const blob = await response.blob();
        if (!blob.size) throw new DocumentLoadError("이미지를 열었지만 내용이 비어 있습니다.", false);
        if (blob.size > DOCUMENT_INLINE_IMAGE_MAX_BYTES) {
          throw new DocumentLoadError("이미지가 너무 커서 패널에서 열 수 없습니다.", false);
        }
        // 인증이 필요한 원본 URL을 그대로 걸면 새 탭에서 401이 난다. 받아온 blob을 패널 안에서 그린다.
        return {
          ...baseArtifact,
          artifact_type: "image",
          title,
          content: await blobToDataUrl(blob),
          metadata: { source_url: href, mime_type: contentType, transient: true },
        };
      }

      // 확장자를 먼저 믿는다: 서버 mimetypes 는 `.ts` 를 video/mp2t 로 추정한다.
      if (!isPreviewableTextFile(title) && !isTextualContentType(contentType)) {
        // PDF 등: 인증 fetch 로 받은 본문을 내려받기 링크로 연다(인증 없는 원본 URL 을 걸지 않는다).
        const blob = await response.blob();
        if (!blob.size) throw new DocumentLoadError("파일을 열었지만 내용이 비어 있습니다.", false);
        if (blob.size > DOCUMENT_DOWNLOAD_MAX_BYTES) {
          throw new DocumentLoadError("파일이 너무 커서 패널에서 열 수 없습니다.", false);
        }
        const bytes = new Uint8Array(await blob.arrayBuffer());
        return {
          ...baseArtifact,
          artifact_type: "file",
          title,
          content: documentBlobUrl(bytes, contentType.split(";")[0]),
          metadata: { source_url: href, mime_type: contentType, transient: true, download: true },
        };
      }
      const content = await response.text();
      if (!content.trim()) throw new DocumentLoadError("문서를 열었지만 내용이 비어 있습니다.", false);
      return {
        ...baseArtifact,
        artifact_type: artifactTypeForDocument(title, contentType),
        title,
        content,
        metadata: {
          source_url: href,
          mime_type: contentType,
          language: languageForDocument(title),
          transient: true,
        },
      };
    };

    // 시도마다 시간 제한을 둔다 — 응답이 오지 않아도 "불러오는 중"이 영구히 남지 않는다.
    const readWithTimeout = async (): Promise<Artifact> => {
      const attempt = new AbortController();
      let timedOut = false;
      const onAbort = () => attempt.abort();
      controller.signal.addEventListener("abort", onAbort);
      const timer = setTimeout(() => {
        timedOut = true;
        attempt.abort();
      }, DOCUMENT_ATTEMPT_TIMEOUT_MS);
      try {
        return await readDocument(attempt.signal);
      } catch (error) {
        if (timedOut) throw new DocumentLoadError("문서 서버 응답이 지연되어 불러오지 못했습니다.", true);
        throw error;
      } finally {
        clearTimeout(timer);
        controller.signal.removeEventListener("abort", onAbort);
      }
    };

    let failure: DocumentLoadError | null = null;
    for (let attempt = 0; attempt <= DOCUMENT_LINK_RETRY_DELAYS_MS.length; attempt += 1) {
      if (isStale()) return;
      try {
        showArtifact(await readWithTimeout());
        return;
      } catch (error) {
        if (isStale()) return;
        failure = toDocumentLoadError(error);
        if (!failure.retryable || attempt === DOCUMENT_LINK_RETRY_DELAYS_MS.length) break;
        await new Promise((resolve) => setTimeout(resolve, DOCUMENT_LINK_RETRY_DELAYS_MS[attempt]));
      }
    }

    const reason = failure?.message || "문서를 불러오지 못했습니다.";
    const failureKind = failure ? documentFailureKind(failure) : "other";
    // 링크 표기가 제목과 다른 경로 형태일 때만 덧붙인다 (같은 문구를 두 번 보여주지 않는다).
    const requestedName = (label || "").trim() || title;
    const requestedLine =
      requestedName !== title && /[/\\]/.test(requestedName) ? `\n\n- 요청한 파일: \`${requestedName}\`` : "";
    showArtifact({
      ...baseArtifact,
      artifact_type: "report",
      title,
      content: `### ⚠️ ${title}\n\n${reason}${requestedLine}`,
      metadata: {
        source_url: href,
        transient: true,
        error: reason,
        doc_error: {
          kind: failureKind,
          status: failure?.status ?? null,
          retryable: failure?.retryable ?? true,
          link_label: label,
        },
      },
    });
  }, [activeWs, screenSize, setMobileOverlay]);

  useEffect(() => {
    if (!activeWs || activeSession) return;
    const savedRole = localStorage.getItem(`aads-chat-role-${activeWs}`);
    const nextRole = savedRole && roleLabels.has(savedRole) ? savedRole : getWorkspaceDefaultRole(activeWsObj);
    setRoleKey(nextRole);
  }, [activeWs, activeSession, activeWsObj, getWorkspaceDefaultRole, roleLabels]);

  // OHVIS 3-Tier: task_card SSE 이벤트 수신 시 아티팩트 자동 갱신
  useEffect(() => {
    const handler = () => {
      const currentSessionId = activeSession?.id;
      if (!currentSessionId || artifactFetchingRef.current) return;
      artifactFetchingRef.current = true;
      setTimeout(() => {
        fetchSessionArtifactSnapshot(currentSessionId)
          .then((snapshot) => {
            setArtifactListTruncated(snapshot.truncated);
            setArtifacts(snapshot.items);
          })
          .catch(() => {})
          .finally(() => { artifactFetchingRef.current = false; });
      }, 600);
    };
    window.addEventListener("ohvis-task-update", handler);
    return () => window.removeEventListener("ohvis-task-update", handler);
  }, [activeSession?.id]);

  // 이 대화가 파일로 저장한 문서. 아티팩트(대화 안 생성물)와 다르다.
  const [sessionDocs, setSessionDocs] = useState<Array<{
    path: string; name: string; dir: string; icon: string;
    at: string | null; writes: number; tool: string;
    source?: string; source_label?: string; repo?: string; view_url?: string | null;
  }>>([]);
  const [sessionOtherFiles, setSessionOtherFiles] = useState(0);
  const [streamCanonicalRefs, setStreamCanonicalRefs] = useState<{
    sessionId: string; documents: Array<{ project: string; document_key: string }>;
  } | null>(null);
  const [canonicalDocsSession, setCanonicalDocsSession] = useState<string | null>(null);
  const [sessionCanonicalDocs, setSessionCanonicalDocs] = useState<Array<SessionCanonicalDocument>>([]);

  useEffect(() => {
    const sid = activeSession?.id;
    if (!sid) { setSessionDocs([]); setSessionOtherFiles(0); setSessionCanonicalDocs([]); return; }
    setSessionCanonicalDocs([]);
    let alive = true;
    const load = async () => {
      try {
        const r = await chatApi<{
          documents?: typeof sessionDocs;
          other_files?: number;
          canonical_documents?: typeof sessionCanonicalDocs;
        }>(`/chat/sessions/${encodeURIComponent(sid)}/documents`);
        if (!alive) return;
        setSessionDocs(r.documents || []);
        setSessionOtherFiles(r.other_files || 0);
        setSessionCanonicalDocs(r.canonical_documents || []);
        setCanonicalDocsSession(sid);
      } catch { /* 목록 조회 실패가 대화를 막지 않는다 */ }
    };
    void load();
    const iv = window.setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void load();
    }, 60_000);
    return () => { alive = false; window.clearInterval(iv); };
  }, [activeSession?.id]);

  const artifactCounts: Record<string, number> = useMemo(() => ({
    directive: artifacts.filter(isDirectiveDraftArtifact).length,
    report: artifacts.filter((a) => artifactMatchesTab(a, "report")).length,
    dialog: artifacts.filter((a) => a.artifact_type === "full_response").length,
    code: artifacts.filter((a) => a.artifact_type === "code").length,
    chart: artifacts.filter((a) => a.artifact_type === "chart" || a.artifact_type === "image").length,
    agenda: 0,
    log: systemMessages.length,
    deploy: 0,
    files: sessionDocs.length + sessionCanonicalDocs.length,
    html_preview: artifacts.filter((a) => a.artifact_type === "html_preview").length,
  }), [artifacts, systemMessages.length, sessionDocs.length, sessionCanonicalDocs.length]);

  function openCreateSessionModal() {
    const defaultRole = getWorkspaceDefaultRole(activeWsObj);
    const lastRoleKey = activeWs ? localStorage.getItem(`aads-chat-role-${activeWs}`) : null;
    const initialRole = lastRoleKey && roleLabels.has(lastRoleKey) ? lastRoleKey : defaultRole;
    setNewSessionTitle("");
    setNewSessionRoleKey(initialRole);
    setNewSessionModel(selectedModelValue || modelRef.current || DEFAULT_RUNTIME_MODEL);
    setShowCreateSession(true);
  }

  async function submitCreateSession() {
    if (!activeWs) return;
    const created = await createSession({
      workspaceId: activeWs,
      title: newSessionTitle,
      roleKey: newSessionRoleKey,
      model: newSessionModel,
    });
    if (created) {
      localStorage.setItem(`aads-chat-role-${activeWs}`, newSessionRoleKey);
      setShowCreateSession(false);
      setNewSessionTitle("");
    }
  }

  // C1: swipe gesture handlers
  function onSwipeStart(e: React.TouchEvent) {
    if (screenSize === "desktop" || panelMode) return;
    const t = e.touches[0];
    swipeRef.current = { startX: t.clientX, startY: t.clientY, t: Date.now() };
  }
  function onSwipeEnd(e: React.TouchEvent) {
    if (screenSize === "desktop" || !swipeRef.current) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - swipeRef.current.startX;
    const dy = t.clientY - swipeRef.current.startY;
    const dt = Date.now() - swipeRef.current.t;
    swipeRef.current = null;
    if (dt > 500 || Math.abs(dy) > Math.abs(dx)) return;
    if (dx > 80 && !mobileOverlay) setMobileOverlay("sidebar");
    else if (dx < -80 && !mobileOverlay) setMobileOverlay("artifact");
    else if (dx < -80 && mobileOverlay === "sidebar") setMobileOverlay(null);
    else if (dx > 80 && mobileOverlay === "artifact") setMobileOverlay(null);
  }

  // Responsive: whether to show overlays
  const showLeftSidebar =
    screenSize === "desktop" ? leftOpen : mobileOverlay === "sidebar";
  const showArtifactPanel =
    screenSize === "desktop" ? artifactMode !== "hidden" : mobileOverlay === "artifact";

  // ── 키보드 단축키 ──
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      // Ctrl/Cmd + N: 새 대화
      if (mod && e.key === "n") {
        e.preventDefault();
        openCreateSessionModal();
      }
      // Ctrl/Cmd + Shift + S: 사이드바 토글
      if (mod && e.shiftKey && (e.key === "S" || e.key === "s")) {
        e.preventDefault();
        setLeftOpen((prev) => !prev);
      }
      // Escape: 스트리밍 중단
      if (e.key === "Escape" && streamingRef.current) {
        e.preventDefault();
        stopStreaming();
      }
      // Ctrl/Cmd + /: 단축키 도움말
      if (mod && e.key === "/") {
        e.preventDefault();
        setShowShortcutHelp((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [openCreateSessionModal]);

  const mobileComposerContextLabels = useMemo(() => {
    const labels: string[] = [];
    if (yellowWarning && streaming) labels.push("경고");
    if (toolTurnInfo && streaming) labels.push("도구");
    if (uploading) labels.push("업로드");
    if (branchPoint) labels.push("분기");
    if (replyToMessage) labels.push("답글");
    if (pendingPreviewFiles.length > 0) labels.push(`첨부 ${pendingPreviewFiles.length}`);
    return labels;
  }, [branchPoint, pendingPreviewFiles.length, replyToMessage, streaming, toolTurnInfo, uploading, yellowWarning]);
  const hasMobileComposerContext = screenSize === "mobile" && mobileComposerContextLabels.length > 0;
  const isComposerCompact = screenSize === "tablet" || (screenSize === "desktop" && composerWidthPx > 0 && composerWidthPx < 760);

  useEffect(() => {
    if (!hasMobileComposerContext) setShowMobileComposerContext(false);
  }, [hasMobileComposerContext]);

  type DisplayItem = { msg: ChatMessage; idx: number; hiddenMsgs?: ChatMessage[]; runnerGroup?: boolean };
  const displayData = useMemo(() => {
    // "[이전 추가 지시]" 로 다음 턴에 실려 나간 원문들. recovered_interrupt 버블을
    // 감출지는 이 실림 여부로만 판단한다 — 실리지 않았는데 감추면 그 지시는 화면에서
    // 통째로 사라지고, 보낸 사람은 무시당한 줄 안다(2026-09-16 실측 00a63b7a).
    const carriedInterruptText = messages
      .map(m => String(m.content || "").trimStart())
      .filter(t => t.startsWith("[이전 추가 지시]"))
      .join("\n");
    const sortedAll = [...messages]
      .filter(m => {
        // 러너 진행은 길이와 무관하게 통과시킨다. isHiddenSystemChatMessage 는
        // 50자 이하 어시스턴트를 잡아내는데, "🚀 [Pipeline Runner] 배포 시작:
        // runner-a553c01f"(42자) 같은 핵심 진행이 그 선 아래에 있다. 아래에서
        // 연속 구간을 한 줄로 접으므로 잡음이 되지 않는다.
        if (m.metadata?.kind === "auto_approve_expired") return true;
        if (isRunnerChatMessage(m)) return true;
        if (isHiddenSystemChatMessage(m)) return false;
        if (m.intent === "recovered_interrupt") {
          // 되살리는 것은 사용자의 추가지시 버블뿐이다. 같은 intent 로 저장된
          // 어시스턴트 중단 알림 6건(2026-09-16 실측)까지 풀면 잡음이 돌아온다.
          if (!isUserInterruptMessage(m)) return false;
          const body = normalizeQueuedInterruptDisplayContent(String(m.content || "")).slice(0, 40).trim();
          if (!body || carriedInterruptText.includes(body)) return false;
        }
        if (isShortInterruptionPlaceholder(m)) return false;
        if (isInterruptedLikeMessage(m)) {
          return hasMeaningfulDisplayContent(m);
        }
        return true;
      })
      .sort((a, b) => { const ta = new Date(a.created_at || 0).getTime(); const tb = new Date(b.created_at || 0).getTime(); if (ta !== tb) return ta - tb; if (a.role === "user" && b.role === "assistant") return -1; if (a.role === "assistant" && b.role === "user") return 1; return 0; });
    const renderSourceLimit = sortedAll.length > 500 ? 120 : 220;
    const sorted = sortedAll.length > renderSourceLimit ? sortedAll.slice(-renderSourceLimit) : sortedAll;
    const display: DisplayItem[] = [];
    let i = 0;
    while (i < sorted.length) {
      const msg = sorted[i];
      if (msg.metadata?.kind === "auto_approve_expired") {
        display.push({ msg, idx: i });
        i++;
        continue;
      }
      if (msg.role === "user" && !msg.content?.includes("[시스템]")) {
        const baseContent = msg.content || "";
        let j = i + 1;
        while (j < sorted.length &&
          sorted[j].role === "user" && sorted[j].metadata?.kind !== "auto_approve_expired" &&
          (sorted[j].content === baseContent ||
           (baseContent.length > 0 && sorted[j].content?.startsWith(baseContent)))) {
          j++;
        }
        if (j > i + 1) {
          display.push({ msg, idx: i, hiddenMsgs: sorted.slice(i + 1, j) });
          i = j;
          continue;
        }
      }
      // 러너 진행 메시지는 연속 구간을 한 덩어리로 묶는다. 한 작업이
      // 시작·리뷰·완료·배포로 네댓 건을 남기므로, 묶지 않으면 대화가 러너
      // 로그로 덮인다.
      if (isRunnerChatMessage(msg)) {
        let j = i + 1;
        while (j < sorted.length && sorted[j].metadata?.kind !== "auto_approve_expired" && isRunnerChatMessage(sorted[j])) j++;
        display.push({ msg, idx: i, hiddenMsgs: sorted.slice(i + 1, j), runnerGroup: true });
        i = j;
        continue;
      }
      if (msg.role === "assistant" && msg.intent !== "rate_limited") {
        const baseContent = normalizedMessageContent(msg);
        const isDraftLike = (item: ChatMessage) =>
          item.intent === "streaming_placeholder" ||
          isLocalTransientMessage(item) ||
          isShortInterruptionPlaceholder(item);
        let j = i + 1;
        while (j < sorted.length && sorted[j].role === "assistant" && sorted[j].metadata?.kind !== "auto_approve_expired") {
          const next = sorted[j];
          const nextContent = normalizedMessageContent(next);
          const sameExecutionDraft =
            Boolean(msg.execution_id) &&
            msg.execution_id === next.execution_id &&
            (isDraftLike(msg) || isDraftLike(next));
          const _prefixLen = Math.min(100, baseContent.length, nextContent.length);
          const overlaps =
            _prefixLen >= 30 &&
            baseContent.substring(0, _prefixLen) === nextContent.substring(0, _prefixLen);
          const eitherInterrupted =
            isShortInterruptionPlaceholder(msg) ||
            isShortInterruptionPlaceholder(next);
          const historicalTrail =
            isCollapsedAssistantHistoryMessage(msg) ||
            isCollapsedAssistantHistoryMessage(next);
          if (!sameExecutionDraft && !eitherInterrupted && !historicalTrail && (!overlaps || (!isDraftLike(msg) && !isDraftLike(next)))) break;
          j++;
        }
        if (j > i + 1) {
          const group = sorted.slice(i, j);
          const keeperPriority = (item: ChatMessage) => {
            if (item.intent !== "streaming_placeholder" && !isLocalTransientMessage(item) && item.model_used !== "interrupted") return 2;
            if (item.model_used === "recovered") return 1;
            if (isShortInterruptionPlaceholder(item)) return -1;
            if (isInterruptedLikeMessage(item) && hasMeaningfulDisplayContent(item)) return 1;
            return 0;
          };
          const keeper = group
            .slice()
            .sort((a, b) => {
              const priorityDiff = keeperPriority(b) - keeperPriority(a);
              if (priorityDiff !== 0) return priorityDiff;
              return normalizedMessageContent(b).length - normalizedMessageContent(a).length;
            })[0];
          display.push({ msg: keeper, idx: i, hiddenMsgs: group.filter((item) => item.id !== keeper.id) });
          i = j;
          continue;
        }
      }
      display.push({ msg, idx: i });
      i++;
    }
    // PERF P1: 렌더링 cap — DOM 노드 과부하 방지 (이전 메시지는 "이전 대화 불러오기" 버튼으로 접근)
    const MAX_RENDER_FULL = display.length > 400 ? 200 : 150;  // AADS-MSG-VANISH-P0: 숨김(러너/시스템) 메시지 제외한 표시 대상 기준으로 산정
    const progressive = progressiveRenderCap != null && progressiveRenderCap < MAX_RENDER_FULL;
    const MAX_RENDER = progressive ? progressiveRenderCap : MAX_RENDER_FULL;
    const cappedBase = display.length > MAX_RENDER ? display.slice(display.length - MAX_RENDER) : display;
    const cappedIds = new Set(cappedBase.map((item) => item.msg.id));
    const protectedLocalQuestions = display
      .filter((item) => (
        !cappedIds.has(item.msg.id) &&
        (
          localQuestionEchoIdsRef.current.has(item.msg.id) ||
          (item.msg.role === "user" && item.msg.intent !== "system_trigger")
        )
      ))
      .slice(progressive ? 0 : -20);  // AADS-MSG-VANISH-P0: CEO 입력 질문 버블은 렌더 cap에서 절대 탈락시키지 않는다(단계 렌더 중에는 수십 ms 뒤 전체 단계에서 붙는다)
    const capped = [...protectedLocalQuestions, ...cappedBase].sort((a, b) => a.idx - b.idx);
    const lastAssistantId = capped.slice().reverse().find(d => {
      const m = d.msg;
      const isSystemMsg = isHiddenSystemChatMessage(m);
      if (isSystemMsg || m.role !== "assistant") return false;
      // P0-FIX: content 있는 streaming_placeholder도 last assistant로 인정 (접힘 방지)
      if (m.intent === "streaming_placeholder" && !hasMeaningfulDisplayContent(m)) return false;
      return true;
    })?.msg.id;
    // 고지값은 상한 상수가 아니라 실제 화면에 담긴 메시지 수다. display 항목 하나가
    // dedup·러너 묶음으로 여러 메시지를 품으므로 hiddenMsgs 까지 센다.
    const renderedCount = capped.reduce((n, item) => n + 1 + (item.hiddenMsgs?.length ?? 0), 0);
    return {
      display: capped,
      lastAssistantId,
      totalCount: sortedAll.length,
      renderedCount,
      // 단계 렌더 중에는 "최근 N건 표시 중" 안내를 띄우지 않는다(수십 ms 뒤 전체가 그려진다).
      truncated: !progressive && renderedCount < sortedAll.length,
    };
  }, [messages, progressiveRenderCap]);

  // 세션이 바뀌면 단계 렌더를 처음부터. 메시지 로딩이 끝난 뒤 다음 단계로 넓힌다.
  const progressiveSidRef = useRef<string | null>(null);
  const progressiveFollowBottomRef = useRef(false);
  useEffect(() => {
    const sid = activeSession?.id ?? null;
    if (progressiveSidRef.current === sid) return;
    progressiveSidRef.current = sid;
    setProgressiveRenderCap(PROGRESSIVE_RENDER_STEPS[0] ?? null);
  }, [activeSession?.id]);
  // 첫 메시지가 그려지면 미뤄 둔 비핵심 요청을 내보낸다(api.ts 의 부팅 게이트).
  useEffect(() => {
    if (!messagesLoading && messages.length > 0) releaseChatBootGate();
  }, [messagesLoading, messages.length]);
  useEffect(() => {
    if (progressiveRenderCap == null || messagesLoading || messages.length === 0) return;
    const next = PROGRESSIVE_RENDER_STEPS.find((step) => step > progressiveRenderCap) ?? null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // 먼저 그린 것이 화면에 칠해진 뒤(rAF) 다음 단계를 잡는다.
    const raf = requestAnimationFrame(() => {
      timer = setTimeout(() => {
        // 넓히기 직전에 보던 위치를 본다. 중간을 읽고 있었으면 그 메시지·오프셋을 지키고(prepend 앵커),
        // 맨 아래였으면 앵커 대신 맨 아래 따라가기를 유지한다. 앵커로만 복원하면 그 뒤 늦게 커지는
        // 내용(코드 블록·이미지)을 따라가지 못해 맨 아래보다 131~553px 위에 멈췄다(1f4e262f 실측).
        const anchor = chatViewportController.captureAnchor();
        if (anchor && !anchor.wasNearBottom) {
          chatViewportController.enqueueMutationAnchor(anchor, "prepend");
        } else {
          progressiveFollowBottomRef.current = true;
        }
        setProgressiveRenderCap(next);
      }, 30);
    });
    return () => {
      cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
    };
  }, [progressiveRenderCap, messagesLoading, messages.length, chatViewportController]);
  // 단계가 넓어져 DOM 이 바뀐 직후(페인트 전) 잡아 둔 위치로 되돌린다. messages 변경 때와 같은 커밋 경로다.
  useLayoutEffect(() => {
    chatViewportController.commitPendingIntent();
    if (progressiveFollowBottomRef.current) {
      progressiveFollowBottomRef.current = false;
      chatViewportController.settleAfterMessageChange(false, false);
    }
  }, [chatViewportController, progressiveRenderCap]);

  // PERF: O(1) lookup maps
  // 미반영 판정은 시간이 지나야 참이 된다. 20초마다 다시 계산해
  // 적색 배지가 유예시간 직후에 뜨게 한다.
  const [interruptIndexTick, setInterruptIndexTick] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setInterruptIndexTick(Date.now()), 20_000);
    return () => window.clearInterval(timer);
  }, []);
  const interruptIndex = useMemo(
    () => buildInterruptIndex(messages, {
      streamingSessionActive: Boolean(streaming || waitingBgResponse),
      now: interruptIndexTick,
    }),
    [messages, streaming, waitingBgResponse, interruptIndexTick],
  );
  const jumpToMessage = useCallback((messageId: string) => {
    if (typeof document === "undefined") return;
    const row = document.querySelector<HTMLElement>(`[data-message-id="${messageId}"]`);
    if (!row) return;
    // 뷰포트 쓰기는 전부 어댑터를 거친다(WP02 계약, viewport-controller.test.mjs).
    // 여기서 scrollIntoView 를 직접 부르면 채팅 스크롤 정책이 주인을 둘 갖게
    // 되고, 그게 지금까지 스크롤이 튀던 방식이다.
    scrollMessageElementIntoView(row);
    const previous = row.style.outline;
    row.style.outline = "2px solid rgba(37,99,235,0.55)";
    window.setTimeout(() => { row.style.outline = previous; }, 1600);
  }, [scrollMessageElementIntoView]);
  const resendInterrupt = useCallback((msg: ChatMessage) => {
    // 자동 재전송은 하지 않는다. 같은 지시가 두 번 들어가는 것보다
    // 한 번 더 누르게 하는 편이 낫다.
    const text = normalizeQueuedInterruptDisplayContent(String(msg.content || ""));
    if (!text) return;
    handleCopyToInput(text);
  }, [handleCopyToInput]);

  const messageByIdMap = useMemo(() => {
    const map = new Map<string, ChatMessage>();
    for (const m of messages) map.set(m.id, m);
    return map;
  }, [messages]);

  const artifactByIdMap = useMemo(() => {
    const map = new Map<string, Artifact>();
    for (const a of artifacts) map.set(a.id, a);
    return map;
  }, [artifacts]);

  useMockupChatTargets({
    sessionId: activeSession?.id ?? null,
    replyArtifactId: replyToMessage?.artifact_id ?? null,
    artifacts,
    workspaceProject: mockupProjectKey,
  });

  // 알림 링크로 들어왔을 때, 이 대화에 같은 검토 건의 카드가 있으면 같은 아티팩트 패널에서 연다. 없으면 고정 패널로 연다.
  // 링크의 mockup_revision 은 카드를 열 때도 보존한다(과거 판은 볼 수 있고 승인은 패널이 막는다).
  const [mockupRevisionHint, setMockupRevisionHint] = useState<MockupDeepLink | null>(null);
  useEffect(() => {
    if (!panelMockup) return;
    const hit = findMockupArtifact(artifacts, panelMockup);
    if (!hit) return;
    setMockupRevisionHint(panelMockup);
    handleViewArtifactStable(hit.id);
    if (screenSize !== "desktop") setMobileOverlay("artifact");
    setPanelMockup(null);
  }, [panelMockup, artifacts, handleViewArtifactStable, screenSize]);
  useEffect(() => { setMockupRevisionHint(null); }, [activeSession?.id]);

  // ══════════════════════════════════════════════════════════════════
  // Render
  // ══════════════════════════════════════════════════════════════════
  return (
    <div
      style={{
        ...vars,
        display: "flex",
        height: "100dvh",
        overflow: "hidden",
        background: "var(--ct-bg)",
        color: "var(--ct-text)",
        transition: "background 0.3s, color 0.3s",
        fontFamily: "Arial, Helvetica, sans-serif",
        position: "relative",
      }}
      onClick={() => { setContextMenu(null); setPanelMenuOpen(false); }}
      onTouchStart={onSwipeStart}
      onTouchEnd={onSwipeEnd}
    >
      {(approvalError || approvalNotice) && (
        <div
          data-approval-banner
          style={{
            position: "fixed", zIndex: 10060, left: 12, right: 12, margin: "0 auto", maxWidth: 560,
            top: "calc(8px + env(safe-area-inset-top, 0px))", maxHeight: "36dvh", overflowY: "auto",
            display: "flex", flexDirection: "column", gap: 6, pointerEvents: "none",
          }}
        >
          {[approvalNotice, approvalError].filter(Boolean).map((text, i) => (
            <div
              key={i}
              role="alert"
              style={{
                pointerEvents: "auto", boxSizing: "border-box", minWidth: 0, padding: "8px 12px", borderRadius: 10,
                border: "1px solid rgba(239,68,68,.5)", background: "var(--ct-bg)", color: "var(--ct-text)",
                boxShadow: "0 8px 24px rgba(0,0,0,.3)", fontSize: 12.5, lineHeight: 1.55,
                whiteSpace: "pre-wrap", overflowWrap: "anywhere", wordBreak: "break-word",
              }}
            >
              <span>{text}</span>
              <span style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                <button type="button" onClick={refreshActiveApprovals} style={{ minHeight: 32, padding: "4px 12px", borderRadius: 7, fontSize: 12, fontWeight: 600, border: "1px solid var(--ct-border)", background: "transparent", color: "var(--ct-text)", cursor: "pointer" }}>승인 목록 다시 조회</button>
                <button type="button" onClick={() => { setApprovalNotice(""); setApprovalError(""); }} style={{ minHeight: 32, padding: "4px 12px", borderRadius: 7, fontSize: 12, fontWeight: 600, border: "1px solid var(--ct-border)", background: "transparent", color: "var(--ct-text)", cursor: "pointer" }}>닫기</button>
              </span>
            </div>
          ))}
        </div>
      )}
      {highRiskQueue.length > 0 && (
        <HighRiskConfirmDialog
          request={highRiskQueue[0]}
          pendingCount={highRiskQueue.length}
          busy={highRiskBusy}
          onConfirm={() => void confirmHighRiskApproval()}
          onCancel={cancelHighRiskApproval}
        />
      )}
      {updateAvailable && <UpdateBanner onRefresh={doRefresh} />}
      {/* ── 라이트박스 ── */}
      {lightboxSrcs.length > 0 && (
        <div onClick={() => setLightboxSrcs([])} style={{
          position: "fixed", inset: 0, zIndex: 9999,
          background: "rgba(0,0,0,0.92)",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          <img src={lightboxSrcs[lightboxIdx]} onClick={e => e.stopPropagation()}
            style={{ maxWidth: "90vw", maxHeight: "90vh", objectFit: "contain", borderRadius: "8px" }} />
          {lightboxSrcs.length > 1 && <>
            <button onClick={e => { e.stopPropagation(); setLightboxIdx(i => (i - 1 + lightboxSrcs.length) % lightboxSrcs.length); }}
              style={{ position: "absolute", left: "16px", top: "50%", transform: "translateY(-50%)",
                background: "rgba(255,255,255,0.15)", border: "none", color: "#fff",
                fontSize: "24px", padding: "8px 16px", borderRadius: "8px", cursor: "pointer" }}>◀</button>
            <button onClick={e => { e.stopPropagation(); setLightboxIdx(i => (i + 1) % lightboxSrcs.length); }}
              style={{ position: "absolute", right: "16px", top: "50%", transform: "translateY(-50%)",
                background: "rgba(255,255,255,0.15)", border: "none", color: "#fff",
                fontSize: "24px", padding: "8px 16px", borderRadius: "8px", cursor: "pointer" }}>▶</button>
            <div style={{ position: "absolute", bottom: "16px", color: "#fff", fontSize: "14px",
              background: "rgba(0,0,0,0.5)", padding: "4px 12px", borderRadius: "12px" }}>
              {lightboxIdx + 1} / {lightboxSrcs.length}
            </div>
          </>}
          <button onClick={() => setLightboxSrcs([])} style={{
            position: "absolute", top: "16px", right: "16px",
            background: "rgba(255,255,255,0.15)", border: "none", color: "#fff",
            fontSize: "20px", padding: "6px 12px", borderRadius: "8px", cursor: "pointer" }}>✕</button>
        </div>
      )}
      {/* ── 완료 토스트 ── */}
      {completionToast && (
        <div style={{
          position: "fixed", top: 24, left: "50%", transform: "translateX(-50%)",
          zIndex: 9999, background: completionToastKind === "interrupted" ? "#f59e0b" : "#22c55e", color: "#fff", padding: "10px 24px",
          borderRadius: 8, fontSize: 14, fontWeight: 600, boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
          animation: "fadeIn 0.3s ease",
        }}>
          {completionToast}
        </div>
      )}
      {/* ── 아티팩트 저장 토스트 (우하단) ── */}
      {artifactToast && (
        <div style={{
          position: "fixed", bottom: 24, right: 24,
          zIndex: 9999, background: "var(--ct-accent)", color: "#fff", padding: "10px 18px",
          borderRadius: 8, fontSize: 13, fontWeight: 600, boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
          animation: "fadeIn 0.3s ease",
        }}>
          {artifactToast}
        </div>
      )}
      {artifactListTruncated && showArtifactPanel && (
        <div style={{
          position: "fixed", bottom: artifactToast ? 72 : 24, right: 24,
          zIndex: 9998, background: "rgba(15,23,42,0.92)", color: "#e2e8f0",
          padding: "8px 12px", borderRadius: 8, fontSize: 12,
          border: "1px solid rgba(148,163,184,0.28)", boxShadow: "0 4px 12px rgba(0,0,0,0.24)",
        }}>
          산출물은 최근 {CHAT_ARTIFACT_RENDER_LIMIT}개만 표시 중
        </div>
      )}
      {/* ── Image generation modal ── */}
      {showImageGen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.7)",
            zIndex: 1000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowImageGen(false); }}
        >
          <div
            style={{
              background: "var(--ct-card, #1e2130)",
              borderRadius: "16px",
              padding: "24px",
              width: "400px",
              maxWidth: "90vw",
              border: "1px solid var(--ct-border, #2d3148)",
            }}
          >
            <h3 style={{ color: "#a78bfa", marginBottom: "16px", fontSize: "1rem" }}>
              🎨 AI 이미지 생성
            </h3>
            <textarea className="aads-focus-border"
              value={imageGenPrompt}
              onChange={(e) => setImageGenPrompt(e.target.value)}
              placeholder="이미지 프롬프트 입력 (예: 서울 야경, 미래도시, 귀여운 강아지...)"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleImageGen(); } }}
              style={{
                width: "100%",
                height: "100px",
                background: "var(--ct-bg, #0f1117)",
                border: "1px solid var(--ct-border, #2d3148)",
                borderRadius: "8px",
                color: "var(--ct-text, #e2e8f0)",
                padding: "10px",
                fontSize: "0.85rem",
                resize: "none",
                outline: "none",
                boxSizing: "border-box",
              }}
            />
            <div style={{ display: "flex", gap: "8px", marginTop: "12px", justifyContent: "flex-end" }}>
              <button
                onClick={() => setShowImageGen(false)}
                style={{
                  padding: "8px 16px",
                  borderRadius: "8px",
                  border: "1px solid var(--ct-border, #2d3148)",
                  background: "transparent",
                  color: "var(--ct-text2, #94a3b8)",
                  cursor: "pointer",
                }}
              >
                취소
              </button>
              <button
                onClick={handleImageGen}
                disabled={imageGenLoading}
                style={{
                  padding: "8px 20px",
                  borderRadius: "8px",
                  border: "none",
                  background: "linear-gradient(135deg, #7c3aed, #4f46e5)",
                  color: "#fff",
                  cursor: imageGenLoading ? "wait" : "pointer",
                  fontWeight: 600,
                  opacity: imageGenLoading ? 0.7 : 1,
                }}
              >
                {imageGenLoading ? "생성 중..." : "생성"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Keyframe styles ── */}
      <style>{`
        @keyframes ct-bounce {
          0%,80%,100%{transform:scale(0.6);opacity:0.4}
          40%{transform:scale(1);opacity:1}
        }
        @keyframes ct-blink {
          0%,100%{opacity:1;transform:scaleY(1)} 50%{opacity:0.28;transform:scaleY(0.72)}
        }
        @keyframes ct-theme {
          from{opacity:0.7} to{opacity:1}
        }
        @keyframes ct-pulse-dot {
          0%,100%{box-shadow:0 0 0 0 rgba(239,68,68,0.5)}
          50%{box-shadow:0 0 0 5px rgba(239,68,68,0)}
        }
        .ct-msg-enter { animation: ct-theme 0.2s ease; }
      `}</style>

      {/* ── Context Menu ── */}
      {contextMenu && (
        <div
          style={{
            position: "fixed",
            left: contextMenu.x,
            top: contextMenu.y,
            zIndex: 2000,
            background: "var(--ct-card)",
            border: "1px solid var(--ct-border)",
            borderRadius: "8px",
            padding: "4px",
            boxShadow: "0 4px 20px rgba(0,0,0,0.35)",
            minWidth: "140px",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {[
            {
              icon: "🔗",
              label: "새창에서 열기",
              color: "var(--ct-text)",
              action: () => {
                window.open(`${window.location.origin}/chat#${contextMenu.session.id}`, "_blank");
                setContextMenu(null);
              },
            },
            {
              icon: contextMenu.session.pinned ? "📌" : "📌",
              label: contextMenu.session.pinned ? "고정 해제" : "고정",
              color: "var(--ct-text)",
              action: () => togglePin(contextMenu.session),
            },
            {
              icon: "🏷️",
              label: "태그 편집",
              color: "var(--ct-text)",
              action: () => {
                setTagEditSession({ id: contextMenu.session.id, tags: [...(contextMenu.session.tags || [])] });
                setTagInput("");
                setContextMenu(null);
              },
            },
            {
              icon: "✏️",
              label: "이름 변경",
              color: "var(--ct-text)",
              action: () => {
                setRenaming({ id: contextMenu.session.id, value: contextMenu.session.title });
                setContextMenu(null);
              },
            },
            {
              icon: "🗑️",
              label: "삭제",
              color: "#ef4444",
              action: () => deleteSession(contextMenu.session.id),
            },
          ].map((item) => (
            <button
              key={item.label}
              onClick={item.action}
              style={{
                display: "block",
                width: "100%",
                textAlign: "left",
                padding: "8px 12px",
                fontSize: "13px",
                background: "none",
                border: "none",
                cursor: "pointer",
                color: item.color,
                borderRadius: "4px",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "var(--ct-hover)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
            >
              {item.icon} {item.label}
            </button>
          ))}
        </div>
      )}

      {/* ── 태그 편집 모달 ── */}
      {tagEditSession && (
        <div
          style={{
            position: "fixed", inset: 0, zIndex: 3000,
            background: "rgba(0,0,0,0.5)",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}
          onClick={() => setTagEditSession(null)}
        >
          <div
            style={{
              background: "var(--ct-card)", borderRadius: "12px", padding: "20px",
              width: "340px", maxWidth: "90vw",
              boxShadow: "0 8px 30px rgba(0,0,0,0.4)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontWeight: 700, fontSize: "14px", color: "var(--ct-text)", marginBottom: "12px" }}>
              태그 편집
            </div>
            {/* 현재 태그 */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "10px", minHeight: "28px" }}>
              {tagEditSession.tags.map((t) => (
                <span
                  key={t}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: "4px",
                    padding: "3px 8px", fontSize: "11px", borderRadius: "12px",
                    background: "var(--ct-accent)", color: "#fff",
                  }}
                >
                  {t}
                  <button
                    onClick={() => {
                      const next = tagEditSession.tags.filter((x) => x !== t);
                      setTagEditSession({ ...tagEditSession, tags: next });
                    }}
                    style={{
                      background: "none", border: "none", cursor: "pointer",
                      color: "#fff", fontSize: "12px", padding: "0 2px", lineHeight: 1,
                    }}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            {/* 기본 태그 제안 */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: "4px", marginBottom: "10px" }}>
              {["KIS", "GO100", "AADS", "SF", "NTV2", "기능개선", "버그수정", "전략"].map((t) => (
                <button
                  key={t}
                  onClick={() => {
                    if (!tagEditSession.tags.includes(t)) {
                      setTagEditSession({ ...tagEditSession, tags: [...tagEditSession.tags, t] });
                    }
                  }}
                  style={{
                    padding: "2px 8px", fontSize: "10px", borderRadius: "10px",
                    background: tagEditSession.tags.includes(t) ? "var(--ct-accent)" : "var(--ct-hover)",
                    color: tagEditSession.tags.includes(t) ? "#fff" : "var(--ct-text2)",
                    border: "1px solid var(--ct-border)", cursor: "pointer",
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
            {/* 커스텀 태그 입력 */}
            <div style={{ display: "flex", gap: "6px", marginBottom: "14px" }}>
              <input className="aads-focus-border"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && tagInput.trim()) {
                    if (!tagEditSession.tags.includes(tagInput.trim())) {
                      setTagEditSession({ ...tagEditSession, tags: [...tagEditSession.tags, tagInput.trim()] });
                    }
                    setTagInput("");
                  }
                }}
                placeholder="커스텀 태그 입력..."
                style={{
                  flex: 1, padding: "6px 10px", fontSize: "12px",
                  background: "var(--ct-input)", color: "var(--ct-text)",
                  border: "1px solid var(--ct-border)", borderRadius: "6px", outline: "none",
                }}
              />
            </div>
            {/* 저장/취소 */}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
              <button
                onClick={() => setTagEditSession(null)}
                style={{
                  padding: "6px 14px", fontSize: "12px", borderRadius: "6px",
                  background: "var(--ct-hover)", color: "var(--ct-text)",
                  border: "1px solid var(--ct-border)", cursor: "pointer",
                }}
              >
                취소
              </button>
              <button
                onClick={() => {
                  updateSessionTags(tagEditSession.id, tagEditSession.tags);
                  setTagEditSession(null);
                }}
                style={{
                  padding: "6px 14px", fontSize: "12px", borderRadius: "6px",
                  background: "var(--ct-accent)", color: "#fff",
                  border: "none", cursor: "pointer",
                }}
              >
                저장
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 세션 생성 모달 ── */}
      {showCreateSession && (
        <div
          style={{
            position: "fixed", inset: 0, zIndex: 3000,
            background: "rgba(0,0,0,0.5)",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}
          onClick={() => setShowCreateSession(false)}
        >
          <div
            style={{
              background: "var(--ct-card)", borderRadius: "16px",
              padding: "22px", width: "380px", maxWidth: "92vw",
              border: "1px solid var(--ct-border)",
              boxShadow: "0 8px 40px rgba(0,0,0,0.4)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: "0 0 14px 0", fontSize: "16px", color: "var(--ct-text)" }}>
              새 세션 생성
            </h3>
            <div style={{
              display: "flex", alignItems: "center", gap: "8px",
              padding: "8px 10px", border: "1px solid var(--ct-border)",
              borderRadius: "8px", color: "var(--ct-text)", marginBottom: "12px",
              background: "var(--ct-hover)",
            }}>
              <span>{activeWsObj?.icon || "📁"}</span>
              <strong style={{ fontSize: "13px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {activeWsName}
              </strong>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <div>
                <label style={{ fontSize: "11px", color: "var(--ct-text2)", display: "block", marginBottom: "4px" }}>
                  세션명
                </label>
                <input className="aads-focus-border"
                  autoFocus
                  value={newSessionTitle}
                  onChange={(e) => setNewSessionTitle(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") submitCreateSession(); }}
                  placeholder="비우면 프로젝트 번호로 자동 생성"
                  maxLength={200}
                  style={{
                    width: "100%", padding: "8px 12px", fontSize: "13px",
                    background: "var(--ct-input)", color: "var(--ct-text)",
                    border: "1px solid var(--ct-border)", borderRadius: "8px",
                    outline: "none", boxSizing: "border-box",
                  }}
                />
              </div>
              <div>
                <label style={{ fontSize: "11px", color: "var(--ct-text2)", display: "block", marginBottom: "4px" }}>
                  역할
                </label>
                <select
                  value={newSessionRoleKey}
                  onChange={(e) => setNewSessionRoleKey(e.target.value)}
                  style={{
                    width: "100%", padding: "8px 12px", fontSize: "13px",
                    background: "var(--ct-input)", color: "var(--ct-text)",
                    border: "1px solid var(--ct-border)", borderRadius: "8px",
                    outline: "none", boxSizing: "border-box",
                  }}
                >
                  {roleOptions.map((role) => (
                    <option key={role.id} value={role.id}>{role.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ fontSize: "11px", color: "var(--ct-text2)", display: "block", marginBottom: "4px" }}>
                  모델
                </label>
                <select
                  value={newSessionModel}
                  onChange={(e) => setNewSessionModel(e.target.value)}
                  style={{
                    width: "100%", padding: "8px 12px", fontSize: "13px",
                    background: "var(--ct-input)", color: "var(--ct-text)",
                    border: "1px solid var(--ct-border)", borderRadius: "8px",
                    outline: "none", boxSizing: "border-box",
                  }}
                >
                  {displayedNewSessionModels.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ display: "flex", gap: "8px", marginTop: "4px" }}>
                <button
                  onClick={() => setShowCreateSession(false)}
                  style={{
                    flex: 1, padding: "8px", fontSize: "13px",
                    background: "var(--ct-hover)", color: "var(--ct-text)",
                    border: "1px solid var(--ct-border)", borderRadius: "8px",
                    cursor: "pointer",
                  }}
                >
                  취소
                </button>
                <button
                  onClick={submitCreateSession}
                  disabled={!activeWs}
                  style={{
                    flex: 1, padding: "8px", fontSize: "13px", fontWeight: 600,
                    background: activeWs ? "var(--ct-accent)" : "var(--ct-hover)",
                    color: "#fff", border: "none", borderRadius: "8px",
                    cursor: activeWs ? "pointer" : "not-allowed",
                    opacity: activeWs ? 1 : 0.5,
                  }}
                >
                  생성
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── 프로젝트 추가 모달 ── */}
      {showAddProject && (
        <div
          style={{
            position: "fixed", inset: 0, zIndex: 3000,
            background: "rgba(0,0,0,0.5)",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}
          onClick={() => setShowAddProject(false)}
        >
          <div
            style={{
              background: "var(--ct-card)", borderRadius: "16px",
              padding: "24px", width: "360px", maxWidth: "90vw",
              border: "1px solid var(--ct-border)",
              boxShadow: "0 8px 40px rgba(0,0,0,0.4)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: "0 0 16px 0", fontSize: "16px", color: "var(--ct-text)" }}>
              새 프로젝트 추가
            </h3>
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <div>
                <label style={{ fontSize: "11px", color: "var(--ct-text2)", display: "block", marginBottom: "4px" }}>
                  프로젝트 코드 (영문)
                </label>
                <input
                  autoFocus
                  value={newProjectCode}
                  onChange={(e) => setNewProjectCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                  placeholder="예: MYAPP"
                  maxLength={10}
                  style={{
                    width: "100%", padding: "8px 12px", fontSize: "14px",
                    background: "var(--ct-input)", color: "var(--ct-text)",
                    border: "1px solid var(--ct-border)", borderRadius: "8px",
                    outline: "none", boxSizing: "border-box", fontWeight: 700,
                    letterSpacing: "1px",
                  }}
                  onFocus={(e) => (e.target.style.borderColor = "var(--ct-accent)")}
                  onBlur={(e) => (e.target.style.borderColor = "var(--ct-border)")}
                />
              </div>
              <div>
                <label style={{ fontSize: "11px", color: "var(--ct-text2)", display: "block", marginBottom: "4px" }}>
                  프로젝트 이름
                </label>
                <input
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="예: 내 프로젝트"
                  maxLength={50}
                  style={{
                    width: "100%", padding: "8px 12px", fontSize: "14px",
                    background: "var(--ct-input)", color: "var(--ct-text)",
                    border: "1px solid var(--ct-border)", borderRadius: "8px",
                    outline: "none", boxSizing: "border-box",
                  }}
                  onFocus={(e) => (e.target.style.borderColor = "var(--ct-accent)")}
                  onBlur={(e) => (e.target.style.borderColor = "var(--ct-border)")}
                  onKeyDown={(e) => { if (e.key === "Enter") addProject(); }}
                />
              </div>
              <div>
                <label style={{ fontSize: "11px", color: "var(--ct-text2)", display: "block", marginBottom: "4px" }}>
                  아이콘 (이모지)
                </label>
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  {["📁", "💻", "🚀", "📊", "🎯", "🔧", "📱", "🌐", "🤖", "💰"].map((icon) => (
                    <button
                      key={icon}
                      onClick={() => setNewProjectIcon(icon)}
                      style={{
                        padding: "6px 10px", fontSize: "16px",
                        background: newProjectIcon === icon ? "var(--ct-accent)" : "var(--ct-hover)",
                        border: newProjectIcon === icon ? "2px solid var(--ct-accent)" : "1px solid var(--ct-border)",
                        borderRadius: "8px", cursor: "pointer",
                      }}
                    >
                      {icon}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label style={{ fontSize: "11px", color: "var(--ct-text2)", display: "block", marginBottom: "4px" }}>
                  기본 역할
                </label>
                <select
                  value={newProjectDefaultRole}
                  onChange={(e) => setNewProjectDefaultRole(e.target.value)}
                  style={{
                    width: "100%", padding: "8px 12px", fontSize: "13px",
                    background: "var(--ct-input)", color: "var(--ct-text)",
                    border: "1px solid var(--ct-border)", borderRadius: "8px",
                    outline: "none", boxSizing: "border-box",
                  }}
                >
                  {roleOptions.map((role) => (
                    <option key={role.id} value={role.id}>{role.label}</option>
                  ))}
                </select>
              </div>
              {newProjectCode && (
                <div style={{ fontSize: "12px", color: "var(--ct-text2)", padding: "4px 0" }}>
                  미리보기: <strong style={{ color: "var(--ct-text)" }}>[{newProjectCode}] {newProjectName || "..."}</strong>
                  <br />
                  세션명 예시: <strong style={{ color: "var(--ct-accent)" }}>{newProjectCode}-001</strong>, {newProjectCode}-002, ...
                  <br />
                  기본 역할: <strong style={{ color: "var(--ct-accent)" }}>{getRoleLabel(newProjectDefaultRole)}</strong>
                </div>
              )}
              <div style={{ display: "flex", gap: "8px", marginTop: "4px" }}>
                <button
                  onClick={() => setShowAddProject(false)}
                  style={{
                    flex: 1, padding: "8px", fontSize: "13px",
                    background: "var(--ct-hover)", color: "var(--ct-text)",
                    border: "1px solid var(--ct-border)", borderRadius: "8px",
                    cursor: "pointer",
                  }}
                >
                  취소
                </button>
                <button
                  onClick={addProject}
                  disabled={!newProjectCode || !newProjectName.trim()}
                  style={{
                    flex: 1, padding: "8px", fontSize: "13px", fontWeight: 600,
                    background: newProjectCode && newProjectName.trim() ? "var(--ct-accent)" : "var(--ct-hover)",
                    color: "#fff", border: "none", borderRadius: "8px",
                    cursor: newProjectCode && newProjectName.trim() ? "pointer" : "not-allowed",
                    opacity: newProjectCode && newProjectName.trim() ? 1 : 0.5,
                  }}
                >
                  추가
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Hidden file input ── */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="*/*"
        style={{ display: "none" }}
        onChange={(e) => { handleFiles(e.target.files); e.target.value = ""; }}
      />

      {/* ── Mobile/Tablet overlay backdrop ── */}
      {!panelMode && mobileOverlay && screenSize !== "desktop" && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            zIndex: 100,
          }}
          onClick={() => setMobileOverlay(null)}
        />
      )}

      {/* LEFT SIDEBAR */}
      {!panelMode && <ChatSidebar
        screenSize={screenSize} leftOpen={leftOpen} setLeftOpen={setLeftOpen}
        mobileOverlay={mobileOverlay} setMobileOverlay={setMobileOverlay}
        activeWsObj={activeWsObj} activeWsName={activeWsName}
        workspaces={workspaces} activeWs={activeWs} onWorkspaceToggle={toggleSidebarWorkspace}
        expandedWorkspaceIds={expandedWorkspaceIds}
        workspaceSessions={sidebarSessionsByWorkspace}
        approvalDecisionTick={approvalDecisionTick}
        workspaceSessionLoading={workspaceSessionLoading}
        workspaceSessionErrors={workspaceSessionErrors}
        filteredSessions={filteredSessions}
        renaming={renaming} setRenaming={setRenaming} commitRename={commitRename}
        activeSession={activeSession} onSessionSelect={selectSidebarSession}
        isInitialLoadRef={isInitialLoadRef}
        onSessionContextMenu={onSessionContextMenu}
        search={search} setSearch={setSearch}
        createSession={openCreateSessionModal} deleteSession={deleteSession}
        deleteWorkspace={deleteWorkspace}
        renameWorkspace={renameWorkspace}
        setShowAddProject={setShowAddProject}
        theme={theme} toggleTheme={toggleTheme}
        tagFilter={tagFilter} setTagFilter={setTagFilter} allTags={allTags}
      />}


      {/* ════════════════════════════════════════════════════════════
          CENTER CHAT AREA
      ════════════════════════════════════════════════════════════ */}
      <div
        style={{ flex: 1, minWidth: "0", display: "flex", flexDirection: "column", overflow: "hidden" }}
        onDrop={onDrop}
        onDragOver={(e) => e.preventDefault()}
      >
        {/* Chat Header */}
          {!panelMode && <div
            className={screenSize === "mobile" ? "ct-mobile-chat-header" : undefined}
            style={{
            padding: screenSize === "mobile" ? "6px 8px" : "10px 14px",
            borderBottom: "1px solid var(--ct-border)",
            background: "var(--ct-sb)",
            display: "flex",
            alignItems: "center",
            gap: screenSize === "mobile" ? "6px" : "10px",
            flexWrap: "wrap",
            flexShrink: 0,
          }}
        >
          {/* Mobile: hamburger for left sidebar */}
          {screenSize !== "desktop" && (
            <button
              onClick={() => setMobileOverlay("sidebar")}
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                color: "var(--ct-text2)",
                fontSize: "20px",
                width: "44px",
                height: "44px",
                padding: "0",
              }}
            >
              ☰
            </button>
          )}
          {/* Desktop: expand sidebar if collapsed */}
          {screenSize === "desktop" && !leftOpen && (
            <button
              onClick={() => setLeftOpen(true)}
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                color: "var(--ct-text2)",
                fontSize: "16px",
                padding: "4px",
              }}
              title="사이드바 펼치기"
            >
              ▶
            </button>
          )}

          {/* Session title */}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              title={activeSession?.title || "새 대화를 시작하세요"}
              style={{
                fontWeight: 600,
                fontSize: screenSize === "mobile" ? "17px" : "14px",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {activeSession?.title || "새 대화를 시작하세요"}
            </div>
            <div style={{ fontSize: screenSize === "mobile" ? "13px" : "11px", color: "var(--ct-text2)", marginTop: "1px" }}>
              {activeSession
                ? `${activeSession.id.slice(0, 8)}... · ${activeSession.message_count ?? 0}개 메시지`
                : "세션 없음"}
            </div>
          </div>

          {screenSize === "mobile" && (
            <div style={{ display: "flex", gap: "4px", flexShrink: 0 }}>
              <button
                type="button"
                onClick={() => changeMobileChatFont(-1)}
                disabled={mobileChatFontPx <= 17}
                aria-label="채팅 글씨 줄이기"
                title="채팅 글씨 줄이기"
                style={{
                  minWidth: "44px",
                  height: "44px",
                  padding: "0 8px",
                  borderRadius: "8px",
                  border: "1px solid var(--ct-border)",
                  background: "var(--ct-hover)",
                  color: "var(--ct-text)",
                  cursor: mobileChatFontPx <= 17 ? "not-allowed" : "pointer",
                  opacity: mobileChatFontPx <= 17 ? 0.45 : 1,
                  fontSize: "16px",
                  fontWeight: 800,
                }}
              >
                A-
              </button>
              <button
                type="button"
                onClick={() => changeMobileChatFont(1)}
                disabled={mobileChatFontPx >= 24}
                aria-label="채팅 글씨 키우기"
                title="채팅 글씨 키우기"
                style={{
                  minWidth: "44px",
                  height: "44px",
                  padding: "0 8px",
                  borderRadius: "8px",
                  border: "1px solid var(--ct-border)",
                  background: "var(--ct-hover)",
                  color: "var(--ct-text)",
                  cursor: mobileChatFontPx >= 24 ? "not-allowed" : "pointer",
                  opacity: mobileChatFontPx >= 24 ? 0.45 : 1,
                  fontSize: "18px",
                  fontWeight: 900,
                }}
              >
                A+
              </button>
            </div>
          )}

          {screenSize === "mobile" && (
            <button
              type="button"
              onClick={() => setShowMobileControls((prev) => !prev)}
              aria-expanded={showMobileControls}
              title="모바일 설정"
              style={{
                minWidth: "46px",
                height: "44px",
                padding: "0 10px",
                borderRadius: "8px",
                border: "1px solid var(--ct-border)",
                background: showMobileControls ? "var(--ct-accent)" : "var(--ct-hover)",
                color: showMobileControls ? "#fff" : "var(--ct-text)",
                cursor: "pointer",
                fontSize: "16px",
                fontWeight: 700,
                flexShrink: 0,
              }}
            >
              설정
            </button>
          )}

          <div
            style={screenSize === "mobile"
              ? {
                  display: showMobileControls ? "grid" : "none",
                  gridTemplateColumns: "1fr",
                  gap: "8px",
                  width: "100%",
                  paddingTop: "8px",
                }
              : { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px", width: "100%", minWidth: 0 }}
          >
          {/* Role selector */}
          <select
            value={roleKey}
            disabled={!activeSession}
            onChange={(e) => {
              const newRole = e.target.value;
              setRoleKey(newRole);
              if (activeWs) localStorage.setItem(`aads-chat-role-${activeWs}`, newRole);
              if (activeSession) {
                setSessions((prev) =>
                  prev.map((s) => (s.id === activeSession.id ? { ...s, role_key: newRole } : s))
                );
                setActiveSession((prev) =>
                  prev && prev.id === activeSession.id ? { ...prev, role_key: newRole } : prev
                );
                chatApi(`/chat/sessions/${activeSession.id}`, {
                  method: "PUT",
                  body: JSON.stringify({ role_key: newRole }),
                }).catch(() => {});
              }
            }}
            title="세션 역할"
            style={{
              fontSize: "12px",
              padding: "5px 8px",
              background: "var(--ct-card)",
              color: "var(--ct-text)",
              border: "1px solid var(--ct-border)",
              borderRadius: "6px",
              cursor: activeSession ? "pointer" : "not-allowed",
              maxWidth: "160px",
              outline: "none",
              opacity: activeSession ? 1 : 0.6,
              ...(screenSize === "mobile" ? { width: "100%", maxWidth: "none", minHeight: "44px", fontSize: "16px" } : {}),
            }}
          >
            {roleOptions.map((role) => (
              <option key={role.id} value={role.id}>
                {role.label}
              </option>
            ))}
            {roleKey && !roleOptions.some(r => r.id === roleKey) && (
              <option value={roleKey}>{roleKey}</option>
            )}
          </select>

          {/* Model selector */}
          <select
            value={selectedModelValue}
            aria-label="채팅 모델"
            onChange={(e) => saveSelectedModel(e.target.value)}
            style={{
              fontSize: "12px",
              padding: "5px 8px",
              background: "var(--ct-card)",
              color: "var(--ct-text)",
              border: "1px solid var(--ct-border)",
              borderRadius: "6px",
              cursor: "pointer",
              maxWidth: "200px",
              outline: "none",
              ...(screenSize === "mobile" ? { width: "100%", maxWidth: "none", minHeight: "44px", fontSize: "16px" } : {}),
            }}
          >
            {!selectableModels.some((m) => m.id === selectedModelValue) && <option value={selectedModelValue} disabled>{selectedModelValue} (목록에 없음)</option>}
            {displayedModels.map((m) => (
              <option key={m.id} value={m.id} disabled={!m.isActive}>
                {m.name} ({["자동", "무료", "변동"].includes(m.cost) ? m.cost : `${m.cost}/M`})
              </option>
            ))}
          </select>

          <SessionEffortControl sessionId={activeSession?.id ?? null} completion={activeSession ? effortCompletion[activeSession.id] || 0 : 0} />
          {activeSession && <SessionAutoApproveCard key={activeSession.id} sessionId={activeSession.id} openSignal={autoApproveOpenSignal} onOpenHistory={panelMode ? undefined : () => {
            setArtifactTab("auto_approvals");
            setSelectedArtifactIdx(0);
            if (screenSize !== "desktop") setMobileOverlay("artifact");
            else setArtifactMode("full");
          }} />}

          {modelSaveState?.status === "saving" && <span role="status">모델 저장 중 · 완료 후 전송할 수 있습니다.</span>}
          {modelSaveState?.status === "error" && <span role="alert">
            모델 저장에 실패했습니다. 전송 전에 다시 저장해 주세요.
            <button type="button" onClick={() => saveSelectedModel(modelSaveState.model)}>다시 저장</button>
          </span>}
          {runtimeModels === null && <span role="alert">
            모델 목록을 불러오지 못했습니다 ·
            <button type="button" style={{ minHeight: 44, minWidth: 44 }} onClick={() => void refreshChatModelCatalog()}>다시 시도</button>
          </span>}
          {runtimeModels !== null && selectableModels.find((option) => option.id === selectedModelValue)?.isActive !== true && <span role="status">
            선택한 모델이 비활성이거나 카탈로그에 없습니다. 다른 모델을 선택하거나
            <button type="button" onClick={() => void refreshChatModelCatalog()}>목록 재시도</button>
          </span>}

          <select
            value={responseMode}
            onChange={(e) => {
              const nextMode: ChatResponseMode = e.target.value === "fast" ? "fast" : e.target.value === "plan" ? "plan" : "quality";
              responseModeRef.current = nextMode;
              setResponseMode(nextMode);
              localStorage.setItem("aads-chat-response-mode", nextMode);
            }}
            title={responseMode === "plan" ? RESPONSE_MODE_PLAN_HINT : "응답 모드"}
            aria-label="응답 모드"
            data-testid="chat-response-mode"
            style={{
              fontSize: "12px",
              padding: "5px 8px",
              background: "var(--ct-card)",
              color: "var(--ct-text)",
              border: "1px solid var(--ct-border)",
              borderRadius: "6px",
              cursor: "pointer",
              maxWidth: "128px",
              outline: "none",
              ...(screenSize === "mobile" ? { width: "100%", maxWidth: "none", minHeight: "44px", fontSize: "16px" } : {}),
            }}
          >
            <option value="quality">완성 우선</option>
            <option value="fast">빠른 완료</option>
            <option value="plan">계획만</option>
          </select>

          <button
            onClick={enablePushNotifications}
            disabled={pushStatus === "unsupported" || pushStatus === "denied"}
            title={
              pushStatus === "granted"
                ? "앱 알림 연결됨"
                : pushStatus === "not_configured"
                  ? "서버 푸시 키 미설정"
                  : pushStatus === "denied"
                    ? "브라우저에서 알림 권한이 차단됨"
                    : "앱 알림 켜기"
            }
            aria-label="앱 알림"
            style={{
              width: "30px",
              height: "30px",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "14px",
              background: pushStatus === "granted" ? "var(--ct-accent)" : "var(--ct-hover)",
              border: "none",
              borderRadius: "6px",
              cursor: pushStatus === "unsupported" || pushStatus === "denied" ? "not-allowed" : "pointer",
              color: pushStatus === "granted" ? "#fff" : "var(--ct-text2)",
              flexShrink: 0,
              opacity: pushStatus === "unsupported" || pushStatus === "denied" ? 0.45 : 1,
              ...(screenSize === "mobile" ? { width: "100%", minHeight: "44px", borderRadius: "8px", fontSize: "18px" } : {}),
            }}
          >
            🔔
          </button>

          <button
            onClick={toggleVoiceAlerts}
            disabled={!voiceAlertsSupported}
            title={
              !voiceAlertsSupported
                ? "이 브라우저는 음성 안내를 지원하지 않음"
                : voiceAlertsEnabled
                  ? "음성 안내 켜짐"
                  : "음성 안내 꺼짐"
            }
            aria-label="음성 안내"
            aria-pressed={voiceAlertsEnabled}
            style={{
              width: "30px",
              height: "30px",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "14px",
              background: voiceAlertsEnabled ? "var(--ct-accent)" : "var(--ct-hover)",
              border: "none",
              borderRadius: "6px",
              cursor: voiceAlertsSupported ? "pointer" : "not-allowed",
              color: voiceAlertsEnabled ? "#fff" : "var(--ct-text2)",
              flexShrink: 0,
              opacity: voiceAlertsSupported ? 1 : 0.45,
              ...(screenSize === "mobile" ? { width: "100%", minHeight: "44px", borderRadius: "8px", fontSize: "18px" } : {}),
            }}
          >
            {voiceAlertsEnabled ? "🔊" : "🔇"}
          </button>

          {/* Export session */}
          {activeSession && (
            <button
              onClick={() => {
                const a = document.createElement("a");
                a.href = `${BASE_URL}/chat/sessions/${activeSession.id}/export?format=markdown`;
                a.download = "";
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
              }}
              title="대화 내보내기 (.md)"
              style={{
                padding: "5px 10px",
                fontSize: "12px",
                background: "var(--ct-hover)",
                border: "none",
                borderRadius: "6px",
                cursor: "pointer",
                color: "var(--ct-text2)",
                whiteSpace: "nowrap",
                flexShrink: 0,
                ...(screenSize === "mobile" ? { width: "100%", minHeight: "44px", fontSize: "16px" } : {}),
              }}
            >
              ⬇ 내보내기
            </button>
          )}

          <button
            onClick={() => {
              setArtifactTab("agenda");
              setSelectedArtifactIdx(0);
              if (screenSize !== "desktop") {
                setMobileOverlay("artifact");
              } else {
                setArtifactMode("full");
              }
            }}
            title="아이디어 메모 창 열기"
            style={{
              padding: "5px 10px",
              fontSize: "12px",
              background: artifactTab === "agenda" ? "var(--ct-accent)" : "var(--ct-hover)",
              border: "none",
              borderRadius: "6px",
              cursor: "pointer",
              color: artifactTab === "agenda" ? "#fff" : "var(--ct-text2)",
              whiteSpace: "nowrap",
              flexShrink: 0,
              ...(screenSize === "mobile" ? { width: "100%", minHeight: "44px", fontSize: "16px" } : {}),
            }}
          >
            📋 아이디어 메모
          </button>

          {isInternalAdmin && (
            <a
              href="/braming"
              target="_blank"
              rel="noopener noreferrer"
              title="브레인스토밍 새 창으로 열기"
              aria-label="브레인스토밍 새 창으로 열기"
              style={{
                padding: "5px 10px",
                fontSize: "12px",
                background: "var(--ct-hover)",
                border: "none",
                borderRadius: "6px",
                cursor: "pointer",
                color: "var(--ct-text2)",
                whiteSpace: "nowrap",
                flexShrink: 0,
                textDecoration: "none",
                ...(screenSize === "mobile" ? { width: "100%", minHeight: "44px", fontSize: "16px", display: "flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box" } : {}),
              }}
            >
              🧠 브레인스토밍 ↗
            </a>
          )}

          {/* Artifact toggle */}
          <button
            onClick={() =>
              screenSize !== "desktop"
                ? setMobileOverlay("artifact")
                : setArtifactMode((m) => (m === "full" ? "mini" : m === "mini" ? "hidden" : "full"))
            }
            title="아티팩트 패널 토글 (Ctrl+])"
            style={{
              padding: "5px 10px",
              fontSize: "12px",
              background: "var(--ct-hover)",
              border: "none",
              borderRadius: "6px",
              cursor: "pointer",
              color: "var(--ct-text2)",
              whiteSpace: "nowrap",
              flexShrink: 0,
              ...(screenSize === "mobile" ? { width: "100%", minHeight: "44px", fontSize: "16px" } : {}),
            }}
          >
            📄{artifactMode === "hidden" && screenSize === "desktop" ? "▶" : "◀"}
          </button>
          </div>
        </div>}

        {!panelMode && <UsageBar />}
        {/* Messages */}
        <div style={{ position: "relative", flex: 1, minHeight: 0, overflow: "hidden" }}>
        {!panelMode && (
          <div style={{ position: "absolute", top: 6, right: 14, zIndex: 8 }}>
            <MockupReviewBadge project={mockupProjectKey} sessionId={activeSession?.id ?? null} onOpenMockup={setPanelMockup} />
          </div>
        )}
        <div
          ref={messagesContainerRef}
          className="ct-messages-scroll"
          data-follow-mode={chatFollowMode}
          style={{
            "--ct-mobile-font-size": `${mobileChatFontPx}px`,
            "--ct-mobile-code-font-size": `${panelMode ? PANEL_BODY_FONT_PX - 1 : Math.max(15, mobileChatFontPx - 2)}px`,
            height: "100%",
            overflowY: "auto",
            overflowAnchor: "none" as never,
            scrollBehavior: "auto",
            fontSize: screenSize === "mobile" ? `${mobileChatFontPx}px` : undefined,
            padding: panelMode ? `10px ${PANEL_SIDE_PADDING_PX}px` : screenSize === "mobile" ? "10px 8px" : "16px",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          } as React.CSSProperties}
        >
          {hasMoreMessages && (
            <button
              onClick={loadOlderMessages}
              disabled={loadingOlderRef.current}
              style={{
                alignSelf: "center",
                padding: "6px 16px",
                fontSize: "13px",
                color: "var(--ct-text2)",
                background: "var(--ct-bg2)",
                border: "1px solid var(--ct-border)",
                borderRadius: "8px",
                cursor: "pointer",
                marginBottom: "8px",
                opacity: loadingOlderRef.current ? 0.6 : 1,
              }}
            >
              ▲ 이전 대화 불러오기
            </button>
          )}
          {/* P0-4: 세션 요약 카드 — 세션에 메시지가 있을 때 최초 진입 시 표시 */}
          {screenSize !== "mobile" && activeSession?.id && messages.length > 0 && (activeSession.message_count ?? messages.length) < 200 && (
            <SessionSummaryCard sessionId={activeSession.id} />
          )}

          {/* C-1: 로딩 스켈레톤 */}
          {messagesLoading && messages.length === 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px", padding: "20px 0" }}>
              {[1, 2, 3].map((i) => (
                <div key={i} style={{ display: "flex", gap: "12px", alignItems: i % 2 === 0 ? "flex-end" : "flex-start", flexDirection: "column" }}>
                  <div style={{
                    width: i % 2 === 0 ? "60%" : "75%",
                    height: "60px",
                    borderRadius: "12px",
                    background: "var(--ct-bg2)",
                    animation: "pulse 1.5s ease-in-out infinite",
                    alignSelf: i % 2 === 0 ? "flex-end" : "flex-start",
                  }} />
                </div>
              ))}
              <style>{"@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }"}</style>
            </div>
          )}
          {messages.length === 0 && !streaming && !messagesLoading && (
            <div
              style={{
                textAlign: "center",
                paddingTop: screenSize === "mobile" ? "24px" : "60px",
                color: "var(--ct-text2)",
              }}
            >
              <div style={{ fontSize: screenSize === "mobile" ? "34px" : "42px", marginBottom: "12px" }}>{isInternalAdmin ? "🧭" : "💬"}</div>
              <div style={{ fontSize: screenSize === "mobile" ? "20px" : "18px", fontWeight: 700, marginBottom: "8px" }}>
                {isInternalAdmin ? "Personal Assistant" : "AI Chat"}
              </div>
              <div style={{ fontSize: screenSize === "mobile" ? "16px" : "13px", lineHeight: 1.6, marginBottom: screenSize === "mobile" ? "14px" : "20px" }}>
                {isInternalAdmin
                  ? "오늘의 운영, 일정, 작업, 승인 대기 항목을 바로 물어보세요."
                  : "내 작업공간에서 할 일을 말하거나 아래 질문으로 시작하세요."}
              </div>
              {screenSize !== "mobile" && <div
                style={{
                  display: "flex",
                  justifyContent: "center",
                  flexWrap: "wrap",
                  gap: "8px",
                  marginBottom: "18px",
                }}
              >
                {(isInternalAdmin ? [
                  "오늘 내가 확인해야 할 작업과 승인 대기 항목을 요약해줘",
                  "AADS 상태, 러너, 배포 리스크를 우선순위로 보고해줘",
                  "내 개인 아젠다와 다음 실행 계획을 정리해줘",
                ] : [
                  "처음 사용하는데 어떻게 시작하면 되는지 알려줘",
                  "내 프로젝트 목표와 다음 단계를 정리해줘",
                  "팀원 초대와 권한 설정 방법을 알려줘",
                ]).map((prompt) => (
                  <button
                    key={prompt}
                    onClick={() => sendMessage(prompt)}
                    style={{
                      padding: "8px 12px",
                      fontSize: "12px",
                      borderRadius: "8px",
                      border: "1px solid var(--ct-border)",
                      background: "var(--ct-hover)",
                      color: "var(--ct-text)",
                      cursor: "pointer",
                      maxWidth: "260px",
                    }}
                  >
                    {prompt}
                  </button>
                  ))}
              </div>}
              {screenSize !== "mobile" && <div
                style={{
                  display: "inline-flex",
                  flexDirection: "column",
                  gap: "6px",
                  textAlign: "left",
                  fontSize: "12px",
                  background: "var(--ct-card)",
                  border: "1px solid var(--ct-border)",
                  borderRadius: "12px",
                  padding: "14px 20px",
                }}
              >
                <span>1. 하고 싶은 일이나 현재 막힌 점을 입력합니다.</span>
                <span>2. 결과물은 아티팩트 패널에서 다시 확인합니다.</span>
                <span>3. 팀원은 Team 메뉴에서 초대하고 역할을 지정합니다.</span>
              </div>}
            </div>
          )}

          {/* 프로액티브 브리핑 카드 */}
          {briefing && (
            <div
              className="ct-msg-enter"
              style={{
                display: "flex",
                justifyContent: "flex-start",
                marginBottom: "8px",
              }}
            >
              <div style={{ maxWidth: "85%", width: "100%" }}>
                <div
                  style={{
                    padding: briefing.collapsed ? "10px 16px" : "14px 18px",
                    borderRadius: "18px",
                    borderBottomLeftRadius: "4px",
                    fontSize: "13px",
                    lineHeight: "1.7",
                    background: theme === "dark"
                      ? "linear-gradient(135deg, rgba(59,130,246,0.12), rgba(99,102,241,0.08))"
                      : "linear-gradient(135deg, rgba(59,130,246,0.08), rgba(99,102,241,0.05))",
                    color: "var(--ct-text)",
                    border: `1px solid ${theme === "dark" ? "rgba(99,102,241,0.3)" : "rgba(59,130,246,0.2)"}`,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      cursor: "pointer",
                    }}
                    onClick={() =>
                      setBriefing((prev) =>
                        prev ? { ...prev, collapsed: !prev.collapsed } : null
                      )
                    }
                  >
                    <span style={{ fontWeight: 600, fontSize: "13px" }}>
                      {briefing.scope === "tenant" || briefing.scope === "customer_tenant"
                        ? "📋 내 조직 브리핑"
                        : "📋 CEO 운영 브리핑"}
                    </span>
                    <span
                      style={{
                        fontSize: "11px",
                        color: "var(--ct-text2)",
                        marginLeft: "8px",
                        userSelect: "none",
                      }}
                    >
                      {briefing.collapsed ? "▶ 펼치기" : "▼ 접기"}
                    </span>
                  </div>
                  {!briefing.collapsed && (
                    <div style={{ marginTop: "8px" }}>
                      <MarkdownBlock text={briefing.message} />
                    </div>
                  )}
                </div>
                <div
                  style={{
                    fontSize: "11px",
                    color: "var(--ct-text2)",
                    marginTop: "4px",
                    marginLeft: "4px",
                  }}
                >
                  {briefing.scope === "tenant" || briefing.scope === "customer_tenant"
                    ? "조직 자동 브리핑"
                    : "시스템 자동 브리핑"} · {new Date().toLocaleString("ko-KR", {
                    timeZone: "Asia/Seoul",
                    month: "numeric",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </div>
              </div>
            </div>
          )}

          {loadError && (
            <div style={{ padding: "12px 16px", background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: "8px", color: "#ef4444", margin: "8px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>{loadError}</span>
              <button onClick={() => { setLoadError(null); window.location.reload(); }} style={{ background: "#ef4444", color: "white", border: "none", borderRadius: "4px", padding: "4px 12px", cursor: "pointer" }}>새로고침</button>
            </div>
          )}

          {/* 4번: 중복 메시지 압축 렌더링 — 고지 건수는 실제 렌더된 메시지 수(renderedCount) 기준 */}
          {(displayData.truncated || hasMoreMessages) && (
            <div style={{ textAlign: "center", padding: "8px", fontSize: "12px", color: "var(--ct-text2)" }}>
              {displayData.truncated
                ? `최근 ${displayData.renderedCount}건 표시 중 (불러온 ${displayData.totalCount}건)`
                : "이전 대화가 더 있습니다 — 위 '이전 대화 불러오기'를 눌러 주세요"}
            </div>
          )}
          {showGoalStrip && (
            // 대화 목록 맨 위에 두면 스크롤과 함께 올라가 버린다 —
            // 메시지가 150건 넘는 창에서는 사실상 보이지 않는다. 붙여 둔다.
            // 한 줄 드롭다운 버튼·7그룹 목록·자동승인 칩은 GoalStrip 이 그린다(목업 goal-dropdown_*).
            <div style={{
              position: "sticky", top: 0, zIndex: 5,
              // 오른쪽 위에 떠 있는 '🖼 목업' 버튼(absolute, z-index 8)이 정리 칩을 덮어 클릭을 막으므로 그 자리만큼 비운다.
              margin: "0 0 8px", padding: panelMode ? "6px 0" : "6px 136px 6px 0",
              background: "var(--ct-bg)", borderBottom: "1px solid var(--ct-border)",
            }}>
              <GoalStrip
                goals={stripGoals}
                halted={goalsHalted}
                open={goalStripOpen}
                onOpenChange={setGoalStripOpen}
                panelGoalId={panelGoalId}
                onToggleGoal={(goalId) => { setPanelMockup(null); setPanelGoalId(panelGoalId === goalId ? null : goalId); }}
                summary={stripSummary}
                unlinkedCount={unlinkedGoalJobs}
                cleanupTotal={cleanupPool.total}
                cardOpen={dormancyCardOpen}
                onToggleCard={() => setDormancyCardOpen((v) => !v)}
                signalsError={goalSignalsError}
                isMobile={screenSize === "mobile"}
                onRefresh={() => setGoalRefreshTick((t) => t + 1)}
              />
            </div>
          )}
          {dormancyCardOpen && (
            <DormancyCard
              state={dormancyState}
              candidates={cleanupPool}
              openGoals={triageOpenGoals}
              candidatesVersion={triageVersion}
              pausedAutoApproval={pausedAutoApproval}
              openGoalCount={stripSummary ? stripSummary.open : null}
              openP0Count={stripSummary ? stripSummary.p0 : null}
              isMobile={screenSize === "mobile"}
              retrying={goalSignalsRetrying}
              onRetry={() => {
                setGoalSignalsRetrying(true);
                void loadGoalSignals().finally(() => setGoalSignalsRetrying(false));
              }}
              onClose={() => setDormancyCardOpen(false)}
              onOpenGoal={(goalId) => { setPanelMockup(null); setPanelGoalId(goalId); }}
              onApply={applyGoalTriage}
              onApplied={finishGoalTriage}
              onRefreshCandidates={loadGoalSignals}
            />
          )}

          <ChatErrorBoundary>
          {(() => {
            const { display, lastAssistantId } = displayData;
            const legacyPhase = adaptLegacyExecutionPhase({
              streaming,
              waitingForBackground: waitingBgResponse,
              stopping: stopRequesting,
            });
            const chatCapabilities = deriveChatCapabilities({
              execution: { ...chatRuntimeRef.current.snapshot.execution, phase: legacyPhase },
              features: chatRuntimeRef.current.snapshot.features,
            });
            const historyActionsLocked = !chatCapabilities.canReplaceResponse;
            const activeDraftId = activeStreamingMessageId(messages, activeSession?.id, currentExecutionIdRef.current);
            return display.map(({ msg, idx, hiddenMsgs, runnerGroup }) => {
              if (msg.metadata?.kind === "auto_approve_expired") return <AutoApproveExpiredCard key={msg.render_key || msg.id || idx} sessionId={msg.session_id} metadata={msg.metadata} createdAt={msg.created_at} onOpenSettings={() => setAutoApproveOpenSignal(value => value + 1)} />;
              const isExpanded = expandedDupeGroups.has(msg.id);
              // 러너 진행은 한 줄로 접는다. 접지 않고 다 펼치면 대화가 러너
              // 로그로 덮이고, 아예 감추면 러너가 32분을 일하는 동안 화면이
              // 죽어 있다(2026-09-17 세션 9fa305c5 실측).
              if (runnerGroup) {
                return (
                  <RunnerProgressGroup
                    key={msg.render_key || msg.id || idx}
                    head={msg}
                    rest={hiddenMsgs || []}
                    expanded={isExpanded}
                    onToggle={() => setExpandedDupeGroups((prev) => {
                      const next = new Set(prev);
                      if (next.has(msg.id)) next.delete(msg.id); else next.add(msg.id);
                      return next;
                    })}
                  />
                );
              }
              const hasActiveReplyState = msg.id === activeDraftId && (streaming || waitingBgResponse);
              const hasLiveStatusHint = msg.id === activeDraftId && isLiveStreamStatusHint(toolStatus);
              const keepStreamingBubbleLive = hasActiveReplyState || hasLiveStatusHint;
              // P0-SINGLE-SOURCE: displayData에서 이미 필터링 — 이중 필터 제거
              return (
                <React.Fragment key={msg.render_key || msg.render_id || msg.id || idx}>
                  <MessageItem
                    msg={msg}
                    idx={idx}
                    historyActionsLocked={historyActionsLocked}
                    editingMsgId={editingMsgId}
                    editText={editText}
                    setEditingMsgId={setEditingMsgId}
                    setEditText={setEditText}
                    handleDeleteMessage={handleDeleteMessage}
                    handleCopyToInput={handleCopyToInput}
                    handleEditResend={handleEditResend}
                    onRegenerate={handleRegenerate}
                    onCreateDirectiveFromResponse={handleCreateDirectiveDraft}
                    directiveDrafting={directiveDrafting}
                    onReplyTo={setReplyToMessage}
                    onBranch={setBranchPoint}
                    replyTarget={msg.reply_to_id ? messageByIdMap.get(msg.reply_to_id) || null : null}
                    isActiveStreaming={
                      keepStreamingBubbleLive &&
                      (streamingSessionRef.current === activeSession?.id || hasLiveStatusHint)
                    }
                    streamingContent={
                      keepStreamingBubbleLive
                        ? (streamBuf || bgPartialContent || msg.content || undefined)
                        : undefined
                    }
                    streamingThinking={
                      keepStreamingBubbleLive ? thinkingBuf : undefined
                    }
                    streamToolStatus={
                      keepStreamingBubbleLive ? toolStatus : undefined
                    }
                    streamToolLogs={
                      keepStreamingBubbleLive ? toolLogs : undefined
                    }
                    onStopStreaming={
                      keepStreamingBubbleLive ? stopStreaming : undefined
                    }
                    stopRequesting={stopRequesting}
                    onResumeInterrupted={(modelOverride) => {
                      if (!activeSession?.id) return;
                      void requestResumeOnce(activeSession.id, {
                        cooldownMs: 0,
                        modelOverride,
                        resetRetryCount: true,
                        force: true,
                      });
                    }}
                    selectedResumeModel={selectedModelValue}
                    onViewReport={msg.intent === "pipeline_runner" ? handleViewReportStable : undefined}
                    linkedArtifact={msg.artifact_id ? artifactByIdMap.get(msg.artifact_id) : undefined}
                    onViewArtifact={handleViewArtifactStable}
                    onDocumentLinkClick={handleDocumentLinkClickStable}
                    onOpenLightbox={handleOpenLightboxStable}
                    isLastAssistantMsg={msg.id === lastAssistantId}
                    onRequestToolHydration={requestToolHydration}
                    onViewportTarget={scrollMessageElementIntoView}
                    screenSize={screenSize}
                    mobileFontPx={mobileChatFontPx}
                    appliedInterrupts={
                      msg.role === "assistant" && msg.execution_id
                        ? interruptIndex.appliedByExecution.get(String(msg.execution_id))
                        : undefined
                    }
                    interruptUnresolved={interruptIndex.unresolvedIds.has(msg.id)}
                    onJumpToMessage={jumpToMessage}
                    onResendInterrupt={resendInterrupt}
                    onApplyPendingInterrupt={applyPendingInterrupt}
                    onCancelPendingInterrupt={cancelOnePendingInterrupt}
                    onRetractMessage={retractMessage}
                    interruptLifecycle={interruptLifecycleMap[msg.id]}
                    bubbleApprovals={approvalsByMessage.get(msg.id)}
                    bubbleVaultCards={vaultCardsByMessage.get(msg.id)}
                    onDismissVaultCard={dismissVaultCard}
                    approvalBusyId={approvalBusy}
                    approvalErrors={approvalCardErrors}
                    onDismissApprovalError={dismissApprovalCardError}
                    onRefreshApprovals={refreshActiveApprovals}
                    onDecideApproval={(id, decision, scope) => void decideApproval(id, decision, scope)}
                    onOpenApproval={openApprovalPopup}
                    onExtraInstruction={(text) => { void sendMessage(text); }}
                  />
                  {hiddenMsgs && hiddenMsgs.length > 0 && !isExpanded && (
                    <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "-6px", marginBottom: "4px", paddingRight: "4px" }}>
                      <button
                        onClick={() => setExpandedDupeGroups(prev => { const next = new Set(prev); next.add(msg.id); return next; })}
                        style={{ fontSize: "11px", color: "var(--ct-text2)", background: "rgba(255,255,255,0.06)", border: "1px solid var(--ct-border)", borderRadius: "10px", padding: "2px 8px", cursor: "pointer" }}
                      >같은 메시지 +{hiddenMsgs.length}회 ▾</button>
                    </div>
                  )}
                  {hiddenMsgs && isExpanded && hiddenMsgs.map((hm, hi) => (
                    <MessageItem
                      key={hm.id || `hidden-${hi}`}
                      msg={hm}
                      idx={idx + hi + 1}
                      historyActionsLocked={historyActionsLocked}
                      editingMsgId={editingMsgId}
                      editText={editText}
                      setEditingMsgId={setEditingMsgId}
                      setEditText={setEditText}
                      handleDeleteMessage={handleDeleteMessage}
                      handleCopyToInput={handleCopyToInput}
                      handleEditResend={handleEditResend}
                      onRegenerate={handleRegenerate}
                      onCreateDirectiveFromResponse={handleCreateDirectiveDraft}
                      directiveDrafting={directiveDrafting}
                      onReplyTo={setReplyToMessage}
                      onBranch={setBranchPoint}
                      replyTarget={msg.reply_to_id ? messageByIdMap.get(msg.reply_to_id) || null : null}
                      isActiveStreaming={false}
                      onResumeInterrupted={(modelOverride) => {
                        if (!activeSession?.id) return;
                        void requestResumeOnce(activeSession.id, {
                          cooldownMs: 0,
                          modelOverride,
                          resetRetryCount: true,
                          force: true,
                        });
                      }}
                      selectedResumeModel={selectedModelValue}
                      onViewReport={hm.intent === "pipeline_runner" ? handleViewReportStable : undefined}
                      linkedArtifact={hm.artifact_id ? artifactByIdMap.get(hm.artifact_id) : undefined}
                      onViewArtifact={handleViewArtifactStable}
                      onDocumentLinkClick={handleDocumentLinkClickStable}
                      onOpenLightbox={handleOpenLightboxStable}
                      isLastAssistantMsg={false}
                      onRequestToolHydration={requestToolHydration}
                      onViewportTarget={scrollMessageElementIntoView}
                      screenSize={screenSize}
                      mobileFontPx={mobileChatFontPx}
                    />
                  ))}
                  {hiddenMsgs && hiddenMsgs.length > 0 && isExpanded && (
                    <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "-6px", marginBottom: "4px", paddingRight: "4px" }}>
                      <button
                        onClick={() => setExpandedDupeGroups(prev => { const next = new Set(prev); next.delete(msg.id); return next; })}
                        style={{ fontSize: "11px", color: "var(--ct-text2)", background: "rgba(255,255,255,0.06)", border: "1px solid var(--ct-border)", borderRadius: "10px", padding: "2px 8px", cursor: "pointer" }}
                      >접기 ▴</button>
                    </div>
                  )}
                </React.Fragment>
              );
            });
          })()}
          </ChatErrorBoundary>

          {/* Invisible Recovery: streaming flag만 남고 placeholder가 없을 때도 대기 버블 표시 */}
          {ENABLE_STANDALONE_RECOVERY_BUBBLE && waitingBgResponse && (!streaming || !messages.some((message) => isStreamingPlaceholderMessage(message))) && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
              <div
                style={{
                  padding: "12px 16px",
                  borderRadius: "18px",
                  borderBottomLeftRadius: "4px",
                  fontSize: screenSize === "mobile" ? `${mobileChatFontPx}px` : "14px",
                  lineHeight: "1.6",
                  maxWidth: "80%",
                  background: "var(--ct-ai)",
                  color: "var(--ct-text)",
                  border: "1px solid var(--ct-border)",
                }}
              >
                {bgPartialContent ? (
                  <>
                    <MarkdownBlock text={bgPartialContent} onDocumentLinkClick={handleDocumentLinkClickStable} />
                    <StreamingCaret />
                  </>
                ) : (
                  <div style={{ display: "flex", gap: "4px", alignItems: "center", height: "20px" }}>
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        style={{
                          width: "7px", height: "7px", borderRadius: "50%",
                          background: "var(--ct-accent)", display: "inline-block",
                          animation: "ct-bounce 1.2s infinite",
                          animationDelay: `${i * 0.2}s`,
                        }}
                      />
                    ))}
                    <StreamingCaret />
                  </div>
                )}
              </div>
              <button
                type="button"
                title={stopRequesting ? "응답 중단 요청 중" : "응답 생성 중단"}
                aria-label={stopRequesting ? "응답 중단 요청 중" : "응답 생성 중단"}
                disabled={stopRequesting}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (stopRequesting) return;
                  stopBackgroundStreaming();
                }}
                style={{
                  marginTop: "4px", marginLeft: "4px",
                  minHeight: "26px",
                  padding: "2px 9px",
                  fontSize: "11px", fontWeight: 700,
                  background: stopRequesting ? "rgba(239, 68, 68, 0.12)" : "transparent",
                  color: stopRequesting ? "#ef4444" : "var(--ct-muted)",
                  border: `1px solid ${stopRequesting ? "rgba(239, 68, 68, 0.35)" : "var(--ct-border)"}`,
                  borderRadius: "10px",
                  cursor: stopRequesting ? "wait" : "pointer",
                  opacity: stopRequesting ? 0.82 : 1,
                  transition: "all 0.15s",
                }}
                onMouseEnter={(e) => {
                  if (stopRequesting) return;
                  e.currentTarget.style.background = "#ef4444";
                  e.currentTarget.style.color = "#fff";
                  e.currentTarget.style.borderColor = "#ef4444";
                }}
                onMouseLeave={(e) => {
                  if (stopRequesting) return;
                  e.currentTarget.style.background = "transparent";
                  e.currentTarget.style.color = "var(--ct-muted)";
                  e.currentTarget.style.borderColor = "var(--ct-border)";
                }}
              >{stopRequesting ? "중지중" : "■ 중지"}</button>
            </div>
          )}

          {/* 승인 팝업 — 막힌 실행을 화면 위로 올린다. 닫아도 아래 카드와 플로팅 배지로 남는다. */}
          {popupApprovals.length > 0 && typeof document !== "undefined" && createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`승인 대기 ${popupApprovals.length}건`}
              onClick={closeApprovalPopup}
              style={{
                position: "fixed", inset: 0, zIndex: 10050,
                background: "rgba(8,10,16,.55)",
                display: "flex", justifyContent: "center",
                alignItems: screenSize === "mobile" ? "flex-end" : "center",
                padding: screenSize === "mobile" ? 0 : 24,
              }}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  width: "100%", maxWidth: 540, maxHeight: "84vh", overflowY: "auto",
                  background: "var(--ct-bg)", color: "var(--ct-text)",
                  border: "1px solid rgba(214,53,59,.45)", borderTop: "4px solid #D6353B",
                  borderRadius: screenSize === "mobile" ? "16px 16px 0 0" : 14,
                  boxShadow: "0 18px 60px rgba(0,0,0,.45)",
                  padding: "16px 16px 14px",
                }}
              >
                <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 4 }}>
                  🔴 승인 대기 {popupApprovals.length}건 — 실행이 막혀 있습니다
                </div>
                <div style={{ fontSize: 12, color: "var(--ct-text2)", lineHeight: 1.6, marginBottom: 12 }}>
                  이 대화에서 <b>보호 게이트에 막힌 작업</b>입니다. 승인해야 이어서 진행됩니다.{" "}
                  범위는 넓을수록 오래갑니다 — <b>이번 건만</b> 1회/2시간,{" "}
                  <b>같은 대상</b> 20회/2시간, <b>이 대화 동안</b> 50회/4시간,{" "}
                  <b>이 프로젝트 동안</b> 100회/8시간. 어느 것도 무제한이 아니며 시간이 지나면 자동 만료됩니다.
                  주문·자금(critical) 건은 넓은 범위를 쓸 수 없습니다.
                </div>
                {popupSelection.eligibleIds.length >= 2 && (
                  <div style={{
                    display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap",
                    padding: "8px 0 10px", borderBottom: "1px dashed rgba(214,53,59,.3)", marginBottom: 4,
                  }}>
                    <ApprovalSelectAll
                      eligibleCount={popupSelection.eligibleIds.length}
                      selectedCount={popupSelection.selectedIds.length}
                      disabled={bulkApprovalBusy}
                      onToggle={() => toggleApprovalSelected(popupSelection.eligibleIds)}
                    />
                    <span style={{ fontSize: 12, color: "var(--ct-text2)" }}>선택 {popupSelection.selectedIds.length}건</span>
                    {popupSelection.criticalCount > 0 && (
                      <span style={{ fontSize: 11.5, color: "var(--ct-text2)" }}>
                        주문·자금 {popupSelection.criticalCount}건은 개별 승인
                      </span>
                    )}
                    <button
                      onClick={() => void decideApprovalBulk(popupSelection.selectedIds, "approved", "single")}
                      disabled={bulkApprovalBusy || popupSelection.selectedIds.length === 0}
                      style={{
                        padding: "6px 14px", borderRadius: 7, fontSize: 12, fontWeight: 700, border: "none",
                        background: "#16a34a", color: "#fff",
                        cursor: popupSelection.selectedIds.length === 0 ? "default" : "pointer",
                        opacity: popupSelection.selectedIds.length === 0 || bulkApprovalBusy ? .5 : 1,
                      }}
                    >선택 일괄 승인(이번만)</button>
                    <button
                      onClick={() => void decideApprovalBulk(popupSelection.selectedIds, "approved", "mission")}
                      disabled={bulkApprovalBusy || popupSelection.selectedIds.length === 0}
                      style={{
                        padding: "6px 14px", borderRadius: 7, fontSize: 12, fontWeight: 700,
                        border: "1px solid #16a34a", background: "transparent", color: "#16a34a",
                        cursor: popupSelection.selectedIds.length === 0 ? "default" : "pointer",
                        opacity: popupSelection.selectedIds.length === 0 || bulkApprovalBusy ? .5 : 1,
                      }}
                    >선택 일괄 승인(미션 동안)</button>
                    <button
                      onClick={() => void decideApprovalBulk(popupSelection.selectedIds, "rejected")}
                      disabled={bulkApprovalBusy || popupSelection.selectedIds.length === 0}
                      style={{
                        padding: "6px 14px", borderRadius: 7, fontSize: 12, fontWeight: 600,
                        border: "1px solid var(--ct-border)", background: "transparent", color: "var(--ct-text2)",
                        cursor: popupSelection.selectedIds.length === 0 ? "default" : "pointer",
                        opacity: popupSelection.selectedIds.length === 0 || bulkApprovalBusy ? .5 : 1,
                      }}
                    >선택 일괄 거부</button>
                  </div>
                )}
                {popupApprovals.map((a) => (
                  <div key={a.id} style={{
                    padding: "10px 0", borderTop: "1px solid rgba(214,53,59,.22)",
                  }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, display: "flex", alignItems: "center", gap: 7 }}>
                      {a.risk !== "critical" ? (
                        <input
                          type="checkbox"
                          checked={selectedApprovalIds.has(a.id)}
                          onChange={() => toggleApprovalSelected([a.id])}
                          disabled={bulkApprovalBusy}
                          aria-label="일괄 승인 선택"
                          style={{ width: 15, height: 15, cursor: "pointer", flex: "0 0 auto" }}
                        />
                      ) : (
                        <span title="critical 등급은 실수 방지를 위해 개별 승인만 가능합니다" style={{ fontSize: 11 }}>⛔</span>
                      )}
                      {a.tool} <span style={{ fontWeight: 400, color: "var(--ct-text2)" }}>· {a.at}</span>
                    </div>
                    <div style={{
                      fontSize: 12, color: "var(--ct-text2)", marginTop: 4, lineHeight: 1.55,
                      whiteSpace: "pre-wrap", wordBreak: "break-all",
                      maxHeight: 140, overflowY: "auto",
                    }}>{a.summary}</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
                      {approvalScopesFor(a.risk).map((sc, i) => (
                        <button
                          key={sc}
                          onClick={() => void decideApproval(a.id, "approved", sc)}
                          disabled={approvalBusy === a.id}
                          title={APPROVAL_GRANTS[sc].hint}
                          style={{
                            flex: screenSize === "mobile" ? "1 1 46%" : "0 0 auto",
                            minHeight: 44, padding: "8px 18px", borderRadius: 9,
                            fontSize: 13, fontWeight: 700,
                            border: i === 0 ? "none" : "1px solid #16a34a",
                            background: i === 0 ? "#16a34a" : "transparent",
                            color: i === 0 ? "#fff" : "#16a34a",
                            cursor: approvalBusy === a.id ? "default" : "pointer",
                            opacity: approvalBusy === a.id ? .6 : 1,
                          }}
                        >
                          {i === 0 && approvalBusy === a.id ? "처리 중..." : APPROVAL_GRANTS[sc].label}
                        </button>
                      ))}
                      <button
                        onClick={() => void decideApproval(a.id, "rejected")}
                        disabled={approvalBusy === a.id}
                        style={{
                          flex: screenSize === "mobile" ? "1 1 100%" : "0 0 auto",
                          minHeight: 44, padding: "8px 18px", borderRadius: 9,
                          fontSize: 13, fontWeight: 600,
                          border: "1px solid var(--ct-border)", background: "transparent",
                          color: "var(--ct-text2)",
                          cursor: approvalBusy === a.id ? "default" : "pointer",
                          opacity: approvalBusy === a.id ? .6 : 1,
                        }}
                      >
                        거절
                      </button>
                    </div>
                    <ApprovalCardError
                      message={approvalCardErrors[a.id]}
                      onRefresh={refreshActiveApprovals}
                      onDismiss={() => dismissApprovalCardError(a.id)}
                    />
                  </div>
                ))}
                <button
                  onClick={closeApprovalPopup}
                  style={{
                    width: "100%", marginTop: 12, minHeight: 40, padding: "8px 12px",
                    borderRadius: 9, fontSize: 12, fontWeight: 600,
                    border: "1px solid var(--ct-border)", background: "transparent",
                    color: "var(--ct-text2)", cursor: "pointer",
                  }}
                >
                  나중에 — 대화 하단 카드와 우측 배지로 남습니다
                </button>
              </div>
            </div>,
            document.body,
          )}

          {/* 팝업을 닫아도 승인이 남아 있으면 배지로 계속 보인다.
              누를 때마다 해당 승인 버블로 이동해 맥락을 읽고 결정할 수 있다. */}
          {approvals.length > 0 && popupApprovals.length === 0 && typeof document !== "undefined" && createPortal(
            <button
              onClick={jumpToPendingApproval}
              title="미승인 버블로 이동 · 개별 승인 요청은 승인 창 다시 열기"
              aria-label={`승인 대기 ${approvals.length}건 · 승인 확인`}
              style={{
                position: "fixed", right: 16,
                bottom: screenSize === "mobile" ? 104 : 118,
                zIndex: 10040, minHeight: 40, padding: "8px 16px",
                borderRadius: 999, fontSize: 12.5, fontWeight: 700,
                border: "1px solid rgba(214,53,59,.5)", background: "#D6353B", color: "#fff",
                boxShadow: "0 8px 24px rgba(214,53,59,.35)", cursor: "pointer",
              }}
            >
              🔴 승인 대기 {approvals.length}건
            </button>,
            document.body,
          )}

          {automationCardIds.map((draftId) => (
            <AutomationDraftCard
              key={draftId}
              draftId={draftId}
              onDismiss={removeAutomationCard}
              onReplace={replaceAutomationCard}
              onLayoutChange={handleAutomationCardLayout}
            />
          ))}

          {runConfirmCards.map((c) => (
            <AutomationDraftCard
              key={c.confirmation.draftId}
              draftId={c.confirmation.draftId}
              runConfirm={c}
              onDismiss={dismissRunConfirmCard}
              onLayoutChange={handleAutomationCardLayout}
            />
          ))}

          {bottomVaultCards.map((vc) => (
            <VaultCredentialCard key={vc.id} card={vc} onDismiss={dismissVaultCard} />
          ))}

          {bottomApprovals.length > 0 && (
            <div style={{
              margin: "2px 0 14px", padding: "12px 14px", borderRadius: 10,
              background: "rgba(214,53,59,.08)", border: "1px solid rgba(214,53,59,.35)",
              borderLeft: "4px solid #D6353B",
            }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ct-text)", marginBottom: 2 }}>
                승인 대기 {bottomApprovals.length}건 — 실행이 막혀 있습니다
              </div>
              <div style={{ fontSize: 11.5, color: "var(--ct-text2)", marginBottom: 10, lineHeight: 1.6 }}>
                이 답변을 만들다가 <b>보호 게이트에 막힌 작업</b>입니다.
                승인해야 진행됩니다. 범위는 <b>이번 건만</b> 1회/2시간,{" "}
                <b>같은 대상</b> 20회/2시간, <b>이 대화 동안</b> 50회/4시간,{" "}
                <b>이 프로젝트 동안</b> 100회/8시간이며 전부 자동 만료됩니다.
              </div>
              {bottomSelection.eligibleIds.length >= 2 && (
                <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap", padding: "6px 0 8px" }}>
                  <ApprovalSelectAll
                    eligibleCount={bottomSelection.eligibleIds.length}
                    selectedCount={bottomSelection.selectedIds.length}
                    disabled={bulkApprovalBusy}
                    onToggle={() => toggleApprovalSelected(bottomSelection.eligibleIds)}
                  />
                  <span style={{ fontSize: 11.5, color: "var(--ct-text2)" }}>선택 {bottomSelection.selectedIds.length}건</span>
                  {bottomSelection.criticalCount > 0 && (
                    <span style={{ fontSize: 11.5, color: "var(--ct-text2)" }}>
                      주문·자금 {bottomSelection.criticalCount}건은 개별 승인
                    </span>
                  )}
                  <button
                    onClick={() => void decideApprovalBulk(bottomSelection.selectedIds, "approved", "single")}
                    disabled={bulkApprovalBusy || bottomSelection.selectedIds.length === 0}
                    style={{
                      padding: "4px 12px", borderRadius: 7, fontSize: 11.5, fontWeight: 700, border: "none",
                      background: "#16a34a", color: "#fff",
                      cursor: bottomSelection.selectedIds.length === 0 ? "default" : "pointer",
                      opacity: bottomSelection.selectedIds.length === 0 || bulkApprovalBusy ? .5 : 1,
                    }}
                  >선택 일괄 승인</button>
                  <button
                    onClick={() => void decideApprovalBulk(bottomSelection.selectedIds, "approved", "mission")}
                    disabled={bulkApprovalBusy || bottomSelection.selectedIds.length === 0}
                    style={{
                      padding: "4px 12px", borderRadius: 7, fontSize: 11.5, fontWeight: 700,
                      border: "1px solid #16a34a", background: "transparent", color: "#16a34a",
                      cursor: bottomSelection.selectedIds.length === 0 ? "default" : "pointer",
                      opacity: bottomSelection.selectedIds.length === 0 || bulkApprovalBusy ? .5 : 1,
                    }}
                  >선택 일괄 승인(미션)</button>
                  <button
                    onClick={() => void decideApprovalBulk(bottomSelection.selectedIds, "rejected")}
                    disabled={bulkApprovalBusy || bottomSelection.selectedIds.length === 0}
                    style={{
                      padding: "4px 12px", borderRadius: 7, fontSize: 11.5, fontWeight: 600,
                      border: "1px solid var(--ct-border)", background: "transparent", color: "var(--ct-text2)",
                      cursor: bottomSelection.selectedIds.length === 0 ? "default" : "pointer",
                      opacity: bottomSelection.selectedIds.length === 0 || bulkApprovalBusy ? .5 : 1,
                    }}
                  >선택 일괄 거부</button>
                </div>
              )}
              {bottomApprovals.map((a) => (
                <div
                  key={a.id}
                  data-approval-id={a.id}
                  tabIndex={-1}
                  style={{
                    padding: "8px 0", borderTop: "1px solid rgba(214,53,59,.2)", scrollMarginTop: 96,
                  }}
                >
                  <div style={{ fontSize: 12, color: "var(--ct-text)", fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
                    {a.risk !== "critical" ? (
                      <input
                        type="checkbox"
                        checked={selectedApprovalIds.has(a.id)}
                        onChange={() => toggleApprovalSelected([a.id])}
                        disabled={bulkApprovalBusy}
                        aria-label="일괄 승인 선택"
                        style={{ width: 14, height: 14, cursor: "pointer", flex: "0 0 auto" }}
                      />
                    ) : (
                      <span title="critical 등급은 실수 방지를 위해 개별 승인만 가능합니다" style={{ fontSize: 10.5 }}>⛔</span>
                    )}
                    {a.tool} <span style={{ fontWeight: 400, color: "var(--ct-text2)" }}>· {a.at}</span>
                  </div>
                  <div style={{
                    fontSize: 11.5, color: "var(--ct-text2)", marginTop: 3, lineHeight: 1.55,
                    whiteSpace: "pre-wrap", wordBreak: "break-all",
                    maxHeight: 92, overflowY: "auto",
                  }}>{a.summary}</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginTop: 8 }}>
                    {approvalScopesFor(a.risk).map((sc, i) => (
                      <button
                        key={sc}
                        onClick={() => void decideApproval(a.id, "approved", sc)}
                        disabled={approvalBusy === a.id}
                        title={APPROVAL_GRANTS[sc].hint}
                        style={{
                          padding: "5px 15px", borderRadius: 7, fontSize: 12, fontWeight: 600,
                          border: i === 0 ? "none" : "1px solid #16a34a",
                          background: i === 0 ? "#16a34a" : "transparent",
                          color: i === 0 ? "#fff" : "#16a34a",
                          cursor: approvalBusy === a.id ? "default" : "pointer",
                          opacity: approvalBusy === a.id ? .6 : 1,
                        }}
                      >
                        {i === 0 && approvalBusy === a.id ? "처리 중..." : APPROVAL_GRANTS[sc].label}
                      </button>
                    ))}
                    <button
                      onClick={() => void decideApproval(a.id, "rejected")}
                      disabled={approvalBusy === a.id}
                      style={{
                        padding: "5px 15px", borderRadius: 7, fontSize: 12, fontWeight: 600,
                        border: "1px solid var(--ct-border)", background: "transparent",
                        color: "var(--ct-text2)",
                        cursor: approvalBusy === a.id ? "default" : "pointer",
                        opacity: approvalBusy === a.id ? .6 : 1,
                      }}
                    >
                      거절
                    </button>
                  </div>
                  <ApprovalCardError
                    message={approvalCardErrors[a.id]}
                    onRefresh={refreshActiveApprovals}
                    onDismiss={() => dismissApprovalCardError(a.id)}
                  />
                </div>
              ))}
            </div>
          )}

          {activeSession && <DesignIntakeCard key={`design-intake:${activeSession.id}`} chatSessionId={activeSession.id} />}
          {activeSession && <CanonicalApprovalCards key={activeSession.id} documents={[
            ...(canonicalDocsSession === activeSession.id ? sessionCanonicalDocs : []),
            ...(streamCanonicalRefs?.sessionId === activeSession.id ? streamCanonicalRefs.documents : []),
            ...messages.filter(message => message.session_id === activeSession.id)
              .flatMap(message => canonicalReferencesFromTools(message.tools_called)),
          ]} />}
          <div ref={messagesEndRef} style={{ overflowAnchor: "none" as never, minHeight: 1 }} />
        </div>
        {/* 정리 카드가 열려 있는 동안은 카드 하단 고정 확인·취소 CTA 위에 겹치므로 숨기고, 카드가 닫히면 다시 보인다. */}
        {chatFollowMode === "manual" && messages.length > 0 && !dormancyCardOpen && (
          <button
            data-chat-jump-to-latest="true"
            type="button"
            onClick={jumpToLatestMessage}
            title={`${viewportUnreadCount > 0 ? `새 메시지 ${viewportUnreadCount}개 · ` : ""}최신 메시지로 이동하고 자동 스크롤 다시 켜기`}
            aria-label={`${viewportUnreadCount > 0 ? `새 메시지 ${viewportUnreadCount}개 · ` : ""}최신 메시지로 이동하고 자동 스크롤 다시 켜기`}
            style={{
              position: "absolute",
              left: "50%",
              bottom: "12px",
              transform: "translateX(-50%)",
              zIndex: 20,
              minHeight: screenSize === "mobile" ? "42px" : "34px",
              padding: screenSize === "mobile" ? "8px 16px" : "6px 14px",
              borderRadius: "999px",
              border: "1px solid rgba(99,102,241,0.45)",
              background: "var(--ct-accent)",
              color: "#fff",
              fontSize: screenSize === "mobile" ? "15px" : "12px",
              fontWeight: 700,
              cursor: "pointer",
              boxShadow: "0 6px 20px rgba(0,0,0,0.28)",
            }}
          >
            ↓ {viewportUnreadCount > 0 ? `새 메시지 ${viewportUnreadCount}개 · 최신으로` : "최신으로"}
          </button>
        )}
        </div>

        {/* Input Area */}
        <div
          ref={composerContainerRef}
          className={[
            screenSize === "mobile" ? "ct-mobile-composer" : "",
            isComposerCompact ? "ct-compact-composer" : "",
          ].filter(Boolean).join(" ") || undefined}
          style={{
            padding: screenSize === "mobile" ? "8px 8px" : "12px 14px",
            paddingBottom: screenSize === "mobile" ? "calc(10px + env(safe-area-inset-bottom, 0px))" : "12px",
            borderTop: "1px solid var(--ct-border)",
            background: "var(--ct-sb)",
            flexShrink: 0,
          }}
        >
          {/* 메모리 & 맥락 뷰어 */}
          {screenSize !== "mobile" && <MemoryContextBar sessionId={activeSession?.id ?? null} />}

          {activeSession?.id && (todos.items.length > 0 || todos.loading || todos.error) && (
            <TodoPanel key={activeSession.id} todos={todos} sessionId={activeSession.id} screenSize={screenSize} />
          )}

          {/* AADS-190: Yellow 경고 바 */}
          {hasMobileComposerContext && (
            <button
              type="button"
              onClick={() => setShowMobileComposerContext((prev) => !prev)}
              style={{
                width: "100%",
                minHeight: "38px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "8px",
                marginBottom: "6px",
                padding: "7px 10px",
                borderRadius: "10px",
                border: "1px solid var(--ct-border)",
                background: "var(--ct-hover)",
                color: "var(--ct-text)",
                cursor: "pointer",
                fontSize: "13px",
                fontWeight: 700,
                textAlign: "left",
              }}
            >
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {mobileComposerContextLabels.join(" · ")}
              </span>
              <span style={{ flexShrink: 0, color: "var(--ct-text2)", fontSize: "12px" }}>
                {showMobileComposerContext ? "접기" : "보기"}
              </span>
            </button>
          )}

          {/* AADS-190: Yellow 경고 바 */}
          {yellowWarning && streaming && (screenSize !== "mobile" || showMobileComposerContext) && (
            <div style={{
              display: "flex", alignItems: "center", justifyContent: "space-between",
              padding: "8px 12px", marginBottom: "8px", borderRadius: "8px",
              background: "#f59e0b20", border: "1px solid #f59e0b60",
              fontSize: "13px", color: "#f59e0b",
            }}>
              <span>⚠️ {yellowWarning}</span>
              <div style={{ display: "flex", gap: "6px" }}>
                <button
                  onClick={() => setYellowWarning(null)}
                  style={{
                    padding: "4px 12px", fontSize: "12px", fontWeight: 600,
                    background: "#f59e0b", color: "#fff", border: "none", borderRadius: "6px",
                    cursor: "pointer",
                  }}
                >계속</button>
                <button
                  onClick={() => { setYellowWarning(null); abortCtrl.current?.abort(); }}
                  style={{
                    padding: "4px 12px", fontSize: "12px", fontWeight: 600,
                    background: "#ef4444", color: "#fff", border: "none", borderRadius: "6px",
                    cursor: "pointer",
                  }}
                >중단</button>
              </div>
            </div>
          )}

          {/* AADS-190: 도구 턴 연장 알림 */}
          {toolTurnInfo && streaming && (screenSize !== "mobile" || showMobileComposerContext) && (
            <div style={{
              padding: "6px 12px", marginBottom: "8px", borderRadius: "8px",
              background: "#6366f120", border: "1px solid #6366f160",
              fontSize: "12px", color: "#6366f1",
            }}>
              🔄 {toolTurnInfo}
            </div>
          )}

          {/* 업로드 진행 표시 */}
          {uploading && (screenSize !== "mobile" || showMobileComposerContext) && (
            <div style={{
              display: "flex", alignItems: "center", gap: "6px",
              marginBottom: "6px", padding: "4px 10px",
              fontSize: "12px", color: "var(--ct-accent)",
              background: "var(--ct-hover)", borderRadius: "8px",
            }}>
              ⏳ 파일 업로드 중...
            </div>
          )}

          {/* P2-2: 분기 모드 배너 */}
          {branchPoint && (screenSize !== "mobile" || showMobileComposerContext) && (
            <div style={{
              display: "flex", alignItems: "center", gap: "8px",
              marginBottom: "6px", padding: "6px 12px",
              borderLeft: "3px solid #22c55e", background: "rgba(34,197,94,0.08)",
              borderRadius: "0 8px 8px 0", fontSize: "13px", color: "#22c55e",
            }}>
              <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                🔀 분기 모드: &quot;{branchPoint.content.slice(0, 80)}{branchPoint.content.length > 80 ? "..." : ""}&quot; 시점에서 분기
              </span>
              <button
                onClick={() => setBranchPoint(null)}
                style={{
                  background: "none", border: "none", color: "#22c55e",
                  cursor: "pointer", fontSize: "16px", padding: "0 4px", lineHeight: 1,
                }}
                title="분기 취소"
              >✕</button>
            </div>
          )}

          <MockupTargetBar sessionId={activeSession?.id ?? null} onOpen={(t) => setPanelMockup({ reviewId: t.reviewId, project: t.project, revisionId: null })} />

          {/* Reply-to 인용 미리보기 바 */}
          {replyToMessage && (screenSize !== "mobile" || showMobileComposerContext) && (
            <div style={{
              display: "flex", alignItems: "center", gap: "8px",
              marginBottom: "6px", padding: "6px 12px",
              borderLeft: "3px solid var(--ct-accent)", background: "var(--ct-hover)",
              borderRadius: "0 8px 8px 0", fontSize: "13px", color: "var(--ct-text2)",
            }}>
              <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                ↩ {replyToMessage.content.slice(0, 100)}{replyToMessage.content.length > 100 ? "..." : ""}
              </span>
              <button
                onClick={() => setReplyToMessage(null)}
                style={{
                  background: "none", border: "none", color: "var(--ct-text2)",
                  cursor: "pointer", fontSize: "16px", padding: "0 4px", lineHeight: 1,
                }}
                title="답글 취소"
              >✕</button>
            </div>
          )}


          {/* 첨부된 파일 목록 (이미지 썸네일 + 텍스트 파일 배지) */}
          {pendingPreviewFiles.length > 0 && (screenSize !== "mobile" || showMobileComposerContext) && (
            <div style={{
              display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "6px",
            }}>
              {pendingPreviewFiles.map((file, i) => {
                const isImg = file.type.startsWith("image/");
                return (
                  <div key={i} style={{ position: "relative", display: "inline-flex", alignItems: "center" }}>
                    {isImg && pendingPreviewUrls[i] ? (
                      <img
                        src={pendingPreviewUrls[i]}
                        alt={file.name}
                        style={{
                          width: "64px", height: "64px", objectFit: "cover",
                          borderRadius: "8px", border: "1px solid var(--ct-border)",
                        }}
                      />
                    ) : (
                      <span style={{
                        fontSize: "11px", padding: "4px 10px",
                        background: "var(--ct-hover)", borderRadius: "8px",
                        color: "var(--ct-text2)", border: "1px solid var(--ct-border)",
                        maxWidth: "140px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                      }}>
                        📄 {file.name}
                      </span>
                    )}
                    <button
                      onClick={() => removePendingFile(i)}
                      style={{
                        position: "absolute", top: "-4px", right: "-4px",
                        width: "16px", height: "16px", borderRadius: "50%",
                        background: "#ef4444", color: "#fff", border: "none",
                        cursor: "pointer", fontSize: "10px", lineHeight: "16px",
                        display: "flex", alignItems: "center", justifyContent: "center",
                        padding: 0,
                      }}
                    >✕</button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Action chips — mobile: toggled grid / desktop: always visible row */}
          {(screenSize !== "mobile" || showMobileActions) && (
            <div
              className={screenSize === "mobile" ? "ct-action-grid" : undefined}
              style={screenSize !== "mobile" ? {
                display: "flex", gap: "6px", marginBottom: "8px", flexWrap: "wrap",
              } : undefined}
            >
              {[
                { icon: "🔍", label: "검색", prefix: "[검색]" },
                { icon: "🧪", label: "딥리서치", prefix: "[딥리서치]" },
                { icon: "📎", label: "파일", action: "file" as const },
                { icon: "🎨", label: "이미지생성", action: "imagegen" as const },
                { icon: "▣", label: "디자인수정", action: "design" as const },
                { icon: "📹", label: "동영상", prefix: "[동영상]" },
                { icon: "🎤", label: "음성", prefix: "[음성]" },
                { icon: "📋", label: "템플릿", action: "template" as const },
              ].map((chip) => (
                <button
                  key={chip.label}
                  onClick={() => {
                    if ("action" in chip && chip.action === "file") {
                      fileInputRef.current?.click();
                      if (screenSize === "mobile") setShowMobileActions(false);
                      return;
                    }
                    if ("action" in chip && chip.action === "imagegen") {
                      setShowImageGen(true);
                      if (screenSize === "mobile") setShowMobileActions(false);
                      return;
                    }
                    if ("action" in chip && chip.action === "design") {
                      openDesignOps();
                      if (screenSize === "mobile") setShowMobileActions(false);
                      return;
                    }
                    if ("action" in chip && chip.action === "template") {
                      fetchTemplates();
                      setShowTemplates(true);
                      if (screenSize === "mobile") setShowMobileActions(false);
                      return;
                    }
                    if ("prefix" in chip) {
                      applyChip(chip.prefix);
                      if (screenSize === "mobile") setShowMobileActions(false);
                    }
                  }}
                  style={{
                    padding: screenSize === "mobile" ? "10px 14px" : "4px 10px",
                    fontSize: screenSize === "mobile" ? "14px" : "12px",
                    background: "var(--ct-hover)",
                    border: "1px solid var(--ct-border)",
                    borderRadius: screenSize === "mobile" ? "12px" : "16px",
                    cursor: "pointer",
                    opacity: 1,
                    color: "var(--ct-text)",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    ...(screenSize === "mobile" ? { justifyContent: "center" } : {}),
                  }}
                >
                  {chip.icon} {chip.label}
                </button>
              ))}
            </div>
          )}
          {directiveDraftError && (
            <div
              role="alert"
              style={{
                marginBottom: "8px", padding: "7px 10px", borderRadius: "8px",
                border: "1px solid #ef444466", background: "#ef444414",
                color: "#ef4444", fontSize: "11px", lineHeight: 1.5,
              }}
            >
              지시 초안 오류: {directiveDraftError} 다시 시도해주세요.
            </div>
          )}

          {showDesignOps && (
            <div
              style={{
                marginBottom: "8px",
                padding: "10px",
                borderRadius: "8px",
                background: "var(--ct-card)",
                border: "1px solid var(--ct-border)",
                color: "var(--ct-text)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "8px" }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: "13px", fontWeight: 700 }}>Design Studio</div>
                  <div style={{ fontSize: "11px", color: "var(--ct-text2)", marginTop: "2px" }}>
                    채팅 문장을 수정 카드로 저장하고 컨텍스트팩까지 생성합니다.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDesignOps(false)}
                  title="닫기"
                  style={{
                    width: "26px",
                    height: "26px",
                    borderRadius: "6px",
                    border: "1px solid var(--ct-border)",
                    background: "var(--ct-hover)",
                    color: "var(--ct-text2)",
                    cursor: "pointer",
                    flexShrink: 0,
                  }}
                >
                  x
                </button>
              </div>

              {designError && (
                <div style={{ marginBottom: "8px", fontSize: "12px", color: "#ef4444" }}>
                  {designError}
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: screenSize === "mobile" ? "1fr" : "220px minmax(0,1fr)", gap: "8px", marginBottom: "8px" }}>
                <select
                  value={designScreenId}
                  onChange={(event) => setDesignScreenId(event.target.value)}
                  disabled={designScreensLoading}
                  style={{
                    width: "100%",
                    padding: "8px",
                    fontSize: "12px",
                    borderRadius: "6px",
                    border: "1px solid var(--ct-border)",
                    background: "var(--ct-input)",
                    color: "var(--ct-text)",
                    outline: "none",
                  }}
                >
                  {designScreens.length === 0 ? (
                    <option value="">{designScreensLoading ? "화면 로딩 중" : "등록된 화면 없음"}</option>
                  ) : null}
                  {designScreens.map((screen) => (
                    <option key={screen.id} value={screen.id}>
                      {screen.route || screen.name || screen.id}
                    </option>
                  ))}
                </select>
                <input className="aads-focus-border"
                  value={designPrompt}
                  onChange={(event) => setDesignPrompt(event.target.value)}
                  placeholder="예: 카드 간격을 줄이고 모바일에서 버튼이 겹치지 않게 수정"
                  style={{
                    width: "100%",
                    minWidth: 0,
                    padding: "8px 10px",
                    fontSize: "12px",
                    borderRadius: "6px",
                    border: "1px solid var(--ct-border)",
                    background: "var(--ct-input)",
                    color: "var(--ct-text)",
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: screenSize === "desktop" ? "1fr 1fr 1fr" : "1fr", gap: "8px" }}>
                {[
                  { label: "허용", value: designAllowedScope, setter: setDesignAllowedScope },
                  { label: "금지", value: designForbiddenScope, setter: setDesignForbiddenScope },
                  { label: "검수", value: designCriteria, setter: setDesignCriteria },
                ].map((item) => (
                  <label key={item.label} style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "11px", color: "var(--ct-text2)" }}>
                    {item.label}
                    <textarea className="aads-focus-border"
                      value={item.value}
                      onChange={(event) => item.setter(event.target.value)}
                      rows={2}
                      style={{
                        width: "100%",
                        minHeight: "52px",
                        resize: "vertical",
                        padding: "7px 8px",
                        fontSize: "12px",
                        lineHeight: 1.4,
                        borderRadius: "6px",
                        border: "1px solid var(--ct-border)",
                        background: "var(--ct-input)",
                        color: "var(--ct-text)",
                        outline: "none",
                        boxSizing: "border-box",
                      }}
                    />
                  </label>
                ))}
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px", marginTop: "8px" }}>
                <span style={{ fontSize: "11px", color: "var(--ct-text2)" }}>
                  분류: {DESIGN_REQUEST_TYPE_LABELS[classifyDesignRequest(designPrompt || input)] || "기타"}
                  {lastDesignRequest ? ` · 최근 요청 ${lastDesignRequest.id.slice(0, 8)}` : ""}
                </span>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                  {lastDesignRequest && (
                    <>
                      <button
                        type="button"
                        onClick={() => window.open(lastDesignRequest.contextUrl, "_blank", "noopener,noreferrer")}
                        style={{ padding: "6px 10px", fontSize: "12px", borderRadius: "6px", border: "1px solid var(--ct-border)", background: "var(--ct-hover)", color: "var(--ct-text)", cursor: "pointer" }}
                      >
                        Context
                      </button>
                      <button
                        type="button"
                        onClick={() => window.open(lastDesignRequest.workbenchUrl, "_blank", "noopener,noreferrer")}
                        style={{ padding: "6px 10px", fontSize: "12px", borderRadius: "6px", border: "1px solid var(--ct-border)", background: "var(--ct-hover)", color: "var(--ct-text)", cursor: "pointer" }}
                      >
                        Workbench
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => copyDesignOperationToInput()}
                    style={{ padding: "6px 10px", fontSize: "12px", borderRadius: "6px", border: "1px solid var(--ct-border)", background: "var(--ct-hover)", color: "var(--ct-text)", cursor: "pointer" }}
                  >
                    AI 운영 지시로 넣기
                  </button>
                  <button
                    type="button"
                    onClick={submitDesignRequestFromChat}
                    disabled={designSubmitting}
                    style={{
                      padding: "6px 12px",
                      fontSize: "12px",
                      fontWeight: 700,
                      borderRadius: "6px",
                      border: "none",
                      background: designSubmitting ? "var(--ct-hover)" : "var(--ct-accent)",
                      color: "#fff",
                      cursor: designSubmitting ? "wait" : "pointer",
                      opacity: designSubmitting ? 0.7 : 1,
                    }}
                  >
                    {designSubmitting ? "생성 중" : "요청+맥락 생성"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 재지시 모드 배너 (방식B) */}
          {editMode && (
            <div style={{
              display: "flex", alignItems: "center", justifyContent: "space-between",
              marginBottom: "8px", padding: "6px 12px", borderRadius: "8px",
              background: "rgba(109,40,217,0.15)", border: "1px solid rgba(109,40,217,0.3)",
              fontSize: "12px", color: "var(--ct-accent)",
            }}>
              <span>🔄 이전 메시지를 수정하여 재전송합니다</span>
              <button onClick={() => { setEditMode(null); setInput(""); chatInputRef.current?.clear(); }}
                style={{ marginLeft: "8px", padding: "2px 8px", borderRadius: "6px",
                  background: "rgba(255,255,255,0.1)", border: "none", color: "var(--ct-text2)",
                  cursor: "pointer", fontSize: "11px" }}>
                취소
              </button>
            </div>
          )}
          {screenSize !== "mobile" && <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", gap: "8px" }}>
            <ChatOpsDock activeSessionId={activeSession?.id || null} screenSize={screenSize} />
          </div>}
          <QueuedRelayList key={activeSession?.id ?? "no-session"} sessionId={activeSession?.id ?? null} />
          {responseMode === "plan" && (
            <div
              data-testid="chat-response-mode-plan-hint"
              role="note"
              style={{ fontSize: "12px", lineHeight: 1.4, color: "var(--ct-text2)", marginBottom: "6px", padding: "0 4px" }}
            >
              📝 계획만: {RESPONSE_MODE_PLAN_HINT}
            </div>
          )}
          {/* Textarea + send button — mobile: [+] [textarea [send]] */}
          <div style={{
            display: "flex",
            gap: screenSize === "mobile" ? "7px" : "8px",
            alignItems: isComposerCompact ? "stretch" : "flex-end",
            flexDirection: isComposerCompact ? "column" : "row",
            flexWrap: "wrap",
          }}>
            {/* Panel: 새 대화·세션 전환용 ⋯ 메뉴 (패널에서는 이것 하나만 둔다) */}
            {panelMode && (
              <div style={{ position: "relative", flexShrink: 0, alignSelf: "flex-end" }}>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); setPanelMenuOpen((open) => !open); }}
                  aria-label="대화 메뉴"
                  aria-haspopup="menu"
                  aria-expanded={panelMenuOpen}
                  title="새 대화 · 대화 전환"
                  style={{
                    width: "32px", height: "40px",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    background: panelMenuOpen ? "var(--ct-accent)" : "var(--ct-hover)",
                    color: panelMenuOpen ? "#fff" : "var(--ct-text)",
                    border: "1px solid var(--ct-border)", borderRadius: "10px",
                    cursor: "pointer", fontSize: "18px", fontWeight: 700, padding: 0,
                  }}
                >
                  ⋯
                </button>
                {panelMenuOpen && (
                  <div
                    role="menu"
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      position: "absolute", left: 0, bottom: "calc(100% + 6px)",
                      width: "min(240px, calc(100vw - 16px))", maxHeight: "50dvh", overflowY: "auto",
                      background: "var(--ct-card)", color: "var(--ct-text)",
                      border: "1px solid var(--ct-border)", borderRadius: "10px",
                      boxShadow: "0 8px 24px rgba(0,0,0,0.35)", padding: "4px", zIndex: 200,
                    }}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => { setPanelMenuOpen(false); void createSession(); }}
                      style={{
                        width: "100%", textAlign: "left", padding: "8px", fontSize: "13px", fontWeight: 600,
                        background: "none", border: "none", color: "var(--ct-accent)", cursor: "pointer", borderRadius: "6px",
                      }}
                    >
                      ＋ 새 대화
                    </button>
                    {sessions.slice(0, 15).map((session) => (
                      <button
                        key={session.id}
                        type="button"
                        role="menuitem"
                        onClick={() => { setPanelMenuOpen(false); selectSidebarSession(session); }}
                        style={{
                          width: "100%", textAlign: "left", padding: "8px", fontSize: "12px",
                          background: session.id === activeSession?.id ? "var(--ct-hover)" : "none",
                          border: "none", color: "var(--ct-text)", cursor: "pointer", borderRadius: "6px",
                          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                        }}
                      >
                        {session.title || "새 대화"}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {/* Mobile "+" toggle button */}
            {screenSize === "mobile" && !panelMode && (
              <button
                onClick={() => setShowMobileActions(!showMobileActions)}
                style={{
                  width: "52px", height: "54px", flexShrink: 0,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  background: showMobileActions ? "var(--ct-accent)" : "var(--ct-hover)",
                  color: showMobileActions ? "#fff" : "var(--ct-text)",
                  border: "1px solid var(--ct-border)",
                  borderRadius: "12px", cursor: "pointer",
                  fontSize: "26px", fontWeight: 700,
                  transition: "all 0.2s",
                }}
              >
                {showMobileActions ? "✕" : "+"}
              </button>
            )}
            {/* Mobile: newline button */}
            {screenSize === "mobile" && !panelMode && (
              <button
                onClick={() => {
                  const ta = chatInputRef.current;
                  if (ta) {
                    const cur = ta.getValue();
                    ta.setValue(cur + "\n");
                    ta.focus();
                  }
                }}
                style={{
                  width: "44px", height: "54px", flexShrink: 0,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  background: "none", border: "none",
                  color: "var(--ct-text2)", cursor: "pointer",
                  fontSize: "24px", padding: 0,
                }}
                title="줄바꿈"
              >
                ↵
              </button>
            )}
            {/* Textarea wrapper with integrated send */}
            <div style={{
              flex: isComposerCompact ? "1 1 100%" : 1,
              width: isComposerCompact ? "100%" : undefined,
              position: "relative",
              display: "flex",
              alignItems: "flex-end",
              minWidth: screenSize === "mobile" ? 0 : (isComposerCompact ? "100%" : "320px"),
            }}>
              <ChatInput
                ref={chatInputRef}
                screenSize={screenSize}
                onKeyDown={onKeyDown}
                onHasInput={setHasInput}
                onLocalMessage={(text) => {
                  if (text === "__DISCUSSION__") {
                    setShowDiscussion(true);
                    return;
                  }
                  const localMsg: ChatMessage = {
                    id: `local-${Date.now()}`,
                    session_id: activeSessionObjRef.current?.id || "",
                    role: "assistant",
                    content: text,
                    created_at: new Date().toISOString(),
                  };
                  setMessagesPreservingViewport((prev) => [...prev, localMsg]);
                }}
                placeholder={
                  screenSize === "mobile"
                    ? "메시지 입력"
                    : isInternalAdmin
                      ? "개인비서에게 지시하세요... (/ 명령어, @ 프로젝트)"
                      : "내 작업공간에서 진행할 일을 입력하세요... (/ 명령어, @ 멘션)"
                }
                onScreenShare={(file) => handleFiles([file])}
                onHiddenScreenCapture={handleHiddenScreenCapture}
                screenHiddenMode={screenHiddenMode}
                allowInternalMentions={isInternalAdmin}
                mobileFontPx={panelMode ? PANEL_BODY_FONT_PX : mobileChatFontPx + 1}
                onCreateDirectiveDraft={() => void handleCreateDirectiveDraft()}
                directiveDrafting={directiveDrafting}
                directiveDraftDisabled={!activeSession}
              />
              {/* Mobile: send button inside textarea area */}
              {screenSize === "mobile" && (
                <button
                  onClick={streaming && !hasInput && pendingPreviewFiles.length === 0 ? stopStreaming : () => { if (!uploading) sendMessage(); }}
                  disabled={uploading || (!streaming && !hasInput && pendingPreviewFiles.length === 0)}
                  style={{
                    position: "absolute", right: "6px", bottom: "6px",
                    width: "44px", height: "44px",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    background: uploading ? "#9ca3af" : streaming ? (hasInput || pendingPreviewFiles.length > 0 ? "var(--ct-accent)" : "#ef4444") : "var(--ct-accent)",
                    color: "#fff", border: "none", borderRadius: "50%",
                    cursor: uploading ? "wait" : (streaming || hasInput || pendingPreviewFiles.length > 0 ? "pointer" : "not-allowed"),
                    opacity: uploading || (!streaming && !hasInput && pendingPreviewFiles.length === 0) ? 0.4 : 1,
                    transition: "all 0.2s",
                    fontSize: "20px",
                  }}
                >
                  {uploading ? "⏳" : streaming ? (hasInput ? "📋" : "⏹") : "➤"}
                </button>
              )}
            </div>
            {/* Desktop: separate button group */}
            {screenSize !== "mobile" && (
            <div style={{
              display: "flex",
              gap: "6px",
              flex: isComposerCompact ? "1 1 100%" : "0 0 auto",
              width: isComposerCompact ? "100%" : undefined,
              alignItems: "center",
              flexWrap: "wrap",
              justifyContent: isComposerCompact ? "space-between" : "flex-end",
            }}>
              {/* API 키 상태 표시 */}
              {/* 계정 전환은 상단 UsageBar 의 계정 칩으로 통합됨.
                  사용률을 보면서 바꿔야 하는데 하단 토글은 그 정보가 없어
                  어느 계정이 여유 있는지 모른 채 누르게 되어 제거함. */}
              <div style={{ position: "relative" }}>
                <button
                  onClick={() => setShowAuthPanel((prev) => !prev)}
                  title="Claude 계정 상태"
                  style={{
                    fontSize: "10px",
                    whiteSpace: "nowrap",
                    padding: "2px 8px",
                    borderRadius: "8px",
                    background: "var(--ct-hover)",
                    color: "var(--ct-text2)",
                    border: "1px solid var(--ct-border)",
                    cursor: "pointer",
                  }}
                >
                  Claude 상태
                </button>
                {showAuthPanel && (
                  <div style={{
                    position: "absolute",
                    right: 0,
                    bottom: "calc(100% + 8px)",
                    width: "360px",
                    maxWidth: "min(360px, 92vw)",
                    background: "var(--ct-panel)",
                    border: "1px solid var(--ct-border)",
                    borderRadius: "14px",
                    boxShadow: "0 20px 40px rgba(0,0,0,0.28)",
                    padding: "12px",
                    zIndex: 30,
                  }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                      <div>
                        <div style={{ fontSize: "12px", fontWeight: 700, color: "var(--ct-text)" }}>Claude 계정 상태판</div>
                        <div style={{ fontSize: "11px", color: "var(--ct-text2)", marginTop: "2px" }}>
                          Relay {apiKeyInfo?.relayStatus || "unknown"} / 현재 slot {apiKeyInfo?.slot || "?"} / token {apiKeyInfo?.relayTokenAvailable ? "ready" : "missing"}
                        </div>
                      </div>
                      <button
                        onClick={() => void fetchKeyStatus()}
                        style={{
                          fontSize: "11px",
                          padding: "4px 8px",
                          borderRadius: "8px",
                          background: "var(--ct-hover)",
                          color: "var(--ct-text2)",
                          border: "1px solid var(--ct-border)",
                          cursor: "pointer",
                        }}
                      >
                        새로고침
                      </button>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      {(apiKeyInfo?.keys || []).map((key) => (
                        <div
                          key={`${key.key_name || key.label || "unknown"}-${key.slot || "?"}`}
                          style={{
                            border: `1px solid ${key.is_current ? "#22c55e55" : "var(--ct-border)"}`,
                            background: key.is_current ? "#22c55e12" : "var(--ct-bg2)",
                            borderRadius: "12px",
                            padding: "10px",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", alignItems: "center" }}>
                            <div style={{ color: "var(--ct-text)", fontSize: "12px", fontWeight: 700 }}>
                              {key.label || key.key_name || "Unknown"}
                            </div>
                            <div style={{ color: key.is_rate_limited ? "#f59e0b" : "#22c55e", fontSize: "11px", fontWeight: 600 }}>
                              {key.is_current ? "ACTIVE" : `P${key.priority || "?"}`} {key.slot ? `/ slot ${key.slot}` : ""}
                            </div>
                          </div>
                          <div style={{ marginTop: "4px", color: "var(--ct-text2)", fontSize: "11px" }}>
                            {key.key_name || "-"}
                          </div>
                          <div style={{ marginTop: "6px", color: "var(--ct-text2)", fontSize: "11px", lineHeight: 1.5 }}>
                            {key.is_rate_limited
                              ? `Rate limit until ${key.rate_limited_until ? new Date(key.rate_limited_until).toLocaleString("ko-KR") : "-"}` 
                              : "Rate limit 없음"}
                            <br />
                            Last verified: {key.last_verified_at ? new Date(key.last_verified_at).toLocaleString("ko-KR") : "-"}
                            <br />
                            Last used: {key.last_used_at ? new Date(key.last_used_at).toLocaleString("ko-KR") : "-"}
                            {key.notes ? (
                              <>
                                <br />
                                Notes: {key.notes}
                              </>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              {/* AADS-190: 세션 비용/턴 표시 */}
              {sessionCost && (
                <span style={{
                  fontSize: "11px", color: "var(--ct-text2)", whiteSpace: "nowrap",
                  padding: "2px 8px", background: "var(--ct-hover)", borderRadius: "8px",
                }}>
                  {sessionCost}{sessionTurns ? ` | ${sessionTurns}턴` : ""}
                </span>
              )}
              {/* 큐 상태 표시 + 취소 버튼 (큐에 메시지가 있을 때) */}
              {queueCount > 0 && (
                <div style={{
                  display: "flex", alignItems: "center", gap: "6px",
                  padding: "4px 10px", fontSize: "12px",
                  background: "#f59e0b20", border: "1px solid #f59e0b60",
                  borderRadius: "10px", color: "#f59e0b", whiteSpace: "nowrap",
                }}>
                  <span title={msgQueueRef.current.join(" | ")}>
                    📋 대기 {queueCount}건: {(msgQueueRef.current[0] || "").slice(0, 20)}{(msgQueueRef.current[0] || "").length > 20 ? "..." : ""}
                  </span>
                  <button
                    onClick={() => { void cancelQueuedInterrupts(); }}
                    style={{
                      padding: "2px 8px", fontSize: "11px", fontWeight: 600,
                      background: "#f59e0b", color: "#fff", border: "none", borderRadius: "6px",
                      cursor: "pointer",
                    }}
                    title="대기 메시지 전체 취소 (Ctrl+Z)"
                  >✕ 취소</button>
                </div>
              )}
              {/* 전송/대기추가/중단 버튼 */}
              <button
                onClick={streaming && !hasInput && pendingPreviewFiles.length === 0 ? stopStreaming : () => { if (!uploading) sendMessage(); }}
                disabled={uploading || (!streaming && !hasInput && pendingPreviewFiles.length === 0)}
                style={{
                  padding: "10px 20px", fontSize: "14px", fontWeight: 600,
                  background: uploading ? "#9ca3af" : streaming ? (hasInput || pendingPreviewFiles.length > 0 ? "var(--ct-accent)" : "#ef4444") : "var(--ct-accent)",
                  color: "#fff", border: "none", borderRadius: "12px",
                  cursor: uploading ? "wait" : (streaming || hasInput || pendingPreviewFiles.length > 0 ? "pointer" : "not-allowed"),
                  opacity: uploading || (!streaming && !hasInput && pendingPreviewFiles.length === 0) ? 0.5 : 1,
                  transition: "background 0.2s", whiteSpace: "nowrap",
                  marginLeft: isComposerCompact ? "auto" : undefined,
                }}
              >
                {uploading ? "업로드중..." : streaming ? (hasInput ? "대기 전송" : "⏹ 중단") : "전송"}
              </button>
            </div>
            )}
          </div>
          {/* Mobile: queue count badge */}
          {screenSize === "mobile" && queueCount > 0 && (
            <div style={{
              display: "flex", alignItems: "center", justifyContent: "center", gap: "6px",
              padding: "4px 10px", marginTop: "6px", fontSize: "12px",
              background: "#f59e0b20", border: "1px solid #f59e0b60",
              borderRadius: "10px", color: "#f59e0b",
            }}>
              <span>📋 대기 {queueCount}건</span>
              <button
                onClick={() => { msgQueueRef.current = []; setQueueCount(0); }}
                style={{
                  padding: "2px 8px", fontSize: "11px", fontWeight: 600,
                  background: "#f59e0b", color: "#fff", border: "none", borderRadius: "6px",
                  cursor: "pointer",
                }}
              >취소</button>
            </div>
          )}
        </div>
      </div>

      {/* 목표 패널 — 띠를 누르면 열린다. 대화는 그대로 있다.
          diff 패널과 같은 자리를 쓰되, 둘이 동시에 뜨면 화면이 좁아지므로
          diff 가 뜨면 목표 패널은 물러난다. 코드 승인이 더 급하다. */}
      {panelGoalId && !panelMockup && !diffApproval.payload && (
        <div style={{ position: "fixed", top: 0, right: 0, bottom: 0, zIndex: 40, display: "flex", boxShadow: "-8px 0 24px rgba(0,0,0,.18)" }}>
          <GoalPanel
            key={`${activeSession?.id}:${panelGoalId}`}
            goalId={panelGoalId}
            summary={stripGoals.find((g) => g.goal_id === panelGoalId)}
            sessionProject={projectKeyFromWorkspace(activeWsObj) || undefined}
            onClose={() => setPanelGoalId(null)}
            onOpenSession={(sid) => { window.location.hash = sid; }}
            onGoalsChanged={() => setGoalRefreshTick((t) => t + 1)}
          />
        </div>
      )}

      {/* 목업 검토 패널 — 모바일(≤640px)에서는 전체 화면 시트가 된다. */}
      {panelMockup && !diffApproval.payload && (
        <div style={{ position: "fixed", top: 0, right: 0, bottom: 0, zIndex: 45, display: "flex", boxShadow: "-8px 0 24px rgba(0,0,0,.18)" }}>
          <MockupReviewPanel
            key={`${panelMockup.project}:${panelMockup.reviewId}:${panelMockup.revisionId ?? ""}`}
            project={panelMockup.project}
            reviewId={panelMockup.reviewId}
            revisionId={panelMockup.revisionId}
            chatSessionId={activeSession?.id ?? null}
            onRequestChange={() => returnToMockupComposer(() => setPanelMockup(null), () => setMobileOverlay(null), () => chatInputRef.current?.focus())}
            onClose={() => setPanelMockup(null)}
          />
        </div>
      )}

      {/* AADS-188D: Code 패널 (diff_preview 시에만 표시) */}
      {diffApproval.payload && (
        <CodePanel
          visible
          payload={diffApproval.payload}
          sessionId={activeSession?.id ?? null}
          theme={theme}
          countdown={diffApproval.countdown}
          onClose={diffApproval.close}
          onResult={(action, msg) => {
            if (msg) setMessagesPreservingViewport((prev) => [...prev, {
              id: `sys-${Date.now()}`,
              session_id: activeSession?.id ?? "",
              role: "assistant",
              content: `[코드 수정 ${action === "approve" ? "승인" : "거부"}] ${msg}`,
            }]);
          }}
        />
      )}

      {/* RIGHT ARTIFACT PANEL */}
      {!panelMode && <ChatArtifactPanel
        key={activeSession?.id ?? "no-session"}
        screenSize={screenSize} showArtifactPanel={showArtifactPanel}
        artifactMode={artifactMode} setArtifactMode={setArtifactMode}
        mobileOverlay={mobileOverlay} setMobileOverlay={setMobileOverlay}
        artifacts={artifacts} artifactTab={artifactTab} setArtifactTab={setArtifactTab}
        artifactCounts={artifactCounts}
        sessionDocs={sessionDocs}
        sessionOtherFiles={sessionOtherFiles}
        sessionCanonicalDocs={sessionCanonicalDocs}
        onOpenDocument={handleDocumentLinkClickStable}
        systemMessages={systemMessages}
        unreadLogCount={unreadLogCount}
        filteredArtifacts={filteredArtifacts} activeArtifact={activeArtifact}
        selectedArtifactIdx={selectedArtifactIdx} setSelectedArtifactIdx={setSelectedArtifactIdx}
        activeSession={activeSession} copyArtifact={copyArtifact} toDirective={toDirective}
        sendDirectiveNow={sendDirectiveNow}
        regenerateDirective={regenerateDirective}
        deleteDirective={deleteDirective}
        sessionId={activeSession?.id ?? ""}
        mockupRevisionHint={mockupRevisionHint}
        onFocusComposer={() => returnToMockupComposer(() => setPanelMockup(null), () => setMobileOverlay(null), () => chatInputRef.current?.focus())}
      />}

      {/* P2-10: 프롬프트 템플릿 모달 */}
      {showTemplates && (
        <div style={{
          position: "fixed", inset: 0, zIndex: 9999,
          background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center",
        }} onClick={() => setShowTemplates(false)}>
          <div onClick={(e) => e.stopPropagation()} style={{
            background: "var(--ct-bg)", border: "1px solid var(--ct-border)", borderRadius: "16px",
            width: "min(520px, 90vw)", maxHeight: "70vh", display: "flex", flexDirection: "column",
            boxShadow: "0 20px 60px rgba(0,0,0,0.3)",
          }}>
            {/* 헤더 */}
            <div style={{
              display: "flex", alignItems: "center", justifyContent: "space-between",
              padding: "16px 20px", borderBottom: "1px solid var(--ct-border)",
            }}>
              <span style={{ fontSize: "16px", fontWeight: 700, color: "var(--ct-text)" }}>📋 프롬프트 템플릿</span>
              <div style={{ display: "flex", gap: "8px" }}>
                <button onClick={() => setShowNewTemplate(!showNewTemplate)} style={{
                  padding: "4px 12px", fontSize: "12px", borderRadius: "8px",
                  background: "var(--ct-accent)", color: "#fff", border: "none", cursor: "pointer",
                }}>+ 저장</button>
                <button onClick={() => setShowTemplates(false)} style={{
                  padding: "4px 8px", background: "none", border: "none",
                  color: "var(--ct-text2)", cursor: "pointer", fontSize: "18px",
                }}>✕</button>
              </div>
            </div>
            {/* 새 템플릿 저장 폼 */}
            {showNewTemplate && (
              <div style={{
                padding: "12px 20px", borderBottom: "1px solid var(--ct-border)",
                display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap",
              }}>
                <input className="aads-focus-border"
                  value={newTplTitle} onChange={(e) => setNewTplTitle(e.target.value)}
                  placeholder="템플릿 제목"
                  style={{
                    flex: 1, minWidth: "120px", padding: "6px 10px", fontSize: "13px",
                    background: "var(--ct-hover)", border: "1px solid var(--ct-border)",
                    borderRadius: "8px", color: "var(--ct-text)", outline: "none",
                  }}
                />
                <select value={newTplCategory} onChange={(e) => setNewTplCategory(e.target.value)} style={{
                  padding: "6px 10px", fontSize: "13px",
                  background: "var(--ct-hover)", border: "1px solid var(--ct-border)",
                  borderRadius: "8px", color: "var(--ct-text)", outline: "none",
                }}>
                  {["운영", "개발", "분석", "일반"].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <button onClick={handleCreateTemplate} style={{
                  padding: "6px 14px", fontSize: "13px", borderRadius: "8px",
                  background: "var(--ct-accent)", color: "#fff", border: "none", cursor: "pointer",
                }}>저장</button>
              </div>
            )}
            {/* 카테고리 탭 */}
            <div style={{
              display: "flex", gap: "4px", padding: "12px 20px 0",
              borderBottom: "1px solid var(--ct-border)",
            }}>
              {["전체", "운영", "개발", "분석", "일반"].map((cat) => (
                <button key={cat} onClick={() => setTemplateTab(cat)} style={{
                  padding: "6px 14px", fontSize: "12px", fontWeight: templateTab === cat ? 700 : 400,
                  borderRadius: "8px 8px 0 0", cursor: "pointer",
                  background: templateTab === cat ? "var(--ct-hover)" : "transparent",
                  color: templateTab === cat ? "var(--ct-accent)" : "var(--ct-text2)",
                  border: templateTab === cat ? "1px solid var(--ct-border)" : "1px solid transparent",
                  borderBottom: templateTab === cat ? "1px solid var(--ct-bg)" : "1px solid transparent",
                  marginBottom: "-1px",
                }}>{cat}</button>
              ))}
            </div>
            {/* 템플릿 목록 */}
            <div style={{ flex: 1, overflowY: "auto", overflowAnchor: "auto" as never, padding: "8px 12px" }}>
              {templates
                .filter((t) => templateTab === "전체" || t.category === templateTab)
                .map((tpl) => (
                  <div key={tpl.id} style={{
                    display: "flex", alignItems: "center", gap: "12px",
                    padding: "10px 12px", margin: "4px 0", borderRadius: "10px",
                    background: "var(--ct-hover)", cursor: "pointer",
                    transition: "background 0.15s",
                  }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "var(--ct-border)")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "var(--ct-hover)")}
                  >
                    <div style={{ flex: 1, minWidth: 0 }} onClick={() => handleUseTemplate(tpl)}>
                      <div style={{ fontSize: "13px", fontWeight: 600, color: "var(--ct-text)", marginBottom: "4px" }}>
                        {tpl.title}
                        <span style={{
                          marginLeft: "8px", fontSize: "10px", padding: "1px 6px",
                          borderRadius: "6px", background: "var(--ct-bg)", color: "var(--ct-text2)",
                        }}>{tpl.category}</span>
                      </div>
                      <div style={{
                        fontSize: "11px", color: "var(--ct-text2)",
                        whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                      }}>{tpl.content}</div>
                    </div>
                    <span style={{ fontSize: "10px", color: "var(--ct-text2)", whiteSpace: "nowrap" }}>
                      {tpl.usage_count}회
                    </span>
                    <button onClick={() => handleDeleteTemplate(tpl.id)} style={{
                      padding: "2px 6px", background: "none", border: "none",
                      color: "var(--ct-text2)", cursor: "pointer", fontSize: "14px",
                      opacity: 0.5,
                    }} title="삭제">✕</button>
                  </div>
                ))}
              {templates.filter((t) => templateTab === "전체" || t.category === templateTab).length === 0 && (
                <div style={{ padding: "24px", textAlign: "center", color: "var(--ct-text2)", fontSize: "13px" }}>
                  템플릿이 없습니다
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 키보드 단축키 도움말 모달 */}
      <ShortcutHelp open={showShortcutHelp} onClose={() => setShowShortcutHelp(false)} />

      {/* 멀티 LLM 토론 패널 */}
      {showDiscussion && activeSession?.id && (
        <DiscussionPanel
          sessionId={activeSession.id}
          onClose={() => setShowDiscussion(false)}
        />
      )}

    </div>
  );
}
