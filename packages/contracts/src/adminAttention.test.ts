import { describe, expect, it } from "vitest";
import { adminAttentionSchema } from "./index.ts";

const user = { userId: "00000000-0000-4000-8000-000000000011", displayName: "합성 시술자", openConsultations: 50, atLeast: true };
const valid = { authSyncRequired: 2, inactiveAssignees: [user] };
describe("관리 확인 필요 요약 계약", () => {
  it("빈 결과·정확한 50건·다음 페이지가 있는 50건을 보존한다", () => {
    expect(adminAttentionSchema.parse({ authSyncRequired: 0, inactiveAssignees: [] })).toEqual({ authSyncRequired: 0, inactiveAssignees: [] });
    expect(adminAttentionSchema.parse(valid)).toEqual(valid);
    expect(adminAttentionSchema.parse({ ...valid, inactiveAssignees: [{ ...user, openConsultations: 1 }] }).inactiveAssignees[0].openConsultations).toBe(1);
    expect(adminAttentionSchema.parse({ ...valid, inactiveAssignees: [{ ...user, atLeast: false }] }).inactiveAssignees[0].atLeast).toBe(false);
  });
  it.each([-1, 0.5, "1", null, undefined, Number.NaN])("잘못된 동기화 필요 건수 %s를 거부한다", value => {
    expect(adminAttentionSchema.safeParse({ ...valid, authSyncRequired: value }).success).toBe(false);
  });
  it.each([
    { userId: "invalid" }, { displayName: "" }, { openConsultations: -1 }, { openConsultations: 0 }, { openConsultations: 51 }, { openConsultations: 0.5 },
    { openConsultations: "2" }, { atLeast: "true" }, { atLeast: undefined },
    { organizationId: "foreign" }, { loginId: "private.login" },
  ])("잘못된 직원 요약 또는 허용하지 않은 필드를 거부한다: %o", patch => {
    expect(adminAttentionSchema.safeParse({ ...valid, inactiveAssignees: [{ ...user, ...patch }] }).success).toBe(false);
  });
  it("루트 추가 필드와 누락된 배열을 거부한다", () => {
    expect(adminAttentionSchema.safeParse({ ...valid, raw: "private" }).success).toBe(false);
    expect(adminAttentionSchema.safeParse({ authSyncRequired: 0 }).success).toBe(false);
  });
});
