import { once } from "node:events";
import { request as httpRequest } from "node:http";
import { connect } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createApiHandler, type ApiLogEntry, type ApiRoute } from "@outfoot/api-core";
import { apiErrorResponseSchema, healthResponseSchema } from "@outfoot/contracts";
import { createNodeHandler, readPort, startNodeServer } from "./server.ts";

const env: Record<string, string> = { APP_ENV: "local", AI_MODE: "disabled", ALLOWED_ORIGINS: "http://localhost:5173" };
const readEnv = (name: string) => env[name];
const running: Awaited<ReturnType<typeof startNodeServer>>[] = [];
afterEach(async () => { await Promise.all(running.splice(0).map((server) => server.close())); });
async function start(handler = createNodeHandler(readEnv, () => undefined)) {
  const server = await startNodeServer({ handler, port: 0, log: () => undefined });
  running.push(server);
  return server;
}
async function error(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  const body = apiErrorResponseSchema.parse(await response.json());
  expect(body.error.code).toBe(code);
  expect(body.error.requestId).toBe(response.headers.get("x-request-id"));
  expect(response.headers.get("cache-control")).toBe("no-store");
}

describe("Node HTTP adapter (no auth or business adapters)", () => {
  it("exposes node liveness with every business integration disconnected", async () => {
    const originalRequest = globalThis.Request;
    const originalResponse = globalThis.Response;
    const server = await start();
    const response = await fetch(`${server.url}/api/v1/health`, { headers: { "x-request-id": "client-supplied" } });
    expect(response.status).toBe(200);
    expect(healthResponseSchema.parse((await response.json()).data)).toEqual({ ok: true, service: "outfoot-api", runtime: "node", integrations: { database: "NOT_CONNECTED", auth: "NOT_CONNECTED", storage: "NOT_CONNECTED", ai: "disabled" } });
    expect(response.headers.get("x-request-id")).toMatch(/^[a-f0-9-]{36}$/);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(globalThis.Request).toBe(originalRequest);
    expect(globalThis.Response).toBe(originalResponse);
  });

  it.each([
    ["GET", "/me", 500, "CONFIG_INVALID"],
    ["POST", "/patients", 500, "CONFIG_INVALID"],
    ["POST", "/public/questionnaire/open", 500, "CONFIG_INVALID"],
    ["POST", "/internal/footprint-jobs/run", 403, "FORBIDDEN"],
    ["POST", "/internal/ai-jobs/run", 403, "FORBIDDEN"],
    ["GET", "/absent", 404, "NOT_FOUND"],
  ])("denies %s %s without credentials or fallback", async (method, path, status, code) => {
    const server = await start();
    await error(await fetch(`${server.url}/api/v1${path}`, { method, headers: { authorization: "Bearer synthetic-not-a-session" } }), status, code);
  });

  it("preserves method and CORS handling", async () => {
    const server = await start();
    const method = await fetch(`${server.url}/api/v1/health`, { method: "POST" });
    expect(method.headers.get("allow")).toBe("GET");
    await error(method, 405, "METHOD_NOT_ALLOWED");
    await error(await fetch(`${server.url}/api/v1/health`, { headers: { origin: "https://untrusted.example" } }), 403, "ORIGIN_NOT_ALLOWED");
    const preflight = await fetch(`${server.url}/api/v1/me`, { method: "OPTIONS", headers: { origin: "http://localhost:5173" } });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
  });

  it("does not turn missing/invalid environment or log content into secret disclosure", async () => {
    const logs: unknown[] = [];
    const canary = "M01_SYNTHETIC_PRIVATE_VALUE";
    const server = await start(createNodeHandler((name) => name === "ALLOWED_ORIGINS" ? env[name] : canary, (entry) => logs.push(entry)));
    await error(await fetch(`${server.url}/api/v1/health?token=${canary}`, { headers: { authorization: `Bearer ${canary}`, "x-request-id": canary } }), 500, "CONFIG_INVALID");
    const valid = await start(createNodeHandler(readEnv, (entry) => logs.push(entry)));
    await error(await fetch(`${valid.url}/api/v1/${canary}`, { method: "POST", body: canary }), 404, "NOT_FOUND");
    expect(logs).toHaveLength(2);
    expect(JSON.stringify(logs)).not.toContain(canary);
    expect(logs[1]).toMatchObject({ route: "unmatched", status: 404, code: "NOT_FOUND" });
    const missing = await start(createNodeHandler(() => undefined, () => undefined));
    await error(await fetch(`${missing.url}/api/v1/health`), 500, "CONFIG_INVALID");
  });

  it("keeps adapter errors in the error DTO without raw exceptions", async () => {
    const logs: unknown[] = [];
    const server = await startNodeServer({ port: 0, log: (entry) => logs.push(entry), handler: async () => { throw new Error("M01_SYNTHETIC_PRIVATE_EXCEPTION"); } });
    running.push(server);
    const response = await fetch(`${server.url}/api/v1/health`);
    await error(response, 500, "INTERNAL_ERROR");
    expect(JSON.stringify(logs)).not.toContain("M01_SYNTHETIC_PRIVATE_EXCEPTION");
  });

  it("fails on port collision and leaves the original listener intact", async () => {
    const server = await start();
    await expect(startNodeServer({ port: server.port, handler: createNodeHandler(readEnv, () => undefined), log: () => undefined })).rejects.toMatchObject({ code: "EADDRINUSE" });
    expect((await fetch(`${server.url}/api/v1/health`)).status).toBe(200);
  });

  it("drains an in-flight request before closing", async () => {
    let finish!: () => void;
    let entered!: () => void;
    const enteredRequest = new Promise<void>((resolve) => { entered = resolve; });
    const responseReady = new Promise<void>((resolve) => { finish = resolve; });
    const server = await start(async () => { entered(); await responseReady; return new Response("finished"); });
    const response = fetch(server.url);
    await enteredRequest;
    const closing = server.close();
    finish();
    expect(await (await response).text()).toBe("finished");
    await closing;
    await expect(fetch(server.url)).rejects.toThrow();
    await server.close();
  });

  it("bounds shutdown of a request that has entered the handler but never finishes uploading", async () => {
    let entered!: () => void;
    const enteredRequest = new Promise<void>((resolve) => { entered = resolve; });
    const server = await start(async (request) => {
      entered();
      try { await request.text(); } catch { /* 종료 시 수신 스트림의 abort는 예상한 결과입니다. */ }
      return new Response(null, { status: 204 });
    });
    const socket = connect(server.port, "127.0.0.1");
    socket.on("error", () => undefined);
    await once(socket, "connect");
    socket.write("POST /api/v1/body HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: 1000\r\n\r\n{");
    const closed = new Promise<void>((resolve) => socket.on("close", () => resolve()));
    await enteredRequest;
    await server.close();
    await closed;
    await expect(fetch(server.url)).rejects.toThrow();
  });

  it.each(["", "-1", "65536", "1.5", "1e3", "private-value", " 5181 "])("rejects an invalid PORT without echoing it: %j", (value) => {
    expect(() => readPort(value)).toThrow("PORT_INVALID");
  });
});

