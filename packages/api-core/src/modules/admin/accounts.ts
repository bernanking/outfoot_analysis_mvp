import type { z } from "zod";
import {
  adminPasswordResetRequestSchema, adminUserCreateRequestSchema, adminUserSchema, adminUserUpdateRequestSchema, loginIdToAuthEmail,
  type AdminProvisioningCancelResponse, type AdminUser, type AdminUserCredentialResponse, type AdminUserListResponse,
  type AdminUserMutationResponse,
} from "@outfoot/contracts";
import { RouteError } from "../../errors.ts";
import type { AccountRecord, AccountStore, AccountTransaction, AuditEntry, AuthAdmin, AuthAdminUser, StaffPrincipal } from "../../ports.ts";
import { generateTemporaryPassword } from "./temporaryPassword.ts";

// 관리자 계정관리의 업무 규칙(T03 후속 단계). DB 쿼리(AccountStore)와 인증 서버 관리 호출(AuthAdmin)은 진입점 어댑터가 구현합니다.
//
// 권한: 경로 표가 업무 DB 현재 역할로 ADMIN만 들여보내고(요청마다), 변경 작업은 트랜잭션 안에서 요청자 행을 잠근 뒤
// 요청자가 같은 기관의 사용 중 관리자이고 기관이 사용 중인지 다시 확인합니다. 기관은 요청자의 업무 DB 기관이며 요청 본문 값을 쓰지 않습니다.
// 다른 기관 사용자는 잠금·조회 결과에 나오지 않아 NOT_FOUND입니다.
// 본인 계정의 상태·역할·비밀번호는 바꾸지 않습니다(구현 제안). 그래서 변경을 실행하는 요청자 자신이 사용 중 관리자로 남고,
// 서로를 대상으로 한 동시 변경은 잠금으로 차례가 되어 뒤 요청이 재확인에서 거부되므로 기관의 마지막 사용 중 관리자가 없어지지 않습니다.
//
// 업무 DB와 인증 서버는 한 트랜잭션이 아니므로 순서와 실패 시 상태를 다음과 같이 둡니다(docs/13 "계정관리 부분 실패").
// - 생성: PENDING 예약 커밋 → (예약 행 잠금) 인증 사용자 생성(예약한 ID) → ACTIVE + 감사 커밋. 인증 결과 불명이면 PENDING으로 남기고
//   502 ACCOUNT_PROVISIONING_INCOMPLETE. "이어서 하기"는 예약 ID의 인증 사용자를 확인해 있으면 새 임시 비밀번호를 설정, 없으면 만들고 활성화합니다.
//   생성이 email_exists면(Auth는 지정 ID보다 이메일을 먼저 검사해 예약 소유 사용자일 수도 있음) 예약 ID를 다시 조회합니다. 이 예약이 만든 사용자면
//   새 임시 비밀번호로 복구, 예약 ID에 사용자가 없으면 다른 사용자가 이메일을 가진 것이므로 그 사용자를 건드리지 않고 예약을 지운 뒤 AUTH_ACCOUNT_CONFLICT,
//   소유를 확인할 수 없거나 조회가 실패하면 PENDING을 유지합니다.
// - 사용 중지·다시 사용: 상태 + 감사 + 동기화 필요 표시를 먼저 커밋(업무 API 차단은 여기서 보장) → 행을 잠그고 현재 상태에 맞춰
//   인증 서버 ban·해제 → 표시 해제. 인증 서버 결과 불명(실패 또는 적용 뒤 응답 유실)은 authSync=FAILED로 숨기지 않고 알리며(반영됐을 수도 있음),
//   같은 요청을 다시 보내면 동기화만 다시 합니다. 응답의 사용자는 동기화 때 읽은 현재 상태라 그사이 다른 변경이 있으면 요청값과 다를 수 있습니다.
// - 역할 변경: 역할 + 감사만(ban·로그아웃 없음). 다음 요청부터 업무 API가 DB 현재 역할로 판단합니다.
// - 비밀번호 초기화: (대상 잠금) 인증 서버 비밀번호 설정 → 변경 필요 표시 + 감사 커밋. 결과 불명이면 502 PASSWORD_RESET_FAILED이며
//   새 비밀번호는 아무에게도 전달되지 않았으므로 다시 초기화합니다.

export class AuthAdminUnavailable extends Error {
  /** detail은 로그용 분류(예: "create:503", "timeout")이며 응답 본문·이메일·비밀번호를 담지 않습니다. */
  constructor(readonly detail: string) {
    super("인증 서버 관리 요청의 결과를 확인하지 못했습니다.");
    this.name = "AuthAdminUnavailable";
  }
}

