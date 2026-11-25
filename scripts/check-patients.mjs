// 환자 검색·등록·수정·중복 후보·회차 조회의 로컬 통합 검사(T05, AT-02·19와 T03에서 이관한 AT-24 환자 조회 허용).
// 실행: 로컬 Supabase 실행 + `npm run functions:serve` 실행 중일 때 `npm run patients:check-local`
//   선택 `-- --functions-log <파일>`: functions serve 출력을 저장한 파일에서 이번 실행의 합성 이름·전화번호가 보이지 않는지 확인합니다.
//
// 실제 Supabase Auth 로그인 토큰을 게이트웨이 경유로 Edge Function(/patients·/admin/users)에 보내 판정합니다(mock 아님).
// - seed 기관·직원·환자·상담을 바꾸지 않습니다. 이번 실행이 만든 임시 합성 기관 2개에 직원을 직접 만들고(SQL + Auth Admin API),
//   환자는 API로 만듭니다. 회차 표시 확인용 상담은 임시 기관에만 SQL로 넣습니다(상담 생성 API는 T06).
//   끝나면 임시 기관에 속한 감사 기록·상담 유형·상담·환자·직원·기관과 그 인증 사용자만 지웁니다. 실패는 숨기지 않습니다.
// - 전화번호는 합성 번호(010-0000-xxxx)만 씁니다. 키·토큰·비밀번호·DB 접속 문자열·응답 본문·이름·전화번호 원문은 출력하지 않습니다.
// - 로그인 요청은 5회입니다(로컬 Auth 속도 제한 5분 30회 안). 같은 번호 51명 준비 등으로 환자 API 요청은 약 90회입니다.
// - 관찰 항목(판정 아님): 기관 비활성화·직원 사용 중지와 엇갈린 환자 쓰기를 실제 DB 연결 두 개로 재현해 기록합니다.
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { loginIdToAuthEmail } from "../packages/contracts/src/index.ts";
import { summarizeChecks } from "./check-staff-auth.mjs";
import { authAdmin, callJson, isLocalDbUrl, isLocalHttpUrl, isMain, readLocalSupabase } from "./local-supabase.mjs";
import { defaultAuthEmailDomain } from "./setup-local-staff-auth.mjs";

const seedOrg = "00000000-0000-4000-8000-000000000001";

export function parsePatientCheckOptions(argv) {
  const index = argv.indexOf("--functions-log");
  return { functionsLog: index !== -1 ? argv[index + 1] ?? null : null };
}

const syntheticPassword = () => `Pat${randomBytes(9).toString("hex")}7`;
/** 합성 휴대전화 번호(010-0000-xxxx, 한 실행 안에서 겹치지 않음). 출력하지 않습니다. */
const usedPhones = new Set();
function syntheticPhone() {
  for (;;) {
    const phone = `010-0000-${String(randomBytes(2).readUInt16BE(0) % 10000).padStart(4, "0")}`;
    if (!usedPhones.has(phone)) { usedPhones.add(phone); return phone; }
  }
}

/**
 * 이번 실행이 만든 임시 기관의 행만 지웁니다(감사 기록 → 상담 유형 → 상담 → 환자 → 직원 → 기관 → 인증 사용자).
 * temp: { orgIds: string[], authUserIds: string[] }
 */
export async function cleanupPatientTemp(temp, { sql, admin }) {
  const failures = [];
  const authIds = new Set(temp.authUserIds);
  if (temp.orgIds.length > 0) {
    try {
      const rows = await sql`select auth_user_id::text as id from public.app_users where organization_id = any(${temp.orgIds}::uuid[]) and auth_user_id is not null`;
      for (const row of rows) authIds.add(row.id);
    } catch { failures.push("임시 기관 직원의 인증 사용자 ID 조회 실패"); }
    for (const [label, run] of [
      ["임시 감사 기록 삭제 실패", () => sql`delete from public.audit_logs where organization_id = any(${temp.orgIds}::uuid[])`],
      ["임시 상담 유형 삭제 실패", () => sql`delete from public.consultation_concern_types where organization_id = any(${temp.orgIds}::uuid[])`],
      ["임시 상담 삭제 실패", () => sql`delete from public.consultations where organization_id = any(${temp.orgIds}::uuid[])`],
      ["임시 환자 삭제 실패", () => sql`delete from public.patients where organization_id = any(${temp.orgIds}::uuid[])`],
      ["임시 업무 사용자 삭제 실패", () => sql`delete from public.app_users where organization_id = any(${temp.orgIds}::uuid[])`],
      ["임시 기관 삭제 실패", () => sql`delete from public.organizations where id = any(${temp.orgIds}::uuid[])`],
    ]) {
      try { await run(); } catch { failures.push(label); }
    }
  }
  for (const id of authIds) {
    const removed = await admin.deleteUser(id).catch(() => ({ ok: false, status: 0 }));
    if (!removed.ok && removed.status !== 404) failures.push(`임시 인증 사용자 삭제 실패(HTTP ${removed.status})`);
  }
  return { failures, authUsersRemoved: authIds.size };
}

/**
 * 관찰(판정 아님, 2026-10-05 검토 보완): 환자 쓰기 트랜잭션(서버 역할, 요청자 행 FOR SHARE)이 상태를 읽은 뒤 ① 기관 비활성화 ② 직원 사용 중지가
 * 엇갈리면 실제 PostgreSQL에서 어떻게 되는지 한 건씩 기록합니다(여러 요청의 동시 진행은 시험하지 않음). 요청 순서는 게이트(Promise)로 제어합니다.
 * 2026-10-05 재검토 보완: 역할 전환·첫 조회가 실패해도 읽기 대기가 실패로 끝나고, 모든 경로에서 게이트 해제·트랜잭션 종료·두 연결 종료를 거칩니다.
 * 관찰을 끝까지 하지 못하면 complete=false와 사유(오류 원문·쿼리·연결 문자열 없이 단계와 SQLSTATE만)를 돌려주고, 호출자는 미완료로 집계합니다.
 * 임시 기관은 만들기 전에 temp.orgIds에 넣어 바깥 정리 범위에 들어가게 합니다. connect는 테스트에서 실패 주입용 가짜 연결로 바꿉니다.
 */
