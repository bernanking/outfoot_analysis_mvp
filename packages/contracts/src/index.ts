import { z } from "zod";
import { mediaLimits } from "./media.ts";
import { workQueueKeySchema } from "./workQueue.ts";
export * from "./workQueue.ts";
export * from "./adminAttention.ts";
export * from './nodeAuth.ts';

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
export const apiRuntimeSchema = z.enum(["supabase-edge", "node", "test"]);
export type ApiRuntime = z.infer<typeof apiRuntimeSchema>;

// Optional live observations preserve the legacy configuration-only health contract.
export const runtimeChecksSchema = z.object({
  database: z.object({
    state: z.enum(["NOT_CONFIGURED", "CONFIG_INVALID", "CONNECTED", "UNAVAILABLE", "TIMEOUT", "PERMISSION_DENIED", "SCHEMA_MISSING", "TARGET_MISMATCH"]),
    checkedAt: z.string().datetime().nullable(),
  }).strict(),
  auth: integrationStateSchema,
  storage: integrationStateSchema,
  businessReady: z.boolean(),
}).strict().refine(v => v.database.state !== "CONNECTED" || v.database.checkedAt !== null)
  .refine(v => !v.businessReady || (v.database.state === "CONNECTED" && v.auth === "CONFIGURED" && v.storage === "CONFIGURED"));
export type RuntimeChecks = z.infer<typeof runtimeChecksSchema>;

