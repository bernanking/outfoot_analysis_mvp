import { z } from "zod";
import { accountStatusSchema, loginIdSchema, meResponseSchema, staffRoleSchema, type MeResponse } from "@outfoot/contracts";
import type { AccessTokenVerifier, StaffAuthenticator, StaffDirectory, StaffPrincipal, StaffRecord, StaffAuthResult } from "../../ports.ts";
import { readBearerToken } from "./accessToken.ts";

// 직원 인증의 업무 규칙(T03). 토큰 검증 결과의 인증 사용자 ID로 업무 사용자를 찾고,
// 요청마다 업무 DB의 현재 활성 상태·역할·기관을 확인합니다. JWT의 역할 클레임은 쓰지 않습니다.
// - 토큰 없음·형식 오류·검증 실패·업무 사용자 미연결 → AUTH_INVALID(401)
// - 업무 사용자 또는 기관 비활성, 생성이 끝나지 않은 예약(PENDING) → ACCOUNT_DISABLED(403)
// - 검증 키·DB 조회 자체의 실패는 예외로 올려 500으로 답합니다(로그아웃시키지 않음).

// DB 구현이 돌려준 값도 비신뢰 입력으로 한 번 더 확인합니다. 형식이 어긋나면 예외(500)이며 인증 성공으로 처리하지 않습니다.
const staffRecordSchema = z.object({
  appUserId: z.uuid(),
  authUserId: z.uuid(),
  organizationId: z.uuid(),
  organizationName: z.string().min(1),
  organizationStatus: z.enum(["ACTIVE", "INACTIVE"]),
  loginId: loginIdSchema,
  displayName: z.string().min(1),
  role: staffRoleSchema,
  status: accountStatusSchema,
  passwordChangeRequired: z.boolean(),
});

export class StaffRecordInvalid extends Error {
  constructor() {
    super("업무 사용자 조회 결과 형식이 올바르지 않습니다.");
    this.name = "StaffRecordInvalid";
  }
}

export function createStaffAuthenticator(deps: { verifier: AccessTokenVerifier; directory: StaffDirectory }): StaffAuthenticator {
  return {
    async authenticate(request) {
      const header = request.headers.get("authorization");
      if (header === null || header.trim() === "") return { ok: false, code: "AUTH_INVALID", reason: "MISSING_TOKEN" };
      const token = readBearerToken(header);
      if (token === null) return { ok: false, code: "AUTH_INVALID", reason: "MALFORMED_HEADER" };

      const verified = await deps.verifier.verify(token);
      if (!verified.ok) return { ok: false, code: "AUTH_INVALID", reason: "INVALID_TOKEN", detail: verified.detail };

      return authenticateStaffRecord(await deps.directory.findByAuthUserId(verified.authUserId),verified.authUserId);
    },
  };
}

/** GET /me 응답. 요청한 직원 자신과 소속 기관만 담고, 인증 사용자 ID 등 다른 값은 내보내지 않습니다. */
export function toMeResponse(principal: StaffPrincipal): MeResponse {
  return meResponseSchema.parse({
    user: {
      id: principal.appUserId,
      loginId: principal.loginId,
      displayName: principal.displayName,
      role: principal.role,
      status: "ACTIVE",
      passwordChangeRequired: principal.passwordChangeRequired,
    },
    organization: { id: principal.organizationId, name: principal.organizationName },
  });
}

/** Shared current-business checks, after a runtime has verified a token or cookie session. */
export function authenticateStaffRecord(found:StaffRecord|null,authUserId:string):StaffAuthResult {
      if (found === null) return { ok: false, code: "AUTH_INVALID", reason: "UNMAPPED" };
      const parsed = staffRecordSchema.safeParse(found);
      if (!parsed.success || parsed.data.authUserId.toLowerCase() !== authUserId) throw new StaffRecordInvalid();
      const record = parsed.data;

      if (record.status === "PENDING") return { ok: false, code: "ACCOUNT_DISABLED", reason: "USER_PENDING" };
      if (record.status !== "ACTIVE") return { ok: false, code: "ACCOUNT_DISABLED", reason: "USER_INACTIVE" };
      if (record.organizationStatus !== "ACTIVE") return { ok: false, code: "ACCOUNT_DISABLED", reason: "ORGANIZATION_INACTIVE" };

      const principal: StaffPrincipal = {
        authUserId: authUserId,
        appUserId: record.appUserId,
        organizationId: record.organizationId,
        organizationName: record.organizationName,
        role: record.role,
        loginId: record.loginId,
        displayName: record.displayName,
        passwordChangeRequired: record.passwordChangeRequired,
      };
      return { ok: true, principal };
}
