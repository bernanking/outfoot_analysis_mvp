import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { once } from "node:events";
import { connect } from "node:net";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { apiErrorResponseSchema, healthResponseSchema } from "@outfoot/contracts";

// 빌드된 JavaScript만 실행합니다. 소스 .ts를 Node의 자동 타입 제거로 실행하면 실패합니다.
const entry = process.env.OUTFOOT_API_BUILD_DIR ? resolve(process.env.OUTFOOT_API_BUILD_DIR,"index.js") : fileURLToPath(new URL("../dist/index.js", import.meta.url));
const canary = "M01_SYNTHETIC_SECRET_CANARY";
const children: { child: ChildProcessWithoutNullStreams; exited: Promise<number | null> }[] = [];
function launch(extra: Record<string, string> = {}) {
  const child = spawn(process.execPath, ["--no-experimental-strip-types", entry], {
    env: { APP_ENV: "local", AI_MODE: "disabled", ALLOWED_ORIGINS: "http://localhost:5173", PORT: "0", SUPABASE_SERVICE_ROLE_KEY: canary, ...extra },
    stdio: "pipe",
  });
  let stdout = ""; let stderr = "";
  const exited = new Promise<number | null>((resolve) => child.once("exit", (code) => resolve(code)));
  const ready = new Promise<number>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Node startup timed out")), 8_000);
    child.once("error", (error) => { clearTimeout(timer); reject(error); });
    child.once("exit", () => { clearTimeout(timer); reject(new Error("Node exited before listening")); });
    child.stdout.on("data", (data: Buffer) => {
      stdout += data.toString();
      for (const line of stdout.split("\n").slice(0, -1)) {
        const item = JSON.parse(line);
        if (item.event === "listening") { clearTimeout(timer); resolve(item.port as number); }
      }
    });
  });
  // 의도한 시작 실패도 await 전에 처리되지 않은 rejection으로 남기지 않습니다.
  void ready.catch(() => undefined);
  child.stderr.on("data", (data: Buffer) => { stderr += data.toString(); });
  child.stdin.end();
  children.push({ child, exited });
  return { child, exited, ready, output: () => ({ stdout, stderr }) };
}
afterEach(async () => {
  for (const { child, exited } of children.splice(0)) {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
      const force = setTimeout(() => child.kill("SIGKILL"), 7_000);
      await exited;
      clearTimeout(force);
    }
  }
});

describe("production JS process (real HTTP, no database)", () => {
  it('refuses a production artifact without all required runtime configuration before opening a port',async()=>{
    const app=launch({APP_ENV:'production',OUTFOOT_INGRESS_MODE:'fixed-https'});
    expect(await app.exited).toBe(1);expect(app.output().stdout).toContain('"startup_failed"');
    expect(app.output().stdout).not.toContain('"listening"');expect(app.output().stderr).toBe('');
  });
  it.each(["fixed-https", "invalid", ""])("fails before listening for unavailable explicit ingress %j", async mode => {
    const app = launch({ APP_ENV: "staging", ALLOWED_ORIGINS: "https://review.example.invalid", OUTFOOT_INGRESS_MODE: mode });
    expect(await app.exited).toBe(1);
    expect(JSON.parse(app.output().stdout)).toEqual({ event: "startup_failed", code: "INGRESS_CONFIG_INVALID" });
    expect(app.output().stderr).toBe("");
    expect(app.output().stdout).not.toContain('"event":"listening"');
  });

  it.each(["SIGINT", "SIGTERM"] as const)("serves the core and closes cleanly after %s", async (signal) => {
    const app = launch();
    const port = await app.ready;
    const url = `http://127.0.0.1:${port}`;
    const health = await fetch(`${url}/api/v1/health`);
    expect(health.status).toBe(200);
    expect(healthResponseSchema.parse((await health.json()).data)).toMatchObject({ runtime: "node", integrations: { auth: "NOT_CONNECTED", database: "NOT_CONNECTED", storage: "NOT_CONNECTED" } });
    for (const [path, method, status, code] of [["me", "GET", 500, "CONFIG_INVALID"], ["internal/ai-jobs/run", "POST", 403, "FORBIDDEN"], ["internal/footprint-jobs/run", "POST", 403, "FORBIDDEN"]] as const) {
      const response = await fetch(`${url}/api/v1/${path}`, { method, headers: { authorization: `Bearer ${canary}` } });
      expect(response.status).toBe(status);
      expect(apiErrorResponseSchema.parse(await response.json()).error.code).toBe(code);
    }
    const socket = connect(port, "127.0.0.1");
    socket.on("error", () => undefined);
    await once(socket, "connect");
    socket.write("GET /api/v1/health HTTP/1.1\r\nHost:"); // 전송을 마치지 않은 헤더
    const closed = new Promise<void>((resolve) => socket.on("close", () => resolve()));
    app.child.kill(signal);
    expect(await app.exited).toBe(0);
    await closed;
    await expect(fetch(`${url}/api/v1/health`)).rejects.toThrow();
    const { stdout, stderr } = app.output();
    expect(stderr).toBe("");
    expect(stdout).not.toContain(canary);
    expect(stdout).toContain('"businessReady":false');
    expect(stdout).toContain('"event":"stopped"');
  });

  it("reports port conflict without stealing the listener or exposing environment values", async () => {
    const first = launch();
    const port = await first.ready;
    const conflict = launch({ PORT: String(port) });
    expect(await conflict.exited).toBe(1);
    expect(JSON.parse(conflict.output().stdout)).toEqual({ event: "startup_failed", code: "PORT_IN_USE" });
    expect(conflict.output().stderr).toBe("");
    expect((await fetch(`http://127.0.0.1:${port}/api/v1/health`)).status).toBe(200);
  });

  it("rejects invalid PORT without logging the value", async () => {
    const app = launch({ PORT: canary });
    expect(await app.exited).toBe(1);
    expect(JSON.parse(app.output().stdout)).toEqual({ event: "startup_failed", code: "PORT_INVALID" });
    expect(app.output().stderr).toBe("");
  });

  it("reads runtime configuration in the production artifact and never claims readiness on invalid configuration", async () => {
    const app = launch({ APP_ENV: canary });
    const port = await app.ready;
    const response = await fetch(`http://127.0.0.1:${port}/api/v1/health`);
    expect(response.status).toBe(500);
    expect(apiErrorResponseSchema.parse(await response.json()).error.code).toBe("CONFIG_INVALID");
    app.child.kill("SIGTERM");
    expect(await app.exited).toBe(0);
    expect(JSON.stringify(app.output())).not.toContain(canary);
  });
});
