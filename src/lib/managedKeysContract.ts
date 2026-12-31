export const MANAGED_KEYS_PATH = "/api/v1/admin/managed-keys";
export const USABLE_MODELS_PATH = `${MANAGED_KEYS_PATH}/usable-models`;
export const registrationPaths = {
  external_registered: `${MANAGED_KEYS_PATH}/external`,
  internal_generated: `${MANAGED_KEYS_PATH}/internal`,
  protected_reference: `${MANAGED_KEYS_PATH}/reference`,
};
const keyPath = (id: string) => `${MANAGED_KEYS_PATH}/${encodeURIComponent(id)}`;
export const keyActionPath = (id: string, action: KeyChange["action"]) => `${keyPath(id)}/${action}`;
export const sessionGrantsPath = (id: string) => `${keyPath(id)}/session-grants`;
export const revokeGrantPath = (id: string, grantId: string) =>
  `${sessionGrantsPath(id)}/${encodeURIComponent(grantId)}/revoke`;

export const providers = ["openai", "groq", "openrouter", "qwen", "kimi", "minimax", "mistral"] as const;
export const blockedProviders = ["gemini", "google", "deepseek", "anthropic", "claude"] as const;
export const purposes = ["chat", "tool_helper"] as const;
export type Provider = typeof providers[number];
export type Purpose = typeof purposes[number];
export type KeyKind = keyof typeof registrationPaths;
type KeyStatus = "active" | "disabled" | "revoked";

export interface ManagedKey {
  id: string;
  kind: KeyKind;
  provider: Provider;
  alias: string;
  display_name: string;
  status: KeyStatus;
  effective_status: KeyStatus | "expired";
  expires_at: string | null;
  revision: number;
  issuer_revocation_required?: boolean;
}

export interface SessionGrant {
  id: string;
  session_id: string;
  session_title: string;
  project_key: string;
  models: string[];
  purposes: Purpose[];
  expires_at: string;
  max_calls: number;
  used_calls: number;
  budget_usd: string;
  used_budget_usd: string;
  reserved_budget_usd: string;
  settlement_pending_count: number;
  prior_pending_count: number;
  status: "active" | "revoked";
  effective_status: "active" | "expired" | "revoked" | "exhausted" | "settlement_pending" | "key_unavailable" | "suspended";
  revision: number;
}

export type GrantSession = Pick<SessionGrant, "session_id" | "session_title" | "project_key">;
export interface UsableModel {
  provider: Provider;
  model: string;
  max_input_tokens: number;
  input_usd_per_mtok: string;
  output_usd_per_mtok: string;
  verified_on: string;
}

const verifiedQwen = { provider: "qwen", max_input_tokens: 256000, verified_on: "2026-12-31" } as const;
const usableModels: UsableModel[] = [
  { ...verifiedQwen, model: "qwen-plus", input_usd_per_mtok: "0.4", output_usd_per_mtok: "4" },
  { ...verifiedQwen, model: "qwen3.5-plus", input_usd_per_mtok: "0.4", output_usd_per_mtok: "2.4" },
  { ...verifiedQwen, model: "qwen-flash", input_usd_per_mtok: "0.05", output_usd_per_mtok: "0.4" },
];

function catalog(provider?: Provider) {
  return usableModels.filter(item => provider === undefined || item.provider === provider);
}

type Confirmation = { password: string };
type Revision = Confirmation & { expected_revision: number };
export type RegisterKey = Confirmation & Pick<ManagedKey, "kind" | "provider" | "alias" | "display_name">;
export type KeyChange = Revision & (
  | { action: "enable" | "disable" | "replace" }
  | { action: "expiry"; expires_at: string }
  | { action: "revoke"; confirm_alias: string; reason?: "leaked" }
);
export type CreateGrant = Confirmation & Pick<SessionGrant,
  "session_id" | "project_key" | "models" | "purposes" | "expires_at" | "max_calls" | "budget_usd"
> & { tenant_id?: string };

export interface ManagedKeysClient {
  listKeys(): Promise<ManagedKey[]>;
  registerKey(input: RegisterKey): Promise<ManagedKey>;
  updateKey(id: string, input: KeyChange): Promise<ManagedKey>;
  listSessions(): Promise<GrantSession[]>;
  listUsableModels(provider?: Provider): Promise<UsableModel[]>;
  listGrants(id: string): Promise<SessionGrant[]>;
  createGrant(id: string, input: CreateGrant): Promise<SessionGrant>;
  revokeGrant(id: string, grantId: string, input: Revision): Promise<SessionGrant>;
}

