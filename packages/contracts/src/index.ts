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
// ACCOUNT_DISABLED(403): 토큰은 유효하지만 업무 DB의 사용자 또는 기관이 비활성.
// FORBIDDEN(403): 인증된 직원이지만 그 경로에 필요한 역할이 아님(역할은 업무 DB 현재 값 기준).
export const apiErrorCodeSchema = z.enum([
  "AUTH_INVALID", "ACCOUNT_DISABLED", "FORBIDDEN",
  "NOT_FOUND", "METHOD_NOT_ALLOWED", "ORIGIN_NOT_ALLOWED", "CONFIG_INVALID", "INTERNAL_ERROR",
]);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;
export const apiErrorResponseSchema = z.object({
  error: z.object({
    code: apiErrorCodeSchema,
    message: z.string().min(1),
    requestId: z.string().min(1),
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
