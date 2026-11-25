// 상담 접수·조회·담당자·회차·질문지 링크의 로컬 통합 검사(T06, AT-03·AT-19 상담 부분·AT-24 담당 상담 수정, 구현 제안 P37~P39).
// 실행: 로컬 Supabase 실행 + `npm run functions:serve` 실행 중일 때 `npm run consultations:check-local`
//   선택 `-- --functions-log <파일>`: functions serve 출력을 저장한 파일에서 이번 실행의 합성 이름·전화번호·링크 토큰이 보이지 않는지 확인합니다.
//
// 실제 Supabase Auth 로그인 토큰을 게이트웨이 경유로 Edge Function(/consultations·/patients·/admin/users)에 보내 판정합니다(mock 아님).
// - seed 기관·직원·환자·상담을 바꾸지 않습니다. 이번 실행이 만든 임시 합성 기관 2개에 직원을 직접 만들고(SQL + Auth Admin API),
//   환자·상담·링크는 API로 만듭니다. 방문 상담 단계 확인용 상담 1건과 링크 만료 시각 조정만 임시 기관에 SQL로 합니다(T06에는 그 단계로 가는 경로가 없음).
//   끝나면 임시 기관에 속한 감사 기록·링크·상담 유형·상담·환자·직원·기관과 그 인증 사용자만 지웁니다. 실패는 숨기지 않습니다.
// - 전화번호는 합성 번호(010-0000-xxxx)만 씁니다. 키·토큰(로그인·링크)·비밀번호·DB 접속 문자열·응답 본문·이름·전화번호 원문은 출력하지 않습니다.
// - 로그인 요청은 6회입니다(로컬 Auth 속도 제한 5분 30회 안).
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { loginIdToAuthEmail } from "../packages/contracts/src/index.ts";
import { summarizeChecks } from "./check-staff-auth.mjs";
import { authAdmin, callJson, isLocalDbUrl, isLocalHttpUrl, isMain, readLocalSupabase } from "./local-supabase.mjs";
import { defaultAuthEmailDomain } from "./setup-local-staff-auth.mjs";

const seedOrg = "00000000-0000-4000-8000-000000000001";

export function parseConsultationCheckOptions(argv) {
  const index = argv.indexOf("--functions-log");
  return { functionsLog: index !== -1 ? argv[index + 1] ?? null : null };
}

const syntheticPassword = () => `Con${randomBytes(9).toString("hex")}7`;
const syntheticPhone = () => `010-0000-${String(randomBytes(2).readUInt16BE(0) % 10000).padStart(4, "0")}`;
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

/**
 * 이번 실행이 만든 임시 기관의 행만 지웁니다(감사 기록 → 질문지 제출(T07) → 링크 → 상담 유형 → 상담 → 환자 → 직원 → 기관 → 인증 사용자).
 * temp: { orgIds: string[], authUserIds: string[] }. 실패는 failures에 담아 돌려주고 숨기지 않습니다.
 */
