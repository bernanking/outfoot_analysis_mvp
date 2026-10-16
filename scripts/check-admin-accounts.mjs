// 관리자 계정관리·로그인 차단(ban)·세션 폐기 효과의 로컬 통합 검사(T03 후속, AT-01·23·24·25의 계정관리 범위).
// 실행: 로컬 Supabase 실행 + `npm run functions:serve` 실행 중일 때 `npm run auth:check-admin-local`
//   선택 `-- --with-auth-outage`: 인증 서버 컨테이너를 잠시 멈춰(docker pause) 부분 실패를 실제로 재현하고 끝나면 반드시 재개합니다.
//
// 실제 Supabase Auth 로그인 토큰을 게이트웨이 경유로 Edge Function(/admin/users·/me)에 보내 판정합니다(mock 아님).
// - seed 기관·직원·인증 사용자를 바꾸지 않습니다. 이번 실행이 만든 임시 합성 기관 2개에 관리자를 직접 만들고(SQL + Auth Admin API),
//   나머지 계정은 관리자 API로 만듭니다. 끝나면 임시 기관에 속한 감사 기록·업무 사용자·인증 사용자와 기관, 따로 만든 인증 사용자만 지웁니다.
// - 공개 가입 차단 검사도 정리 범위 안(시작 직후)에서 합니다. 예상과 달리 가입이 성공하면 응답 사용자의 이메일이 이번 실행이 요청한 무작위
//   이메일과 같을 때만 정리 대상으로 추적해 지우고(check-staff-auth.mjs의 trackSignupUser), 확인할 수 없으면 지우지 않고 미완료로 드러냅니다.
//   잔여 행 검사는 모든 생성 가능 작업과 정리가 끝난 뒤에 합니다.
// - 키·토큰·비밀번호·임시 비밀번호·DB 접속 문자열·응답 본문은 출력하지 않고 항목별 판정과 HTTP 상태·오류 코드만 출력합니다.
// - 로그인 요청은 로컬 Auth 속도 제한(5분에 30회) 안에서 15회 안팎입니다. 다른 검사와 연달아 실행하면 제한에 걸릴 수 있습니다.
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { loginIdToAuthEmail } from "../packages/contracts/src/index.ts";
import { summarizeChecks, trackSignupUser } from "./check-staff-auth.mjs";
import { authAdmin, callJson, isLocalDbUrl, isLocalHttpUrl, isMain, readLocalSupabase } from "./local-supabase.mjs";
import { defaultAuthEmailDomain } from "./setup-local-staff-auth.mjs";

export function parseCheckOptions(argv) {
  return { withAuthOutage: argv.includes("--with-auth-outage") };
}

/** 로컬 Auth 정책(10자 이상·영문+숫자)을 만족하는 무작위 합성 비밀번호. 출력하지 않습니다. */
const syntheticPassword = () => `Chk${randomBytes(9).toString("hex")}9`;

/**
 * 이번 실행이 만든 것만 지웁니다. 임시 기관(이번 실행이 만든 ID)에 속한 행은 모두 이번 실행이 만든 것이므로
 * 그 직원의 인증 사용자 ID를 먼저 모은 뒤 감사 기록 → 업무 사용자 → 기관 → 인증 사용자 순서로 지웁니다. 실패는 숨기지 않고 돌려줍니다.
 * temp: { orgIds: string[], authUserIds: string[] }
 */
export async function cleanupAdminTemp(temp, { sql, admin }) {
  const failures = [];
  const authIds = new Set(temp.authUserIds);
  if (temp.orgIds.length > 0) {
    try {
      const rows = await sql`select auth_user_id::text as id from public.app_users where organization_id = any(${temp.orgIds}::uuid[]) and auth_user_id is not null`;
      for (const row of rows) authIds.add(row.id);
    } catch { failures.push("임시 기관 직원의 인증 사용자 ID 조회 실패"); }
    for (const [label, run] of [
      ["임시 인증 실패 감사 삭제 실패", () => sql`delete from public.auth_password_failures where organization_id = any(${temp.orgIds}::uuid[])`],
      ["임시 감사 기록 삭제 실패", () => sql`delete from public.audit_logs where organization_id = any(${temp.orgIds}::uuid[])`],
      ["임시 업무 사용자 삭제 실패", () => sql`delete from public.app_users where organization_id = any(${temp.orgIds}::uuid[])`],
      ["임시 기관 삭제 실패", () => sql`delete from public.organizations where id = any(${temp.orgIds}::uuid[])`],
    ]) {
      try { await run(); } catch { failures.push(label); }
    }
  }
  if (authIds.size > 0) {
    try { await sql`delete from public.auth_password_failures where auth_user_id = any(${[...authIds]}::uuid[])`; }
    catch { failures.push("기관 미귀속 임시 인증 실패 감사 삭제 실패"); }
  }
  for (const id of authIds) {
    const removed = await admin.deleteUser(id).catch(() => ({ ok: false, status: 0 }));
    if (!removed.ok && removed.status !== 404) failures.push(`임시 인증 사용자 삭제 실패(HTTP ${removed.status})`);
  }
  return { failures, authUsersRemoved: authIds.size };
}

function authContainerName() {
  const config = readFileSync(new URL("../supabase/config.toml", import.meta.url), "utf8");
  const projectId = /^project_id\s*=\s*"([^"]+)"/m.exec(config)?.[1];
  if (!projectId) throw new Error("project_id 없음");
  return `supabase_auth_${projectId}`;
}

