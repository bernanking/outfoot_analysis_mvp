import { createAdminRecordsService } from "@outfoot/api-core";
import { createPostgresAdminRecordsStore } from "./adminRecordsDatabase.ts";
import { createFinalReportService } from "@outfoot/api-core";
import { createPostgresFinalReportStore } from "./finalReportDatabase.ts";
import { createAiJobService, createAiInternalAuth, aiWorkerProvider, runAiJob } from "@outfoot/api-core";
import { createPostgresAiInvocationGuard, createPostgresAiJobStore, createPostgresAiWorkerStore } from "./aiDatabase.ts";
import { createFootprintJobService, createFootprintInternalAuth, footprintWorkerProvider, runFootprintJob, type FootprintJobConfig } from "@outfoot/api-core";
import { createPostgresFootprintInvocationGuard, createPostgresFootprintJobStore, createPostgresFootprintWorkerStore } from "./footprintDatabase.ts";
import { createMediaService } from "@outfoot/api-core";
import { createPostgresMediaStore } from "./mediaDatabase.ts";
import { createSupabaseMediaStorage } from "./mediaStorage.ts";
// Supabase Edge Functions(Deno) 진입점입니다. 실행환경 연동(환경변수 읽기, 로그 출력, DB 연결, 토큰 검증 키 주소)은
// 이 폴더에만 두고, 요청 처리와 업무 규칙(직원 인증 판단 포함)은 런타임 중립 패키지 @outfoot/api-core에 둡니다.
// 함수 게이트웨이의 JWT 검사는 끄고(config.toml verify_jwt = false) 직원 인증·공개 질문지 토큰을 api-core 경로별로 검사합니다(T03·T07).
import {
  createAccountAdmin, createApiHandler, createVisitService, createConsultationService, createJwtAccessTokenVerifier, createPatientService, createPublicQuestionnaireService,
  createStaffAuthenticator, createWebCryptoPhoneProtector, parsePhoneKey, remoteJwks, type AccountAdmin, type ConsultationService, type PatientPhoneProtector,
  type PatientService, type PublicQuestionnaireService, type StaffAuthenticator,
} from "@outfoot/api-core";
import { authEmailDomainSchema } from "@outfoot/contracts";
import { createSupabaseAuthAdmin } from "./authAdmin.ts";
import {
  createDatabase, createPostgresAccountStore, createPostgresConsultationStore, createPostgresVisitStore, createPostgresPatientStore, createPostgresPublicQuestionnaireStore,
  createPostgresStaffDirectory,
} from "./database.ts";

const readEnv = (name: string) => Deno.env.get(name);
const log = (entry: unknown) => console.log(JSON.stringify(entry));

const isHttpUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
};
const isPostgresUrl = (value: string) => /^postgres(ql)?:\/\//.test(value);

// DB 연결은 함수 인스턴스마다 하나만 만들고 직원 인증과 계정관리가 함께 씁니다(연결 수 제한).
let database: ReturnType<typeof createDatabase> | undefined;
const sharedDatabase = (url: string) => (database ??= createDatabase(url));

