// 업무 DB 연결(실행환경 연동). 함수는 Data API가 아니라 PostgreSQL에 직접 연결합니다(docs/09 "서버 DB 접근 방식").
// - 연결 정보는 Supabase가 자동 주입하는 SUPABASE_DB_URL을 씁니다. 값은 로그·오류 메시지에 남기지 않습니다.
// - 연결 계정(postgres)은 넓은 권한을 가지므로 업무 쿼리는 반드시 withApiRole 안에서 실행합니다. 이 함수는 트랜잭션을 열고
//   `SET LOCAL ROLE outfoot_api`로 바꾼 뒤 쿼리를 실행해, 마이그레이션에서 열어 둔 최소 권한만 쓰게 합니다(트랜잭션이 끝나면 원래 역할).
// - Supabase 권장(서버리스·Edge): 트랜잭션 모드 풀러에서는 준비된 문장을 쓰지 않습니다(prepare: false). 함수 인스턴스당 연결 수는 작게 둡니다.
// AWS 이전 시 같은 postgres 패키지를 Node에서 그대로 쓰고 연결 정보만 바꿉니다.
import postgres from "postgres";
import type {
  AccountRecord, AccountStore, AccountTransaction, ConsultationListRow, ConsultationRecord, ConsultationStore, ConsultationTransaction, ConsultationView,
  LockedStaffRecord, PatientConsultationRecord, PatientListRow, PatientRecord, PatientStore, PatientTransaction, PublicQuestionnaireLink,
  PublicQuestionnaireStore, PublicQuestionnaireTransaction, QuestionnaireLinkRecord, QuestionnaireSubmissionRecord, StaffDirectory, StaffMemberRecord,
  StaffRecord, VisitStore, VisitTransaction,
} from "@outfoot/api-core";
import { mediaLimits, type ConsultationSubmission, type VisitRecord, type WorkQueueKey } from "@outfoot/contracts";
import {
  definitionByVersion, deriveSafetyFlags, questionnaireDefinitions, sameVisitValue,
  visitCautionExcludedValues, visitCautionQuestionIds, visitNailCautionValues,
} from "@outfoot/questionnaire-definitions";

export const apiDatabaseRole = "outfoot_api";

type Sql = postgres.Sql;
type Transaction = postgres.TransactionSql;
/** 다른 쿼리 안에 넣는 SQL 조각(tx`...`). */
type Fragment = postgres.PendingQuery<postgres.Row[]>;

export function createDatabase(url: string): Sql {
  return postgres(url, {
    prepare: false,
    max: 2,
    idle_timeout: 20,
    connect_timeout: 10,
    connection: { application_name: "outfoot-api" },
    onnotice: () => undefined,
  });
}

/** 서버 전용 역할로 바꾼 트랜잭션 안에서만 쿼리를 실행합니다. 업무 쿼리는 이 함수 밖에서 실행하지 않습니다. */
export async function withApiRole<T>(sql: Sql, run: (tx: Transaction) => Promise<T>): Promise<T> {
  return (await sql.begin(async (tx) => {
    await tx.unsafe(`set local role ${apiDatabaseRole}`);
    return run(tx);
  })) as T;
}

/** 인증 사용자 ID로 업무 사용자와 기관의 현재 값을 한 번에 읽습니다. 판단(활성·역할·기관)은 @outfoot/api-core가 합니다. */
export function createPostgresStaffDirectory(sql: Sql): StaffDirectory {
  return {
    async findByAuthUserId(authUserId) {
      const rows = await withApiRole(sql, (tx) => tx<StaffRecord[]>`
        select
          u.id::text as "appUserId",
          u.auth_user_id::text as "authUserId",
          u.organization_id::text as "organizationId",
          o.name as "organizationName",
          o.status as "organizationStatus",
          u.login_id as "loginId",
          u.display_name as "displayName",
          u.role as "role",
          u.status as "status",
          u.password_change_required as "passwordChangeRequired"
        from public.app_users u
        join public.organizations o on o.id = u.organization_id
        where u.auth_user_id = ${authUserId}::uuid`);
      // auth_user_id는 유일 제약이 있어 0행 또는 1행입니다.
      return rows.length === 1 ? { ...rows[0] } : null;
    },
  };
}

type AccountRow = Omit<AccountRecord, "createdAt"> & { createdAt: Date };
const toAccount = (row: AccountRow): AccountRecord => ({ ...row, createdAt: row.createdAt.toISOString() });

/**
 * 관리자 계정관리(T03 후속)의 DB 연산. 모든 쿼리는 withApiRole 안(서버 전용 역할, 트랜잭션)에서 실행하며 판단은 @outfoot/api-core가 합니다.
 * 열 목록은 마이그레이션에서 outfoot_api에 연 열과 같아야 합니다(인증 사용자 ID는 서버 안에서만 쓰고 응답에 담지 않음).
 */

export const accountColumns = (tx: Transaction) => tx`
    id::text as "id", organization_id::text as "organizationId", auth_user_id::text as "authUserId", login_id as "loginId",
    display_name as "displayName", role as "role", status as "status", password_change_required as "passwordChangeRequired",
    auth_sync_required as "authSyncRequired", version as "version", created_at as "createdAt"`;

export const accountTransactionFor = (tx: Transaction): AccountTransaction => ({
    async lockAccounts(organizationId, ids) {
      // 한 문장에서 ID 순서로 잠급니다(서로를 대상으로 한 동시 요청의 교착 방지). 다른 기관 행은 조건에서 빠집니다.
      const rows = await tx<AccountRow[]>`
        select ${accountColumns(tx)} from public.app_users
        where organization_id = ${organizationId}::uuid and id = any(${ids as string[]}::uuid[])
        order by id for update`;
      return rows.map(toAccount);
    },
    async organizationStatus(organizationId) {
      const [row] = await tx<{ status: "ACTIVE" | "INACTIVE" }[]>`select status from public.organizations where id = ${organizationId}::uuid`;
      return row?.status ?? null;
    },
    async insertPending(input) {
      // 같은 아이디가 이미 있으면(진행 중인 다른 예약 포함) 추가하지 않습니다. 동시에 같은 아이디를 넣으면 뒤 요청은 앞 요청의 커밋을 기다린 뒤 추가하지 않습니다.
      const rows = await tx<AccountRow[]>`
        insert into public.app_users (organization_id, auth_user_id, login_id, display_name, role, status, password_change_required)
        values (${input.organizationId}::uuid, ${input.authUserId}::uuid, ${input.loginId}, ${input.displayName}, ${input.role}, 'PENDING', true)
        on conflict (login_id) do nothing
        returning ${accountColumns(tx)}`;
      return rows.length === 1 ? toAccount(rows[0]) : null;
    },
    async findByLoginId(loginId) {
      const [row] = await tx<AccountRow[]>`select ${accountColumns(tx)} from public.app_users where login_id = ${loginId}`;
      return row ? toAccount(row) : null;
    },
    async update(id, changes, options) {
      const [row] = await tx<AccountRow[]>`
        update public.app_users set
          role = coalesce(${changes.role ?? null}::text, role),
          status = coalesce(${changes.status ?? null}::text, status),
          password_change_required = coalesce(${changes.passwordChangeRequired ?? null}::boolean, password_change_required),
          auth_sync_required = coalesce(${changes.authSyncRequired ?? null}::boolean, auth_sync_required),
          version = version + ${options.bumpVersion ? 1 : 0}
        where id = ${id}::uuid
        returning ${accountColumns(tx)}`;
      if (!row) throw new Error("잠근 업무 사용자 행을 바꾸지 못했습니다.");
      return toAccount(row);
    },
    async deletePending(id) {
      const rows = await tx`delete from public.app_users where id = ${id}::uuid and status = 'PENDING' returning id`;
      return rows.length === 1;
    },
    async appendAudit(entry) {
      await tx`
        insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata, request_id)
        values (${entry.organizationId}::uuid, ${entry.actorUserId}::uuid, ${entry.action}, ${entry.entityType}, ${entry.entityId}::uuid,
          ${tx.json(entry.metadata)}, ${entry.requestId.slice(0, 100)})`;
    },
  });

