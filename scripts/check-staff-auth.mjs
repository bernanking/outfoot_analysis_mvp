// 직원 로그인·업무 사용자 연결의 로컬 통합 검사(T03 1단계, AT-23·24·25 중 1단계 범위).
// 실행: 로컬 Supabase 실행 + `npm run functions:serve` 실행 중 + `npm run auth:setup-local` 완료 뒤
//       LOCAL_STAFF_PASSWORD='<준비에 쓴 합성 비밀번호>' npm run auth:check-local
//
// 실제 Supabase Auth로 로그인한 토큰을 게이트웨이 경유로 Edge Function(/me)에 보내 판정합니다(mock 아님).
// - 키·토큰·비밀번호·DB 접속 문자열·응답 본문은 출력하지 않고 항목별 판정과 HTTP 상태만 출력합니다.
// - 역할·상태 변경 검사는 이 스크립트가 만든 임시 합성 기관·직원·인증 사용자로 하고 끝나면 지웁니다. seed 행은 바꾸지 않습니다.
// - 만료 토큰은 로컬 서명 키를 쓸 수 없고 만료가 1시간이라 여기서 만들지 않습니다(packages/api-core 단위 테스트에서 확인).
// - 관리자 계정관리와 계정 차단(ban)·세션 폐기 효과는 scripts/check-admin-accounts.mjs(npm run auth:check-admin-local)에서 검사합니다.
import { createHmac, generateKeyPairSync, randomUUID, sign as signData } from "node:crypto";
import postgres from "postgres";
import { loginIdToAuthEmail, meResponseSchema, normalizeLoginId } from "../packages/contracts/src/index.ts";
import { meetsPasswordPolicy, syntheticPassword } from "./check-data-api-access.mjs";
import { authAdmin, callJson, isLocalDbUrl, isLocalHttpUrl, isMain, passwordLogin, readLocalSupabase } from "./local-supabase.mjs";
import { defaultAuthEmailDomain } from "./setup-local-staff-auth.mjs";

const b64url = (value) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
const decodePart = (part) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));

/** 검사 결과 집계. 하나라도 실패·미완료면 통과가 아닙니다. */
export function summarizeChecks(records, { cleanupOk }) {
  const failed = records.filter((record) => record.outcome === "FAIL").length;
  const incomplete = records.filter((record) => record.outcome === "INCOMPLETE").length;
  const exitCode = failed > 0 ? 1 : !cleanupOk ? 3 : incomplete > 0 ? 2 : 0;
  return { passed: records.length - failed - incomplete, failed, incomplete, exitCode, ok: exitCode === 0 };
}

/** 같은 토큰의 헤더·서명을 유지하고 내용만 바꾼 변조 토큰. */
export function tamperPayload(token, changes) {
  const [header, payload, signature] = token.split(".");
  return `${header}.${b64url({ ...decodePart(payload), ...changes })}.${signature}`;
}

/** 서명 마지막 부분을 바꾼 토큰. */
export function tamperSignature(token) {
  const [header, payload, signature] = token.split(".");
  const last = signature.at(-2) === "A" ? "B" : "A";
  return `${header}.${payload}.${signature.slice(0, -2)}${last}${signature.at(-1)}`;
}

