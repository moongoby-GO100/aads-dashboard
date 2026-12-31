"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  blockedProviders, managedKeysMessage, providers,
  type KeyChange, type KeyKind, type ManagedKey, type ManagedKeysClient, type Provider,
} from "@/lib/managedKeysContract";
import ManagedKeySessionGrantsPanel, {
  buttonStyle, ConfirmationForm, expiryInput, expiryKst, fieldStyle,
} from "./ManagedKeySessionGrantsPanel";

const kinds = { external_registered: "외부 발급", internal_generated: "내부 생성", protected_reference: "보호 참조" };
const statuses = { active: "활성", disabled: "중지", expired: "만료", revoked: "폐기" };
const actions = { enable: "활성화", disable: "중지", replace: "일반 교체", expiry: "만료일 변경", revoke: "폐기" };
const issuerNotice = "발급처에서도 별도로 폐기해야 합니다.";

function Registration({ onRegister, onCancel }: {
  onRegister: (form: FormData) => Promise<void>;
  onCancel: () => void;
}) {
  return (
    <ConfirmationForm label="등록 확인" onConfirm={onRegister} onCancel={onCancel}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label>종류
          <select className={fieldStyle} name="kind">
            <option value="external_registered">외부 발급 등록</option>
            <option value="internal_generated">내부 생성</option>
            <option value="protected_reference" disabled>보호 참조 · 열람 및 감사 전용</option>
          </select>
        </label>
        <label>공급자
          <select className={fieldStyle} name="provider">
            {providers.map(provider => <option key={provider} value={provider}>{provider}</option>)}
            {blockedProviders.map(provider => <option key={provider} value={provider} disabled>{provider} · 공급자 정책으로 차단</option>)}
          </select>
        </label>
        <label>표시 이름<input className={fieldStyle} name="display_name" required autoComplete="off" /></label>
        <label>모의 별칭<input className={fieldStyle} name="alias" required autoComplete="off" /></label>
      </div>
      <p>등록 직후 키는 중지 상태입니다.</p>
    </ConfirmationForm>
  );
}

function KeyDetails({ item, client, onChange, reloadKeys }: {
  item: ManagedKey;
  client: ManagedKeysClient;
  onChange: (key: ManagedKey) => void;
  reloadKeys: () => Promise<void>;
}) {
  const [action, setAction] = useState<KeyChange["action"] | null>(null);
  const readOnly = item.kind === "protected_reference" || item.status === "revoked";

  async function change(form: FormData) {
    if (!action) return;
    const confirmation = { password: String(form.get("password") ?? ""), expected_revision: item.revision };
    if (action === "revoke") {
      onChange(await client.updateKey(item.id, {
        ...confirmation, action, confirm_alias: String(form.get("confirm_alias") ?? ""),
        reason: form.has("leaked") ? "leaked" : undefined,
      }));
    } else if (action === "expiry") {
      onChange(await client.updateKey(item.id, { ...confirmation, action, expires_at: expiryInput(String(form.get("expires_at") ?? "")) }));
    } else {
      onChange(await client.updateKey(item.id, { ...confirmation, action }));
    }
  }

  return (
    <section className="space-y-4 rounded border border-[var(--border)] p-4">
      <div>
        <h3 className="font-semibold">{item.display_name} ({item.alias}) · 상세 정보</h3>
        <p>{kinds[item.kind]} · {item.provider} · {statuses[item.effective_status]} · 만료 {expiryKst(item.expires_at)} · 버전 {item.revision} · 사용 스위치 OFF</p>
      </div>
      {item.kind === "protected_reference" && <p>보호 참조는 열람과 감사만 가능합니다.</p>}
      {item.issuer_revocation_required && <p role="status" className="font-medium text-red-600">폐기 및 연결된 허용 회수가 완료되었습니다. {issuerNotice}</p>}
      <div className="flex flex-wrap gap-2">
        {(Object.keys(actions) as KeyChange["action"][]).map(name => (
          <button key={name} type="button" className={buttonStyle}
            disabled={readOnly || !!action || (name === "enable" && item.effective_status === "active") ||
              (name === "disable" && item.status === "disabled")}
            onClick={() => setAction(name)}>{actions[name]}</button>
        ))}
      </div>
      {action ? (
        <ConfirmationForm label={`${actions[action]} 확인`} onConfirm={change} onCancel={() => setAction(null)} onReload={async () => { await reloadKeys(); setAction(null); }}>
          {action === "replace" && <p>일반 교체 시 기존 세션 허용과 누적 호출 수 및 사용 예산이 유지됩니다.</p>}
          {action === "expiry" && (
            <label>새 만료 시각 (KST)<input className={fieldStyle} type="datetime-local" name="expires_at" required /></label>
          )}
          {action === "revoke" && (
            <>
              <p className="font-medium text-red-600">
                폐기는 되돌릴 수 없습니다. 연결된 세션 허용이 모두 회수됩니다. {item.kind === "external_registered" && issuerNotice}
              </p>
              <label className="block">폐기할 키의 별칭 확인 ({item.alias})
                <input className={fieldStyle} name="confirm_alias" required autoComplete="off" />
              </label>
              <label className="block"><input type="checkbox" name="leaked" /> 유출로 인한 폐기</label>
            </>
          )}
        </ConfirmationForm>
      ) : (
        <ManagedKeySessionGrantsPanel client={client} managedKey={item} />
      )}
    </section>
  );
}

