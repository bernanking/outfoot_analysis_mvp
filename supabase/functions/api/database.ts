// 업무 DB 연결(실행환경 연동). 함수는 Data API가 아니라 PostgreSQL에 직접 연결합니다(docs/09 "서버 DB 접근 방식").
// - 연결 정보는 Supabase가 자동 주입하는 SUPABASE_DB_URL을 씁니다. 값은 로그·오류 메시지에 남기지 않습니다.
// - 연결 계정(postgres)은 넓은 권한을 가지므로 업무 쿼리는 반드시 withApiRole 안에서 실행합니다. 이 함수는 트랜잭션을 열고
//   `SET LOCAL ROLE outfoot_api`로 바꾼 뒤 쿼리를 실행해, 마이그레이션에서 열어 둔 최소 권한만 쓰게 합니다(트랜잭션이 끝나면 원래 역할).
// - Supabase 권장(서버리스·Edge): 트랜잭션 모드 풀러에서는 준비된 문장을 쓰지 않습니다(prepare: false). 함수 인스턴스당 연결 수는 작게 둡니다.
// AWS 이전 시 같은 postgres 패키지를 Node에서 그대로 쓰고 연결 정보만 바꿉니다.
import postgres from "postgres";
import type { StaffDirectory, StaffRecord } from "@outfoot/api-core";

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