// 직원 인증 설정. SUPABASE_URL·SUPABASE_DB_URL은 Supabase가 자동 주입하고, AUTH_JWT_ISSUER는 함수 비밀값으로 넣습니다
// (로컬 supabase/functions/.env, 원격 supabase secrets). 함수 안에서 보는 SUPABASE_URL(로컬은 내부 주소)과 토큰의 iss(공개 주소)가
// 다를 수 있어 발급자는 따로 받습니다. 누락·형식 오류는 변수 이름만 로그에 남기고, 직원 경로는 CONFIG_INVALID로 답합니다.
function buildStaffAuthenticator(): StaffAuthenticator | undefined {
  const values = { SUPABASE_URL: readEnv("SUPABASE_URL")?.trim(), SUPABASE_DB_URL: readEnv("SUPABASE_DB_URL")?.trim(), AUTH_JWT_ISSUER: readEnv("AUTH_JWT_ISSUER")?.trim() };
  const missing = Object.entries(values).filter(([, value]) => !value).map(([name]) => name);
  const invalid = [
    values.SUPABASE_URL && !isHttpUrl(values.SUPABASE_URL) ? "SUPABASE_URL" : null,
    values.SUPABASE_DB_URL && !isPostgresUrl(values.SUPABASE_DB_URL) ? "SUPABASE_DB_URL" : null,
    values.AUTH_JWT_ISSUER && !isHttpUrl(values.AUTH_JWT_ISSUER) ? "AUTH_JWT_ISSUER" : null,
  ].filter((name): name is string => name !== null);
  if (missing.length > 0 || invalid.length > 0) {
    log({ level: "error", event: "staff_auth_config_invalid", missing, invalid });
    return undefined;
  }
  const jwksUrl = new URL("auth/v1/.well-known/jwks.json", `${values.SUPABASE_URL!.replace(/\/+$/, "")}/`);
  return createStaffAuthenticator({
    verifier: createJwtAccessTokenVerifier({ keys: remoteJwks(jwksUrl), issuer: values.AUTH_JWT_ISSUER!.replace(/\/+$/, ""), audience: "authenticated" }),
    directory: createPostgresStaffDirectory(sharedDatabase(values.SUPABASE_DB_URL!)),
  });
}

// 관리자 계정관리 설정(T03 후속). SUPABASE_SERVICE_ROLE_KEY는 Supabase가 함수에 자동 주입하는 서버 전용 키로, Auth Admin API와 T09 Storage REST 호출에만 쓰고
// 웹·응답·로그에 내보내지 않습니다. AUTH_EMAIL_DOMAIN은 로그인 아이디 → 내부 인증 이메일 도메인(웹 VITE_AUTH_EMAIL_DOMAIN과 같은 값)으로
// 함수 비밀값에 넣습니다. 누락·형식 오류면 변수 이름만 로그에 남기고 계정관리 경로는 인증·권한 검사 뒤 CONFIG_INVALID로 답합니다(/me는 영향 없음).
function buildAccountAdmin(): AccountAdmin | undefined {
  const values = {
    SUPABASE_URL: readEnv("SUPABASE_URL")?.trim(), SUPABASE_DB_URL: readEnv("SUPABASE_DB_URL")?.trim(),
    SUPABASE_SERVICE_ROLE_KEY: readEnv("SUPABASE_SERVICE_ROLE_KEY")?.trim(), AUTH_EMAIL_DOMAIN: readEnv("AUTH_EMAIL_DOMAIN")?.trim().toLowerCase(),
  };
  const missing = Object.entries(values).filter(([, value]) => !value).map(([name]) => name);
  const invalid = [
    values.SUPABASE_URL && !isHttpUrl(values.SUPABASE_URL) ? "SUPABASE_URL" : null,
    values.SUPABASE_DB_URL && !isPostgresUrl(values.SUPABASE_DB_URL) ? "SUPABASE_DB_URL" : null,
    values.AUTH_EMAIL_DOMAIN && !authEmailDomainSchema.safeParse(values.AUTH_EMAIL_DOMAIN).success ? "AUTH_EMAIL_DOMAIN" : null,
  ].filter((name): name is string => name !== null);
  if (missing.length > 0 || invalid.length > 0) {
    log({ level: "error", event: "account_admin_config_invalid", missing, invalid });
    return undefined;
  }
  return createAccountAdmin({
    store: createPostgresAccountStore(sharedDatabase(values.SUPABASE_DB_URL!)),
    authAdmin: createSupabaseAuthAdmin({ supabaseUrl: values.SUPABASE_URL!, serviceRoleKey: values.SUPABASE_SERVICE_ROLE_KEY! }),
    authEmailDomain: values.AUTH_EMAIL_DOMAIN!,
  });
}

