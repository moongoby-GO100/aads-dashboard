import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../../src/lib/api";

afterEach(() => vi.unstubAllGlobals());
describe("서버 비밀값 API", () => {
  it("비밀번호 오류 403을 로그인 이동 없이 코드로 반환하고 본문을 노출하지 않는다", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: { code: "invalid_password", message: "private" } }), { status: 403, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await api.generateServerSecret("test/name", "password-value");
    expect(result).toEqual({ ok: false, status: 403, code: "invalid_password", retryAfter: undefined });
    expect(fetchMock.mock.calls[0][0]).toContain("/admin/server-secrets/test%2Fname/generate");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ password: "password-value" });
    expect(JSON.stringify(result)).not.toContain("private");
  });
  it("조회 실패와 Retry-After를 전달한다", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: { code: "too_many_attempts" } }), { status: 429, headers: { "Retry-After": "30" } })));
    expect(await api.getServerSecrets()).toMatchObject({ ok: false, status: 429, code: "too_many_attempts", retryAfter: "30" });
  });
});
