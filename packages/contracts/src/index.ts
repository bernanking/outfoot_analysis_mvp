import { z } from "zod";

export const concernTypeSchema = z.enum(["NAIL", "PAIN_INSOLE"]);
export type ConcernType = z.infer<typeof concernTypeSchema>;

export const consultationStatusSchema = z.enum([
  "INTAKE",
  "QUESTIONNAIRE",
  "IN_VISIT",
  "ANALYSIS_REVIEW",
  "FINALIZED",
]);
export type ConsultationStatus = z.infer<typeof consultationStatusSchema>;

// 서버 골격의 상태 확인 응답입니다. 연결 구현이 없는 통합은 NOT_CONNECTED, 구현과 설정이 있는 통합은 CONFIGURED로 표시합니다.
// CONFIGURED는 설정이 갖춰졌다는 뜻일 뿐 매 요청 실제 연결을 점검한 결과가 아닙니다(공개 경로에서 DB·인증 서버를 호출하지 않음).
// AI는 mock 또는 비활성만 허용합니다(O06·O07 전 실제 전송 금지).
export const integrationStateSchema = z.enum(["NOT_CONNECTED", "CONFIGURED"]);
export const aiModeSchema = z.enum(["mock", "disabled"]);
export type AiMode = z.infer<typeof aiModeSchema>;
export const apiRuntimeSchema = z.enum(["supabase-edge", "test"]);
export type ApiRuntime = z.infer<typeof apiRuntimeSchema>;

