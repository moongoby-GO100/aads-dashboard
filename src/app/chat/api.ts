// AADS Chat API helpers — extracted from page.tsx (Phase 1)
import type { Artifact } from "./types";

export const BASE_URL = process.env.NEXT_PUBLIC_API_URL || "https://aads.newtalk.kr/api/v1";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  const token = localStorage.getItem("aads_token");
  if (token) {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `aads_token=${token}; path=/; max-age=${24 * 7 * 3600}; SameSite=Lax${secure}`;
    return token;
  }
  const cookieToken = document.cookie
    .split("; ")
    .find((row) => row.startsWith("aads_token="))
    ?.split("=")[1];
  if (cookieToken) {
    const decoded = decodeURIComponent(cookieToken);
    localStorage.setItem("aads_token", decoded);
    return decoded;
  }
  return null;
}

export function authHdrs(): Record<string, string> {
  const t = getToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
}

// AADS-AUTH-401: 401 처리 (중복 리다이렉트 방지)
let _chatRedirecting401 = false;
function handleChat401(): void {
  if (typeof window === "undefined") return;
  if (_chatRedirecting401) return;
  _chatRedirecting401 = true;
  try {
    localStorage.removeItem("aads_token");
    document.cookie = "aads_token=; path=/; max-age=0";
  } catch {}
  const cur = window.location.pathname + window.location.search;
  if (!cur.startsWith("/login")) {
    const next = encodeURIComponent(cur);
    window.location.href = `/login?next=${next}&reason=session_expired`;
  }
}

/**
 * 같은 GET 이 이미 날아가 있으면 그 약속을 함께 쓴다(in-flight coalescing).
 *
 * /chat 진입 시 같은 요청이 여러 effect 에서 겹쳐 나간다. 2026-09-14 실측:
 *
 *   /chat/messages?...&limit=120&fields=render   357KB 를 325ms 간격으로 2회
 *   /ops/deploy/status                            94KB 를 1.3초 간격으로 2회
 *   /auth/me, /health/relay-capacity              각 2회 이상
 *
 * 호출부가 세 군데 흩어져 있어 하나씩 고치면 다음에 또 생긴다. 여기서 합친다.
 *
 * 캐시가 아니라 **진행 중인 요청만** 공유한다. 응답이 끝나면 즉시 버리므로
 * 폴링이나 갱신 의도를 막지 않는다. GET 이 아니거나 본문/AbortSignal 이 있는
 * 요청은 손대지 않는다 — 부수효과가 있는 요청을 합치면 안 된다.
 */
const _inflight = new Map<string, Promise<unknown>>();

function _coalesceKey(path: string, opts?: RequestInit): string | null {
  const method = (opts?.method || "GET").toUpperCase();
  if (method !== "GET") return null;
  if (opts?.body != null || opts?.signal != null) return null;
  return path;
}

export class ChatApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ChatApiError";
    this.status = status;
  }
}

export interface QueuedRelay {
  id: string;
  target_title: string | null;
  question: string;
  created_at: string;
  waiting_reasons: string[];
}

export function getQueuedRelays(sessionId: string, signal?: AbortSignal) {
  return chatApi<{ relays: QueuedRelay[] }>(`/chat/sessions/${encodeURIComponent(sessionId)}/relays/queued`, { signal, cache: "no-store" }, { softAuth: true });
}

export function cancelQueuedRelay(sessionId: string, relayId: string, reason: string) {
  return chatApi<{ status: string; message?: string }>(`/chat/sessions/${encodeURIComponent(sessionId)}/relays/${encodeURIComponent(relayId)}/cancel`, {
    method: "POST", body: JSON.stringify({ reason }),
  }, { softAuth: true });
}

export interface ChatApiOptions {
  /**
   * 관리자 전용처럼 "이 요청만" 권한이 없을 수 있는 조회용. true 면 401/403 을
   * 세션 만료로 보지 않고(전역 로그아웃 없음) ChatApiError 로 던진다.
   * 기본값(false)은 기존 동작 그대로 — 401 이면 handleChat401().
   */
  softAuth?: boolean;
}

// PERF 2026-11-05: 채팅방을 열면 세션 관련 요청 약 15개가 동시에 나가, API(단일 워커)가
// 붐비는 동안 메시지 표시를 좌우하는 streaming-status·messages 도 1.4~2.4초씩 밀렸다(헤드리스 실측).
// 첫 메시지가 그려질 때까지(최대 2.5초) 화면에 꼭 필요하지 않은 GET 은 잠시 기다리게 한다.
const CHAT_BOOT_GATE_MAX_MS = 2_500;
const CHAT_BOOT_CRITICAL: RegExp[] = [
  /^\/chat\/messages(\?|$)/,
  /^\/chat\/sessions\/[^/?]+(\?|$)/,
  /\/streaming-status(\?|$)/,
  /^\/chat\/sessions(\?|$)/,
  /^\/chat\/workspaces(\?|$)/,
  /^\/auth\//,
  /^\/ops\/version/,
];
let _releaseBootGate: (() => void) | null = null;
// 2026-11-05 끔: 늦게 나간 목표·할 일·문서 패널 응답이 메시지가 그려진 뒤 나타나 채팅 영역 높이가
// 줄면서(630→345px) 화면이 맨 아래보다 500~850px 위에 멈췄다(헤드리스 실측). 위치 안정이 우선이다.
const CHAT_BOOT_GATE_ENABLED = false;
const _chatBootGate: Promise<void> =
  !CHAT_BOOT_GATE_ENABLED || typeof window === "undefined" || !window.location.pathname.startsWith("/chat")
    ? Promise.resolve()
    : new Promise<void>((resolve) => {
        _releaseBootGate = resolve;
        window.setTimeout(resolve, CHAT_BOOT_GATE_MAX_MS);
      });

