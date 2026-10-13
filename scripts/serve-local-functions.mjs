// 로컬 함수 기동 전 signed URL 로그 조건을 확인하고, 해당 실행에만 파일 기능을 켭니다.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareLocalStorageLogging } from "./local-storage-logging.mjs";
import { isMain, readLocalSupabase } from "./local-supabase.mjs";

export function localFunctionExitCode(code, signal, requestedStop = false) {
  if (Number.isInteger(code)) return code;
  return requestedStop && ["SIGINT", "SIGTERM"].includes(signal) ? 0 : 2;
}
export function serveLocalFunctions() {
  const local = readLocalSupabase();
  if (!local.ok || !prepareLocalStorageLogging().ok) { console.log("로컬 함수 준비 미완료(상태·파일 로그 설정 확인 필요)"); return { exitCode: 2 }; }
  let directory;
  try {
    const original = readFileSync("supabase/functions/.env", "utf8").split(/\r?\n/).filter(line => !/^\s*(?:MEDIA_PUBLIC_STORAGE_URL|MEDIA_SIGNED_URL_LOGGING_SAFE)\s*=/.test(line)).join("\n");
    directory = mkdtempSync(join(tmpdir(), "outfoot-functions-"));
    const envFile = join(directory, ".env");
    writeFileSync(envFile, `${original}\nMEDIA_PUBLIC_STORAGE_URL=${local.apiUrl}/storage/v1\nMEDIA_SIGNED_URL_LOGGING_SAFE=true\n`, { mode: 0o600 });
    const child = spawn("./node_modules/.bin/supabase", ["functions", "serve", "api", "--env-file", envFile], { stdio: ["ignore", "pipe", "pipe"], detached: true });
    let ready = false, requestedStop = false;
    for (const stream of [child.stdout, child.stderr]) stream.on("data", chunk => { if (!ready && /Serving functions|Started supabase|functions\/v1/.test(chunk.toString())) { ready = true; console.log("로컬 함수 실행 준비 완료(파일 로그 조건 확인)"); } });
    const cleanup = () => { if (directory) { rmSync(directory, { recursive: true, force: true }); directory = undefined; } };
    child.on("error", () => { cleanup(); console.log("로컬 함수 실행 실패"); process.exitCode = 2; });
    child.on("exit", (code, signal) => { cleanup(); const result = localFunctionExitCode(code, signal, requestedStop); console.log(`로컬 함수 종료(${result})`); process.exitCode = result; });
    for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { requestedStop = true; try { process.kill(-child.pid, signal); } catch { cleanup(); } });
    return { child, exitCode: 0 };
  } catch { if (directory) rmSync(directory, { recursive: true, force: true }); console.log("로컬 함수 환경 준비 실패"); return { exitCode: 2 }; }
}
if (isMain(import.meta.url)) process.exitCode = serveLocalFunctions().exitCode;
