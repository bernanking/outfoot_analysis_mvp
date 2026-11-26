// 상담 배정(접수·담당자 변경)과 계정관리(직원 사용 중지·역할 변경)의 잠금 순서 검사(T06 검토 보완, 로컬 전용).
// 실행: 로컬 Supabase 실행 중일 때 `npm run consultations:check-locks`(함수 서버는 필요 없음)
//
// 실제 서비스 코드(packages/api-core의 상담·계정관리 규칙)와 실제 DB 어댑터(supabase/functions/api/database.ts)를 Node에서 그대로 불러와
// 실제 PostgreSQL에 두 트랜잭션을 엽니다. 한쪽이 직원 행 잠금을 얻은 직후 관문(Promise)에서 멈추게 하고, 다른 쪽이 그 잠금을 기다리는 것을
// pg_stat_activity로 확인한 뒤 관문을 풀어 잠금 획득 순서를 제어합니다(단순 동시 실행이 아님). 교착(40P01)이 생기면 실패로 셉니다.
// - 경우: (접수 | 담당자 변경) × (대상 직원 사용 중지 | 대상 역할 변경) × (대상 ID < 관리자 ID | 대상 ID > 관리자 ID) × (상담 먼저 | 계정관리 먼저) = 16
// - 인증 서버 호출은 가짜(반영됨으로 응답)이고, 직원의 인증 사용자 ID는 임의 값입니다(로그인하지 않음). 실제 Supabase Auth는 쓰지 않습니다.
// - seed를 바꾸지 않습니다. 경우마다 임시 합성 기관을 만들고 끝나면 그 기관의 행만 지웁니다. 키·DB 접속 문자열·오류 원문은 출력하지 않습니다.
// - 실패 경로(2026-10-07 재검토 보완): 관문은 어떤 예외에도 열고(finally), 최초 잠금 대기·관찰 쿼리·두 작업 완료 대기에 시간제한을 둡니다.
//   한 경우가 중단되면 다음 경우로 넘어가지 않고, 두 작업이 끝나지 않으면 이 검사의 연결(application_name)만 정리한 뒤(잠금을 기다리는 쿼리는
//   취소, 멈춘 트랜잭션은 클라이언트 연결을 닫아 서버가 되돌림) 열린 트랜잭션이 없음을 확인하고서야 임시 데이터를 지웁니다(확인하지 못하면 정리를
//   보류하고 미완료·정리 실패로 끝냄). 서버 쪽 강제 종료(pg_terminate_backend)는 postgres.js 3.4.9가 닫힌 소켓에 쓰다 프로세스가 죽어 쓰지 않습니다.
//   정리 연결은 잠금 대기 시간제한을 둡니다.
// - 실행별 연결 격리(2026-10-07 재검토 보완): 실행마다 고유한 실행 식별자를 연결 이름(application_name)에 넣고, 관찰·열린 트랜잭션 집계·쿼리 취소는
//   이 실행의 이름과 정확히 같은 연결만 대상으로 합니다(접두어 비교 없음). 이름은 ASCII 63바이트 이하라 PostgreSQL이 자르지 않습니다.
//   같은 로컬 DB에서 다른 검사 실행·다른 연결이 동시에 돌아도 그 쿼리를 취소하거나, 그 잠금 대기를 이 검사의 관찰로 세거나, 그 열린 트랜잭션 때문에
//   이 검사의 정리를 보류하지 않습니다.
import { randomBytes, randomUUID } from "node:crypto";
import postgres from "postgres";
import { cleanupConsultationTemp } from "./check-consultations.mjs";
import { summarizeChecks } from "./check-staff-auth.mjs";
import { isLocalDbUrl, isMain, readLocalSupabase } from "./local-supabase.mjs";

/** 검사할 경우 목록(16). */
export function lockOrderCases() {
  const cases = [];
  for (const consultationOp of ["create", "reassign"]) {
    for (const accountOp of ["deactivate", "promote"]) {
      for (const order of ["targetFirst", "adminFirst"]) {
        for (const first of ["consultation", "account"]) cases.push({ consultationOp, accountOp, order, first });
      }
    }
  }
  return cases;
}

/** 두 UUID를 정해진 순서(앞 < 뒤)로 만듭니다. 마지막 글자만 달리 해 PostgreSQL uuid 정렬과 문자열 정렬이 같습니다. */
export function orderedIds(order) {
  const base = randomUUID().slice(0, -1);
  const low = `${base}1`;
  const high = `${base}9`;
  return order === "targetFirst" ? { target: low, admin: high } : { target: high, admin: low };
}

