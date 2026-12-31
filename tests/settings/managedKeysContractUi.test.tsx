import { cloneElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ManagedKeysWorkspace from "@/components/vault/ManagedKeysWorkspace";
import {
  MANAGED_KEYS_PATH, USABLE_MODELS_PATH, ManagedKeysError, createMockManagedKeysClient, grantStatus, keyActionPath, registrationPaths, revokeGrantPath, sessionGrantsPath,
  type CreateGrant, type KeyChange, type ManagedKeysClient, type Provider,
} from "@/lib/managedKeysContract";

// 설정 테스트의 Node 환경에서 컴포넌트별 상태와 조회 효과를 실행한다.
const hooks = vi.hoisted(() => ({
  states: new Map<string, unknown[]>(),
  effects: new Set<string>(),
  scope: "",
  index: 0,
}));

vi.mock("react", async importOriginal => ({
  ...await importOriginal<typeof import("react")>(),
  useState(initial: unknown) {
    const state = hooks.states.get(hooks.scope)!;
    const index = hooks.index++;
    if (!(index in state)) state[index] = typeof initial === "function" ? initial() : initial;
    return [state[index], (value: unknown) => {
      state[index] = typeof value === "function" ? value(state[index]) : value;
    }];
  },
  useEffect(effect: () => void) {
    if (!hooks.effects.has(hooks.scope)) {
      hooks.effects.add(hooks.scope);
      effect();
    }
  },
}));

type Element = ReactElement<{
  children?: ReactNode;
  disabled?: boolean;
  name?: string;
  value?: string;
  type?: string;
  onClick?: (event?: unknown) => void | Promise<void>;
  onConfirm?: (form: FormData) => Promise<void>;
}>;

function render(client: ManagedKeysClient) {
  const controls: Element[] = [];
  function visit(node: ReactNode, parent: string): ReactNode {
    if (Array.isArray(node)) return node.map((child, index) => {
      const rendered = visit(child, parent);
      return rendered && typeof rendered === "object" && "props" in rendered && rendered.key === null
        ? cloneElement(rendered, { key: index }) : rendered;
    });
    if (!node || typeof node !== "object" || !("props" in node)) return node;
    const element = node as Element;
    if (typeof element.type === "function") {
      const component = element.type as (props: Element["props"]) => ReactNode;
      const scope = `${parent}/${component.name}:${element.key ?? ""}`;
      hooks.scope = scope;
      hooks.index = 0;
      if (!hooks.states.has(scope)) hooks.states.set(scope, []);
      if (element.props.onConfirm) controls.push(element);
      return visit(component(element.props), scope);
    }
    if (["button", "input", "option"].includes(String(element.type))) controls.push(element);
    return { ...element, props: { ...element.props, children: visit(element.props.children, parent) } };
  }
  const html = renderToStaticMarkup(visit(<ManagedKeysWorkspace client={client} />, ""));
  for (const control of controls) {
    if (control.type === "button") expect(control.props.type).toBe("button");
  }
  function button(label: string) {
    const control = controls.find(item => item.type === "button" && item.props.children === label);
    expect(control, label).toBeDefined();
    return control!.props;
  }
  return { html, controls, button };
}

async function loaded(client: ManagedKeysClient) {
  render(client);
  await Promise.resolve();
  render(client);
  await Promise.resolve();
  await Promise.resolve();
  return render(client);
}

function form(values: Record<string, string> = {}) {
  const data = new FormData();
  data.set("password", "모의 확인");
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
}

async function clickConfirm(view: ReturnType<typeof render>, label: string) {
  const password = { value: "모의 확인" };
  const original = globalThis.FormData;
  vi.stubGlobal("FormData", class extends original {
    constructor() { super(); this.set("password", password.value); }
  });
  try {
    await view.button(label).onClick!({ currentTarget: { form: { elements: { namedItem: () => password } } } });
  } finally {
    vi.unstubAllGlobals();
  }
}

function grantInput(): CreateGrant {
  return {
    session_id: "aads0002-demo", project_key: "AADS", models: ["qwen-plus"], purposes: ["chat"],
    expires_at: "2099-01-01T00:00:00+09:00", max_calls: 31, budget_usd: "5.00", password: "모의 확인",
  };
}

const confirm = { password: "모의 확인", expected_revision: 1 };
const changes: KeyChange[] = [
  { ...confirm, action: "enable" },
  { ...confirm, action: "disable" },
  { ...confirm, action: "replace" },
  { ...confirm, action: "expiry", expires_at: "2099-01-01T00:00:00Z" },
  { ...confirm, action: "revoke", confirm_alias: "demo-ops" },
];
let client: ManagedKeysClient;
beforeEach(() => {
  hooks.states.clear();
  hooks.effects.clear();
  client = createMockManagedKeysClient();
});

describe("통합 키 생애주기", () => {
  it("등록, 키 변경, 허용 및 회수 경로를 구분한다", () => {
    const root = "/api/v1/admin/managed-keys";
    expect(MANAGED_KEYS_PATH).toBe(root);
    expect(USABLE_MODELS_PATH).toBe(`${root}/usable-models`);
    expect(registrationPaths).toEqual({
      external_registered: `${root}/external`, internal_generated: `${root}/internal`,
      protected_reference: `${root}/reference`,
    });
    for (const { action } of changes) expect(keyActionPath("k", action)).toBe(`${root}/k/${action}`);
    expect(sessionGrantsPath("k")).toBe(`${root}/k/session-grants`);
    expect(revokeGrantPath("k", "g")).toBe(`${root}/k/session-grants/g/revoke`);
  });

  it.each([
    {}, { expected_revision: null }, { expected_revision: true }, { expected_revision: false },
    { expected_revision: "1" }, { expected_revision: 1.5 }, { expected_revision: 0 }, { expected_revision: -1 },
  ])("버전 형식 오류는 모든 변경에서 422이며 상태를 보존한다 %o", async revision => {
    const keys = await client.listKeys();
    const grants = await client.listGrants("key-1");
    const error = { status: 422, code: "invalid_request" };
    const input = { password: confirm.password, ...revision } as typeof confirm;
    for (const change of changes) {
      const request = { ...change, ...input };
      if (!("expected_revision" in revision)) Reflect.deleteProperty(request, "expected_revision");
      await expect(client.updateKey("key-1", request)).rejects.toMatchObject(error);
      expect(await client.listKeys()).toEqual(keys);
      expect(await client.listGrants("key-1")).toEqual(grants);
    }
    await expect(client.revokeGrant("key-1", "grant-1", input)).rejects.toMatchObject(error);
    expect(await client.listGrants("key-1")).toEqual(grants);
    expect(await client.listKeys()).toEqual(keys);
  });

  it("구버전은 모든 변경에서 409이며 상태를 보존한다", async () => {
    await client.updateKey("key-1", { ...confirm, action: "replace" });
    await client.revokeGrant("key-1", "grant-1", confirm);
    const keys = await client.listKeys();
    const grants = await client.listGrants("key-1");
    const error = { status: 409, code: "revision_conflict" };
    for (const change of changes) {
      await expect(client.updateKey("key-1", change)).rejects.toMatchObject(error);
      expect(await client.listKeys()).toEqual(keys);
      expect(await client.listGrants("key-1")).toEqual(grants);
    }
    await expect(client.revokeGrant("key-1", "grant-1", confirm)).rejects.toMatchObject(error);
    expect(await client.listGrants("key-1")).toEqual(grants);
    expect(await client.listKeys()).toEqual(keys);
  });

  it("등록 시 중지 상태로 시작하고 공개 필드만 반환한다", async () => {
    const input = { kind: "internal_generated", alias: "demo-new", display_name: "새 모의 키", provider: "groq", password: "모의 확인" } as const;
    const key = await client.registerKey({ ...input, secret: "비밀값", length: 42, hash: "해시", ciphertext: "암호문" } as typeof input);
    expect(key).toEqual({
      id: "key-4", alias: input.alias, display_name: input.display_name, kind: "internal_generated", provider: "groq", status: "disabled",
      effective_status: "disabled", expires_at: null, revision: 1,
    });
    expect(await client.listKeys()).toContainEqual(key);
    const { html } = await loaded(client);
    expect(html).toContain("모의 API 모드 · 사용 스위치 OFF (실제 키·외부 호출 없음 · 운영 경로는 LiteLLM 경유 별도 검증 후 활성화)");
    expect(html).toContain("새 모의 키");
    expect(html).toContain("demo-new");
    expect(html).toContain('href="/settings"');
    expect(html).toContain("구독 슬롯");
    expect(html).toContain("개인 BYOK");
    expect(html).toContain("관리자 암호관리자 통합 키");
    expect(html).not.toMatch(/모의 확인|비밀값|해시|암호문|키 길이|키 값/);
  });

  it("등록 화면에서 보호 참조와 정책 차단 공급자를 선택할 수 없다", async () => {
    (await loaded(client)).button("신규 등록").onClick!();
    const { controls } = render(client);
    const blocked = controls.filter(item => item.type === "option" && item.props.disabled);
    expect(blocked.map(item => item.props.value)).toEqual(["protected_reference", "gemini", "google", "deepseek", "anthropic", "claude"]);
    for (const provider of ["gemini", "google", "deepseek", "anthropic", "claude"]) {
      await expect(client.registerKey({ kind: "external_registered", provider: provider as Provider, alias: "demo", display_name: "모의", password: "확인" }))
        .rejects.toMatchObject({ status: 403, code: "provider_policy_blocked" });
    }
  });

  it("키 상태와 만료 시각을 KST로 표시한다", async () => {
    await client.updateKey("key-1", { ...confirm, action: "disable" });
    expect((await client.listGrants("key-1")).map(item => item.effective_status)).toEqual(["key_unavailable", "key_unavailable", "key_unavailable"]);
    await client.updateKey("key-1", { ...confirm, expected_revision: 2, action: "enable" });
    expect((await client.listGrants("key-1")).map(item => item.effective_status)).toEqual(["settlement_pending", "exhausted", "suspended"]);
    await client.updateKey("key-1", {
      ...confirm, expected_revision: 3, action: "expiry", expires_at: "2099-02-03T15:10:00Z",
    });
    expect((await loaded(client)).html).toContain("2099-02-04 00:10 KST");
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2099-02-04T00:00:00Z"));
      expect((await client.listKeys())[0].effective_status).toBe("expired");
      expect((await client.listGrants("key-1"))[0].effective_status).toBe("key_unavailable");
    } finally {
      vi.useRealTimers();
    }
  });

  it("보호 참조는 화면과 어댑터에서 변경을 막는다", async () => {
    (await loaded(client)).button("보호 참조 모의 키").onClick!();
    const view = await loaded(client);
    expect(view.html).toContain("열람과 감사만 가능합니다");
    for (const label of ["일반 교체", "활성화", "중지", "만료일 변경", "폐기", "새 허용"]) {
      expect(view.button(label).disabled).toBe(true);
    }
    const error = { status: 403, code: "reference_read_only" };
    await expect(client.registerKey({
      kind: "protected_reference", alias: "demo-ref", display_name: "참조", provider: "qwen", password: confirm.password,
    })).rejects.toMatchObject(error);
    for (const change of changes) await expect(client.updateKey("key-3", change)).rejects.toMatchObject(error);
    await expect(client.createGrant("key-3", grantInput())).rejects.toMatchObject(error);
    await expect(client.revokeGrant("key-3", "grant-1", confirm)).rejects.toMatchObject(error);
  });

  it("일반 교체는 허용, 누적 호출 수, 사용 예산과 예약액을 보존한다", async () => {
    const before = await client.listGrants("key-1");
    expect(before[0]).toMatchObject({
      used_calls: 12, used_budget_usd: "1.25", reserved_budget_usd: "0.50", settlement_pending_count: 2,
    });
    (await loaded(client)).button("일반 교체").onClick!();
    const view = render(client);
    expect(view.html).toContain("기존 세션 허용과 누적 호출 수");
    await view.controls.find(item => item.props.onConfirm)!.props.onConfirm!(form());
    expect((await client.listKeys())[0].revision).toBe(2);
    expect(await client.listGrants("key-1")).toEqual(before);
  });

  it("유출 폐기 시 모든 허용을 회수하고 발급처 폐기 안내를 표시한다", async () => {
    const before = await client.listGrants("key-1");
    for (const confirm_alias of ["", "demo-other", "demo-ops "]) {
      await expect(client.updateKey("key-1", { ...confirm, action: "revoke", confirm_alias }))
        .rejects.toMatchObject({ status: 422, code: "invalid_request" });
      expect((await client.listKeys())[0]).toMatchObject({ status: "active", revision: 1 });
      expect(await client.listGrants("key-1")).toEqual(before);
    }
    const update = vi.spyOn(client, "updateKey");
    (await loaded(client)).button("폐기").onClick!();
    const view = render(client);
    expect(view.html).toContain("폐기는 되돌릴 수 없습니다");
    expect(view.html).toContain("유출로 인한 폐기");
    expect(view.html).toContain('name="confirm_alias"');
    expect(view.html).toContain("발급처에서도 별도로 폐기해야 합니다");
    await view.controls.find(item => item.props.onConfirm)!.props.onConfirm!(form({ leaked: "on", confirm_alias: "demo-ops" }));
    expect(update).toHaveBeenCalledWith("key-1", { ...confirm, action: "revoke", confirm_alias: "demo-ops", reason: "leaked" });
    expect((await client.listKeys())[0]).toMatchObject({ status: "revoked", issuer_revocation_required: true });
    const grants = await client.listGrants("key-1");
    expect(grants).toHaveLength(3);
    expect(grants).toEqual(before.map(grant => ({
      ...grant, status: "revoked", effective_status: "revoked", revision: 2,
    })));
    expect((await loaded(client)).html).toContain("발급처에서도 별도로 폐기해야 합니다");
    await expect(client.updateKey("key-1", { ...confirm, expected_revision: 2, action: "enable" }))
      .rejects.toMatchObject({ code: "key_revoked" });
    await expect(client.updateKey("key-1", { ...confirm, expected_revision: 0, action: "enable" }))
      .rejects.toMatchObject({ status: 422, code: "invalid_request" });
    await expect(client.updateKey("key-1", { ...confirm, action: "enable" }))
      .rejects.toMatchObject({ status: 409, code: "revision_conflict" });
  });

  it("내부 생성 키 폐기에는 발급처 안내가 없다", async () => {
    (await loaded(client)).button("내부 모의 키").onClick!();
    (await loaded(client)).button("폐기").onClick!();
    const view = render(client);
    expect(view.html).not.toContain("발급처에서도");
    await view.controls.find(item => item.props.onConfirm)!.props.onConfirm!(form({ confirm_alias: "demo-internal" }));
    const key = (await client.listKeys())[1];
    expect(key.status).toBe("revoked");
    expect(key).not.toHaveProperty("issuer_revocation_required");
    expect((await loaded(client)).html).not.toContain("발급처에서도");
  });

  it("오래된 버전으로 확인하면 409 충돌을 표시하고 비밀번호를 지운다", async () => {
    (await loaded(client)).button("중지").onClick!();
    await client.updateKey("key-1", { ...confirm, action: "replace" });
    const password = { value: "모의 확인" };
    const original = globalThis.FormData;
    vi.stubGlobal("FormData", class extends original {
      constructor() {
        super();
        this.set("password", password.value);
      }
    });
    try {
      const pending = render(client).button("중지 확인").onClick!({ currentTarget: { form: { elements: { namedItem: () => password } } } });
      expect(password.value).toBe("");
      await pending;
    } finally {
      vi.unstubAllGlobals();
    }
    expect(render(client).html).toContain("409 버전 충돌");
    expect((await client.listKeys())[0].status).toBe("active");
  });
  it("키 버전 충돌 후 재조회하고 최신 버전으로 변경한다", async () => {
    const listKeys = vi.spyOn(client, "listKeys");
    (await loaded(client)).button("중지").onClick!();
    await client.updateKey("key-1", { ...confirm, action: "replace" });
    await clickConfirm(render(client), "중지 확인");
    expect(render(client).html).toContain("409 버전 충돌");
    await render(client).button("최신 정보 다시 불러오기").onClick!();
    expect(listKeys).toHaveBeenCalledTimes(2);
    expect(render(client).html).toContain("버전 2");
    expect(render(client).html).not.toContain("중지 확인");
    render(client).button("중지").onClick!();
    await clickConfirm(render(client), "중지 확인");
    expect((await client.listKeys())[0]).toMatchObject({ status: "disabled", revision: 3 });
  });

});

