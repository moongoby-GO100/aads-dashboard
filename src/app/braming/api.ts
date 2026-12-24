const BASE = process.env.NEXT_PUBLIC_API_URL || "https://aads.newtalk.kr/api/v1";

function headers(): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (typeof window !== "undefined") {
    const token = localStorage.getItem("aads_token");
    if (token) h["Authorization"] = `Bearer ${token}`;
  }
  return h;
}

async function req<T>(path: string, opts?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}/braming${path}`, { ...opts, headers: { ...headers(), ...opts?.headers } });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const detail = typeof body?.detail === "string" ? body.detail.trim() : "";
    throw new Error(detail || `요청에 실패했습니다 (${res.status}).`);
  }
  return res.json();
}

export interface BramingModel {
  value: string;
  label: string;
  provider: string;
}

export interface ModelCatalog {
  default_model: string;
  models: BramingModel[];
}

// The server owns the contents of restore batches.
export type RestoreBatch = unknown;

export interface BramingSession {
  id: string;
  title: string;
  topic: string;
  status: string;
  config: Record<string, unknown>;
  summary: string | null;
  total_cost: number;
  created_at: string;
  updated_at: string;
}

export interface BramingNodeData {
  id: string;
  session_id: string;
  parent_id: string | null;
  node_type: "topic" | "perspective" | "idea" | "counter" | "expansion" | "synthesis" | "ceo_pick";
  label: string;
  content: string;
  agent_role: string | null;
  cost: number;
  metadata: Record<string, unknown>;
  position_x: number;
  position_y: number;
  created_at: string;
}

export interface GraphData {
  session: BramingSession;
  nodes: Array<{
    id: string;
    type: string;
    position: { x: number; y: number };
    data: {
      label: string;
      content: string;
      nodeType: string;
      agentRole: string | null;
      cost: number;
      createdAt: string;
      metadata?: { model?: string; history?: unknown[]; generated_from?: string };
    };
  }>;
  edges: Array<{
    id: string;
    source: string;
    target: string;
    animated?: boolean;
  }>;
}

export function getDescendantIds(nodeId: string, edges: ReadonlyArray<{ source: string; target: string }>): Set<string> {
  const children = new Map<string, string[]>();
  for (const { source, target } of edges) {
    const siblings = children.get(source);
    if (siblings) siblings.push(target);
    else children.set(source, [target]);
  }
  const visited = new Set([nodeId]);
  const stack = [nodeId];
  while (stack.length > 0) {
    for (const child of children.get(stack.pop()!) ?? []) {
      if (visited.has(child)) continue;
      visited.add(child);
      stack.push(child);
    }
  }
  visited.delete(nodeId);
  return visited;
}

export function getRegenerationCount(nodeId: string, nodeType: string, nodes: GraphData["nodes"], edges: GraphData["edges"]): number {
  const childType = nodeType === "topic" ? "perspective" : nodeType === "perspective" ? "idea"
    : ["idea", "counter", "expansion"].includes(nodeType) ? "expansion" : null;
  if (!childType) return 0;
  const matchingIds = new Set(nodes.filter((node) => node.data.nodeType === childType).map((node) => node.id));
  const manualIds = new Set(nodes.filter((node) => node.data.metadata?.generated_from === "manual").map((node) => node.id));
  const replaced = new Set<string>();
  for (const edge of edges) {
    if (edge.source !== nodeId || edge.target === nodeId || !matchingIds.has(edge.target)) continue;
    const branch = [edge.target, ...getDescendantIds(edge.target, edges)];
    if (branch.some((id) => manualIds.has(id))) continue;
    for (const id of branch) if (id !== nodeId) replaced.add(id);
  }
  return replaced.size;
}

export async function listModels(): Promise<ModelCatalog> {
  return req("/models");
}

export async function createSession(topic: string, model?: string): Promise<{ session: BramingSession }> {
  return req("/sessions", {
    method: "POST",
    body: JSON.stringify(model ? { topic, config: { model } } : { topic }),
  });
}

export async function updateSessionModel(sessionId: string, model: string): Promise<{ session: BramingSession }> {
  return req(`/sessions/${sessionId}/model`, { method: "PUT", body: JSON.stringify({ model }) });
}

const sessionListErrorListeners = new Set<(error: unknown) => void>();

export function onSessionListError(listener: (error: unknown) => void) {
  sessionListErrorListeners.add(listener);
  return () => { sessionListErrorListeners.delete(listener); };
}

export async function listSessions(limit = 20): Promise<{ items?: BramingSession[]; sessions?: BramingSession[] }> {
  try {
    return await req(`/sessions?limit=${limit}`);
  } catch (error) {
    for (const listener of sessionListErrorListeners) listener(error);
    throw error;
  }
}

export async function getSessionGraph(sessionId: string): Promise<GraphData> {
  return req(`/sessions/${sessionId}`);
}

export async function generatePerspectives(sessionId: string, count = 4): Promise<{ nodes: BramingNodeData[] }> {
  return req(`/sessions/${sessionId}/perspectives`, { method: "POST", body: JSON.stringify({ count }) });
}

export async function generateIdeas(
  sessionId: string,
  perspectiveNodeId: string,
  count = 3,
  options: { additional?: boolean; instruction?: string } = {},
): Promise<{ items?: BramingNodeData[]; nodes?: BramingNodeData[] }> {
  const body: { perspective_node_id: string; count: number; additional?: boolean; instruction?: string } = {
    perspective_node_id: perspectiveNodeId,
    count,
  };
  if (options.additional) {
    body.additional = true;
    if (options.instruction?.trim()) body.instruction = options.instruction.trim();
  }
  return req(`/sessions/${sessionId}/ideas`, { method: "POST", body: JSON.stringify(body) });
}

export async function generateCounter(sessionId: string, targetNodeId: string): Promise<{ node: BramingNodeData }> {
  return req(`/sessions/${sessionId}/counter`, { method: "POST", body: JSON.stringify({ target_node_id: targetNodeId }) });
}

export async function expandNode(sessionId: string, nodeId: string): Promise<{ nodes: BramingNodeData[] }> {
  return req(`/sessions/${sessionId}/expand`, { method: "POST", body: JSON.stringify({ node_id: nodeId }) });
}

export async function synthesizeSession(sessionId: string): Promise<{ node: BramingNodeData; summary: string }> {
  return req(`/sessions/${sessionId}/synthesize`, { method: "POST" });
}

export async function updateNodeContent(
  sessionId: string,
  nodeId: string,
  data: { label?: string; content?: string },
): Promise<{ node: BramingNodeData }> {
  return req(`/sessions/${sessionId}/nodes/${nodeId}/content`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function createManualNode(
  sessionId: string,
  data: { parent_id: string; node_type: "perspective" | "idea" | "expansion" | "counter"; label: string; content: string },
): Promise<{ node: BramingNodeData }> {
  return req(`/sessions/${sessionId}/nodes`, { method: "POST", body: JSON.stringify(data) });
}

export async function deleteNode(sessionId: string, nodeId: string): Promise<{ deleted_ids: string[]; batch: RestoreBatch }> {
  return req(`/sessions/${sessionId}/nodes/${nodeId}`, { method: "DELETE" });
}

export async function restoreNodes(sessionId: string, batch: RestoreBatch): Promise<{ restored_ids: string[] }> {
  return req(`/sessions/${sessionId}/restore`, { method: "POST", body: JSON.stringify({ batch }) });
}

export async function regenerateNode(sessionId: string, nodeId: string, instruction: string): Promise<{ node: BramingNodeData }> {
  return req(`/sessions/${sessionId}/nodes/${nodeId}/regenerate`, { method: "POST", body: JSON.stringify({ instruction }) });
}

export async function revertNode(sessionId: string, nodeId: string): Promise<{ node: BramingNodeData }> {
  return req(`/sessions/${sessionId}/nodes/${nodeId}/revert`, { method: "POST" });
}

export async function regenerateChildren(sessionId: string, nodeId: string, instruction: string): Promise<{
  items: BramingNodeData[];
  replaced_batch: RestoreBatch;
}> {
  return req(`/sessions/${sessionId}/nodes/${nodeId}/regenerate-children`, { method: "POST", body: JSON.stringify({ instruction }) });
}