export async function listAccountsInTransaction(tx: Transaction, organizationId: string): Promise<AccountRecord[]> {
  const rows = await tx<AccountRow[]>`select ${accountColumns(tx)} from public.app_users where organization_id=${organizationId}::uuid order by created_at, login_id`;
  return rows.map(toAccount);
}

export function createPostgresAccountStore(sql: Sql): AccountStore {
  return {
    async listByOrganization(organizationId) {
      return withApiRole(sql, tx => listAccountsInTransaction(tx, organizationId));
    },
    transaction(work) {
      return withApiRole(sql, (tx) => work(accountTransactionFor(tx)));
    },
  };
}

type PatientRow = Omit<PatientRecord, "createdAt" | "updatedAt"> & { createdAt: Date; updatedAt: Date };
type PatientListDbRow = Omit<PatientListRow, "createdAt" | "updatedAt" | "lastConsultationAt"> & { createdAt: Date; updatedAt: Date; lastConsultationAt: Date | null };
const toPatient = (row: PatientRow): PatientRecord => ({ ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() });
const toPatientListRow = (row: PatientListDbRow): PatientListRow => ({
  ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(), lastConsultationAt: row.lastConsultationAt?.toISOString() ?? null,
});
/** LIKE 특수문자(\ % _)를 글자로 취급합니다. */
const escapeLike = (value: string) => value.replace(/[\\%_]/g, (char) => `\\${char}`);

type SafetyInputs = { safetySubmission: Parameters<typeof deriveSafetyFlags>[0]; safetyVisit: Parameters<typeof deriveSafetyFlags>[1] };
/** 목록 응답에는 원답·확인 내용 대신 공유 규칙으로 계산한 건수만 남깁니다. */
function withSafetyCounts<T extends SafetyInputs>({ safetySubmission, safetyVisit, ...row }: T) {
  const supported = safetySubmission !== null && definitionByVersion(safetySubmission.definitionVersion) !== undefined;
  const flags = deriveSafetyFlags(safetySubmission, safetyVisit);
  return { ...row, safetyFlagCount: supported ? flags.length : null,
    unreviewedSafetyFlagCount: supported ? flags.filter((flag) => flag.reviewStatus === "UNCONFIRMED").length : null };
}
// 상담 별칭 c의 같은 SQL snapshot에서 원답과 최신 방문 확인값을 가져옵니다(추가 네트워크 조회 없음).
const latestPatientTypes = (tx: Transaction): Fragment => tx`
  (select array(select jsonb_array_elements_text(s.answers -> 'C01'))
   from public.questionnaire_submissions s
   where s.organization_id = c.organization_id and s.consultation_id = c.id and jsonb_typeof(s.answers -> 'C01') = 'array')`;
const submissionMedia = (tx: Transaction, includeAll = false): Fragment => tx`coalesce(
  (select array_agg(m.id order by m.id) from public.media_assets m
   where m.organization_id = s.organization_id and m.consultation_id = s.consultation_id and m.submission_id = s.id
     and (${includeAll} or s.revision = 1 or s.answers -> 'C01' ? 'NAIL')), '{}')`;
const safetyColumns = (tx: Transaction): Fragment => tx`
  (select jsonb_build_object('definitionVersion', s.definition_version, 'answers', s.answers)
    from public.questionnaire_submissions s where s.organization_id = c.organization_id and s.consultation_id = c.id) as "safetySubmission",
  (select jsonb_build_object('confirmations', v.confirmations, 'additionalAnswers', v.additional_answers)
    from public.visit_records v where v.organization_id = c.organization_id and v.consultation_id = c.id order by v.version desc limit 1) as "safetyVisit"`;

/**
 * 상담 별칭 c의 주의신호 필터. 페이지를 자르기 전에 SQL에서 선택하며 deriveSafetyFlags와 같은 정의·문항·선택값을 사용합니다.
 * 원답(있으면 우선)·추가 분기와 CONFIRMED 정정값 중 하나라도 주의값이면 해당 문항 한 건입니다. 정정으로 원답 주의값을 없애지 않습니다.
 */
function safetyFilter(tx: Transaction, state: NonNullable<Parameters<ConsultationStore["search"]>[0]["safety"]>): Fragment {
  const supportedVersions = Object.keys(questionnaireDefinitions);
  const supportedSubmission = tx`s.organization_id = c.organization_id and s.consultation_id = c.id
    and s.definition_version = any(${supportedVersions}::text[])`;
  if (state === "UNAVAILABLE") return tx`not exists (select 1 from public.questionnaire_submissions s where ${supportedSubmission})`;
  const matches = state === "NONE" ? tx`flags.total = 0`
    : state === "UNREVIEWED" ? tx`flags.unreviewed > 0` : tx`flags.total > 0 and flags.unreviewed = 0`;
  return tx`exists (
    select 1 from public.questionnaire_submissions s
    left join lateral (
      select v.confirmations, v.additional_answers from public.visit_records v
      where v.organization_id = c.organization_id and v.consultation_id = c.id order by v.version desc limit 1
    ) visit on true
    cross join lateral (
      select count(*) as total,
        count(*) filter (where (visit.confirmations -> q.question_id ->> 'status') is distinct from 'CONFIRMED') as unreviewed
      from unnest(${[...visitCautionQuestionIds]}::text[]) q(question_id)
      where exists (
        select 1 from jsonb_array_elements(jsonb_build_array(
          coalesce(nullif(s.answers -> q.question_id, 'null'::jsonb), visit.additional_answers -> q.question_id),
          case when visit.confirmations -> q.question_id ->> 'status' = 'CONFIRMED'
            then visit.confirmations -> q.question_id -> 'value' end
        )) raw_answer(value)
        cross join lateral jsonb_array_elements_text(case jsonb_typeof(raw_answer.value)
          when 'array' then raw_answer.value when 'string' then jsonb_build_array(raw_answer.value) else '[]'::jsonb end) chosen(value)
        where chosen.value <> all(${[...visitCautionExcludedValues]}::text[])
          and (q.question_id <> 'N02' or chosen.value = any(${[...visitNailCautionValues]}::text[]))
      )
    ) flags
    where ${supportedSubmission} and ${matches}
  )`;
}

/**
 * 환자(T05)의 DB 연산. 모든 쿼리는 withApiRole 안(서버 전용 역할, 트랜잭션)에서 실행하며 판단(권한·중복·버전)은 @outfoot/api-core가 합니다.
 * 열 목록은 마이그레이션 20261005120000_t05_patients.sql에서 outfoot_api에 연 열과 같아야 합니다. 전화번호는 암호문·조회 해시만 다룹니다.
 */