/** 원 토큰의 내용을 다른 키·알고리즘으로 다시 서명합니다(공유 비밀 HS256, 다른 ES256 키). */
export function resign(token, { alg, secret, kid }) {
  const payload = decodePart(token.split(".")[1]);
  const header = { alg, typ: "JWT", ...(kid ? { kid } : {}) };
  const input = `${b64url(header)}.${b64url(payload)}`;
  if (alg === "HS256") return `${input}.${createHmac("sha256", secret).update(input).digest("base64url")}`;
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  return `${input}.${signData("sha256", Buffer.from(input), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}

async function mailCount(local) {
  if (!local.mailpitUrl) return null;
  const result = await callJson(`${local.mailpitUrl}/api/v1/messages`);
  return result.status === 200 && typeof result.body?.total === "number" ? result.body.total : null;
}

/**
 * 공개 가입 검사의 응답에서 이번 실행이 만든 사용자를 찾습니다. 가입이 차단(2xx 아님)되면 없음이고,
 * 2xx인데 응답 사용자의 이메일이 요청한 무작위 이메일과 같을 때만 그 ID를 돌려줍니다(기존 계정은 건드리지 않음).
 */
export function trackSignupUser(response, requestedEmail) {
  if (!(response.status >= 200 && response.status < 300)) return { userId: null, unconfirmed: false };
  const user = response.body?.user ?? response.body;
  const id = typeof user?.id === "string" ? user.id : null;
  const email = typeof user?.email === "string" ? user.email.toLowerCase() : null;
  return id && email === requestedEmail.toLowerCase() ? { userId: id, unconfirmed: false } : { userId: null, unconfirmed: true };
}

/**
 * 검사가 만든 임시 합성 데이터만 지웁니다(만든 것만). 실패한 정리 항목을 돌려주며 숨기지 않습니다.
 * temp: { orgId, appUserId, orgCreated, userCreated, authUserIds }
 */
export async function cleanupTemp(temp, { sql, admin }) {
  const failures = [];
  if (temp.userCreated) {
    try { await sql`delete from public.app_users where id = ${temp.appUserId}::uuid`; } catch { failures.push("임시 업무 사용자 행 삭제 실패"); }
  }
  if (temp.orgCreated) {
    try { await sql`delete from public.organizations where id = ${temp.orgId}::uuid`; } catch { failures.push("임시 기관 행 삭제 실패"); }
  }
  for (const id of temp.authUserIds) {
    const removed = await admin.deleteUser(id).catch(() => ({ ok: false, status: 0 }));
    if (!removed.ok) failures.push(`임시 인증 사용자 삭제 실패(HTTP ${removed.status})`);
  }
  return failures;
}

/**
 * 통합 검사 본문. 어떤 실패·미완료 경로로 끝나도 정리(cleanupTemp)와 최종 집계를 거쳐 summary를 돌려줍니다.
 * deps.sqlFactory·deps.out은 테스트에서 바꿀 수 있습니다. 로컬 주소가 아니면 실행하지 않습니다.
 */
export async function runStaffAuthCheck({ local, password, domain = defaultAuthEmailDomain }, deps = {}) {
  if (!isLocalHttpUrl(local.apiUrl) || !isLocalDbUrl(local.dbUrl)) throw new Error("로컬 Supabase 주소가 아닙니다(원격 사용 금지).");
  const out = deps.out ?? ((line) => console.log(line));
  const sqlFactory = deps.sqlFactory ?? ((url) => postgres(url, { max: 1, onnotice: () => undefined }));
  const meUrl = `${local.apiUrl}/functions/v1/api/v1/me`;
  const records = [];
  const record = (label, outcome, detail) => records.push({ label, outcome, detail });
  const expect = (label, condition, detail) => record(label, condition ? "PASS" : "FAIL", detail);
  const me = (token, extraHeaders = {}) => callJson(meUrl, { headers: token === null ? extraHeaders : { authorization: `Bearer ${token}`, ...extraHeaders } });
  const errorCode = (result) => result.body?.error?.code ?? "-";

  const admin = authAdmin(local);
  const sql = sqlFactory(local.dbUrl);
  const temp = { orgId: randomUUID(), appUserId: randomUUID(), orgCreated: false, userCreated: false, authUserIds: [] };
  let cleanupFailures = [];
  const mailBefore = await mailCount(local);
  try {
    // 검사 본문은 안쪽 함수로 둡니다. 중간에 return해도 아래 finally의 정리와 최종 집계를 반드시 거칩니다.
    await (async () => {
    const health = await callJson(`${local.apiUrl}/functions/v1/api/v1/health`);
    if (health.status !== 200) { record("함수 응답", "INCOMPLETE", `HTTP ${health.status} · npm run functions:serve 실행 여부 확인`); return; }
    expect("상태 확인: 인증·DB 설정됨(CONFIGURED, 실연결 점검 아님)", health.body?.data?.integrations?.auth === "CONFIGURED" && health.body?.data?.integrations?.database === "CONFIGURED", `HTTP ${health.status}`);

    // AT-25: 공개 가입 차단, 아이디 정규화·매핑, 잘못된 비밀번호
    const signupEmail = `t03-signup-${randomUUID().slice(0, 8)}@${domain}`;
    const signup = await callJson(`${local.apiUrl}/auth/v1/signup`, { method: "POST", headers: { apikey: local.publishableKey }, body: { email: signupEmail, password: syntheticPassword() } });
    expect("공개 회원가입 차단", signup.status === 422 && signup.body?.error_code === "signup_disabled", `HTTP ${signup.status} ${signup.body?.error_code ?? ""}`);
    // 예상과 달리 가입이 성공하면 이번 실행이 만든 사용자(요청한 무작위 이메일과 같은 응답)만 정리 대상으로 추적합니다. 응답 원문은 출력하지 않습니다.
    const createdBySignup = trackSignupUser(signup, signupEmail);
    if (createdBySignup.userId) temp.authUserIds.push(createdBySignup.userId);
    else if (createdBySignup.unconfirmed) record("예상 밖 가입 사용자 정리", "INCOMPLETE", "응답에서 이번 실행이 만든 사용자를 확인하지 못해 정리하지 않음");

    const kimToken = await (async () => {
      let token = null;
      for (const raw of ["practitioner.kim", "  Practitioner.KIM  ", "\u3000ｐｒａｃｔｉｔｉｏｎｅｒ．ｋｉｍ\u3000"]) {
        const normalized = normalizeLoginId(raw);
        const login = await passwordLogin(local, loginIdToAuthEmail(normalized, domain), password);
        expect(`아이디 정규화 후 로그인(${JSON.stringify(raw.replace(/\u3000/g, "[전각공백]"))})`, normalized === "practitioner.kim" && login.status === 200 && Boolean(login.accessToken), `HTTP ${login.status}`);
        token ??= login.accessToken;
      }
      return token;
    })();
    const wrong = await passwordLogin(local, loginIdToAuthEmail("practitioner.kim", domain), `${password}x`);
    expect("잘못된 비밀번호 거부", wrong.status === 400 && wrong.errorCode === "invalid_credentials", `HTTP ${wrong.status} ${wrong.errorCode ?? ""}`);
    const unknown = await passwordLogin(local, loginIdToAuthEmail("no.such.staff", domain), password);
    expect("없는 아이디도 같은 오류(계정 존재 노출 없음)", unknown.status === 400 && unknown.errorCode === "invalid_credentials", `HTTP ${unknown.status} ${unknown.errorCode ?? ""}`);
    if (!kimToken) { record("이후 /me 검사", "INCOMPLETE", "시술자 김 로그인 실패(합성 비밀번호·준비 상태 확인)"); return; }

    // /me: 정상, 자기 정보·기관만
    const [kimRow] = await sql`
      select u.id::text, u.login_id, u.display_name, u.role, u.password_change_required, o.id::text as org_id, o.name as org_name
      from public.app_users u join public.organizations o on o.id = u.organization_id where u.login_id = 'practitioner.kim'`;
    const kimMe = await me(kimToken, { origin: "http://127.0.0.1:5173" });
    const parsed = meResponseSchema.safeParse(kimMe.body?.data);
    const expected = { user: { id: kimRow.id, loginId: kimRow.login_id, displayName: kimRow.display_name, role: kimRow.role, status: "ACTIVE", passwordChangeRequired: kimRow.password_change_required }, organization: { id: kimRow.org_id, name: kimRow.org_name } };
    expect("/me 정상(시술자 김, 업무 DB 값과 일치)", kimMe.status === 200 && parsed.success && JSON.stringify(kimMe.body) === JSON.stringify({ data: expected }), `HTTP ${kimMe.status}`);
    expect("/me 응답에 자기 정보·기관 외 키 없음(인증 사용자 ID 미포함)", kimMe.status === 200 && Object.keys(kimMe.body).join() === "data" && Object.keys(kimMe.body.data).join() === "user,organization"
      && !JSON.stringify(kimMe.body).includes(decodePart(kimToken.split(".")[1]).sub), "키 비교");
    const adminLogin = await passwordLogin(local, loginIdToAuthEmail("admin.park", domain), password);
    const adminMe = adminLogin.accessToken ? await me(adminLogin.accessToken) : { status: 0, body: null };
    expect("/me 관리자 역할(업무 DB 기준)", adminMe.status === 200 && adminMe.body?.data?.user?.role === "ADMIN" && adminMe.body?.data?.user?.loginId === "admin.park", `HTTP ${adminMe.status}`);

    // 미인증·변조 토큰
    const missing = await me(null);
    expect("토큰 없음 401 AUTH_INVALID", missing.status === 401 && errorCode(missing) === "AUTH_INVALID" && missing.headers.get("www-authenticate") === "Bearer", `HTTP ${missing.status}`);
    const basic = await me(null, { authorization: "Basic dGVzdDp0ZXN0" });
    expect("Bearer가 아닌 인증 헤더 401", basic.status === 401 && errorCode(basic) === "AUTH_INVALID", `HTTP ${basic.status}`);
    const garbage = await me("not.a.jwt");
    expect("형식이 틀린 토큰 401", garbage.status === 401 && errorCode(garbage) === "AUTH_INVALID", `HTTP ${garbage.status}`);
    const adminAuthId = adminLogin.accessToken ? decodePart(adminLogin.accessToken.split(".")[1]).sub : randomUUID();
    const forgedSub = await me(tamperPayload(kimToken, { sub: adminAuthId, role: "service_role" }));
    expect("내용 변조 토큰(sub를 관리자로) 401", forgedSub.status === 401 && errorCode(forgedSub) === "AUTH_INVALID", `HTTP ${forgedSub.status}`);
    const badSignature = await me(tamperSignature(kimToken));
    expect("서명 변조 토큰 401", badSignature.status === 401 && errorCode(badSignature) === "AUTH_INVALID", `HTTP ${badSignature.status}`);
    const kid = decodePart(kimToken.split(".")[0]).kid;
    const foreignKey = await me(resign(kimToken, { alg: "ES256", kid }));
    expect("다른 ES256 키로 서명한 토큰(같은 kid) 401", foreignKey.status === 401 && errorCode(foreignKey) === "AUTH_INVALID", `HTTP ${foreignKey.status}`);
    if (local.jwtSecret) {
      const legacy = await me(resign(kimToken, { alg: "HS256", secret: local.jwtSecret }));
      expect("로컬 레거시 공유 비밀(HS256)로 서명한 토큰 401(비대칭 서명만 허용)", legacy.status === 401 && errorCode(legacy) === "AUTH_INVALID", `HTTP ${legacy.status}`);
    } else {
      record("레거시 공유 비밀 토큰 거부", "INCOMPLETE", "로컬 JWT 비밀값 없음");
    }
    for (const [label, key] of [["publishable 키", local.publishableKey], ["레거시 anon 키", local.anonKey]]) {
      if (!key) continue;
      const result = await me(key);
      expect(`${label}를 직원 토큰으로 보내면 401`, result.status === 401 && errorCode(result) === "AUTH_INVALID", `HTTP ${result.status}`);
    }

    // 비활성 seed 직원: 업무 API는 업무 DB 상태로 거부. seed는 ban 없이 연결되며(동기화 필요 표시), 관리자 화면에서 동기화하면
    // 인증 서버도 로그인을 거부합니다(user_banned). 어느 쪽이든 업무 API 사용은 막혀야 합니다.
    const choi = await passwordLogin(local, loginIdToAuthEmail("practitioner.choi", domain), password);
    const choiMe = choi.accessToken ? await me(choi.accessToken) : { status: 0, body: null };
    expect("비활성 직원(seed): ban 전이면 /me 403 ACCOUNT_DISABLED, ban 뒤면 로그인 거부(user_banned)",
      (choiMe.status === 403 && errorCode(choiMe) === "ACCOUNT_DISABLED") || (choi.status === 400 && choi.errorCode === "user_banned"), `Auth HTTP ${choi.status} ${choi.errorCode ?? ""} · /me HTTP ${choiMe.status}`);

    // 업무 사용자 미연결: 임시 인증 사용자(업무 사용자 없음)
    const unmappedEmail = `t03-unmapped-${randomUUID().slice(0, 8)}@${domain}`;
    const unmappedPassword = syntheticPassword();
    const unmapped = await admin.createUser({ email: unmappedEmail, password: unmappedPassword, email_confirm: true });
    if (!unmapped.ok) {
      record("업무 사용자 미연결 401", "INCOMPLETE", `임시 인증 사용자 생성 실패(HTTP ${unmapped.status})`);
    } else {
      temp.authUserIds.push(unmapped.user.id);
      const login = await passwordLogin(local, unmappedEmail, unmappedPassword);
      const result = login.accessToken ? await me(login.accessToken) : { status: 0, body: null };
      expect("업무 사용자 미연결 /me 401 AUTH_INVALID", result.status === 401 && errorCode(result) === "AUTH_INVALID", `Auth HTTP ${login.status} · /me HTTP ${result.status}`);
    }

    // 같은 토큰을 유지한 채 업무 DB의 역할·상태·기관 상태 변경이 다음 요청에 반영되는지(임시 합성 기관·직원)
    const probeLogin = `t03.probe.${randomUUID().slice(0, 8)}`;
    const probeEmail = loginIdToAuthEmail(probeLogin, domain);
    const probePassword = syntheticPassword();
    const probe = await admin.createUser({ email: probeEmail, password: probePassword, email_confirm: true });
    if (!probe.ok) {
      record("역할·상태 변경 반영", "INCOMPLETE", `임시 인증 사용자 생성 실패(HTTP ${probe.status})`);
    } else {
      temp.authUserIds.push(probe.user.id);
      await sql`insert into public.organizations (id, name) values (${temp.orgId}::uuid, 'T03 검사용 임시 합성 기관')`;
      temp.orgCreated = true;
      await sql`insert into public.app_users (id, organization_id, auth_user_id, login_id, display_name, role, status)
        values (${temp.appUserId}::uuid, ${temp.orgId}::uuid, ${probe.user.id}::uuid, ${probeLogin}, 'T03 임시 합성 직원', 'PRACTITIONER', 'ACTIVE')`;
      temp.userCreated = true;
      const login = await passwordLogin(local, probeEmail, probePassword);
      const token = login.accessToken;
      const step = async (label, change, check) => {
        if (change) await change();
        const result = await me(token);
        expect(label, check(result), `HTTP ${result.status} ${result.status === 200 ? result.body?.data?.user?.role : errorCode(result)}`);
      };
      await step("같은 토큰: 시술자 /me 200(임시 기관 정보만)", null, (r) => r.status === 200 && r.body?.data?.user?.role === "PRACTITIONER" && r.body?.data?.organization?.id === temp.orgId);
      await step("같은 토큰: DB 역할 ADMIN 변경 즉시 반영", () => sql`update public.app_users set role = 'ADMIN' where id = ${temp.appUserId}::uuid`, (r) => r.status === 200 && r.body?.data?.user?.role === "ADMIN");
      await step("같은 토큰: DB 역할 PRACTITIONER로 되돌림 즉시 반영", () => sql`update public.app_users set role = 'PRACTITIONER' where id = ${temp.appUserId}::uuid`, (r) => r.status === 200 && r.body?.data?.user?.role === "PRACTITIONER");
      await step("같은 토큰: DB 비활성화 즉시 403 ACCOUNT_DISABLED", () => sql`update public.app_users set status = 'INACTIVE' where id = ${temp.appUserId}::uuid`, (r) => r.status === 403 && errorCode(r) === "ACCOUNT_DISABLED");
      await step("같은 토큰: 다시 활성화하면 200", () => sql`update public.app_users set status = 'ACTIVE' where id = ${temp.appUserId}::uuid`, (r) => r.status === 200);
      await step("같은 토큰: 기관 비활성화 즉시 403 ACCOUNT_DISABLED", () => sql`update public.organizations set status = 'INACTIVE' where id = ${temp.orgId}::uuid`, (r) => r.status === 403 && errorCode(r) === "ACCOUNT_DISABLED");
      await step("같은 토큰: 기관 다시 활성화하면 200", () => sql`update public.organizations set status = 'ACTIVE' where id = ${temp.orgId}::uuid`, (r) => r.status === 200);
      await step("같은 토큰: 업무 사용자 연결 해제 즉시 401 AUTH_INVALID", () => sql`update public.app_users set auth_user_id = null where id = ${temp.appUserId}::uuid`, (r) => r.status === 401 && errorCode(r) === "AUTH_INVALID");
    }
    })();
  } catch (error) {
    record("검사 실행", "INCOMPLETE", `예외 ${error instanceof Error ? error.name : "unknown"}`);
  } finally {
    cleanupFailures = await cleanupTemp(temp, { sql, admin });
    await Promise.resolve(sql.end({ timeout: 5 })).catch(() => cleanupFailures.push("DB 연결 종료 실패"));
  }
  const mailAfter = await mailCount(local);
  if (mailBefore === null || mailAfter === null) record("메일 미발송", "INCOMPLETE", "로컬 메일 확인 도구(Mailpit) 응답 없음");
  else expect("메일 미발송(로컬 Mailpit 수신 수 변화 없음)", mailAfter === mailBefore, `전 ${mailBefore} · 후 ${mailAfter}`);

  const names = { PASS: "통과", FAIL: "실패", INCOMPLETE: "미완료" };
  for (const item of records) out(`${names[item.outcome]}\t${item.label}\t${item.detail ?? ""}`);
  const created = temp.orgCreated || temp.userCreated || temp.authUserIds.length > 0;
  if (cleanupFailures.length > 0) for (const failure of cleanupFailures) out(`정리 실패\t${failure}`);
  else out(created ? "정리: 검사가 만든 임시 합성 기관·직원·인증 사용자 삭제 완료" : "정리: 검사가 만든 임시 데이터 없음");
  const summary = summarizeChecks(records, { cleanupOk: cleanupFailures.length === 0 });
  out(`요약: 통과 ${summary.passed} · 실패 ${summary.failed} · 미완료 ${summary.incomplete} · 정리 실패 ${cleanupFailures.length}`);
  out(summary.ok ? "결과: 통과" : "결과: 실패");
  return { summary, records, cleanupFailures };
}

async function main() {
  const local = readLocalSupabase();
  if (!local.ok) { console.error(`검사 미완료: ${local.reason}`); process.exit(2); }
  const password = process.env.LOCAL_STAFF_PASSWORD ?? "";
  if (!meetsPasswordPolicy(password)) { console.error("검사 미완료: LOCAL_STAFF_PASSWORD가 없거나 정책을 만족하지 않습니다(auth:setup-local에 쓴 값)."); process.exit(2); }
  const domain = (process.env.AUTH_EMAIL_DOMAIN ?? defaultAuthEmailDomain).trim().toLowerCase();
  let result;
  try {
    result = await runStaffAuthCheck({ local, password, domain });
  } catch (error) {
    console.error(`검사 미완료: ${error instanceof Error ? error.message : "알 수 없는 오류"}`);
    process.exit(2);
  }
  process.exit(result.summary.exitCode);
}

if (isMain(import.meta.url)) await main();
