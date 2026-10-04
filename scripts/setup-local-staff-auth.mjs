// 로컬 합성 직원(seed)의 Supabase Auth 사용자를 만들거나 갱신하고 app_users.auth_user_id에 연결합니다(T03 1단계, 재실행 가능).
// 실행: LOCAL_STAFF_PASSWORD='<합성 비밀번호>' npm run auth:setup-local   (로컬 Supabase 실행 중, 원격 환경에는 쓰지 않음)
//
// - 대상은 합성 기관(seed, 00000000-0000-4000-8000-000000000001)의 seed 직원 4명뿐입니다(seedStaffIds). 관리자 화면·API로 만든 계정과
//   생성 미완료(PENDING) 예약은 건드리지 않습니다(T03 후속). 실제 계정·환자정보를 다루지 않습니다.
// - 로그인 아이디는 P20 제안 규칙(packages/contracts)으로 내부 인증 이메일 `<아이디>@<도메인>`에 매핑합니다(O13 결정 전, 고객 확정 아님).
//   도메인은 AUTH_EMAIL_DOMAIN(기본 staff.outfoot.test)이며 웹 VITE_AUTH_EMAIL_DOMAIN과 같아야 합니다.
// - 비밀번호는 LOCAL_STAFF_PASSWORD로 받아 모든 합성 직원에게 같은 값을 설정합니다(재실행하면 다시 설정). 로컬 Auth 정책(10자 이상·영문+숫자)을
//   만족해야 하며, 실제로 쓰는 비밀번호를 재사용하지 않습니다. 비밀번호·키·토큰·DB 접속 문자열은 출력하지 않습니다.
// - 비활성 직원(practitioner.choi)도 인증 사용자를 연결합니다. 이 스크립트는 로그인 차단(ban)을 걸지 않습니다(seed는 업무 DB로 비활성).
//   관리자 API의 사용 중지는 ban까지 맞춥니다(T03 후속).
// - 메일을 보내지 않습니다(Admin API, email_confirm). 데이터는 지우지 않으며 바뀌는 것은 인증 사용자와 app_users.auth_user_id·version뿐입니다.
import postgres from "postgres";
import { authEmailDomainSchema, loginIdSchema, loginIdToAuthEmail } from "../packages/contracts/src/index.ts";
import { meetsPasswordPolicy } from "./check-data-api-access.mjs";
import { authAdmin, isMain, readLocalSupabase } from "./local-supabase.mjs";

export const syntheticOrganizationId = "00000000-0000-4000-8000-000000000001";
/** supabase/seed.sql의 합성 직원(시술자 김·이·최, 관리자 박). */
export const seedStaffIds = [
  "00000000-0000-4000-8000-000000000011", "00000000-0000-4000-8000-000000000012",
  "00000000-0000-4000-8000-000000000013", "00000000-0000-4000-8000-000000000014",
];
export const defaultAuthEmailDomain = "staff.outfoot.test";

/**
 * 인증 사용자 처리 계획. byId는 app_users.auth_user_id가 가리키는 인증 사용자(없으면 null), byEmail은 매핑 이메일의 인증 사용자입니다.
 * 결과: CREATE(새로 만들고 연결) | UPDATE(기존 사용자의 비밀번호·이메일 설정) | CONFLICT(자동 처리하지 않음).
 */
export function planAuthUser({ email, byId, byEmail, byEmailLinkedToOther }) {
  if (byEmailLinkedToOther) return { action: "CONFLICT", reason: "매핑 이메일의 인증 사용자가 다른 업무 사용자에 연결됨" };
  if (byId && byEmail && byId.id !== byEmail.id) return { action: "CONFLICT", reason: "연결된 인증 사용자와 매핑 이메일의 인증 사용자가 다름" };
  const target = byId ?? byEmail;
  if (!target) return { action: "CREATE", relink: true };
  return { action: "UPDATE", authUserId: target.id, updateEmail: (target.email ?? "").toLowerCase() !== email, relink: !byId };
}