export const healthResponseSchema = z.object({
  ok: z.literal(true),
  service: z.literal("outfoot-api"),
  runtime: apiRuntimeSchema,
  runtimeChecks: runtimeChecksSchema.optional(),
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
// 환자(T05, 상세는 docs/10 "환자"): PATIENT_DUPLICATE_CANDIDATES(409): 같은 기관에 같은 전화번호(정규화 기준) 환자가 있어 저장하지 않음.
// duplicateCandidates에 후보(마스킹 정보)를 담고, 사용자가 확인한 후보 ID를 acknowledgedDuplicateIds로 다시 보내야 저장합니다(자동 병합 없음).
// 상담(T06, 상세는 docs/10 "상담 접수·질문지 링크"): SEQUENCE_CONFLICT(409): 화면이 본 다음 회차가 그사이 바뀜(다른 접수가 먼저 저장됨, 저장 안 함).
// REQUEST_KEY_REUSED(409): 같은 접수 요청 키를 다른 환자·담당자로 다시 보냄(저장 안 함). FORBIDDEN(403)은 담당 외 상담 수정에도 씁니다.
// 공개 질문지(T07, 상세는 docs/10 "공개 질문지"): QUESTIONNAIRE_EXPIRED·QUESTIONNAIRE_REVOKED·QUESTIONNAIRE_CLOSED(409): 그 링크로 제출할 수 없음
// (유효 시간 지남·재발급·폐기·상담이 사전질문 단계가 아님), QUESTIONNAIRE_ALREADY_SUBMITTED(409): 다른 제출로 이미 제출됨(같은 제출 키 재전송은 200),
// QUESTIONNAIRE_VERSION_MISMATCH(409): 화면의 질문지 버전이 서버의 현재 버전과 다름(새로 고침 필요, 저장 안 함).
// QUESTIONNAIRE_CONCERN_CONFLICT(409): 제출 전부터 기록된 환자 선택 유형과 이번 답이 달라 저장하지 않음(기존 값은 공개하지 않음).
export const apiErrorCodeSchema = z.enum([
  "AUTH_INVALID", "ACCOUNT_DISABLED", "FORBIDDEN",
  "NOT_FOUND", "METHOD_NOT_ALLOWED", "ORIGIN_NOT_ALLOWED", "CONFIG_INVALID", "INTERNAL_ERROR",
  "VALIDATION_ERROR", "VERSION_CONFLICT", "LOGIN_ID_TAKEN", "ACCOUNT_PROVISIONING_INCOMPLETE", "AUTH_ACCOUNT_CONFLICT",
  "SELF_CHANGE_NOT_ALLOWED", "INCORRECT_PASSWORD", "INVALID_STATE", "PASSWORD_RESET_FAILED", "AUTH_ADMIN_FAILED",
  "PATIENT_DUPLICATE_CANDIDATES",
  "SEQUENCE_CONFLICT", "REQUEST_KEY_REUSED",
  "QUESTIONNAIRE_EXPIRED", "QUESTIONNAIRE_REVOKED", "QUESTIONNAIRE_CLOSED", "QUESTIONNAIRE_ALREADY_SUBMITTED", "QUESTIONNAIRE_VERSION_MISMATCH",
  "QUESTIONNAIRE_CONCERN_CONFLICT", "MEDIA_LIMIT_REACHED", "MEDIA_INVALID_FILE", "MEDIA_UPLOAD_EXPIRED",
]);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;
export const apiErrorResponseSchema = z.object({
  error: z.object({
    code: apiErrorCodeSchema,
    message: z.string().min(1),
    requestId: z.string().min(1),
    /** 입력 항목별 안내(VALIDATION_ERROR). 입력값 원문은 담지 않습니다. */
    fieldErrors: z.record(z.string(), z.string()).optional(),
    /** 중복 후보(PATIENT_DUPLICATE_CANDIDATES). 같은 기관 직원이 볼 수 있는 요약이며 전화번호는 마스킹만 담습니다(최대 patientDuplicateCandidateLimit명). */
    duplicateCandidates: z.array(z.lazy(() => patientSummarySchema)).optional(),
    /** 같은 번호 후보의 전체 수. duplicateCandidates보다 많으면 모두 확인할 수 없어 저장할 수 없습니다(2026-10-05 검토 보완). */
    duplicateCandidateTotal: z.int().min(0).optional(),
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
// 임시 비밀번호 표시값은 Node 웹의 안내에 사용합니다. 변경 전 업무 접근은 기존 권한을 따릅니다.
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
export const adminUserMutationResponseSchema = z.object({ user: adminUserSchema, changed: z.boolean(), authSync: authSyncResultSchema, replayed: z.boolean().optional() });
export type AdminUserMutationResponse = z.infer<typeof adminUserMutationResponseSchema>;

/** 임시 비밀번호 전달 응답(생성·초기화·생성 이어서 하기). 다시 조회할 수 없으며 서버는 저장·기록하지 않습니다. */
export const temporaryPasswordSchema = z.string().min(10).max(64);
export const adminUserCredentialResponseSchema = z.union([
  z.strictObject({ user: adminUserSchema, temporaryPassword: temporaryPasswordSchema }),
  z.strictObject({ user: adminUserSchema, temporaryPassword: z.null(), credentialDelivery: z.literal("NOT_REDELIVERABLE") }),
]);
export type AdminUserCredentialResponse = z.infer<typeof adminUserCredentialResponseSchema>;

export const adminProvisioningCancelResponseSchema = z.object({ id: z.uuid(), cancelled: z.literal(true) });
export type AdminProvisioningCancelResponse = z.infer<typeof adminProvisioningCancelResponseSchema>;

// ---------------------------------------------------------------------------------------------
// 환자(T05). 모든 경로는 직원 전용이며(시술자·관리자, docs/03 권한표), 서버가 요청마다 업무 DB에서 요청자의 기관·활성 상태를 확인합니다.
// 기관은 요청자의 업무 DB 기관이고 요청 본문의 기관 ID는 받지 않습니다(정의하지 않은 항목은 VALIDATION_ERROR).
// 아래 값 규칙은 구현 제안(P31~P33)이며 고객 확정이 아닙니다. 성별 허용값은 O03 확정 전 제안입니다.

export const patientPaths = {
  /** 검색은 검색어(이름·전화번호)가 URL·플랫폼 로그에 남지 않도록 본문으로 보냅니다(POST). */
  search: "/patients/search",
  create: "/patients",
  patient: (patientId: string) => `/patients/${encodeURIComponent(patientId)}`,
  consultations: (patientId: string) => `/patients/${encodeURIComponent(patientId)}/consultations`,
} as const;

// 국내 번호는 기존 숫자열을 유지합니다. 해외 번호는 +와 국가번호를 포함하는 숫자열로 저장합니다.
// 검색·중복 확인도 같은 정규화 규칙을 사용합니다.
const phoneCharacters = /^[0-9+\-().\s]+$/;
const domesticPhone = /^(?:02\d{7,8}|0[13-9]\d{8,9})$/;

/** 전화번호처럼 보이는 입력인지(숫자·+·구분 기호만, 숫자 포함). 검색어를 이름·전화번호로 나눌 때 씁니다. */
export function looksLikePhone(raw: string): boolean {
  const text = raw.normalize("NFKC").trim();
  return text.length > 0 && phoneCharacters.test(text) && /\d/.test(text);
}

/** 정규화한 전화번호 또는 형식이 맞지 않으면 null. 값은 오류 메시지에 넣지 않습니다. */
export function normalizePatientPhone(raw: string): string | null {
  const text = raw.normalize("NFKC").trim();
  if (!phoneCharacters.test(text)) return null;
  let digits = text.replace(/[\s\-().]/g, "");
  if (digits.startsWith("+82")) digits = `0${digits.slice(3).replace(/^0/, "")}`;
  return domesticPhone.test(digits) || /^\+[1-9]\d{6,14}$/.test(digits) ? digits : null;
}

/** 고객 검색용 뒤 네 자리. 전체 번호 입력·저장에는 적용하지 않습니다. */
export function normalizePatientPhoneTail(raw: string): string | null {
  const text = raw.normalize("NFKC").trim();
  return /^\d{4}$/.test(text) ? text : null;
}

function phoneGroups(digits: string): [string, string, string] {
  const head = digits.startsWith("02") ? 2 : 3;
  return [digits.slice(0, head), digits.slice(head, digits.length - 4), digits.slice(-4)];
}

/** 화면 표시 형식(예: 010-1234-5678, 02-123-4567). 정규화한 번호만 넣습니다. */
export function formatPatientPhone(digits: string): string {
  return digits.startsWith("+") ? digits : phoneGroups(digits).join("-");
}

/** 마스킹 표시(예: 010-****-5678). 가운데 자리 수를 드러내지 않도록 항상 별 4개입니다. */
export function maskPatientPhone(digits: string): string {
  if (digits.startsWith("+")) return `+****-${digits.slice(-4)}`;
  const [head, , tail] = phoneGroups(digits);
  return `${head}-****-${tail}`;
}

export const patientNameMaxLength = 50;
/** 이름: 유니코드 NFC → 앞뒤 공백 제거 → 1~50자. */
export const patientNameSchema = z.string().max(200).transform((value) => value.normalize("NFC").trim()).pipe(z.string().min(1).max(patientNameMaxLength));
export const patientPhoneInputSchema = z.string().max(40).transform((value, context) => {
  const normalized = normalizePatientPhone(value);
  if (normalized === null) {
    context.addIssue({ code: "custom", message: "전화번호 형식을 확인해 주세요." });
    return z.NEVER;
  }
  return normalized;
});
/** 성별(O03 전 구현 제안): FEMALE·MALE·UNDISCLOSED(응답 안 함). null은 미입력입니다(응답 안 함과 구분). */
export const patientSexSchema = z.enum(["FEMALE", "MALE", "UNDISCLOSED"]);
export type PatientSex = z.infer<typeof patientSexSchema>;
export const patientBirthYearMin = 1900;
/** 출생연도: 1900년 ~ 올해. 나이는 등록 시점 나이(0~150, DB 범위와 같음). 둘 중 하나만 저장합니다. */
export const patientBirthYearSchema = z.int().min(patientBirthYearMin).refine((year) => year <= new Date().getFullYear(), "올해 이후 출생연도는 받지 않습니다.");
export const patientAgeSchema = z.int().min(0).max(150);
export const finalDecisionSchema = z.enum(["CARE_PLANNED", "NEEDS_MORE_INFO", "REFER_MEDICAL", "ON_HOLD"]);
export type FinalDecision = z.infer<typeof finalDecisionSchema>;

const singleAgeInput = (value: { birthYear?: number | null; ageAtRegistration?: number | null }) => value.birthYear == null || value.ageAtRegistration == null;
const singleAgeIssue = { message: "출생연도와 등록 시 나이 중 하나만 입력합니다.", path: ["ageAtRegistration"] };
/**
 * 같은 번호 후보를 한 번에 보여 주고 확인받을 수 있는 최대 수(구현 제안 P34). 후보 전체가 이보다 많으면 화면에서 모두 확인할 수 없으므로
 * 서버는 확인 목록과 관계없이 저장하지 않습니다(명시적 차단). 보여 주는 후보 수와 저장 허용 판정은 후보 전체 수로 따로 정합니다.
 */
export const patientDuplicateCandidateLimit = 50;
/** 사용자가 중복이 아니라고 확인한 후보 환자 ID. 서버는 후보 전체 중 이 목록에 없는 후보가 하나라도 있으면 저장하지 않습니다. */
export const acknowledgedDuplicateIdsSchema = z.array(z.uuid()).max(patientDuplicateCandidateLimit);

const requiredAddressLine = z.string().trim().min(1).max(160);
const optionalAddressLine = requiredAddressLine.optional();

export const patientAddressSchema = z.discriminatedUnion("residence", [
  z.strictObject({
    residence: z.literal("DOMESTIC"),
    postalCode: z.string().trim().regex(/^\d{5}$/).optional(),
    addressLine1: requiredAddressLine,
    addressLine2: optionalAddressLine,
  }),
  z.strictObject({
    residence: z.literal("OVERSEAS"),
    country: z.string().regex(/^[A-Z]{2}$/).refine((value) => value !== "KR"),
    postalCode: z.string().trim().min(1).max(20).optional(),
    city: requiredAddressLine,
    region: optionalAddressLine,
    addressLine1: requiredAddressLine,
    addressLine2: optionalAddressLine,
  }),
]);
export type PatientAddress = z.infer<typeof patientAddressSchema>;

/** POST /patients. 전화번호는 필수(구현 제안). 같은 번호 환자가 있으면 409 PATIENT_DUPLICATE_CANDIDATES. */
export const patientCreateRequestSchema = z.strictObject({
  name: patientNameSchema,
  phone: patientPhoneInputSchema,
  address: patientAddressSchema.optional(),
  sex: patientSexSchema.nullable().default(null),
  birthYear: patientBirthYearSchema.nullable().default(null),
  ageAtRegistration: patientAgeSchema.nullable().default(null),
  acknowledgedDuplicateIds: acknowledgedDuplicateIdsSchema.default([]),
}).refine(singleAgeInput, singleAgeIssue);
export type PatientCreateRequest = z.input<typeof patientCreateRequestSchema>;

/**
 * PATCH /patients/:id. 화면에서 본 version과 수정할 전체 값을 보냅니다(주소는 생략하면 유지하며, 비울 값은 null).
 * 값이 모두 현재와 같으면 버전과 관계없이 변경 없이 성공합니다(재전송 안전). 다르고 버전이 다르면 409 VERSION_CONFLICT.
 */
export const patientUpdateRequestSchema = z.strictObject({
  version: z.int().positive(),
  name: patientNameSchema,
  phone: patientPhoneInputSchema,
  address: patientAddressSchema.nullable().optional(),
  sex: patientSexSchema.nullable(),
  birthYear: patientBirthYearSchema.nullable(),
  ageAtRegistration: patientAgeSchema.nullable(),
  acknowledgedDuplicateIds: acknowledgedDuplicateIdsSchema.default([]),
}).refine(singleAgeInput, singleAgeIssue);
export type PatientUpdateRequest = z.input<typeof patientUpdateRequestSchema>;

export const patientSearchLimitDefault = 20;
/** POST /patients/search. query가 비면 전체(최근 등록순), 전화번호는 전체 또는 뒤 네 자리 일치, 그 밖은 이름 부분 일치. cursor는 앞 응답의 nextCursor. */
export const patientSearchRequestSchema = z.strictObject({
  query: z.string().max(60).optional(),
  cursor: z.string().min(1).max(200).optional(),
  limit: z.int().min(1).max(50).optional(),
});
export type PatientSearchRequest = z.input<typeof patientSearchRequestSchema>;

/** 목록·후보용 전화번호: 마스킹만. NOT_PROVIDED는 저장된 번호 없음, UNREADABLE은 저장돼 있으나 복호화하지 못함(키 불일치·손상). */
export const patientPhoneSummarySchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("NOT_PROVIDED") }),
  z.object({ status: z.literal("AVAILABLE"), masked: z.string().min(1) }),
  z.object({ status: z.literal("UNREADABLE") }),
]);
/** 상세용 전화번호: 마스킹과 전체 번호(환자 한 명 상세에서만 내보냄). */
export const patientPhoneDetailSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("NOT_PROVIDED") }),
  z.object({ status: z.literal("AVAILABLE"), masked: z.string().min(1), number: z.string().min(1) }),
  z.object({ status: z.literal("UNREADABLE") }),
]);

