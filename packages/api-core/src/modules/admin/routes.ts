import { z } from "zod";
import type { ApiRoute, RouteServices } from "../../app.ts";
import { RouteError } from "../../errors.ts";
import type { AccountAdmin } from "./accounts.ts";

// 관리자 계정관리 경로(T03 후속 단계). 모두 직원 인증 + 업무 DB 현재 역할 ADMIN이 필요합니다(roles: ["ADMIN"]).
// 경로 표 테스트(app.test.ts)가 /admin으로 시작하는 경로가 모두 ADMIN 전용인지와 인증 실패·시술자 요청에서 처리기가 실행되지 않는지 확인합니다.

const adminOnly = ["ADMIN"] as const;

function accountAdmin(services: RouteServices): AccountAdmin {
  if (!services.accountAdmin) throw new RouteError(500, "CONFIG_INVALID", { detail: "계정관리 설정 없음" });
  return services.accountAdmin;
}

/** 경로의 사용자 ID. UUID가 아니면 대상 없음으로 답합니다(인증·권한 검사 뒤). */
function userIdParam(params: Readonly<Record<string, string>>): string {
  const parsed = z.uuid().safeParse(params.userId);
  if (!parsed.success) throw new RouteError(404, "NOT_FOUND", { detail: "target:invalid_id" });
  return parsed.data.toLowerCase();
}

export const adminUserRoutes: readonly ApiRoute[] = [
  {
    name: "admin.users.list", method: "GET", path: "/admin/users", access: "staff", roles: adminOnly,
    handle: async ({ principal, services }) => ({ status: 200, body: { data: await accountAdmin(services).list(principal) } }),
  },
  {
    name: "admin.users.create", method: "POST", path: "/admin/users", access: "staff", roles: adminOnly,
    handle: async ({ principal, services, readJson, requestId, idempotencyKey }) => {
      const admin = accountAdmin(services);
      return { status: 201, body: { data: await admin.create(principal, await readJson(), requestId, idempotencyKey) } };
    },
  },
  {
    name: "admin.users.update", method: "PATCH", path: "/admin/users/:userId", access: "staff", roles: adminOnly,
    handle: async ({ principal, services, params, readJson, requestId, idempotencyKey }) => {
      const admin = accountAdmin(services);
      const userId = userIdParam(params);
      const { logDetail, ...data } = await admin.update(principal, userId, await readJson(), requestId, idempotencyKey);
      return { status: 200, body: { data }, logDetail };
    },
  },
  {
    name: "admin.users.password-reset", method: "POST", path: "/admin/users/:userId/password-reset", access: "staff", roles: adminOnly,
    handle: async ({ principal, services, params, readJson, requestId, idempotencyKey }) => {
      const admin = accountAdmin(services);
      const userId = userIdParam(params);
      return { status: 200, body: { data: await admin.resetPassword(principal, userId, await readJson(), requestId, idempotencyKey) } };
    },
  },
  {
    name: "admin.users.provisioning.complete", method: "POST", path: "/admin/users/:userId/provisioning", access: "staff", roles: adminOnly,
    handle: async ({ principal, services, params, requestId, idempotencyKey }) => {
      const admin = accountAdmin(services);
      return { status: 200, body: { data: await admin.completeProvisioning(principal, userIdParam(params), requestId, idempotencyKey) } };
    },
  },
  {
    name: "admin.users.provisioning.cancel", method: "DELETE", path: "/admin/users/:userId/provisioning", access: "staff", roles: adminOnly,
    handle: async ({ principal, services, params, requestId, idempotencyKey }) => {
      const admin = accountAdmin(services);
      return { status: 200, body: { data: await admin.cancelProvisioning(principal, userIdParam(params), requestId, idempotencyKey) } };
    },
  },
];