export function createPostgresPatientStore(sql: Sql, { addresses = false, addressUpdates = false } = {}): PatientStore {
  // 모든 쿼리에서 환자 테이블 별칭은 p입니다.
  const columns = (tx: Transaction) => tx`
    p.id::text as "id", p.organization_id::text as "organizationId", p.name as "name",
    p.phone_encrypted as "phoneEncrypted", p.phone_lookup_hash as "phoneLookupHash", p.sex as "sex",
    p.birth_year as "birthYear", p.age_at_registration as "ageAtRegistration", p.version as "version",
    p.created_at as "createdAt", p.updated_at as "updatedAt"`;
  const detailColumns = (tx: Transaction) => tx`
    ${columns(tx)} ${addresses ? tx`, p.address_encrypted as "addressEncrypted"` : tx``}`;
  // 목록·후보 행: 삭제되지 않은 상담 기준 최근 접수 시각·회차 수·최근 담당자 이름과 다음 페이지 기준(등록 시각, 마이크로초 UTC 문자열)
  const listColumns = (tx: Transaction, includeAddress = false) => tx`
    ${includeAddress ? detailColumns(tx) : columns(tx)},
    to_char(p.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "cursorKey",
    s.last_at as "lastConsultationAt", coalesce(s.cnt, 0)::int as "consultationCount", s.last_practitioner as "lastPractitionerName"`;
  const consultationSummary = (tx: Transaction) => tx`
    left join lateral (
      select count(*) as cnt, max(c.created_at) as last_at,
        (select u.display_name from public.consultations c2
          join public.app_users u on u.organization_id = c2.organization_id and u.id = c2.practitioner_id
          where c2.organization_id = p.organization_id and c2.patient_id = p.id and c2.deleted_at is null
          order by c2.created_at desc, c2.sequence desc limit 1) as last_practitioner
      from public.consultations c
      where c.organization_id = p.organization_id and c.patient_id = p.id and c.deleted_at is null
    ) s on true`;

  const transactionFor = (tx: Transaction): PatientTransaction => ({
    async actorState(organizationId, appUserId) {
      // 요청자 행을 공유 잠금으로 읽습니다. 사용 중지(행 수정)가 진행 중이면 그 커밋을 기다린 뒤 결과 상태를 봅니다.
      const [row] = await tx<{ userStatus: AccountRecord["status"]; organizationStatus: "ACTIVE" | "INACTIVE" }[]>`
        select u.status as "userStatus", o.status as "organizationStatus"
        from public.app_users u join public.organizations o on o.id = u.organization_id
        where u.organization_id = ${organizationId}::uuid and u.id = ${appUserId}::uuid
        for share of u`;
      return row ?? null;
    },
    async lockPhone(organizationId, phoneLookupHash) {
      await tx`select pg_advisory_xact_lock(hashtextextended(${`outfoot:patient-phone:${organizationId}:${phoneLookupHash}`}, 0))`;
    },
    async findByPhone(organizationId, phoneLookupHash, { excludeId, limit }) {
      // 후보 전체 수(total)는 같은 문장의 창 함수로 LIMIT 전에 셉니다. 보여 줄 행은 limit명까지입니다(저장 판정은 total 기준, api-core).
      const rows = await tx<(PatientListDbRow & { total: number })[]>`
        select ${listColumns(tx)}, count(*) over ()::int as "total" from public.patients p ${consultationSummary(tx)}
        where p.organization_id = ${organizationId}::uuid and p.phone_lookup_hash = ${phoneLookupHash} and p.deleted_at is null
          ${excludeId ? tx`and p.id <> ${excludeId}::uuid` : tx``}
        order by p.created_at desc, p.id desc limit ${limit}`;
      // 행의 total 열은 판정용이며 api-core는 요약에 필요한 열만 골라 씁니다.
      return { candidates: rows.map(toPatientListRow), total: rows[0]?.total ?? 0 };
    },
    async lockPatient(organizationId, id) {
      const [row] = await tx<PatientRow[]>`
        select ${detailColumns(tx)} from public.patients p
        where p.organization_id = ${organizationId}::uuid and p.id = ${id}::uuid and p.deleted_at is null
        for update`;
      return row ? toPatient(row) : null;
    },
    async insert(input) {
      const [row] = await tx<PatientRow[]>`
        insert into public.patients as p (id, organization_id, name, phone_encrypted, phone_lookup_hash, sex, birth_year, age_at_registration
          ${addresses ? tx`, address_encrypted` : tx``})
        values (${input.id}::uuid, ${input.organizationId}::uuid, ${input.name}, ${input.phoneEncrypted}, ${input.phoneLookupHash}, ${input.sex},
          ${input.birthYear}, ${input.ageAtRegistration}
          ${addresses ? tx`, ${input.addressEncrypted ?? null}` : tx``})
        returning ${detailColumns(tx)}`;
      return toPatient(row);
    },
    async update(id, changes, expectedVersion) {
      const has = (key: keyof typeof changes) => Object.prototype.hasOwnProperty.call(changes, key);
      const [row] = await tx<PatientRow[]>`
        update public.patients as p set
          name = ${has("name") ? tx`${changes.name ?? null}::text` : tx`p.name`},
          phone_encrypted = ${has("phoneEncrypted") ? tx`${changes.phoneEncrypted ?? null}::bytea` : tx`p.phone_encrypted`},
          phone_lookup_hash = ${has("phoneLookupHash") ? tx`${changes.phoneLookupHash ?? null}::text` : tx`p.phone_lookup_hash`},
          sex = ${has("sex") ? tx`${changes.sex ?? null}::text` : tx`p.sex`},
          birth_year = ${has("birthYear") ? tx`${changes.birthYear ?? null}::smallint` : tx`p.birth_year`},
          age_at_registration = ${has("ageAtRegistration") ? tx`${changes.ageAtRegistration ?? null}::smallint` : tx`p.age_at_registration`},
          ${addressUpdates && has("addressEncrypted") ? tx`address_encrypted = ${changes.addressEncrypted ?? null}::bytea,` : tx``}
          version = p.version + 1
        where p.id = ${id}::uuid and p.version = ${expectedVersion} and p.deleted_at is null
        returning ${detailColumns(tx)}`;
      return row ? toPatient(row) : null;
    },
    async appendAudit(entry) {
      await tx`
        insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata, request_id)
        values (${entry.organizationId}::uuid, ${entry.actorUserId}::uuid, ${entry.action}, ${entry.entityType}, ${entry.entityId}::uuid,
          ${tx.json(entry.metadata)}, ${entry.requestId.slice(0, 100)})`;
    },
  });

  return {
    supportsAddress: addresses,
    supportsAddressUpdate: addresses && addressUpdates,
    async search(filter) {
      const rows = await withApiRole(sql, (tx) => tx<PatientListDbRow[]>`
        select ${listColumns(tx, addresses)} from public.patients p ${consultationSummary(tx)}
        where p.organization_id = ${filter.organizationId}::uuid and p.deleted_at is null
          ${filter.phoneLookupHash !== undefined ? tx`and p.phone_lookup_hash = ${filter.phoneLookupHash}` : tx``}
          ${filter.name !== undefined ? tx`and p.name ilike ${`%${escapeLike(filter.name)}%`} escape '\\'` : tx``}
          ${filter.after ? tx`and (p.created_at, p.id) < (${filter.after.createdAt}::text::timestamptz, ${filter.after.id}::uuid)` : tx``}
        order by p.created_at desc, p.id desc
        limit ${filter.limit}`);
      return rows.map(toPatientListRow);
    },
    async get(organizationId, id) {
      const [row] = await withApiRole(sql, (tx) => tx<PatientRow[]>`
        select ${detailColumns(tx)} from public.patients p where p.organization_id = ${organizationId}::uuid and p.id = ${id}::uuid and p.deleted_at is null`);
      return row ? toPatient(row) : null;
    },
    async listConsultations(organizationId, patientId) {
      return withApiRole(sql, async (tx) => {
        const [patient] = await tx`select 1 from public.patients where organization_id = ${organizationId}::uuid and id = ${patientId}::uuid and deleted_at is null`;
        if (!patient) return null;
        // 다음 회차(T06 P37): 삭제된 회차를 포함한 최대 회차 + 1(번호 재사용 안 함). 접수 요청은 이 값을 expectedSequence로 보냅니다.
        const [next] = await tx<{ next: number }[]>`
          select coalesce(max(sequence), 0)::int + 1 as next from public.consultations where organization_id = ${organizationId}::uuid and patient_id = ${patientId}::uuid`;
        const rows = await tx<(Omit<PatientConsultationRecord, "createdAt"> & { createdAt: Date } & SafetyInputs)[]>`
          select c.id::text as "id", c.sequence as "sequence", c.status as "status", c.final_decision as "finalDecision", c.created_at as "createdAt",
            c.practitioner_id::text as "practitionerId", u.display_name as "practitionerName",
            coalesce(${latestPatientTypes(tx)}, (select array_agg(t.concern_type order by t.concern_type) from public.consultation_concern_types t
              where t.organization_id = c.organization_id and t.consultation_id = c.id and t.source = 'PATIENT_SELECTED'), '{}') as "patientSelected",
            coalesce((select v.confirmed_types from public.visit_records v
              where v.organization_id = c.organization_id and v.consultation_id = c.id order by v.version desc limit 1),
              (select array_agg(t.concern_type order by t.concern_type) from public.consultation_concern_types t
              where t.organization_id = c.organization_id and t.consultation_id = c.id and t.source = 'PRACTITIONER_CONFIRMED'), '{}') as "practitionerConfirmed",
            ${safetyColumns(tx)}
          from public.consultations c
          join public.app_users u on u.organization_id = c.organization_id and u.id = c.practitioner_id
          where c.organization_id = ${organizationId}::uuid and c.patient_id = ${patientId}::uuid and c.deleted_at is null
          order by c.sequence desc`;
        return { rows: rows.map((row) => ({ ...withSafetyCounts(row), createdAt: row.createdAt.toISOString() })), nextSequence: next.next };
      });
    },
    transaction(work) {
      return withApiRole(sql, (tx) => work(transactionFor(tx)));
    },
  };
}

