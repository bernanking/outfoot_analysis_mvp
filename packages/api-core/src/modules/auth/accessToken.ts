import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { AccessTokenVerifier } from "../../ports.ts";

// 직원 접근 토큰(JWT) 검증. 비대칭 서명 키의 공개키 집합(JWKS)으로 서명을 확인하고 만료·발급자·대상을 검사합니다.
// jose는 웹 표준 Web Crypto·fetch만 쓰므로 Edge Functions(Deno)와 이후 Node에서 같은 코드로 동작합니다.
// 역할(role)·app_metadata 등 다른 클레임은 읽지 않습니다. 권한은 업무 DB 현재 값으로 판단합니다(staffAuthenticator).

/** 비대칭 서명만 받습니다. 공유 비밀(HS256) 토큰은 서명이 맞아도 거부합니다(키 혼동·레거시 키 사용 방지). */
export const accessTokenAlgorithms = ["ES256", "RS256"] as const;

/** 토큰 문제로 보는 jose 오류. 그 밖의 오류(JWKS 응답 실패·시간 초과·형식 오류, 네트워크 오류)는 검증 불가로 예외를 다시 던집니다. */
const invalidTokenCodes = new Set([
  "ERR_JOSE_ALG_NOT_ALLOWED", "ERR_JOSE_NOT_SUPPORTED", "ERR_JWS_INVALID", "ERR_JWS_SIGNATURE_VERIFICATION_FAILED",
  "ERR_JWT_CLAIM_VALIDATION_FAILED", "ERR_JWT_EXPIRED", "ERR_JWT_INVALID", "ERR_JWKS_NO_MATCHING_KEY", "ERR_JWKS_MULTIPLE_MATCHING_KEYS",
]);

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 정상 토큰보다 훨씬 큰 값은 파싱 전에 거부합니다. */
export const maxAccessTokenLength = 8192;

/** 검증 키를 가져오지 못해 판단할 수 없을 때의 예외. 메시지에 토큰·키 원문을 넣지 않습니다. */
export class AccessTokenVerificationUnavailable extends Error {
  constructor(readonly causeCode: string) {
    super(`접근 토큰 검증 키를 확인하지 못했습니다(${causeCode}).`);
    this.name = "AccessTokenVerificationUnavailable";
  }
}

export interface JwtAccessTokenVerifierOptions {
  /** 공개키 조회. 운영은 remoteJwks(JWKS URL), 테스트는 jose createLocalJWKSet. */
  keys: JWTVerifyGetKey;
  /** 토큰 iss와 정확히 같아야 합니다(예: Supabase `<프로젝트 URL>/auth/v1`). */
  issuer: string;
  /** 토큰 aud. Supabase Auth 로그인 사용자는 "authenticated"입니다. */
  audience: string;
}

export function createJwtAccessTokenVerifier(options: JwtAccessTokenVerifierOptions): AccessTokenVerifier {
  return {
    async verify(token) {
      if (token.length === 0 || token.length > maxAccessTokenLength) return { ok: false, detail: "TOKEN_LENGTH" };
      try {
        const { payload } = await jwtVerify(token, options.keys, {
          issuer: options.issuer,
          audience: options.audience,
          algorithms: [...accessTokenAlgorithms],
          requiredClaims: ["exp", "sub"],
        });
        if (typeof payload.sub !== "string" || !uuidPattern.test(payload.sub)) return { ok: false, detail: "SUBJECT_INVALID" };
        return { ok: true, authUserId: payload.sub.toLowerCase() };
      } catch (error) {
        if (error instanceof errors.JOSEError && invalidTokenCodes.has(error.code)) return { ok: false, detail: error.code };
        throw new AccessTokenVerificationUnavailable(error instanceof errors.JOSEError ? error.code : "FETCH_FAILED");
      }
    },
  };
}

/** 원격 JWKS. 키를 내려받아 캐시하고, 모르는 키 ID가 오면 대기 시간 뒤 다시 받습니다(키 교체 대응). */
export function remoteJwks(url: URL): JWTVerifyGetKey {
  return createRemoteJWKSet(url, { timeoutDuration: 5_000, cooldownDuration: 30_000, cacheMaxAge: 600_000 });
}

/** `Authorization: Bearer <토큰>`에서 토큰만 꺼냅니다. 형식이 다르면 null입니다. */
export function readBearerToken(header: string): string | null {
  const match = /^Bearer[ ]+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*)[ ]*$/i.exec(header);
  return match ? match[1] : null;
}
