// 공개 질문지 조회·제출의 로컬 통합 검사(T07, AT-04·05·06·07·08 공개 경로 부분·AT-39 로컬, 구현 제안 P40~P42).
// 실행: 로컬 Supabase 실행 + `npm run functions:serve` 실행 중일 때 `npm run questionnaires:check-local`
//   선택 `-- --functions-log <파일>`: functions serve 출력을 저장한 파일에서 이번 실행의 링크 토큰·합성 답변 문구가 보이지 않는지 확인합니다.
//
// 실제 게이트웨이 → Edge Function → PostgreSQL로 공개 질문지 경로(/public/questionnaire/*)를 호출해 판정합니다(mock 아님).
// - 환자 요청은 직원 인증 없이 보냅니다. 링크는 직원 API로 발급하고(T06), 만료·단계·기관 상태 확인용 행만 임시 기관에 SQL로 둡니다.
// - seed를 바꾸지 않습니다. 이번 실행이 만든 임시 합성 기관의 행(감사·제출·링크·상담 유형·상담·환자·직원)과 인증 사용자만 지웁니다.
// - 게이트웨이(Kong) 컨테이너 로그·함수 로그에서 이번 실행의 토큰이 보이지 않는지 확인합니다(로컬 플랫폼 로그 확인, 원격은 T17·T18A).
// - 키·토큰·비밀번호·DB 접속 문자열·응답 본문·답변 원문은 출력하지 않습니다. 직원 로그인은 1회입니다.
import { spawnSync } from "node:child_process";
import { checkLocalStorageLogging } from "./local-storage-logging.mjs";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { apiErrorCodeSchema, loginIdToAuthEmail, publicQuestionnairePaths } from "../packages/contracts/src/index.ts";
import { currentQuestionnaire } from "../packages/questionnaire-definitions/src/index.ts";
import { cleanupConsultationTemp, parseConsultationCheckOptions } from "./check-consultations.mjs";
import { summarizeChecks } from "./check-staff-auth.mjs";
import { authAdmin, callJson, isLocalDbUrl, isLocalHttpUrl, isMain, readLocalSupabase } from "./local-supabase.mjs";
import { defaultAuthEmailDomain } from "./setup-local-staff-auth.mjs";