type ConsultationRow = Omit<ConsultationRecord, "createdAt" | "updatedAt"> & { createdAt: Date; updatedAt: Date };
const toConsultation = (row: ConsultationRow): ConsultationRecord => ({ ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() });
type LinkRow = Omit<QuestionnaireLinkRecord, "issuedAt" | "expiresAt" | "revokedAt" | "submittedAt"> & { issuedAt: Date; expiresAt: Date; revokedAt: Date | null; submittedAt: Date | null };
const toLink = (row: LinkRow): QuestionnaireLinkRecord => ({
  ...row, issuedAt: row.issuedAt.toISOString(), expiresAt: row.expiresAt.toISOString(), revokedAt: row.revokedAt?.toISOString() ?? null,
  submittedAt: row.submittedAt?.toISOString() ?? null,
});
type ViewRow = ConsultationRow & Omit<ConsultationView, keyof ConsultationRecord | "latestLink"> & SafetyInputs & {
  cursorKey: string; linkId: string | null; linkIssuedById: string | null; linkIssuedByName: string | null; linkIssuedAt: Date | null; linkExpiresAt: Date | null;
  linkRevokedAt: Date | null; linkRevokeReason: QuestionnaireLinkRecord["revokeReason"]; linkSubmittedAt: Date | null; linkExpired: boolean | null;
};
function toView(row: ViewRow): ConsultationListRow {
  const {
    linkId, linkIssuedById, linkIssuedByName, linkIssuedAt, linkExpiresAt, linkRevokedAt, linkRevokeReason, linkSubmittedAt, linkExpired, ...rest
  } = withSafetyCounts(row);
  return {
    ...rest, createdAt: rest.createdAt.toISOString(), updatedAt: rest.updatedAt.toISOString(),
    latestLink: linkId ? toLink({
      id: linkId, consultationId: rest.id, issuedById: linkIssuedById!, issuedByName: linkIssuedByName!, issuedAt: linkIssuedAt!, expiresAt: linkExpiresAt!,
      revokedAt: linkRevokedAt, revokeReason: linkRevokeReason, submittedAt: linkSubmittedAt, expired: linkExpired === true,
    }) : null,
  };
}

/**
 * 상담 접수·조회·담당자·질문지 링크(T06)의 DB 연산. 모든 쿼리는 withApiRole 안(서버 전용 역할, 트랜잭션)에서 실행하며 판단은 @outfoot/api-core가 합니다.
 * 링크의 토큰 해시는 행 데이터로 돌려주지 않습니다.
 * 링크 만료(expired)는 DB 벽시계(clock_timestamp)로 판단하여 잠금 대기 시간을 포함합니다.
 */
// Shared by search and queue counts; keep the latest-link order and wall-clock expiry identical.
const latestConsultationLink = (tx: Transaction) => tx`
    left join lateral (
      select l.id::text as id, l.issued_by::text as issued_by, iu.display_name as issued_by_name, l.created_at, l.expires_at, l.revoked_at, l.revoke_reason,
        l.submitted_at, (l.expires_at <= clock_timestamp()) as expired
      from public.questionnaire_links l
      join public.app_users iu on iu.organization_id = l.organization_id and iu.id = l.issued_by
      where l.organization_id = c.organization_id and l.consultation_id = c.id
      order by l.created_at desc, l.id desc limit 1
    ) ll on true`;
const linkStateSql = (tx: Transaction) => tx`case
  when ll.revoked_at is not null then 'REVOKED'
  when ll.expired then 'EXPIRED'
  when ll.submitted_at is not null then 'SUBMITTED'
  when ll.id is not null then 'ACTIVE' else null end`;
// Display grouping only. questionnaireLinkState() and workQueueOf() define the same precedence.
const workQueueSql = (tx: Transaction) => tx`case
  when c.status = 'FINALIZED' then null
  when c.status = 'ANALYSIS_REVIEW' then 'ANALYSIS_REVIEW'
  when c.status = 'IN_VISIT' then 'IN_VISIT'
  when c.status = 'QUESTIONNAIRE' and (${linkStateSql(tx)}) = 'SUBMITTED' then 'READY_FOR_VISIT'
  when c.status = 'QUESTIONNAIRE' and (${linkStateSql(tx)}) = 'ACTIVE' then 'AWAITING_QUESTIONNAIRE'
  else 'LINK_NEEDED' end`;

