// Supabase Edge Functions(Deno) 진입점입니다. 실행환경 연동(환경변수 읽기, 로그 출력, DB 연결, 토큰 검증 키 주소)은
// 이 폴더에만 두고, 요청 처리와 업무 규칙(직원 인증 판단 포함)은 런타임 중립 패키지 @outfoot/api-core에 둡니다.
// 함수 게이트웨이의 JWT 검사는 끄고(config.toml verify_jwt = false) 직원 인증·공개 질문지 토큰을 api-core 경로별로 검사합니다(T03·T07).
import { createApiHandler, createJwtAccessTokenVerifier, createStaffAuthenticator, remoteJwks, type StaffAuthenticator } from "@outfoot/api-core";
import { createDatabase, createPostgresStaffDirectory } from "./database.ts";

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
    directory: createPostgresStaffDirectory(createDatabase(values.SUPABASE_DB_URL!)),
  });
}

const handler = createApiHandler({
  runtime: "supabase-edge",
  readEnv,
  log,
  staffAuthenticator: buildStaffAuthenticator(),
});

Deno.serve(handler);
