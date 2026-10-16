// 로컬 스케줄러만 구성합니다. 키는 Vault와 Git 제외 .env에 저장하고 출력하지 않습니다.
import { randomBytes } from "node:crypto";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import postgres from "postgres";
import { isMain, readLocalSupabase } from "./local-supabase.mjs";

export async function configureFootprintLocal({ active = false } = {}) {
  const local = readLocalSupabase();
  if (!local.ok) throw new Error("로컬 Supabase 설정 확인 필요");
  const envPath = "supabase/functions/.env";
  const original = readFileSync(envPath, "utf8");
  if (!/^APP_ENV=local\s*$/m.test(original)) throw new Error("APP_ENV=local 필요");
  const project = readFileSync("supabase/config.toml", "utf8").match(/^project_id\s*=\s*"([a-zA-Z0-9_-]+)"/m)?.[1];
  if (!project) throw new Error("로컬 project_id 확인 필요");
  const previous = original.match(/^FOOTPRINT_RUNNER_KEY=([a-f0-9]{64})\s*$/m)?.[1];
  const key = previous ?? randomBytes(32).toString("hex");
  const sql = postgres(local.dbUrl, { max: 1, onnotice: () => undefined, connect_timeout: 5 });
  try {
    await sql.begin(async tx => {
      for (const [name, value] of [["outfoot_footprint_runner_key", key], ["outfoot_footprint_endpoint", `http://supabase_kong_${project}:8000/functions/v1/api/v1/internal/footprint-jobs/run`]]) {
        const [existing] = await tx`select id from vault.secrets where name = ${name}`;
        if (existing) await tx`select vault.update_secret(${existing.id}::uuid,${value},${name})`;
        else await tx`select vault.create_secret(${value},${name})`;
      }
      await tx`select cron.alter_job(job_id := jobid, active := ${active}) from cron.job where jobname = 'outfoot-footprint-worker'`;
    });
    const base = original.split(/\r?\n/).filter(line => !/^(FOOTPRINT_RUNNER_KEY|FOOTPRINT_MOCK_ENABLED)=/.test(line)).join("\n").trimEnd();
    writeFileSync(envPath, `${base}\nFOOTPRINT_RUNNER_KEY=${key}\nFOOTPRINT_MOCK_ENABLED=true\n`, { mode: 0o600 });
    chmodSync(envPath, 0o600);
    console.log(`로컬 발도장 실행기 설정 완료 · 주기 호출 ${active ? "활성" : "비활성"} · 함수 재기동 필요`);
  } finally { await sql.end(); }
}
if (isMain(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== "--enable")) { console.error("허용 옵션: --enable"); process.exitCode = 2; }
  else try { await configureFootprintLocal({ active: args.includes("--enable") }); }
  catch { console.error("로컬 발도장 실행기 설정 미완료(키/접속값 비공개)"); process.exitCode = 2; }
}