export const healthResponseSchema = z.object({
  ok: z.literal(true),
  service: z.literal("outfoot-api"),
  runtime: apiRuntimeSchema,
  integrations: z.object({
    database: integrationStateSchema,
    auth: integrationStateSchema,
    storage: integrationStateSchema,
    ai: aiModeSchema,
  }),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

// 오류 응답 형식입니다. message는 사용자에게 보여줄 수 있는 문장만 담고, 개인정보·비밀값·내부 원인은 넣지 않습니다.
// AUTH_INVALID(401): 직원 토큰 없음·형식 오류·서명/만료 검증 실패·업무 사용자 미연결.
// ACCOUNT_DISABLED(403): 토큰은 유효하지만 업무 DB의 사용자 또는 기관이 비활성(생성 미완료 PENDING 포함).
// FORBIDDEN(403): 인증된 직원이지만 그 경로에 필요한 역할이 아님(역할은 업무 DB 현재 값 기준).
// 계정관리(T03 후속, 상세는 docs/10 "관리자 계정관리"):
// VALIDATION_ERROR(400): 요청 본문 형식 오류(fieldErrors에 항목별 안내). VERSION_CONFLICT(409): 다른 변경이 먼저 반영됨.
// LOGIN_ID_TAKEN(409): 같은 로그인 아이디가 이미 있음. ACCOUNT_PROVISIONING_INCOMPLETE(409·502): 생성이 끝나지 않은 예약이 있음(이어서 하기·취소).
// AUTH_ACCOUNT_CONFLICT(409): 인증 서버에 이 시스템이 만들지 않은 같은 계정이 있어 연결·삭제하지 않음.
// SELF_CHANGE_NOT_ALLOWED(409): 본인 계정의 상태·역할·비밀번호 변경 제한(마지막 사용 중 관리자 보호도 이 제한과 트랜잭션 안 요청자 재확인으로 보장).
// INVALID_STATE(409): 현재 상태에서 할 수 없는 작업. PASSWORD_RESET_FAILED(502): 초기화 결과 미확인(다시 초기화).
// AUTH_ADMIN_FAILED(502): 인증 서버 처리 실패(업무 DB 상태는 그대로).
export const apiErrorCodeSchema = z.enum([
  "AUTH_INVALID", "ACCOUNT_DISABLED", "FORBIDDEN",
  "NOT_FOUND", "METHOD_NOT_ALLOWED", "ORIGIN_NOT_ALLOWED", "CONFIG_INVALID", "INTERNAL_ERROR",
  "VALIDATION_ERROR", "VERSION_CONFLICT", "LOGIN_ID_TAKEN", "ACCOUNT_PROVISIONING_INCOMPLETE", "AUTH_ACCOUNT_CONFLICT",
  "SELF_CHANGE_NOT_ALLOWED", "INVALID_STATE", "PASSWORD_RESET_FAILED", "AUTH_ADMIN_FAILED",
]);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;
export const apiErrorResponseSchema = z.object({
  error: z.object({
    code: apiErrorCodeSchema,
    message: z.string().min(1),
    requestId: z.string().min(1),
    /** 입력 항목별 안내(VALIDATION_ERROR). 입력값 원문은 담지 않습니다. */
    fieldErrors: z.record(z.string(), z.string()).optional(),
  }),
});
export type ApiErrorResponse = z.infer<typeof apiErrorResponseSchema>;

// 성공 응답은 { data } 형식입니다(docs/10_API_CONTRACT.md).
export const dataEnvelope = <T extends z.ZodType>(schema: T) => z.object({ data: schema });

// 직원 로그인 아이디와 내부 인증 이메일 매핑(P20 구현 제안, O13 결정 전 · 고객 확정 아님).
// 로그인 화면은 아이디만 받고, 웹이 아래 규칙으로 정규화한 뒤 발송하지 않는 내부 인증 이메일로 바꿔 Supabase Auth에 보냅니다.
// - 정규화: 유니코드 NFKC(전각 영숫자·전각 공백을 반각으로) → 앞뒤 공백 제거 → 소문자.
// - 허용: 3~32자, 영문 소문자·숫자로 시작·끝, 사이에 마침표(.)·밑줄(_)·하이픈(-)을 하나씩만 둘 수 있음(연속 불가). 공백·한글·@ 불가.
//   이메일 로컬 파트로 그대로 쓸 수 있는 문자만 허용해 아이디와 인증 이메일이 1:1로 대응합니다. DB(app_users.login_id)도 같은 규칙을 검사합니다.
// - 매핑: `<아이디>@<인증 이메일 도메인>`. 도메인은 환경 설정이며 메일을 받지 않는 도메인을 씁니다(로컬 기본 staff.outfoot.test, 운영 도메인은 O08·O13).
export const loginIdPattern = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/;
export const loginIdSchema = z.string().min(3).max(32).regex(loginIdPattern);

export function normalizeLoginId(raw: string): string {
  return raw.normalize("NFKC").trim().toLowerCase();
}

const domainLabel = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
export const authEmailDomainSchema = z.string().max(253).regex(new RegExp(`^${domainLabel}(?:\\.${domainLabel})+$`));

/** 정규화된 아이디를 내부 인증 이메일로 바꿉니다. 형식이 맞지 않으면 예외를 던집니다(값은 메시지에 넣지 않음). */
export function loginIdToAuthEmail(loginId: string, domain: string): string {
  if (!loginIdSchema.safeParse(loginId).success) throw new Error("로그인 아이디 형식이 올바르지 않습니다.");
  if (!authEmailDomainSchema.safeParse(domain).success) throw new Error("인증 이메일 도메인 형식이 올바르지 않습니다.");
  return `${loginId}@${domain}`;
}

export const staffRoleSchema = z.enum(["PRACTITIONER", "ADMIN"]);
export type StaffRole = z.infer<typeof staffRoleSchema>;

// GET /me: 요청한 직원 자신과 소속 기관만 담습니다. 역할·상태는 업무 DB 현재 값이며 JWT 클레임이 아닙니다.
// 비활성 사용자·기관은 ACCOUNT_DISABLED 오류로 답하므로 성공 응답의 상태는 항상 ACTIVE입니다.
// 비밀번호 변경 필요 여부는 값만 전달하며, 강제 변경 방식은 O13 결정 전이라 화면에서 강제하지 않습니다.
export const meResponseSchema = z.object({
  user: z.object({
    id: z.uuid(),
    loginId: loginIdSchema,
    displayName: z.string().min(1),
    role: staffRoleSchema,
    status: z.literal("ACTIVE"),
    passwordChangeRequired: z.boolean(),
  }),
  organization: z.object({
    id: z.uuid(),
    name: z.string().min(1),
  }),
});
export type MeResponse = z.infer<typeof meResponseSchema>;

// ---------------------------------------------------------------------------------------------
// 관리자 계정관리(T03 후속 단계). 모든 경로는 관리자 전용이며, 서버가 요청마다 업무 DB에서 요청자의 기관·활성 상태·ADMIN 역할을 확인합니다.
// 요청 본문의 기관 ID·역할이나 JWT 역할 클레임은 권한 근거가 아닙니다(본문에 기관 ID 등 정의하지 않은 항목이 있으면 VALIDATION_ERROR).
// 응답에는 인증 사용자 ID(authUserId) 등 내부 식별자를 담지 않습니다. 임시 비밀번호는 생성·초기화·생성 이어서 하기 응답에 한 번만 담깁니다.

export const adminUserPaths = {
  list: "/admin/users",
  create: "/admin/users",
  user: (userId: string) => `/admin/users/${encodeURIComponent(userId)}`,
  passwordReset: (userId: string) => `/admin/users/${encodeURIComponent(userId)}/password-reset`,
  provisioning: (userId: string) => `/admin/users/${encodeURIComponent(userId)}/provisioning`,
} as const;

/** 계정 상태. PENDING은 생성이 끝나지 않은 예약(로그인 불가)으로 관리자 목록에만 보입니다. */
export const accountStatusSchema = z.enum(["PENDING", "ACTIVE", "INACTIVE"]);
export type AccountStatus = z.infer<typeof accountStatusSchema>;
export const displayNameMaxLength = 40;
export const displayNameSchema = z.string().trim().min(1).max(displayNameMaxLength);
/** 입력한 아이디를 공용 규칙으로 정규화한 뒤 형식을 검사합니다(서버·웹 같은 규칙). */
export const loginIdInputSchema = z.string().max(128).transform(normalizeLoginId).pipe(loginIdSchema);

export const adminUserSchema = z.object({
  id: z.uuid(),
  loginId: loginIdSchema,
  displayName: z.string().min(1),
  role: staffRoleSchema,
  status: accountStatusSchema,
  /** 임시 비밀번호가 발급된 뒤 아직 바꾸지 않았다는 표시입니다. 강제하지 않으며(O13), 본인 변경 기능은 아직 없습니다. */
  passwordChangeRequired: z.boolean(),
  /** 업무 DB 상태와 인증 서버 로그인 차단(ban)을 아직 맞추지 못했다는 표시입니다(같은 상태 변경을 다시 요청해 맞춤). */
  authSyncRequired: z.boolean(),
  version: z.int().positive(),
  createdAt: z.iso.datetime(),
});
export type AdminUser = z.infer<typeof adminUserSchema>;

export const adminUserListResponseSchema = z.object({ users: z.array(adminUserSchema) });
export type AdminUserListResponse = z.infer<typeof adminUserListResponseSchema>;

/** POST /admin/users. 기관은 요청자의 업무 DB 기관이고, 초기 비밀번호는 서버가 만든 임시 비밀번호입니다(관리자가 직접 전달, 메일 없음). */
export const adminUserCreateRequestSchema = z.strictObject({
  loginId: loginIdInputSchema,
  displayName: displayNameSchema,
  role: staffRoleSchema,
});
export type AdminUserCreateRequest = z.input<typeof adminUserCreateRequestSchema>;

/** PATCH /admin/users/:id. 상태 또는 역할 중 하나만 바꿉니다. 이미 같은 값이면 변경 없이 현재 값을 돌려줍니다(재시도 안전). */
export const adminUserUpdateRequestSchema = z.strictObject({
  version: z.int().positive(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  role: staffRoleSchema.optional(),
}).refine((value) => (value.status === undefined) !== (value.role === undefined), { message: "상태 또는 역할 중 하나만 보내야 합니다.", path: ["status"] });
export type AdminUserUpdateRequest = z.input<typeof adminUserUpdateRequestSchema>;

/** POST /admin/users/:id/password-reset. 화면에서 본 버전을 보내 두 번 누름·동시 초기화를 막습니다. */
export const adminPasswordResetRequestSchema = z.strictObject({ version: z.int().positive() });
export type AdminPasswordResetRequest = z.input<typeof adminPasswordResetRequestSchema>;

/**
 * 인증 서버 로그인 차단 동기화 결과(응답의 user는 동기화 때 읽은 현재 상태이며, 그사이 다른 변경이 있었다면 요청값과 다를 수 있음).
 * APPLIED: 현재 업무 DB 상태에 맞춰 차단·해제함. FAILED: 업무 DB 변경은 저장됐지만 인증 서버 반영 여부를 확인하지 못함(요청 전 실패 또는
 * 적용 뒤 응답 유실이라 이미 반영됐을 수도 있음). 이때 user는 이 요청이 저장한 값이라 그사이 다른 변경이 있었다면 과거 값이므로, 클라이언트는
 * 현재 상태로 쓰지 말고 다시 조회해야 함. 업무 API 사용 여부는 업무 DB의 현재 상태가 정하며, 같은 요청으로 다시 맞춤.
 * NOT_REQUIRED: 역할 변경이거나 이미 맞춰져 있음.
 */
export const authSyncResultSchema = z.enum(["APPLIED", "FAILED", "NOT_REQUIRED"]);
export type AuthSyncResult = z.infer<typeof authSyncResultSchema>;
export const adminUserMutationResponseSchema = z.object({ user: adminUserSchema, changed: z.boolean(), authSync: authSyncResultSchema });
export type AdminUserMutationResponse = z.infer<typeof adminUserMutationResponseSchema>;

/** 임시 비밀번호 전달 응답(생성·초기화·생성 이어서 하기). 다시 조회할 수 없으며 서버는 저장·기록하지 않습니다. */
export const temporaryPasswordSchema = z.string().min(10).max(64);
export const adminUserCredentialResponseSchema = z.object({ user: adminUserSchema, temporaryPassword: temporaryPasswordSchema });
export type AdminUserCredentialResponse = z.infer<typeof adminUserCredentialResponseSchema>;

export const adminProvisioningCancelResponseSchema = z.object({ id: z.uuid(), cancelled: z.literal(true) });
export type AdminProvisioningCancelResponse = z.infer<typeof adminProvisioningCancelResponseSchema>;