export async function observeOrganizationRace({ dbUrl, temp, owner, connect = (url) => postgres(url, { max: 1, prepare: false, onnotice: () => undefined }) }) {
  const writer = connect(dbUrl);
  const other = connect(dbUrl);
  const org = randomUUID();
  const actor = randomUUID();
  const lines = [];
  const problems = [];
  const sqlState = (error) => (typeof error?.code === "string" && /^[0-9A-Z]{5}$/.test(error.code) ? error.code : "코드 없음");

  /** 쓰기 트랜잭션. read는 상태를 읽으면 끝나고, 그 전에 트랜잭션이 실패하면 그 실패로 끝납니다. 호출자는 proceed를 항상 열어 트랜잭션을 끝냅니다. */
  const startWrite = () => {
    let openRead;
    let failRead;
    let openProceed;
    const read = new Promise((resolve, reject) => { openRead = resolve; failRead = reject; });
    const proceed = new Promise((resolve) => { openProceed = resolve; });
    const result = writer.begin(async (tx) => {
      await tx.unsafe("set local role outfoot_api");
      const [state] = await tx`select u.status as "user", o.status as "org" from public.app_users u join public.organizations o on o.id = u.organization_id
        where u.organization_id = ${org}::uuid and u.id = ${actor}::uuid for share of u`;
      openRead(state);
      await proceed;
      await tx`insert into public.patients (id, organization_id, name) values (${randomUUID()}::uuid, ${org}::uuid, '경합 관찰 합성 환자')`;
    });
    // 읽기 전 실패를 읽기 대기에 전달합니다(읽은 뒤의 실패는 result로 확인). 두 약속 모두 처리 없는 거부로 남지 않게 합니다.
    result.catch((error) => failRead(error));
    read.catch(() => undefined);
    return { read, proceed: () => openProceed(), result };
  };
  /** 다른 연결의 상태 변경. 즉시 커밋 / 잠금 대기 시간 초과(55P03) / 그 밖의 오류로 나눕니다. */
  const tryUpdate = async (statement) => {
    try {
      await other.begin(async (tx) => { await tx.unsafe("set local lock_timeout = '800ms'"); await statement(tx); });
      return { outcome: "COMMITTED" };
    } catch (error) {
      return sqlState(error) === "55P03" ? { outcome: "WAITED" } : { outcome: "ERROR", code: sqlState(error) };
    }
  };
  const describe = (update) => (update.outcome === "COMMITTED" ? "즉시 커밋(대기 없음)" : "쓰기 트랜잭션이 끝날 때까지 대기(800ms 안에 진행 못 함)");

  /** 관찰 한 건: 쓰기가 상태를 읽은 뒤 다른 연결이 상태를 바꾸고, 쓰기를 계속해 커밋합니다. 끝까지 하지 못하면 사유를 남기고 null. */
  const observe = async (label, statement) => {
    const write = startWrite();
    let stage = "역할 전환·상태 조회";
    try {
      const seen = await write.read;
      stage = "상태 변경";
      const update = await tryUpdate(statement);
      if (update.outcome === "ERROR") { problems.push(`${label}: 상태 변경 요청 오류(SQLSTATE ${update.code})`); return null; }
      write.proceed();
      stage = "환자 쓰기";
      await write.result;
      return { seen, update };
    } catch (error) {
      problems.push(`${label}: ${stage} 실패(SQLSTATE ${sqlState(error)})`);
      return null;
    } finally {
      write.proceed();
      await write.result.catch(() => undefined);
    }
  };

  try {
    temp.orgIds.push(org);
    await owner`insert into public.organizations (id, name) values (${org}::uuid, '검사 임시 경합 관찰 기관')`;
    await owner`insert into public.app_users (id, organization_id, login_id, display_name, role, status) values (${actor}::uuid, ${org}::uuid, ${`race.${actor.slice(0, 8)}`}, '경합 관찰 직원', 'PRACTITIONER', 'ACTIVE')`;
    const first = await observe("첫 번째 관찰(기관 비활성화)", (tx) => tx`update public.organizations set status = 'INACTIVE' where id = ${org}::uuid`);
    if (first) lines.push(`기관 비활성화와 엇갈린 환자 쓰기: 쓰기가 읽은 기관 ${first.seen.org} → 기관 비활성화 ${describe(first.update)} → 쓰기 커밋됨(기관 행은 잠그지 않음, 다음 요청부터 인증 단계에서 거부, 한 건만 시험)`);
    await owner`update public.organizations set status = 'ACTIVE' where id = ${org}::uuid`;
    const second = await observe("두 번째 관찰(직원 사용 중지)", (tx) => tx`update public.app_users set status = 'INACTIVE' where id = ${actor}::uuid`);
    if (second) lines.push(`직원 사용 중지와 엇갈린 환자 쓰기: 사용 중지 ${describe(second.update)} → 쓰기 커밋됨(요청자 행 공유 잠금으로 직렬화, 한 건만 시험)`);
  } catch (error) {
    problems.push(`관찰 준비 실패(SQLSTATE ${sqlState(error)})`);
  } finally {
    for (const [name, connection] of [["쓰기", writer], ["상태 변경", other]]) {
      try { await connection.end({ timeout: 5 }); } catch { problems.push(`${name} 연결 종료 실패`); }
    }
  }
  return { lines, complete: problems.length === 0, reason: problems.length > 0 ? problems.join(" · ") : undefined };
}

