// T09 로컬 전용 준비: 서명 URL의 token이 Kong 요청 로그에 저장되지 않게 합니다.
// 기존 로그·DB·객체는 지우지 않습니다. 정상 reload로 이미 처리 중인 요청은 강제 종료하지 않습니다.
// Storage 자체 token 마스킹과 업무 API 구조 로그·DB 감사는 별도로 유지합니다.
// 컨테이너 재생성/다른 reload 뒤에는 다시 확인합니다. READY는 생성 설정 확인이며 실제 요청 로그 검사를 대신하지 않습니다.
// 최초 확인한 로컬 기본값: proxy_access_log=logs/access.log, proxy_error_log=logs/error.log, log_level=notice.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { isMain } from "./local-supabase.mjs";

const projectId = "outfoot_analysis_mvp";
const containerName = `supabase_kong_${projectId}`;
const imageName = "public.ecr.aws/supabase/kong:2.8.1";
const nginxConfig = "/usr/local/kong/nginx-kong.conf";
const nginxTemplate = "/home/kong/custom_nginx.template";
const inspectFormat = '{"id":{{json .Id}},"name":{{json .Name}},"image":{{json .Config.Image}},"project":{{json (index .Config.Labels "com.supabase.cli.project")}},"running":{{json .State.Running}}}';
const result = (code, changed = false) => ({ ok: code === "READY", code, changed, exitCode: code === "READY" ? 0 : 2 });

function command(deps, args, timeout = 15000) {
  try {
    const response = (deps.runCommand ?? spawnSync)("docker", args, {
      encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout, maxBuffer: 1024 * 1024,
    });
    if (response.error || response.signal || response.status !== 0 || typeof response.stdout !== "string") return null;
    return response.stdout;
  } catch { return null; }
}

function discoverTarget(deps) {
  try {
    const config = (deps.readProjectConfig ?? (() => readFileSync(new URL("../supabase/config.toml", import.meta.url), "utf8")))();
    const ids = [...config.matchAll(/^\s*project_id\s*=\s*"([^"]+)"\s*(?:#.*)?$/gm)];
    if (ids.length !== 1 || ids[0][1] !== projectId) return { failure: result("PROJECT_MISMATCH") };
  } catch { return { failure: result("PROJECT_UNAVAILABLE") }; }
  // context inspect는 로컬 Docker 설정을 읽습니다. 이후 명령은 확인한 Unix 소켓에 명시 고정합니다.
  const context = command(deps, ["context", "inspect", "--format", "{{json .Endpoints.docker.Host}}"]);
  if (context === null) return { failure: result("DOCKER_UNAVAILABLE") };
  let endpoint;
  try { endpoint = JSON.parse(context); } catch { return { failure: result("DOCKER_UNAVAILABLE") }; }
  if (typeof endpoint !== "string" || !/^unix:\/\/\/[^\s?#]+$/.test(endpoint)) return { failure: result("DOCKER_NOT_LOCAL") };
  const prefix = ["--host", endpoint];
  const raw = command(deps, [...prefix, "inspect", "--format", inspectFormat, containerName]);
  if (raw === null) return { failure: result("GATEWAY_UNAVAILABLE") };
  let identity;
  try { identity = JSON.parse(raw); } catch { return { failure: result("GATEWAY_UNAVAILABLE") }; }
  if (!identity || !/^[a-f0-9]{64}$/.test(identity.id ?? "") || identity.name !== `/${containerName}` ||
      identity.image !== imageName || identity.project !== projectId || identity.running !== true) {
    return { failure: result("GATEWAY_MISMATCH") };
  }
  return { prefix, id: identity.id };
}

function logDirectives(text) {
  const directives = [];
  for (const line of text.split(/\r?\n/)) {
    if (!/\b(?:access_log|error_log)\b/.test(line)) continue;
    const match = line.match(/^\s*(access_log|error_log)\s+([^;]+);\s*$/);
    if (!match) return null;
    directives.push({ kind: match[1], value: match[2].trim() });
  }
  return directives;
}

/** 생성된 Kong 설정만 판정합니다. 관리자·메일 템플릿 로그 설정은 변경 대상이 아닙니다. */
export function assessKongProxyLogging(config) {
  if (typeof config !== "string") return "CONFIG_UNVERIFIED";
  const clean = config.replace(/#.*$/gm, "");
  const sections = clean.split(/^\s*server\s*\{\s*$/m);
  const proxy = sections.slice(1).filter(section => /^\s*server_name\s+kong\s*;\s*$/m.test(section));
  if (proxy.length !== 1 || !/^\}\s*$/m.test(proxy[0]) || /^\s*include\s/m.test(sections[0] + proxy[0])) return "CONFIG_UNVERIFIED";
  const inherited = logDirectives(sections[0]);
  const direct = logDirectives(proxy[0]);
  if (!inherited || !direct) return "CONFIG_UNVERIFIED";
  const inheritedErrors = inherited.filter(item => item.kind === "error_log");
  const access = direct.filter(item => item.kind === "access_log");
  const errors = direct.filter(item => item.kind === "error_log");
  if (!inheritedErrors.length || !access.length || !errors.length) return "CONFIG_UNVERIFIED";
  const nullError = item => /^\/dev\/null(?:\s+(?:debug|info|notice|warn|error|crit|alert|emerg))?$/.test(item.value);
  return access.every(item => item.value === "off") && [...inheritedErrors, ...errors].every(nullError)
    ? "READY" : "GATEWAY_LOGGING_ENABLED";
}

function inspectConfig(deps, target) {
  const config = command(deps, [...target.prefix, "exec", target.id, "cat", nginxConfig]);
  return result(config === null ? "CONFIG_UNAVAILABLE" : assessKongProxyLogging(config));
}

/** 읽기 전용 상태 확인. 실패 결과에 명령 출력·오류·환경값을 포함하지 않습니다. */
export function checkLocalStorageLogging(deps = {}) {
  const target = discoverTarget(deps);
  return target.failure ?? inspectConfig(deps, target);
}

/** 로컬 Kong만 정상 reload한 뒤 같은 컨테이너의 생성 설정을 다시 확인합니다. */
export function prepareLocalStorageLogging(deps = {}) {
  const target = discoverTarget(deps);
  if (target.failure) return target.failure;
  const before = inspectConfig(deps, target);
  if (before.ok || before.code !== "GATEWAY_LOGGING_ENABLED") return before;
  if (command(deps, [...target.prefix, "exec", target.id, "test", "-r", nginxTemplate]) === null) return result("TEMPLATE_UNAVAILABLE");
  const reloaded = command(deps, [...target.prefix, "exec", "-e", "KONG_PROXY_ACCESS_LOG=off", "-e", "KONG_PROXY_ERROR_LOG=/dev/null",
    target.id, "kong", "reload", "--nginx-conf", nginxTemplate], 30000);
  if (reloaded === null) return result("RELOAD_UNCONFIRMED");
  const after = inspectConfig(deps, target);
  return { ...after, changed: true };
}

export function runLocalStorageLogging(argv = [], deps = {}) {
  const out = deps.out ?? console.log;
  const checked = argv.length === 0 ? prepareLocalStorageLogging(deps)
    : argv.length === 1 && argv[0] === "--check" ? checkLocalStorageLogging(deps) : result("INVALID_ARGUMENTS");
  out(`${checked.ok ? "PASS" : "INCOMPLETE"} 로컬 Storage용 Kong 로그 설정 · ${checked.code} · 종료 코드 ${checked.exitCode}`);
  return checked;
}

if (isMain(import.meta.url)) process.exitCode = runLocalStorageLogging(process.argv.slice(2)).exitCode;