/** 결과 분류. errors는 PostgreSQL 오류 코드 문자열 배열(오류 원문 없음). 교착·시간 초과가 없고 두 작업이 모두 끝났는지와 기대 결과를 봅니다. */
export function judgeLockCase({ first, accountOp, consultationOp }, outcome) {
  const deadlock = outcome.errors.some((error) => error === "40P01");
  if (outcome.timedOut) return { ok: false, reason: "시간 초과(끝나지 않음)" };
  if (deadlock) return { ok: false, reason: "교착 40P01" };
  if (outcome.account !== "OK") return { ok: false, reason: `계정관리 ${outcome.account}` };
  // 계정 변경이 먼저 커밋되면 신규 접수는 요청자의 현재 자격을, 담당자 변경은 배정 대상의 자격을 확인합니다.
  const expected = first === "consultation" ? "OK"
    : consultationOp !== "create" ? "VALIDATION_ERROR"
    : accountOp === "deactivate" ? "ACCOUNT_DISABLED" : "FORBIDDEN";
  if (outcome.consultation !== expected) return { ok: false, reason: `상담 ${outcome.consultation}(기대 ${expected}, 계정 변경 ${accountOp})` };
  if (!outcome.waited) return { ok: false, reason: "뒤 작업이 앞 작업의 잠금을 기다리지 않음(직렬화 미확인)" };
  return { ok: true, reason: first === "consultation" ? "계정관리가 상담 커밋을 기다림" : "상담이 계정관리 커밋을 기다림" };
}

const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

/** 시간제한 표시. withTimeout은 시간 안에 끝나지 않으면 이 값을 돌려줍니다(원래 작업은 취소하지 않음). */
export const TIMEOUT = Symbol("timeout");
export function withTimeout(promise, ms) {
  let timer;
  const limit = new Promise((resolve) => { timer = setTimeout(() => resolve(TIMEOUT), ms); });
  return Promise.race([Promise.resolve(promise), limit]).finally(() => clearTimeout(timer));
}

/** 기본 시간제한(밀리초). 테스트·장애 주입 실행은 deps.timeouts로 줄일 수 있습니다. */
export const defaultLockTimeouts = Object.freeze({ firstLockMs: 10_000, observeMs: 3_000, pollMs: 25, queryMs: 5_000, settleMs: 15_000, graceMs: 5_000, terminateMs: 5_000, cleanupMs: 30_000 });

/** check가 참이 될 때까지(최대 timeoutMs) 기다립니다. check의 예외는 그대로 던집니다(호출한 쪽이 관문을 열고 중단). */
async function waitUntil(check, timeoutMs, pollMs) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) { if (await check()) return true; await new Promise((r) => setTimeout(r, pollMs)); }
  return false;
}

const codeOf = (error) => (error && typeof error === "object" && "code" in error ? String(error.code) : error instanceof Error ? error.name : "unknown");

/**
 * 한 경우의 순서 제어. 앞 작업을 시작해 직원 잠금 직후 관문에서 멈추게 하고(locked), 뒤 작업을 시작해 그 잠금을 기다리는지 관찰한 뒤 관문을 엽니다.
 * startFirst·startSecond는 거부하지 않는 약속(결과 요약)을 돌려줘야 합니다. 관문은 어떤 경로로 끝나도 엽니다(finally).
 * 끝: { status: "DONE", results, waited } 또는 { status: "ABORTED", reason, runs }(runs는 시작한 작업들 — stopCase로 마무리).
 */
export async function runCaseSteps({ startFirst, startSecond, locked, releaseGate, observeWaiting, timeouts }) {
  const runs = [];
  try {
    runs.push(startFirst());
    const firstLocked = await withTimeout(Promise.race([locked.then(() => true), runs[0].then(() => false)]), timeouts.firstLockMs);
    if (firstLocked === TIMEOUT) return { status: "ABORTED", reason: "앞 작업의 직원 잠금 대기 시간 초과", runs };
    runs.push(startSecond());
    const waited = firstLocked && await waitUntil(observeWaiting, timeouts.observeMs, timeouts.pollMs);
    releaseGate();
    const settled = await withTimeout(Promise.all(runs), timeouts.settleMs);
    if (settled === TIMEOUT) return { status: "ABORTED", reason: "두 작업 완료 대기 시간 초과", runs };
    return { status: "DONE", results: settled, waited };
  } catch (error) {
    return { status: "ABORTED", reason: `검사 단계 오류(${codeOf(error)})`, runs };
  } finally {
    releaseGate();
  }
}