/** 관찰 결과를 출력 줄과 집계 항목으로 바꿉니다. 관찰을 끝까지 하지 못했으면 미완료 항목을 만들어 정상 관찰·전체 통과로 숨기지 않습니다(종료 코드 2). */
export function raceObservationOutput(race) {
  return { observed: race.lines, record: race.complete ? null : { label: "기관 경합 관찰", outcome: "INCOMPLETE", detail: race.reason } };
}

export async function runPatientCheck({ local, domain = defaultAuthEmailDomain, functionsLog = null }, deps = {}) {
  if (!isLocalHttpUrl(local.apiUrl) || !isLocalDbUrl(local.dbUrl)) throw new Error("로컬 Supabase 주소가 아닙니다(원격 사용 금지).");
  const out = deps.out ?? ((line) => console.log(line));
  const sql = (deps.sqlFactory ?? ((url) => postgres(url, { max: 2, onnotice: () => undefined })))(local.dbUrl);
  const admin = authAdmin(local);
  const records = [];
  const record = (label, outcome, detail) => records.push({ label, outcome, detail });
  const observed = [];
  const expect = (label, condition, detail) => record(label, condition ? "PASS" : "FAIL", detail);
  const base = `${local.apiUrl}/functions/v1/api/v1`;
  const api = (path, { method = "GET", token, body } = {}) => callJson(`${base}${path}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, body });
  const code = (result) => result.body?.error?.code ?? "-";
  const show = (result) => `HTTP ${result.status} ${code(result)}`;
  const email = (loginId) => loginIdToAuthEmail(loginId, domain);
  const login = async (loginId, password) => {
    const result = await callJson(`${local.apiUrl}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: local.publishableKey }, body: { email: email(loginId), password } });
    return result.body?.access_token ?? null;
  };

  const tag = `pchk${randomBytes(3).toString("hex")}`;
  const temp = { orgIds: [], authUserIds: [] };
  const secretsToHide = [];
  const seedQuery = () => sql`
    select (select coalesce(md5(string_agg(p::text, '|' order by p.id)), '') from public.patients p where p.organization_id = ${seedOrg}::uuid) as patients,
      (select coalesce(md5(string_agg(c::text, '|' order by c.id)), '') from public.consultations c where c.organization_id = ${seedOrg}::uuid) as consultations,
      (select count(*)::int from public.audit_logs where organization_id = ${seedOrg}::uuid) as audits`;
  let seedBefore = null;
  let cleanup = { failures: [], authUsersRemoved: 0 };

  /** 임시 기관에 직원을 직접 만들고 로그인합니다. */
  async function directStaff(orgId, name, role) {
    const loginId = `${tag}.${name}`;
    const password = syntheticPassword();
    const created = await admin.createUser({ email: email(loginId), password, email_confirm: true });
    if (!created.ok) throw new Error(`임시 직원 인증 사용자 생성 실패(HTTP ${created.status})`);
    temp.authUserIds.push(created.user.id);
    const id = randomUUID();
    await sql`insert into public.app_users (id, organization_id, auth_user_id, login_id, display_name, role, status)
      values (${id}::uuid, ${orgId}::uuid, ${created.user.id}::uuid, ${loginId}, ${`검사 임시 ${name}`}, ${role}, 'ACTIVE')`;
    const token = await login(loginId, password);
    if (!token) throw new Error("임시 직원 로그인 실패");
    return { id, loginId, token };
  }

  try {
    await (async () => {
      const health = await callJson(`${base}/health`);
      if (health.status !== 200) { record("함수 응답", "INCOMPLETE", `HTTP ${health.status} · npm run functions:serve 실행 여부 확인`); return; }
      seedBefore = (await seedQuery())[0];

      const orgA = randomUUID();
      const orgB = randomUUID();
      await sql`insert into public.organizations (id, name) values (${orgA}::uuid, '검사 임시 합성 기관 A'), (${orgB}::uuid, '검사 임시 합성 기관 B')`;
      temp.orgIds.push(orgA, orgB);
      const adminA = await directStaff(orgA, "admin", "ADMIN");
      const practitioner = await directStaff(orgA, "prac", "PRACTITIONER");
      const demoted = await directStaff(orgA, "demote", "ADMIN");
      const leaver = await directStaff(orgA, "leaver", "PRACTITIONER");
      const other = await directStaff(orgB, "other", "PRACTITIONER");

      const phone = syntheticPhone();
      const phoneDigits = phone.replace(/-/g, "");
      const name = `검사 환자 ${tag}`;
      secretsToHide.push(name, phoneDigits);

      // 1) 등록: 정규화·암호화·조회 해시·감사(값 없음)
      const created = await api("/patients", { method: "POST", token: practitioner.token, body: { name: ` ${name} `, phone: `+82 ${phone.slice(1)}`, sex: "FEMALE", birthYear: 1984 } });
      const patient = created.body?.data?.patient;
      expect("등록 201: 이름 앞뒤 공백 제거, 버전 1, 상세 응답에 마스킹·전체 번호", created.status === 201 && patient?.name === name && patient?.version === 1
        && patient?.phone?.status === "AVAILABLE" && patient.phone.number === phone && patient.phone.masked === `010-****-${phone.slice(-4)}`, show(created));
      if (!patient) return;
      const [stored] = await sql`select encode(phone_encrypted, 'hex') as cipher, octet_length(phone_encrypted) as len, phone_lookup_hash as hash, organization_id::text as org from public.patients where id = ${patient.id}::uuid`;
      const cipherText = Buffer.from(stored.cipher, "hex").toString("latin1");
      expect("DB에는 암호문(형식 1, 38~40바이트)과 64자 조회 해시만, 평문 번호 없음, 기관은 요청자 기관", stored.cipher.startsWith("01") && stored.len >= 38 && stored.len <= 40
        && /^[0-9a-f]{64}$/.test(stored.hash) && !cipherText.includes(phoneDigits) && stored.hash !== phoneDigits && stored.org === orgA, `${stored.len}바이트`);
      const [createdAudit] = await sql`select action, entity_type, metadata::text as metadata, actor_user_id::text as actor from public.audit_logs where entity_id = ${patient.id}::uuid order by occurred_at`;
      expect("감사 기록 PATIENT_CREATED(요청자·대상), metadata에 이름·전화번호 없음", createdAudit?.action === "PATIENT_CREATED" && createdAudit.entity_type === "PATIENT"
        && createdAudit.actor === practitioner.id && !createdAudit.metadata.includes(phoneDigits) && !createdAudit.metadata.includes(tag), createdAudit?.metadata ?? "없음");

      // 2) 검색: 전체·이름·전화번호(전체 번호만), 마스킹만
      const all = await api("/patients/search", { method: "POST", token: practitioner.token, body: {} });
      const listed = all.body?.data?.patients?.find((item) => item.id === patient.id);
      expect("전체 목록에 등록 환자, 목록은 마스킹만(전체 번호 없음)", all.status === 200 && all.body.data.mode === "ALL" && listed?.phone?.masked === patient.phone.masked
        && !JSON.stringify(all.body).includes(phone), show(all));
      const byName = await api("/patients/search", { method: "POST", token: practitioner.token, body: { query: tag.slice(0, 7) } });
      expect("이름 부분 일치 검색", byName.status === 200 && byName.body.data.mode === "NAME" && byName.body.data.patients.some((item) => item.id === patient.id), show(byName));
      const byPhone = await api("/patients/search", { method: "POST", token: practitioner.token, body: { query: phoneDigits } });
      expect("전화번호 전체 번호 검색(다른 입력 형태)", byPhone.status === 200 && byPhone.body.data.mode === "PHONE" && byPhone.body.data.patients.map((item) => item.id).join() === patient.id, show(byPhone));
      const lastFour = await api("/patients/search", { method: "POST", token: practitioner.token, body: { query: phone.slice(-4) } });
      expect("전화번호 뒤 네 자리 검색(목록은 마스킹만)", lastFour.status === 200
        && lastFour.body.data.mode === "PHONE"
        && lastFour.body.data.patients.some((item) => item.id === patient.id && item.phone.masked?.endsWith(phone.slice(-4)) && !("number" in item.phone)), show(lastFour));
      const wildcard = await api("/patients/search", { method: "POST", token: practitioner.token, body: { query: "%" } });
      expect("이름 검색의 % 는 글자로 취급(전체 일치로 번지지 않음)", wildcard.status === 200 && wildcard.body.data.patients.length === 0, `${wildcard.body?.data?.patients?.length ?? "-"}건`);
      const getQuery = await api(`/patients?query=${encodeURIComponent(name)}`, { token: practitioner.token });
      expect("URL 쿼리 검색 경로 없음(GET /patients 405)", getQuery.status === 405, show(getQuery));

      // 3) 상세·회차(새 환자는 회차 없음)
      const detail = await api(`/patients/${patient.id}`, { token: practitioner.token });
      expect("상세 200: 전체 번호·마스킹·버전", detail.status === 200 && detail.body.data.patient.phone.number === phone && detail.body.data.patient.version === 1, show(detail));
      const noHistory = await api(`/patients/${patient.id}/consultations`, { token: practitioner.token });
      expect("새 환자 회차 없음", noHistory.status === 200 && noHistory.body.data.consultations.length === 0, show(noHistory));

      // 4) 수정·버전 충돌·재전송
      const form = { version: 1, name, phone, sex: "FEMALE", birthYear: 1984, ageAtRegistration: null };
      const updated = await api(`/patients/${patient.id}`, { method: "PATCH", token: practitioner.token, body: { ...form, sex: "UNDISCLOSED" } });
      expect("버전 1로 수정 200(changed, 버전 2)", updated.status === 200 && updated.body.data.changed === true && updated.body.data.patient.version === 2 && updated.body.data.patient.sex === "UNDISCLOSED", show(updated));
      const stale = await api(`/patients/${patient.id}`, { method: "PATCH", token: adminA.token, body: { ...form, birthYear: null, ageAtRegistration: 41 } });
      const [afterStale] = await sql`select sex, birth_year, age_at_registration, version from public.patients where id = ${patient.id}::uuid`;
      expect("오래된 버전의 다른 값 저장은 409 VERSION_CONFLICT, 최신 값 유지(AT-19)", stale.status === 409 && code(stale) === "VERSION_CONFLICT"
        && afterStale.sex === "UNDISCLOSED" && afterStale.birth_year === 1984 && afterStale.age_at_registration === null && afterStale.version === 2, show(stale));
      const replay = await api(`/patients/${patient.id}`, { method: "PATCH", token: practitioner.token, body: { ...form, sex: "UNDISCLOSED" } });
      expect("같은 값 재전송은 버전과 관계없이 변경 없음(200 changed=false, 버전 2)", replay.status === 200 && replay.body.data.changed === false && replay.body.data.patient.version === 2, show(replay));
      const reread = await api(`/patients/${patient.id}`, { token: adminA.token });
      expect("관리자 재조회: 수정 반영(같은 기관 공동 조회)", reread.status === 200 && reread.body.data.patient.sex === "UNDISCLOSED" && reread.body.data.patient.version === 2, show(reread));

      // 5) 중복 후보(AT-02): 확인 전에는 저장하지 않음, 확인하면 별도 환자로 저장(병합·덮어쓰기 없음)
      const countIn = async (orgId) => Number((await sql`select count(*)::int as n from public.patients where organization_id = ${orgId}::uuid`)[0].n);
      const beforeDup = await countIn(orgA);
      const dup = await api("/patients", { method: "POST", token: adminA.token, body: { name: `${name} 가족`, phone: `(${phone.slice(0, 3)}) ${phone.slice(4)}` } });
      const candidates = dup.body?.error?.duplicateCandidates ?? [];
      expect("같은 번호 등록은 409 PATIENT_DUPLICATE_CANDIDATES, 후보는 마스킹만, 저장 안 함", dup.status === 409 && code(dup) === "PATIENT_DUPLICATE_CANDIDATES"
        && candidates.length === 1 && candidates[0].id === patient.id && candidates[0].phone.masked === patient.phone.masked && !JSON.stringify(dup.body).includes(phone)
        && await countIn(orgA) === beforeDup, show(dup));
      const acknowledged = await api("/patients", { method: "POST", token: adminA.token, body: { name: `${name} 가족`, phone, acknowledgedDuplicateIds: [patient.id] } });
      const [original] = await sql`select name, version from public.patients where id = ${patient.id}::uuid`;
      expect("후보를 확인하고 다시 보내면 별도 환자로 201, 기존 환자 그대로", acknowledged.status === 201 && acknowledged.body.data.patient.id !== patient.id && original.name === name && original.version === 2, show(acknowledged));
      const [dupAudit] = acknowledged.body?.data ? await sql`select metadata from public.audit_logs where entity_id = ${acknowledged.body.data.patient.id}::uuid` : [];
      expect("중복 확인 등록 감사: duplicateAcknowledged·후보 수만", dupAudit?.metadata?.duplicateAcknowledged === true && dupAudit.metadata.duplicateCandidateCount === "1", JSON.stringify(dupAudit?.metadata ?? null));

      // 6) 같은 새 번호 동시 등록: 하나만 저장되고 다른 하나는 후보 안내
      const racePhone = syntheticPhone();
      secretsToHide.push(racePhone.replace(/-/g, ""));
      const race = await Promise.all([1, 2].map((n) => api("/patients", { method: "POST", token: n === 1 ? practitioner.token : adminA.token, body: { name: `${name} 동시${n}`, phone: racePhone } })));
      const raceStatuses = race.map((item) => item.status).sort();
      expect("같은 번호 동시 등록 2건 → 201 하나·409 하나(잠금으로 후보 확인을 건너뛰지 않음)", raceStatuses.join(",") === "201,409", raceStatuses.join(","));

      // 7) 회차 표시(임시 기관에만 SQL로 넣은 합성 상담): 삭제된 회차 제외, 원선택·확인 유형 구분
      const c1 = randomUUID(); const c2 = randomUUID(); const c3 = randomUUID();
      await sql`insert into public.consultations (id, organization_id, patient_id, practitioner_id, sequence, status, final_decision, deleted_at, deleted_by, deletion_reason, created_at) values
        (${c1}::uuid, ${orgA}::uuid, ${patient.id}::uuid, ${practitioner.id}::uuid, 1, 'FINALIZED', 'ON_HOLD', null, null, null, now() - interval '2 days'),
        (${c2}::uuid, ${orgA}::uuid, ${patient.id}::uuid, ${practitioner.id}::uuid, 2, 'INTAKE', null, now(), ${adminA.id}::uuid, '검사 합성 삭제', now() - interval '1 day'),
        (${c3}::uuid, ${orgA}::uuid, ${patient.id}::uuid, ${adminA.id}::uuid, 3, 'QUESTIONNAIRE', null, null, null, null, now())`;
      await sql`insert into public.consultation_concern_types (organization_id, consultation_id, source, concern_type, recorded_by) values
        (${orgA}::uuid, ${c1}::uuid, 'PATIENT_SELECTED', 'NAIL', null), (${orgA}::uuid, ${c1}::uuid, 'PRACTITIONER_CONFIRMED', 'PAIN_INSOLE', ${practitioner.id}::uuid)`;
      const history = await api(`/patients/${patient.id}/consultations`, { token: practitioner.token });
      const rounds = history.body?.data?.consultations ?? [];
      expect("회차: 삭제 회차 제외·최신 회차 먼저·담당자 이름·원선택/확인 유형 구분", history.status === 200 && rounds.map((item) => item.sequence).join() === "3,1"
        && rounds[1].concernTypes.patientSelected.join() === "NAIL" && rounds[1].concernTypes.practitionerConfirmed.join() === "PAIN_INSOLE" && rounds[1].finalDecision === "ON_HOLD"
        && rounds[0].practitioner.displayName === "검사 임시 admin", show(history));
      const summary = (await api("/patients/search", { method: "POST", token: practitioner.token, body: { query: phoneDigits } })).body?.data?.patients?.find((item) => item.id === patient.id);
      expect("목록 요약: 삭제 제외 회차 수 2·최근 담당자", summary?.consultationCount === 2 && summary.lastPractitionerName === "검사 임시 admin", `${summary?.consultationCount ?? "-"}회`);

      // 8) 기관 경계: 다른 기관 직원은 조회·수정·회차·검색 모두 불가, 본문의 기관 ID는 거부
      const otherGet = await api(`/patients/${patient.id}`, { token: other.token });
      const otherPatch = await api(`/patients/${patient.id}`, { method: "PATCH", token: other.token, body: { ...form, version: 2 } });
      const otherHistory = await api(`/patients/${patient.id}/consultations`, { token: other.token });
      const otherSearch = await api("/patients/search", { method: "POST", token: other.token, body: { query: phoneDigits } });
      expect("다른 기관 직원: 상세·수정·회차 404, 번호 검색 0건", otherGet.status === 404 && otherPatch.status === 404 && otherHistory.status === 404
        && otherSearch.status === 200 && otherSearch.body.data.patients.length === 0, `${show(otherGet)} · ${show(otherPatch)} · ${show(otherHistory)}`);
      const forged = await api("/patients", { method: "POST", token: other.token, body: { name: `${name} 위조`, phone: syntheticPhone(), organizationId: orgA } });
      expect("본문에 다른 기관 ID를 넣으면 400 VALIDATION_ERROR(기관은 요청자 업무 DB 기관)", forged.status === 400 && code(forged) === "VALIDATION_ERROR" && await countIn(orgB) === 0, show(forged));

      // 9) AT-24(T03 이관): 관리자 → 시술자 강등 직후 같은 접근 토큰으로 관리자 API는 거부, 기관 내 환자 조회는 허용, 다른 기관은 계속 거부
      const beforeDemote = await api("/patients/search", { method: "POST", token: demoted.token, body: {} });
      const [demotedRow] = await sql`select version from public.app_users where id = ${demoted.id}::uuid`;
      const demote = await api(`/admin/users/${demoted.id}`, { method: "PATCH", token: adminA.token, body: { version: demotedRow.version, role: "PRACTITIONER" } });
      const adminAfter = await api("/admin/users", { token: demoted.token });
      const searchAfter = await api("/patients/search", { method: "POST", token: demoted.token, body: { query: phoneDigits } });
      const detailAfter = await api(`/patients/${patient.id}`, { token: demoted.token });
      const crossAfter = await api(`/patients/${acknowledged.body?.data?.patient?.id ?? patient.id}`, { token: other.token });
      expect("AT-24: 강등 직후 같은 토큰으로 관리자 API 403 FORBIDDEN, 기관 내 환자 검색·상세 200, 다른 기관 직원은 여전히 404",
        beforeDemote.status === 200 && demote.status === 200 && adminAfter.status === 403 && code(adminAfter) === "FORBIDDEN"
        && searchAfter.status === 200 && searchAfter.body.data.patients.some((item) => item.id === patient.id) && detailAfter.status === 200 && crossAfter.status === 404,
        `강등 ${show(demote)} · 관리자 ${show(adminAfter)} · 검색 ${show(searchAfter)} · 상세 ${show(detailAfter)}`);

      // 10) 사용 중지 직후 같은 토큰: 환자 조회·등록 403 ACCOUNT_DISABLED
      const [leaverRow] = await sql`select version from public.app_users where id = ${leaver.id}::uuid`;
      const deactivate = await api(`/admin/users/${leaver.id}`, { method: "PATCH", token: adminA.token, body: { version: leaverRow.version, status: "INACTIVE" } });
      const leaverSearch = await api("/patients/search", { method: "POST", token: leaver.token, body: {} });
      const leaverCreate = await api("/patients", { method: "POST", token: leaver.token, body: { name: `${name} 중지 후`, phone: syntheticPhone() } });
      expect("사용 중지 직후 같은 토큰: 환자 검색·등록 403 ACCOUNT_DISABLED", deactivate.status === 200 && leaverSearch.status === 403 && code(leaverSearch) === "ACCOUNT_DISABLED"
        && leaverCreate.status === 403 && code(leaverCreate) === "ACCOUNT_DISABLED", `${show(leaverSearch)} · ${show(leaverCreate)}`);

      // 11) 페이지 이동: 한 쪽 2건씩 끝까지 겹침·누락 없음
      const pages = [];
      let cursor;
      for (let guard = 0; guard < 10; guard += 1) {
        const page = await api("/patients/search", { method: "POST", token: practitioner.token, body: { limit: 2, ...(cursor ? { cursor } : {}) } });
        if (page.status !== 200) break;
        pages.push(...page.body.data.patients.map((item) => item.id));
        cursor = page.body.data.nextCursor;
        if (!cursor) break;
      }
      expect("커서 페이지 이동: 기관 환자 전체를 겹침·누락 없이", !cursor && pages.length === await countIn(orgA) && new Set(pages).size === pages.length, `${pages.length}건`);
      const badCursor = await api("/patients/search", { method: "POST", token: practitioner.token, body: { cursor: "tampered" } });
      expect("변조 커서 400 VALIDATION_ERROR", badCursor.status === 400 && code(badCursor) === "VALIDATION_ERROR", show(badCursor));

      // 12) 모든 응답에 저장 금지 헤더
      expect("환자 응답 cache-control: no-store", detail.headers.get("cache-control") === "no-store", detail.headers.get("cache-control") ?? "없음");

      // 13) 검토 보완(2026-10-05) D1: 같은 번호 후보가 화면 상한(50)을 넘으면 보여 준 후보만 확인해도 저장하지 않음(실제 DB 조회)
      const manyPhone = syntheticPhone();
      secretsToHide.push(manyPhone.replace(/-/g, ""));
      const manyIds = [];
      for (let index = 0; index < 51; index += 1) {
        const made = await api("/patients", { method: "POST", token: practitioner.token, body: { name: `${name} 같은번호 ${index}`, phone: manyPhone, acknowledgedDuplicateIds: manyIds } });
        if (made.status !== 201) break;
        manyIds.push(made.body.data.patient.id);
      }
      expect("같은 번호 51명 준비: 각 등록은 앞선 후보 전체(최대 50명)를 확인하면 저장", manyIds.length === 51, `${manyIds.length}명`);
      const overFirst = await api("/patients", { method: "POST", token: practitioner.token, body: { name: `${name} 52번째`, phone: manyPhone } });
      const shown = overFirst.body?.error?.duplicateCandidates?.map((item) => item.id) ?? [];
      const overAck = await api("/patients", { method: "POST", token: practitioner.token, body: { name: `${name} 52번째`, phone: manyPhone, acknowledgedDuplicateIds: shown } });
      const overAll = await api("/patients", { method: "POST", token: practitioner.token, body: { name: `${name} 52번째`, phone: manyPhone, acknowledgedDuplicateIds: manyIds } });
      expect("후보 51명: 50명만 보여 주고 전체 수 51을 알림, 보여 준 50명을 확인해도 409, 51명 확인 목록은 400(상한), 저장 없음",
        overFirst.status === 409 && shown.length === 50 && overFirst.body.error.duplicateCandidateTotal === 51 && overAck.status === 409 && code(overAck) === "PATIENT_DUPLICATE_CANDIDATES"
        && overAck.body.error.duplicateCandidateTotal === 51 && overAll.status === 400 && Number((await sql`select count(*)::int as n from public.patients where name = ${`${name} 52번째`}`)[0].n) === 0,
        `${show(overFirst)} · ${show(overAck)} · ${show(overAll)}`);
      const mover = (await api("/patients", { method: "POST", token: practitioner.token, body: { name: `${name} 번호 바꿀 환자`, phone: syntheticPhone() } })).body?.data?.patient;
      const moveOver = mover ? await api(`/patients/${mover.id}`, { method: "PATCH", token: practitioner.token, body: { version: 1, name: `${name} 번호 바꿀 환자`, phone: manyPhone, sex: null, birthYear: null, ageAtRegistration: null, acknowledgedDuplicateIds: shown } }) : { status: 0, body: null };
      expect("번호 변경도 같은 판정: 51명 번호로 바꾸면 보여 준 50명을 확인해도 409, 버전 그대로", moveOver.status === 409 && moveOver.body?.error?.duplicateCandidateTotal === 51
        && (await sql`select version from public.patients where id = ${mover.id}::uuid`)[0].version === 1, show(moveOver));
      const otherSame = await api("/patients", { method: "POST", token: other.token, body: { name: `${name} 타기관 같은번호`, phone: manyPhone } });
      expect("다른 기관의 같은 번호는 후보에 넣지 않음(타기관 등록 201)", otherSame.status === 201, show(otherSame));

      // 확인 뒤 새 후보 발생·동시 요청(후보 50명 이하 번호)
      const fewPhone = syntheticPhone();
      secretsToHide.push(fewPhone.replace(/-/g, ""));
      const fewBase = (await api("/patients", { method: "POST", token: practitioner.token, body: { name: `${name} 소수 기준`, phone: fewPhone } })).body?.data?.patient;
      const firstLook = await api("/patients", { method: "POST", token: practitioner.token, body: { name: `${name} 소수 새 환자`, phone: fewPhone } });
      const seenIds = firstLook.body?.error?.duplicateCandidates?.map((item) => item.id) ?? [];
      await api("/patients", { method: "POST", token: adminA.token, body: { name: `${name} 소수 끼어듦`, phone: fewPhone, acknowledgedDuplicateIds: [fewBase?.id] } });
      const staleAck = await api("/patients", { method: "POST", token: practitioner.token, body: { name: `${name} 소수 새 환자`, phone: fewPhone, acknowledgedDuplicateIds: seenIds } });
      expect("확인한 뒤 새 같은 번호 환자가 생기면 이전 확인으로는 409(후보 2명)", firstLook.status === 409 && seenIds.length === 1 && staleAck.status === 409 && staleAck.body?.error?.duplicateCandidateTotal === 2, show(staleAck));
      const fullAck = staleAck.body?.error?.duplicateCandidates?.map((item) => item.id) ?? [];
      const raceAck = await Promise.all([1, 2].map((n) => api("/patients", { method: "POST", token: n === 1 ? practitioner.token : adminA.token, body: { name: `${name} 소수 동시${n}`, phone: fewPhone, acknowledgedDuplicateIds: fullAck } })));
      expect("같은 확인 목록으로 동시 등록 2건 → 201 하나·409 하나(먼저 저장된 환자가 새 후보)", raceAck.map((item) => item.status).sort().join(",") === "201,409", raceAck.map((item) => item.status).join(","));

      // 14) 관찰: 기관 비활성화·직원 사용 중지와 엇갈린 쓰기(실제 DB에서만, 가짜 sql 테스트에서는 건너뜀)
      // 관찰을 끝까지 하지 못하면 정상 관찰로 숨기지 않고 미완료로 집계합니다(종료 코드 2).
      if (!deps.sqlFactory) {
        const output = raceObservationOutput(await observeOrganizationRace({ dbUrl: local.dbUrl, temp, owner: sql }));
        observed.push(...output.observed);
        if (output.record) record(output.record.label, output.record.outcome, output.record.detail);
      }

      // 15) 검토 보완 D4: 암호문만 손상(조회 해시 유지)된 번호를 같은 번호로 재입력하면 버전 확인·재암호화·감사, 다음 GET 정상
      const repairPhone = syntheticPhone();
      secretsToHide.push(repairPhone.replace(/-/g, ""));
      const broken = (await api("/patients", { method: "POST", token: practitioner.token, body: { name: `${name} 손상`, phone: repairPhone } })).body?.data?.patient;
      await sql`update public.patients set phone_encrypted = set_byte(phone_encrypted, octet_length(phone_encrypted) - 1, get_byte(phone_encrypted, octet_length(phone_encrypted) - 1) # 1) where id = ${broken.id}::uuid`;
      const brokenGet = await api(`/patients/${broken.id}`, { token: practitioner.token });
      const repairForm = { name: `${name} 손상`, phone: repairPhone, sex: null, birthYear: null, ageAtRegistration: null };
      // 다른 변경으로 버전만 오른 상황(암호문은 그대로 손상): 이전 버전으로 보낸 재입력은 409이고 암호문은 그대로
      await sql`update public.patients set version = version + 1 where id = ${broken.id}::uuid`;
      const staleRepair = await api(`/patients/${broken.id}`, { method: "PATCH", token: practitioner.token, body: { version: 1, ...repairForm } });
      const stillBroken = await api(`/patients/${broken.id}`, { token: practitioner.token });
      const repaired = await api(`/patients/${broken.id}`, { method: "PATCH", token: practitioner.token, body: { version: 2, ...repairForm } });
      const afterRepair = await api(`/patients/${broken.id}`, { token: practitioner.token });
      const [repairAudit] = await sql`select metadata from public.audit_logs where entity_id = ${broken.id}::uuid and action = 'PATIENT_UPDATED' order by occurred_at desc limit 1`;
      const resend = await api(`/patients/${broken.id}`, { method: "PATCH", token: practitioner.token, body: { version: 3, ...repairForm } });
      expect("손상 암호문: GET UNREADABLE, 이전 버전 재입력 409(그대로 UNREADABLE), 현재 버전 같은 번호 재입력은 변경(버전 3·감사 phoneCiphertextRepaired) → 다음 GET 정상, 이후 같은 값 재전송은 변경 없음",
        brokenGet.body?.data?.patient?.phone?.status === "UNREADABLE" && staleRepair.status === 409 && code(staleRepair) === "VERSION_CONFLICT"
        && stillBroken.body?.data?.patient?.phone?.status === "UNREADABLE" && repaired.status === 200 && repaired.body.data.changed === true && repaired.body.data.patient.version === 3
        && afterRepair.body?.data?.patient?.phone?.status === "AVAILABLE" && repairAudit?.metadata?.phoneCiphertextRepaired === true && resend.body?.data?.changed === false,
        `${show(staleRepair)} · ${show(repaired)} · 다음 GET ${afterRepair.body?.data?.patient?.phone?.status ?? "-"}`);
    })();
  } catch (error) {
    record("검사 실행", "INCOMPLETE", `예외 ${error instanceof Error ? error.name : "unknown"}`);
  } finally {
    const result = await cleanupPatientTemp(temp, { sql, admin });
    cleanup = { failures: result.failures, authUsersRemoved: result.authUsersRemoved };
  }

  try {
    if (seedBefore !== null) {
      const seedAfter = (await seedQuery())[0];
      expect("seed 기관 환자·상담·감사 기록 변화 없음", JSON.stringify(seedAfter) === JSON.stringify(seedBefore), `감사 ${seedAfter.audits}건`);
    }
    const leftovers = Number((await sql`select count(*)::int as n from public.app_users where login_id like ${`${tag}.%`}`)[0].n)
      + Number((await sql`select count(*)::int as n from auth.users where lower(email) like ${`${tag}.%`}`)[0].n)
      + Number((await sql`select count(*)::int as n from public.patients where name like ${`%${tag}%`}`)[0].n)
      + Number((await sql`select count(*)::int as n from public.organizations where id = any(${temp.orgIds}::uuid[])`)[0].n);
    expect("정리 뒤 이번 실행의 기관·직원·인증 사용자·환자 남지 않음", leftovers === 0, `남은 행 ${leftovers}`);
  } catch {
    record("정리 확인", "INCOMPLETE", "DB 조회 실패");
  }
  if (functionsLog) {
    try {
      const text = readFileSync(functionsLog, "utf8");
      expect("함수 로그에 이번 실행의 합성 이름·전화번호 없음", secretsToHide.length > 0 && secretsToHide.every((value) => !text.includes(value)), `${secretsToHide.length}개 값 확인`);
    } catch {
      record("함수 로그 확인", "INCOMPLETE", "로그 파일을 읽지 못함");
    }
  }
  await Promise.resolve(sql.end({ timeout: 5 })).catch(() => cleanup.failures.push("DB 연결 종료 실패"));

  const names = { PASS: "통과", FAIL: "실패", INCOMPLETE: "미완료" };
  for (const item of records) out(`${names[item.outcome]}\t${item.label}\t${item.detail ?? ""}`);
  for (const item of observed) out(`관찰\t${item}`);
  if (cleanup.failures.length > 0) for (const failure of cleanup.failures) out(`정리 실패\t${failure}`);
  else if (temp.orgIds.length === 0 && cleanup.authUsersRemoved === 0) out("정리: 이번 실행이 만든 임시 데이터 없음");
  else out(`정리: 이번 실행이 만든 임시 기관 ${temp.orgIds.length}개와 그 환자·상담·직원·감사 기록, 인증 사용자 ${cleanup.authUsersRemoved}개 삭제 완료`);
  const summary = summarizeChecks(records, { cleanupOk: cleanup.failures.length === 0 });
  out(`요약: 통과 ${summary.passed} · 실패 ${summary.failed} · 미완료 ${summary.incomplete} · 정리 실패 ${cleanup.failures.length}`);
  out(summary.ok ? "결과: 통과" : "결과: 실패");
  return { summary, records, cleanupFailures: cleanup.failures };
}

async function main() {
  const local = readLocalSupabase();
  if (!local.ok) { console.error(`검사 미완료: ${local.reason}`); process.exit(2); }
  const domain = (process.env.AUTH_EMAIL_DOMAIN ?? defaultAuthEmailDomain).trim().toLowerCase();
  let result;
  try {
    result = await runPatientCheck({ local, domain, ...parsePatientCheckOptions(process.argv.slice(2)) });
  } catch (error) {
    console.error(`검사 미완료: ${error instanceof Error ? error.message : "알 수 없는 오류"}`);
    process.exit(2);
  }
  process.exit(result.summary.exitCode);
}

if (isMain(import.meta.url)) await main();