/** 이 시스템이 만든 인증 사용자임을 표시하는 app_metadata 키(값 = 업무 사용자 ID). 권한 판단에는 쓰지 않습니다. */
export const authAppMetadataKey = "outfoot_app_user_id";

export interface AccountAdminDeps {
  store: AccountStore;
  authAdmin: AuthAdmin;
  /** 로그인 아이디 → 내부 인증 이메일 도메인(P20·P24). */
  authEmailDomain: string;
  generatePassword?: () => string;
  newAuthUserId?: () => string;
}

export interface AccountAdmin {
  list(principal: StaffPrincipal): Promise<AdminUserListResponse>;
  create(principal: StaffPrincipal, body: unknown, requestId: string, idempotencyKey?: string): Promise<AdminUserCredentialResponse>;
  update(principal: StaffPrincipal, userId: string, body: unknown, requestId: string, idempotencyKey?: string): Promise<AdminUserMutationResponse & { logDetail?: string }>;
  resetPassword(principal: StaffPrincipal, userId: string, body: unknown, requestId: string, idempotencyKey?: string): Promise<AdminUserCredentialResponse>;
  completeProvisioning(principal: StaffPrincipal, userId: string, requestId: string, idempotencyKey?: string): Promise<AdminUserCredentialResponse>;
  cancelProvisioning(principal: StaffPrincipal, userId: string, requestId: string, idempotencyKey?: string): Promise<AdminProvisioningCancelResponse>;
}

const fieldMessages: Record<string, string> = {
  loginId: "로그인 아이디는 3~32자 영문 소문자·숫자이며, 사이에 마침표(.)·밑줄(_)·하이픈(-)을 하나씩 쓸 수 있습니다.",
  displayName: "이름을 1~40자로 입력해 주세요.",
  role: "역할을 선택해 주세요.",
  status: "상태 또는 역할 중 하나만 보내야 합니다.",
  version: "화면의 버전 정보가 없습니다. 목록을 새로 고친 뒤 다시 시도해 주세요.",
};

/** 본문 검사. 항목별 안내만 돌려주고 입력값 원문은 담지 않습니다. 정의하지 않은 항목(기관 ID 등)은 받지 않습니다. */
export function parseAccountBody<T extends z.ZodType>(schema: T, body: unknown): z.output<T> {
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;
  const fieldErrors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    if (issue.code === "unrecognized_keys") fieldErrors._unknown = "정의하지 않은 항목은 보낼 수 없습니다(기관·권한은 서버가 정합니다).";
    else {
      const key = typeof issue.path[0] === "string" ? issue.path[0] : "_body";
      fieldErrors[key] = fieldMessages[key] ?? "입력값을 확인해 주세요.";
    }
  }
  throw new RouteError(400, "VALIDATION_ERROR", { fieldErrors, detail: `validation:${Object.keys(fieldErrors).sort().join(",")}` });
}

const notFound = () => new RouteError(404, "NOT_FOUND", { detail: "target:not_found" });
const versionConflict = () => new RouteError(409, "VERSION_CONFLICT");
const invalidState = (detail: string) => new RouteError(409, "INVALID_STATE", { detail });

export function toAdminUser(record: AccountRecord): AdminUser {
  return adminUserSchema.parse({
    id: record.id,
    loginId: record.loginId,
    displayName: record.displayName,
    role: record.role,
    status: record.status,
    passwordChangeRequired: record.passwordChangeRequired,
    authSyncRequired: record.authSyncRequired,
    version: record.version,
    createdAt: record.createdAt,
  });
}

function errorDetail(error: unknown): string {
  if (error instanceof AuthAdminUnavailable) return `auth:${error.detail}`;
  return error instanceof Error ? `error:${error.name}` : "error:unknown";
}

/** 예약 ID의 인증 사용자가 이 예약으로 만든 것인지(이메일·표시 일치) 확인합니다. 아니면 연결·삭제하지 않습니다. */
function ownedByReservation(user: AuthAdminUser, target: AccountRecord, email: string): boolean {
  return user.id === target.authUserId && user.email?.toLowerCase() === email && user.appMetadata[authAppMetadataKey] === target.id;
}