export default function ManagedKeysWorkspace({ client }: { client: ManagedKeysClient }) {
  const [keys, setKeys] = useState<ManagedKey[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [registering, setRegistering] = useState(false);
  const [error, setError] = useState("");
  const selected = keys.find(key => key.id === selectedId) ?? keys[0];

  useEffect(() => {
    let current = true;
    client.listKeys().then(items => {
      if (current) setKeys(items);
    }).catch(error => {
      if (current) setError(managedKeysMessage(error));
    });
    return () => { current = false; };
  }, [client]);

  async function reloadKeys() {
    setKeys(await client.listKeys());
  }

  async function register(form: FormData) {
    const key = await client.registerKey({
      kind: form.get("kind") as KeyKind, provider: form.get("provider") as Provider,
      display_name: String(form.get("display_name") ?? ""),
      alias: String(form.get("alias") ?? ""), password: String(form.get("password") ?? ""),
    });
    setKeys(items => [...items, key]);
    setSelectedId(key.id);
    setRegistering(false);
  }

  return (
    <div className="space-y-4 break-words p-4 text-sm">
      <p className="rounded bg-amber-100 px-4 py-3 font-semibold text-amber-900">
        모의 API 모드 · 사용 스위치 OFF (실제 키·외부 호출 없음 · 운영 경로는 LiteLLM 경유 별도 검증 후 활성화)
      </p>
      <ul className="grid gap-2 leading-6 md:grid-cols-3">
        <li><Link href="/settings" prefetch={false} className="font-semibold underline">구독 슬롯</Link>은 설정에서 구독 계정을 관리합니다.</li>
        <li><strong>개인 BYOK</strong>는 개인이 보유한 키를 직접 관리합니다.</li>
        <li><strong>관리자 암호관리자 통합 키</strong>는 이 탭에서 세션별 사용 범위를 관리합니다.</li>
      </ul>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">통합 키 목록</h2>
        <button type="button" className={buttonStyle} disabled={registering} onClick={() => setRegistering(true)}>신규 등록</button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left">
          <thead>
            <tr className="bg-[var(--bg-hover)]">
              {["표시 이름 · 별칭", "종류", "공급자", "상태", "만료 시각 (KST)", "버전", "사용 스위치"].map(label => (
                <th key={label} scope="col" className="px-3 py-2">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {keys.map(key => (
              <tr key={key.id} className="border-b border-[var(--border)]">
                <th scope="row" className="px-3 py-2">
                  <button type="button" aria-pressed={selected?.id === key.id && !registering}
                    className="text-left underline aria-pressed:text-[var(--accent)]"
                    onClick={() => { setSelectedId(key.id); setRegistering(false); }}>{key.display_name}</button>
                  <span className="block font-normal text-[var(--text-secondary)]">{key.alias}</span>
                </th>
                <td className="px-3">{kinds[key.kind]}</td>
                <td className="px-3">{key.provider}</td>
                <td className="px-3">{statuses[key.effective_status]}</td>
                <td className="px-3">{expiryKst(key.expires_at)}</td>
                <td className="px-3">{key.revision}</td>
                <td className="px-3">OFF</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {registering ? (
        <Registration onRegister={register} onCancel={() => setRegistering(false)} />
      ) : selected && (
        <KeyDetails key={`${selected.id}-${selected.revision}`} item={selected} client={client} reloadKeys={reloadKeys}
          onChange={changed => setKeys(items => items.map(item => item.id === changed.id ? changed : item))} />
      )}
    </div>
  );
}
