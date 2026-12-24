"use client";

import React from "react";
import type { BramingModel, ModelCatalog } from "../api";

export function resolveRememberedModel(catalog: ModelCatalog | null, remembered: string) {
  if (!catalog) return "";
  return catalog.models.some((model) => model.value === remembered) ? remembered : catalog.default_model;
}

export function modelLabel(models: BramingModel[], value: string) {
  return models.find((model) => model.value === value)?.label || value || "서버 기본 모델";
}

interface Props {
  catalog: ModelCatalog | null;
  value: string;
  disabled: boolean;
  error: string | null;
  onChange: (value: string) => void;
  onRetry: () => void;
  onDismissError: () => void;
}

export default function ModelPicker({ catalog, value, disabled, error, onChange, onRetry, onDismissError }: Props) {
  const providers = new Map<string, BramingModel[]>();
  for (const model of catalog?.models ?? []) {
    const group = providers.get(model.provider);
    if (group) group.push(model);
    else providers.set(model.provider, [model]);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0, maxWidth: "100%" }}>
      <label style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--text-primary)", fontSize: 13 }}>
        <span style={{ whiteSpace: "nowrap" }}>생성 모델</span>
        <select
          aria-label="생성 모델"
          value={value}
          disabled={disabled || !catalog?.models.length}
          onChange={(event) => onChange(event.target.value)}
          style={{ minHeight: 44, minWidth: 0, maxWidth: "100%", padding: "0 8px", border: "1px solid var(--border)", borderRadius: 6, background: "var(--bg-primary)", color: "var(--text-primary)" }}
        >
          {!catalog?.models.some((model) => model.value === value) && (
            <option value={value}>{modelLabel([], value)}</option>
          )}
          {[...providers].map(([provider, models]) => (
            <optgroup key={provider} label={provider}>
              {models.map((model) => <option key={model.value} value={model.value}>{model.label}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      {error !== null && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", fontSize: 12 }}>
          {error && <span role="alert" style={{ color: "var(--text-primary)" }}>모델 목록을 불러오지 못했습니다 · {error}</span>}
          <button className="braming-button" type="button" onClick={onRetry}>다시 시도</button>
          {error && <button className="braming-button" type="button" aria-label="모델 목록 오류 닫기" onClick={onDismissError}>닫기</button>}
        </div>
      )}
    </div>
  );
}