// 환자 설정(T05). 전화번호 암호화 키(AES-256-GCM)와 조회 해시 키(HMAC-SHA-256)는 서로 다른 32바이트 값을 base64로 함수 비밀값에 넣습니다
// (로컬 supabase/functions/.env, 원격 supabase secrets). 값은 웹·응답·로그·감사 기록에 내보내지 않습니다.
// 키가 없거나 형식이 틀리거나 같으면 변수 이름만 로그에 남기고 환자·상담 경로는 인증 뒤 CONFIG_INVALID로 답합니다(평문 저장으로 대신하지 않음).
// 상담(T06)도 환자 이름·마스킹 번호를 보여 주고 전화번호로 찾으므로 같은 DB·키 설정을 씁니다.
function buildPatientDeps(): { dbUrl: string; phone: PatientPhoneProtector } | undefined {
  const dbUrl = readEnv("SUPABASE_DB_URL")?.trim();
  const encryptionKey = parsePhoneKey(readEnv("PATIENT_PHONE_ENCRYPTION_KEY"));
  const lookupKey = parsePhoneKey(readEnv("PATIENT_PHONE_LOOKUP_KEY"));
  const missing = [
    !dbUrl ? "SUPABASE_DB_URL" : null,
    !readEnv("PATIENT_PHONE_ENCRYPTION_KEY")?.trim() ? "PATIENT_PHONE_ENCRYPTION_KEY" : null,
    !readEnv("PATIENT_PHONE_LOOKUP_KEY")?.trim() ? "PATIENT_PHONE_LOOKUP_KEY" : null,
  ].filter((name): name is string => name !== null);
  const invalid = [
    dbUrl && !isPostgresUrl(dbUrl) ? "SUPABASE_DB_URL" : null,
    readEnv("PATIENT_PHONE_ENCRYPTION_KEY")?.trim() && !encryptionKey ? "PATIENT_PHONE_ENCRYPTION_KEY" : null,
    readEnv("PATIENT_PHONE_LOOKUP_KEY")?.trim() && !lookupKey ? "PATIENT_PHONE_LOOKUP_KEY" : null,
    encryptionKey && lookupKey && encryptionKey.every((value, index) => value === lookupKey[index]) ? "PATIENT_PHONE_LOOKUP_KEY(암호화 키와 같음)" : null,
  ].filter((name): name is string => name !== null);
  if (missing.length > 0 || invalid.length > 0) {
    log({ level: "error", event: "patient_config_invalid", missing, invalid });
    return undefined;
  }
  return { dbUrl: dbUrl!, phone: createWebCryptoPhoneProtector({ encryptionKey: encryptionKey!, lookupKey: lookupKey! }) };
}

const patientDeps = buildPatientDeps();
const patientService: PatientService | undefined = patientDeps
  ? createPatientService({ store: createPostgresPatientStore(sharedDatabase(patientDeps.dbUrl)), phone: patientDeps.phone })
  : undefined;
const consultationService: ConsultationService | undefined = patientDeps
  ? createConsultationService({ store: createPostgresConsultationStore(sharedDatabase(patientDeps.dbUrl)), phone: patientDeps.phone })
  : undefined;

// 공개 질문지(T07). 환자 정보(전화번호)를 다루지 않으므로 DB 연결만 필요합니다. 없거나 형식이 틀리면 공개 질문지 경로는 CONFIG_INVALID로 답합니다.
function buildPublicQuestionnaireService(): PublicQuestionnaireService | undefined {
  const dbUrl = readEnv("SUPABASE_DB_URL")?.trim();
  if (!dbUrl || !isPostgresUrl(dbUrl)) {
    log({ level: "error", event: "public_questionnaire_config_invalid", missing: dbUrl ? [] : ["SUPABASE_DB_URL"], invalid: dbUrl ? ["SUPABASE_DB_URL"] : [] });
    return undefined;
  }
  return createPublicQuestionnaireService({ store: createPostgresPublicQuestionnaireStore(sharedDatabase(dbUrl)) });
}