export class ManagedKeysError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export function managedKeysMessage(error: unknown) {
  return error instanceof ManagedKeysError ? error.message : "요청을 처리하지 못했습니다. 다시 시도해 주세요.";
}

function invalidRequest(message: string) {
  return new ManagedKeysError(422, "invalid_request", message);
}

function confirm(input: Confirmation, revision?: number) {
  if (typeof input.password !== "string" || !input.password.trim()) {
    throw new ManagedKeysError(403, "password_required", "관리자 비밀번호를 다시 입력해 주세요.");
  }
  if (revision === undefined) return;
  const expected = "expected_revision" in input ? input.expected_revision : undefined;
  if (typeof expected !== "number" || !Number.isInteger(expected) || expected <= 0) {
    throw invalidRequest("양의 정수 버전을 입력해 주세요.");
  }
  if (expected !== revision) {
    throw new ManagedKeysError(409, "revision_conflict", "409 버전 충돌이 발생했습니다. 최신 정보를 확인한 뒤 다시 시도해 주세요.");
  }
}

function validText(value: string) {
  return typeof value === "string" && value.trim() !== "" && !value.includes("*");
}

function checkExpiry(value: string) {
  const iso = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
  if (!validText(value) || !iso.test(value) || !(Date.parse(value) > Date.now()) ||
      new Date(value.slice(0, 10)).getUTCDate() !== Number(value.slice(8, 10))) {
    throw invalidRequest("현재보다 늦은 만료 시각을 입력해 주세요.");
  }
}

// 세 금액의 소수 자릿수를 맞춰 반올림 없이 정수로 비교한다.
function budgetExhausted(grant: StoredGrant) {
  const parts = [grant.used_budget_usd, grant.reserved_budget_usd, grant.budget_usd]
    .map(value => value.split("."));
  const scale = Math.max(...parts.map(([, fraction = ""]) => fraction.length));
  const [used, reserved, budget] = parts.map(([whole, fraction = ""]) =>
    BigInt(whole + fraction.padEnd(scale, "0")));
  return used + reserved >= budget;
}

type StoredKey = Omit<ManagedKey, "effective_status">;
type StoredGrant = Omit<SessionGrant, "effective_status"> & { suspended?: boolean };

function keySnapshot(key: StoredKey): ManagedKey {
  const expired = key.expires_at !== null && Date.parse(key.expires_at) <= Date.now();
  return { ...key, effective_status: key.status === "active" && expired ? "expired" : key.status };
}

export function grantStatus(grant: StoredGrant, key: StoredKey): SessionGrant["effective_status"] {
  if (grant.status === "revoked") return "revoked";
  if (keySnapshot(key).effective_status !== "active") return "key_unavailable";
  if (grant.suspended) return "suspended";
  if (grant.settlement_pending_count > 0) return "settlement_pending";
  if (Date.parse(grant.expires_at) <= Date.now()) return "expired";
  if (grant.used_calls >= grant.max_calls || budgetExhausted(grant)) {
    return "exhausted";
  }
  return "active";
}

function grantSnapshot(grant: StoredGrant, key: StoredKey): SessionGrant {
  const { suspended: _suspended, ...fields } = grant;
  return {
    ...fields, models: [...grant.models], purposes: [...grant.purposes],
    effective_status: grantStatus(grant, key),
  };
}

function revoke(grant: StoredGrant) {
  grant.status = "revoked";
  grant.revision += 1;
}

