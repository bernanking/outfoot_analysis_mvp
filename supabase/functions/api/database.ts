// 업무 DB 연결(실행환경 연동). 함수는 Data API가 아니라 PostgreSQL에 직접 연결합니다(docs/09 "서버 DB 접근 방식").
// - 연결 정보는 Supabase가 자동 주입하는 SUPABASE_DB_URL을 씁니다. 값은 로그·오류 메시지에 남기지 않습니다.
// - 연결 계정(postgres)은 넓은 권한을 가지므로 업무 쿼리는 반드시 withApiRole 안에서 실행합니다. 이 함수는 트랜잭션을 열고
//   `SET LOCAL ROLE outfoot_api`로 바꾼 뒤 쿼리를 실행해, 마이그레이션에서 열어 둔 최소 권한만 쓰게 합니다(트랜잭션이 끝나면 원래 역할).
// - Supabase 권장(서버리스·Edge): 트랜잭션 모드 풀러에서는 준비된 문장을 쓰지 않습니다(prepare: false). 함수 인스턴스당 연결 수는 작게 둡니다.
// AWS 이전 시 같은 postgres 패키지를 Node에서 그대로 쓰고 연결 정보만 바꿉니다.
import postgres from "postgres";
import type {
  AccountRecord, AccountStore, AccountTransaction, PatientConsultationRecord, PatientListRow, PatientRecord, PatientStore, PatientTransaction, StaffDirectory,
  StaffRecord,
} from "@outfoot/api-core";

export const apiDatabaseRole = "outfoot_api";