async function main() {
  const local = readLocalSupabase();
  if (!local.ok) { console.error(`준비 미완료: ${local.reason}`); process.exit(2); }
  const password = process.env.LOCAL_STAFF_PASSWORD ?? "";
  if (!meetsPasswordPolicy(password)) {
    console.error("준비 미완료: LOCAL_STAFF_PASSWORD가 없거나 로컬 Auth 정책(10자 이상, 영문과 숫자 포함)을 만족하지 않습니다.");
    process.exit(2);
  }
  const domain = (process.env.AUTH_EMAIL_DOMAIN ?? defaultAuthEmailDomain).trim().toLowerCase();
  if (!authEmailDomainSchema.safeParse(domain).success) { console.error("준비 미완료: AUTH_EMAIL_DOMAIN 형식이 올바르지 않습니다."); process.exit(2); }

  const admin = authAdmin(local);
  const sql = postgres(local.dbUrl, { max: 1, onnotice: () => undefined });
  let failed = 0;
  try {
    const organization = await sql`select id from public.organizations where id = ${syntheticOrganizationId}`;
    if (organization.length !== 1) { console.error("준비 미완료: 합성 기관(seed)이 없습니다. seed 적용 상태를 확인해 주세요."); process.exit(2); }
    const staff = await sql`
      select id::text, login_id, status, auth_user_id::text
      from public.app_users where organization_id = ${syntheticOrganizationId} and id = any(${seedStaffIds}::uuid[]) order by login_id`;
    for (const user of staff) {
      const label = `${user.login_id}(${user.status === "ACTIVE" ? "활성" : "비활성"})`;
      if (!loginIdSchema.safeParse(user.login_id).success) { console.log(`건너뜀\t${label}\t로그인 아이디 형식 불일치`); failed += 1; continue; }
      const email = loginIdToAuthEmail(user.login_id, domain);
      const byId = user.auth_user_id ? await admin.getUser(user.auth_user_id) : null;
      const [byEmailRow] = await sql`select id::text, email from auth.users where lower(email) = ${email}`;
      const byEmail = byEmailRow ? { id: byEmailRow.id, email: byEmailRow.email } : null;
      const [linkedRow] = byEmail ? await sql`select id from public.app_users where auth_user_id = ${byEmail.id}::uuid and id <> ${user.id}::uuid` : [];
      const plan = planAuthUser({ email, byId, byEmail, byEmailLinkedToOther: Boolean(linkedRow) });
      if (plan.action === "CONFLICT") { console.log(`실패\t${label}\t${plan.reason}`); failed += 1; continue; }

      let authUserId;
      if (plan.action === "CREATE") {
        const created = await admin.createUser({ email, password, email_confirm: true });
        if (!created.ok) { console.log(`실패\t${label}\t인증 사용자 생성 실패(HTTP ${created.status})`); failed += 1; continue; }
        authUserId = created.user.id;
      } else {
        const body = plan.updateEmail ? { email, email_confirm: true, password } : { password };
        const updated = await admin.updateUser(plan.authUserId, body);
        if (!updated.ok) { console.log(`실패\t${label}\t인증 사용자 갱신 실패(HTTP ${updated.status})`); failed += 1; continue; }
        authUserId = plan.authUserId;
      }
      const linked = await sql`
        update public.app_users set auth_user_id = ${authUserId}::uuid, version = version + 1,
          auth_sync_required = auth_sync_required or status = 'INACTIVE' -- 이 스크립트는 ban을 걸지 않으므로 비활성 직원은 동기화 필요로 표시
        where id = ${user.id}::uuid and auth_user_id is distinct from ${authUserId}::uuid`;
      console.log(`완료\t${label}\t인증 사용자 ${plan.action === "CREATE" ? "생성" : "갱신"}\t${linked.count === 1 ? "새로 연결" : "연결 유지"}`);
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
  console.log(failed === 0 ? "결과: 완료(로그인 도메인 " + domain + ")" : `결과: 실패 ${failed}건`);
  process.exit(failed === 0 ? 0 : 1);
}

if (isMain(import.meta.url)) await main();