export function createMockManagedKeysClient(): ManagedKeysClient {
  const tenant = "mock-tenant";
  const sessions: GrantSession[] = [
    { session_id: "aads0001-demo", session_title: "운영 점검", project_key: "AADS" },
    { session_id: "aads0002-demo", session_title: "주간 보고", project_key: "AADS" },
    { session_id: "food0001-demo", session_title: "주문 문의", project_key: "FOOD" },
  ];
  const future = new Date(Date.now() + 30 * 86_400_000).toISOString();
  const keys: StoredKey[] = [
    { id: "key-1", alias: "demo-ops", display_name: "운영 모의 키", kind: "external_registered",
      provider: "qwen", status: "active", expires_at: future, revision: 1 },
    { id: "key-2", alias: "demo-internal", display_name: "내부 모의 키", kind: "internal_generated",
      provider: "openai", status: "disabled", expires_at: null, revision: 1 },
    { id: "key-3", alias: "demo-reference", display_name: "보호 참조 모의 키", kind: "protected_reference",
      provider: "qwen", status: "active", expires_at: null, revision: 1 },
  ];
  const grants = new Map<string, StoredGrant[]>([["key-1", [
    {
      id: "grant-1", ...sessions[0], models: ["qwen-plus"], purposes: ["chat", "tool_helper"],
      expires_at: future, max_calls: 100, used_calls: 12, budget_usd: "10.00", used_budget_usd: "1.25",
      reserved_budget_usd: "0.50", settlement_pending_count: 2, prior_pending_count: 0,
      status: "active", revision: 1,
    },
    {
      id: "grant-2", ...sessions[2], models: ["qwen-flash"], purposes: ["chat"],
      expires_at: future, max_calls: 50, used_calls: 3, budget_usd: "0.30", used_budget_usd: "0.10",
      reserved_budget_usd: "0.20", settlement_pending_count: 0, prior_pending_count: 0,
      status: "active", revision: 1,
    },
    {
      id: "grant-3", ...sessions[1], models: ["qwen3.5-plus"], purposes: ["chat"],
      expires_at: future, max_calls: 50, used_calls: 5, budget_usd: "5.00", used_budget_usd: "0.80",
      reserved_budget_usd: "0.00", settlement_pending_count: 0, prior_pending_count: 0,
      status: "active", suspended: true, revision: 1,
    },
  ]]]);
  let grantCount = 3;

  function findKey(id: string, write = false) {
    const key = keys.find(item => item.id === id);
    if (!key) throw new ManagedKeysError(404, "key_not_found", "통합 키를 찾을 수 없습니다.");
    if (write && key.kind === "protected_reference") {
      throw new ManagedKeysError(403, "reference_read_only", "보호 참조는 열람과 감사만 가능합니다.");
    }
    return key;
  }

  return {
    async listKeys() {
      return keys.map(keySnapshot);
    },
    async registerKey(input) {
      confirm(input);
      if (input.kind === "protected_reference") {
        throw new ManagedKeysError(403, "reference_read_only", "보호 참조는 직접 등록할 수 없습니다.");
      }
      if (input.kind !== "external_registered" && input.kind !== "internal_generated") {
        throw invalidRequest("키 종류를 확인해 주세요.");
      }
      if (!providers.includes(input.provider)) {
        throw new ManagedKeysError(403, "provider_policy_blocked", "공급자 정책에 따라 등록이 차단되었습니다.");
      }
      if (!validText(input.alias) || !validText(input.display_name)) {
        throw invalidRequest("표시 이름과 모의 별칭을 입력해 주세요.");
      }
      const alias = input.alias.trim();
      if (keys.some(key => key.alias === alias)) {
        throw new ManagedKeysError(409, "alias_conflict", "이미 등록된 별칭입니다.");
      }
      const key: StoredKey = {
        id: `key-${keys.length + 1}`, kind: input.kind, provider: input.provider, alias,
        display_name: input.display_name.trim(),
        status: "disabled", expires_at: null, revision: 1,
      };
      keys.push(key);
      return keySnapshot(key);
    },
    async updateKey(id, input) {
      const key = findKey(id, true);
      confirm(input, key.revision);
      if (key.status === "revoked") {
        throw new ManagedKeysError(409, "key_revoked", "폐기된 키는 변경할 수 없습니다.");
      }
      switch (input.action) {
        case "enable":
          if (key.expires_at && Date.parse(key.expires_at) <= Date.now()) {
            throw new ManagedKeysError(409, "key_expired", "만료 시각을 먼저 변경해 주세요.");
          }
          key.status = "active";
          break;
        case "disable":
          key.status = "disabled";
          break;
        case "expiry":
          checkExpiry(input.expires_at);
          key.expires_at = input.expires_at;
          break;
        case "replace":
          // 일반 교체는 연결된 허용과 사용량을 그대로 유지한다.
          break;
        case "revoke":
          if (input.confirm_alias !== key.alias || (input.reason !== undefined && input.reason !== "leaked")) {
            throw invalidRequest("폐기할 키의 별칭과 폐기 사유를 확인해 주세요.");
          }
          key.status = "revoked";
          if (key.kind === "external_registered") key.issuer_revocation_required = true;
          for (const grant of grants.get(id) ?? []) {
            if (grant.status !== "revoked") revoke(grant);
          }
          break;
        default:
          throw invalidRequest("지원하지 않는 변경입니다.");
      }
      key.revision += 1;
      return keySnapshot(key);
    },
    async listSessions() {
      return sessions.map(session => ({ ...session }));
    },
    async listUsableModels(provider) {
      return catalog(provider).map(item => ({ ...item }));
    },
    async listGrants(id) {
      const key = findKey(id);
      return (grants.get(id) ?? []).map(grant => grantSnapshot(grant, key));
    },
    async createGrant(id, input) {
      const key = findKey(id, true);
      confirm(input);
      const { session_id, project_key, models, purposes: selected, expires_at, max_calls, budget_usd } = input;
      if (!validText(session_id) || !validText(project_key) ||
          !Array.isArray(models) || !models.length || ![...models].every(validText) ||
          !Array.isArray(selected) || !selected.length || ![...selected].every(validText) ||
          !Number.isSafeInteger(max_calls) || max_calls <= 0 ||
          typeof budget_usd !== "string" || !/^\d+(?:\.\d+)?$/.test(budget_usd) || !/[1-9]/.test(budget_usd)) {
        throw invalidRequest("모든 항목을 입력하고 호출 수는 양의 정수, 예산은 양의 십진수로 지정해 주세요. 별표(*)는 사용할 수 없습니다.");
      }
      checkExpiry(expires_at);
      const session = sessions.find(item => item.session_id === session_id);
      if (!session || session.project_key !== project_key || (input.tenant_id !== undefined && input.tenant_id !== tenant)) {
        throw new ManagedKeysError(403, "scope_mismatch", "세션의 테넌트 또는 프로젝트가 일치하지 않습니다.");
      }
      if (!selected.every(purpose => purposes.includes(purpose))) {
        throw invalidRequest("채팅과 도구 보조만 허용됩니다.");
      }
      if (key.status === "revoked") {
        throw new ManagedKeysError(409, "key_revoked", "폐기된 키는 변경할 수 없습니다.");
      }
      if (keySnapshot(key).effective_status !== "active") {
        throw new ManagedKeysError(409, "key_unavailable", "활성 키에서만 세션 허용을 생성할 수 있습니다.");
      }
      const available = catalog(key.provider);
      if (!models.every(model => available.some(item => item.model === model))) {
        throw new ManagedKeysError(422, "budget_unverified", "단가와 출력 상한이 검증된 모델만 선택할 수 있습니다.");
      }
      const existing = grants.get(id) ?? [];
      const history = existing.filter(grant => grant.session_id === session_id);
      if (history.some(grant => grant.status !== "revoked")) {
        throw new ManagedKeysError(409, "grant_exists", "이 키와 세션에 이미 허용이 있습니다. 기존 허용을 먼저 회수해 주세요.");
      }
      const grant: StoredGrant = {
        id: `grant-${++grantCount}`, ...session, models: [...new Set(models)], purposes: [...new Set(selected)],
        expires_at, max_calls, budget_usd, used_calls: 0, used_budget_usd: "0.00",
        reserved_budget_usd: "0.00", settlement_pending_count: 0,
        prior_pending_count: history.reduce((sum, previous) => sum + previous.settlement_pending_count, 0),
        status: "active", revision: 1,
      };
      grants.set(id, [...existing, grant]);
      return grantSnapshot(grant, key);
    },
    async revokeGrant(id, grantId, input) {
      const key = findKey(id, true);
      const grant = grants.get(id)?.find(item => item.id === grantId);
      if (!grant) throw new ManagedKeysError(404, "grant_not_found", "세션 허용을 찾을 수 없습니다.");
      confirm(input, grant.revision);
      if (grant.status === "revoked") throw new ManagedKeysError(409, "grant_revoked", "이미 회수된 허용입니다.");
      revoke(grant);
      return grantSnapshot(grant, key);
    },
  };
}
