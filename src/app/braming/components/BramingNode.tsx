"use client";
import { memo, useRef, useState } from "react";
import { Handle, NodeToolbar, Position, type NodeProps } from "@xyflow/react";

const TYPE_STYLES: Record<string, { bg: string; border: string; icon: string }> = {
  topic:       { bg: "#7c3aed", border: "#a78bfa", icon: "🎯" },
  perspective: { bg: "#2563eb", border: "#60a5fa", icon: "🧠" },
  idea:        { bg: "#16a34a", border: "#4ade80", icon: "💡" },
  counter:     { bg: "#dc2626", border: "#f87171", icon: "🔥" },
  expansion:   { bg: "#ea580c", border: "#fb923c", icon: "🔄" },
  synthesis:   { bg: "#ca8a04", border: "#facc15", icon: "⭐" },
  ceo_pick:    { bg: "#7c3aed", border: "#facc15", icon: "👑" },
};

export function saveDecision(label: string, content: string, originalLabel: string, originalContent: string) {
  if (!label.trim()) return "invalid";
  return label.trim() === originalLabel && content.trim() === originalContent ? "unchanged" : "save";
}

export function editKey(key: string, ctrl: boolean, meta: boolean, composing: boolean) {
  if (composing) return null;
  if (key === "Escape") return "cancel";
  if (key === "Enter" && (ctrl || meta)) return "save";
  return null;
}

export function updateSelectedNode<T extends { id: string; label: string; content: string }>(node: T | null, id: string, label: string, content: string): T | null {
  return node?.id === id ? { ...node, label, content } : node;
}

