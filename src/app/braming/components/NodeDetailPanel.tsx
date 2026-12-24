"use client";
import React, { useState, useRef, useEffect } from "react";
import { editKey, saveDecision } from "./BramingNode";

export interface NodeData {
  id: string;
  label: string;
  content: string;
  nodeType: string;
  agentRole: string | null;
  cost: number;
  createdAt: string;
  metadata?: { model?: string; history?: unknown[]; generated_from?: string };
}

export type Regeneration = "node" | "children";

interface Props {
  node: NodeData | null;
  loading: boolean;
  descendantCount: number;
  inlineEditing: boolean;
  subtreeEditing: boolean;
  generatedModel?: string;
  hasIdeas?: boolean;
  onGenerateIdeas: (nodeId: string) => void;
  onGenerateAdditionalIdeas?: (nodeId: string, count: number, instruction: string) => Promise<number | false>;
  onGenerateCounter: (nodeId: string) => void;
  onExpandNode: (nodeId: string) => void;
  onEditingChange: (nodeId: string | null) => void;
  onDelete: (nodeId: string) => void;
  onRegenerate: (nodeId: string, mode: Regeneration, instruction: string) => Promise<boolean>;
  onUpdateContent?: (nodeId: string, label: string, content: string) => Promise<boolean>;
  onAddChild?: (parentId: string, nodeType: "perspective" | "idea" | "expansion" | "counter", label: string, content: string) => Promise<boolean>;
  addingChild?: boolean;
  manualAddRequest?: number;
}

const TYPE_LABEL: Record<string, string> = {
  topic: "🎯 주제", perspective: "🧠 관점", idea: "💡 아이디어",
  counter: "🔥 반박", expansion: "🔄 확장", synthesis: "⭐ 종합", ceo_pick: "👑 CEO 선택",
};

