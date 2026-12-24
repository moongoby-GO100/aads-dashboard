"use client";
import React, { useCallback, useState, useMemo, useEffect, useRef } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  type Node,
  type Edge,
  BackgroundVariant,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import BramingNodeComponent from "./BramingNode";
import { getDescendantIds } from "../api";

const nodeTypes = { braming: BramingNodeComponent };

const NODE_COLORS: Record<string, string> = {
  topic: "#7c3aed", perspective: "#2563eb", idea: "#16a34a",
  counter: "#dc2626", expansion: "#ea580c", synthesis: "#ca8a04", ceo_pick: "#7c3aed",
};

interface Props {
  nodes: Node[];
  edges: Edge[];
  selectedId: string | null;
  inlineEditingIds: ReadonlySet<string>;
  panelEditingId: string | null;
  selectedSubtreeEditing: boolean;
  onNodeClick: (nodeId: string) => void;
  onInlineEditingChange: (nodeId: string, editing: boolean) => void;
  onUpdateContent: (nodeId: string, label: string, content: string) => Promise<boolean>;
  onDelete: (nodeId: string) => void;
  loading: boolean;
  onAddChild: (nodeId: string) => void;
  revealNodeId?: string | null;
}

export default function BramingCanvas({
  nodes: initialNodes, edges: initialEdges, selectedId, inlineEditingIds, panelEditingId,
  selectedSubtreeEditing, onNodeClick, onInlineEditingChange, onUpdateContent, onDelete, loading, onAddChild, revealNodeId,
}: Props) {
  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const prevNodesRef = useRef(initialNodes);

  useEffect(() => {
    if (initialNodes !== prevNodesRef.current) {
      prevNodesRef.current = initialNodes;
      setNodes(initialNodes);
      setEdges(initialEdges);
    }
  }, [initialNodes, initialEdges, setNodes, setEdges]);

  useEffect(() => {
    if (!revealNodeId) return;
    const ancestors = new Set<string>();
    let frontier = [revealNodeId];
    while (frontier.length) {
      const next = initialEdges.filter((edge) => frontier.includes(edge.target)).map((edge) => edge.source);
      for (const id of next) if (!ancestors.has(id) && id !== revealNodeId) ancestors.add(id);
      frontier = next.filter((id) => !ancestors.has(id));
    }
    setCollapsedIds((current) => new Set([...current].filter((id) => !ancestors.has(id))));
  }, [revealNodeId, initialEdges]);

  const toggleCollapse = useCallback((nodeId: string) => {
    const descendants = getDescendantIds(nodeId, initialEdges);
    if ([...inlineEditingIds].some((id) => descendants.has(id))) return;
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  }, [initialEdges, inlineEditingIds]);

  const hiddenIds = useMemo(() => {
    const hidden = new Set<string>();
    for (const cid of collapsedIds) {
      const descendants = getDescendantIds(cid, initialEdges);
      for (const d of descendants) hidden.add(d);
    }
    return hidden;
  }, [collapsedIds, initialEdges]);

  const visibleNodes = useMemo(() =>
    nodes
      .filter((n) => !hiddenIds.has(n.id))
      .map((n) => ({
        ...n,
        selected: selectedId === n.id,
        zIndex: inlineEditingIds.has(n.id) ? 1000 : n.zIndex,
        data: {
          ...n.data,
          collapsed: collapsedIds.has(n.id),
          onToggleCollapse: toggleCollapse,
          nodeId: n.id,
          onUpdateContent,
          loading,
          panelEditing: panelEditingId === n.id,
          deleteDisabled: selectedId === n.id && selectedSubtreeEditing,
          onDelete,
          onAddChild,
          onEditing: (id: string | null) => onInlineEditingChange(n.id, id !== null),
        },
      })),
    [nodes, hiddenIds, collapsedIds, toggleCollapse, selectedId, inlineEditingIds, panelEditingId, selectedSubtreeEditing, onUpdateContent, onDelete, onAddChild, onInlineEditingChange, loading],
  );

  const visibleEdges = useMemo(() =>
    edges.filter((e) => !hiddenIds.has(e.source) && !hiddenIds.has(e.target)),
    [edges, hiddenIds],
  );

  const handleNodeClick = useCallback((_event: React.MouseEvent, node: Node) => {
    onNodeClick(node.id);
  }, [onNodeClick]);

  return (
    <div style={{ flex: 1, minHeight: 0 }}>
      <ReactFlow
        nodes={visibleNodes}
        edges={visibleEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={handleNodeClick}
        nodeTypes={nodeTypes}
        zoomOnDoubleClick={false}
        deleteKeyCode={null}
        fitView
        fitViewOptions={{ padding: 0.3 }}
        proOptions={{ hideAttribution: true }}
        style={{ background: "var(--bg-primary)" }}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#1e1e3a" />
        <Controls
          style={{ background: "#1a1a2e", border: "1px solid #333", borderRadius: "8px" }}
        />
        <MiniMap
          nodeColor={(n) => NODE_COLORS[(n.data as Record<string, string>)?.nodeType] || "#666"}
          style={{ background: "#1a1a2e", border: "1px solid #333", borderRadius: "8px" }}
          maskColor="rgba(0,0,0,0.7)"
        />
      </ReactFlow>
    </div>
  );
}
