import assert from "node:assert/strict";
import { test } from "node:test";
import { assessKongProxyLogging, checkLocalStorageLogging, prepareLocalStorageLogging, runLocalStorageLogging } from "./local-storage-logging.mjs";

const canary = "SYNTHETIC_PRIVATE_COMMAND_CANARY";
const localSocket = "unix:///tmp/synthetic-docker.sock";
const id = "a".repeat(64);
const config = (ready = true) => `error_log ${ready ? "/dev/null" : "logs/error.log"} notice;
server {
    server_name kong;
    access_log ${ready ? "off" : "logs/access.log"};
    error_log ${ready ? "/dev/null" : "logs/error.log"} notice;
    location / { proxy_pass http://kong_upstream; }
}
server {
    server_name kong_admin;
    access_log logs/admin_access.log;
    error_log logs/error.log notice;
}
`;

function harness(options = {}) {
  const state = { calls: [], output: [], reloaded: false };
  const identity = { id, name: "/supabase_kong_outfoot_analysis_mvp", image: "public.ecr.aws/supabase/kong:2.8.1", project: "outfoot_analysis_mvp", running: true, ...options.identity };
  const deps = {
    readProjectConfig: () => {
      if (options.projectError) throw new Error(canary);
      return options.projectConfig ?? 'project_id = "outfoot_analysis_mvp"\n[api]\nport = 54321\n';
    },
    out: line => state.output.push(line),
    runCommand: (file, args, commandOptions) => {
      state.calls.push({ file, args, commandOptions });
      const kind = args[0] === "context" ? "context" : args[2] === "inspect" ? "identity"
        : args.includes("reload") ? "reload" : args.includes("test") ? "template" : "config";
      if (options.fail === kind) {
        if (options.throws) throw new Error(canary);
        return { status: options.status ?? 1, signal: options.signal, error: options.error, stdout: canary, stderr: canary };
      }
      let stdout = "";
      if (kind === "context") stdout = JSON.stringify(options.endpoint ?? localSocket);
      if (kind === "identity") stdout = options.identityOutput ?? JSON.stringify(identity);
      if (kind === "config") {
        if (state.reloaded && options.verifyFails) return { status: 1, stdout: canary, stderr: canary };
        stdout = options.configOutput ?? config(Boolean(state.reloaded && !options.reloadIneffective || options.alreadyReady));
      }
      if (kind === "reload") { state.reloaded = true; stdout = canary; }
      return { status: 0, signal: null, stdout, stderr: canary };
    },
  };
  return { state, deps };
}
const noLeak = (value) => assert.equal(JSON.stringify(value).includes(canary), false, "command canary must not appear in results");
const mutationCount = state => state.calls.filter(call => call.args.includes("reload")).length;

test("reads only and rejects enabled proxy logs while ignoring the admin log configuration", () => {
  const h = harness();
  assert.equal(checkLocalStorageLogging(h.deps).code, "GATEWAY_LOGGING_ENABLED");
  assert.equal(mutationCount(h.state), 0);
  assert.equal(checkLocalStorageLogging(harness({ alreadyReady: true }).deps).ok, true);
});

test("preparation pins the local socket and exact container ID, preserves template, reloads once and verifies", () => {
  const h = harness();
  const checked = prepareLocalStorageLogging(h.deps);
  assert.deepEqual(checked, { ok: true, code: "READY", changed: true, exitCode: 0 });
  assert.equal(mutationCount(h.state), 1);
  const reload = h.state.calls.find(call => call.args.includes("reload"));
  assert.deepEqual(reload.args, ["--host", localSocket, "exec", "-e", "KONG_PROXY_ACCESS_LOG=off", "-e", "KONG_PROXY_ERROR_LOG=/dev/null", id, "kong", "reload", "--nginx-conf", "/home/kong/custom_nginx.template"]);
  assert.equal(reload.commandOptions.timeout, 30000);
  assert.equal(h.state.calls.filter(call => call.args.includes("cat")).length, 2);
  for (const call of h.state.calls.slice(1)) assert.deepEqual(call.args.slice(0, 2), ["--host", localSocket]);
  assert.equal(h.state.calls.some(call => call.args.some(arg => ["rm", "kill", "restart", "stop", "logs"].includes(arg))), false);
  noLeak(checked);
});