describe("세션별 허용", () => {
  it("진행 중 호출의 예약액만 있으면 활성 상태를 유지한다", async () => {
    const key = (await client.listKeys())[0];
    const existing = (await client.listGrants(key.id))[0];
    const active = { ...existing, reserved_budget_usd: "0.50", used_budget_usd: "1.25", budget_usd: "5.00", settlement_pending_count: 0 };
    expect(grantStatus(active, key)).toBe("active");
    vi.spyOn(client, "listGrants").mockResolvedValue([{ ...active, effective_status: grantStatus(active, key) }]);
    const { html } = await loaded(client);
    expect(html).toContain("활성");
    expect(html).not.toContain("자동 정산 대기");
  });

  it("허용 버전 충돌 후 재조회하고 최신 버전으로 회수한다", async () => {
    const grants = await client.listGrants("key-1");
    let latest = grants[0];
    const listGrants = vi.spyOn(client, "listGrants").mockImplementation(async () => [latest]);
    const revokeGrant = vi.spyOn(client, "revokeGrant").mockImplementation(async (_id, _grantId, input) => {
      if (input.expected_revision !== latest.revision) throw new ManagedKeysError(409, "revision_conflict", "409 버전 충돌");
      latest = { ...latest, status: "revoked", effective_status: "revoked", revision: latest.revision + 1 };
      return latest;
    });
    (await loaded(client)).button("회수").onClick!();
    latest = { ...latest, revision: latest.revision + 1 };
    await clickConfirm(render(client), "회수 확인");
    expect(render(client).html).toContain("409 버전 충돌");
    await render(client).button("최신 정보 다시 불러오기").onClick!();
    expect(listGrants).toHaveBeenCalledTimes(2);
    expect(render(client).html).toContain("버전 2");
    expect(render(client).html).not.toContain("회수 확인");
    render(client).button("회수").onClick!();
    await clickConfirm(render(client), "회수 확인");
    expect(revokeGrant).toHaveBeenLastCalledWith("key-1", latest.id, expect.objectContaining({ expected_revision: 2 }));
    expect(render(client).html).toContain("버전 3");
    expect(latest.status).toBe("revoked");
  });

  it("세션 이름과 호출 수, 정산 대기 및 자동 처리 안내를 표시한다", async () => {
    const { html, controls } = await loaded(client);
    expect(html).toContain("운영 점검 (aads0001)");
    expect(html).toContain("호출 수 12 / 100회");
    expect(html).toContain("도구 반복 시 답변 1건이 최대 31회 호출을 사용할 수 있습니다");
    expect(html).toContain("자동 정산 대기 (2건)");
    expect(html).toContain("주간 보고 (aads0002) · AADS");
    expect(html).toContain("정지 (연속 자동 정산 3회)");
    expect(html).toContain("연속 자동 정산 3회로 정지되었습니다. 정지된 허용은 재개할 수 없으며, 회수 후 재인증으로 새 허용을 생성해야 합니다.");
    expect(controls.filter(item => item.type === "button" && item.props.children === "회수")).toHaveLength(3);
    expect(html).toContain("15분 정산 기한이 지난 미정산 호출이 남아 있으며, 예약액 전액으로 자동 정산 처리됩니다. 정산 대기 중에도 이 허용을 회수할 수 있으며, 회수 후에도 이미 열린 호출의 예약은 유지·정산됩니다. 재인증 후 새 허용을 생성할 수 있습니다.");
    expect(html).not.toContain("15분 경과 시 예약액 전액으로 자동 정산됩니다");
    expect(html).toContain("KST");
    expect(controls.some(item => item.type === "button" && /재개|복구|정산/.test(String(item.props.children)))).toBe(false);
  });

  it("채팅과 도구 보조만 선택 가능하고 세션 및 프로젝트를 함께 전송한다", async () => {
    await client.revokeGrant("key-1", "grant-3", confirm);
    (await loaded(client)).button("새 허용").onClick!();
    const view = render(client);
    expect(view.controls.filter(item => item.props.name === "purposes").map(item => item.props.value)).toEqual(["chat", "tool_helper"]);
    expect(view.html).toContain("최대 호출 수");
    const data = form({ session_id: "aads0002-demo", max_calls: "31", budget_usd: "5.00", expires_at: "2099-01-01T00:00" });
    data.append("models", "qwen-plus");
    data.append("models", "qwen-plus");
    data.append("purposes", "chat");
    data.append("purposes", "chat");
    data.append("purposes", "tool_helper");
    data.append("purposes", "tool_helper");
    await view.controls.find(item => item.props.onConfirm)!.props.onConfirm!(data);
    const grant = (await client.listGrants("key-1")).at(-1)!;
    expect(grant).toMatchObject({
      session_id: "aads0002-demo", project_key: "AADS", models: ["qwen-plus"], purposes: ["chat", "tool_helper"],
      expires_at: "2099-01-01T00:00+09:00", max_calls: 31, budget_usd: "5.00",
      used_budget_usd: "0.00", reserved_budget_usd: "0.00", prior_pending_count: 0,
    });
    expect(grant).not.toHaveProperty("password");
    expect(render(client).html).toContain("주간 보고 (aads0002)");
  });

  it.each([
    { session_id: "" }, { project_key: " " }, { models: [] }, { purposes: [] }, { expires_at: "" },
    { max_calls: 0 }, { max_calls: 1.5 }, { session_id: "*" }, { project_key: "*" }, { models: ["*"] },
    { models: [""] }, { purposes: [""] }, { purposes: ["*"] }, { purposes: ["background"] },
    { expires_at: "2000-01-01T00:00:00Z" }, { expires_at: "2099-02-30T00:00:00Z" },
    { budget_usd: 1.25 }, { budget_usd: 0 }, { budget_usd: "0" }, { budget_usd: "0.00" },
    { budget_usd: "-1" }, { budget_usd: "1e3" }, { budget_usd: "" }, { budget_usd: "가" },
  ])("잘못된 허용 요청을 거부한다 %o", async invalid => {
    const before = await client.listGrants("key-1");
    await expect(client.createGrant("key-1", { ...grantInput(), ...invalid } as CreateGrant))
      .rejects.toMatchObject({ status: 422, code: "invalid_request" });
    expect(await client.listGrants("key-1")).toEqual(before);
  });

  it.each([{ tenant_id: "other" }, { project_key: "FOOD" }])("세션 범위 불일치를 거부한다 %o", async scope => {
    await expect(client.createGrant("key-1", { ...grantInput(), ...scope }))
      .rejects.toMatchObject({ status: 403, code: "scope_mismatch" });
  });

  it.each([undefined, "", "  "])("모든 쓰기에서 비밀번호 누락 또는 공백을 거부한다 %o", async password => {
    const auth = { ...confirm, password: password as string };
    const error = { status: 403, code: "password_required" };
    await expect(client.registerKey({
      kind: "internal_generated", alias: "demo-new", display_name: "새 키", provider: "qwen", password: auth.password,
    })).rejects.toMatchObject(error);
    for (const change of changes) {
      await expect(client.updateKey("key-1", { ...change, ...auth })).rejects.toMatchObject(error);
    }
    await expect(client.revokeGrant("key-1", "grant-1", auth)).rejects.toMatchObject(error);
    await expect(client.createGrant("key-1", { ...grantInput(), password: auth.password })).rejects.toMatchObject(error);
  });

  it("같은 키에서는 활성, 소진, 정지 및 정산 대기 허용이 중복되지 않고 다른 키에서는 허용된다", async () => {
    const input = grantInput();
    const before = await client.listGrants("key-1");
    for (const grant of before) {
      await expect(client.createGrant("key-1", {
        ...input, session_id: grant.session_id, project_key: grant.project_key,
      })).rejects.toMatchObject({ status: 409, code: "grant_exists" });
    }
    expect(await client.listGrants("key-1")).toEqual(before);
    const key = await client.registerKey({
      provider: "qwen", kind: "external_registered", alias: "demo-qwen", display_name: "모의 키", password: confirm.password,
    });
    await client.updateKey(key.id, { ...confirm, action: "enable" });
    const grant = await client.createGrant(key.id, input);
    expect(grant).toMatchObject({ effective_status: "active", prior_pending_count: 0 });
    await expect(client.createGrant(key.id, input)).rejects.toMatchObject({ status: 409, code: "grant_exists" });
  });

  it("만료된 허용도 중복을 차단하고 회수할 수 있다", async () => {
    await client.revokeGrant("key-1", "grant-3", confirm);
    const input = { ...grantInput(), expires_at: new Date(Date.now() + 60_000).toISOString() };
    const grant = await client.createGrant("key-1", input);
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(Date.parse(input.expires_at) + 1));
      expect((await client.listGrants("key-1")).at(-1)?.effective_status).toBe("expired");
      await expect(client.createGrant("key-1", grantInput())).rejects.toMatchObject({ status: 409, code: "grant_exists" });
      expect((await client.revokeGrant("key-1", grant.id, confirm)).effective_status).toBe("revoked");
    } finally {
      vi.useRealTimers();
    }
  });

  it("사용액과 예약액이 예산에 정확히 도달한 허용도 회수할 수 있다", async () => {
    const grant = (await client.listGrants("key-1"))[1];
    expect(grant).toMatchObject({
      used_budget_usd: "0.10", reserved_budget_usd: "0.20", budget_usd: "0.30", effective_status: "exhausted",
    });
    expect((await loaded(client)).html).toContain("한도 소진");
    const revoked = await client.revokeGrant("key-1", grant.id, confirm);
    expect(revoked).toEqual({ ...grant, status: "revoked", effective_status: "revoked", revision: 2 });
  });

  it("공식 단가를 확인한 Qwen 세 모델만 조회와 선택에 사용한다", async () => {
    const common = { provider: "qwen", max_input_tokens: 256000, verified_on: "2026-12-31" };
    const expected = [
      { ...common, model: "qwen-plus", input_usd_per_mtok: "0.4", output_usd_per_mtok: "4" },
      { ...common, model: "qwen3.5-plus", input_usd_per_mtok: "0.4", output_usd_per_mtok: "2.4" },
      { ...common, model: "qwen-flash", input_usd_per_mtok: "0.05", output_usd_per_mtok: "0.4" },
    ];
    const models = await client.listUsableModels();
    expect(models).toEqual(expected);
    models[0].model = "변경";
    expect(await client.listUsableModels("qwen")).toEqual(expected);
    (await loaded(client)).button("새 허용").onClick!();
    const { controls, html } = render(client);
    expect(controls.filter(item => item.props.name === "models").map(item => item.props.value))
      .toEqual(expected.map(item => item.model));
    for (const item of expected) {
      expect(html).toContain(`입력 $${item.input_usd_per_mtok} / 출력 $${item.output_usd_per_mtok} / 1M토큰`);
    }
    expect(html.match(/최대 입력 256,000 토큰/g)).toHaveLength(3);
    expect(html.match(/2026-12-31 확인/g)).toHaveLength(3);
  });

  it.each(["openai", "groq", "openrouter", "kimi", "minimax", "mistral"] as const)(
    "공식 단가가 미확인인 %s는 활성 키에서도 허용을 차단한다", async provider => {
      expect(await client.listUsableModels(provider)).toEqual([]);
      const key = provider === "openai" ? (await client.listKeys())[1] : await client.registerKey({
        provider, alias: "demo-provider", display_name: "모의 공급자", kind: "external_registered", password: confirm.password,
      });
      await client.updateKey(key.id, { ...confirm, action: "enable" });
      (await loaded(client)).button(key.display_name).onClick!();
      const view = await loaded(client);
      expect(view.button("새 허용").disabled).toBe(true);
      expect(view.html).toContain("공식 단가표에 등재된 사용 가능 모델이 없습니다(budget_unverified) — 단가·출력 상한 대조 완료 전까지 허용을 생성할 수 없습니다.");
      await expect(client.createGrant(key.id, grantInput())).rejects.toMatchObject({ status: 422, code: "budget_unverified" });
      expect(await client.listGrants(key.id)).toEqual([]);
    },
  );

  it.each(["qwen-demo", "gpt-4o-mini"])("Qwen 목록 밖의 %s가 한 개라도 있으면 거부한다", async model => {
    const before = await client.listGrants("key-1");
    await expect(client.createGrant("key-1", { ...grantInput(), models: ["qwen-plus", model] }))
      .rejects.toMatchObject({ status: 422, code: "budget_unverified" });
    expect(await client.listGrants("key-1")).toEqual(before);
  });

  it("정지된 허용은 회수 전까지 중복을 막고 회수 후 새 허용을 생성할 수 있다", async () => {
    const before = (await client.listGrants("key-1"))[2];
    expect(before).toMatchObject({
      id: "grant-3", session_id: "aads0002-demo", session_title: "주간 보고", project_key: "AADS",
      models: ["qwen3.5-plus"], purposes: ["chat"], status: "active", effective_status: "suspended",
      used_calls: 5, budget_usd: "5.00", used_budget_usd: "0.80", reserved_budget_usd: "0.00", settlement_pending_count: 0,
    });
    expect(before).not.toHaveProperty("suspended");
    await expect(client.createGrant("key-1", grantInput())).rejects.toMatchObject({ status: 409, code: "grant_exists" });
    const revoked = await client.revokeGrant("key-1", before.id, confirm);
    expect(revoked).toEqual({ ...before, status: "revoked", effective_status: "revoked", revision: 2 });
    const next = await client.createGrant("key-1", grantInput());
    expect(next).toMatchObject({ session_id: before.session_id, effective_status: "active", prior_pending_count: 0 });
    expect(next.id).not.toBe(before.id);
  });

  it("회수, 키 사용 불가, 정지, 정산 대기, 만료, 소진, 활성 순으로 판정한다", async () => {
    const [key] = await client.listKeys();
    const [, exhausted] = await client.listGrants("key-1");
    const expired = { ...exhausted, expires_at: new Date(Date.now()).toISOString() };
    const pending = { ...expired, settlement_pending_count: 2 };
    const suspended = { ...pending, suspended: true };
    const disabled = { ...key, status: "disabled" as const };
    expect(grantStatus({ ...suspended, status: "revoked" }, disabled)).toBe("revoked");
    expect(grantStatus(suspended, disabled)).toBe("key_unavailable");
    expect(grantStatus(suspended, { ...key, expires_at: expired.expires_at })).toBe("key_unavailable");
    expect(grantStatus(suspended, key)).toBe("suspended");
    expect(grantStatus(pending, key)).toBe("settlement_pending");
    expect(grantStatus(expired, key)).toBe("expired");
    expect(grantStatus(exhausted, key)).toBe("exhausted");
    expect(grantStatus({ ...exhausted, budget_usd: "0.30000000000000000001" }, key)).toBe("active");
    expect(grantStatus({ ...exhausted, budget_usd: "1", used_calls: exhausted.max_calls }, key)).toBe("exhausted");
  });

  it("비활성 및 폐기된 키는 허용을 만들 수 없다", async () => {
    await expect(client.createGrant("key-2", grantInput())).rejects.toMatchObject({ status: 409, code: "key_unavailable" });
    await client.updateKey("key-1", { ...confirm, action: "revoke", confirm_alias: "demo-ops" });
    await expect(client.createGrant("key-1", grantInput())).rejects.toMatchObject({ status: 409, code: "key_revoked" });
  });

  it("정산 대기 허용을 회수하고 재인증하면 기존 예약과 미정산 건수를 보존한다", async () => {
    const before = (await client.listGrants("key-1"))[0];
    await expect(client.revokeGrant("key-1", "grant-1", { ...confirm, password: "" })).rejects.toMatchObject({ code: "password_required" });
    await expect(client.revokeGrant("key-1", "grant-1", { ...confirm, expected_revision: 2 }))
      .rejects.toMatchObject({ status: 409, code: "revision_conflict" });
    (await loaded(client)).button("회수").onClick!();
    const view = render(client);
    expect(view.html).toContain("관리자 비밀번호 재확인");
    await view.controls.find(item => item.props.onConfirm)!.props.onConfirm!(form());
    expect((await client.listGrants("key-1"))[0]).toEqual({
      ...before, status: "revoked", effective_status: "revoked", revision: 2,
    });
    render(client).button("새 허용").onClick!();
    const data = form({ session_id: before.session_id, max_calls: "31", budget_usd: "10.00", expires_at: "2099-01-01T00:00" });
    data.append("models", "qwen-plus");
    data.append("purposes", "chat");
    await render(client).controls.find(item => item.props.onConfirm)!.props.onConfirm!(data);
    const next = (await client.listGrants("key-1")).at(-1)!;
    expect(next).toMatchObject({ prior_pending_count: 2, settlement_pending_count: 0, effective_status: "active" });
    expect(render(client).html).toContain("이전 회수 허용 미정산 건수: 2건");
    await client.revokeGrant("key-1", next.id, confirm);
    const third = await client.createGrant("key-1", { ...grantInput(), session_id: before.session_id });
    expect(third.prior_pending_count).toBe(2);
  });
});
