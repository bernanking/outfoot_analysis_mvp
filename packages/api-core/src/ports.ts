// 플랫폼 연동 경계(타입만 있음). 업무 규칙은 이 타입에만 의존하고 Supabase SDK·Deno·Node 전용 API를 직접 쓰지 않습니다.
// 구현체는 실행환경 진입점(현재 supabase/functions/*)에 두고, 해당 기능 작업 때 필요한 것만 만듭니다.
// AWS 이전 시 같은 타입으로 RDS·S3·Node 구현을 붙입니다(docs/19_PLATFORM_MIGRATION.md).
import type { StaffRole } from "@outfoot/contracts";

/**
 * 요청한 직원. 인증 사용자 ID(authUserId, 예: Supabase auth.users.id)와 업무 사용자 ID(appUserId)를 분리합니다.
 * 역할·기관·활성 상태는 JWT 클레임이 아니라 요청마다 업무 DB의 현재 값으로 채웁니다(T03).
 */
export interface StaffPrincipal {
  authUserId: string;
  appUserId: string;
  organizationId: string;
  organizationName: string;
  role: StaffRole;
  loginId: string;
  displayName: string;
  passwordChangeRequired: boolean;
}

/** 직원 인증 실패. code는 응답 오류코드, reason은 로그용 내부 분류입니다(토큰 원문·사용자 정보 없음). */
export type StaffAuthFailure =
  | { ok: false; code: "AUTH_INVALID"; reason: "MISSING_TOKEN" | "MALFORMED_HEADER" | "INVALID_TOKEN" | "UNMAPPED"; detail?: string }
  | { ok: false; code: "ACCOUNT_DISABLED"; reason: "USER_INACTIVE" | "ORGANIZATION_INACTIVE" };

export type StaffAuthResult = { ok: true; principal: StaffPrincipal } | StaffAuthFailure;

/**
 * 직원 인증. 공개 질문지 토큰은 다루지 않습니다(별도 경로, T07).
 * 토큰 검증 키 조회·DB 조회 자체가 실패하면(인증 서버·DB 장애) 실패 결과가 아니라 예외를 던집니다. 이때 처리기는 500으로 답하고 로그아웃시키지 않습니다.
 */
export interface StaffAuthenticator {
  authenticate(request: Request): Promise<StaffAuthResult>;
}

/** 접근 토큰 서명·만료·발급자·대상 검증. 성공하면 인증 사용자 ID만 돌려주며 역할 클레임은 쓰지 않습니다. */
export type AccessTokenVerification = { ok: true; authUserId: string } | { ok: false; detail: string };

export interface AccessTokenVerifier {
  verify(token: string): Promise<AccessTokenVerification>;
}

/** 업무 DB의 직원·기관 현재 값. 진입점의 DB 구현이 채웁니다. */
export interface StaffRecord {
  appUserId: string;
  authUserId: string;
  organizationId: string;
  organizationName: string;
  organizationStatus: "ACTIVE" | "INACTIVE";
  loginId: string;
  displayName: string;
  role: StaffRole;
  status: "ACTIVE" | "INACTIVE";
  passwordChangeRequired: boolean;
}

/** 인증 사용자 ID로 업무 사용자를 찾습니다. 없으면 null입니다. */
export interface StaffDirectory {
  findByAuthUserId(authUserId: string): Promise<StaffRecord | null>;
}

/**
 * 저장 객체의 기준 데이터. 공개 URL이나 만료되는 서명 URL을 저장하지 않고 저장소·버킷·객체 경로를 저장합니다.
 * provider 값은 이전 시 기존 행을 구분하기 위한 것입니다.
 */
export interface StoredObjectRef {
  provider: "SUPABASE_STORAGE" | "S3";
  bucket: string;
  objectPath: string;
}

/** 비공개 파일 접근. 호출 전에 업무 권한 검사를 끝내야 하며, 발급한 URL은 짧게 만료되고 DB에 저장하지 않습니다. 아직 구현 없음(T09). */
export interface ObjectStorage {
  createReadUrl(ref: StoredObjectRef, expiresInSeconds: number): Promise<{ url: string; expiresAt: string }>;
}