test("already prepared configuration is idempotent and does not reload", () => {
  const h = harness({ alreadyReady: true });
  assert.deepEqual(prepareLocalStorageLogging(h.deps), { ok: true, code: "READY", changed: false, exitCode: 0 });
  assert.equal(mutationCount(h.state), 0);
});

for (const options of [
  { projectConfig: 'project_id = "another"' },
  { projectConfig: 'project_id = "outfoot_analysis_mvp"\nproject_id = "outfoot_analysis_mvp"' },
  { projectError: true },
  { endpoint: "tcp://example.invalid:2375" },
  { endpoint: "ssh://example.invalid" },
  { identity: { project: "another" } },
  { identity: { name: "/supabase_kong_other" } },
  { identity: { image: "public.ecr.aws/supabase/kong:latest" } },
  { identity: { running: false } },
  { identity: { id: "unexpected" } },
  { identityOutput: canary },
]) {
  test(`does not mutate an unverified target: ${JSON.stringify(Object.keys(options))} ${JSON.stringify(options).length}`, () => {
    const h = harness(options);
    const checked = runLocalStorageLogging([], h.deps);
    assert.equal(checked.ok, false);
    assert.equal(checked.exitCode, 2);
    assert.equal(mutationCount(h.state), 0);
    noLeak(checked); noLeak(h.state.output);
  });
}

test("configuration inspection fails closed for missing, ambiguous, included or additional logs", () => {
  for (const text of ["", canary, config().replace("server_name kong;", "server_name other;"),
    config() + config(), config().replace("access_log off;", "access_log off; access_log logs/second.log;"),
    config().replace("access_log off;", "include other.conf;\n access_log off;"), config().replace("error_log /dev/null notice;", ""),
    config().replace("    error_log /dev/null notice;", ""), config().replace("access_log off;", "")]) {
    const h = harness({ configOutput: text });
    assert.equal(prepareLocalStorageLogging(h.deps).code, "CONFIG_UNVERIFIED");
    assert.equal(mutationCount(h.state), 0);
  }
  assert.equal(assessKongProxyLogging(config().replace("access_log off;", "access_log off; # expected")), "READY");
  assert.equal(assessKongProxyLogging(config().replace("    access_log off;", "    access_log off;\n    access_log logs/second.log;")), "GATEWAY_LOGGING_ENABLED");
});

for (const fail of ["context", "identity", "config", "template", "reload"]) {
  test(`command ${fail} errors never expose command output or become success`, () => {
    for (const mode of [{}, { throws: true }, { status: 0, signal: "SIGTERM" }, { status: 0, error: new Error(canary) }]) {
      const h = harness({ fail, ...mode });
      const checked = runLocalStorageLogging([], h.deps);
      assert.equal(checked.ok, false);
      assert.equal(checked.exitCode, 2);
      noLeak(checked); noLeak(h.state.output);
      assert.equal(mutationCount(h.state), fail === "reload" ? 1 : 0);
    }
  });
}

test("successful reload with ineffective settings stays incomplete", () => {
  const h = harness({ reloadIneffective: true });
  assert.deepEqual(prepareLocalStorageLogging(h.deps), { ok: false, code: "GATEWAY_LOGGING_ENABLED", changed: true, exitCode: 2 });
});

test("read failure after reload cannot be reported as ready", () => {
  const h = harness({ verifyFails: true });
  const checked = runLocalStorageLogging([], h.deps);
  assert.deepEqual(checked, { ok: false, code: "CONFIG_UNAVAILABLE", changed: true, exitCode: 2 });
  assert.equal(mutationCount(h.state), 1);
  noLeak(checked); noLeak(h.state.output);
});

test("CLI defaults to preparation and --check never changes settings; unknown options are rejected", () => {
  const prepare = harness();
  assert.equal(runLocalStorageLogging([], prepare.deps).ok, true);
  const check = harness();
  assert.equal(runLocalStorageLogging(["--check"], check.deps).code, "GATEWAY_LOGGING_ENABLED");
  assert.equal(mutationCount(check.state), 0);
  const invalid = harness();
  assert.equal(runLocalStorageLogging(["--unknown"], invalid.deps).code, "INVALID_ARGUMENTS");
  assert.equal(invalid.state.calls.length, 0);
});