export async function cleanupConsultationTemp(temp, { sql, admin }) {
  const failures = [];
  const authIds = new Set(temp.authUserIds);
  if (temp.orgIds.length > 0) {
    try {
      const rows = await sql`select auth_user_id::text as id from public.app_users where organization_id = any(${temp.orgIds}::uuid[]) and auth_user_id is not null`;
      for (const row of rows) authIds.add(row.id);
    } catch { failures.push("임시 기관 직원의 인증 사용자 ID 조회 실패"); }
    for (const [label, run] of [
      ["임시 감사 기록 삭제 실패", () => sql`delete from public.audit_logs where organization_id = any(${temp.orgIds}::uuid[])`],
      // 질문지 제출(T07)은 링크·상담을 참조하므로 먼저 지웁니다(서버 역할은 삭제 권한이 없고, 검사 정리는 소유자 연결로 함).
      ["임시 질문지 제출 삭제 실패", () => sql`delete from public.questionnaire_submissions where organization_id = any(${temp.orgIds}::uuid[])`],
      ["임시 질문지 링크 삭제 실패", () => sql`delete from public.questionnaire_links where organization_id = any(${temp.orgIds}::uuid[])`],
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

export async function runConsultationCheck({ local, domain = defaultAuthEmailDomain, functionsLog = null }, deps = {}) {
  if (!isLocalHttpUrl(local.apiUrl) || !isLocalDbUrl(local.dbUrl)) throw new Error("로컬 Supabase 주소가 아닙니다(원격 사용 금지).");
  const out = deps.out ?? ((line) => console.log(line));
  const sql = (deps.sqlFactory ?? ((url) => postgres(url, { max: 2, onnotice: () => undefined })))(local.dbUrl);
  const admin = authAdmin(local);
  const records = [];
  const record = (label, outcome, detail) => records.push({ label, outcome, detail });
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

  const tag = `cchk${randomBytes(3).toString("hex")}`;
  const temp = { orgIds: [], authUserIds: [] };
  const secretsToHide = [];
  const seedQuery = () => sql`
    select (select coalesce(md5(string_agg(c::text, '|' order by c.id)), '') from public.consultations c where c.organization_id = ${seedOrg}::uuid) as consultations,
      (select count(*)::int from public.questionnaire_links where organization_id = ${seedOrg}::uuid) as links,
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
  /** 화면과 같은 방식으로 접수합니다(환자 회차 응답의 nextSequence를 expectedSequence로). */
  async function nextSequence(patientId, token) {
    return (await api(`/patients/${patientId}/consultations`, { token })).body?.data?.nextSequence ?? null;
  }
  const createConsultation = (patientId, token, body) => api(`/patients/${patientId}/consultations`, { method: "POST", token, body });
  const issue = (consultationId, token, expectedOpenLinkId) => api(`/consultations/${consultationId}/questionnaire-links`, { method: "POST", token, body: { expectedOpenLinkId } });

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
      const prac = await directStaff(orgA, "prac", "PRACTITIONER");
      const prac2 = await directStaff(orgA, "prac2", "PRACTITIONER");
      const demoted = await directStaff(orgA, "demote", "ADMIN");
      const leaver = await directStaff(orgA, "leaver", "PRACTITIONER");
      const other = await directStaff(orgB, "other", "PRACTITIONER");

      const name = `검사 환자 ${tag}`;
      const phone = syntheticPhone();
      secretsToHide.push(name, phone.replace(/-/g, ""));
      const patient = (await api("/patients", { method: "POST", token: prac.token, body: { name, phone } })).body?.data?.patient;
      const patient2 = (await api("/patients", { method: "POST", token: prac.token, body: { name: `${name} 둘`, phone: syntheticPhone() } })).body?.data?.patient;
      if (!patient || !patient2) { record("검사 준비", "INCOMPLETE", "임시 환자 등록 실패"); return; }

      // 1) 접수: 시술자 본인 담당, 회차 1, 접수 단계, 요청 키 저장, 감사(이름·전화번호 없음)
      const firstNext = await nextSequence(patient.id, prac.token);
      const key1 = randomUUID();
      const created = await createConsultation(patient.id, prac.token, { expectedSequence: firstNext, requestKey: key1 });
      const consultation = created.body?.data?.consultation;
      expect("접수 201: 회차 1·접수 단계·본인 담당·권한(수정 가능, 담당자 변경 불가)·링크 미발급", firstNext === 1 && created.status === 201 && created.body.data.created === true
        && consultation?.sequence === 1 && consultation.status === "INTAKE" && consultation.practitioner.id === prac.id && consultation.questionnaireLink === null
        && consultation.permissions.canEdit === true && consultation.permissions.canReassign === false && consultation.patient.phone.masked === `010-****-${phone.slice(-4)}`, show(created));
      if (!consultation) return;
      const [stored] = await sql`select create_request_key::text as key, organization_id::text as org from public.consultations where id = ${consultation.id}::uuid`;
      const [createdAudit] = await sql`select action, metadata::text as metadata, actor_user_id::text as actor from public.audit_logs where entity_id = ${consultation.id}::uuid`;
      expect("DB: 요청 키·요청자 기관 저장, 감사 CONSULTATION_CREATED(요청자), metadata에 이름·전화번호 없음", stored?.key === key1 && stored.org === orgA
        && createdAudit?.action === "CONSULTATION_CREATED" && createdAudit.actor === prac.id && !createdAudit.metadata.includes(tag) && !createdAudit.metadata.includes(phone.slice(-4)),
        createdAudit?.metadata ?? "없음");

      // 2) 같은 요청 키 재전송(응답 유실·두 번 누름): 새 회차 없음 / 오래된 다음 회차: 409 / 같은 키 다른 환자: 409
      const replay = await createConsultation(patient.id, prac.token, { expectedSequence: 1, requestKey: key1 });
      const stale = await createConsultation(patient.id, prac.token, { expectedSequence: 1, requestKey: randomUUID() });
      const reused = await createConsultation(patient2.id, prac.token, { expectedSequence: 1, requestKey: key1 });
      const [{ n: roundCount }] = await sql`select count(*)::int as n from public.consultations where patient_id = ${patient.id}::uuid`;
      expect("같은 요청 키 재전송 200(created=false, 같은 상담)·오래된 회차 409 SEQUENCE_CONFLICT·같은 키 다른 환자 409 REQUEST_KEY_REUSED, 회차 1건만",
        replay.status === 200 && replay.body.data.created === false && replay.body.data.consultation.id === consultation.id && stale.status === 409 && code(stale) === "SEQUENCE_CONFLICT"
        && reused.status === 409 && code(reused) === "REQUEST_KEY_REUSED" && roundCount === 1, `${show(replay)} · ${show(stale)} · ${show(reused)} · ${roundCount}건`);

      // 3) 같은 환자 동시 접수 2건(같은 다음 회차, 다른 키): 하나만 저장, 회차 중복 없음
      const racers = await Promise.all([1, 2].map(() => createConsultation(patient.id, prac.token, { expectedSequence: 2, requestKey: randomUUID() })));
      const sequences = (await sql`select sequence from public.consultations where patient_id = ${patient.id}::uuid and deleted_at is null order by sequence`).map((row) => row.sequence);
      expect("같은 환자 동시 접수 2건: 201 하나·409 SEQUENCE_CONFLICT 하나, 회차 1·2만", racers.map((item) => item.status).sort().join() === "201,409"
        && racers.some((item) => code(item) === "SEQUENCE_CONFLICT") && sequences.join() === "1,2", `${racers.map(show).join(" · ")} · 회차 ${sequences.join(",")}`);

      // 4) 담당자 지정 규칙: 시술자는 본인만, 관리자는 사용 중 시술자를 골라야 함(관리자·다른 기관 직원 거부)
      const otherAssign = await createConsultation(patient2.id, prac.token, { expectedSequence: 1, requestKey: randomUUID(), practitionerId: prac2.id });
      const adminNoAssignee = await createConsultation(patient2.id, adminA.token, { expectedSequence: 1, requestKey: randomUUID() });
      const adminAsAssignee = await createConsultation(patient2.id, adminA.token, { expectedSequence: 1, requestKey: randomUUID(), practitionerId: adminA.id });
      const otherOrgAssignee = await createConsultation(patient2.id, adminA.token, { expectedSequence: 1, requestKey: randomUUID(), practitionerId: other.id });
      const assignedBody = { expectedSequence: 1, requestKey: randomUUID(), practitionerId: prac2.id };
      const assigned = await createConsultation(patient2.id, adminA.token, assignedBody);
      const consultation2 = assigned.body?.data?.consultation;
      expect("담당자: 시술자가 다른 사람 지정 403·관리자 미지정 400·관리자 본인 400·다른 기관 직원 400·사용 중 시술자 지정 201",
        otherAssign.status === 403 && code(otherAssign) === "FORBIDDEN" && adminNoAssignee.status === 400 && adminAsAssignee.status === 400 && otherOrgAssignee.status === 400
        && assigned.status === 201 && consultation2?.practitioner.id === prac2.id && consultation2.permissions.canReassign === true,
        [otherAssign, adminNoAssignee, adminAsAssignee, otherOrgAssignee, assigned].map(show).join(" · "));
      if (!consultation2) return;

      // 5) 기관 경계와 기관 내 조회
      const otherGet = await api(`/consultations/${consultation.id}`, { token: other.token });
      const otherCreate = await createConsultation(patient.id, other.token, { expectedSequence: 3, requestKey: randomUUID() });
      const otherSearch = await api("/consultations/search", { method: "POST", token: other.token, body: {} });
      const colleague = await api(`/consultations/${consultation.id}`, { token: prac2.token });
      const assignees = await api("/consultation-assignees", { token: adminA.token });
      expect("다른 기관 직원: 상담 조회 404·접수 404·목록에 없음 / 같은 기관 동료: 조회 200(수정 불가 표시) / 담당자 후보는 사용 중 시술자만",
        otherGet.status === 404 && otherCreate.status === 404 && otherSearch.status === 200 && otherSearch.body.data.consultations.length === 0
        && colleague.status === 200 && colleague.body.data.consultation.permissions.canEdit === false
        && assignees.body?.data?.assignees?.map((item) => item.id).sort().join() === [prac.id, prac2.id, leaver.id].sort().join(),
        `${show(otherGet)} · ${show(otherCreate)} · 동료 ${show(colleague)} · 후보 ${assignees.body?.data?.assignees?.length ?? "-"}명`);
      const mine = await api("/consultations/search", { method: "POST", token: prac2.token, body: { assignee: "MINE" } });
      const byPhone = await api("/consultations/search", { method: "POST", token: prac2.token, body: { query: phone } });
      const lastFour = await api("/consultations/search", { method: "POST", token: prac2.token, body: { query: phone.slice(-4) } });
      expect("목록 검색: 내 담당·전체 전화번호·뒤 네 자리(목록은 마스킹만)", mine.body?.data?.consultations?.map((item) => item.id).join() === consultation2.id
        && byPhone.body?.data?.mode === "PHONE" && byPhone.body.data.consultations.length === 2 && !JSON.stringify(byPhone.body).includes(phone)
        && lastFour.status === 200 && lastFour.body.data.mode === "PHONE"
        && [consultation.id, consultation2.id].every((id) => lastFour.body.data.consultations.some((item) => item.id === id && item.patient.phone.masked?.endsWith(phone.slice(-4))))
        && !JSON.stringify(lastFour.body).includes(phone), `${show(mine)} · ${show(byPhone)} · ${show(lastFour)}`);

      // 6) 링크 발급: 담당자만(동료 403), 원문은 응답 1회·DB는 해시만, 접수 → 사전질문, 감사에 토큰·해시 없음
      const notAssignee = await issue(consultation.id, prac2.token, null);
      const issued = await issue(consultation.id, prac.token, null);
      const token1 = issued.body?.data?.token ?? "";
      secretsToHide.push(token1);
      const link1 = issued.body?.data?.consultation?.questionnaireLink;
      const [linkRow] = await sql`select token_hash, issued_by::text as issued_by, extract(epoch from expires_at - created_at)::int as ttl from public.questionnaire_links where consultation_id = ${consultation.id}::uuid`;
      const tokenInDb = await sql`select (select count(*)::int from public.questionnaire_links where token_hash = ${token1} or id::text = ${token1}) +
        (select count(*)::int from public.audit_logs where metadata::text like ${`%${token1}%`} or metadata::text like ${`%${linkRow?.token_hash ?? "-"}%`}) as n`;
      const [linkAudit] = await sql`select metadata from public.audit_logs where action = 'QUESTIONNAIRE_LINK_ISSUED' and entity_id = ${link1?.id ?? randomUUID()}::uuid`;
      expect("링크 발급: 동료 403, 담당자 201·토큰 43자·DB에는 SHA-256만(원문·해시가 감사에 없음)·72시간·사전질문 단계·감사(접수→사전질문)",
        notAssignee.status === 403 && issued.status === 201 && /^[A-Za-z0-9_-]{43}$/.test(token1) && linkRow?.token_hash === sha256(token1) && linkRow.issued_by === prac.id
        && linkRow.ttl === 72 * 3600 && tokenInDb[0].n === 0 && issued.body.data.consultation.status === "QUESTIONNAIRE" && link1?.state === "ACTIVE"
        && linkAudit?.metadata?.statusChange === "INTAKE>QUESTIONNAIRE", `${show(notAssignee)} · ${show(issued)}`);
      const reread = await api(`/consultations/${consultation.id}`, { token: prac.token });
      expect("다시 조회한 상세에는 링크 상태만 있고 원문 토큰 없음(재조회로 원문 복원 불가)", reread.status === 200 && !JSON.stringify(reread.body).includes(token1)
        && reread.body.data.consultation.questionnaireLink?.id === link1?.id, show(reread));

      // 7) 응답 유실 뒤 같은 요청(열린 링크 없음으로 본 화면)·다른 링크 ID: 409, 링크 그대로
      const lostRetry = await issue(consultation.id, prac.token, null);
      const wrongId = await issue(consultation.id, prac.token, randomUUID());
      const [{ n: openCount1 }] = await sql`select count(*)::int as n from public.questionnaire_links where consultation_id = ${consultation.id}::uuid and revoked_at is null`;
      expect("화면이 본 열린 링크와 다르면 409 VERSION_CONFLICT(응답 유실 뒤 재전송 포함), 링크 1개 그대로", lostRetry.status === 409 && code(lostRetry) === "VERSION_CONFLICT"
        && wrongId.status === 409 && openCount1 === 1, `${show(lostRetry)} · ${show(wrongId)}`);

      // 8) 동시 재발급 2건(같은 열린 링크를 봄): 하나만 성공, 열린 링크 하나, 이전 링크는 재발급 사유로 폐기
      const reissues = await Promise.all([1, 2].map(() => issue(consultation.id, prac.token, link1.id)));
      reissues.forEach((item) => { if (item.body?.data?.token) secretsToHide.push(item.body.data.token); });
      const [{ n: openCount2 }] = await sql`select count(*)::int as n from public.questionnaire_links where consultation_id = ${consultation.id}::uuid and revoked_at is null`;
      const [oldLink] = await sql`select revoke_reason, revoked_by::text as revoked_by from public.questionnaire_links where id = ${link1.id}::uuid`;
      expect("동시 재발급 2건: 201 하나·409 하나, 열린 링크 1개, 이전 링크 REISSUED 폐기", reissues.map((item) => item.status).sort().join() === "201,409"
        && openCount2 === 1 && oldLink?.revoke_reason === "REISSUED" && oldLink.revoked_by === prac.id, reissues.map(show).join(" · "));
      const current = reissues.find((item) => item.status === 201)?.body?.data?.consultation?.questionnaireLink;

      // 9) 직원 폐기·반복 폐기(변경 없음)·폐기 뒤 새 발급
      const revoked = await api(`/consultations/${consultation.id}/questionnaire-links/${current.id}/revoke`, { method: "POST", token: prac.token, body: {} });
      const revokedAgain = await api(`/consultations/${consultation.id}/questionnaire-links/${current.id}/revoke`, { method: "POST", token: prac.token, body: {} });
      const afterRevoke = await issue(consultation.id, prac.token, null);
      if (afterRevoke.body?.data?.token) secretsToHide.push(afterRevoke.body.data.token);
      expect("직원 폐기 200(REVOKED·REVOKED_BY_STAFF)·반복 폐기 changed=false·폐기 뒤 새 발급 201", revoked.status === 200 && revoked.body.data.changed === true
        && revoked.body.data.consultation.questionnaireLink.state === "REVOKED" && revoked.body.data.consultation.questionnaireLink.revokeReason === "REVOKED_BY_STAFF"
        && revokedAgain.status === 200 && revokedAgain.body.data.changed === false && afterRevoke.status === 201, `${show(revoked)} · ${show(revokedAgain)} · ${show(afterRevoke)}`);

      // 10) 만료: 만료 시각이 지나면 EXPIRED, 화면이 본 만료 링크 ID로 새 링크 발급
      const expiring = afterRevoke.body?.data?.consultation?.questionnaireLink;
      // 발급 시각은 그대로 두고(가장 최근 링크 순서 유지) 만료 시각만 발급 직후로 당깁니다(만료 시각 > 발급 시각 제약은 지킴).
      await sql`update public.questionnaire_links set expires_at = created_at + interval '1 millisecond' where id = ${expiring.id}::uuid`;
      const expiredView = await api(`/consultations/${consultation.id}`, { token: prac.token });
      const renewed = await issue(consultation.id, prac.token, expiring.id);
      if (renewed.body?.data?.token) secretsToHide.push(renewed.body.data.token);
      expect("만료된 링크는 EXPIRED, 그 링크 ID로 새 발급 201(ACTIVE)", expiredView.body?.data?.consultation?.questionnaireLink?.state === "EXPIRED"
        && renewed.status === 201 && renewed.body.data.consultation.questionnaireLink.state === "ACTIVE", `${show(expiredView)} · ${show(renewed)}`);

      // 11) 방문 상담 단계(T07·T08 전에는 경로 없음, SQL로 준비): 링크 발급 409 INVALID_STATE·발급 불가 표시
      const visitId = randomUUID();
      await sql`insert into public.consultations (id, organization_id, patient_id, practitioner_id, sequence, status) values (${visitId}::uuid, ${orgA}::uuid, ${patient2.id}::uuid, ${prac.id}::uuid, 9, 'IN_VISIT')`;
      const visitIssue = await issue(visitId, prac.token, null);
      const visitView = await api(`/consultations/${visitId}`, { token: prac.token });
      expect("방문 상담 단계: 링크 발급 409 INVALID_STATE, 링크 관리 불가 표시(단계 건너뛰기·되돌리기 경로 없음)", visitIssue.status === 409 && code(visitIssue) === "INVALID_STATE"
        && visitView.body?.data?.consultation?.permissions?.canManageLink === false, show(visitIssue));

      // 12) 담당자 변경(관리자만): 버전·재전송·충돌, 감사(ID만)
      const practitionerPatch = await api(`/consultations/${consultation2.id}`, { method: "PATCH", token: prac2.token, body: { version: consultation2.version, practitionerId: prac.id } });
      const moved = await api(`/consultations/${consultation2.id}`, { method: "PATCH", token: adminA.token, body: { version: consultation2.version, practitionerId: prac.id } });
      const movedAgain = await api(`/consultations/${consultation2.id}`, { method: "PATCH", token: adminA.token, body: { version: consultation2.version, practitionerId: prac.id } });
      const staleMove = await api(`/consultations/${consultation2.id}`, { method: "PATCH", token: adminA.token, body: { version: consultation2.version, practitionerId: leaver.id } });
      const [moveAudit] = await sql`select metadata from public.audit_logs where action = 'CONSULTATION_REASSIGNED' and entity_id = ${consultation2.id}::uuid`;
      expect("담당자 변경: 시술자 403 FORBIDDEN·관리자 200(버전 +1)·같은 요청 재전송 changed=false·오래된 버전 다른 담당자 409·감사(이전·새 담당자 ID만)",
        practitionerPatch.status === 403 && moved.status === 200 && moved.body.data.changed === true && moved.body.data.consultation.version === consultation2.version + 1
        && movedAgain.status === 200 && movedAgain.body.data.changed === false && staleMove.status === 409 && code(staleMove) === "VERSION_CONFLICT"
        && moveAudit?.metadata?.fromPractitionerId === prac2.id && moveAudit.metadata.toPractitionerId === prac.id,
        [practitionerPatch, moved, movedAgain, staleMove].map(show).join(" · "));

      // 12-1) 검토 보완: 접수 응답을 잃은 뒤 관리자가 담당자를 바꿨어도 같은 접수 요청(같은 본문·키)을 다시 보내면 새 회차 없이 그 상담(현재 담당자)을 돌려줌
      const [{ n: before }] = await sql`select count(*)::int as n from public.consultations where patient_id = ${patient2.id}::uuid`;
      const replayAfterMove = await createConsultation(patient2.id, adminA.token, assignedBody);
      const otherInitial = await createConsultation(patient2.id, adminA.token, { ...assignedBody, practitionerId: prac.id });
      const [{ n: after }] = await sql`select count(*)::int as n from public.consultations where patient_id = ${patient2.id}::uuid`;
      expect("담당자 변경 뒤 같은 접수 요청 재전송: 200 created=false·같은 상담(현재 담당자)·회차 증가 없음, 같은 키에 다른 최초 담당자는 409 REQUEST_KEY_REUSED",
        replayAfterMove.status === 200 && replayAfterMove.body.data.created === false && replayAfterMove.body.data.consultation.id === consultation2.id
        && replayAfterMove.body.data.consultation.practitioner.id === prac.id && otherInitial.status === 409 && code(otherInitial) === "REQUEST_KEY_REUSED" && before === after,
        `${show(replayAfterMove)} · ${show(otherInitial)} · ${before}→${after}건`);

      // 12-2) 검토 보완: 같은 접수 요청을 동시에 두 번(두 번 누름·재전송 겹침) 보내면 201 하나·200(created=false) 하나로 같은 상담 1건.
      //       그 상담이 논리삭제되면(T16 관리자 삭제를 DB에서 흉내) 같은 키 재전송은 새 회차 없이 409 REQUEST_KEY_REUSED(삭제된 상담을 되살리거나 새로 만들지 않음)
      const patient3 = (await api("/patients", { method: "POST", token: prac.token, body: { name: `${name} 셋`, phone: syntheticPhone() } })).body?.data?.patient;
      const sameBody = { expectedSequence: 1, requestKey: randomUUID(), practitionerId: prac.id };
      const twins = await Promise.all([1, 2].map(() => createConsultation(patient3.id, adminA.token, sameBody)));
      const twinIds = new Set(twins.map((item) => item.body?.data?.consultation?.id));
      const [{ n: twinRows }] = await sql`select count(*)::int as n from public.consultations where patient_id = ${patient3.id}::uuid`;
      await sql`update public.consultations set deleted_at = now(), deleted_by = ${adminA.id}::uuid, deletion_reason = '합성 검사 삭제'
        where patient_id = ${patient3.id}::uuid`;
      const afterDelete = await createConsultation(patient3.id, adminA.token, sameBody);
      const [{ n: deletedRows }] = await sql`select count(*)::int as n from public.consultations where patient_id = ${patient3.id}::uuid`;
      expect("같은 접수 요청 동시 2건: 201 하나·200(created=false) 하나·같은 상담 1건 / 그 상담 논리삭제 뒤 같은 키 409 REQUEST_KEY_REUSED·새 회차 없음",
        twins.map((item) => item.status).sort().join(",") === "200,201" && twins.some((item) => item.body?.data?.created === false) && twinIds.size === 1 && twinRows === 1
        && afterDelete.status === 409 && code(afterDelete) === "REQUEST_KEY_REUSED" && deletedRows === 1,
        `${twins.map(show).join(" · ")} · ${twinRows}건 · 삭제 뒤 ${show(afterDelete)} · ${deletedRows}건`);

      // 13) AT-24: 관리자 → 시술자 강등 직후 같은 토큰: 담당 아닌 상담 링크 발급 403·담당자 변경 403·조회 200, 담당으로 배정되면 같은 토큰으로 링크 발급 201
      const demotedTarget = (await api("/admin/users", { token: adminA.token })).body?.data?.users?.find((item) => item.id === demoted.id);
      const demote = await api(`/admin/users/${demoted.id}`, { method: "PATCH", token: adminA.token, body: { version: demotedTarget?.version ?? 1, role: "PRACTITIONER" } });
      const demotedIssue = await issue(consultation2.id, demoted.token, null);
      const demotedPatch = await api(`/consultations/${consultation2.id}`, { method: "PATCH", token: demoted.token, body: { version: 2, practitionerId: prac2.id } });
      const demotedView = await api(`/consultations/${consultation2.id}`, { token: demoted.token });
      const reassignToDemoted = await api(`/consultations/${consultation2.id}`, { method: "PATCH", token: adminA.token, body: { version: moved.body?.data?.consultation?.version ?? 2, practitionerId: demoted.id } });
      const demotedOwnIssue = await issue(consultation2.id, demoted.token, null);
      if (demotedOwnIssue.body?.data?.token) secretsToHide.push(demotedOwnIssue.body.data.token);
      expect("AT-24: 강등 직후 같은 토큰으로 남의 상담 링크 403·담당자 변경 403·조회 200, 담당 배정 뒤 같은 토큰으로 링크 발급 201",
        demote.status === 200 && demotedIssue.status === 403 && demotedPatch.status === 403 && demotedView.status === 200 && demotedView.body.data.consultation.permissions.canEdit === false
        && reassignToDemoted.status === 200 && demotedOwnIssue.status === 201, [demote, demotedIssue, demotedPatch, demotedView, reassignToDemoted, demotedOwnIssue].map(show).join(" · "));

      // 14) 담당자 사용 중지: 그 토큰은 403, 배정 상담은 그대로(자동 재배정 없음)·상세에 사용 중지 표시, 새 배정 대상에서 빠짐
      const leaverConsultation = await createConsultation(patient2.id, leaver.token, { expectedSequence: await nextSequence(patient2.id, leaver.token), requestKey: randomUUID() });
      const leaverTarget = (await api("/admin/users", { token: adminA.token })).body?.data?.users?.find((item) => item.id === leaver.id);
      const deactivate = await api(`/admin/users/${leaver.id}`, { method: "PATCH", token: adminA.token, body: { version: leaverTarget?.version ?? 1, status: "INACTIVE" } });
      const leaverGet = await api(`/consultations/${consultation.id}`, { token: leaver.token });
      const leaverView = await api(`/consultations/${leaverConsultation.body?.data?.consultation?.id}`, { token: adminA.token });
      const assignInactive = await createConsultation(patient.id, adminA.token, { expectedSequence: await nextSequence(patient.id, adminA.token), requestKey: randomUUID(), practitionerId: leaver.id });
      const assigneesAfter = await api("/consultation-assignees", { token: adminA.token });
      expect("담당자 사용 중지: 이전 토큰 403 ACCOUNT_DISABLED·배정 상담은 그대로(담당자 사용 중지 표시, 관리자 변경 가능)·새 배정 400·후보에서 빠짐",
        leaverConsultation.status === 201 && deactivate.status === 200 && leaverGet.status === 403 && code(leaverGet) === "ACCOUNT_DISABLED"
        && leaverView.body?.data?.consultation?.practitioner?.id === leaver.id && leaverView.body.data.consultation.practitioner.status === "INACTIVE"
        && leaverView.body.data.consultation.permissions.canReassign === true && assignInactive.status === 400
        && !assigneesAfter.body?.data?.assignees?.some((item) => item.id === leaver.id), [leaverConsultation, deactivate, leaverGet, leaverView, assignInactive].map(show).join(" · "));

      // 15) 환자 회차 응답: 다음 회차·서버 판단 수정 가능 표시
      const rounds = await api(`/patients/${patient.id}/consultations`, { token: prac2.token });
      const roundsAdmin = await api(`/patients/${patient.id}/consultations`, { token: adminA.token });
      expect("환자 회차: 다음 회차(삭제 포함 최대+1)와 수정 가능 표시(동료는 불가, 관리자는 가능)", rounds.status === 200
        && rounds.body.data.nextSequence === Math.max(...rounds.body.data.consultations.map((item) => item.sequence)) + 1
        && rounds.body.data.consultations.every((item) => item.canEdit === false) && roundsAdmin.body?.data?.consultations?.every((item) => item.canEdit === true),
        `${show(rounds)} · 다음 ${rounds.body?.data?.nextSequence ?? "-"}`);
    })();
  } catch (error) {
    record("검사 실행", "INCOMPLETE", `예외 ${error instanceof Error ? error.name : "unknown"}`);
  } finally {
    const result = await cleanupConsultationTemp(temp, { sql, admin });
    cleanup = { failures: result.failures, authUsersRemoved: result.authUsersRemoved };
  }

  try {
    if (seedBefore !== null) {
      const seedAfter = (await seedQuery())[0];
      expect("seed 기관 상담·링크·감사 기록 변화 없음", JSON.stringify(seedAfter) === JSON.stringify(seedBefore), `링크 ${seedAfter.links}건 · 감사 ${seedAfter.audits}건`);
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
      expect("함수 로그에 이번 실행의 합성 이름·전화번호·링크 토큰 없음", secretsToHide.length > 0 && secretsToHide.every((value) => value && !text.includes(value)), `${secretsToHide.length}개 값 확인`);
    } catch {
      record("함수 로그 확인", "INCOMPLETE", "로그 파일을 읽지 못함");
    }
  }
  await Promise.resolve(sql.end({ timeout: 5 })).catch(() => cleanup.failures.push("DB 연결 종료 실패"));

  const names = { PASS: "통과", FAIL: "실패", INCOMPLETE: "미완료" };
  for (const item of records) out(`${names[item.outcome]}\t${item.label}\t${item.detail ?? ""}`);
  if (cleanup.failures.length > 0) for (const failure of cleanup.failures) out(`정리 실패\t${failure}`);
  else if (temp.orgIds.length === 0 && cleanup.authUsersRemoved === 0) out("정리: 이번 실행이 만든 임시 데이터 없음");
  else out(`정리: 이번 실행이 만든 임시 기관 ${temp.orgIds.length}개와 그 환자·상담·링크·직원·감사 기록, 인증 사용자 ${cleanup.authUsersRemoved}개 삭제 완료`);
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
    result = await runConsultationCheck({ local, domain, ...parseConsultationCheckOptions(process.argv.slice(2)) });
  } catch (error) {
    console.error(`검사 미완료: ${error instanceof Error ? error.message : "알 수 없는 오류"}`);
    process.exit(2);
  }
  process.exit(result.summary.exitCode);
}

if (isMain(import.meta.url)) await main();
