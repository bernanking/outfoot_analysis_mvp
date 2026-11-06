import { z } from "zod";

/** 관리자 확인용 조회 요약. atLeast는 다음 페이지 존재이며 정확한 전체 건수가 아닙니다. */
export const adminAttentionSchema = z.strictObject({
  authSyncRequired: z.int().nonnegative(),
  inactiveAssignees: z.array(z.strictObject({
    userId: z.uuid(),
    displayName: z.string().min(1),
    openConsultations: z.int().min(1).max(50),
    atLeast: z.boolean(),
  })),
});
export type AdminAttention = z.infer<typeof adminAttentionSchema>;
