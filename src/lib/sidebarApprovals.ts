export function countPendingApprovals(items: ReadonlyArray<{ requested_by?: string | null }>): Record<string, number> {
  const counts: Record<string, number> = Object.create(null);
  for (const item of items) {
    if (typeof item.requested_by !== "string" || !item.requested_by.trim()) continue;
    counts[item.requested_by] = (counts[item.requested_by] || 0) + 1;
  }
  return counts;
}

export function workspaceApprovalCount(sessions: ReadonlyArray<{ id: string }>, counts: Record<string, number>): number {
  return [...new Set(sessions.map((session) => session.id))]
    .reduce((sum, id) => sum + (counts[id] || 0), 0);
}
