import { describe, expect, it, vi } from "vitest";
import { readWebConfig, readAuthConfig, WebConfigError } from "./config";
import { z } from "zod";
import { ApiError, onAuthFailure, requestData } from "./http";
import { getMe } from "./me";
import { StaffAuthUnavailableError } from "./auth";
import { getApiHealth } from "./system";

const config = { apiBaseUrl: "http://127.0.0.1:54321/functions/v1/api/v1" };
const respond = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })) as unknown as typeof fetch;

describe("web service boundary", () => {
  it("uses only same-origin API in Node mode and refuses legacy Auth configuration", () => {
    const env = { VITE_PLATFORM: "node" as const, VITE_API_BASE_URL: "https://old.example/api", VITE_SUPABASE_URL: "https://old.example", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_synthetic", VITE_AUTH_EMAIL_DOMAIN: "staff.test" };
    expect(readWebConfig(env)).toEqual({ apiBaseUrl: "/api/v1" });
    expect(() => readAuthConfig(env)).toThrow(/NODE_AUTH_NOT_CONNECTED/);
  });

  it("reports a missing or invalid API base URL clearly", () => {
    expect(() => readWebConfig({})).toThrow(WebConfigError);
    expect(() => readWebConfig({ VITE_API_BASE_URL: "not a url" })).toThrow(/VITE_API_BASE_URL/);
    expect(readWebConfig({ VITE_API_BASE_URL: "https://project.supabase.co/functions/v1/api/v1/" }).apiBaseUrl).toBe("https://project.supabase.co/functions/v1/api/v1");
  });

  it("validates the health payload with the shared contract", async () => {
    const health = { ok: true, service: "outfoot-api", runtime: "supabase-edge", integrations: { database: "NOT_CONNECTED", auth: "NOT_CONNECTED", storage: "NOT_CONNECTED", ai: "mock" } };
    let calledUrl = "";
    const fetcher = (async (url: string) => { calledUrl = url; return new Response(JSON.stringify({ data: health }), { status: 200 }); }) as unknown as typeof fetch;
    await expect(getApiHealth({ config, fetcher })).resolves.toEqual(health);
    expect(calledUrl).toBe(`${config.apiBaseUrl}/health`);
    // 연결 성공을 주장하는 응답은 계약 위반으로 거부합니다.
    const connected = { ...health, integrations: { ...health.integrations, database: "CONNECTED" } };
    await expect(getApiHealth({ config, fetcher: respond(200, { data: connected }) })).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });

  it("maps the error envelope and network failures", async () => {
    const error = { error: { code: "CONFIG_INVALID", message: "서버 설정을 확인해야 합니다.", requestId: "req-1" } };
    await expect(getApiHealth({ config, fetcher: respond(500, error) })).rejects.toMatchObject({ status: 500, code: "CONFIG_INVALID", requestId: "req-1" });
    const offline = (async () => { throw new TypeError("network"); }) as unknown as typeof fetch;
    await expect(getApiHealth({ config, fetcher: offline })).rejects.toBeInstanceOf(ApiError);
    await expect(getApiHealth({ config, fetcher: offline })).rejects.toMatchObject({ code: "NETWORK_ERROR" });
  });
});

describe("staff token on business API calls", () => {
  const me = {
    user: { id: "00000000-0000-4000-8000-000000000011", loginId: "practitioner.kim", displayName: "시술자 김", role: "PRACTITIONER", status: "ACTIVE", passwordChangeRequired: false },
    organization: { id: "00000000-0000-4000-8000-000000000001", name: "OUTFOOT 합성 기관" },
  };

  it("attaches the staff access token to staff routes and none to health", async () => {
    const seen: Array<string | null> = [];
    const fetcher = (async (_url: string, init?: RequestInit) => {
      seen.push(new Headers(init?.headers).get("authorization"));
      return new Response(JSON.stringify({ data: _url.endsWith("/me") ? me : { ok: true, service: "outfoot-api", runtime: "supabase-edge", integrations: { database: "CONFIGURED", auth: "CONFIGURED", storage: "NOT_CONNECTED", ai: "mock" } } }), { status: 200 });
    }) as unknown as typeof fetch;
    await expect(getMe({ config, fetcher, tokenProvider: async () => "access-token" })).resolves.toEqual(me);
    await getApiHealth({ config, fetcher });
    expect(seen).toEqual(["Bearer access-token", null]);
  });

  it("does not call the API without a session and reports AUTH_INVALID", async () => {
    const fetcher = vi.fn() as unknown as typeof fetch;
    const failures: string[] = [];
    const stop = onAuthFailure((code) => failures.push(code));
    await expect(requestData("/me", z.unknown(), { config, fetcher, tokenProvider: async () => null })).rejects.toMatchObject({ status: 401, code: "AUTH_INVALID" });
    expect(fetcher).not.toHaveBeenCalled();
    expect(failures).toEqual(["AUTH_INVALID"]);
    stop();
  });

  it("notifies AUTH_INVALID and ACCOUNT_DISABLED responses, but not FORBIDDEN or opted-out calls", async () => {
    const failures: string[] = [];
    const stop = onAuthFailure((code) => failures.push(code));
    const tokenProvider = async () => "access-token";
    const error = (code: string) => ({ error: { code, message: "합성 오류", requestId: "req-1" } });
    await expect(requestData("/me", z.unknown(), { config, tokenProvider, fetcher: respond(401, error("AUTH_INVALID")) })).rejects.toMatchObject({ code: "AUTH_INVALID" });
    await expect(requestData("/me", z.unknown(), { config, tokenProvider, fetcher: respond(403, error("ACCOUNT_DISABLED")) })).rejects.toMatchObject({ code: "ACCOUNT_DISABLED" });
    await expect(requestData("/x", z.unknown(), { config, tokenProvider, fetcher: respond(403, error("FORBIDDEN")) })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(requestData("/me", z.unknown(), { config, tokenProvider, fetcher: respond(401, error("AUTH_INVALID")), notifyAuthFailure: false })).rejects.toMatchObject({ code: "AUTH_INVALID" });
    expect(failures).toEqual(["AUTH_INVALID", "ACCOUNT_DISABLED"]);
    stop();
  });

  it("rejects a /me payload that claims an inactive user", async () => {
    const inactive = { ...me, user: { ...me.user, status: "INACTIVE" } };
    await expect(getMe({ config, tokenProvider: async () => "t", fetcher: respond(200, { data: inactive }) })).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });

  it("treats a token refresh outage as a network error without signing the user out", async () => {
    const fetcher = vi.fn() as unknown as typeof fetch;
    const failures: string[] = [];
    const stop = onAuthFailure((code) => failures.push(code));
    await expect(requestData("/me", z.unknown(), { config, fetcher, tokenProvider: async () => { throw new StaffAuthUnavailableError(); } }))
      .rejects.toMatchObject({ status: 0, code: "NETWORK_ERROR" });
    expect(fetcher).not.toHaveBeenCalled();
    expect(failures).toEqual([]);
    stop();
  });
});
