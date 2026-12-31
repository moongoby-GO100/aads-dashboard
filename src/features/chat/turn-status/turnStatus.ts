export type DirectSend = {
  sessionId: string;
  startedAt: number;
  alive: boolean;
  confirmed: boolean;
};

export function endDirectSend(current: DirectSend | null, send: DirectSend): DirectSend | null {
  return current === send ? { ...send, alive: false } : current;
}

export function isDirectSendProtected(send: DirectSend | null, sessionId: string, now: number): boolean {
  return Boolean(send && send.sessionId === sessionId && send.alive && !send.confirmed && now - send.startedAt < 60_000);
}

export function hasNewFinalAi(finalId: string | undefined, lastNotifiedId: string | null | undefined, isStreaming: boolean | undefined, protectedSend: boolean): boolean {
  return Boolean(!isStreaming && !protectedSend && finalId && finalId !== lastNotifiedId);
}
