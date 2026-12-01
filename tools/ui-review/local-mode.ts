/** Switch the previously prepared local review target, without changing DB or storage. */
import { access, readFile, realpath } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createLauncher } from "./launcher-core.ts";
import { apiEnvironment } from "./safety.ts";
import { diagnostic } from "./errors.ts";
import type { State } from "./safety.ts";

type TargetModule = typeof import("./target.ts");
type WorkspaceModule = typeof import("./workspace.ts");
type FilesModule = typeof import("./files.ts");

const sourceRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const parent = dirname(sourceRoot);
const managed = basename(sourceRoot) === "repo" && basename(parent) === "outfoot-dev" && basename(dirname(parent)) === ".local";
const ownerRoot = managed ? dirname(dirname(parent)) : sourceRoot;
const ownerModule = (file: string) => pathToFileURL(join(ownerRoot, "tools/ui-review", file)).href;

async function main(): Promise<void> {
  const mode = process.argv[2];
  if ((mode !== "dev" && mode !== "review") || process.argv.length !== (mode === "dev" ? 3 : 4)) {
    throw Error("UI23_DEV_MODE");
  }
  if (process.env.NODE_OPTIONS !== undefined || await realpath(sourceRoot) !== sourceRoot ||
      await realpath(ownerRoot) !== ownerRoot) throw Error("UI23_DEV_ROOT");

  const { createReviewTarget } = await import(ownerModule("target.ts")) as TargetModule;
  const { withWorkspaceLock } = await import(ownerModule("workspace.ts")) as WorkspaceModule;
  const { withLock, checkDirectory, privateRead } = await import(ownerModule("files.ts")) as FilesModule;
  const target = createReviewTarget("ui23");
  if (target.root !== ownerRoot || target.dir !== join(ownerRoot, ".local/ui23-review")) throw Error("UI23_DEV_ROOT");
  if (managed) await checkDirectory(parent);
  const build = mode === "review" ? resolve(process.argv[3]!) : undefined;
  if (build && (dirname(build) !== join(sourceRoot, ".local/review-builds") ||
      !/^build-[A-Za-z0-9]+$/.test(basename(build)) || await realpath(build) !== build)) {
    throw Error("UI23_REVIEW_BUILD_PATH");
  }
  const webRoot = build ? join(build, "web") : "";
  const apiEntry = build ? join(build, "api/index.js") : "";
  const ensureTarget = async (state: State) => {
    if (!state.prepared) throw Error("UI23_NOT_PREPARED");
    await target.attest(state);
    await target.certificates();
    const db = await target.connect(state, "outfoot_bootstrap", true);
    await db.end({ timeout: 2 });
  };
  if (mode === "dev") {
    for (const file of ["apps/api/src/index.ts", "apps/web/vite.node.dev.config.ts"]) await access(join(sourceRoot, file));
    // Check direct TypeScript imports before stopping the old API.
    await import(pathToFileURL(join(sourceRoot, "apps/api/src/composition.ts")).href);
  } else {
    if (await realpath(apiEntry) !== apiEntry || await realpath(webRoot) !== webRoot) throw Error("UI23_REVIEW_BUILD_PATH");
    const marker = JSON.parse(await readFile(join(webRoot, "outfoot-build.json"), "utf8"));
    if (marker.platform !== "node" || marker.version !== 1) throw Error("UI23_WEB_BUILD");
  }
  const launcher = createLauncher({
    root: sourceRoot, dir: target.dir,
    startLock: work => withWorkspaceLock(target.root, () => withLock(target.dir, work)),
    preflight: ensureTarget,
    program: (state: State) => ({
      cwd: sourceRoot,
      args: mode === "dev"
        ? ["--experimental-transform-types", "--no-warnings", join(sourceRoot, "tools/ui-review/local-dev-process.ts")]
        : [apiEntry],
      env: {
        ...apiEnvironment(state, target.dir, webRoot),
        OPENAI_API_KEY: process.env.OPENAI_API_KEY,
        OPENAI_MODEL: process.env.OPENAI_MODEL,
        OUTFOOT_CARE_EXTERNAL_DATA_APPROVED: process.env.OUTFOOT_CARE_EXTERNAL_DATA_APPROVED,
        OUTFOOT_CARE_INCLUDE_FREE_TEXT: process.env.OUTFOOT_CARE_INCLUDE_FREE_TEXT,
      },
    }),
    startupWaitMs: 1500,
  });

  let bound: State | undefined;
  await withWorkspaceLock(target.root, async () => withLock(target.dir, async () => {
    const state = await target.load();
    await ensureTarget(state);
    // A source checkout must match the schema bound to the shared API config.
    const { migrationFiles } = await import("../../db/postgres/tools/migrate.ts");
    const files = (await migrationFiles()).map(({name,sha256})=>({name,sha256}));
    const configured = JSON.parse(await privateRead(join(target.dir, "api.json")));
    if (JSON.stringify(files) !== JSON.stringify(configured.expectedMigrations)) throw Error("UI23_DEV_MIGRATION_DRIFT");
    await launcher.stopRuntime(state);
    if (await launcher.runtimeStatus(state)) throw Error("UI23_DEV_RUNTIME_PRESENT");
    bound = state;
  }));
  if (!bound) throw Error("UI23_DEV_TARGET");
  console.log(JSON.stringify({ mode, origin: `http://127.0.0.1:${bound.ports.api}`, project: bound.project }));
  await launcher.serve(bound);
}

try { await main(); }
catch (error) {
  console.error(JSON.stringify({ event: "UI23_MODE_FAILED", error: diagnostic(error) }));
  process.exitCode = 1;
}
