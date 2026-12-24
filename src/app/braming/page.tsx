"use client";
import React, { useState, useCallback, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import SessionSidebar from "./components/SessionSidebar";
import NodeDetailPanel, { type NodeData, type Regeneration } from "./components/NodeDetailPanel";
import ModelPicker, { modelLabel, resolveRememberedModel } from "./components/ModelPicker";
import { updateSelectedNode } from "./components/BramingNode";
import {
  createSession,
  listModels,
  updateSessionModel,
  onSessionListError,
  getSessionGraph,
  generatePerspectives,
  generateIdeas,
  generateCounter,
  expandNode,
  synthesizeSession,
  updateNodeContent,
  createManualNode,
  deleteNode,
  restoreNodes,
  regenerateNode,
  revertNode,
  regenerateChildren,
  getDescendantIds,
  getRegenerationCount,
  type BramingSession,
  type GraphData,
  type ModelCatalog,
  type RestoreBatch,
} from "./api";

const BramingCanvas = dynamic(() => import("./components/BramingCanvas"), { ssr: false });

const MODEL_KEY = "aads_braming_model";
const SESSION_KEY = "aads_braming_session";
const SESSION_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DELETE_UNDO_MS = 12_000;

type Undo = { id: number; sessionId: string; nodeId: string } & (
  | { type: "delete"; batch: RestoreBatch; expiresAt: number }
  | { type: "node" }
  | { type: "children"; batch: RestoreBatch; createdRoots: string[] }
);

function readPreference(key: string) {
  try { return window.localStorage.getItem(key) || ""; } catch { return ""; }
}

function writePreference(key: string, value: string) {
  try { window.localStorage.setItem(key, value); } catch { /* Preferences are optional. */ }
}

function updateSessionUrl(sessionId: string) {
  const url = new URL(window.location.href);
  url.searchParams.set("session", sessionId);
  window.history.replaceState(window.history.state, "", url);
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "다시 시도해 주세요.";
}

function GenerationProgress({ model, startedAt }: { model: string; startedAt: number }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);
  return (
    <div className="braming-progress">
      <span role="status">{model} 생성 중</span> · {elapsed}초 경과<br />
      최신 모델은 30~60초 걸릴 수 있습니다.
    </div>
  );
}