/**
 * 중단된 경우의 마무리(관문은 이미 열림). 두 작업이 스스로 끝나기를 잠시 기다리고, 끝나지 않으면 이 검사의 연결만 정리한 뒤(stopSessions)
 * 이 검사의 열린 트랜잭션(활성·트랜잭션 중 대기)이 0인지 확인합니다. clear가 거짓이면 임시 데이터를 지우지 않아야 합니다.
 */
export async function stopCase({ runs, stopSessions, openSessions, timeouts }) {
  let terminated = false;
  if ((await withTimeout(Promise.all(runs), timeouts.graceMs)) === TIMEOUT) {
    terminated = true;
    await withTimeout(Promise.resolve().then(stopSessions), timeouts.queryMs).catch(() => TIMEOUT);
    await withTimeout(Promise.all(runs), timeouts.terminateMs);
  }
  const open = await withTimeout(Promise.resolve().then(openSessions), timeouts.queryMs).catch(() => TIMEOUT);
  const clear = open === 0;
  const detail = `${terminated ? "끝나지 않은 작업의 검사 연결 정리(대기 쿼리 취소·연결 닫음) · " : ""}${clear ? "열린 트랜잭션 없음 확인" : open === TIMEOUT ? "열린 트랜잭션 확인 실패" : `열린 트랜잭션 ${open}개 남음`}`;
  return { clear, terminated, detail };
}

/** 실행 식별자(16진수 12자리). 연결 이름에 넣어 다른 실행의 연결과 구분합니다. */
export const newRunId = () => randomBytes(6).toString("hex");

/**
 * 이 실행의 연결 이름(application_name). PostgreSQL은 63바이트까지만 보관하므로 전부 ASCII로 63바이트 이하이며(최대 44바이트),
 * 실행 식별자를 역할 이름 앞에 둡니다. 정리 연결(owner)은 관찰·취소 대상에서 뺍니다.
 */
export function runSessionNames(runId) {
  if (!/^[0-9a-f]{8,16}$/.test(runId)) throw new Error("실행 식별자 형식이 올바르지 않습니다.");
  const prefix = `outfoot-lockcheck-${runId}`;
  return { owner: `${prefix}-owner`, consultation: `${prefix}-consultation`, account: `${prefix}-account` };
}

/** 이 실행의 연결만 대상으로 하는 관찰·열린 트랜잭션 집계·쿼리 취소(이름이 정확히 같을 때만, 강제 종료 없음). sql은 정리 연결입니다. */
export function sessionControl(sql, names) {
  const own = [names.consultation, names.account];
  return {
    waitingCount(name) {
      if (!own.includes(name)) throw new Error("이 실행의 연결 이름이 아닙니다.");
      return sql`select count(*)::int as n from pg_stat_activity where application_name = ${name} and wait_event_type = 'Lock'`;
    },
    openCount: () => sql`select count(*)::int as n from pg_stat_activity where application_name = any(${own}) and state <> 'idle'`,
    cancelActive: () => sql`select count(*)::int as n from (select pg_cancel_backend(pid) from pg_stat_activity where application_name = any(${own}) and state = 'active' and pid <> pg_backend_pid()) t`,
  };
}

/** tx 객체의 지정 메서드를 처음 부른 뒤에 hook을 기다리게 감쌉니다(그 사이 트랜잭션은 잠금을 쥔 채 멈춤). */
function pauseAfterFirst(tx, names, hook) {
  let done = false;
  return new Proxy(tx, {
    get(target, prop) {
      const value = target[prop];
      if (typeof value !== "function") return value;
      if (done || !names.includes(prop)) return value.bind(target);
      return async (...args) => {
        const result = await value.apply(target, args);
        if (!done) { done = true; await hook(); }
        return result;
      };
    },
  });
}

/**
 * deps(장애 주입·테스트용, 기본 실행은 쓰지 않음): out(출력), runId(실행 식별자 지정), cases(경우 목록), timeouts(시간제한 일부 덮어쓰기),
 * observeWaiting(name, real) — 관찰 쿼리 대체, wrapTx({ kind, tx }) — 상담·계정관리 트랜잭션 객체 감싸기(멈춤 주입).
 */