/** 첫 메시지가 화면에 그려지면 부른다. 대기 중인 비핵심 요청을 바로 내보낸다. */
export function releaseChatBootGate(): void {
  _releaseBootGate?.();
  _releaseBootGate = null;
}

function _isBootCritical(path: string, opts?: RequestInit): boolean {
  const method = String(opts?.method || "GET").toUpperCase();
  if (method !== "GET") return true; // 사용자 동작(전송·수정)은 절대 늦추지 않는다
  return CHAT_BOOT_CRITICAL.some((re) => re.test(path));
}

export async function chatApi<T>(path: string, opts?: RequestInit, apiOpts?: ChatApiOptions): Promise<T> {
  if (_releaseBootGate && !_isBootCritical(path, opts)) await _chatBootGate;
  const softAuth = apiOpts?.softAuth === true;
  const baseKey = _coalesceKey(path, opts);
  // 전역 401 처리 여부가 다른 호출끼리 한 약속을 나눠 쓰면 안 된다.
  const key = baseKey && softAuth ? `soft:${baseKey}` : baseKey;
  if (key) {
    const pending = _inflight.get(key);
    if (pending) return pending as Promise<T>;
  }

  const run = (async (): Promise<T> => {
    const res = await fetch(`${BASE_URL}${path}`, {
      ...opts,
      credentials: opts?.credentials ?? "include",
      headers: {
        "Content-Type": "application/json",
        ...authHdrs(),
        ...((opts?.headers as Record<string, string>) || {}),
      },
    });
    if (softAuth && (res.status === 401 || res.status === 403)) {
      throw new ChatApiError(res.status, `${res.status}: ${await res.text().catch(() => "")}`);
    }
    if (res.status === 401) {
      handleChat401();
      throw new ChatApiError(401, "401: 세션이 만료되었습니다. 다시 로그인해주세요.");
    }
    if (!res.ok) throw new ChatApiError(res.status, `${res.status}: ${await res.text()}`);
    if (res.status === 204) return undefined as unknown as T;
    return res.json() as Promise<T>;
  })();

  if (!key) return run;
  _inflight.set(key, run);
  try {
    return await run;
  } finally {
    // 성공이든 실패든 즉시 비운다. 실패를 남겨두면 다음 재시도까지 같이 실패한다.
    _inflight.delete(key);
  }
}

/**
 * 최소 간격 가드 — 방금 받은 요청이면 건너뛴다(`null` 반환).
 *
 * in-flight 합치기는 **겹치는** 요청만 잡는다. 그런데 effect 가 의존성 변화로
 * 다시 도는 경우는 앞 요청이 끝난 뒤에 시작하므로 겹치지 않는다
 * (2026-09-14 실측: 동일한 /chat/messages?limit=120 이 4834~7133ms,
 *  9235~10204ms 로 2,102ms 간격. 각 393,849B).
 *
 * 캐시가 아니다 — 옛 값을 돌려주지 않고 **호출을 생략**한다. 호출부는 null 을
 * "지금은 갱신할 필요 없음" 으로 읽고 기존 상태를 유지하면 된다. 오래된 값을
 * 새 값인 척 돌려주는 것보다 안전하다.
 *
 * 실패는 간격을 소비하지 않는다. 한 번 실패하면 다음 시도까지 막히면 안 된다.
 */
const _lastFetchAt = new Map<string, number>();

export async function chatApiThrottled<T>(
  path: string,
  minIntervalMs: number,
  opts?: RequestInit,
): Promise<T | null> {
  const now = Date.now();
  if (now - (_lastFetchAt.get(path) ?? 0) < minIntervalMs) return null;
  _lastFetchAt.set(path, now);
  try {
    return await chatApi<T>(path, opts);
  } catch (e) {
    _lastFetchAt.delete(path);
    throw e;
  }
}

export async function updateArtifact(
  artifactId: string,
  data: { title?: string; content?: string }
): Promise<Artifact> {
  return chatApi<Artifact>(`/chat/artifacts/${artifactId}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function uploadChatFile(file: File, sessionId: string): Promise<{
  file_id: string;
  original_name: string;
  mime_type: string;
  file_size: number;
  width?: number;
  height?: number;
  thumbnail_url?: string;
  file_url?: string;
}> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(`${BASE_URL}/chat/files/upload?session_id=${sessionId}&uploaded_by=user`, {
    method: "POST",
    credentials: "include",
    headers: { ...authHdrs() },
    body: formData,
  });
  if (!res.ok) throw new Error(`Upload failed: ${res.status}`);
  return res.json();
}