const seedOrg = "00000000-0000-4000-8000-000000000001";
const kongContainer = "supabase_kong_outfoot_analysis_mvp";
const syntheticPassword = () => `Qst${randomBytes(9).toString("hex")}7`;
const syntheticPhone = () => `010-0000-${String(randomBytes(2).readUInt16BE(0) % 10000).padStart(4, "0")}`;
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");
const allowedErrorCodes = new Set(["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "ENOENT", "ENOBUFS", "08001", "08006", "28P01", "42501", "42P01", "53300", "57P01", "23503", "23505"]);
const safeErrorCode = (error) => allowedErrorCodes.has(error?.code) ? error.code : "UNKNOWN_ERROR";
const safeHttpStatus = (value) => Number.isInteger(value) && value >= 0 && value <= 599 ? value : 0;
const safeCount = (value) => Number.isSafeInteger(value) && value >= 0 ? String(value) : "확인 불가";
const safeState = (value) => ["OPEN", "ACTIVE", "SUBMITTED", "EXPIRED", "REVOKED", "CLOSED"].includes(value) ? value : "확인 불가";
const safeConcernTypes = (values) => values.every((value) => ["NAIL", "PAIN_INSOLE"].includes(value)) ? values.join(",") : "확인 불가";
const cleanupFailureLabels = new Set([
  "임시 기관 직원의 인증 사용자 ID 조회 실패", "임시 감사 기록 삭제 실패", "임시 질문지 제출 삭제 실패", "임시 질문지 링크 삭제 실패",
  "임시 상담 유형 삭제 실패", "임시 상담 삭제 실패", "임시 환자 삭제 실패", "임시 업무 사용자 삭제 실패", "임시 기관 삭제 실패",
]);
const safeCleanupFailure = (value) => cleanupFailureLabels.has(value) ? value
  : typeof value === "string" && /^임시 인증 사용자 삭제 실패\(HTTP (?:0|[1-5][0-9]{2})\)$/.test(value) ? value : "임시 데이터 정리 실패";

/** 합성 답변(발톱 유형 필수만). marker는 로그 검사용 합성 문구입니다. */
export function syntheticAnswers(marker, types = ["NAIL"]) {
  const answers = {
    C01: types, C02: `합성 불편 ${marker}`, C03: "1~3개월", C04: 3, C05: ["없음"], C06: ["없음"], C07: "아니오", C08: ["없음"], C10: "없음", C11: ["운동화"], C13: ["상태 확인"],
  };
  if (types.includes("NAIL")) Object.assign(answers, { N01: ["L1"], N02: ["눌림"], N03: ["두꺼움"], N04: "반복", N06: "아니오", N07: "일자", N08: ["없음"], N09: "없음", N10: ["없음"], N13: "적당" });
  if (types.includes("PAIN_INSOLE")) Object.assign(answers, { P01: ["왼쪽 발바닥"], P02: "왼쪽 발바닥", P03: "서서히", P04: ["찌름"], P05: 6, P06: ["첫발"], P08: ["없음"], P09: ["없음"], P10: ["없음"], P13: ["없음"], P14: "없음" });
  return answers;
}

/** 문자열 목록이 텍스트에 나타나는지(로그 검사). 나타난 개수만 돌려줍니다(값은 출력하지 않음). */
export function countLeaks(text, secrets) {
  return secrets.filter((secret) => secret && text.includes(secret)).length;
}

/** 로그 원문은 판정에만 쓰고, 출력 가능한 판정/개수만 반환합니다. */
export function checkGatewayLogs(startedAt, secrets, deps = {}) {
  const incomplete = (error) => ({ label: "게이트웨이 로그 토큰 검사", outcome: "INCOMPLETE", detail: `GATEWAY_LOGS · ${safeErrorCode(error)} · stdout·stderr 전체 수집 실패` });
  let collected;
  try {
    collected = (deps.run ?? spawnSync)("docker", ["logs", "--since", startedAt.toISOString(), kongContainer], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024, timeout: 30000 });
  } catch (error) { return incomplete(error); }
  // 부분 출력에 경로가 있더라도 정상 종료·양쪽 스트림 수집이 확인되지 않으면 판정하지 않습니다.
  if (collected.error || collected.status !== 0 || collected.signal || typeof collected.stdout !== "string" || typeof collected.stderr !== "string") return incomplete(collected.error);
  const kongText = `${collected.stdout}\n${collected.stderr}`;
  const sawPublicPath = kongText.includes(publicQuestionnairePaths.submit);
  const leaks = countLeaks(kongText, secrets);
  // T09는 signed URL query 토큰 때문에 로컬 proxy 접근·오류 로그를 수집하지 않습니다.
  // 빈 로그만으로 통과시키지 않고 실제 생성 설정을 별도로 확인합니다. 이전 경로 관찰 근거와 구분합니다.
  if (!sawPublicPath && (deps.checkLogging ?? checkLocalStorageLogging)().ok) return {
    label: "게이트웨이(Kong) proxy 로그 비수집 설정 확인·양쪽 출력 토큰 0건(T09 정책)",
    outcome: leaks === 0 ? "PASS" : "FAIL", detail: `경로 관찰 대신 비수집 설정 확인 · 토큰 ${leaks}건`,
  };
  return {
    label: "게이트웨이(Kong) 로그: 공개 질문지 요청 경로는 기록되고 토큰은 0건(토큰은 본문으로만 전송)",
    outcome: sawPublicPath && leaks === 0 ? "PASS" : "FAIL",
    detail: `경로 기록 ${sawPublicPath ? "있음" : "없음"} · 토큰 ${leaks}건`,
  };
}

export async function runQuestionnaireCheck({ local, domain = defaultAuthEmailDomain, functionsLog = null }, deps = {}) {
  const out = deps.out ?? ((line) => console.log(line));
  const request = deps.callJson ?? callJson;
  const records = [];
  const record = (label, outcome, detail) => records.push({ label, outcome, detail });
  const expect = (label, condition, detail) => record(label, condition ? "PASS" : "FAIL", detail);
  const base = `${local?.apiUrl}/functions/v1/api/v1`;
  const api = (path, { method = "GET", token, body, headers = {} } = {}) => request(`${base}${path}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body });
  const code = (result) => {
    const value = result.body?.error?.code;
    return value === undefined ? "-" : apiErrorCodeSchema.safeParse(value).success ? value : "UNKNOWN_ERROR";
  };
  const show = (result) => `HTTP ${safeHttpStatus(result.status)} ${code(result)}`;
  const open = (token, extra = {}) => api(publicQuestionnairePaths.open, { method: "POST", body: { token }, ...extra });
  const submit = (token, body) => api(publicQuestionnairePaths.submit, { method: "POST", body: { token, submissionKey: randomUUID(), definitionVersion: currentQuestionnaire.version, ...body } });

  const tag = `qchk${randomBytes(3).toString("hex")}`;
  const temp = { orgIds: [], authUserIds: [] };
  const secrets = [];
  const startedAt = new Date();
  let seedBefore = null;
  let sql = null;
  let admin = null;
  let stage = "LOCAL_CONFIG";
  let cleanup = { failures: [], authUsersRemoved: 0 };
  const seedQuery = () => sql`
    select (select coalesce(md5(string_agg(c::text, '|' order by c.id)), '') from public.consultations c where c.organization_id = ${seedOrg}::uuid) as consultations,
      (select count(*)::int from public.questionnaire_submissions where organization_id = ${seedOrg}::uuid) as submissions,
      (select count(*)::int from public.audit_logs where organization_id = ${seedOrg}::uuid) as audits`;

  try {
    await (async () => {
      if (!isLocalHttpUrl(local?.apiUrl) || !isLocalDbUrl(local?.dbUrl)) {
        record("실행 설정", "INCOMPLETE", "LOCAL_CONFIG · 로컬 주소가 아니므로 실행하지 않음");
        return;
      }
      stage = "DB_CLIENT";
      sql = (deps.sqlFactory ?? ((url) => postgres(url, { max: 2, onnotice: () => undefined })))(local.dbUrl);
      stage = "AUTH_CLIENT";
      admin = (deps.authAdmin ?? authAdmin)(local);
      stage = "FUNCTION_HEALTH";
      const health = await request(`${base}/health`);
      if (health.status !== 200) { record("함수 응답", "INCOMPLETE", `HTTP ${safeHttpStatus(health.status)} · npm run functions:serve 실행 여부 확인`); return; }
      stage = "SEED_BEFORE";
      seedBefore = (await seedQuery())[0];

      const orgA = randomUUID();
      const orgB = randomUUID();
      stage = "CREATE_ORGANIZATIONS";
      await sql`insert into public.organizations (id, name) values (${orgA}::uuid, '검사 임시 합성 기관 Q'), (${orgB}::uuid, '검사 임시 합성 기관 Q2')`;
      temp.orgIds.push(orgA, orgB);
      const loginId = `${tag}.prac`;
      const password = syntheticPassword();
      stage = "CREATE_AUTH_USER";
      const created = await admin.createUser({ email: loginIdToAuthEmail(loginId, domain), password, email_confirm: true });
      if (!created.ok) { record("임시 인증 사용자 준비", "INCOMPLETE", `CREATE_AUTH_USER · HTTP ${safeHttpStatus(created.status)}`); return; }
      temp.authUserIds.push(created.user.id);
      const pracId = randomUUID();
      stage = "CREATE_STAFF";
      await sql`insert into public.app_users (id, organization_id, auth_user_id, login_id, display_name, role, status)
        values (${pracId}::uuid, ${orgA}::uuid, ${created.user.id}::uuid, ${loginId}, '검사 임시 시술자', 'PRACTITIONER', 'ACTIVE')`;
      stage = "STAFF_LOGIN";
      const staffToken = (await request(`${local.apiUrl}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: local.publishableKey }, body: { email: loginIdToAuthEmail(loginId, domain), password } })).body?.access_token;
      if (!staffToken) throw new Error("임시 직원 로그인 실패");
      secrets.push(staffToken);
      stage = "CREATE_PATIENT";
      const patient = (await api("/patients", { method: "POST", token: staffToken, body: { name: `검사 환자 ${tag}`, phone: syntheticPhone() } })).body?.data?.patient;
      if (!patient) throw new Error("임시 환자 등록 실패");
      /** 직원 API로 접수하고 링크를 발급합니다(T06 경로). */
      const consultationWithLink = async () => {
        const next = (await api(`/patients/${patient.id}/consultations`, { token: staffToken })).body?.data?.nextSequence;
        const consultation = (await api(`/patients/${patient.id}/consultations`, { method: "POST", token: staffToken, body: { expectedSequence: next, requestKey: randomUUID() } })).body?.data?.consultation;
        const issued = await api(`/consultations/${consultation.id}/questionnaire-links`, { method: "POST", token: staffToken, body: { expectedOpenLinkId: null } });
        const token = issued.body?.data?.token;
        if (!token) throw new Error("링크 발급 실패");
        secrets.push(token);
        return { consultation: issued.body.data.consultation, token };
      };
      /** SQL로 단계·기관을 정한 상담에 링크를 둡니다(그 단계로 가는 API가 아직 없음). 토큰 원문은 메모리에만 둡니다. */
      const sqlLink = async (orgId, status, { expiresIn = "72 hours", createdAgo = "0 minutes" } = {}) => {
        const consultationId = randomUUID();
        const token = newToken();
        secrets.push(token);
        const sequence = (await sql`select coalesce(max(sequence), 0) + 1 as next from public.consultations where patient_id = ${patient.id}::uuid`)[0].next;
        if (orgId === orgA) {
          await sql`insert into public.consultations (id, organization_id, patient_id, practitioner_id, sequence, status) values (${consultationId}::uuid, ${orgId}::uuid, ${patient.id}::uuid, ${pracId}::uuid, ${sequence}, ${status})`;
        } else {
          const staff = randomUUID();
          const otherPatient = randomUUID();
          await sql`insert into public.app_users (id, organization_id, login_id, display_name, role, status) values (${staff}::uuid, ${orgId}::uuid, ${`${tag}.q2${sequence}`}, '검사 임시 직원 Q2', 'PRACTITIONER', 'ACTIVE')`;
          await sql`insert into public.patients (id, organization_id, name) values (${otherPatient}::uuid, ${orgId}::uuid, ${`검사 환자 ${tag} Q2`})`;
          await sql`insert into public.consultations (id, organization_id, patient_id, practitioner_id, sequence, status) values (${consultationId}::uuid, ${orgId}::uuid, ${otherPatient}::uuid, ${staff}::uuid, 1, ${status})`;
          await sql`insert into public.questionnaire_links (organization_id, consultation_id, token_hash, issued_by, expires_at, created_at) values (${orgId}::uuid, ${consultationId}::uuid, ${sha256(token)}, ${staff}::uuid, now() + ${expiresIn}::interval, now() - ${createdAgo}::interval)`;
          return { consultationId, token };
        }
        await sql`insert into public.questionnaire_links (organization_id, consultation_id, token_hash, issued_by, expires_at, created_at) values (${orgId}::uuid, ${consultationId}::uuid, ${sha256(token)}, ${pracId}::uuid, now() + ${expiresIn}::interval, now() - ${createdAgo}::interval)`;
        return { consultationId, token };
      };
      const submissionsOf = async (consultationId) => (await sql`select count(*)::int as n from public.questionnaire_submissions where consultation_id = ${consultationId}::uuid`)[0].n;

      // 1) 열기: 상태·버전·만료만, 환자·상담 정보 없음. 직원 토큰을 붙여도 공개 응답 그대로(직원 권한 없음)
      stage = "QUESTIONNAIRE_CASES";
      const first = await consultationWithLink();
      const opened = await open(first.token);
      const openedText = JSON.stringify(opened.body ?? {});
      expect("열기 200: OPEN·현재 질문지 버전·만료 시각만, 상담·환자 ID·이름·전화번호 없음",
        opened.status === 200 && opened.body?.data?.state === "OPEN" && opened.body.data.definitionVersion === currentQuestionnaire.version && opened.body.data.expiresAt !== null
        && !openedText.includes(first.consultation.id) && !openedText.includes(patient.id) && !openedText.includes(tag), show(opened));
      const withStaff = await open(first.token, { token: staffToken });
      const unknown = await open(newToken());
      const malformed = await open("short");
      const getMethod = await api(publicQuestionnairePaths.open, { method: "GET" });
      expect("모르는 토큰·형식 오류 404(구분 없음), GET 405, 직원 토큰을 붙여도 같은 공개 응답",
        withStaff.status === 200 && withStaff.body?.data?.state === "OPEN" && unknown.status === 404 && code(unknown) === "NOT_FOUND"
        && malformed.status === 404 && code(malformed) === "NOT_FOUND" && getMethod.status === 405, [withStaff, unknown, malformed, getMethod].map(show).join(" · "));

      // 2) 제출 거부: 검증 오류·버전 불일치, 저장 없음
      const invalid = await submit(first.token, { answers: { ...syntheticAnswers(tag), C02: "", P01: ["왼쪽 발바닥"] } });
      const mismatch = await submit(first.token, { definitionVersion: "v0-old", answers: syntheticAnswers(tag) });
      expect("검증 오류 400(문항별 안내, 답변 원문 없음)·버전 불일치 409, 제출 저장 없음",
        invalid.status === 400 && code(invalid) === "VALIDATION_ERROR" && Boolean(invalid.body?.error?.fieldErrors?.C02) && Boolean(invalid.body?.error?.fieldErrors?.P01)
        && !JSON.stringify(invalid.body).includes(tag) && mismatch.status === 409 && code(mismatch) === "QUESTIONNAIRE_VERSION_MISMATCH" && (await submissionsOf(first.consultation.id)) === 0,
        `${show(invalid)} · ${show(mismatch)}`);

      // 3) 제출 201: 원답·버전 저장, 링크 제출 기록, 환자 선택 유형, 감사(행위자 링크·답변 없음), 직원 상세 제출 완료
      const submissionKey = randomUUID();
      const submitBody = { submissionKey, answers: syntheticAnswers(tag) };
      const done = await submit(first.token, submitBody);
      const [stored] = await sql`select definition_version, answers, submission_key::text as key, link_id::text as link from public.questionnaire_submissions where consultation_id = ${first.consultation.id}::uuid`;
      const [linkRow] = await sql`select submitted_at, id::text as id from public.questionnaire_links where consultation_id = ${first.consultation.id}::uuid and submitted_at is not null`;
      const types = (await sql`select concern_type from public.consultation_concern_types where consultation_id = ${first.consultation.id}::uuid and source = 'PATIENT_SELECTED' and recorded_by is null`).map((row) => row.concern_type);
      const [audit] = await sql`select actor_type, actor_user_id, metadata::text as metadata from public.audit_logs where action = 'QUESTIONNAIRE_SUBMITTED' and organization_id = ${orgA}::uuid`;
      const staffView = await api(`/consultations/${first.consultation.id}`, { token: staffToken });
      expect("제출 201: 원답·질문지 버전·제출 키 저장, 링크 제출 시각, 환자 선택 유형 NAIL, 감사(행위자 질문지 링크, 답변·토큰 없음), 직원 상세 SUBMITTED",
        done.status === 201 && done.body?.data?.created === true && stored?.definition_version === currentQuestionnaire.version && stored.key === submissionKey
        && stored.answers?.C02 === `합성 불편 ${tag}` && stored.answers?.N01?.[0] === "L1" && stored.link === linkRow?.id && types.join(",") === "NAIL"
        && audit?.actor_type === "QUESTIONNAIRE_LINK" && audit.actor_user_id === null && !audit.metadata.includes(tag) && countLeaks(audit.metadata, secrets) === 0
        && staffView.body?.data?.consultation?.questionnaireLink?.state === "SUBMITTED", `${show(done)} · 유형 ${safeConcernTypes(types)} · 직원 상세 ${safeState(staffView.body?.data?.consultation?.questionnaireLink?.state)}`);

      // 4) 재전송·중복: 같은 키 200(처음 결과), 다른 키 409, 열기 SUBMITTED, 직원 재발급 409(재제출 없음, P42)
      const replay = await submit(first.token, { ...submitBody, answers: { ...syntheticAnswers(tag), C02: `다른 합성 ${tag}` } });
      const another = await submit(first.token, { answers: syntheticAnswers(tag) });
      const reopened = await open(first.token);
      const reissue = await api(`/consultations/${first.consultation.id}/questionnaire-links`, { method: "POST", token: staffToken, body: { expectedOpenLinkId: null } });
      const [kept] = await sql`select answers->>'C02' as c02 from public.questionnaire_submissions where consultation_id = ${first.consultation.id}::uuid`;
      expect("같은 제출 키 재전송 200(created=false, 처음 시각)·다른 키 409 ALREADY_SUBMITTED·열기 SUBMITTED·제출 뒤 재발급 409·원답 그대로·제출 1건",
        replay.status === 200 && replay.body?.data?.created === false && replay.body.data.submittedAt === done.body?.data?.submittedAt
        && another.status === 409 && code(another) === "QUESTIONNAIRE_ALREADY_SUBMITTED" && reopened.body?.data?.state === "SUBMITTED" && reissue.status === 409
        && kept?.c02 === `합성 불편 ${tag}` && (await submissionsOf(first.consultation.id)) === 1, [replay, another, reopened, reissue].map(show).join(" · "));

      // 5) 동시 제출: 다른 키 2건 → 201 하나·409 하나, 같은 키 2건 → 201 하나·200 하나, 제출 1건씩
      const racing = await consultationWithLink();
      const racers = await Promise.all([1, 2].map(() => submit(racing.token, { answers: syntheticAnswers(tag) })));
      const twin = await consultationWithLink();
      const twinKey = randomUUID();
      const twins = await Promise.all([1, 2].map(() => submit(twin.token, { submissionKey: twinKey, answers: syntheticAnswers(tag) })));
      expect("동시 제출: 다른 제출 키 201·409 ALREADY_SUBMITTED, 같은 제출 키 201·200, 상담마다 제출 1건",
        racers.map((item) => item.status).sort().join(",") === "201,409" && racers.some((item) => code(item) === "QUESTIONNAIRE_ALREADY_SUBMITTED")
        && twins.map((item) => item.status).sort().join(",") === "200,201" && (await submissionsOf(racing.consultation.id)) === 1 && (await submissionsOf(twin.consultation.id)) === 1,
        `${racers.map(show).join(" · ")} / ${twins.map(show).join(" · ")}`);

      // 6) 제출과 재발급 경합: 둘 중 하나만 성공(제출 성공이면 재발급 409, 재발급 성공이면 제출 409 REVOKED), 상태가 서로 맞음
      const raceLink = await consultationWithLink();
      const openLinkId = raceLink.consultation.questionnaireLink.id;
      const [reissued, raceSubmit] = await Promise.all([
        api(`/consultations/${raceLink.consultation.id}/questionnaire-links`, { method: "POST", token: staffToken, body: { expectedOpenLinkId: openLinkId } }),
        submit(raceLink.token, { answers: syntheticAnswers(tag) }),
      ]);
      if (reissued.body?.data?.token) secrets.push(reissued.body.data.token);
      const raceRows = await sql`select count(*) filter (where submitted_at is not null)::int as submitted, count(*) filter (where revoked_at is null and submitted_at is null)::int as open from public.questionnaire_links where consultation_id = ${raceLink.consultation.id}::uuid`;
      const submittedFirst = raceSubmit.status === 201 && reissued.status === 409 && raceRows[0].submitted === 1 && raceRows[0].open === 0;
      const reissuedFirst = reissued.status === 201 && raceSubmit.status === 409 && code(raceSubmit) === "QUESTIONNAIRE_REVOKED" && raceRows[0].submitted === 0 && raceRows[0].open === 1;
      expect("제출과 재발급 동시: 한쪽만 성공하고 링크·제출 상태가 일치(제출 성공 → 재발급 409 / 재발급 성공 → 제출 409 REVOKED)",
        submittedFirst || reissuedFirst, `재발급 ${show(reissued)} · 제출 ${show(raceSubmit)} · ${submittedFirst ? "제출 먼저" : reissuedFirst ? "재발급 먼저" : "불일치"}`);

      // 7) 폐기·재발급된 이전 링크·만료·단계·기관 상태
      const revokedCase = await consultationWithLink();
      await api(`/consultations/${revokedCase.consultation.id}/questionnaire-links/${revokedCase.consultation.questionnaireLink.id}/revoke`, { method: "POST", token: staffToken, body: {} });
      const revokedOpen = await open(revokedCase.token);
      const revokedSubmit = await submit(revokedCase.token, { answers: syntheticAnswers(tag) });
      const reissueCase = await consultationWithLink();
      const reissuedLink = await api(`/consultations/${reissueCase.consultation.id}/questionnaire-links`, { method: "POST", token: staffToken, body: { expectedOpenLinkId: reissueCase.consultation.questionnaireLink.id } });
      if (reissuedLink.body?.data?.token) secrets.push(reissuedLink.body.data.token);
      const oldLink = await open(reissueCase.token);
      const newLink = await open(reissuedLink.body?.data?.token ?? newToken());
      expect("직원 폐기 링크 REVOKED(REVOKED_BY_STAFF)·제출 409 REVOKED, 재발급 전 링크 REVOKED(REISSUED)·새 링크 OPEN",
        revokedOpen.body?.data?.state === "REVOKED" && revokedOpen.body.data.revokeReason === "REVOKED_BY_STAFF" && code(revokedSubmit) === "QUESTIONNAIRE_REVOKED"
        && oldLink.body?.data?.state === "REVOKED" && oldLink.body.data.revokeReason === "REISSUED" && newLink.body?.data?.state === "OPEN",
        [revokedOpen, revokedSubmit, oldLink, newLink].map(show).join(" · "));
      const expiredCase = await sqlLink(orgA, "QUESTIONNAIRE", { expiresIn: "-1 hour", createdAgo: "73 hours" });
      const visitCase = await sqlLink(orgA, "IN_VISIT");
      const inactiveCase = await sqlLink(orgB, "QUESTIONNAIRE");
      await sql`update public.organizations set status = 'INACTIVE' where id = ${orgB}::uuid`;
      const deletedCase = await sqlLink(orgA, "QUESTIONNAIRE");
      await sql`update public.consultations set deleted_at = now(), deleted_by = ${pracId}::uuid, deletion_reason = '합성 검사 삭제' where id = ${deletedCase.consultationId}::uuid`;
      const states = await Promise.all([expiredCase, visitCase, inactiveCase, deletedCase].map((item) => open(item.token)));
      const refusals = await Promise.all([expiredCase, visitCase, inactiveCase, deletedCase].map((item) => submit(item.token, { answers: syntheticAnswers(tag) })));
      expect("만료 EXPIRED·제출 409, 방문 상담 단계 CLOSED·409, 비활성 기관 CLOSED·409, 지운 상담 404(존재 알리지 않음), 저장 없음",
        states.map((item) => item.body?.data?.state ?? code(item)).join(",") === "EXPIRED,CLOSED,CLOSED,NOT_FOUND"
        && refusals.map(code).join(",") === "QUESTIONNAIRE_EXPIRED,QUESTIONNAIRE_CLOSED,QUESTIONNAIRE_CLOSED,NOT_FOUND"
        && (await sql`select count(*)::int as n from public.questionnaire_submissions where consultation_id = any(${[expiredCase.consultationId, visitCase.consultationId, inactiveCase.consultationId, deletedCase.consultationId]}::uuid[])`)[0].n === 0,
        `${states.map(show).join(" · ")} / ${refusals.map(show).join(" · ")}`);

      // 8) 긴 답변: 다른 경로의 16KB 상한보다 큰 본문(두 유형·장문)도 제출 상한(64KB) 안이면 201
      const longCase = await consultationWithLink();
      const long = { ...syntheticAnswers(tag, ["NAIL", "PAIN_INSOLE"]), C02: "가".repeat(2000), C07: "예", C07_DETAIL: "나".repeat(500), C10: "있음", C10_DETAIL: "다".repeat(500),
        N06: "예", N06_DETAIL: "라".repeat(500), N08: ["도구"], N08_DETAIL: "마".repeat(500), N10: ["교정"], N10_DETAIL: "바".repeat(500), P10: ["MRI"], P10_DETAIL: "사".repeat(500),
        P14: "맞춤 인솔", P14_DETAIL: "아".repeat(500) };
      const bodyBytes = Buffer.byteLength(JSON.stringify({ token: longCase.token, submissionKey: randomUUID(), definitionVersion: currentQuestionnaire.version, answers: long }));
      const longDone = await submit(longCase.token, { answers: long });
      const longTypes = (await sql`select concern_type from public.consultation_concern_types where consultation_id = ${longCase.consultation.id}::uuid order by concern_type`).map((row) => row.concern_type).join(",");
      expect("긴 답변(본문 16KB 초과)·두 유형 제출 201, 환자 선택 유형 NAIL·PAIN_INSOLE", bodyBytes > 16 * 1024 && longDone.status === 201 && longTypes === "NAIL,PAIN_INSOLE",
        `${show(longDone)} · 본문 ${Math.round(bodyBytes / 1024)}KB`);

      // 9) 제출 전 환자 선택 유형이 있으면 같은 집합만 허용합니다. 기존 행의 기록시각도 그대로 둡니다.
      // 이 상태를 만드는 공개 API는 없으므로 이번 실행의 새 상담에만 합성 선행 행을 둡니다.
      stage = "EXISTING_CONCERN_TYPES";
      const snapshot = async (consultationId) => (await sql`select
        (select coalesce(jsonb_agg(to_jsonb(c) order by c.concern_type), '[]'::jsonb) from public.consultation_concern_types c where c.consultation_id = ${consultationId}::uuid and c.source = 'PATIENT_SELECTED') as concerns,
        (select coalesce(jsonb_agg(to_jsonb(s) order by s.id), '[]'::jsonb) from public.questionnaire_submissions s where s.consultation_id = ${consultationId}::uuid) as submissions,
        (select coalesce(jsonb_agg(to_jsonb(l) order by l.id), '[]'::jsonb) from public.questionnaire_links l where l.consultation_id = ${consultationId}::uuid) as links,
        (select count(*)::int from public.audit_logs where organization_id = ${orgA}::uuid and action = 'QUESTIONNAIRE_SUBMITTED') as audits`)[0];
      for (const item of [
        { label: "기존 통증 → 같은 통증", before: ["PAIN_INSOLE"], selected: ["PAIN_INSOLE"], allowed: true },
        { label: "기존 통증 → 발톱", before: ["PAIN_INSOLE"], selected: ["NAIL"], allowed: false },
        { label: "기존 통증 → 복합", before: ["PAIN_INSOLE"], selected: ["NAIL", "PAIN_INSOLE"], allowed: false },
        { label: "기존 복합 → 같은 복합(순서 반대)", before: ["NAIL", "PAIN_INSOLE"], selected: ["PAIN_INSOLE", "NAIL"], allowed: true },
        { label: "기존 복합 → 부분집합", before: ["NAIL", "PAIN_INSOLE"], selected: ["NAIL"], allowed: false },
      ]) {
        const linked = await consultationWithLink();
        const consultationId = linked.consultation.id;
        for (const type of item.before) await sql`insert into public.consultation_concern_types (organization_id, consultation_id, source, concern_type, recorded_by, created_at)
          values (${orgA}::uuid, ${consultationId}::uuid, 'PATIENT_SELECTED', ${type}, null, '2026-01-01T00:00:00Z'::timestamptz)`;
        const before = await snapshot(consultationId);
        const result = await submit(linked.token, { answers: syntheticAnswers(tag, item.selected) });
        const after = await snapshot(consultationId);
        const selectionPreserved = JSON.stringify(before.concerns) === JSON.stringify(after.concerns);
        if (item.allowed) {
          const exactTypes = [...item.selected].sort().join(",");
          expect(`${item.label}: 201·정확한 유형 집합·선행 행과 기록시각 보존·원답·링크·감사 1건`, result.status === 201 && selectionPreserved
            && after.concerns.map((row) => row.concern_type).sort().join(",") === exactTypes
            && before.submissions.length === 0 && after.submissions.length === 1 && [...after.submissions[0].answers.C01].sort().join(",") === exactTypes
            && after.submissions[0].answers.C02 === `합성 불편 ${tag}` && after.links.length === 1 && after.links[0].submitted_at !== null
            && after.links[0].id === before.links[0].id && after.audits === before.audits + 1, show(result));
        } else {
          expect(`${item.label}: 409 QUESTIONNAIRE_CONCERN_CONFLICT·유형·원답·링크·감사 무변경`, result.status === 409 && code(result) === "QUESTIONNAIRE_CONCERN_CONFLICT"
            && selectionPreserved && JSON.stringify(before) === JSON.stringify(after), show(result));
        }
      }

      // 10) 로그: 게이트웨이(Kong) 컨테이너 로그·함수 로그에 이번 실행의 토큰(직원·링크)·합성 답변 문구가 없음
      stage = "GATEWAY_LOGS";
      records.push(checkGatewayLogs(startedAt, secrets));
      if (functionsLog) {
        stage = "FUNCTION_LOGS";
        let text = null;
        try { text = readFileSync(functionsLog, "utf8"); } catch { record("함수 로그 검사", "INCOMPLETE", "함수 로그 파일을 읽지 못함"); }
        if (text !== null) expect("함수 로그에 이번 실행의 토큰·합성 답변 문구 없음", countLeaks(text, [...secrets, tag]) === 0, `${secrets.length + 1}개 값 확인`);
      }
    })();
  } catch (error) {
    record("검사 실행", "INCOMPLETE", `${stage} · ${safeErrorCode(error)}`);
  } finally {
    if (sql) {
      try {
        try {
          const result = await cleanupConsultationTemp(temp, { sql, admin });
          cleanup = { failures: result.failures.map(safeCleanupFailure), authUsersRemoved: result.authUsersRemoved };
          for (const failure of cleanup.failures) record("임시 데이터 정리", "INCOMPLETE", failure);
        } catch (error) {
          cleanup.failures.push("임시 데이터 정리 실행 실패");
          record("임시 데이터 정리", "INCOMPLETE", `CLEANUP · ${safeErrorCode(error)}`);
        }
        if (seedBefore) {
          try {
            const seedAfter = (await seedQuery())[0];
            expect("seed 기관 상담·제출·감사 기록 변화 없음", seedAfter.consultations === seedBefore.consultations && seedAfter.submissions === seedBefore.submissions && seedAfter.audits === seedBefore.audits,
              `제출 ${safeCount(seedAfter.submissions)}건 · 감사 ${safeCount(seedAfter.audits)}건`);
          } catch (error) { record("seed 보존 확인", "INCOMPLETE", `SEED_AFTER · ${safeErrorCode(error)}`); }
        }
        try {
          const [left] = await sql`select (select count(*)::int from public.organizations where id = any(${temp.orgIds}::uuid[])) as orgs,
            (select count(*)::int from public.questionnaire_submissions where organization_id = any(${temp.orgIds}::uuid[])) as submissions`;
          expect("정리 뒤 이번 실행의 기관·제출이 남지 않음", left.orgs === 0 && left.submissions === 0, `남은 기관 ${safeCount(left.orgs)} · 제출 ${safeCount(left.submissions)}`);
        } catch (error) { record("정리 잔여 확인", "INCOMPLETE", `CLEANUP_VERIFY · ${safeErrorCode(error)}`); }
      } finally {
        try { await sql.end({ timeout: 5 }); }
        catch (error) {
          cleanup.failures.push("DB 연결 종료 실패");
          record("DB 연결 종료", "INCOMPLETE", `DB_END · ${safeErrorCode(error)}`);
        }
      }
    }
  }
  const names = { PASS: "통과", FAIL: "실패", INCOMPLETE: "미완료" };
  for (const item of records) out(`${names[item.outcome]}\t${item.label}\t${item.detail ?? ""}`);
  for (const failure of cleanup.failures) out(`정리 실패\t${failure}`);
  const cleanupVerified = cleanup.failures.length === 0 && records.some((item) => item.label === "정리 뒤 이번 실행의 기관·제출이 남지 않음" && item.outcome === "PASS");
  if (temp.orgIds.length === 0 && temp.authUserIds.length === 0) out("정리: 이번 실행이 만든 임시 데이터 없음");
  else out(`정리: 이번 실행이 만든 임시 기관 ${temp.orgIds.length}개와 관련 행·인증 사용자 삭제 시도 · ${cleanupVerified ? "완료" : "실패 또는 확인 미완료"}`);
  const summary = summarizeChecks(records, { cleanupOk: cleanup.failures.length === 0 });
  out(`요약: 통과 ${summary.passed} · 실패 ${summary.failed} · 미완료 ${summary.incomplete} · 정리 실패 ${cleanup.failures.length}`);
  out(summary.ok ? "결과: 통과" : "결과: 실패");
  return { summary, records, cleanupFailures: cleanup.failures };
}

async function main() {
  try {
    const local = readLocalSupabase();
    if (!local.ok) {
      console.error("검사 미완료: LOCAL_STATUS · 로컬 Supabase 상태·주소·키 확인 필요");
      console.log("요약: 통과 0 · 실패 0 · 미완료 1 · 정리 실패 0\n결과: 실패");
      process.exitCode = 2;
      return;
    }
    const result = await runQuestionnaireCheck({ local, ...parseConsultationCheckOptions(process.argv.slice(2)) });
    process.exitCode = result.summary.exitCode;
  } catch (error) {
    console.error(`검사 미완료: CLI · ${safeErrorCode(error)}`);
    console.log("요약: 통과 0 · 실패 0 · 미완료 1 · 정리 실패 0\n결과: 실패");
    process.exitCode = 2;
  }
}

if (isMain(import.meta.url)) await main();