export async function runLockCheck({ local }, deps = {}) {
  if (!isLocalDbUrl(local.dbUrl)) throw new Error("로컬 Supabase 주소가 아닙니다(원격 사용 금지).");
  const out = deps.out ?? ((line) => console.log(line));
  const timeouts = { ...defaultLockTimeouts, ...deps.timeouts };
  const root = new URL("..", import.meta.url).pathname;
  const core = await import(`${root}packages/api-core/src/index.ts`);
  const db = await import(`${root}supabase/functions/api/database.ts`);
  const runId = deps.runId ?? newRunId();
  const sessionNames = runSessionNames(runId);
  // 준비·관찰·정리 연결: 문장·잠금 대기 시간제한을 두어 남은 잠금을 끝없이 기다리지 않습니다(정리 실패로 기록).
  const owner = postgres(local.dbUrl, {
    max: 2, onnotice: () => undefined,
    connection: { application_name: sessionNames.owner, statement_timeout: timeouts.queryMs * 2, lock_timeout: timeouts.queryMs },
  });
  const control = sessionControl(owner, sessionNames);
  const connect = (name) => postgres(local.dbUrl, { prepare: false, max: 2, idle_timeout: 5, onnotice: () => undefined, connection: { application_name: name } });
  const consultSql = connect(sessionNames.consultation);
  const accountSql = connect(sessionNames.account);
  const records = [];
  const temp = { orgIds: [], authUserIds: [] };
  const phone = core.createWebCryptoPhoneProtector({ encryptionKey: crypto.getRandomValues(new Uint8Array(32)), lookupKey: crypto.getRandomValues(new Uint8Array(32)) });
  const fakeAuthAdmin = { createUser: async () => ({ ok: true }), getUser: async () => null, updateUser: async () => "UPDATED", deleteUser: async () => "DELETED" };
  const bounded = async (query, what) => {
    const result = await withTimeout(query, timeouts.queryMs);
    if (result === TIMEOUT) throw Object.assign(new Error(`${what} 시간 초과`), { code: "QUERY_TIMEOUT" });
    return result;
  };
  const realObserve = async (name) => Number((await bounded(control.waitingCount(name), "관찰 쿼리"))[0].n) > 0;
  const observeWaiting = (name) => (deps.observeWaiting ? deps.observeWaiting(name, realObserve) : realObserve(name));
  const openSessions = async () => Number((await bounded(control.openCount(), "열린 트랜잭션 확인"))[0].n);
  // 이 검사의 연결만 정리: 잠금을 기다리거나 실행 중인 쿼리는 취소(57014, 트랜잭션은 정상 되돌림)하고, 관문 밖에서 멈춘 트랜잭션은 클라이언트 연결을 닫아
  // 서버가 되돌리게 합니다. 연결을 닫으므로 이 뒤로는 경우를 더 실행하지 않습니다.
  const stopSessions = async () => {
    await bounded(control.cancelActive(), "검사 연결 쿼리 취소");
    await withTimeout(Promise.all([consultSql.end({ timeout: 0 }), accountSql.end({ timeout: 0 })]).catch(() => undefined), timeouts.queryMs);
  };
  try {
    for (const item of deps.cases ?? lockOrderCases()) {
      const label = `${item.consultationOp === "create" ? "접수" : "담당자 변경"} × ${item.accountOp === "deactivate" ? "대상 사용 중지" : "대상 역할 변경"} × ${item.order === "targetFirst" ? "대상 ID < 관리자 ID" : "대상 ID > 관리자 ID"} × ${item.first === "consultation" ? "상담 먼저" : "계정관리 먼저"}`;
      const orgId = randomUUID();
      temp.orgIds.push(orgId);
      const { target, admin } = orderedIds(item.order);
      const other = randomUUID();
      const patientId = randomUUID();
      const consultationId = randomUUID();
      await owner`insert into public.organizations (id, name) values (${orgId}::uuid, '잠금 순서 검사 임시 기관')`;
      const tag = orgId.slice(0, 8);
      await owner`insert into public.app_users (id, organization_id, auth_user_id, login_id, display_name, role, status) values
        (${admin}::uuid, ${orgId}::uuid, ${randomUUID()}::uuid, ${`lck${tag}.admin`}, '검사 관리자', 'ADMIN', 'ACTIVE'),
        (${target}::uuid, ${orgId}::uuid, ${randomUUID()}::uuid, ${`lck${tag}.target`}, '검사 대상 시술자', 'PRACTITIONER', 'ACTIVE'),
        (${other}::uuid, ${orgId}::uuid, ${randomUUID()}::uuid, ${`lck${tag}.other`}, '검사 원래 담당', 'PRACTITIONER', 'ACTIVE')`;
      await owner`insert into public.patients (id, organization_id, name) values (${patientId}::uuid, ${orgId}::uuid, '잠금 순서 검사 합성 환자')`;
      await owner`insert into public.consultations (id, organization_id, patient_id, practitioner_id, sequence) values (${consultationId}::uuid, ${orgId}::uuid, ${patientId}::uuid, ${other}::uuid, 1)`;
      const principal = { authUserId: randomUUID(), appUserId: admin, organizationId: orgId, organizationName: "검사", role: "ADMIN", loginId: `lck${tag}.admin`, displayName: "검사 관리자", passwordChangeRequired: false };

      const gate = deferred();
      const locked = deferred();
      const hook = async () => { locked.resolve(); await gate.promise; };
      const wrap = (kind, tx) => (deps.wrapTx ? deps.wrapTx({ kind, tx }) : tx);
      const consultationStore = db.createPostgresConsultationStore(consultSql);
      const accountStore = db.createPostgresAccountStore(accountSql);
      // 앞서 실행할 쪽만 직원 행 잠금 직후 멈춥니다. 상담은 요청자·대상 직원 잠금(이전 구현 actorState, 보완 뒤 lockStaff), 계정관리는 lockAccounts.
      const pausedConsultationStore = { ...consultationStore, transaction: (work) => consultationStore.transaction((tx) => work(
        item.first === "consultation" ? pauseAfterFirst(wrap("consultation", tx), ["actorState", "lockStaff"], hook) : wrap("consultation", tx))) };
      const pausedAccountStore = { ...accountStore, transaction: (work) => accountStore.transaction((tx) => work(
        item.first === "account" ? pauseAfterFirst(wrap("account", tx), ["lockAccounts"], hook) : wrap("account", tx))) };
      const consultations = core.createConsultationService({ store: pausedConsultationStore, phone });
      const accounts = core.createAccountAdmin({ store: pausedAccountStore, authAdmin: fakeAuthAdmin, authEmailDomain: "staff.outfoot.test" });

      const practitioner = { ...principal, appUserId: target, role: "PRACTITIONER", loginId: `lck${tag}.target`, displayName: "검사 대상 시술자" };
      const runConsultation = () => (item.consultationOp === "create"
        ? consultations.create(practitioner, patientId, { expectedSequence: 2, requestKey: randomUUID() }, "lockcheck")
        : consultations.update(principal, consultationId, { version: 1, practitionerId: target }, "lockcheck"));
      const runAccount = () => accounts.update(principal, target, item.accountOp === "deactivate" ? { version: 1, status: "INACTIVE" } : { version: 1, role: "ADMIN" }, "lockcheck");
      // 결과 요약만 남기는 거부하지 않는 약속(동기 예외도 결과로 바꿈).
      const settle = (start) => Promise.resolve().then(start).then(() => ({ result: "OK", code: null }), (error) => ({ result: codeOf(error), code: codeOf(error) }));
      const secondName = item.first === "consultation" ? sessionNames.account : sessionNames.consultation;

      const steps = await runCaseSteps({
        startFirst: () => settle(item.first === "consultation" ? runConsultation : runAccount),
        startSecond: () => settle(item.first === "consultation" ? runAccount : runConsultation),
        locked: locked.promise, releaseGate: () => gate.resolve(), observeWaiting: () => observeWaiting(secondName), timeouts,
      });
      if (steps.status === "ABORTED") {
        // 중단된 경우는 판정하지 않고, 그 경우의 트랜잭션을 정리한 뒤 다음 경우로 넘어가지 않습니다.
        const stopped = await stopCase({ runs: steps.runs, stopSessions, openSessions, timeouts });
        records.push({ label, outcome: "INCOMPLETE", detail: `${steps.reason} · ${stopped.detail} · 남은 경우 실행 안 함` });
        break;
      }
      const [a, b] = steps.results;
      const consultation = item.first === "consultation" ? a : b;
      const account = item.first === "consultation" ? b : a;
      const outcome = { timedOut: false, waited: steps.waited, errors: [a.code, b.code].filter(Boolean), consultation: consultation.result, account: account.result };
      const judged = judgeLockCase(item, outcome);
      records.push({ label, outcome: judged.ok ? "PASS" : "FAIL", detail: `${judged.reason} · 상담 ${outcome.consultation} · 계정관리 ${outcome.account}` });
    }
  } catch (error) {
    records.push({ label: "검사 실행", outcome: "INCOMPLETE", detail: `예외 ${codeOf(error)}` });
  }

  // 정리: 이 검사의 열린 트랜잭션이 없음을 확인한 뒤에만 임시 데이터를 지웁니다(남은 잠금을 기다리며 멈추지 않게).
  let cleanupOk = true;
  let open = await withTimeout(openSessions(), timeouts.queryMs).catch(() => TIMEOUT);
  if (open !== 0) {
    await withTimeout(Promise.resolve().then(stopSessions), timeouts.queryMs).catch(() => TIMEOUT);
    // 닫힌 연결을 서버가 정리할 시간을 잠시 둡니다.
    await new Promise((resolve) => setTimeout(resolve, 200));
    open = await withTimeout(openSessions(), timeouts.queryMs).catch(() => TIMEOUT);
  }
  if (open !== 0) {
    cleanupOk = false;
    records.push({ label: "정리 보류", outcome: "INCOMPLETE", detail: `이 검사의 열린 트랜잭션을 정리하지 못해 임시 기관 ${temp.orgIds.length}개를 지우지 않음(이름 '잠금 순서 검사 임시 기관')` });
  } else {
    const cleanup = await withTimeout(cleanupConsultationTemp(temp, { sql: owner, admin: { deleteUser: async () => ({ ok: true, status: 200 }) } }), timeouts.cleanupMs).catch(() => TIMEOUT);
    if (cleanup === TIMEOUT) { cleanupOk = false; records.push({ label: "정리", outcome: "INCOMPLETE", detail: "정리 시간 초과" }); }
    else for (const failure of cleanup.failures) { cleanupOk = false; records.push({ label: "정리", outcome: "INCOMPLETE", detail: failure }); }
    const left = await withTimeout(owner`select count(*)::int as n from public.organizations where id = any(${temp.orgIds}::uuid[])`, timeouts.queryMs).catch(() => TIMEOUT);
    const n = left === TIMEOUT ? null : left[0].n;
    if (n !== 0) { cleanupOk = false; records.push({ label: "정리 확인", outcome: "INCOMPLETE", detail: n === null ? "남은 임시 기관 확인 실패" : `남은 임시 기관 ${n}` }); }
  }
  await withTimeout(Promise.all([owner.end({ timeout: 5 }), consultSql.end({ timeout: 5 }), accountSql.end({ timeout: 5 })]).catch(() => undefined), 10_000);

  const names = { PASS: "통과", FAIL: "실패", INCOMPLETE: "미완료" };
  out(`검사 연결: ${sessionNames.consultation.replace(/-consultation$/, "-*")}(이 실행만 관찰·취소)`);
  for (const item of records) out(`${names[item.outcome]}\t${item.label}\t${item.detail ?? ""}`);
  out(cleanupOk ? `정리: 임시 기관 ${temp.orgIds.length}개와 그 직원·환자·상담·감사 기록 삭제` : `정리 실패 또는 보류: 임시 기관 ${temp.orgIds.length}개 중 일부가 남았을 수 있음`);
  const summary = summarizeChecks(records, { cleanupOk });
  out(`요약: 통과 ${summary.passed} · 실패 ${summary.failed} · 미완료 ${summary.incomplete}`);
  out(summary.ok ? "결과: 통과" : "결과: 실패");
  return { summary, records, runId, sessionNames };
}

async function main() {
  const local = readLocalSupabase();
  if (!local.ok) { console.error(`검사 미완료: ${local.reason}`); process.exit(2); }
  try {
    const result = await runLockCheck({ local });
    process.exit(result.summary.exitCode);
  } catch (error) {
    console.error(`검사 미완료: ${error instanceof Error ? error.message : "알 수 없는 오류"}`);
    process.exit(2);
  }
}

if (isMain(import.meta.url)) await main();