export function consultationOperations({ careAnalysis = false } = {}) {
  // 모든 쿼리에서 상담 테이블 별칭은 c입니다.
  const columns = (tx: Transaction) => tx`
    c.id::text as "id", c.organization_id::text as "organizationId", c.patient_id::text as "patientId", c.practitioner_id::text as "practitionerId",
    c.sequence as "sequence", c.status as "status", c.final_decision as "finalDecision", c.version as "version",
    c.create_request_key::text as "createRequestKey", c.initial_practitioner_id::text as "initialPractitionerId",
    c.created_at as "createdAt", c.updated_at as "updatedAt"`;
  // 링크 열(별칭 l, 발급자 이름은 같은 기관 직원). 토큰 해시는 고르지 않습니다.
  const linkColumns = (tx: Transaction) => tx`
    l.id::text as "id", l.consultation_id::text as "consultationId", l.issued_by::text as "issuedById",
    (select iu.display_name from public.app_users iu where iu.organization_id = l.organization_id and iu.id = l.issued_by) as "issuedByName",
    l.created_at as "issuedAt", l.expires_at as "expiresAt", l.revoked_at as "revokedAt", l.revoke_reason as "revokeReason", l.submitted_at as "submittedAt",
    (l.expires_at <= clock_timestamp()) as "expired"`;
  // 화면용 상담: 환자 이름·암호문, 담당자 이름·역할·상태, 상담 유형, 가장 최근 링크(발급 시각 순). 삭제되지 않은 상담만.
  const viewQuery = (tx: Transaction, where: Fragment, tail: Fragment, includeProgress = false) => tx<ViewRow[]>`
    select ${columns(tx)},
      ${includeProgress ? tx`progress.stage as "progressStage",` : tx``}
      p.name as "patientName", p.phone_encrypted as "patientPhoneEncrypted",
      u.display_name as "practitionerName", u.role as "practitionerRole", u.status as "practitionerStatus",
      coalesce(${latestPatientTypes(tx)}, (select array_agg(t.concern_type order by t.concern_type) from public.consultation_concern_types t
        where t.organization_id = c.organization_id and t.consultation_id = c.id and t.source = 'PATIENT_SELECTED'), '{}') as "patientSelected",
      coalesce(latest_visit.confirmed_types,
        (select array_agg(t.concern_type order by t.concern_type) from public.consultation_concern_types t
        where t.organization_id = c.organization_id and t.consultation_id = c.id and t.source = 'PRACTITIONER_CONFIRMED'), '{}') as "practitionerConfirmed",
      ${safetyColumns(tx)},
      to_char(c.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "cursorKey",
      ll.id as "linkId", ll.issued_by as "linkIssuedById", ll.issued_by_name as "linkIssuedByName", ll.created_at as "linkIssuedAt", ll.expires_at as "linkExpiresAt",
      ll.revoked_at as "linkRevokedAt", ll.revoke_reason as "linkRevokeReason", ll.submitted_at as "linkSubmittedAt", ll.expired as "linkExpired"
    from public.consultations c
    join public.patients p on p.organization_id = c.organization_id and p.id = c.patient_id
    join public.app_users u on u.organization_id = c.organization_id and u.id = c.practitioner_id
    ${latestConsultationLink(tx)}
    left join lateral (
      select v.confirmed_types, v.completion_state from public.visit_records v
      where v.organization_id = c.organization_id and v.consultation_id = c.id
      order by v.version desc limit 1
    ) latest_visit on true
    ${includeProgress ? tx`cross join lateral (select case
      when c.status in ('ANALYSIS_REVIEW', 'FINALIZED') then 'ANALYSIS'
      when c.status <> 'IN_VISIT' then c.status
      when latest_visit.completion_state is distinct from 'COMPLETE' then 'VISIT'
      ${careAnalysis ? tx`when exists (select 1 from public.care_analysis_runs a where a.organization_id = c.organization_id and a.consultation_id = c.id) then 'ANALYSIS'` : tx``}
      when exists (select 1 from public.ai_jobs j where j.organization_id = c.organization_id and j.consultation_id = c.id) then 'ANALYSIS'
      else 'FOOTPRINT' end as stage) progress` : tx``}
    where c.deleted_at is null and ${where}
    ${tail}`;
  const viewById = async (tx: Transaction, organizationId: string, id: string) => {
    const [row] = await viewQuery(tx, tx`c.organization_id = ${organizationId}::uuid and c.id = ${id}::uuid`, tx``);
    return row ? toView(row) : null;
  };
  const linkById = async (tx: Transaction, organizationId: string, consultationId: string, linkId: string, lock: boolean) => {
    const [row] = await tx<LinkRow[]>`
      select ${linkColumns(tx)} from public.questionnaire_links l
      where l.organization_id = ${organizationId}::uuid and l.consultation_id = ${consultationId}::uuid and l.id = ${linkId}::uuid
      ${lock ? tx`for update of l` : tx``}`;
    return row ? toLink(row) : null;
  };

  const transactionFor = (tx: Transaction): ConsultationTransaction => ({
    async lockStaff(organizationId, ids) {
      // 요청자·배정 대상 직원 행을 한 문장에서 ID 순서로 공유 잠금합니다(정렬 뒤 잠그므로 잠금도 ID 순서). 계정관리의 lockAccounts와 같은 순서라
      // 서로 반대 순서로 잠가 교착하지 않습니다(2026-10-06 검토 보완). 사용 중지·역할 변경이 진행 중이면 그 커밋을 기다린 뒤 결과를 봅니다.
      // 기관 행은 잠그지 않습니다(T05와 같은 경계, 기관 비활성화 직렬화는 T18B).
      return tx<LockedStaffRecord[]>`
        select u.id::text as "id", u.display_name as "displayName", u.role as "role", u.status as "status", o.status as "organizationStatus"
        from public.app_users u join public.organizations o on o.id = u.organization_id
        where u.organization_id = ${organizationId}::uuid and u.id = any(${ids as string[]}::uuid[])
        order by u.id
        for share of u`;
    },
    async lockPatient(organizationId, patientId) {
      // 같은 환자의 접수를 차례로 처리합니다(회차 계산과 저장 사이에 다른 접수가 끼지 않게). 논리삭제된 환자는 잠그지 않습니다(정책).
      const rows = await tx`select 1 from public.patients where organization_id = ${organizationId}::uuid and id = ${patientId}::uuid and deleted_at is null for update`;
      return rows.length === 1;
    },
    async findByRequestKey(organizationId, requestKey) {
      const [row] = await tx<ConsultationRow[]>`
        select ${columns(tx)} from public.consultations c where c.organization_id = ${organizationId}::uuid and c.create_request_key = ${requestKey}::uuid`;
      return row ? toConsultation(row) : null;
    },
    async nextSequence(organizationId, patientId) {
      const [row] = await tx<{ next: number }[]>`
        select coalesce(max(sequence), 0)::int + 1 as next from public.consultations where organization_id = ${organizationId}::uuid and patient_id = ${patientId}::uuid`;
      return row.next;
    },
    async insertConsultation(input) {
      // 같은 기관·같은 요청 키가 이미 있으면(동시 요청) 저장하지 않습니다. 단계는 기본값(INTAKE)이고, 최초 담당자는 접수 때 담당자로 고정합니다(재전송 판정용).
      const rows = await tx<ConsultationRow[]>`
        insert into public.consultations as c (id, organization_id, patient_id, practitioner_id, initial_practitioner_id, sequence, create_request_key)
        values (${input.id}::uuid, ${input.organizationId}::uuid, ${input.patientId}::uuid, ${input.practitionerId}::uuid, ${input.practitionerId}::uuid,
          ${input.sequence}, ${input.createRequestKey}::uuid)
        on conflict (organization_id, create_request_key) where create_request_key is not null do nothing
        returning ${columns(tx)}`;
      return rows.length === 1 ? toConsultation(rows[0]) : null;
    },
    async lockConsultation(organizationId, id) {
      const [row] = await tx<ConsultationRow[]>`
        select ${columns(tx)} from public.consultations c
        where c.organization_id = ${organizationId}::uuid and c.id = ${id}::uuid and c.deleted_at is null
        for update`;
      return row ? toConsultation(row) : null;
    },
    async updateConsultation(id, changes, expectedVersion) {
      const [row] = await tx<ConsultationRow[]>`
        update public.consultations as c set
          practitioner_id = coalesce(${changes.practitionerId ?? null}::uuid, c.practitioner_id),
          status = coalesce(${changes.status ?? null}::text, c.status),
          version = c.version + 1
        where c.id = ${id}::uuid and c.version = ${expectedVersion} and c.deleted_at is null
        returning ${columns(tx)}`;
      return row ? toConsultation(row) : null;
    },
    async lockOpenLink(organizationId, consultationId) {
      const [row] = await tx<LinkRow[]>`
        select ${linkColumns(tx)} from public.questionnaire_links l
        where l.organization_id = ${organizationId}::uuid and l.consultation_id = ${consultationId}::uuid and l.revoked_at is null and l.submitted_at is null
        for update of l`;
      return row ? toLink(row) : null;
    },
    async hasUnexpiredSubmittedLink(organizationId, consultationId) {
      const [row] = await tx<{ submitted: boolean }[]>`
        select exists (select 1 from public.questionnaire_links where organization_id = ${organizationId}::uuid and consultation_id = ${consultationId}::uuid
          and submitted_at is not null and expires_at > clock_timestamp()) as submitted`;
      return row.submitted;
    },
    async lockLink(organizationId, consultationId, linkId) {
      // 열린 링크만 잠글 수 있습니다(서버 역할의 수정 정책이 폐기·제출된 링크를 대상에서 뺌). 폐기·제출된 링크는 이 역할로 바꿀 수 없으므로 잠그지 않고 읽습니다.
      return (await linkById(tx, organizationId, consultationId, linkId, true)) ?? linkById(tx, organizationId, consultationId, linkId, false);
    },
    async matchesCurrentLinkToken(organizationId, consultationId, linkId, tokenHash) {
      const [row] = await tx<{ matches: boolean }[]>`
        select exists (
          select 1 from (
            select id, token_hash, revoked_at, expires_at from public.questionnaire_links
            where organization_id = ${organizationId}::uuid and consultation_id = ${consultationId}::uuid
            order by created_at desc, id desc limit 1
          ) latest
          where id = ${linkId}::uuid and token_hash = ${tokenHash} and revoked_at is null and expires_at > clock_timestamp()
        ) as matches`;
      return row.matches;
    },
    async revokeLink(linkId, input) {
      const [row] = await tx<LinkRow[]>`
        update public.questionnaire_links as l set revoked_at = now(), revoked_by = ${input.revokedBy}::uuid, revoke_reason = ${input.reason}
        where l.id = ${linkId}::uuid and l.revoked_at is null and l.submitted_at is null
        returning ${linkColumns(tx)}`;
      if (!row) throw new Error("잠근 질문지 링크를 폐기하지 못했습니다.");
      return toLink(row);
    },
    async insertLink(input) {
      // 만료 시각은 DB 현재 시각 기준입니다(서버 시계 차이에 영향받지 않음). 열린 링크는 부분 유일 인덱스로 상담마다 하나입니다.
      const [row] = await tx<LinkRow[]>`
        insert into public.questionnaire_links as l (id, organization_id, consultation_id, token_hash, issued_by, expires_at)
        values (${input.id}::uuid, ${input.organizationId}::uuid, ${input.consultationId}::uuid, ${input.tokenHash}, ${input.issuedBy}::uuid,
          ((now() at time zone 'Asia/Seoul') + make_interval(months => ${input.ttlMonths}::int)) at time zone 'Asia/Seoul')
        returning ${linkColumns(tx)}`;
      return toLink(row);
    },
    view(organizationId, id) {
      return viewById(tx, organizationId, id);
    },
    async appendAudit(entry) {
      await tx`
        insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata, request_id)
        values (${entry.organizationId}::uuid, ${entry.actorUserId}::uuid, ${entry.action}, ${entry.entityType}, ${entry.entityId}::uuid,
          ${tx.json(entry.metadata)}, ${entry.requestId.slice(0, 100)})`;
    },
  });

  return { transactionFor, viewQuery, viewById };
}