type Sql = postgres.Sql;
type Transaction = postgres.TransactionSql;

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
export function createPostgresAccountStore(sql: Sql): AccountStore {
  const columns = (tx: Transaction) => tx`
    id::text as "id", organization_id::text as "organizationId", auth_user_id::text as "authUserId", login_id as "loginId",
    display_name as "displayName", role as "role", status as "status", password_change_required as "passwordChangeRequired",
    auth_sync_required as "authSyncRequired", version as "version", created_at as "createdAt"`;

  const transactionFor = (tx: Transaction): AccountTransaction => ({
    async lockAccounts(organizationId, ids) {
      // 한 문장에서 ID 순서로 잠급니다(서로를 대상으로 한 동시 요청의 교착 방지). 다른 기관 행은 조건에서 빠집니다.
      const rows = await tx<AccountRow[]>`
        select ${columns(tx)} from public.app_users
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
        returning ${columns(tx)}`;
      return rows.length === 1 ? toAccount(rows[0]) : null;
    },
    async findByLoginId(loginId) {
      const [row] = await tx<AccountRow[]>`select ${columns(tx)} from public.app_users where login_id = ${loginId}`;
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
        returning ${columns(tx)}`;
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

  return {
    async listByOrganization(organizationId) {
      const rows = await withApiRole(sql, (tx) => tx<AccountRow[]>`
        select ${columns(tx)} from public.app_users where organization_id = ${organizationId}::uuid order by created_at, login_id`);
      return rows.map(toAccount);
    },
    transaction(work) {
      return withApiRole(sql, (tx) => work(transactionFor(tx)));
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

/**
 * 환자(T05)의 DB 연산. 모든 쿼리는 withApiRole 안(서버 전용 역할, 트랜잭션)에서 실행하며 판단(권한·중복·버전)은 @outfoot/api-core가 합니다.
 * 열 목록은 마이그레이션 20261005120000_t05_patients.sql에서 outfoot_api에 연 열과 같아야 합니다. 전화번호는 암호문·조회 해시만 다룹니다.
 */
export function createPostgresPatientStore(sql: Sql): PatientStore {
  // 모든 쿼리에서 환자 테이블 별칭은 p입니다.
  const columns = (tx: Transaction) => tx`
    p.id::text as "id", p.organization_id::text as "organizationId", p.name as "name",
    p.phone_encrypted as "phoneEncrypted", p.phone_lookup_hash as "phoneLookupHash", p.sex as "sex",
    p.birth_year as "birthYear", p.age_at_registration as "ageAtRegistration", p.version as "version",
    p.created_at as "createdAt", p.updated_at as "updatedAt"`;
  // 목록·후보 행: 삭제되지 않은 상담 기준 최근 접수 시각·회차 수·최근 담당자 이름과 다음 페이지 기준(등록 시각, 마이크로초 UTC 문자열)
  const listColumns = (tx: Transaction) => tx`
    ${columns(tx)},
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
        select ${columns(tx)} from public.patients p
        where p.organization_id = ${organizationId}::uuid and p.id = ${id}::uuid and p.deleted_at is null
        for update`;
      return row ? toPatient(row) : null;
    },
    async insert(input) {
      const [row] = await tx<PatientRow[]>`
        insert into public.patients as p (id, organization_id, name, phone_encrypted, phone_lookup_hash, sex, birth_year, age_at_registration)
        values (${input.id}::uuid, ${input.organizationId}::uuid, ${input.name}, ${input.phoneEncrypted}, ${input.phoneLookupHash}, ${input.sex},
          ${input.birthYear}, ${input.ageAtRegistration})
        returning ${columns(tx)}`;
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
          version = p.version + 1
        where p.id = ${id}::uuid and p.version = ${expectedVersion} and p.deleted_at is null
        returning ${columns(tx)}`;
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
    async search(filter) {
      const rows = await withApiRole(sql, (tx) => tx<PatientListDbRow[]>`
        select ${listColumns(tx)} from public.patients p ${consultationSummary(tx)}
        where p.organization_id = ${filter.organizationId}::uuid and p.deleted_at is null
          ${filter.phoneLookupHash !== undefined ? tx`and p.phone_lookup_hash = ${filter.phoneLookupHash}` : tx``}
          ${filter.name !== undefined ? tx`and p.name ilike ${`%${escapeLike(filter.name)}%`} escape '\\'` : tx``}
          ${filter.after ? tx`and (p.created_at, p.id) < (${filter.after.createdAt}::timestamptz, ${filter.after.id}::uuid)` : tx``}
        order by p.created_at desc, p.id desc
        limit ${filter.limit}`);
      return rows.map(toPatientListRow);
    },
    async get(organizationId, id) {
      const [row] = await withApiRole(sql, (tx) => tx<PatientRow[]>`
        select ${columns(tx)} from public.patients p where p.organization_id = ${organizationId}::uuid and p.id = ${id}::uuid and p.deleted_at is null`);
      return row ? toPatient(row) : null;
    },
    async listConsultations(organizationId, patientId) {
      return withApiRole(sql, async (tx) => {
        const [patient] = await tx`select 1 from public.patients where organization_id = ${organizationId}::uuid and id = ${patientId}::uuid and deleted_at is null`;
        if (!patient) return null;
        const rows = await tx<(Omit<PatientConsultationRecord, "createdAt"> & { createdAt: Date })[]>`
          select c.id::text as "id", c.sequence as "sequence", c.status as "status", c.final_decision as "finalDecision", c.created_at as "createdAt",
            c.practitioner_id::text as "practitionerId", u.display_name as "practitionerName",
            coalesce((select array_agg(t.concern_type order by t.concern_type) from public.consultation_concern_types t
              where t.organization_id = c.organization_id and t.consultation_id = c.id and t.source = 'PATIENT_SELECTED'), '{}') as "patientSelected",
            coalesce((select array_agg(t.concern_type order by t.concern_type) from public.consultation_concern_types t
              where t.organization_id = c.organization_id and t.consultation_id = c.id and t.source = 'PRACTITIONER_CONFIRMED'), '{}') as "practitionerConfirmed"
          from public.consultations c
          join public.app_users u on u.organization_id = c.organization_id and u.id = c.practitioner_id
          where c.organization_id = ${organizationId}::uuid and c.patient_id = ${patientId}::uuid and c.deleted_at is null
          order by c.sequence desc`;
        return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
      });
    },
    transaction(work) {
      return withApiRole(sql, (tx) => work(transactionFor(tx)));
    },
  };
}
