"use client";

import { useCallback, useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from "react";

import { api } from "@/lib/api";
import { agyDisplayName, agyFamilyId, groupAgyModels } from "@/lib/agyModelDisplay";
import {
  chatModelProviderLabel, groupChatModelsByProvider, isNewChatModel, orderChatModels,
} from "@/lib/chatModelOrder";
import ModelLatestToggle, { useModelLatestPreference } from "@/components/ModelLatestToggle";
import {
  buildChatModelEditSession, buildChatModelPreferencePayload, isModelBlocked, moveChatModelRows,
  setChatModelInMyList, toggleChatModelHidden, type ChatModelConfigRow, type LlmRegistryModel,
} from "@/lib/modelAvailability";
import ModelUnavailableBadge from "./ModelUnavailableBadge";

const buttonClass = "min-h-11 min-w-11 rounded-md px-3 text-xs font-medium disabled:opacity-40";
const buttonStyle = { background: "var(--bg-primary)", color: "var(--text-primary)", border: "1px solid var(--border)" };
const secondaryText = { color: "var(--text-secondary)" };
const noHiddenKeys: ReadonlySet<string> = new Set();

const modelFamilyKey = (row: ChatModelConfigRow) =>
  row.provider === "antigravity"
    ? `antigravity:${agyFamilyId(row.provider, row.model_id) || row.model_id}`
    : row.preference_key;

interface ChatModelOrderRowProps {
  item: ChatModelConfigRow;
  isNew?: boolean;
  handle?: ReactNode;
  children?: ReactNode;
  dropProps?: HTMLAttributes<HTMLLIElement>;
}

export function ChatModelOrderRow({ item, isNew, handle, children, dropProps }: ChatModelOrderRowProps) {
  const blocked = isModelBlocked(item);
  return (
    <li {...dropProps} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2"
      style={{ background: "var(--bg-hover)", borderColor: "var(--border)", opacity: blocked ? 0.6 : 1, ...dropProps?.style }}>
      {handle}
      <div className="min-w-0 flex-[1_1_160px]">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="break-all text-sm font-semibold" style={blocked ? secondaryText : { color: "var(--text-primary)" }}>
            {item.display_name}
          </span>
          {isNew && <span className="rounded px-1.5 py-0.5 text-xs font-bold" style={{ color: "var(--accent)", background: "var(--bg-primary)" }}>NEW</span>}
          <ModelUnavailableBadge model={item} />
        </div>
        <p className="break-all text-xs" style={secondaryText}>
          {item.preference_key === "mixture" ? "항상 상단에 표시" : `${modelFamilyKey(item)} · ${item.cost_label}`}
        </p>
      </div>
      {children && <div className="flex flex-wrap items-center gap-1.5">{children}</div>}
    </li>
  );
}

function ModelGroup({ label, count, open, children }: {
  label: string;
  count: number;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={open} className="rounded-lg border" style={{ borderColor: "var(--border)" }}>
      <summary className="min-h-11 cursor-pointer px-3 py-3 text-sm font-semibold">
        {label} <span className="ml-1 text-xs font-normal" style={secondaryText}>{count}개</span>
      </summary>
      <ul className="space-y-1.5 px-2 pb-2">{children}</ul>
    </details>
  );
}

export default function ChatModelOrderPanel() {
  const [showPrevious, setShowPrevious] = useModelLatestPreference();
  const currentModels = useRef<string[] | null>(null);
  const requestInFlight = useRef(false);
  const draftVersion = useRef(0);
  const [latestHiddenKeys, setLatestHiddenKeys] = useState<ReadonlySet<string>>(new Set());
  const [chatRegistryModels, setChatRegistryModels] = useState<LlmRegistryModel[]>([]);
  const [chatModelConfigs, setChatModelConfigs] = useState<ChatModelConfigRow[]>([]);
  const [modelQuery, setModelQuery] = useState("");
  const [draggedKey, setDraggedKey] = useState<string | null>(null);
  const [dropKey, setDropKey] = useState<string | null>(null);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const preservedKeys = showPrevious ? noHiddenKeys : latestHiddenKeys;

  const load = useCallback(async () => {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    const requestedDraftVersion = draftVersion.current;
    setLoading(true);
    try {
      const [preferencesRes, modelsRes, routingRes] = await Promise.allSettled([
        api.getChatModelPreferences(),
        api.getLlmModels({ active_only: true, include_unavailable: true }),
        api.getModelRoutingPreferences(),
      ]);
      if (modelsRes.status !== "fulfilled" || !Array.isArray(modelsRes.value.models)
        || preferencesRes.status !== "fulfilled" || !Array.isArray(preferencesRes.value.preferences)) {
        setMsg("채팅 모델 설정을 불러오지 못했습니다.");
        return;
      }

      if (routingRes.status === "rejected" && currentModels.current !== null) {
        setMsg("기본 모델 설정을 새로고침하지 못했습니다.");
        return;
      }
      if (draftVersion.current !== requestedDraftVersion) return;

      const routing = routingRes.status === "fulfilled" ? routingRes.value : undefined;
      const defaults = (routing?.preferences || []).filter((row: { is_default?: boolean }) => row.is_default);
      const autoDefault = routing?.auto_routing?.default_model;
      const selectedModels = [...defaults, ...(autoDefault ? [autoDefault] : [])].map(
        (row: { provider?: string; model_id: string }) => row.provider ? `${row.provider}:${row.model_id}` : row.model_id,
      );
      const activeModels: LlmRegistryModel[] = modelsRes.value.models;
      const session = buildChatModelEditSession(activeModels, preferencesRes.value.preferences, selectedModels);
      setChatRegistryModels(activeModels);
      currentModels.current = selectedModels;
      setChatModelConfigs(session.rows);
      setLatestHiddenKeys(session.hiddenKeys);
      setMsg(routingRes.status === "rejected" ? "기본 모델 설정을 불러오지 못했습니다." : "");
    } catch {
      setMsg("채팅 모델 설정을 불러오지 못했습니다.");
    } finally {
      requestInFlight.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const editRows = (update: (rows: ChatModelConfigRow[]) => ChatModelConfigRow[]) => {
    if (savingPrefs) return;
    draftVersion.current++;
    setChatModelConfigs(update);
  };

  const moveChatModel = (source: string, target: string) => editRows((rows) => {
    const { mine } = orderChatModels(rows.filter((row) => !preservedKeys.has(row.preference_key)), (row) => row);
    const representatives = groupAgyModels(mine, (row) => ({ provider: row.provider, modelId: row.model_id }));
    const ordered = moveChatModelRows(representatives, source, target);
    if (ordered === representatives) return rows;
    const orders = new Map(ordered.map((row) => [modelFamilyKey(row), row.display_order]));
    const movedRows = new Set(mine);
    return rows.map((row) => movedRows.has(row)
      ? { ...row, display_order: orders.get(modelFamilyKey(row)) ?? row.display_order }
      : row);
  });

  const clearDrag = () => {
    setDraggedKey(null);
    setDropKey(null);
  };

  const saveChatModelPreferences = async () => {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    setSavingPrefs(true);
    try {
      const payload = buildChatModelPreferencePayload(chatModelConfigs, preservedKeys);
      const res = await api.updateChatModelPreferences(payload);
      const preferences = Array.isArray(res.preferences) ? res.preferences : payload;
      const session = buildChatModelEditSession(chatRegistryModels, preferences, currentModels.current ?? []);
      setChatModelConfigs(session.rows);
      setLatestHiddenKeys(session.hiddenKeys);
      setMsg("채팅 모델 노출 설정을 저장했습니다.");
    } catch {
      setMsg("채팅 모델 노출 설정을 저장하지 못했습니다.");
    } finally {
      requestInFlight.current = false;
      setSavingPrefs(false);
    }
  };

  if (loading && chatModelConfigs.length === 0) {
    return <p className="text-xs" style={secondaryText}>채팅 모델 설정을 불러오는 중입니다.</p>;
  }
  if (chatModelConfigs.length === 0 && msg) {
    return <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
      {msg}
      <button type="button" className={buttonClass} style={buttonStyle} onClick={() => void load()}>다시 시도</button>
    </div>;
  }

  const visibleConfigs = chatModelConfigs.filter((row) => !preservedKeys.has(row.preference_key));
  const ordered = orderChatModels(visibleConfigs, (row) => row);
  const eligible = (row: ChatModelConfigRow) => !row.is_hidden && !isModelBlocked(row);
  const grouped = groupAgyModels([
    ...ordered.automatic, ...ordered.mine,
    ...ordered.others.filter(eligible), ...ordered.others.filter((row) => !eligible(row)),
  ], (row) => ({
    provider: row.provider, modelId: row.model_id,
  })).map((row) => ({
    ...row, display_name: agyDisplayName(row.provider, row.model_id, row.display_name),
  }));
  const { automatic, mine, others } = orderChatModels(grouped, (row) => row);
  const query = modelQuery.trim().toLowerCase();
  const matches = (item: ChatModelConfigRow) =>
    `${item.display_name} ${chatModelProviderLabel(item.provider)} ${item.preference_key}`.toLowerCase().includes(query);
  const hidden = others.filter((item) => item.is_hidden);
  const visible = others.filter((item) => !item.is_hidden && matches(item));
  const now = Date.now();
  const newlyEnabled = visible.filter((item) => !isModelBlocked(item) && isNewChatModel(item, now));
  const newModels = new Set(newlyEnabled);
  const providers = groupChatModelsByProvider(visible.filter((item) => !newModels.has(item)));
  const hiddenMatches = hidden.filter(matches);
  const mineMatches = mine.filter(matches);

  const toggleHidden = (key: string) => editRows((rows) => {
    const selected = rows.find((row) => row.preference_key === key);
    if (!selected) return rows;
    return rows.reduce((draft, row) =>
      modelFamilyKey(row) === modelFamilyKey(selected) && row.is_hidden === selected.is_hidden
        ? toggleChatModelHidden(draft, row.preference_key) : draft, rows);
  });
  const setMembership = (key: string, value: boolean) => editRows((rows) => {
    const selected = rows.find((row) => row.preference_key === key);
    if (!selected) return rows;
    return rows.reduce((draft, row) => modelFamilyKey(row) === modelFamilyKey(selected)
      ? setChatModelInMyList(draft, row.preference_key, value, preservedKeys) : draft, rows);
  });

  const catalogRow = (item: ChatModelConfigRow) => (
    <ChatModelOrderRow key={item.preference_key} item={item} isNew={newModels.has(item)}>
      {!isModelBlocked(item) && <>
        <button type="button" className={buttonClass} style={buttonStyle}
          aria-label={`${item.display_name} 내 목록에 추가`}
          onClick={() => setMembership(item.preference_key, true)}>내 목록에 추가</button>
        <button type="button" className={buttonClass} style={buttonStyle}
          aria-label={`${item.display_name} 숨김`}
          onClick={() => toggleHidden(item.preference_key)}>숨김</button>
      </>}
    </ChatModelOrderRow>
  );

  return (
    <fieldset disabled={savingPrefs} className="min-w-0 space-y-5">
      <div className="space-y-2">
        <ModelLatestToggle showPrevious={showPrevious} hiddenCount={preservedKeys.size}
          onChange={setShowPrevious} />
        <p className="text-xs" style={secondaryText}>채팅 모델 목록에도 같은 설정이 적용됩니다.</p>
        <div className="flex flex-wrap items-center gap-2">
          <input type="search" value={modelQuery} onChange={(e) => setModelQuery(e.target.value)}
            aria-label="모델 검색" placeholder="모델 검색 (이름 · 회사 · 키)"
            className="min-h-11 min-w-0 flex-[1_1_200px] rounded-md px-3 text-sm" style={buttonStyle} />
          <button type="button" className={buttonClass} style={buttonStyle} disabled={loading}
            onClick={() => void load()}>새로고침</button>
          <button type="button" disabled={loading} onClick={() => void saveChatModelPreferences()}
            className="min-h-11 rounded-lg px-4 text-sm font-semibold disabled:opacity-60"
            style={{ background: "var(--accent)", color: "#fff" }}>
            {savingPrefs ? "저장 중..." : "채팅 모델 설정 저장"}
          </button>
        </div>
        {loading && <p role="status" className="text-xs" style={secondaryText}>새로고침 중</p>}
        {msg && <p role="status" className="text-xs" style={secondaryText}>{msg}</p>}
      </div>

      <ul className="space-y-1.5">
        {automatic.map((item) => <ChatModelOrderRow key={item.preference_key} item={item} />)}
      </ul>

      <section aria-labelledby="chat-model-my-list" className="space-y-2">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <h3 id="chat-model-my-list" className="text-sm font-bold">내 목록</h3>
          <span className="text-xs" style={secondaryText}>{mine.length}개</span>
        </div>
        <p className="text-xs" style={secondaryText}>
          자주 쓰는 모델을 추가하고, 끌거나 ▲▼ 버튼을 눌러 순서를 바꿀 수 있습니다.
        </p>
        {mineMatches.length === 0 && <p className="text-xs" style={secondaryText}>
          {query ? "검색에 맞는 내 목록 모델이 없습니다." : "내 목록에 추가한 모델이 없습니다."}
        </p>}
        <ul className="space-y-1.5">
          {mineMatches.map((item) => {
            const key = item.preference_key;
            const index = mine.indexOf(item);
            const previous = mine[index - 1];
            const next = mine[index + 1];
            return (
              <ChatModelOrderRow key={key} item={item} dropProps={{
                onDragOver: (event) => {
                  if (!draggedKey || draggedKey === key || savingPrefs) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  setDropKey(key);
                },
                onDragLeave: (event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropKey(null);
                },
                onDrop: (event) => {
                  if (!draggedKey) return;
                  event.preventDefault();
                  moveChatModel(draggedKey, key);
                  clearDrag();
                },
                style: dropKey === key ? { outline: "2px solid var(--accent)", outlineOffset: "-2px" } : undefined,
              }} handle={
                <span aria-hidden="true" title="끌어서 순서 변경"
                  className="grid h-11 w-11 shrink-0 cursor-grab place-items-center rounded-md text-base active:cursor-grabbing"
                  style={buttonStyle} draggable={!savingPrefs}
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", key);
                    setDraggedKey(key);
                  }}
                  onDragEnd={clearDrag}>⠿</span>
              }>
                <button type="button" className={buttonClass} style={buttonStyle} disabled={!previous}
                  aria-label={`${item.display_name} 위로 이동`}
                  onClick={() => previous && moveChatModel(key, previous.preference_key)}>▲</button>
                <button type="button" className={buttonClass} style={buttonStyle} disabled={!next}
                  aria-label={`${item.display_name} 아래로 이동`}
                  onClick={() => next && moveChatModel(key, next.preference_key)}>▼</button>
                <button type="button" className={buttonClass} style={buttonStyle}
                  aria-label={`${item.display_name} 내 목록에서 제거`}
                  onClick={() => setMembership(key, false)}>내 목록에서 제거</button>
                <button type="button" className={buttonClass} style={buttonStyle}
                  aria-label={`${item.display_name} 숨김`}
                  onClick={() => toggleHidden(key)}>숨김</button>
              </ChatModelOrderRow>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="chat-model-catalog" className="space-y-2">
        <h3 id="chat-model-catalog" className="text-sm font-bold">전체 모델</h3>
        {newlyEnabled.length > 0 && <ModelGroup label="새로 켜진 모델" count={newlyEnabled.length} open>
          {newlyEnabled.map(catalogRow)}
        </ModelGroup>}
        {providers.map(([provider, items]) => (
          <ModelGroup key={`${provider}:${Boolean(query)}`} label={chatModelProviderLabel(provider)} count={items.length} open={Boolean(query)}>
            {items.map(catalogRow)}
          </ModelGroup>
        ))}
        {visible.length === 0 && <p className="text-xs" style={secondaryText}>
          {query ? "검색에 맞는 전체 모델이 없습니다." : "전체 모델에 표시할 항목이 없습니다."}
        </p>}
        {hidden.length > 0 && (!query || hiddenMatches.length > 0) && (
          <ModelGroup key={`hidden:${Boolean(query)}`} label="숨긴 모델" count={hidden.length} open={Boolean(query)}>
            {hiddenMatches.map((item) => (
              <ChatModelOrderRow key={item.preference_key} item={item} isNew={isNewChatModel(item, now)}>
                <button type="button" className={buttonClass} style={buttonStyle}
                  aria-label={`${item.display_name} 숨김 해제`}
                  onClick={() => toggleHidden(item.preference_key)}>숨김 해제</button>
              </ChatModelOrderRow>
            ))}
          </ModelGroup>
        )}
      </section>
    </fieldset>
  );
}