export function createPostgresConsultationStore(sql: Sql, options: { careAnalysis?: boolean } = {}): ConsultationStore {
  const { transactionFor, viewQuery, viewById } = consultationOperations(options);
  return {
    async queueCounts(organizationId, practitionerId) {
      const rows = await withApiRole(sql, tx => tx<{ queue: WorkQueueKey; count: number }[]>`
        select (${workQueueSql(tx)}) as queue, count(*)::int as count
        from public.consultations c
        ${latestConsultationLink(tx)}
        where c.organization_id = ${organizationId}::uuid and c.deleted_at is null and c.status <> 'FINALIZED'
          and (${practitionerId}::uuid is null or c.practitioner_id = ${practitionerId}::uuid)
        group by 1`);
      const counts: Record<WorkQueueKey, number> = { LINK_NEEDED: 0, AWAITING_QUESTIONNAIRE: 0, READY_FOR_VISIT: 0, IN_VISIT: 0, ANALYSIS_REVIEW: 0 };
      for (const row of rows) counts[row.queue] = row.count;
      return counts;
    },
    async search(filter) {
      const rows = await withApiRole(sql, (tx) => {
        const conditions = [
          tx`c.organization_id = ${filter.organizationId}::uuid`,
          filter.phoneLookupHash !== undefined ? tx`p.phone_lookup_hash = ${filter.phoneLookupHash}` : null,
          filter.patientName !== undefined ? tx`p.name ilike ${`%${escapeLike(filter.patientName)}%`} escape '\\'` : null,
          filter.status === "OPEN" ? tx`c.status <> 'FINALIZED'`
            : filter.status === "CLOSED" ? tx`c.status = 'FINALIZED'`
            : filter.status === "VISIT" || filter.status === "FOOTPRINT" || filter.status === "ANALYSIS" ? tx`progress.stage = ${filter.status}`
            : filter.status ? tx`c.status = ${filter.status}` : null,
          filter.practitionerId !== undefined ? tx`c.practitioner_id = ${filter.practitionerId}::uuid` : null,
          filter.concernType !== undefined ? tx`${filter.concernType} = any(coalesce(
            latest_visit.confirmed_types,
            ${latestPatientTypes(tx)},
            (select array_agg(distinct t.concern_type) from public.consultation_concern_types t
              where t.organization_id = c.organization_id and t.consultation_id = c.id), '{}'::text[]))` : null,
          filter.safety !== undefined ? safetyFilter(tx, filter.safety) : null,
          filter.queue !== undefined ? tx`c.status <> 'FINALIZED' and (${workQueueSql(tx)}) = ${filter.queue}` : null,
          // Bind the DB cursor as text: postgres.js Date serialization loses microseconds.
          filter.after ? tx`(c.created_at, c.id) < (${filter.after.createdAt}::text::timestamptz, ${filter.after.id}::uuid)` : null,
        ].filter((item): item is NonNullable<typeof item> => item !== null);
        const where = conditions.reduce((joined, condition) => tx`${joined} and ${condition}`);
        return viewQuery(tx, where, tx`order by c.created_at desc, c.id desc limit ${filter.limit}`, true);
      });
      return rows.map(toView);
    },
    get(organizationId, id) {
      return withApiRole(sql, (tx) => viewById(tx, organizationId, id));
    },
    async listAssignees(organizationId) {
      return withApiRole(sql, (tx) => tx<StaffMemberRecord[]>`
        select id::text as "id", display_name as "displayName", role as "role", status as "status" from public.app_users
        where organization_id = ${organizationId}::uuid and role = 'PRACTITIONER' and status = 'ACTIVE'
        order by display_name, id`);
    },
    transaction(work) {
      return withApiRole(sql, (tx) => work(transactionFor(tx)));
    },
  };
}

type VisitRow = Omit<VisitRecord, "recordedBy" | "recordedAt"> & { recordedById: string; recordedByName: string; recordedAt: Date };
const toVisit = ({ recordedById, recordedByName, recordedAt, ...row }: VisitRow): VisitRecord => ({
  ...row, recordedBy: { id: recordedById, displayName: recordedByName }, recordedAt: recordedAt.toISOString(),
});

/**
 * 직원용 원답·방문 기록(T08). 공개 질문지 store와 분리하며, 조회도 하나의 상담 잠금 트랜잭션에서 조합합니다.
 * 변경은 기존 상담 연산과 같은 직원(ID 순) → 상담 잠금 순서입니다. 원답과 이전 방문 snapshot은 수정하지 않습니다.
 */