export default function NodeDetailPanel({
  node, loading, descendantCount, inlineEditing, subtreeEditing, generatedModel,
  hasIdeas = false, onGenerateIdeas, onGenerateAdditionalIdeas, onGenerateCounter, onExpandNode, onEditingChange, onDelete, onRegenerate, onUpdateContent, onAddChild, addingChild = false, manualAddRequest = 0,
}: Props) {
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editLabel, setEditLabel] = useState("");
  const [editContent, setEditContent] = useState("");
  const [regeneration, setRegeneration] = useState<Regeneration | null>(null);
  const [instruction, setInstruction] = useState("");
  const [addingIdeas, setAddingIdeas] = useState(false);
  const [ideaCount, setIdeaCount] = useState(3);
  const [ideaInstruction, setIdeaInstruction] = useState("");
  const [ideaSuccess, setIdeaSuccess] = useState("");
  const [adding, setAdding] = useState(false);
  const [addLabel, setAddLabel] = useState("");
  const [addContent, setAddContent] = useState("");
  const [addType, setAddType] = useState<"expansion" | "counter">("expansion");
  const [addError, setAddError] = useState("");
  const handledAddRequest = useRef(manualAddRequest);
  useEffect(() => {
    if (manualAddRequest !== handledAddRequest.current) {
      handledAddRequest.current = manualAddRequest;
      if (node && node.nodeType !== "synthesis") { setAdding(true); setAddLabel(""); setAddContent(""); setAddError(""); }
    }
  }, [manualAddRequest, node]);

  if (!node) {
    return (
      <div style={{ padding: 16, borderTop: "1px solid var(--border)", textAlign: "center", color: "var(--text-secondary)", fontSize: "14px", background: "var(--bg-card)" }}>
        노드를 클릭하면 상세 내용이 표시됩니다
      </div>
    );
  }

  const closeEdit = () => { setEditing(false); setError(false); onEditingChange(null); };

  const handleSave = async () => {
    if (!onUpdateContent || loading || savingRef.current) return;
    const decision = saveDecision(editLabel, editContent, node.label, node.content);
    if (decision === "invalid") return;
    if (decision === "unchanged") { closeEdit(); return; }
    savingRef.current = true;
    setSaving(true);
    setError(false);
    try {
      if (await onUpdateContent(node.id, editLabel.trim(), editContent.trim())) closeEdit();
      else setError(true);
    } catch { setError(true); }
    finally { savingRef.current = false; setSaving(false); }
  };

  const handleCancel = () => {
    if (savingRef.current) return;
    setEditLabel(node.label);
    setEditContent(node.content);
    closeEdit();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    const action = editKey(e.key, e.ctrlKey, e.metaKey, e.nativeEvent.isComposing);
    if (action === "cancel") { e.preventDefault(); handleCancel(); }
    if (action === "save") { e.preventDefault(); void handleSave(); }
  };

  const actionsDisabled = loading || editing || inlineEditing;
  const allowedTypes = node.nodeType === "topic" ? ["perspective"] as const
    : node.nodeType === "perspective" ? ["idea"] as const
    : ["idea", "counter", "expansion"].includes(node.nodeType) ? ["expansion", "counter"] as const : [];
  const startAdd = () => {
    if (!onAddChild || !allowedTypes.length) return;
    setAdding(true); setAddLabel(""); setAddContent(""); setAddError("");
    if (allowedTypes.length === 1) setAddType(allowedTypes[0] as "expansion" | "counter");
  };
  const submitAdd = async () => {
    if (!onAddChild || !addLabel.trim() || addingChild || loading) return;
    setAddError("");
    try {
      if (await onAddChild(node.id, allowedTypes.length === 1 ? allowedTypes[0] : addType, addLabel.trim(), addContent.trim())) setAdding(false);
      else setAddError("상자를 추가하지 못했습니다.");
    } catch (cause) { setAddError(cause instanceof Error ? cause.message : "상자를 추가하지 못했습니다."); }
  };
  const addKeyDown = (event: React.KeyboardEvent) => {
    event.stopPropagation();
    const action = editKey(event.key, event.ctrlKey, event.metaKey, event.nativeEvent.isComposing);
    if (action === "cancel" && !addingChild) { event.preventDefault(); setAdding(false); setAddError(""); }
    if (action === "save") { event.preventDefault(); void submitAdd(); }
  };
  const subtreeActionsDisabled = actionsDisabled || subtreeEditing;
  const showRegeneration = (mode: Regeneration) => {
    setInstruction("");
    setRegeneration(mode);
  };
  const runRegeneration = async () => {
    if (!regeneration || (regeneration === "children" ? subtreeActionsDisabled : actionsDisabled)) return;
    if (await onRegenerate(node.id, regeneration, instruction.trim())) setRegeneration(null);
  };
  const runAdditionalIdeas = async () => {
    if (!onGenerateAdditionalIdeas || loading) return;
    const added = await onGenerateAdditionalIdeas(node.id, ideaCount, ideaInstruction.trim());
    if (added === false) return;
    setIdeaSuccess(`${added}개를 추가했습니다`);
    setAddingIdeas(false);
    setIdeaInstruction("");
  };

  return (
    <section aria-label="상자 상세" className="braming-detail" style={{ borderTop: "1px solid var(--border)", background: "var(--bg-card)", overflow: "auto", padding: "12px 16px", minHeight: 0 }}>
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px", overflowWrap: "anywhere" }}>
        <span style={{ fontSize: "13px", fontWeight: 700, color: "var(--text-primary)" }}>{TYPE_LABEL[node.nodeType] || node.nodeType}</span>
        {!editing && (
          <span style={{ fontSize: "12px", color: "var(--text-secondary)" }}>— {node.label}</span>
        )}
        {node.agentRole && <span style={{ fontSize: "11px", padding: "2px 6px", borderRadius: "4px", background: "rgba(99,102,241,0.15)", color: "var(--accent)" }}>{node.agentRole}</span>}
        {node.metadata?.generated_from === "manual" && <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>직접 작성</span>}
        {!editing && onUpdateContent && (
          <button
            className="braming-button"
            aria-label="상자 내용 수정"
            disabled={loading || inlineEditing}
            onClick={() => { setEditLabel(node.label); setEditContent(node.content); setError(false); setEditing(true); onEditingChange(node.id); }}
          >
            ✏️ 수정
          </button>
        )}
      </div>
      {generatedModel && <p style={{ fontSize: 12, color: "var(--text-secondary)", overflowWrap: "anywhere", marginBottom: 8 }}>생성 모델 · {generatedModel}</p>}

      {editing ? (
        <div onKeyDown={handleKeyDown}>
          <input className="aads-focus-border"
            aria-label="제목"
            value={editLabel}
            onChange={(e) => setEditLabel(e.target.value)}
            placeholder="제목"
            autoFocus
            style={{
              width: "100%", padding: "8px 10px", borderRadius: "6px",
              border: "1px solid var(--border)", background: "var(--bg, #0f0f23)",
              color: "var(--text-primary)", fontSize: "13px", fontWeight: 600,
              outline: "none", marginBottom: "8px", boxSizing: "border-box",
            }}
          />
          <textarea className="aads-focus-border"
            aria-label="내용"
            value={editContent}
            onChange={(e) => setEditContent(e.target.value)}
            placeholder="내용"
            style={{
              width: "100%", height: "100px", padding: "8px 10px", borderRadius: "6px",
              border: "1px solid var(--border)", background: "var(--bg, #0f0f23)",
              color: "var(--text-primary)", fontSize: "13px", lineHeight: "1.5",
              outline: "none", resize: "vertical", boxSizing: "border-box",
              fontFamily: "inherit",
            }}
          />
          {error && <div role="alert">저장하지 못했습니다. 다시 시도해 주세요.</div>}
          <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
            <button
              className="braming-button"
              onClick={handleSave}
              disabled={loading || saving || !editLabel.trim()}
              style={{ padding: "6px 14px", borderRadius: "6px", border: "none", background: "var(--accent, #6366f1)", color: "#fff", fontWeight: 600, fontSize: "12px", cursor: "pointer" }}
            >
              저장 (Ctrl+Enter)
            </button>
            <button
              className="braming-button"
              onClick={handleCancel}
              disabled={saving}
              style={{ padding: "6px 14px", borderRadius: "6px", border: "1px solid var(--border)", background: "transparent", color: "var(--text-secondary)", fontSize: "12px", cursor: "pointer" }}
            >
              취소 (Esc)
            </button>
          </div>
        </div>
      ) : (
        <>
          <div style={{ fontSize: "13px", color: "var(--text-primary)", lineHeight: "1.6", whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: "8em", overflow: "auto" }}>{node.content}</div>
          <div style={{ fontSize: "11px", color: "var(--text-secondary)", marginTop: "8px", display: "flex", gap: "16px" }}>
            <span>비용: ${node.cost?.toFixed(4) || "0"}</span>
            <span>{node.createdAt ? new Date(node.createdAt).toLocaleTimeString("ko-KR") : ""}</span>
          </div>
        </>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px", marginTop: 8 }}>
        {!editing && allowedTypes.length > 0 && onAddChild && <button className="braming-button" onClick={startAdd} disabled={actionsDisabled || addingChild}>+ 하위 상자 직접 추가</button>}
        {!editing && node.nodeType === "perspective" && (
          hasIdeas && onGenerateAdditionalIdeas ? (
            <button className="braming-button" onClick={() => { setAddingIdeas(true); setIdeaSuccess(""); }} disabled={loading}>💡 아이디어 추가 생성</button>
          ) : <button className="braming-button" onClick={() => onGenerateIdeas(node.id)} disabled={loading}>💡 아이디어 생성</button>
        )}
        {!editing && (node.nodeType === "idea" || node.nodeType === "expansion") && (
          <button className="braming-button" onClick={() => onGenerateCounter(node.id)} disabled={loading}>🔥 반박</button>
        )}
        {!editing && (node.nodeType === "idea" || node.nodeType === "expansion" || node.nodeType === "counter") && (
          <button className="braming-button" onClick={() => onExpandNode(node.id)} disabled={loading}>🔄 확장</button>
        )}
        {node.nodeType !== "topic" && (
          <button className="braming-button" onClick={() => showRegeneration("node")} disabled={actionsDisabled}>이 상자 다시 생성</button>
        )}
        {node.nodeType !== "synthesis" && (
          <button className="braming-button" onClick={() => showRegeneration("children")} disabled={subtreeActionsDisabled}>하위 상자 다시 생성</button>
        )}
        {node.nodeType !== "topic" && (
          <button className="braming-button" style={{ color: "var(--danger)" }} onClick={() => onDelete(node.id)} disabled={subtreeActionsDisabled}>삭제</button>
        )}
      </div>
      {addingIdeas && (
        <form onSubmit={(event) => { event.preventDefault(); void runAdditionalIdeas(); }} style={{ display: "grid", gap: 8, marginTop: 8 }}>
          <p style={{ fontSize: 13, color: "var(--text-primary)", margin: 0 }}>기존 아이디어는 그대로 두고 새로 추가합니다</p>
          <label style={{ display: "grid", gap: 4, fontSize: 13, color: "var(--text-primary)" }}>
            추가 개수
            <select className="braming-field" aria-label="추가 개수" value={ideaCount} onChange={(event) => setIdeaCount(Number(event.target.value))}>
              {[1, 2, 3, 4, 5].map((count) => <option key={count} value={count}>{count}개</option>)}
            </select>
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 13, color: "var(--text-primary)" }}>
            추가 지시(선택)
            <textarea className="braming-field aads-focus-border" aria-label="추가 지시(선택)" value={ideaInstruction} onChange={(event) => setIdeaInstruction(event.target.value)} placeholder="자동차 엔진이 아니라 주식 파동 분석 엔진입니다" />
          </label>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="braming-button" type="submit" disabled={loading}>실행</button>
            <button className="braming-button" type="button" onClick={() => setAddingIdeas(false)} disabled={loading}>취소</button>
          </div>
        </form>
      )}
      {ideaSuccess && <p role="status" style={{ fontSize: 13, color: "var(--text-primary)", margin: "8px 0 0" }}>{ideaSuccess}</p>}
      {adding && (
        <form onSubmit={(event) => { event.preventDefault(); void submitAdd(); }} onKeyDown={addKeyDown} style={{ display: "grid", gap: 8, marginTop: 8 }}>
          <input className="braming-field aads-focus-border" aria-label="제목" placeholder="제목" value={addLabel} onChange={(event) => setAddLabel(event.target.value)} autoFocus />
          <textarea className="braming-field aads-focus-border" aria-label="내용(선택)" placeholder="내용(선택)" value={addContent} onChange={(event) => setAddContent(event.target.value)} />
          {allowedTypes.length === 1 ? <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>{allowedTypes[0] === "perspective" ? "관점" : "아이디어"}</div> : (
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>유형<select className="braming-field" aria-label="유형" value={addType} onChange={(event) => setAddType(event.target.value as "expansion" | "counter")}><option value="expansion">확장</option><option value="counter">반박</option></select></label>
          )}
          {addError && <div role="alert">{addError}</div>}
          <div style={{ display: "flex", gap: 8 }}><button className="braming-button" type="submit" disabled={!addLabel.trim() || addingChild || loading}>추가</button><button className="braming-button" type="button" onClick={() => setAdding(false)} disabled={addingChild}>취소</button></div>
        </form>
      )}
      {regeneration && (
        <form onSubmit={(event) => { event.preventDefault(); void runRegeneration(); }} style={{ display: "grid", gap: 8, marginTop: 8 }}>
          {regeneration === "children" && (
            <p style={{ fontSize: 13, color: "var(--text-primary)" }}>이 상자 아래의 상자 {descendantCount}개가 교체됩니다.</p>
          )}
          <label style={{ display: "grid", gap: 4, fontSize: 13, color: "var(--text-primary)" }}>
            추가 지시(선택)
            <textarea className="braming-field aads-focus-border" aria-label="추가 지시(선택)" value={instruction} onChange={(event) => setInstruction(event.target.value)} placeholder="자동차 엔진이 아니라 주식 파동 분석 엔진입니다" autoFocus />
          </label>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="braming-button" type="submit" disabled={regeneration === "children" ? subtreeActionsDisabled : actionsDisabled}>실행</button>
            <button className="braming-button" type="button" onClick={() => setRegeneration(null)} disabled={loading}>취소</button>
          </div>
        </form>
      )}
    </section>
  );
}