export async function lockForAccountAdmin(tx: AccountTransaction, principal: StaffPrincipal, targetId: string | null) {
    const ids = targetId === null ? [principal.appUserId] : [principal.appUserId, targetId];
    const rows = await tx.lockAccounts(principal.organizationId, ids);
    const actor = rows.find((row) => row.id === principal.appUserId);
    const organizationStatus = await tx.organizationStatus(principal.organizationId);
    if (!actor || actor.status !== "ACTIVE" || organizationStatus !== "ACTIVE") throw new RouteError(403, "ACCOUNT_DISABLED", { detail: "tx:actor_or_organization_inactive" });
    if (actor.role !== "ADMIN") throw new RouteError(403, "FORBIDDEN", { detail: "tx:actor_not_admin" });
    const target = targetId === null ? null : rows.find((row) => row.id === targetId) ?? null;
    return { target };
  }


export function createAccountAdmin(deps: AccountAdminDeps): AccountAdmin {
  const generatePassword = deps.generatePassword ?? generateTemporaryPassword;
  const newAuthUserId = deps.newAuthUserId ?? (() => crypto.randomUUID());
  const emailFor = (loginId: string) => loginIdToAuthEmail(loginId, deps.authEmailDomain);
  const audit = (principal: StaffPrincipal, requestId: string, entry: Pick<AuditEntry, "action" | "entityId" | "metadata">): AuditEntry => ({
    organizationId: principal.organizationId, actorUserId: principal.appUserId, entityType: "APP_USER", requestId, ...entry,
  });

  /** 트랜잭션 안의 권한 재확인. 요청자·대상 행을 잠근 뒤 요청자가 같은 기관의 사용 중 관리자이고 기관이 사용 중인지 봅니다. */

  /**
   * 인증 서버 로그인 차단을 업무 DB 현재 상태에 맞춥니다. 행을 잠근 채 현재 상태를 읽어 반영하므로 사용 중지·다시 사용이 엇갈려도
   * 마지막 동기화가 마지막 상태를 따릅니다. 실패하면 표시(authSyncRequired)를 남기고 FAILED를 돌려줍니다(숨기지 않음).
   * 실패 때 돌려주는 record는 호출자가 앞 트랜잭션에서 저장한 값(fallback)이며 최신 상태를 다시 읽지 않으므로, 그사이 다른 관리자의
   * 변경이 있었다면 과거 값입니다(계약 authSyncResultSchema 참고, 웹은 FAILED 뒤 목록을 다시 읽어 안내).
   */
  async function syncAuthBan(organizationId: string, fallback: AccountRecord): Promise<{ record: AccountRecord; authSync: "APPLIED" | "FAILED"; detail?: string }> {
    try {
      const record = await deps.store.transaction(async (tx) => {
        const [target] = await tx.lockAccounts(organizationId, [fallback.id]);
        if (!target) throw notFound();
        if (!target.authSyncRequired) return target;
        if (target.authUserId !== null) {
          const result = await deps.authAdmin.updateUser(target.authUserId, { banned: target.status !== "ACTIVE" });
          // 인증 사용자가 없으면 로그인할 수 없으므로 사용 중지는 반영된 것으로 봅니다. 다시 사용인데 없으면 연결 이상이라 실패로 남깁니다.
          if (result === "NOT_FOUND" && target.status === "ACTIVE") throw new AuthAdminUnavailable("ban:auth_user_missing");
        }
        return tx.update(target.id, { authSyncRequired: false }, { bumpVersion: false });
      });
      return { record, authSync: "APPLIED" };
    } catch (error) {
      if (error instanceof RouteError) throw error;
      return { record: fallback, authSync: "FAILED", detail: errorDetail(error) };
    }
  }

  /** 예약(PENDING)을 인증 사용자 생성·확인 후 활성화합니다. mode=create는 방금 만든 예약, resume은 이전에 끝나지 않은 예약입니다. */
  async function provision(principal: StaffPrincipal, userId: string, requestId: string, mode: "create" | "resume"): Promise<AdminUserCredentialResponse> {
    let authAttempted = false;
    try {
      const outcome = await deps.store.transaction(async (tx) => {
        const { target } = await lockForAccountAdmin(tx, principal, userId);
        if (!target) throw mode === "create" ? invalidState("provision:reservation_gone") : notFound();
        if (target.status !== "PENDING" || target.authUserId === null) throw invalidState("provision:not_pending");
        const email = emailFor(target.loginId);
        const temporaryPassword = generatePassword();
        authAttempted = true;
        const existing = mode === "resume" ? await deps.authAdmin.getUser(target.authUserId) : null;
        if (existing) {
          if (!ownedByReservation(existing, target, email)) throw new RouteError(409, "AUTH_ACCOUNT_CONFLICT", { detail: "provision:reserved_id_not_owned" });
          if ((await deps.authAdmin.updateUser(target.authUserId, { password: temporaryPassword })) === "NOT_FOUND") throw new AuthAdminUnavailable("provision:auth_user_vanished");
        } else {
          const created = await deps.authAdmin.createUser({ id: target.authUserId, email, password: temporaryPassword, appMetadata: { [authAppMetadataKey]: target.id } });
          if (!created.ok) {
            // 설치된 Auth(v2.197.0)는 지정 ID보다 이메일 중복을 먼저 검사하므로, email_exists만으로 "예약 ID와 다른 사용자"라고 단정하지 않습니다.
            // (예: 이전 생성 요청이 결과 불명 → 이어서 하기의 조회 직후 늦게 완료) 예약 ID를 다시 조회해 판단합니다. 조회 실패는 예외로 되돌려 PENDING을 유지합니다.
            const holder = await deps.authAdmin.getUser(target.authUserId);
            if (holder === null) {
              // 이메일은 예약 ID가 아닌 다른 인증 사용자가 가짐: 그 사용자를 연결·수정·삭제하지 않고 이번 예약만 지웁니다.
              await tx.deletePending(target.id);
              return { conflict: true } as const;
            }
            // 예약 ID의 사용자가 있지만 이 예약이 만든 것임을 확인할 수 없으면 건드리지 않고 PENDING을 유지합니다(되돌림).
            if (!ownedByReservation(holder, target, email)) throw new RouteError(409, "AUTH_ACCOUNT_CONFLICT", { detail: "provision:reserved_id_not_owned" });
            // 이 예약이 만든 사용자(늦은 완료): 새 임시 비밀번호를 설정해 복구합니다.
            if ((await deps.authAdmin.updateUser(target.authUserId, { password: temporaryPassword })) === "NOT_FOUND") throw new AuthAdminUnavailable("provision:auth_user_vanished");
          }
        }
        const record = await tx.update(target.id, { status: "ACTIVE" }, { bumpVersion: true });
        await tx.appendAudit(audit(principal, requestId, { action: "USER_CREATED", entityId: target.id, metadata: { role: target.role, resumed: mode === "resume" } }));
        return { conflict: false, response: { user: toAdminUser(record), temporaryPassword } } as const;
      });
      if (outcome.conflict) throw new RouteError(409, "AUTH_ACCOUNT_CONFLICT", { detail: "provision:email_exists" });
      return outcome.response;
    } catch (error) {
      if (error instanceof RouteError || !authAttempted) throw error;
      // 인증 서버 결과 불명 또는 인증 서버 반영 뒤 DB 커밋 실패: 예약은 PENDING으로 남고, 임시 비밀번호는 누구에게도 전달되지 않았습니다.
      throw new RouteError(502, "ACCOUNT_PROVISIONING_INCOMPLETE", { detail: `provision:${mode}:${errorDetail(error)}` });
    }
  }

  return {
    async list(principal) {
      const records = await deps.store.listByOrganization(principal.organizationId);
      return { users: records.map(toAdminUser) };
    },

    async create(principal, body, requestId) {
      const input = parseAccountBody(adminUserCreateRequestSchema, body);
      emailFor(input.loginId);
      const reservation = await deps.store.transaction(async (tx) => {
        await lockForAccountAdmin(tx, principal, null);
        const inserted = await tx.insertPending({
          organizationId: principal.organizationId, authUserId: newAuthUserId(), loginId: input.loginId, displayName: input.displayName, role: input.role,
        });
        if (inserted) return inserted;
        const existing = await tx.findByLoginId(input.loginId);
        if (existing?.organizationId === principal.organizationId && existing.status === "PENDING") {
          throw new RouteError(409, "ACCOUNT_PROVISIONING_INCOMPLETE", { detail: "create:pending_exists" });
        }
        throw new RouteError(409, "LOGIN_ID_TAKEN");
      });
      return provision(principal, reservation.id, requestId, "create");
    },

    async update(principal, userId, body, requestId) {
      const input = parseAccountBody(adminUserUpdateRequestSchema, body);
      if (userId === principal.appUserId) throw new RouteError(409, "SELF_CHANGE_NOT_ALLOWED");
      const outcome = await deps.store.transaction(async (tx) => {
        const { target } = await lockForAccountAdmin(tx, principal, userId);
        if (!target) throw notFound();
        if (target.status === "PENDING") throw invalidState("update:pending");
        if (input.status !== undefined) {
          // 이미 같은 상태면 변경 없이 현재 값(재시도·응답 유실 뒤 재전송에 안전). 버전은 덮어쓰기를 막기 위한 것이라 바꿀 것이 없으면 보지 않습니다.
          if (target.status === input.status) return { record: target, changed: false };
          if (target.version !== input.version) throw versionConflict();
          const record = await tx.update(target.id, { status: input.status, authSyncRequired: true }, { bumpVersion: true });
          await tx.appendAudit(audit(principal, requestId, {
            action: input.status === "INACTIVE" ? "USER_DEACTIVATED" : "USER_REACTIVATED", entityId: target.id, metadata: { from: target.status, to: input.status },
          }));
          return { record, changed: true };
        }
        const role = input.role!;
        if (target.role === role) return { record: target, changed: false };
        if (target.version !== input.version) throw versionConflict();
        const record = await tx.update(target.id, { role }, { bumpVersion: true });
        await tx.appendAudit(audit(principal, requestId, { action: "USER_ROLE_CHANGED", entityId: target.id, metadata: { from: target.role, to: role } }));
        return { record, changed: true };
      });
      if (input.status === undefined || !outcome.record.authSyncRequired) {
        return { user: toAdminUser(outcome.record), changed: outcome.changed, authSync: "NOT_REQUIRED" };
      }
      const synced = await syncAuthBan(principal.organizationId, outcome.record);
      return { user: toAdminUser(synced.record), changed: outcome.changed, authSync: synced.authSync, logDetail: `authSync:${synced.authSync}${synced.detail ? `:${synced.detail}` : ""}` };
    },

    async resetPassword(principal, userId, body, requestId) {
      const input = parseAccountBody(adminPasswordResetRequestSchema, body);
      if (userId === principal.appUserId) throw new RouteError(409, "SELF_CHANGE_NOT_ALLOWED");
      let authAttempted = false;
      try {
        return await deps.store.transaction(async (tx) => {
          const { target } = await lockForAccountAdmin(tx, principal, userId);
          if (!target) throw notFound();
          if (target.status === "PENDING" || target.authUserId === null) throw invalidState("reset:not_provisioned");
          if (target.version !== input.version) throw versionConflict();
          const temporaryPassword = generatePassword();
          authAttempted = true;
          if ((await deps.authAdmin.updateUser(target.authUserId, { password: temporaryPassword })) === "NOT_FOUND") throw invalidState("reset:auth_user_missing");
          const record = await tx.update(target.id, { passwordChangeRequired: true }, { bumpVersion: true });
          await tx.appendAudit(audit(principal, requestId, { action: "USER_PASSWORD_RESET", entityId: target.id, metadata: {} }));
          return { user: toAdminUser(record), temporaryPassword };
        });
      } catch (error) {
        if (error instanceof RouteError || !authAttempted) throw error;
        throw new RouteError(502, "PASSWORD_RESET_FAILED", { detail: `reset:${errorDetail(error)}` });
      }
    },

    completeProvisioning(principal, userId, requestId) {
      return provision(principal, userId, requestId, "resume");
    },

    async cancelProvisioning(principal, userId, requestId) {
      let authAttempted = false;
      try {
        await deps.store.transaction(async (tx) => {
          const { target } = await lockForAccountAdmin(tx, principal, userId);
          if (!target) throw notFound();
          if (target.status !== "PENDING" || target.authUserId === null) throw invalidState("cancel:not_pending");
          authAttempted = true;
          const existing = await deps.authAdmin.getUser(target.authUserId);
          if (existing) {
            if (!ownedByReservation(existing, target, emailFor(target.loginId))) throw new RouteError(409, "AUTH_ACCOUNT_CONFLICT", { detail: "cancel:reserved_id_not_owned" });
            await deps.authAdmin.deleteUser(target.authUserId);
          }
          if (!(await tx.deletePending(target.id))) throw invalidState("cancel:not_pending");
          await tx.appendAudit(audit(principal, requestId, { action: "USER_PROVISIONING_CANCELLED", entityId: target.id, metadata: { authUserDeleted: existing !== null } }));
        });
        return { id: userId, cancelled: true };
      } catch (error) {
        if (error instanceof RouteError || !authAttempted) throw error;
        // 인증 사용자 삭제 결과 불명 또는 DB 커밋 실패: 예약은 PENDING으로 남아 다시 취소하거나 이어서 할 수 있습니다.
        throw new RouteError(502, "AUTH_ADMIN_FAILED", { detail: `cancel:${errorDetail(error)}` });
      }
    },
  };
}