export const patientSummarySchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  phone: patientPhoneSummarySchema,
  residence: z.enum(["DOMESTIC", "OVERSEAS"]).optional(),
  sex: patientSexSchema.nullable(),
  birthYear: z.int().nullable(),
  ageAtRegistration: z.int().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  /** 삭제되지 않은 상담 기준 최근 접수 시각·회차 수·최근 담당자 이름(없으면 null·0). */
  lastConsultationAt: z.iso.datetime({ offset: true }).nullable(),
  consultationCount: z.int().min(0),
  lastPractitionerName: z.string().nullable(),
});
export type PatientSummary = z.infer<typeof patientSummarySchema>;

export const patientSearchResponseSchema = z.object({
  mode: z.enum(["ALL", "NAME", "PHONE"]),
  patients: z.array(patientSummarySchema),
  nextCursor: z.string().nullable(),
});
export type PatientSearchResponse = z.infer<typeof patientSearchResponseSchema>;

export const patientDetailSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  phone: patientPhoneDetailSchema,
  address: patientAddressSchema.optional(),
  sex: patientSexSchema.nullable(),
  birthYear: z.int().nullable(),
  ageAtRegistration: z.int().nullable(),
  version: z.int().positive(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type PatientDetail = z.infer<typeof patientDetailSchema>;
export const patientResponseSchema = z.object({ patient: patientDetailSchema });
export type PatientResponse = z.infer<typeof patientResponseSchema>;
export const patientMutationResponseSchema = z.object({ patient: patientDetailSchema, changed: z.boolean() });
export type PatientMutationResponse = z.infer<typeof patientMutationResponseSchema>;

/** 환자 원선택과 시술자 확인 유형을 따로 담습니다(원선택을 덮어쓰지 않음). */
export const consultationConcernTypesSchema = z.object({ patientSelected: z.array(concernTypeSchema), practitionerConfirmed: z.array(concernTypeSchema) });

/**
 * 환자 상세의 상담 회차(삭제되지 않은 회차만, 회차 내림차순). 상담 작업 화면(T07~T08)은 아직 연결 전입니다.
 * canEdit(T06): 요청한 직원이 이 상담 입력을 수정할 수 있는지(관리자 또는 담당 시술자, 업무 DB 현재 값 기준 서버 판단). 화면 표시용이며 서버는 쓰기마다 다시 확인합니다.
 */
export const patientConsultationSchema = z.object({
  id: z.uuid(),
  sequence: z.int().positive(),
  status: consultationStatusSchema,
  finalDecision: finalDecisionSchema.nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  practitioner: z.object({ id: z.uuid(), displayName: z.string().min(1) }),
  concernTypes: consultationConcernTypesSchema,
  canEdit: z.boolean(),
  safetyFlagCount: z.int().nonnegative().nullable().optional(),
  unreviewedSafetyFlagCount: z.int().nonnegative().nullable().optional(),
});
export type PatientConsultation = z.infer<typeof patientConsultationSchema>;
/** nextSequence(T06): 이 환자의 다음 상담 회차(삭제된 회차 번호도 다시 쓰지 않음, 구현 제안 P37). 접수 요청의 expectedSequence로 보냅니다. */
export const patientConsultationsResponseSchema = z.object({ consultations: z.array(patientConsultationSchema), nextSequence: z.int().positive() });
export type PatientConsultationsResponse = z.infer<typeof patientConsultationsResponseSchema>;

// ---------------------------------------------------------------------------------------------
// 상담 접수·조회·담당자·질문지 링크(T06). 모든 경로는 직원 전용이며 서버가 요청마다 업무 DB에서 요청자의 기관·활성 상태·역할을 확인합니다.
// 기관은 요청자의 업무 DB 기관이고 요청 본문의 기관 ID·역할은 받지 않습니다(정의하지 않은 항목은 VALIDATION_ERROR).
// 아래 규칙은 구현 제안(P37~P39)이며 고객 확정이 아닙니다. 링크 유효 72시간·제출 1회는 P08 제안값입니다.

export const consultationPaths = {
  /** 목록 검색. 검색어(이름·전화번호)가 URL·플랫폼 로그에 남지 않도록 본문으로 보냅니다(POST). */
  search: "/consultations/search",
  create: (patientId: string) => `/patients/${encodeURIComponent(patientId)}/consultations`,
  consultation: (consultationId: string) => `/consultations/${encodeURIComponent(consultationId)}`,
  /** 담당자로 지정할 수 있는 기관 내 사용 중 시술자 목록. */
  assignees: "/consultation-assignees",
  questionnaireLinks: (consultationId: string) => `/consultations/${encodeURIComponent(consultationId)}/questionnaire-links`,
  questionnaireLinkToken: (consultationId: string, linkId: string) =>
    `/consultations/${encodeURIComponent(consultationId)}/questionnaire-links/${encodeURIComponent(linkId)}/token`,
  revokeQuestionnaireLink: (consultationId: string, linkId: string) =>
    `/consultations/${encodeURIComponent(consultationId)}/questionnaire-links/${encodeURIComponent(linkId)}/revoke`,
} as const;

/** 질문지 링크는 발급 시각부터 한국시간 달력 기준 1개월 동안 유효합니다. */
export const questionnaireLinkTtlMonths = 1;
/** 질문지 토큰: 32바이트 난수의 base64url(패딩 없음) 43자. DB에는 SHA-256 해시만 저장하고 원문은 발급 응답에 한 번만 담습니다(P39). */
export const questionnaireTokenPattern = /^[A-Za-z0-9_-]{43}$/;
export const questionnaireTokenSchema = z.string().regex(questionnaireTokenPattern);
/**
 * 환자에게 전달하는 웹 링크의 경로·조각(P39). 토큰은 URL 조각(#)에 둬 정적 호스팅 요청 기록·Referer로 전송되지 않게 합니다.
 * 기준 주소(출처)는 웹이 현재 출처로 붙입니다(로컬·원격 공통). 공개 질문지 API에는 토큰을 경로·쿼리가 아니라 JSON 본문으로 보냅니다(T07, P40).
 */
export function questionnaireLinkPath(token: string): string {
  if (!questionnaireTokenPattern.test(token)) throw new Error("질문지 토큰 형식이 올바르지 않습니다.");
  return `/q#${token}`;
}

/**
 * 링크 상태. ACTIVE(제출 가능), EXPIRED(유효 시간 지남), REVOKED(재발급·직원 폐기), SUBMITTED(제출 완료, T07).
 * 링크가 한 번도 없으면 상세의 questionnaireLink가 null입니다(미발급).
 */
export const questionnaireLinkStateSchema = z.enum(["ACTIVE", "EXPIRED", "REVOKED", "SUBMITTED"]);
export type QuestionnaireLinkState = z.infer<typeof questionnaireLinkStateSchema>;
export const questionnaireLinkRevokeReasonSchema = z.enum(["REISSUED", "REVOKED_BY_STAFF"]);
export type QuestionnaireLinkRevokeReason = z.infer<typeof questionnaireLinkRevokeReasonSchema>;

/** 상담의 가장 최근 링크 요약. 토큰 원문·해시는 담지 않습니다. */
export const questionnaireLinkSummarySchema = z.object({
  id: z.uuid(),
  state: questionnaireLinkStateSchema,
  issuedAt: z.iso.datetime({ offset: true }),
  expiresAt: z.iso.datetime({ offset: true }),
  revokedAt: z.iso.datetime({ offset: true }).nullable(),
  revokeReason: questionnaireLinkRevokeReasonSchema.nullable(),
  submittedAt: z.iso.datetime({ offset: true }).nullable(),
  issuedBy: z.object({ id: z.uuid(), displayName: z.string().min(1) }),
});
export type QuestionnaireLinkSummary = z.infer<typeof questionnaireLinkSummarySchema>;

/** 담당 시술자. status·role은 업무 DB 현재 값이며, 사용 중지된 담당자의 상담도 자동 재배정하지 않고 그대로 보여 줍니다(P38). */
export const consultationPractitionerSchema = z.object({
  id: z.uuid(),
  displayName: z.string().min(1),
  role: staffRoleSchema,
  status: accountStatusSchema,
});

/**
 * 요청한 직원이 이 상담에서 할 수 있는 일(서버 판단, 화면 표시용). 서버는 쓰기마다 트랜잭션 안에서 다시 확인합니다.
 * canEdit: 상담 입력 수정(관리자 또는 담당 시술자, docs/03). canManageLink: canEdit이고 링크를 발급·폐기할 수 있는 단계(접수·사전질문).
 * canReassign: 담당자 변경(관리자만, 종결 전).
 */
export const consultationPermissionsSchema = z.object({ canEdit: z.boolean(), canManageLink: z.boolean(), canReassign: z.boolean() });
export type ConsultationPermissions = z.infer<typeof consultationPermissionsSchema>;

export const consultationDetailSchema = z.object({
  id: z.uuid(),
  sequence: z.int().positive(),
  status: consultationStatusSchema,
  finalDecision: finalDecisionSchema.nullable(),
  version: z.int().positive(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
  patient: z.object({ id: z.uuid(), name: z.string().min(1), phone: patientPhoneSummarySchema }),
  practitioner: consultationPractitionerSchema,
  concernTypes: consultationConcernTypesSchema,
  /** 가장 최근 링크(없으면 null = 미발급). */
  questionnaireLink: questionnaireLinkSummarySchema.nullable(),
  permissions: consultationPermissionsSchema,
});
export type ConsultationDetail = z.infer<typeof consultationDetailSchema>;
export const consultationResponseSchema = z.object({ consultation: consultationDetailSchema });
export type ConsultationResponse = z.infer<typeof consultationResponseSchema>;

/**
 * POST /patients/:patientId/consultations(상담 접수, P37).
 * - 신규 접수는 시술자만 할 수 있습니다. practitionerId는 생략하거나 본인 ID를 보냅니다.
 * - expectedSequence: 화면이 본 다음 회차(환자 회차 응답의 nextSequence). 그사이 다른 접수가 저장됐으면 409 SEQUENCE_CONFLICT.
 * - requestKey: 이 접수 시도의 키(UUID, 화면이 만듦). 같은 키를 다시 보내면 새로 만들지 않고 처음 만든 상담을 돌려줍니다(응답 유실 뒤 재전송 안전).
 */
export const consultationCreateRequestSchema = z.strictObject({
  practitionerId: z.uuid().optional(),
  expectedSequence: z.int().positive(),
  requestKey: z.uuid(),
});
export type ConsultationCreateRequest = z.input<typeof consultationCreateRequestSchema>;
/** created=false는 같은 requestKey로 이미 만든 상담을 돌려준 경우입니다(새 회차 없음). */
export const consultationCreateResponseSchema = z.object({ consultation: consultationDetailSchema, created: z.boolean() });
export type ConsultationCreateResponse = z.infer<typeof consultationCreateResponseSchema>;

/** PATCH /consultations/:id(담당자 변경, 관리자만, P38). 이미 같은 담당자면 버전과 관계없이 변경 없이 성공합니다. */
export const consultationUpdateRequestSchema = z.strictObject({ version: z.int().positive(), practitionerId: z.uuid() });
export type ConsultationUpdateRequest = z.input<typeof consultationUpdateRequestSchema>;
export const consultationMutationResponseSchema = z.object({ consultation: consultationDetailSchema, changed: z.boolean() });
export type ConsultationMutationResponse = z.infer<typeof consultationMutationResponseSchema>;

/**
 * POST /consultations/:id/questionnaire-links(발급·재발급, P39). expectedOpenLinkId는 화면이 본 "열린 링크"(ACTIVE 또는 EXPIRED, 없으면 null)입니다.
 * 서버의 열린 링크와 다르면 409 VERSION_CONFLICT(다른 직원이 먼저 발급·폐기했거나 이전 요청이 응답을 잃고 발급됨)이며 아무것도 바꾸지 않습니다.
 * 같으면 그 링크를 폐기(REISSUED)하고 새 링크를 한 트랜잭션에서 만듭니다.
 */
export const questionnaireLinkIssueRequestSchema = z.strictObject({ expectedOpenLinkId: z.uuid().nullable() });
export type QuestionnaireLinkIssueRequest = z.input<typeof questionnaireLinkIssueRequestSchema>;
/** 발급 응답. 서버는 토큰 해시만 저장하며 응답은 no-store입니다. */
export const questionnaireLinkIssueResponseSchema = z.object({ consultation: consultationDetailSchema, token: questionnaireTokenSchema });
export type QuestionnaireLinkIssueResponse = z.infer<typeof questionnaireLinkIssueResponseSchema>;
export const questionnaireLinkTokenResponseSchema = z.object({ token: questionnaireTokenSchema.nullable() });
export type QuestionnaireLinkTokenResponse = z.infer<typeof questionnaireLinkTokenResponseSchema>;
/** POST /consultations/:id/questionnaire-links/:linkId/revoke(직원 폐기). 이미 폐기된 링크면 changed=false입니다. 본문은 {}. */
export const questionnaireLinkRevokeRequestSchema = z.strictObject({});
export const questionnaireLinkRevokeResponseSchema = z.object({ consultation: consultationDetailSchema, changed: z.boolean() });
export type QuestionnaireLinkRevokeResponse = z.infer<typeof questionnaireLinkRevokeResponseSchema>;

/** GET /consultation-assignees: 담당자로 지정할 수 있는 기관 내 사용 중 시술자(이름순). */
export const consultationAssigneesResponseSchema = z.object({ assignees: z.array(z.object({ id: z.uuid(), displayName: z.string().min(1) })) });
export type ConsultationAssigneesResponse = z.infer<typeof consultationAssigneesResponseSchema>;

/** 상담현황에 표시하는 업무 단계. 저장 상태와 별도로 최신 방문 기록과 분석 요청을 반영합니다. */
export const consultationProgressStageSchema = z.enum(["INTAKE", "QUESTIONNAIRE", "VISIT", "FOOTPRINT", "ANALYSIS"]);
export type ConsultationProgressStage = z.infer<typeof consultationProgressStageSchema>;
export const consultationStatusFilterSchema = z.union([z.enum(["ALL", "OPEN", "CLOSED"]), consultationProgressStageSchema, consultationStatusSchema]);
export type ConsultationStatusFilter = z.infer<typeof consultationStatusFilterSchema>;
/**
 * POST /consultations/search. query는 고객 이름 일부 또는 전화번호 전체·뒤 네 자리다. queryMode가 NAME이면 이름만 검색한다.
 * assignee: ALL·MINE(요청자 담당)·담당자 ID. 최근 접수순 커서.
 */
export const consultationSearchRequestSchema = z.strictObject({
  queue: workQueueKeySchema.optional(),
  query: z.string().max(60).optional(),
  queryMode: z.literal("NAME").optional(),
  status: consultationStatusFilterSchema.optional(),
  assignee: z.union([z.enum(["ALL", "MINE"]), z.uuid()]).optional(),
  concernType: z.enum(["ALL", "NAIL", "PAIN_INSOLE"]).optional(),
  safety: z.enum(["ALL", "NONE", "UNREVIEWED", "REVIEWED", "UNAVAILABLE"]).optional(),
  cursor: z.string().min(1).max(200).optional(),
  limit: z.int().min(1).max(50).optional(),
});
export type ConsultationSearchRequest = z.input<typeof consultationSearchRequestSchema>;
export const consultationListItemSchema = z.object({
  id: z.uuid(),
  progressStage: consultationProgressStageSchema.optional(),
  sequence: z.int().positive(),
  status: consultationStatusSchema,
  finalDecision: finalDecisionSchema.nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
  patient: z.object({ id: z.uuid(), name: z.string().min(1), phone: patientPhoneSummarySchema }),
  practitioner: consultationPractitionerSchema,
  concernTypes: consultationConcernTypesSchema,
  /** 가장 최근 링크의 상태(없으면 null = 미발급). */
  questionnaireLink: z.object({ state: questionnaireLinkStateSchema, expiresAt: z.iso.datetime({ offset: true }) }).nullable(),
  canEdit: z.boolean(),
  safetyFlagCount: z.int().nonnegative().nullable().optional(),
  unreviewedSafetyFlagCount: z.int().nonnegative().nullable().optional(),
});
export type ConsultationListItem = z.infer<typeof consultationListItemSchema>;
export const consultationSearchResponseSchema = z.object({
  mode: z.enum(["ALL", "NAME", "PHONE"]),
  consultations: z.array(consultationListItemSchema),
  nextCursor: z.string().nullable(),
});
export type ConsultationSearchResponse = z.infer<typeof consultationSearchResponseSchema>;

// ── 공개 질문지(T07, 구현 제안 P40·P41) ─────────────────────────────────────────────
// 환자는 직원 인증 없이 링크의 토큰으로만 접근합니다. 토큰은 경로·쿼리에 넣지 않고 JSON 본문(POST)으로 보내 게이트웨이 경로 기록에 남지 않게 합니다.
// 유효한 링크로 새 회차를 작성할 때는 이전 회차의 문항별 기본값을, 제출한 회차를 수정할 때는 현재 답변과 개정 번호를 반환합니다.

export const publicQuestionnairePaths = {
  /** 링크 상태 확인(작성 시작·다시 열기). */
  open: "/public/questionnaire/open",
  /** 최초 제출 또는 답변 갱신. 같은 링크와 제출 키를 다시 보내면 최초 결과를 반환합니다. */
  submit: "/public/questionnaire/submit",
} as const;

/** 공개 질문지 상태. OPEN(작성·제출 가능), SUBMITTED(제출됨), EXPIRED(유효 시간 지남), REVOKED(재발급·폐기), CLOSED(상담이 더 받지 않음). */
export const publicQuestionnaireStateSchema = z.enum(["OPEN", "SUBMITTED", "EXPIRED", "REVOKED", "CLOSED"]);
export type PublicQuestionnaireState = z.infer<typeof publicQuestionnaireStateSchema>;

export const publicQuestionnaireOpenRequestSchema = z.strictObject({ token: questionnaireTokenSchema });
export type PublicQuestionnaireOpenRequest = z.input<typeof publicQuestionnaireOpenRequestSchema>;
const questionnaireMediaIdsSchema = z.array(z.uuid().transform(id => id.toLowerCase()))
  .max(mediaLimits.perQuestionnaire).refine(ids => new Set(ids).size === ids.length);
const questionnaireAnswersSchema = z.record(z.string(), z.union([z.string(), z.array(z.string()), z.number(), z.boolean()]));
export const publicQuestionnaireOpenResponseSchema = z.object({
  state: publicQuestionnaireStateSchema,
  /** 작성 또는 수정 단계에 사용하는 질문지 정의 버전입니다. */
  definitionVersion: z.string().min(1).max(64).nullable(),
  /** 작성 또는 수정이 가능한 링크의 만료 시각입니다. */
  expiresAt: z.iso.datetime({ offset: true }).nullable(),
  /** 편집 가능한 최근 답변의 제출 시각입니다. */
  submittedAt: z.iso.datetime({ offset: true }).nullable(),
  /** REVOKED일 때 사유(재발급이면 새 링크가 있음). */
  revokeReason: questionnaireLinkRevokeReasonSchema.nullable(),
  /** 이전 회차의 답변에서 가져온 새 질문지의 수정 가능한 기본값입니다. */
  initialAnswers: questionnaireAnswersSchema.optional(),
  /** 유효한 링크에서만 그 상담의 최신 제출을 수정할 수 있습니다. */
  revision: z.object({ version: z.int().positive(), answers: questionnaireAnswersSchema, mediaIds: questionnaireMediaIdsSchema.optional() }).optional(),
}).refine(view => view.initialAnswers === undefined ||
  (view.state === "OPEN" && view.submittedAt === null && view.revision === undefined), { path: ["initialAnswers"] });
export type PublicQuestionnaireOpenResponse = z.infer<typeof publicQuestionnaireOpenResponseSchema>;

/** 제출 본문 최대 크기(장문 답변을 받으므로 다른 경로의 16KB보다 큼). */
export const publicQuestionnaireSubmitMaxBytes = 64 * 1024;
export const publicQuestionnaireSubmitRequestSchema = z.strictObject({
  token: questionnaireTokenSchema,
  /** 화면이 이 제출 시도마다 만든 키. 결과를 모르면 같은 키로 다시 보내 한 번만 저장합니다. */
  submissionKey: z.uuid(),
  expectedSubmissionVersion: z.int().positive().optional(),
  definitionVersion: z.string().min(1).max(64),
  /** 문항 ID → 답. 형식·분기·필수·허용값은 서버가 같은 버전 정의로 다시 검증합니다. */
  answers: z.record(z.string().max(40), z.unknown()),
  mediaIds: questionnaireMediaIdsSchema.default([]),
  // Earlier clients sent an empty mediaIds array when editing answers. Only explicit revisionMediaIds changes attachments.
  revisionMediaIds: questionnaireMediaIdsSchema.optional(),
});
export type PublicQuestionnaireSubmitRequest = z.input<typeof publicQuestionnaireSubmitRequestSchema>;
export const publicQuestionnaireSubmitResponseSchema = z.object({ submittedAt: z.iso.datetime({ offset: true }), created: z.boolean() });
export type PublicQuestionnaireSubmitResponse = z.infer<typeof publicQuestionnaireSubmitResponseSchema>;

// T08 방문 확인 기록. 원답과 별개로 매 저장을 불변 스냅샷으로 추가합니다(P43~P45 구현 제안).
export const visitAnswerValueSchema = z.union([z.string().max(2000), z.array(z.string().max(200)).max(50), z.number().finite(), z.boolean()]);
export const visitAnswersSchema = z.record(z.string().regex(/^[A-Z][A-Z0-9_]{1,39}$/), visitAnswerValueSchema);
export const visitConfirmationSchema = z.strictObject({
  status: z.enum(["UNCONFIRMED", "CONFIRMED"]), value: visitAnswerValueSchema.optional(),
  reason: z.string().trim().max(1000), note: z.string().trim().max(1000),
});
export const visitPayloadSchema = z.strictObject({
  completionState: z.enum(["DRAFT", "COMPLETE"]),
  confirmedTypes: z.array(concernTypeSchema).min(1).max(2).refine((v) => new Set(v).size === v.length),
  fields: visitAnswersSchema,
  additionalAnswers: visitAnswersSchema,
  confirmations: z.record(z.string().regex(/^[A-Z][A-Z0-9_]{1,39}$/), visitConfirmationSchema),
});
export type VisitPayload = z.infer<typeof visitPayloadSchema>;
export const recordedVisitConfirmationSchema = visitConfirmationSchema.extend({
  confirmedBy: z.object({ id: z.uuid(), displayName: z.string().min(1) }).optional(),
  confirmedAt: z.iso.datetime({ offset: true }).optional(),
});
export const visitRecordSchema = visitPayloadSchema.extend({
  confirmations: z.record(z.string(), recordedVisitConfirmationSchema),
  version: z.int().positive(), recordedBy: z.object({ id: z.uuid(), displayName: z.string().min(1) }),
  recordedAt: z.iso.datetime({ offset: true }),
});
export type VisitRecord = z.infer<typeof visitRecordSchema>;
export const consultationSubmissionSchema = z.object({
  id: z.uuid(), definitionVersion: z.string().min(1).max(64), answers: visitAnswersSchema,
  submittedAt: z.iso.datetime({ offset: true }),
  mediaIds: z.array(z.uuid()).max(mediaLimits.perQuestionnaire).optional(),
});
export type ConsultationSubmission = z.infer<typeof consultationSubmissionSchema>;
export const safetyFlagSchema = z.object({
  questionId: z.string(), label: z.string(), values: z.array(z.string()),
  reviewStatus: z.enum(["UNCONFIRMED", "CONFIRMED"]), note: z.string(),
});
export type SafetyFlag = z.infer<typeof safetyFlagSchema>;
export const consultationWorkResponseSchema = z.object({
  consultation: consultationDetailSchema, submission: consultationSubmissionSchema.nullable(), visit: visitRecordSchema.nullable(),
  permissions: z.object({ canSave: z.boolean() }), safetyFlags: z.array(safetyFlagSchema),
});
export type ConsultationWorkResponse = z.infer<typeof consultationWorkResponseSchema>;
export const visitSaveRequestSchema = visitPayloadSchema.extend({ version: z.int().positive() });
export type VisitSaveRequest = z.infer<typeof visitSaveRequestSchema>;
export const visitSaveResponseSchema = z.object({ work: consultationWorkResponseSchema, changed: z.boolean() });
export type VisitSaveResponse = z.infer<typeof visitSaveResponseSchema>;
export const visitSaveMaxBytes = 128 * 1024;
export const consultationWorkPaths = {
  get: (id: string) => `/consultations/${encodeURIComponent(id)}/work`,
  save: (id: string) => `/consultations/${encodeURIComponent(id)}/visit`,
} as const;

export * from "./media.ts";
export * from "./footprints.ts";
export * from "./footprintJobs.ts";
export * from "./ai.ts";

export * from "./finalReports.ts";

export * from "./adminRecords.ts";

export * from './authArchive.ts';

export { mediaTransferRequestSchema, mediaTransferMaxBodyBytes } from "./media.ts";
export * from "./workSteps.ts";
export * from "./careAnalysis.ts";