// 서명 URL이 요청 로그에 기록되는 환경에서는 파일 기능을 켜지 않습니다. 로컬 wrapper가 Kong 설정을 확인한 실행에만 주입합니다.
function buildMediaService() {
  const dbUrl = readEnv("SUPABASE_DB_URL")?.trim();
  const url = readEnv("SUPABASE_URL")?.trim();
  const key = readEnv("SUPABASE_SERVICE_ROLE_KEY")?.trim();
  const publicUrl = readEnv("MEDIA_PUBLIC_STORAGE_URL")?.trim();
  const loggingSafe = readEnv("MEDIA_SIGNED_URL_LOGGING_SAFE") === "true";
  if (!dbUrl || !isPostgresUrl(dbUrl) || !url || !isHttpUrl(url) || !key || !publicUrl || !isHttpUrl(publicUrl) || !loggingSafe) return undefined;
  const parsed = new URL(publicUrl);
  if (parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== "/storage/v1" || (parsed.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(parsed.hostname))) return undefined;
  return createMediaService({ store: createPostgresMediaStore(sharedDatabase(dbUrl)), storage: createSupabaseMediaStorage({ supabaseUrl: url, publicStorageUrl: publicUrl, serviceRoleKey: key }) });
}

const footprintDbUrl = readEnv("SUPABASE_DB_URL")?.trim();
const footprintEnv = readEnv("APP_ENV");
const footprintConfig: FootprintJobConfig | null = footprintEnv === "local" || footprintEnv === "staging" || footprintEnv === "production"
  ? { appEnv: footprintEnv, mockEnabled: readEnv("FOOTPRINT_MOCK_ENABLED") === "true" } : null;
const footprintDb = footprintDbUrl && isPostgresUrl(footprintDbUrl) && footprintConfig ? sharedDatabase(footprintDbUrl) : null;
const footprintWorker = footprintDb ? createPostgresFootprintWorkerStore(footprintDb) : null;

const aiConfig = footprintConfig ? { appEnv: footprintConfig.appEnv, mockEnabled: readEnv("AI_MOCK_ENABLED") === "true" } : null;
const aiWorker = footprintDb ? createPostgresAiWorkerStore(footprintDb) : null;
const handler = createApiHandler({
  adminRecordsService: footprintDb ? createAdminRecordsService(createPostgresAdminRecordsStore(footprintDb)) : undefined,
  finalReportService: footprintDb && aiConfig ? createFinalReportService(createPostgresFinalReportStore(footprintDb), aiConfig) : undefined,
  aiJobService: footprintDb && aiConfig ? createAiJobService(createPostgresAiJobStore(footprintDb), aiConfig) : undefined,
  authenticateAiInternal: footprintDb ? createAiInternalAuth(readEnv("AI_RUNNER_KEY"), createPostgresAiInvocationGuard(footprintDb)) : undefined,
  runAiJobs: aiWorker && aiConfig ? async () => {
    let processed = 0;
    for (let n = 0; n < 5; n++) {
      const result = await runAiJob({ store: aiWorker, provider: job => aiWorkerProvider(aiConfig, job) });
      if (!result.processed) break;
      processed++;
    }
    return { processed };
  } : undefined,
  footprintJobService: footprintDb && footprintConfig ? createFootprintJobService(createPostgresFootprintJobStore(footprintDb), footprintConfig) : undefined,
  authenticateInternal: footprintDb ? createFootprintInternalAuth(readEnv("FOOTPRINT_RUNNER_KEY"), createPostgresFootprintInvocationGuard(footprintDb)) : undefined,
  runFootprintJobs: footprintWorker && footprintConfig ? async () => {
    let processed = 0;
    for (let n = 0; n < 5; n++) {
      const result = await runFootprintJob({ store: footprintWorker, provider: job => footprintWorkerProvider(footprintConfig, job) });
      if (!result.processed) break;
      processed++;
    }
    return { processed };
  } : undefined,
  runtime: "supabase-edge",
  readEnv,
  log,
  staffAuthenticator: buildStaffAuthenticator(),
  accountAdmin: buildAccountAdmin(),
  patientService,
  consultationService,
  visitService: patientDeps ? createVisitService({ store: createPostgresVisitStore(sharedDatabase(patientDeps.dbUrl)), phone: patientDeps.phone }) : undefined,
  publicQuestionnaireService: buildPublicQuestionnaireService(),
  mediaService: buildMediaService(),
});

Deno.serve(handler);