export function BramingNodeComponent({ data, selected }: NodeProps) {
  const nodeType = (data.nodeType as string) || "idea";
  const style = TYPE_STYLES[nodeType] || TYPE_STYLES.idea;
  const isCeoPick = nodeType === "ceo_pick";
  const isTopic = nodeType === "topic";
  const childCount = (data.childCount as number) || 0;
  const collapsed = data.collapsed as boolean;
  const onToggleCollapse = data.onToggleCollapse as ((nodeId: string) => void) | undefined;
  const nodeId = data.nodeId as string;

  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState("");
  const [content, setContent] = useState("");
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const doubleClickStartedOnButton = useRef(false);
  const onUpdate = data.onUpdateContent as (id: string, label: string, content: string) => Promise<boolean>;
  const onEditing = data.onEditing as (id: string | null) => void;
  const onDelete = data.onDelete as ((id: string) => void) | undefined;
  const loading = Boolean(data.loading);
  const editDisabled = loading || Boolean(data.panelEditing);
  const originalLabel = String(data.label || "");
  const originalContent = String(data.content || "");
  const startEdit = () => {
    if (editing || editDisabled) return;
    setLabel(originalLabel); setContent(originalContent); setError(false);
    setEditing(true); onEditing(nodeId);
  };
  const closeEdit = () => { setEditing(false); setError(false); onEditing(null); };
  const save = async () => {
    if (savingRef.current || loading) return;
    const decision = saveDecision(label, content, originalLabel, originalContent);
    if (decision === "invalid") return;
    if (decision === "unchanged") { closeEdit(); return; }
    savingRef.current = true; setSaving(true); setError(false);
    try {
      if (await onUpdate(nodeId, label.trim(), content.trim())) closeEdit();
      else setError(true);
    } catch { setError(true); }
    finally { savingRef.current = false; setSaving(false); }
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    const action = editKey(e.key, e.ctrlKey, e.metaKey, e.nativeEvent.isComposing);
    if (action === "cancel" && !savingRef.current) { e.preventDefault(); closeEdit(); }
    if (action === "save") { e.preventDefault(); void save(); }
  };

  return (
    <div
      onClickCapture={(e) => {
        if (e.detail === 1) doubleClickStartedOnButton.current = (e.target as Element).closest("button") !== null;
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (!doubleClickStartedOnButton.current && !(e.target as Element).closest("button")) startEdit();
        doubleClickStartedOnButton.current = false;
      }}
      style={{
        background: style.bg + "dd",
        border: "2px solid " + (selected ? "#fff" : style.border),
        borderRadius: isTopic && !editing ? "50%" : "12px",
        padding: isTopic ? "16px" : "10px 14px",
        minWidth: editing ? "320px" : isTopic ? "100px" : "160px",
        maxWidth: editing ? "320px" : "220px",
        boxSizing: "border-box",
        textAlign: "center",
        cursor: "pointer",
        boxShadow: isCeoPick
          ? "0 0 16px " + style.border + "88, 0 0 32px " + style.border + "44"
          : selected
          ? "0 0 12px rgba(255,255,255,0.3)"
          : "0 2px 8px rgba(0,0,0,0.3)",
        transition: "all 0.2s ease",
        position: "relative",
      }}
    >
      <Handle type="target" position={Position.Top} style={{ background: style.border, width: 8, height: 8 }} />
      {editing ? (
        <div className="nodrag nopan nowheel" onKeyDown={onKeyDown} onClick={(e) => e.stopPropagation()}>
          <input aria-label="제목" value={label} onChange={(e) => setLabel(e.target.value)} autoFocus style={{ width: "100%", boxSizing: "border-box", marginBottom: 8, padding: 8 }} />
          <textarea aria-label="내용" value={content} onChange={(e) => setContent(e.target.value)} style={{ width: "100%", boxSizing: "border-box", minHeight: 100, padding: 8 }} />
          {error && <div role="alert">저장하지 못했습니다. 다시 시도해 주세요.</div>}
          <div style={{ display: "flex", gap: 8 }}>
            <button aria-label="저장" disabled={!label.trim() || loading || saving} onClick={save} style={{ minWidth: 44, minHeight: 44 }}>저장</button>
            <button aria-label="취소" disabled={saving} onClick={closeEdit} style={{ minWidth: 44, minHeight: 44 }}>취소</button>
          </div>
        </div>
      ) : <>
      <div style={{ fontSize: isTopic ? "20px" : "14px", marginBottom: "2px" }}>{style.icon}</div>
      <div
        style={{
          fontSize: isTopic ? "14px" : "12px",
          fontWeight: 600,
          color: "#fff",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {data.label as string}
      </div>
      {typeof data.agentRole === "string" && data.agentRole !== "" && (
        <div style={{ fontSize: "10px", color: "rgba(255,255,255,0.6)", marginTop: "2px" }}>
          {data.agentRole}
        </div>
      )}
      </>}
      {selected && !editing && (
        <button className="braming-button nodrag nopan" aria-label="수정" disabled={editDisabled} onClick={(e) => { e.stopPropagation(); startEdit(); }} style={{ minWidth: 44, minHeight: 44, marginTop: 4 }}>수정</button>
      )}
      {selected && !isTopic && onDelete && (
        <NodeToolbar position={Position.Right} offset={4}>
          <button
            type="button"
            className="braming-button nodrag nopan"
            aria-label="상자 삭제"
            title="상자 삭제"
            disabled={loading || editing || Boolean(data.deleteDisabled)}
            onClick={(event) => { event.stopPropagation(); onDelete(nodeId); }}
            style={{ minWidth: 44, minHeight: 44 }}
          >
            <span aria-hidden="true">🗑</span>
          </button>
        </NodeToolbar>
      )}
      {selected && ["topic", "perspective", "idea", "counter", "expansion"].includes(nodeType) && Boolean(data.onAddChild) && (
        <NodeToolbar position={Position.Left} offset={4}>
          <button type="button" className="braming-button nodrag nopan" aria-label="하위 상자 직접 추가" title="하위 상자 직접 추가" disabled={loading || editing} onClick={(event) => { event.stopPropagation(); (data.onAddChild as (id: string) => void)(nodeId); }} style={{ minWidth: 44, minHeight: 44 }}>+</button>
        </NodeToolbar>
      )}
      <Handle type="source" position={Position.Bottom} style={{ background: style.border, width: 8, height: 8 }} />
      {childCount > 0 && onToggleCollapse && (
        <button
          className="nodrag nopan"
          onClick={(e) => {
            e.stopPropagation();
            onToggleCollapse(nodeId);
          }}
          style={{
            position: "absolute",
            bottom: "-22px",
            left: "50%",
            transform: "translateX(-50%)",
            width: "44px",
            height: "44px",
            borderRadius: "50%",
            border: "2px solid " + style.border,
            background: style.bg,
            color: "#fff",
            fontSize: "12px",
            lineHeight: "18px",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 10,
            padding: 0,
          }}
          title={collapsed ? `펼치기 (${childCount}개)` : `접기 (${childCount}개)`}
          aria-label={collapsed ? `하위 상자 ${childCount}개 펼치기` : `하위 상자 ${childCount}개 접기`}
        >
          {collapsed ? `+${childCount}` : "−"}
        </button>
      )}
    </div>
  );
}

export default memo(BramingNodeComponent);
