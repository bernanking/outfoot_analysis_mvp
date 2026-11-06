import { adminAttentionSchema, type AdminAttention } from "@outfoot/contracts";
import type { RouteServices } from "../../app.ts";
import { RouteError } from "../../errors.ts";
import type { StaffPrincipal } from "../../ports.ts";

/** 현재 기관의 기존 조회를 조합합니다. 여러 조회를 하나의 시점으로 고정하지는 않습니다. */
export async function summarizeAdminAttention(principal: StaffPrincipal, services: RouteServices): Promise<AdminAttention> {
  if (principal.role !== "ADMIN") throw new RouteError(403, "FORBIDDEN", { detail: "admin_attention:not_admin" });
  const { accountAdmin, consultations } = services;
  if (!accountAdmin || !consultations) throw new RouteError(500, "CONFIG_INVALID", { detail: "admin_attention:not_configured" });

  const { users } = await accountAdmin.list(principal);
  const inactiveAssignees: AdminAttention["inactiveAssignees"] = [];
  // 직원 수만큼의 동시 조회가 몰리지 않도록 순차 실행합니다. 실패는 그대로 전파합니다.
  for (const user of users) {
    if (user.status !== "INACTIVE") continue;
    const { data } = await consultations.search(principal, { assignee: user.id, status: "OPEN", limit: 50 });
    if (data.consultations.length > 0) {
      inactiveAssignees.push({
        userId: user.id, displayName: user.displayName,
        openConsultations: data.consultations.length, atLeast: data.nextCursor !== null,
      });
    }
  }
  return adminAttentionSchema.parse({ authSyncRequired: users.filter(user => user.authSyncRequired).length, inactiveAssignees });
}
