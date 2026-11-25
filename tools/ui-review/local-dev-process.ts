import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { createNodeDevConfig, nodeSourceEnvironment } from "./local-dev-config.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const web = join(root, "apps/web");
const children: { child: ChildProcess; exited: Promise<void> }[] = [];
let ending = false;
let reported = false;

function child(args: string[], cwd: string, env: NodeJS.ProcessEnv): void {
  const processChild = spawn(process.execPath, args, { cwd, env, stdio: "ignore" });
  const exited = new Promise<void>(resolve => {
    const onDone = () => {
      resolve();
      if (!ending) void stop(1, "UI23_DEV_CHILD_EXIT");
    };
    processChild.once("error", onDone);
    processChild.once("exit", onDone);
  });
  children.push({ child: processChild, exited });
}

async function stop(code: number, reason?: string): Promise<void> {
  if (ending) return;
  ending = true;
  if (reason) console.log(JSON.stringify({ event: "startup_failed", code: reason }));
  for (const { child } of children) child.kill("SIGTERM");
  const timer = setTimeout(() => {
    for (const { child } of children) if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
  }, 8000);
  try { await Promise.all(children.map(({ exited }) => exited)); }
  finally { clearTimeout(timer); process.exitCode = code; }
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  if (!address || typeof address === "string") throw Error("UI23_DEV_PORT");
  return address.port;
}

async function main(): Promise<void> {
  const publicPort = process.env.PORT;
  const upstreamPort = await freePort();
  createNodeDevConfig(publicPort, String(upstreamPort));
  const origin = `http://127.0.0.1:${publicPort}`;
  if (process.env.APP_ENV !== "local" || process.env.ALLOWED_ORIGINS !== origin) throw Error("UI23_DEV_ORIGIN");

  process.once("SIGINT", () => void stop(0));
  process.once("SIGTERM", () => void stop(0));
  const webRequire = createRequire(join(web, "package.json"));
  const vite = join(dirname(webRequire.resolve("vite/package.json")), "bin", "vite.js");
  child(["--watch", "--experimental-transform-types", "--no-warnings", join(root, "apps/api/src/index.ts")],
    root, nodeSourceEnvironment(process.env, upstreamPort));
  child([vite, "--config", "vite.node.dev.config.ts", "--mode", "development", "--clearScreen", "false"], web, {
    PATH: process.env.PATH,
    NODE_ENV: "development",
    OUTFOOT_DEV_WEB_PORT: publicPort,
    OUTFOOT_DEV_API_PORT: String(upstreamPort),
  });

  const deadline = Date.now() + 20000;
  while (!ending && Date.now() < deadline) {
    try {
      const response = await fetch(origin + "/api/v1/ready", { signal: AbortSignal.timeout(1200) });
      if (response.status === 200 && (await response.json())?.data?.businessReady === true) {
        if (!ending) {
          reported = true;
          console.log(JSON.stringify({ event: "listening", host: "127.0.0.1", port: Number(publicPort) }));
        }
        return;
      }
    } catch { /* The two processes can start in either order. */ }
    await delay(150);
  }
  if (!ending) await stop(1, "UI23_DEV_START_TIMEOUT");
}

await main().catch(() => stop(1, reported ? "UI23_DEV_EXIT" : "UI23_DEV_START_FAILED"));