export function createPostgresVisitStore(sql: Sql): VisitStore {
  const { transactionFor } = consultationOperations();
  const visitColumns = (tx: Transaction): Fragment => tx`
    v.version as "version", v.completion_state as "completionState", v.confirmed_types as "confirmedTypes", v.fields as "fields",
    v.additional_answers as "additionalAnswers", v.confirmations as "confirmations", v.recorded_by::text as "recordedById",
    (select u.display_name from public.app_users u where u.organization_id = v.organization_id and u.id = v.recorded_by) as "recordedByName",
    v.created_at as "recordedAt"`;
  const visitTransactionFor = (tx: Transaction): VisitTransaction => {
    const { lockStaff, lockConsultation, updateConsultation, view, appendAudit } = transactionFor(tx);
    const readVisit: VisitTransaction["readVisit"] = async (organizationId, consultationId) => {
      const [row] = await tx<VisitRow[]>`
        select ${visitColumns(tx)} from public.visit_records v
        where v.organization_id = ${organizationId}::uuid and v.consultation_id = ${consultationId}::uuid order by v.version desc limit 1`;
      return row ? toVisit(row) : null;
    };
    return {
      lockStaff, lockConsultation, updateConsultation, view, appendAudit,
      async readSubmission(organizationId, consultationId) {
        const [row] = await tx<(Omit<ConsultationSubmission, "submittedAt"> & { submittedAt: Date })[]>`
          select s.id::text as "id", s.definition_version as "definitionVersion", s.answers as "answers", s.submitted_at as "submittedAt",
            ${submissionMedia(tx)} as "mediaIds"
          from public.questionnaire_submissions s
          where s.organization_id = ${organizationId}::uuid and s.consultation_id = ${consultationId}::uuid`;
        return row ? { ...row, submittedAt: row.submittedAt.toISOString() } : null;
      },
      readVisit,
      async insertVisit(input) {
        // 상담 잠금 뒤 같은 트랜잭션의 최신 기록을 읽습니다. 직원 행은 API가 이미 먼저 잠갔으므로 여기서는 추가 잠금을 잡지 않습니다.
        const latest = await readVisit(input.organizationId, input.consultationId);
        const [recorder] = await tx<{ displayName: string; recordedAt: Date }[]>`
          select display_name as "displayName", now() as "recordedAt" from public.app_users
          where organization_id = ${input.organizationId}::uuid and id = ${input.recordedBy}::uuid`;
        if (!recorder) throw new Error("방문 확인 기록자를 찾지 못했습니다.");
        const confirmations: VisitRecord["confirmations"] = {};
        for (const [id, { status, value, reason, note }] of Object.entries(input.payload.confirmations)) {
          const editable = { status, ...(value === undefined ? {} : { value }), reason, note };
          if (status === "UNCONFIRMED") {
            confirmations[id] = editable;
            continue;
          }
          const previous = latest?.confirmations[id];
          const unchanged = previous && sameVisitValue(editable, {
            status: previous.status, ...(previous.value === undefined ? {} : { value: previous.value }), reason: previous.reason, note: previous.note,
          });
          // 다른 방문 항목만 바뀌었을 때 확인자·시각을 새 저장자로 바꾸지 않습니다. 초기 stamp 없는 snapshot은 그 기록자·시각을 유지합니다.
          confirmations[id] = {
            ...editable,
            confirmedBy: unchanged ? previous.confirmedBy ?? latest!.recordedBy : { id: input.recordedBy, displayName: recorder.displayName },
            confirmedAt: unchanged ? previous.confirmedAt ?? latest!.recordedAt : recorder.recordedAt.toISOString(),
          };
        }
        const [row] = await tx<VisitRow[]>`
          insert into public.visit_records as v
            (organization_id, consultation_id, submission_id, definition_version, version, recorded_by,
              completion_state, confirmed_types, fields, additional_answers, confirmations)
          values (${input.organizationId}::uuid, ${input.consultationId}::uuid, ${input.submissionId}::uuid, ${input.definitionVersion},
            ${input.version}, ${input.recordedBy}::uuid, ${input.payload.completionState}, ${input.payload.confirmedTypes}::text[],
            ${tx.json(input.payload.fields as postgres.JSONValue)}, ${tx.json(input.payload.additionalAnswers as postgres.JSONValue)},
            ${tx.json(confirmations as postgres.JSONValue)})
          returning ${visitColumns(tx)}`;
        return toVisit(row);
      },
    };
  };
  return { transaction: (work) => withApiRole(sql, (tx) => work(visitTransactionFor(tx))) };
}

type PublicLinkRow = Omit<PublicQuestionnaireLink, "expiresAt" | "revokedAt" | "submittedAt"> & { expiresAt: Date; revokedAt: Date | null; submittedAt: Date | null };
type SubmissionRow = Omit<QuestionnaireSubmissionRecord, "submittedAt"> & { submittedAt: Date };
const toPublicLink = (row: PublicLinkRow): PublicQuestionnaireLink => ({
  ...row, expiresAt: row.expiresAt.toISOString(), revokedAt: row.revokedAt?.toISOString() ?? null, submittedAt: row.submittedAt?.toISOString() ?? null,
});
const toSubmission = (row: SubmissionRow): QuestionnaireSubmissionRecord => ({ ...row, submittedAt: row.submittedAt.toISOString() });

/**
 * 공개 질문지(T07)의 DB 연산. 모든 쿼리는 withApiRole 안(서버 전용 역할, 트랜잭션)에서 실행하며 판단(상태·재전송·검증)은 @outfoot/api-core가 합니다.
 * 토큰 원문은 받지 않고 해시로만 찾습니다. 만료는 잠금 대기 뒤 DB 벽시계로 판단합니다. 잠금 순서는 상담 → 링크 → 파일(모두 배타)입니다.
 */