export default function BramingPage() {
  const [session, setSession] = useState<BramingSession | null>(null);
  const [nodes, setNodes] = useState<GraphData["nodes"]>([]);
  const [edges, setEdges] = useState<GraphData["edges"]>([]);
  const [selectedNode, setSelectedNode] = useState<NodeData | null>(null);
  const [pending, setPending] = useState<{ model?: string; startedAt: number } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [showNewModal, setShowNewModal] = useState(false);
  const [newTopic, setNewTopic] = useState("");
  const [showSessions, setShowSessions] = useState(false);
  const [catalog, setCatalog] = useState<ModelCatalog | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [rememberedModel, setRememberedModel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [inlineEditingIds, setInlineEditingIds] = useState<ReadonlySet<string>>(() => new Set());
  const [panelEditingId, setPanelEditingId] = useState<string | null>(null);
  const [undoItems, setUndoItems] = useState<Undo[]>([]);
  const [addingChild, setAddingChild] = useState(false);
  const [revealNodeId, setRevealNodeId] = useState<string | null>(null);
  const [manualAddRequest, setManualAddRequest] = useState(0);
  const busy = useRef(false);
  const nextUndoId = useRef(0);

  const loading = pending !== null || addingChild;
  const models = catalog?.models ?? [];
  const newModel = resolveRememberedModel(catalog, rememberedModel);
  const sessionModel = typeof session?.config?.model === "string" && session.config.model
    ? session.config.model
    : catalog?.default_model ?? "";
  const descendants = getDescendantIds(selectedNode?.id ?? "", edges);

  const reportError = useCallback((message: string, cause: unknown) => {
    setError(`${message} · ${errorMessage(cause)}`);
  }, []);

  const loadGraph = useCallback(async (sessionId: string, preserveSelection: boolean) => {
    const data = await getSessionGraph(sessionId);
    const nodeIds = new Set(data.nodes.map(({ id }) => id));
    setSession(data.session);
    setNodes(data.nodes.map((node) => ({ ...node, type: "braming" })));
    setEdges(data.edges);
    setSelectedNode((previous) => {
      if (!preserveSelection || !previous) return null;
      const node = data.nodes.find(({ id }) => id === previous.id);
      return node ? { id: node.id, ...node.data } : null;
    });
    if (preserveSelection) {
      setInlineEditingIds((previous) => {
        const retained = [...previous].filter((id) => nodeIds.has(id));
        return retained.length === previous.size ? previous : new Set(retained);
      });
      setPanelEditingId((previous) => previous && nodeIds.has(previous) ? previous : null);
    } else {
      setInlineEditingIds(new Set());
      setPanelEditingId(null);
    }
    writePreference(SESSION_KEY, sessionId);
    return data;
  }, []);

  const runOperation = useCallback(async (message: string, operation: () => Promise<void>, model?: string) => {
    if (busy.current) return false;
    busy.current = true;
    setPending({ model, startedAt: Date.now() });
    setError(null);
    try {
      await operation();
      return true;
    } catch (cause) {
      reportError(message, cause);
      return false;
    } finally {
      busy.current = false;
      setPending(null);
    }
  }, [reportError]);

  const loadModels = useCallback(async () => {
    setCatalogError(null);
    try {
      setCatalog(await listModels());
    } catch (cause) {
      setCatalogError(errorMessage(cause));
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onSessionListError((cause) => reportError("세션 목록을 불러오지 못했습니다", cause));
    setRememberedModel(readPreference(MODEL_KEY));
    void loadModels();
    const linkedSession = new URL(window.location.href).searchParams.get("session");
    if (linkedSession !== null && !SESSION_UUID.test(linkedSession)) {
      setError("링크의 주제를 찾을 수 없습니다");
      return unsubscribe;
    }
    const sessionId = linkedSession ?? readPreference(SESSION_KEY);
    if (sessionId) void runOperation("세션을 불러오지 못했습니다", async () => { await loadGraph(sessionId, false); });
    return unsubscribe;
  }, [loadGraph, loadModels, reportError, runOperation]);

  useEffect(() => {
    const expiresAt = Math.min(...undoItems.flatMap((item) => item.type === "delete" ? [item.expiresAt] : []));
    if (!Number.isFinite(expiresAt)) return;
    const timer = window.setTimeout(() => {
      setUndoItems((items) => items.filter((item) => item.type !== "delete" || item.expiresAt > Date.now()));
    }, Math.max(0, expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [undoItems]);

  const refreshGraph = async (sessionId: string, preserveSelection = true) => {
    try { await loadGraph(sessionId, preserveSelection); }
    catch (cause) { reportError("세션을 불러오지 못했습니다", cause); }
  };

  const rememberModel = (model: string) => {
    setRememberedModel(model);
    writePreference(MODEL_KEY, model);
  };

  const handleModelChange = (model: string) => {
    if (!session) { rememberModel(model); return; }
    if (model === sessionModel) return;
    void runOperation("생성 모델을 저장하지 못했습니다", async () => {
      setSession({ ...session, config: { ...session.config, model } });
      try {
        const result = await updateSessionModel(session.id, model);
        setSession(result.session);
        rememberModel(model);
      } catch (cause) {
        setSession(session);
        throw cause;
      }
    });
  };

  const handleNewSession = () => {
    if (busy.current) return;
    setError(null);
    setShowNewModal(true);
    setNewTopic("");
  };

  const handleCreateSession = async () => {
    if (!newTopic.trim()) return;
    await runOperation("세션을 만들지 못했습니다", async () => {
      const { session: created } = await createSession(newTopic.trim(), newModel || undefined);
      setSession(created);
      setNodes([]);
      setEdges([]);
      setSelectedNode(null);
      setInlineEditingIds(new Set());
      setPanelEditingId(null);
      setShowSessions(false);
      setShowNewModal(false);
      setNewTopic("");
      setRefreshKey((key) => key + 1);
      writePreference(SESSION_KEY, created.id);
      updateSessionUrl(created.id);
      await refreshGraph(created.id, false);
    }, modelLabel(models, newModel));
  };

  const handleSelectSession = (selected: BramingSession) => {
    void runOperation("세션을 불러오지 못했습니다", async () => {
      await loadGraph(selected.id, selected.id === session?.id);
      updateSessionUrl(selected.id);
      setShowSessions(false);
    });
  };

  const handleNodeClick = useCallback((nodeId: string) => {
    const node = nodes.find(({ id }) => id === nodeId);
    if (!node || node.id === selectedNode?.id || panelEditingId) return;
    setSelectedNode({ id: node.id, ...node.data });
  }, [nodes, selectedNode?.id, panelEditingId]);

  const handleManualAdd = useCallback(async (parentId: string, nodeType: "perspective" | "idea" | "expansion" | "counter", label: string, content: string) => {
    if (!session || busy.current) return false;
    busy.current = true;
    setAddingChild(true);
    setError(null);
    try {
      const { node } = await createManualNode(session.id, { parent_id: parentId, node_type: nodeType, label, content });
      try {
        const refreshed = await loadGraph(session.id, true);
        const created = refreshed.nodes.find((entry) => entry.id === node.id);
        if (created) setSelectedNode({ id: created.id, ...created.data });
        setRevealNodeId(node.id);
      } catch (cause) { reportError("세션을 불러오지 못했습니다", cause); }
      return true;
    } finally { busy.current = false; setAddingChild(false); }
  }, [session, loadGraph, reportError]);

  const handleCanvasManualAdd = useCallback((nodeId: string) => {
    handleNodeClick(nodeId);
    setManualAddRequest((value) => value + 1);
  }, [handleNodeClick]);

  const handleInlineEditingChange = useCallback((nodeId: string, editing: boolean) => {
    setInlineEditingIds((previous) => {
      const next = new Set(previous);
      if (editing) next.add(nodeId);
      else next.delete(nodeId);
      return next;
    });
  }, []);

  const isEditing = (id: string) => inlineEditingIds.has(id) || panelEditingId === id;
  const isSubtreeEditing = (nodeId: string, childIds: ReadonlySet<string>) => (
    isEditing(nodeId) || [...childIds].some(isEditing)
  );

  const runGeneration = (message: string, generate: (sessionId: string) => Promise<unknown>) => {
    if (!session) return;
    return runOperation(message, async () => {
      await generate(session.id);
      await refreshGraph(session.id);
    }, modelLabel(models, sessionModel));
  };

  const handleGeneratePerspectives = () => runGeneration("관점을 생성하지 못했습니다", generatePerspectives);
  const handleGenerateIdeas = (nodeId: string) => runGeneration("아이디어를 생성하지 못했습니다", (id) => generateIdeas(id, nodeId));
  const handleGenerateAdditionalIdeas = async (nodeId: string, count: number, instruction: string): Promise<number | false> => {
    if (!session) return false;
    let addedCount = 0;
    const succeeded = await runOperation("아이디어를 추가 생성하지 못했습니다", async () => {
      const result = await generateIdeas(session.id, nodeId, count, { additional: true, instruction });
      addedCount = result.items?.length ?? result.nodes?.length ?? 0;
      await refreshGraph(session.id);
    }, modelLabel(models, sessionModel));
    return succeeded ? addedCount : false;
  };
  const handleGenerateCounter = (nodeId: string) => runGeneration("반박을 생성하지 못했습니다", (id) => generateCounter(id, nodeId));
  const handleExpandNode = (nodeId: string) => runGeneration("상자를 확장하지 못했습니다", (id) => expandNode(id, nodeId));
  const handleSynthesize = () => runGeneration("종합을 생성하지 못했습니다", synthesizeSession);

  const handleUpdateContent = async (nodeId: string, label: string, content: string) => {
    if (!session) return false;
    const isTopic = nodes.find((node) => node.id === nodeId)?.data.nodeType === "topic";
    return runOperation("상자 내용을 저장하지 못했습니다", async () => {
      await updateNodeContent(session.id, nodeId, { label, content });
      setSelectedNode((previous) => updateSelectedNode(previous, nodeId, label, content));
      setNodes((previous) => previous.map((node) => node.id === nodeId ? { ...node, data: { ...node.data, label, content } } : node));
      if (isTopic) {
        setSession((previous) => previous?.id === session.id ? { ...previous, title: label } : previous);
        setRefreshKey((key) => key + 1);
      }
    });
  };

  const handleDelete = (nodeId: string) => {
    if (!session || busy.current) return;
    const node = nodes.find(({ id }) => id === nodeId);
    if (!node || node.data.nodeType === "topic") return;
    const children = getDescendantIds(nodeId, edges);
    if (isSubtreeEditing(nodeId, children)) return;
    if (children.size && !window.confirm(`하위 ${children.size}개도 함께 삭제됩니다. 삭제하시겠습니까?`)) return;
    void runOperation("상자를 삭제하지 못했습니다", async () => {
      const { batch, deleted_ids } = await deleteNode(session.id, nodeId);
      const deleted = new Set(deleted_ids);
      setNodes((previous) => previous.filter(({ id }) => !deleted.has(id)));
      setEdges((previous) => previous.filter(({ source, target }) => !deleted.has(source) && !deleted.has(target)));
      setSelectedNode((previous) => previous && deleted.has(previous.id) ? null : previous);
      const item: Undo = { id: ++nextUndoId.current, type: "delete", sessionId: session.id, nodeId, batch, expiresAt: Infinity };
      setUndoItems((items) => [...items, item]);
      await refreshGraph(session.id);
      const expiresAt = Date.now() + DELETE_UNDO_MS;
      setUndoItems((items) => items.map((entry) => entry.id === item.id ? { ...item, expiresAt } : entry));
    });
  };

  const refreshAfterFailure = async (sessionId: string, cause: unknown): Promise<never> => {
    try { await loadGraph(sessionId, true); }
    catch (refreshError) {
      throw new Error(`${errorMessage(cause)} · 세션을 불러오지 못했습니다 (${errorMessage(refreshError)})`);
    }
    throw cause;
  };

  const handleRegenerate = async (nodeId: string, mode: Regeneration, instruction: string) => {
    if (!session) return false;
    if (mode === "node" ? isEditing(nodeId) : isSubtreeEditing(nodeId, getDescendantIds(nodeId, edges))) return false;
    const label = mode === "node" ? "상자를 다시 생성하지 못했습니다" : "하위 상자를 다시 생성하지 못했습니다";
    return runOperation(label, async () => {
      const base = { id: ++nextUndoId.current, sessionId: session.id, nodeId };
      let undo: Undo;
      try {
        if (mode === "node") {
          await regenerateNode(session.id, nodeId, instruction);
          undo = { ...base, type: "node" };
        } else {
          const { items, replaced_batch } = await regenerateChildren(session.id, nodeId, instruction);
          const created = new Set(items.map(({ id }) => id));
          const createdRoots = items.filter(({ parent_id }) => !parent_id || !created.has(parent_id)).map(({ id }) => id);
          undo = { ...base, type: "children", batch: replaced_batch, createdRoots };
        }
      } catch (cause) {
        return refreshAfterFailure(session.id, cause);
      }
      setUndoItems((items) => [
        ...items.filter((item) => item.type !== mode || item.sessionId !== session.id || item.nodeId !== nodeId),
        undo,
      ]);
      await refreshGraph(session.id);
    }, modelLabel(models, sessionModel));
  };

  const undoBlocked = (item: Undo) => {
    if (item.type === "node") return isEditing(item.nodeId);
    if (item.type === "children") {
      return item.createdRoots.some((id) => isSubtreeEditing(id, getDescendantIds(id, edges)));
    }
    return false;
  };

  const handleUndo = (item: Undo) => {
    if (item.sessionId !== session?.id || undoBlocked(item)) return;
    void runOperation("되돌리지 못했습니다", async () => {
      try {
        if (item.type === "node") {
          await revertNode(item.sessionId, item.nodeId);
        } else {
          if (item.type === "children") {
            const deleted = new Set<string>();
            for (const id of item.createdRoots) {
              if (deleted.has(id)) continue;
              const { deleted_ids } = await deleteNode(item.sessionId, id);
              for (const removedId of deleted_ids) deleted.add(removedId);
              const remaining = item.createdRoots.filter((root) => !deleted.has(root));
              // Keep successful deletions off the retry list if a later step fails.
              setUndoItems((items) => items.map((entry) => entry.id === item.id && entry.type === "children"
                ? { ...entry, createdRoots: remaining }
                : entry));
            }
          }
          if (item.type === "delete" || item.batch != null) await restoreNodes(item.sessionId, item.batch);
        }
      } catch (cause) {
        return refreshAfterFailure(item.sessionId, cause);
      }
      setUndoItems((items) => items.filter(({ id }) => id !== item.id));
      await refreshGraph(item.sessionId);
    });
  };

  const pickerProps = {
    catalog,
    disabled: loading,
    error: catalogError,
    onRetry: () => void loadModels(),
    onDismissError: () => setCatalogError(""),
  };
  const alert = error && (
    <div className="braming-alert">
      <span role="alert">{error}</span>
      <button className="braming-button" type="button" aria-label="오류 닫기" onClick={() => setError(null)}>닫기</button>
    </div>
  );
  const progress = pending && (pending.model
    ? <GenerationProgress key={pending.startedAt} model={pending.model} startedAt={pending.startedAt} />
    : <div className="braming-progress" role="status">처리 중…</div>);
  const selectedModel = selectedNode?.metadata?.model;
  const sessionUndo = undoItems.filter((item) => item.sessionId === session?.id);

  return (
    <div className="braming-page">
      <style>{`
        .braming-page { display: flex; flex-direction: column; height: 100%; background: var(--bg-primary); color: var(--text-primary); }
        .braming-header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding: 8px 16px; border-bottom: 1px solid var(--border); background: var(--bg-card); }
        .braming-title { display: flex; align-items: center; gap: 8px; flex: 1 1 auto; min-width: 0; }
        .braming-title h1 { font-size: 18px; font-weight: 700; white-space: nowrap; }
        .braming-session-title { min-width: 0; max-width: 320px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; color: var(--text-secondary); }
        .braming-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; }
        .braming-button { min-width: 44px; min-height: 44px; box-sizing: border-box; padding: 6px 10px; border: 1px solid var(--border); border-radius: 6px; background: var(--bg-card); color: var(--text-primary); font-size: 13px; font-weight: 600; cursor: pointer; }
        .braming-button:disabled { opacity: .55; cursor: not-allowed; }
        .braming-button:hover:not(:disabled) { background: var(--bg-hover); }
        .braming-field { width: 100%; min-height: 44px; box-sizing: border-box; padding: 8px; border: 1px solid var(--border); border-radius: 6px; background: var(--bg-primary); color: var(--text-primary); font-size: 14px; }
        .braming-alert, .braming-progress { color: var(--text-primary); padding: 4px 12px; background: var(--bg-card); font-size: 13px; overflow-wrap: anywhere; }
        .braming-alert { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; border-bottom: 1px solid var(--danger); }
        .braming-body { display: flex; flex: 1; min-height: 0; overflow: hidden; }
        .braming-session-list { display: flex; width: 240px; flex-shrink: 0; }
        .braming-session-list button { min-height: 44px; }
        .braming-graph { display: flex; flex-direction: column; flex: 1; min-height: 0; min-width: 0; }
        .braming-graph .react-flow__controls-button { width: 44px; height: 44px; box-sizing: border-box; }
        .braming-detail { max-height: 46%; flex: 0 0 auto; }
        .braming-toggle-sessions { display: none; }
        .braming-undo { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; max-height: 25%; overflow: auto; border-top: 1px solid var(--border); background: var(--bg-card); padding: 4px 12px; font-size: 13px; }
        .braming-undo-item { display: flex; align-items: center; gap: 6px; }
        .braming-modal { position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; padding: 16px; background: rgba(0,0,0,.6); }
        .braming-modal form { display: grid; gap: 12px; width: min(100%, 500px); max-height: 100%; overflow: auto; padding: 16px; border: 1px solid var(--border); border-radius: 12px; background: var(--bg-card); }
        @media (max-width: 767px) {
          .braming-header { padding: 4px 8px; gap: 4px 8px; }
          .braming-title { flex-basis: 100%; }
          .braming-toggle-sessions { display: inline-block; }
          .braming-body { flex-direction: column; }
          .braming-session-list { display: none; width: 100%; max-height: 34%; overflow: auto; }
          .braming-session-list.is-open { display: flex; }
          .braming-session-list > div { width: 100% !important; min-height: 0; }
          .braming-session-list > div > div { padding: 4px 8px !important; }
          .braming-detail { max-height: 54%; }
          .braming-graph .react-flow__minimap { display: none; }
        }
      `}</style>
      <header className="braming-header">
        <div className="braming-title">
          <h1>🧠 브레인스토밍</h1>
          {session && <span className="braming-session-title" title={session.title || session.topic}>{session.title || session.topic}</span>}
        </div>
        <div className="braming-toolbar">
          <button className="braming-button braming-toggle-sessions" aria-expanded={showSessions} aria-controls="braming-session-list" onClick={() => setShowSessions((shown) => !shown)}>세션 목록</button>
          {session && (
            <>
              <button className="braming-button" onClick={handleGeneratePerspectives} disabled={loading}>🧠 관점 생성</button>
              <button className="braming-button" onClick={handleSynthesize} disabled={loading}>⭐ 종합</button>
            </>
          )}
        </div>
        <ModelPicker {...pickerProps} error={showNewModal ? null : catalogError} value={session ? sessionModel : newModel} onChange={handleModelChange} />
      </header>
      {!showNewModal && <>{alert}{progress}</>}

      <div className="braming-body">
        <div id="braming-session-list" className={`braming-session-list${showSessions ? " is-open" : ""}`}>
          <SessionSidebar
            activeSessionId={session?.id || null}
            onSelect={handleSelectSession}
            onNewSession={handleNewSession}
            refreshKey={refreshKey}
          />
        </div>
        <div className="braming-graph">
          {!session ? (
            <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 16, textAlign: "center", padding: 12 }}>
              <div style={{ fontSize: "48px" }}>🧠</div>
              <div style={{ fontSize: "16px", color: "var(--text-secondary)" }}>새 세션을 만들어 브레인스토밍을 시작하세요</div>
              <button className="braming-button" onClick={handleNewSession} disabled={loading}>+ 새 브레인스토밍 세션</button>
            </div>
          ) : (
            <>
              <BramingCanvas
                key={session.id}
                nodes={nodes}
                edges={edges}
                selectedId={selectedNode?.id ?? null}
                inlineEditingIds={inlineEditingIds}
                panelEditingId={panelEditingId}
                selectedSubtreeEditing={selectedNode ? isSubtreeEditing(selectedNode.id, descendants) : false}
                onNodeClick={handleNodeClick}
                onInlineEditingChange={handleInlineEditingChange}
                onUpdateContent={handleUpdateContent}
                onDelete={handleDelete}
                loading={loading}
                onAddChild={handleCanvasManualAdd}
                revealNodeId={revealNodeId}
              />
              <NodeDetailPanel
                key={selectedNode?.id}
                node={selectedNode}
                loading={loading}
                descendantCount={selectedNode ? getRegenerationCount(selectedNode.id, selectedNode.nodeType, nodes, edges) : 0}
                inlineEditing={Boolean(selectedNode && inlineEditingIds.has(selectedNode.id))}
                subtreeEditing={selectedNode ? isSubtreeEditing(selectedNode.id, descendants) : false}
                generatedModel={selectedModel ? modelLabel(models, selectedModel) : undefined}
                hasIdeas={Boolean(selectedNode && edges.some((edge) => edge.source === selectedNode.id && nodes.some((candidate) => candidate.id === edge.target && candidate.data.nodeType === "idea")))}
                onGenerateIdeas={handleGenerateIdeas}
                onGenerateAdditionalIdeas={handleGenerateAdditionalIdeas}
                onGenerateCounter={handleGenerateCounter}
                onExpandNode={handleExpandNode}
                onEditingChange={setPanelEditingId}
                onRegenerate={handleRegenerate}
                onDelete={handleDelete}
                onUpdateContent={handleUpdateContent}
                onAddChild={handleManualAdd}
                addingChild={addingChild || loading}
                manualAddRequest={manualAddRequest}
              />
            </>
          )}
        </div>
      </div>
      {sessionUndo.length > 0 && (
        <div className="braming-undo" aria-label="실행 취소">
          {sessionUndo.map((item) => (
            <div key={item.id} className="braming-undo-item">
              <span role="status">{item.type === "delete" ? "삭제했습니다" : item.type === "node" ? "상자를 다시 생성했습니다" : "하위 상자를 다시 생성했습니다"} ·</span>
              <button className="braming-button" onClick={() => handleUndo(item)} disabled={loading || undoBlocked(item)}>되돌리기</button>
            </div>
          ))}
        </div>
      )}

      {showNewModal && (
        <div className="braming-modal" onClick={() => { if (!busy.current) setShowNewModal(false); }}>
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="braming-new-session-title"
            onClick={(event) => event.stopPropagation()}
            onSubmit={(event) => { event.preventDefault(); void handleCreateSession(); }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing && event.key === "Enter") event.preventDefault();
              if (event.key === "Escape" && !event.nativeEvent.isComposing && !busy.current) setShowNewModal(false);
            }}
          >
            <h2 id="braming-new-session-title" style={{ fontSize: 18, fontWeight: 700 }}>🧠 새 브레인스토밍 세션</h2>
            <input
              className="braming-field aads-focus-border"
              aria-label="주제"
              value={newTopic}
              onChange={(event) => setNewTopic(event.target.value)}
              placeholder="주제를 입력하세요 (예: GO100 야간시장 진출 전략)"
              disabled={loading}
              autoFocus
            />
            <ModelPicker {...pickerProps} value={newModel} onChange={rememberModel} />
            {alert}{progress}
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button className="braming-button" type="button" onClick={() => setShowNewModal(false)} disabled={loading}>취소</button>
              <button className="braming-button" type="submit" disabled={loading || !newTopic.trim()}>생성</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