export async function runAdminAccountCheck({ local, domain = defaultAuthEmailDomain, withAuthOutage = false }, deps = {}) {
  if (!isLocalHttpUrl(local.apiUrl) || !isLocalDbUrl(local.dbUrl)) throw new Error("로컬 Supabase 주소가 아닙니다(원격 사용 금지).");
  const out = deps.out ?? ((line) => console.log(line));
  const sql = (deps.sqlFactory ?? ((url) => postgres(url, { max: 2, onnotice: () => undefined })))(local.dbUrl);
  const admin = authAdmin(local);
  const records = [];
  const skipped = [];
  const observed = [];
  const record = (label, outcome, detail) => records.push({ label, outcome, detail });
  const expect = (label, condition, detail) => record(label, condition ? "PASS" : "FAIL", detail);
  const base = `${local.apiUrl}/functions/v1/api/v1`;
  const api = (path, { method = "GET", token, body } = {}) => callJson(`${base}${path}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, body });
  const code = (result) => result.body?.error?.code ?? result.body?.error_code ?? "-";
  const show = (result) => `HTTP ${result.status} ${code(result)}`;
  const email = (loginId) => loginIdToAuthEmail(loginId, domain);
  const login = async (loginId, password) => {
    const result = await callJson(`${local.apiUrl}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: local.publishableKey }, body: { email: email(loginId), password } });
    return { status: result.status, errorCode: result.body?.error_code ?? null, accessToken: result.body?.access_token ?? null, refreshToken: result.body?.refresh_token ?? null };
  };
  const refresh = (refreshToken) => callJson(`${local.apiUrl}/auth/v1/token?grant_type=refresh_token`, { method: "POST", headers: { apikey: local.publishableKey }, body: { refresh_token: refreshToken } });
  const authUserCheck = (accessToken) => callJson(`${local.apiUrl}/auth/v1/user`, { headers: { apikey: local.publishableKey, authorization: `Bearer ${accessToken}` } });
  const me = (token) => api("/me", { token });
  const mailCount = async () => {
    if (!local.mailpitUrl) return null;
    const result = await callJson(`${local.mailpitUrl}/api/v1/messages`);
    return result.status === 200 && typeof result.body?.total === "number" ? result.body.total : null;
  };
  const authUsersWithEmail = async (address) => Number((await sql`select count(*)::int as n from auth.users where lower(email) = ${address}`)[0].n);
  const row = async (id) => (await sql`select status, role, version, auth_sync_required, password_change_required from public.app_users where id = ${id}::uuid`)[0] ?? null;

  const tag = `chk${randomBytes(3).toString("hex")}`;
  const temp = { orgIds: [], authUserIds: [] };
  const temporaryPasswords = [];
  const seedQuery = () => sql`select id::text, status, role, version, auth_user_id::text from public.app_users where organization_id = '00000000-0000-4000-8000-000000000001' order by id`;
  // 첫 DB 조회도 아래 try 안에서 합니다(실패해도 정리·집계를 거침).
  let seedBefore = null;
  const mailBefore = await mailCount();
  let paused = null;
  let cleanup = { failures: [], authUsersRemoved: 0 };

  /** 임시 기관에 관리자를 직접 만듭니다(관리자 API를 부를 첫 관리자). */
  async function directAdmin(orgId, name) {
    const loginId = `${tag}.${name}`;
    const password = syntheticPassword();
    const created = await admin.createUser({ email: email(loginId), password, email_confirm: true });
    if (!created.ok) throw new Error(`임시 관리자 인증 사용자 생성 실패(HTTP ${created.status})`);
    temp.authUserIds.push(created.user.id);
    const id = randomUUID();
    await sql`insert into public.app_users (id, organization_id, auth_user_id, login_id, display_name, role, status)
      values (${id}::uuid, ${orgId}::uuid, ${created.user.id}::uuid, ${loginId}, ${`검사 임시 관리자 ${name}`}, 'ADMIN', 'ACTIVE')`;
    const session = await login(loginId, password);
    if (!session.accessToken) throw new Error(`임시 관리자 로그인 실패(HTTP ${session.status})`);
    return { id, loginId, token: session.accessToken };
  }

  try {
    await (async () => {
      const health = await callJson(`${base}/health`);
      if (health.status !== 200) { record("함수 응답", "INCOMPLETE", `HTTP ${health.status} · npm run functions:serve 실행 여부 확인`); return; }

      // 공개 가입 차단(AT-25). 정리 범위 안에서 먼저 확인하고, 예상 밖 가입이면 이번 실행이 요청한 이메일의 사용자만 추적합니다.
      const signupEmail = `${tag}.signup@${domain}`;
      const signup = await callJson(`${local.apiUrl}/auth/v1/signup`, { method: "POST", headers: { apikey: local.publishableKey }, body: { email: signupEmail, password: syntheticPassword() } });
      expect("공개 회원가입 여전히 차단", signup.status === 422 && signup.body?.error_code === "signup_disabled", show(signup));
      const createdBySignup = trackSignupUser(signup, signupEmail);
      if (createdBySignup.userId) temp.authUserIds.push(createdBySignup.userId);
      else if (createdBySignup.unconfirmed) record("예상 밖 가입 사용자 정리", "INCOMPLETE", "응답에서 이번 실행이 만든 사용자를 확인하지 못해 정리하지 않음");

      seedBefore = await seedQuery();

      const orgA = randomUUID();
      const orgB = randomUUID();
      await sql`insert into public.organizations (id, name) values (${orgA}::uuid, '검사 임시 합성 기관 A'), (${orgB}::uuid, '검사 임시 합성 기관 B')`;
      temp.orgIds.push(orgA, orgB);
      const a1 = await directAdmin(orgA, "admin1");
      const a2 = await directAdmin(orgA, "admin2");
      const b1 = await directAdmin(orgB, "adminb");

      // ── 접근 제어 ────────────────────────────────────────────────
      const anonymous = await api("/admin/users");
      expect("토큰 없음: 관리자 목록 401 AUTH_INVALID", anonymous.status === 401 && code(anonymous) === "AUTH_INVALID", show(anonymous));
      const listA = await api("/admin/users", { token: a1.token });
      const listedIds = (listA.body?.data?.users ?? []).map((user) => user.loginId).sort();
      expect("관리자: 같은 기관 직원만 목록(다른 기관·seed 없음)", listA.status === 200 && JSON.stringify(listedIds) === JSON.stringify([a1.loginId, a2.loginId].sort()), `${show(listA)} · ${listedIds.length}명`);
      const authIdsA = (await sql`select auth_user_id::text as id from public.app_users where organization_id = ${orgA}::uuid`).map((item) => item.id);
      expect("관리자 목록에 인증 사용자 ID 없음", listA.status === 200 && authIdsA.every((id) => !JSON.stringify(listA.body).includes(id)) && !("authUserId" in (listA.body?.data?.users?.[0] ?? {})), "응답 키 확인");

      // ── 생성(AT-01·25) ───────────────────────────────────────────
      const rawId = `  ${tag.toUpperCase()}.Staff  `;
      const staffLogin = `${tag}.staff`;
      const createStaff = await api("/admin/users", { method: "POST", token: a1.token, body: { loginId: rawId, displayName: "검사 임시 시술자", role: "PRACTITIONER" } });
      const staff = createStaff.body?.data?.user;
      const staffPassword = createStaff.body?.data?.temporaryPassword;
      if (staffPassword) temporaryPasswords.push(staffPassword);
      expect("생성: 아이디 정규화(대소문자·앞뒤 공백) 후 ACTIVE·변경 필요 표시·임시 비밀번호 1회 응답", createStaff.status === 201 && staff?.loginId === staffLogin && staff?.status === "ACTIVE"
        && staff?.passwordChangeRequired === true && typeof staffPassword === "string", show(createStaff));
      if (!staff || !staffPassword) { record("이후 계정 검사", "INCOMPLETE", "생성 실패"); return; }
      const staffAuthMeta = (await sql`select raw_app_meta_data->>'outfoot_app_user_id' as owner, email_confirmed_at is not null as confirmed from auth.users where lower(email) = ${email(staffLogin)}`)[0];
      expect("생성: 인증 사용자는 내부 인증 이메일·확인됨·업무 사용자 표시(메일 발송 경로 아님)", staffAuthMeta?.owner === staff.id && staffAuthMeta?.confirmed === true, "auth.users 확인");
      let staffSession = await login(staffLogin, staffPassword);
      const staffMe = staffSession.accessToken ? await me(staffSession.accessToken) : { status: 0, body: null };
      expect("생성된 계정: 임시 비밀번호 로그인·/me 200(passwordChangeRequired=true, 강제 아님)", staffSession.status === 200 && staffMe.status === 200 && staffMe.body?.data?.user?.passwordChangeRequired === true, `Auth HTTP ${staffSession.status} · ${show(staffMe)}`);
      const practitionerList = await api("/admin/users", { token: staffSession.accessToken });
      expect("시술자: 관리자 목록 403 FORBIDDEN", practitionerList.status === 403 && code(practitionerList) === "FORBIDDEN", show(practitionerList));
      const practitionerCreate = await api("/admin/users", { method: "POST", token: staffSession.accessToken, body: { loginId: `${tag}.byprac`, displayName: "x", role: "ADMIN" } });
      expect("시술자: 계정 생성 403 FORBIDDEN(본문 역할 ADMIN 무시)", practitionerCreate.status === 403 && code(practitionerCreate) === "FORBIDDEN", show(practitionerCreate));

      const duplicate = await api("/admin/users", { method: "POST", token: a1.token, body: { loginId: staffLogin.toUpperCase(), displayName: "중복", role: "ADMIN" } });
      expect("중복 아이디(대소문자만 다름) 409 LOGIN_ID_TAKEN, 인증 사용자 1개", duplicate.status === 409 && code(duplicate) === "LOGIN_ID_TAKEN" && await authUsersWithEmail(email(staffLogin)) === 1, show(duplicate));
      const crossOrgDuplicate = await api("/admin/users", { method: "POST", token: b1.token, body: { loginId: staffLogin, displayName: "타기관 중복", role: "PRACTITIONER" } });
      expect("다른 기관 관리자도 같은 아이디 생성 불가(전역 유일) 409", crossOrgDuplicate.status === 409 && code(crossOrgDuplicate) === "LOGIN_ID_TAKEN", show(crossOrgDuplicate));
      for (const [label, body] of [
        ["형식 오류 아이디", { loginId: "bad id", displayName: "x", role: "PRACTITIONER" }],
        ["본문의 기관 ID", { loginId: `${tag}.orgfield`, displayName: "x", role: "ADMIN", organizationId: orgB }],
        ["정의하지 않은 역할", { loginId: `${tag}.rolebad`, displayName: "x", role: "OWNER" }],
      ]) {
        const result = await api("/admin/users", { method: "POST", token: a1.token, body });
        expect(`입력 검사: ${label} 400 VALIDATION_ERROR(입력값 미반영)`, result.status === 400 && code(result) === "VALIDATION_ERROR" && !JSON.stringify(result.body).includes(orgB), show(result));
      }
      expect("입력 검사 실패는 행·인증 사용자를 만들지 않음", Number((await sql`select count(*)::int as n from public.app_users where login_id in (${`${tag}.orgfield`}, ${`${tag}.rolebad`})`)[0].n) === 0, "DB 확인");

      const raceLogin = `${tag}.race`;
      const race = await Promise.all(Array.from({ length: 5 }, () => api("/admin/users", { method: "POST", token: a1.token, body: { loginId: raceLogin, displayName: "동시 생성", role: "PRACTITIONER" } })));
      for (const result of race) if (result.body?.data?.temporaryPassword) temporaryPasswords.push(result.body.data.temporaryPassword);
      const raceRows = await sql`select status from public.app_users where login_id = ${raceLogin}`;
      expect("같은 아이디 동시 생성 5건: 1건만 201, 나머지 409, 업무 사용자·인증 사용자 각 1개", race.filter((result) => result.status === 201).length === 1
        && race.filter((result) => result.status === 409).length === 4 && raceRows.length === 1 && raceRows[0].status === "ACTIVE" && await authUsersWithEmail(email(raceLogin)) === 1,
      race.map((result) => `${result.status}${result.status === 409 ? `:${code(result)}` : ""}`).join(","));

      const strangerLogin = `${tag}.stranger`;
      const stranger = await admin.createUser({ email: email(strangerLogin), password: syntheticPassword(), email_confirm: true });
      if (stranger.ok) temp.authUserIds.push(stranger.user.id);
      const conflict = await api("/admin/users", { method: "POST", token: a1.token, body: { loginId: strangerLogin, displayName: "충돌", role: "ADMIN" } });
      const strangerAfter = stranger.ok ? await admin.getUser(stranger.user.id) : null;
      const strangerMeta = stranger.ok ? (await sql`select raw_app_meta_data ? 'outfoot_app_user_id' as marked from auth.users where id = ${stranger.user.id}::uuid`)[0] : null;
      expect("이 시스템이 만들지 않은 같은 이메일의 인증 사용자: 409 AUTH_ACCOUNT_CONFLICT, 연결·삭제·수정 없음, 예약 정리", stranger.ok && conflict.status === 409 && code(conflict) === "AUTH_ACCOUNT_CONFLICT"
        && strangerAfter?.email === email(strangerLogin) && strangerMeta?.marked === false && Number((await sql`select count(*)::int as n from public.app_users where login_id = ${strangerLogin}`)[0].n) === 0, show(conflict));

      // ── 다른 기관 대상 ─────────────────────────────────────────
      const b1Before = await row(b1.id);
      const crossPatch = await api(`/admin/users/${b1.id}`, { method: "PATCH", token: a1.token, body: { version: b1Before.version, status: "INACTIVE" } });
      const crossReset = await api(`/admin/users/${b1.id}/password-reset`, { method: "POST", token: a1.token, body: { version: b1Before.version } });
      const crossProvision = await api(`/admin/users/${b1.id}/provisioning`, { method: "DELETE", token: a1.token });
      const b1After = await row(b1.id);
      expect("다른 기관 사용자 변경·초기화·생성 취소 모두 404, 대상 그대로", [crossPatch, crossReset, crossProvision].every((result) => result.status === 404 && code(result) === "NOT_FOUND")
        && JSON.stringify(b1After) === JSON.stringify(b1Before), [crossPatch, crossReset, crossProvision].map((result) => result.status).join(","));
      const self = await api(`/admin/users/${a1.id}`, { method: "PATCH", token: a1.token, body: { version: 1, status: "INACTIVE" } });
      expect("본인 사용 중지 409 SELF_CHANGE_NOT_ALLOWED", self.status === 409 && code(self) === "SELF_CHANGE_NOT_ALLOWED", show(self));

      // ── 사용 중지(AT-01·23): DB 차단 → ban, 기존 접근 토큰·갱신 토큰·새 로그인 ────────────
      const beforeBanSession = staffSession;
      const deactivate = await api(`/admin/users/${staff.id}`, { method: "PATCH", token: a1.token, body: { version: staff.version, status: "INACTIVE" } });
      expect("사용 중지 200(changed, authSync=APPLIED)", deactivate.status === 200 && deactivate.body?.data?.changed === true && deactivate.body?.data?.authSync === "APPLIED"
        && deactivate.body?.data?.user?.status === "INACTIVE" && deactivate.body?.data?.user?.authSyncRequired === false, `${show(deactivate)} ${deactivate.body?.data?.authSync ?? ""}`);
      const oldAccessMe = await me(beforeBanSession.accessToken);
      expect("사용 중지 뒤 기존 접근 토큰: 업무 API /me 403 ACCOUNT_DISABLED", oldAccessMe.status === 403 && code(oldAccessMe) === "ACCOUNT_DISABLED", show(oldAccessMe));
      const oldAccessAuth = await authUserCheck(beforeBanSession.accessToken);
      expect("사용 중지 뒤 기존 접근 토큰: Auth 자기 정보 조회 403 user_banned", oldAccessAuth.status === 403 && code(oldAccessAuth) === "user_banned", show(oldAccessAuth));
      const oldRefresh = await refresh(beforeBanSession.refreshToken);
      expect("사용 중지 뒤 기존 갱신 토큰: 토큰 갱신 거부(user_banned)", oldRefresh.status === 400 && code(oldRefresh) === "user_banned", show(oldRefresh));
      const bannedLogin = await login(staffLogin, staffPassword);
      expect("사용 중지 뒤 새 로그인 거부(user_banned)", bannedLogin.status === 400 && bannedLogin.errorCode === "user_banned", `HTTP ${bannedLogin.status} ${bannedLogin.errorCode ?? ""}`);
      const repeat = await api(`/admin/users/${staff.id}`, { method: "PATCH", token: a1.token, body: { version: staff.version, status: "INACTIVE" } });
      expect("같은 사용 중지 재요청(오래된 버전): 200 changed=false, 감사 기록 추가 없음", repeat.status === 200 && repeat.body?.data?.changed === false
        && Number((await sql`select count(*)::int as n from public.audit_logs where entity_id = ${staff.id}::uuid and action = 'USER_DEACTIVATED'`)[0].n) === 1, `${show(repeat)} ${repeat.body?.data?.authSync ?? ""}`);
      const sessionsWhileBanned = Number((await sql`select count(*)::int as n from auth.sessions s join auth.users u on u.id = s.user_id where lower(u.email) = ${email(staffLogin)}`)[0].n);
      observed.push(`사용 중지(ban) 중 서버 세션 행: ${sessionsWhileBanned}개(ban은 세션을 지우지 않고 사용을 막음)`);

      // ── 다시 사용 ──────────────────────────────────────────────
      const reactivate = await api(`/admin/users/${staff.id}`, { method: "PATCH", token: a1.token, body: { version: deactivate.body.data.user.version, status: "ACTIVE" } });
      expect("다시 사용 200(authSync=APPLIED)", reactivate.status === 200 && reactivate.body?.data?.authSync === "APPLIED" && reactivate.body?.data?.user?.status === "ACTIVE", `${show(reactivate)} ${reactivate.body?.data?.authSync ?? ""}`);
      const revived = await refresh(beforeBanSession.refreshToken);
      expect("관찰: 다시 사용 뒤 사용 중지 전 갱신 토큰이 다시 통함(ban은 세션을 폐기하지 않음)", revived.status === 200, show(revived));
      observed.push(`다시 사용 뒤 사용 중지 전 갱신 토큰: HTTP ${revived.status}`);
      staffSession = await login(staffLogin, staffPassword);
      expect("다시 사용 뒤 같은 임시 비밀번호로 로그인 200", staffSession.status === 200, `HTTP ${staffSession.status}`);

      // ── 역할 변경(AT-24) ─────────────────────────────────────────
      let current = await row(staff.id);
      const promote = await api(`/admin/users/${staff.id}`, { method: "PATCH", token: a1.token, body: { version: current.version, role: "ADMIN" } });
      const promotedList = await api("/admin/users", { token: staffSession.accessToken });
      expect("관리자로 변경(authSync=NOT_REQUIRED) → 같은 토큰으로 관리자 목록 200", promote.status === 200 && promote.body?.data?.authSync === "NOT_REQUIRED" && promotedList.status === 200, `${show(promote)} · 목록 ${show(promotedList)}`);
      const staleRole = await api(`/admin/users/${staff.id}`, { method: "PATCH", token: a1.token, body: { version: current.version, role: "PRACTITIONER" } });
      expect("오래된 버전으로 역할 변경 409 VERSION_CONFLICT", staleRole.status === 409 && code(staleRole) === "VERSION_CONFLICT", show(staleRole));
      current = await row(staff.id);
      const demote = await api(`/admin/users/${staff.id}`, { method: "PATCH", token: a1.token, body: { version: current.version, role: "PRACTITIONER" } });
      const demotedList = await api("/admin/users", { token: staffSession.accessToken });
      const demotedMe = await me(staffSession.accessToken);
      const demotedRefresh = await refresh(staffSession.refreshToken);
      const demotedAuth = await authUserCheck(staffSession.accessToken);
      expect("시술자로 강등: 다음 요청부터 관리자 API 403 FORBIDDEN", demote.status === 200 && demotedList.status === 403 && code(demotedList) === "FORBIDDEN", `${show(demote)} · 목록 ${show(demotedList)}`);
      expect("강등 뒤 같은 토큰으로 시술자 기능(/me) 200·역할 PRACTITIONER", demotedMe.status === 200 && demotedMe.body?.data?.user?.role === "PRACTITIONER", show(demotedMe));
      expect("강등은 ban·로그아웃 없음(Auth 자기 정보 200, 토큰 갱신 200)", demotedAuth.status === 200 && demotedRefresh.status === 200, `user ${demotedAuth.status} · 갱신 ${demotedRefresh.status}`);

      // ── 비밀번호 초기화 ─────────────────────────────────────────
      const preReset = await login(staffLogin, staffPassword);
      current = await row(staff.id);
      const reset = await api(`/admin/users/${staff.id}/password-reset`, { method: "POST", token: a1.token, body: { version: current.version } });
      const resetPassword = reset.body?.data?.temporaryPassword;
      if (resetPassword) temporaryPasswords.push(resetPassword);
      expect("비밀번호 초기화 200(새 임시 비밀번호 1회, 변경 필요 표시)", reset.status === 200 && typeof resetPassword === "string" && resetPassword !== staffPassword && reset.body?.data?.user?.passwordChangeRequired === true, show(reset));
      const staleReset = await api(`/admin/users/${staff.id}/password-reset`, { method: "POST", token: a1.token, body: { version: current.version } });
      expect("같은 버전으로 다시 초기화(두 번 누름) 409 VERSION_CONFLICT", staleReset.status === 409 && code(staleReset) === "VERSION_CONFLICT", show(staleReset));
      const oldPasswordLogin = await login(staffLogin, staffPassword);
      const newPasswordLogin = resetPassword ? await login(staffLogin, resetPassword) : { status: 0 };
      expect("초기화 뒤 이전 비밀번호 거부·새 임시 비밀번호 로그인", oldPasswordLogin.status === 400 && oldPasswordLogin.errorCode === "invalid_credentials" && newPasswordLogin.status === 200, `이전 ${oldPasswordLogin.status} · 새 ${newPasswordLogin.status}`);
      const preResetRefresh = await refresh(preReset.refreshToken);
      const preResetAuth = await authUserCheck(preReset.accessToken);
      expect("초기화 뒤 이전 세션: 갱신 토큰 거부·Auth 자기 정보 403(서버 세션 폐기)", preResetRefresh.status === 400 && preResetAuth.status === 403, `갱신 ${show(preResetRefresh)} · user ${show(preResetAuth)}`);
      const preResetBusiness = await me(preReset.accessToken);
      expect("관찰: 초기화 전 접근 토큰은 만료 전까지 업무 API /me 200(서명 유효, 업무 API는 세션 테이블을 보지 않음)", preResetBusiness.status === 200, show(preResetBusiness));
      observed.push(`비밀번호 초기화 뒤 이전 접근 토큰으로 업무 API: HTTP ${preResetBusiness.status}`);

      // ── 감사 기록 ──────────────────────────────────────────────
      const audits = await sql`select action, actor_user_id::text as actor, metadata::text as metadata from public.audit_logs where organization_id = ${orgA}::uuid order by occurred_at`;
      const actions = audits.map((item) => item.action);
      expect("감사 기록: 생성·사용 중지·다시 사용·역할 변경 2·초기화가 요청자 기준으로 남음", ["USER_CREATED", "USER_DEACTIVATED", "USER_REACTIVATED", "USER_ROLE_CHANGED", "USER_PASSWORD_RESET"].every((action) => actions.includes(action))
        && actions.filter((action) => action === "USER_ROLE_CHANGED").length === 2 && audits.every((item) => item.actor === a1.id), actions.join(","));
      expect("감사 기록 metadata에 임시 비밀번호 없음", temporaryPasswords.length > 0 && audits.every((item) => temporaryPasswords.every((value) => !item.metadata.includes(value))), `${audits.length}건`);

      // ── 사용 중지된 요청자·비활성 기관 ─────────────────────────────
      const third = await api("/admin/users", { method: "POST", token: a1.token, body: { loginId: `${tag}.admin3`, displayName: "검사 임시 관리자 3", role: "ADMIN" } });
      const thirdPassword = third.body?.data?.temporaryPassword;
      if (thirdPassword) temporaryPasswords.push(thirdPassword);
      const thirdSession = thirdPassword ? await login(`${tag}.admin3`, thirdPassword) : { accessToken: null };
      const offThird = await api(`/admin/users/${third.body?.data?.user?.id}`, { method: "PATCH", token: a1.token, body: { version: third.body?.data?.user?.version, status: "INACTIVE" } });
      const disabledActor = thirdSession.accessToken ? await api("/admin/users", { token: thirdSession.accessToken }) : { status: 0, body: null };
      expect("사용 중지된 관리자: 기존 토큰으로 관리자 API 403 ACCOUNT_DISABLED", offThird.status === 200 && disabledActor.status === 403 && code(disabledActor) === "ACCOUNT_DISABLED", `${show(offThird)} · ${show(disabledActor)}`);
      await sql`update public.organizations set status = 'INACTIVE' where id = ${orgB}::uuid`;
      const inactiveOrg = await api("/admin/users", { token: b1.token });
      expect("비활성 기관의 관리자: 관리자 API 403 ACCOUNT_DISABLED", inactiveOrg.status === 403 && code(inactiveOrg) === "ACCOUNT_DISABLED", show(inactiveOrg));

      // ── 관리자끼리 서로 강등(동시) ─────────────────────────────────
      const [v1, v2] = [await row(a1.id), await row(a2.id)];
      const [first, second] = await Promise.all([
        api(`/admin/users/${a2.id}`, { method: "PATCH", token: a1.token, body: { version: v2.version, role: "PRACTITIONER" } }),
        api(`/admin/users/${a1.id}`, { method: "PATCH", token: a2.token, body: { version: v1.version, role: "PRACTITIONER" } }),
      ]);
      const activeAdmins = Number((await sql`select count(*)::int as n from public.app_users where organization_id = ${orgA}::uuid and role = 'ADMIN' and status = 'ACTIVE'`)[0].n);
      const statuses = [first.status, second.status].sort();
      expect("관리자 A↔B 동시 강등: 하나만 성공·하나는 403, 사용 중 관리자 1명 이상 유지", JSON.stringify(statuses) === JSON.stringify([200, 403]) && activeAdmins >= 1, `${show(first)} / ${show(second)} · 사용 중 관리자 ${activeAdmins}`);
      const survivor = first.status === 200 ? a1 : a2;

      // ── 인증 서버 장애 중 부분 실패(선택) ───────────────────────────
      if (!withAuthOutage) {
        skipped.push("인증 서버 장애 중 부분 실패 재현(--with-auth-outage로 실행)");
        return;
      }
      const outageLogin = `${tag}.outage`;
      const victimCreate = await api("/admin/users", { method: "POST", token: survivor.token, body: { loginId: `${tag}.victim`, displayName: "검사 장애 대상", role: "PRACTITIONER" } });
      const victimPassword = victimCreate.body?.data?.temporaryPassword;
      if (victimPassword) temporaryPasswords.push(victimPassword);
      const victimSession = victimPassword ? await login(`${tag}.victim`, victimPassword) : { accessToken: null };
      if (!victimCreate.body?.data?.user || !victimSession.accessToken) { record("장애 재현 준비", "INCOMPLETE", show(victimCreate)); return; }
      const victim = victimCreate.body.data.user;
      paused = authContainerName();
      execFileSync("docker", ["pause", paused], { stdio: "ignore" });
      try {
        const pendingCreate = await api("/admin/users", { method: "POST", token: survivor.token, body: { loginId: outageLogin, displayName: "검사 장애 중 생성", role: "PRACTITIONER" } });
        const pendingRow = (await sql`select id::text, status from public.app_users where login_id = ${outageLogin}`)[0];
        expect("장애 중 생성: 502 ACCOUNT_PROVISIONING_INCOMPLETE, PENDING 예약 남음", pendingCreate.status === 502 && code(pendingCreate) === "ACCOUNT_PROVISIONING_INCOMPLETE" && pendingRow?.status === "PENDING", show(pendingCreate));
        const pendingList = await api("/admin/users", { token: survivor.token });
        expect("장애 중에도 목록에 생성 미완료(PENDING) 표시", pendingList.status === 200 && pendingList.body?.data?.users?.some((user) => user.loginId === outageLogin && user.status === "PENDING"), show(pendingList));
        const offDuringOutage = await api(`/admin/users/${victim.id}`, { method: "PATCH", token: survivor.token, body: { version: victim.version, status: "INACTIVE" } });
        const victimRow = await row(victim.id);
        const victimMe = await me(victimSession.accessToken);
        expect("장애 중 사용 중지: 200 authSync=FAILED(숨기지 않음), DB INACTIVE·동기화 필요, 업무 API는 이미 403", offDuringOutage.status === 200 && offDuringOutage.body?.data?.authSync === "FAILED"
          && victimRow.status === "INACTIVE" && victimRow.auth_sync_required === true && victimMe.status === 403, `${show(offDuringOutage)} ${offDuringOutage.body?.data?.authSync ?? ""} · /me ${victimMe.status}`);
        const resetDuringOutage = await api(`/admin/users/${victim.id}/password-reset`, { method: "POST", token: survivor.token, body: { version: victimRow.version } });
        const victimAfterReset = await row(victim.id);
        expect("장애 중 비밀번호 초기화: 502 PASSWORD_RESET_FAILED, DB 변경 없음", resetDuringOutage.status === 502 && code(resetDuringOutage) === "PASSWORD_RESET_FAILED" && victimAfterReset.version === victimRow.version, show(resetDuringOutage));
        const cancelDuringOutage = pendingRow ? await api(`/admin/users/${pendingRow.id}/provisioning`, { method: "DELETE", token: survivor.token }) : { status: 0, body: null };
        expect("장애 중 생성 취소: 502 AUTH_ADMIN_FAILED, 예약 그대로", cancelDuringOutage.status === 502 && code(cancelDuringOutage) === "AUTH_ADMIN_FAILED" && (await row(pendingRow.id))?.status === "PENDING", show(cancelDuringOutage));
      } finally {
        execFileSync("docker", ["unpause", paused], { stdio: "ignore" });
        paused = null;
      }
      // 인증 서버가 다시 응답할 때까지 잠시 기다립니다.
      for (let attempt = 0; attempt < 20; attempt += 1) {
        if ((await callJson(`${local.apiUrl}/auth/v1/health`, { headers: { apikey: local.publishableKey } })).status === 200) break;
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      const pendingRow = (await sql`select id::text from public.app_users where login_id = ${outageLogin}`)[0];
      const resumed = pendingRow ? await api(`/admin/users/${pendingRow.id}/provisioning`, { method: "POST", token: survivor.token }) : { status: 0, body: null };
      const resumedPassword = resumed.body?.data?.temporaryPassword;
      if (resumedPassword) temporaryPasswords.push(resumedPassword);
      const resumedLogin = resumedPassword ? await login(outageLogin, resumedPassword) : { status: 0 };
      expect("복구 뒤 생성 이어서 하기: 200 ACTIVE·새 임시 비밀번호 로그인·인증 사용자 1개", resumed.status === 200 && resumed.body?.data?.user?.status === "ACTIVE" && resumedLogin.status === 200 && await authUsersWithEmail(email(outageLogin)) === 1,
        `${show(resumed)} · 로그인 ${resumedLogin.status}`);
      const victimRow = await row(victim.id);
      const retrySync = await api(`/admin/users/${victim.id}`, { method: "PATCH", token: survivor.token, body: { version: victimRow.version, status: "INACTIVE" } });
      const victimBanned = await login(`${tag}.victim`, victimPassword);
      expect("복구 뒤 같은 사용 중지 재요청: changed=false·authSync=APPLIED, 새 로그인 user_banned", retrySync.status === 200 && retrySync.body?.data?.changed === false && retrySync.body?.data?.authSync === "APPLIED"
        && victimBanned.errorCode === "user_banned", `${show(retrySync)} ${retrySync.body?.data?.authSync ?? ""} · 로그인 ${victimBanned.status} ${victimBanned.errorCode ?? ""}`);
      const cancelLogin = `${tag}.cancel`;
      execFileSync("docker", ["pause", (paused = authContainerName())], { stdio: "ignore" });
      let cancelPending;
      try {
        cancelPending = await api("/admin/users", { method: "POST", token: survivor.token, body: { loginId: cancelLogin, displayName: "검사 취소 대상", role: "PRACTITIONER" } });
      } finally {
        execFileSync("docker", ["unpause", paused], { stdio: "ignore" });
        paused = null;
      }
      for (let attempt = 0; attempt < 20; attempt += 1) {
        if ((await callJson(`${local.apiUrl}/auth/v1/health`, { headers: { apikey: local.publishableKey } })).status === 200) break;
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      const cancelRow = (await sql`select id::text from public.app_users where login_id = ${cancelLogin}`)[0];
      const cancelled = cancelRow ? await api(`/admin/users/${cancelRow.id}/provisioning`, { method: "DELETE", token: survivor.token }) : { status: 0, body: null };
      expect("복구 뒤 생성 취소: 200, 예약 행·인증 사용자 없음", cancelPending.status === 502 && cancelled.status === 200 && Number((await sql`select count(*)::int as n from public.app_users where login_id = ${cancelLogin}`)[0].n) === 0
        && await authUsersWithEmail(email(cancelLogin)) === 0, `생성 ${show(cancelPending)} · 취소 ${show(cancelled)}`);
    })();
  } catch (error) {
    record("검사 실행", "INCOMPLETE", `예외 ${error instanceof Error ? error.name : "unknown"}`);
  } finally {
    if (paused) {
      try { execFileSync("docker", ["unpause", paused], { stdio: "ignore" }); } catch { cleanup.failures.push("인증 서버 컨테이너 재개 실패(docker unpause 확인 필요)"); }
    }
    const result = await cleanupAdminTemp(temp, { sql, admin });
    cleanup = { failures: [...cleanup.failures, ...result.failures], authUsersRemoved: result.authUsersRemoved };
  }

  // 잔여 확인은 모든 생성 가능 작업(가입 검사 포함)과 정리가 끝난 뒤에 합니다.
  try {
    if (seedBefore !== null) {
      const seedAfter = await seedQuery();
      expect("seed 기관 직원 변화 없음(상태·역할·버전·인증 연결)", JSON.stringify(seedAfter) === JSON.stringify(seedBefore), `${seedAfter.length}명`);
    }
    const leftovers = Number((await sql`select count(*)::int as n from public.app_users where login_id like ${`${tag}.%`}`)[0].n)
      + Number((await sql`select count(*)::int as n from auth.users where lower(email) like ${`${tag}.%`}`)[0].n);
    expect("정리 뒤 이번 실행의 업무 사용자·인증 사용자 남지 않음", leftovers === 0, `남은 행 ${leftovers}`);
  } catch {
    record("정리 확인", "INCOMPLETE", "DB 조회 실패");
  }
  const mailAfter = await mailCount();
  if (mailBefore === null || mailAfter === null) record("메일 미발송", "INCOMPLETE", "로컬 메일 확인 도구(Mailpit) 응답 없음");
  else expect("메일 미발송(계정 생성·초기화 포함, Mailpit 수신 수 변화 없음)", mailAfter === mailBefore, `전 ${mailBefore} · 후 ${mailAfter}`);
  await Promise.resolve(sql.end({ timeout: 5 })).catch(() => cleanup.failures.push("DB 연결 종료 실패"));

  const names = { PASS: "통과", FAIL: "실패", INCOMPLETE: "미완료" };
  for (const item of records) out(`${names[item.outcome]}\t${item.label}\t${item.detail ?? ""}`);
  for (const item of skipped) out(`건너뜀\t${item}`);
  for (const item of observed) out(`관찰\t${item}`);
  if (cleanup.failures.length > 0) for (const failure of cleanup.failures) out(`정리 실패\t${failure}`);
  else if (temp.orgIds.length === 0 && cleanup.authUsersRemoved === 0) out("정리: 이번 실행이 만든 임시 데이터 없음");
  else out(`정리: 이번 실행이 만든 임시 기관 ${temp.orgIds.length}개와 그 직원·감사 기록, 인증 사용자 ${cleanup.authUsersRemoved}개 삭제 완료`);
  const summary = summarizeChecks(records, { cleanupOk: cleanup.failures.length === 0 });
  out(`요약: 통과 ${summary.passed} · 실패 ${summary.failed} · 미완료 ${summary.incomplete} · 건너뜀 ${skipped.length} · 정리 실패 ${cleanup.failures.length}`);
  out(summary.ok ? "결과: 통과" : "결과: 실패");
  return { summary, records, cleanupFailures: cleanup.failures };
}

async function main() {
  const local = readLocalSupabase();
  if (!local.ok) { console.error(`검사 미완료: ${local.reason}`); process.exit(2); }
  const domain = (process.env.AUTH_EMAIL_DOMAIN ?? defaultAuthEmailDomain).trim().toLowerCase();
  let result;
  try {
    result = await runAdminAccountCheck({ local, domain, ...parseCheckOptions(process.argv.slice(2)) });
  } catch (error) {
    console.error(`검사 미완료: ${error instanceof Error ? error.message : "알 수 없는 오류"}`);
    process.exit(2);
  }
  process.exit(result.summary.exitCode);
}

if (isMain(import.meta.url)) await main();