export function createPostgresPublicQuestionnaireStore(sql: Sql): PublicQuestionnaireStore {
  const linkColumns = (tx: Transaction): Fragment => tx`
    l.id::text as "linkId", l.organization_id::text as "organizationId", l.consultation_id::text as "consultationId",
    l.expires_at as "expiresAt", (l.expires_at <= clock_timestamp()) as "expired", l.revoked_at as "revokedAt", l.revoke_reason as "revokeReason",
    l.submitted_at as "submittedAt", c.status as "consultationStatus", (c.deleted_at is not null) as "consultationDeleted",
    (o.status = 'ACTIVE') as "organizationActive"`;
  const linkFrom = (tx: Transaction): Fragment => tx`
    from public.questionnaire_links l
    join public.consultations c on c.organization_id = l.organization_id and c.id = l.consultation_id
    join public.organizations o on o.id = l.organization_id`;

  const transactionFor = (tx: Transaction): PublicQuestionnaireTransaction => ({
    async lockConsultation(organizationId, consultationId) {
      // T09: 제출 파일 binding과 업로드 완료도 상담부터 배타 잠금하여 잠금 승격 교착을 막습니다.
      const [row] = await tx<{ patientId: string; sequence: number; status: PublicQuestionnaireLink["consultationStatus"] }[]>`
        select c.patient_id::text as "patientId", c.sequence, c.status from public.consultations c
        where c.organization_id = ${organizationId}::uuid and c.id = ${consultationId}::uuid and c.deleted_at is null
        for update`;
      return row ? { ...row, deleted: false } : null;
    },
    async readLink(linkId) {
      const [row] = await tx<PublicLinkRow[]>`select ${linkColumns(tx)} ${linkFrom(tx)} where l.id = ${linkId}::uuid`;
      return row ? toPublicLink(row) : null;
    },
    async lockOpenLink(linkId) {
      // 폐기·제출된 링크는 서버 역할의 수정 정책(USING)이 잠금 대상에서 빼므로 비어 있으면 열린 링크가 아닙니다(호출자가 다시 읽어 판단).
      const rows = await tx`select 1 from public.questionnaire_links l where l.id = ${linkId}::uuid and l.revoked_at is null and l.submitted_at is null
        and l.expires_at > clock_timestamp() for update of l`;
      return rows.length === 1;
    },
    async findSubmission(consultationId, replay) {
      if (replay) {
        const [row] = await tx<SubmissionRow[]>`
          select s.id::text as "id", r.link_id::text as "linkId", r.submission_key::text as "submissionKey",
            s.definition_version as "definitionVersion", r.submitted_at as "submittedAt"
          from public.questionnaire_submission_requests r join public.questionnaire_submissions s on s.id = r.submission_id
          where s.consultation_id = ${consultationId}::uuid and r.link_id = ${replay.linkId}::uuid and r.submission_key = ${replay.submissionKey}::uuid`;
        return row ? toSubmission(row) : null;
      }
      const [row] = await tx<SubmissionRow[]>`
        select s.id::text as "id", s.link_id::text as "linkId", s.submission_key::text as "submissionKey",
          s.definition_version as "definitionVersion", s.submitted_at as "submittedAt", s.answers as "answers", s.revision, ${submissionMedia(tx, true)} as "mediaIds"
        from public.questionnaire_submissions s where s.consultation_id = ${consultationId}::uuid`;
      return row ? toSubmission(row) : null;
    },
    async findLatestEarlierSubmission(organizationId, patientId, beforeSequence) {
      const [row] = await tx<{ definitionVersion: string; answers: Record<string, unknown> }[]>`
        select s.definition_version as "definitionVersion", s.answers
        from public.consultations c
        join public.questionnaire_submissions s on s.organization_id = c.organization_id and s.consultation_id = c.id
        where c.organization_id = ${organizationId}::uuid and c.patient_id = ${patientId}::uuid
          and c.sequence < ${beforeSequence} and c.deleted_at is null
        order by c.sequence desc limit 1`;
      return row ?? null;
    },
    async insertSubmission(input) {
      const answers = tx.json(input.answers as postgres.JSONValue);
      const [row] = input.expectedRevision === undefined
        ? await tx<{ submittedAt: Date }[]>`
          insert into public.questionnaire_submissions (id, organization_id, consultation_id, link_id, definition_version, submission_key, answers)
          values (${input.id}::uuid, ${input.organizationId}::uuid, ${input.consultationId}::uuid, ${input.linkId}::uuid, ${input.definitionVersion}, ${input.submissionKey}::uuid, ${answers})
          returning submitted_at as "submittedAt"`
        : await tx<{ submittedAt: Date }[]>`
          update public.questionnaire_submissions set answers = ${answers}, revision = revision + 1,
            submitted_at = clock_timestamp(), edit_link_id = ${input.linkId}::uuid
          where id = ${input.id}::uuid and organization_id = ${input.organizationId}::uuid
            and consultation_id = ${input.consultationId}::uuid and revision = ${input.expectedRevision}
          returning submitted_at as "submittedAt"`;
      if (!row) throw new Error("질문지 제출 저장 실패");
      await tx`insert into public.questionnaire_submission_requests (link_id, submission_key, submission_id, submitted_at)
        values (${input.linkId}::uuid, ${input.submissionKey}::uuid, ${input.id}::uuid, ${row.submittedAt})`;
      if (input.expectedRevision !== undefined) {
        await tx`update public.consultations set version = version + 1
          where id = ${input.consultationId}::uuid and organization_id = ${input.organizationId}::uuid`;
      }
      return { id: input.id, linkId: input.linkId, submissionKey: input.submissionKey, definitionVersion: input.definitionVersion, submittedAt: row.submittedAt.toISOString() };
    },
    async validateSubmissionMedia(input) {
      if (input.mediaIds.length > mediaLimits.perQuestionnaire || new Set(input.mediaIds).size !== input.mediaIds.length) return false;
      const rows = await tx<{ id: string }[]>`
        select m.id::text as id from public.media_assets m
        where m.organization_id = ${input.organizationId}::uuid and m.consultation_id = ${input.consultationId}::uuid
          and m.id = any(${[...input.mediaIds]}::uuid[]) and m.source = 'QUESTIONNAIRE'
          and m.state = 'READY' and m.media_type <> 'FOOTPRINT'
          and (
            m.submission_id = ${input.submissionId ?? null}::uuid
            or (m.submission_id is null and m.questionnaire_link_id = ${input.linkId}::uuid
              and not exists (
                select 1 from public.questionnaire_submissions s
                where s.id = ${input.submissionId ?? null}::uuid and s.submitted_at >= m.created_at
              ))
          )
          and exists (
            select 1 from public.questionnaire_links l where l.id = ${input.linkId}::uuid
              and l.organization_id = m.organization_id and l.consultation_id = m.consultation_id
              and l.revoked_at is null and l.expires_at > clock_timestamp()
          )
        order by m.id for update of m`;
      return rows.length === input.mediaIds.length;
    },
    async attachSubmissionMedia(input) {
      const ids = [...input.mediaIds];
      if (ids.length > mediaLimits.perQuestionnaire || new Set(ids).size !== ids.length) throw new Error("질문지 파일 연결 실패");
      if (input.replace) {
        await tx`
          select public.detach_questionnaire_media(${input.organizationId}::uuid, ${input.consultationId}::uuid,
            ${input.submissionId}::uuid, ${input.linkId}::uuid, ${ids}::uuid[])`;
      }
      if (ids.length) {
        await tx`
          update public.media_assets set submission_id = ${input.submissionId}::uuid, version = version + 1
          where organization_id = ${input.organizationId}::uuid and consultation_id = ${input.consultationId}::uuid
            and questionnaire_link_id = ${input.linkId}::uuid and source = 'QUESTIONNAIRE' and state = 'READY' and submission_id is null
            and id = any(${ids}::uuid[])`;
      }
      const rows = await tx<{ id: string }[]>`
        select id::text as id from public.media_assets where organization_id = ${input.organizationId}::uuid
          and consultation_id = ${input.consultationId}::uuid and submission_id = ${input.submissionId}::uuid`;
      if (rows.length !== ids.length || rows.some(row => !ids.includes(row.id))) throw new Error("질문지 파일 연결 실패");
    },
    async markLinkSubmitted(linkId) {
      const [row] = await tx<{ submittedAt: Date }[]>`
        update public.questionnaire_links set submitted_at = now() where id = ${linkId}::uuid and revoked_at is null and submitted_at is null
          and expires_at > clock_timestamp()
        returning submitted_at as "submittedAt"`;
      if (!row) throw new Error("질문지 링크 제출 기록 실패");
      return row.submittedAt.toISOString();
    },
    async readPatientConcernTypes(organizationId, consultationId) {
      const rows = await tx<{ concernType: ConsultationView["patientSelected"][number] }[]>`
        select concern_type as "concernType" from public.consultation_concern_types
        where organization_id = ${organizationId}::uuid and consultation_id = ${consultationId}::uuid and source = 'PATIENT_SELECTED'
        order by concern_type`;
      return rows.map((row) => row.concernType);
    },
    async insertPatientConcernTypes(organizationId, consultationId, concernTypes) {
      for (const concernType of concernTypes) {
        await tx`
          insert into public.consultation_concern_types (organization_id, consultation_id, source, concern_type)
          values (${organizationId}::uuid, ${consultationId}::uuid, 'PATIENT_SELECTED', ${concernType})`;
      }
    },
    async appendSubmissionAudit(entry) {
      await tx`
        insert into public.audit_logs (organization_id, actor_type, action, entity_type, entity_id, metadata, request_id)
        values (${entry.organizationId}::uuid, 'QUESTIONNAIRE_LINK', 'QUESTIONNAIRE_SUBMITTED', 'QUESTIONNAIRE_SUBMISSION', ${entry.submissionId}::uuid,
          ${tx.json(entry.metadata)}, ${entry.requestId.slice(0, 100)})`;
    },
  });

  return {
    async findLinkByTokenHash(tokenHash) {
      const [row] = await withApiRole(sql, (tx) => tx<PublicLinkRow[]>`select ${linkColumns(tx)} ${linkFrom(tx)} where l.token_hash = ${tokenHash}`);
      return row ? toPublicLink(row) : null;
    },
    async transaction(work) {
      return withApiRole(sql, (tx) => work(transactionFor(tx)));
    },
  };
}
