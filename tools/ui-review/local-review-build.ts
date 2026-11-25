import { spawn } from "node:child_process";
import { mkdir, mkdtemp } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const web = join(root, "apps/web");

async function run(bin: string, args: string[], cwd: string, env: NodeJS.ProcessEnv): Promise<void> {
  await new Promise<void>((done, fail) => {
    const child = spawn(bin, args, { cwd, env, stdio: "inherit" });
    const forward = (signal: NodeJS.Signals) => child.kill(signal);
    process.on("SIGINT", forward);
    process.on("SIGTERM", forward);
    const cleanup = () => {
      process.off("SIGINT", forward);
      process.off("SIGTERM", forward);
    };
    child.once("error", () => { cleanup(); fail(Error("UI23_REVIEW_BUILD_PROCESS")); });
    child.once("exit", code => {
      cleanup();
      if (code === 0) done();
      else fail(Error("UI23_REVIEW_BUILD_FAILED"));
    });
  });
}

try {
  if (process.env.NODE_OPTIONS !== undefined) throw Error("UI23_REVIEW_NODE_OPTIONS");
  const builds = join(root, ".local/review-builds");
  await mkdir(builds, { recursive: true, mode: 0o700 });
  const build = await mkdtemp(join(builds, "build-"));
  const apiOut = join(build, "api");
  const webOut = join(build, "web");

  await run("npm", ["run", "api:build"], root, { ...process.env, OUTFOOT_API_BUILD_DIR: apiOut });
  await run("npm", ["run", "typecheck", "--workspace", "@outfoot/web"], root, process.env);
  const vite = join(dirname(createRequire(join(web, "package.json")).resolve("vite/package.json")), "bin", "vite.js");
  await run(process.execPath, [vite, "build", "--config", "vite.node.config.ts", "--mode", "node", "--outDir", webOut], web, {
    ...process.env,
    OUTFOOT_SYNTHETIC_ENVIRONMENT: "true",
  });
  await run(process.execPath, ["scripts/check-web-bundle.mjs", webOut], root, process.env);
  await run(process.execPath, ["--experimental-transform-types", "--no-warnings", "tools/ui-review/local-mode.ts", "review", build], root, process.env);
} catch (error) {
  console.error(error instanceof Error ? error.message : "UI23_REVIEW_BUILD_FAILED");
  process.exitCode = 1;
}