// 본문 파서 전용 테스트 경로입니다. production 진입점에는 테스트 경로/인증 대역을 넣지 않습니다.
// 업무 서비스가 미연결이라 본문 파서 이전에 거부되므로 코어의 실제 readJson을 테스트 경로로 검사합니다.
describe("core body limits over real HTTP", () => {
  const logs: ApiLogEntry[] = [];
  const routes: ApiRoute[] = [
    { name: "test.body", path: "/body", method: "POST", access: "public", handle: async ({ readJson }) => ({ status: 200, body: { data: await readJson() } }) },
    { name: "test.large", path: "/large", method: "POST", access: "questionnaire", maxBodyBytes: 128 * 1024, handle: async ({ readJson }) => ({ status: 200, body: { data: await readJson() } }) },
  ];
  const bodyServer = () => start(createApiHandler({ runtime: "test", readEnv, routes, log: (entry) => logs.push(entry) }));
  it.each([["text/plain", "{}"], ["application/json", "{"], ["application/json", JSON.stringify("가".repeat(6000))]])("rejects invalid type/JSON/UTF-8 byte size through the adapter", async (contentType, body) => {
    const server = await bodyServer();
    await error(await fetch(`${server.url}/api/v1/body`, { method: "POST", headers: { "content-type": contentType }, body }), 400, "VALIDATION_ERROR");
  });
  it("accepts exactly 16 KiB and respects the larger route-specific limit", async () => {
    const server = await bodyServer();
    for (const [path, bytes] of [["body", 16 * 1024], ["large", 128 * 1024]] as const) {
      const value = "x".repeat(bytes - 2);
      const response = await fetch(`${server.url}/api/v1/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(value) });
      expect(response.status).toBe(200);
      expect((await response.json()).data).toBe(value);
      await error(await fetch(`${server.url}/api/v1/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(`${value}x`) }), 400, "VALIDATION_ERROR");
    }
  });
  it("rejects oversized chunked JSON without a Content-Length", async () => {
    const server = await bodyServer();
    const result = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = httpRequest(`${server.url}/api/v1/body`, { method: "POST", headers: { "content-type": "application/json", "transfer-encoding": "chunked" } }, (res) => {
        let body = "";
        res.setEncoding("utf8").on("data", (chunk) => { body += chunk; });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
      });
      req.on("error", reject);
      req.write('"'); req.write("x".repeat(16 * 1024)); req.end('"');
    });
    expect(result.status).toBe(400);
    expect(apiErrorResponseSchema.parse(JSON.parse(result.body)).error.code).toBe("VALIDATION_ERROR");
  });
  it("rejects malformed HTTP/URL safely and closes unfinished sockets within the shutdown grace", async () => {
    const server = await bodyServer();
    const malformed = connect(server.port, "127.0.0.1");
    await once(malformed, "connect");
    const reply = new Promise<string>((resolve) => { let data = ""; malformed.on("data", (chunk) => { data += chunk; }); malformed.on("end", () => resolve(data)); });
    malformed.write("GET /api/v1/health HTTP/1.1\r\nHost: [invalid\r\nConnection: close\r\n\r\n");
    expect(await reply).toContain('"code":"VALIDATION_ERROR"');
    const socket = connect(server.port, "127.0.0.1");
    socket.on("error", () => undefined);
    await once(socket, "connect");
    socket.write("POST /api/v1/body HTTP/1.1\r\nHost: localhost\r\nContent-Length: 1000\r\nContent-Type: application/json\r\n\r\n{");
    const closed = new Promise<void>((resolve) => socket.on("close", () => resolve()));
    await server.close();
    await closed;
    await expect(fetch(server.url)).rejects.toThrow();
  });
});
