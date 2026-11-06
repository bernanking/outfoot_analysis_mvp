import { describe, expect, it, vi } from "vitest";
import type { AdminUser, ConsultationListItem } from "@outfoot/contracts";
import type { RouteServices } from "../../app.ts";
import type { AccountRecord, ConsultationListRow, ConsultationStore, StaffPrincipal } from "../../ports.ts";
import { RouteError } from "../../errors.ts";
import { createAccountAdmin } from "../admin/accounts.ts";
import { createConsultationService } from "../consultations/consultations.ts";
import { summarizeAdminAttention } from "./attention.ts";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const org = uuid(1), foreignOrg = uuid(2), a = uuid(11), b = uuid(12);
const principal: StaffPrincipal = { authUserId: uuid(90), appUserId: uuid(13), organizationId: org, organizationName: "합성 기관", role: "ADMIN", loginId: "admin.test", displayName: "합성 관리자", passwordChangeRequired: false };
const at = "2026-11-05T00:00:00.000Z";
const user = (id = a, patch: Partial<AdminUser> = {}): AdminUser => ({ id, loginId: "staff.test", displayName: "합성 시술자", status: "INACTIVE", role: "PRACTITIONER", passwordChangeRequired: false, authSyncRequired: false, version: 1, createdAt: at, ...patch });
function fixture(users: AdminUser[] = [user()]) {
  const list = vi.fn(async () => ({ users }));
  const search = vi.fn(async () => ({ data: { mode: "ALL" as const, consultations: [] as ConsultationListItem[], nextCursor: null as string | null } }));
  const services: RouteServices = { accountAdmin: { list } as never, consultations: { search } as never };
  return { list, search, services };
}
const page = (count: number, nextCursor: string | null = null) => ({ data: { mode: "ALL" as const, consultations: Array.from({ length: count }, () => ({ patient: "SYNTHETIC_PRIVATE_PATIENT" }) as unknown as ConsultationListItem), nextCursor } });

describe("관리 확인 필요 요약 서비스", () => {
  it("전체 계정의 authSyncRequired를 세고 역할과 관계없이 사용 중지 담당자의 진행 상담을 요약한다", async () => {
    const { services, list, search } = fixture([
      user(a, { authSyncRequired: true }), user(b), user(uuid(14), { status: "ACTIVE", authSyncRequired: true }),
      user(uuid(15), { status: "PENDING" }), user(uuid(16), { role: "ADMIN", authSyncRequired: true }),
    ]);
    search.mockResolvedValueOnce(page(2)).mockResolvedValueOnce(page(0)).mockResolvedValueOnce(page(1));
    // 2026-11-05 사용자 A안: 기존 ADMIN 제외 기대를 포함으로 변경한다.
    await expect(summarizeAdminAttention(principal, services)).resolves.toEqual({ authSyncRequired: 3, inactiveAssignees: [
      { userId: a, displayName: "합성 시술자", openConsultations: 2, atLeast: false },
      { userId: uuid(16), displayName: "합성 시술자", openConsultations: 1, atLeast: false },
    ] });
    expect(list).toHaveBeenCalledExactlyOnceWith(principal);
    expect(search.mock.calls).toEqual([[principal, { assignee: a, status: "OPEN", limit: 50 }], [principal, { assignee: b, status: "OPEN", limit: 50 }], [principal, { assignee: uuid(16), status: "OPEN", limit: 50 }]]);
  });
  it.each([0, 2])("INACTIVE ADMIN의 진행 상담 %s건을 조회하되 0건이면 응답에서 제외한다", async count => {
    const { services, search } = fixture([user(a, { role: "ADMIN", displayName: "합성 관리자" })]);
    search.mockResolvedValueOnce(page(count));
    expect((await summarizeAdminAttention(principal, services)).inactiveAssignees).toEqual(count > 0
      ? [{ userId: a, displayName: "합성 관리자", openConsultations: count, atLeast: false }] : []);
    expect(search).toHaveBeenCalledExactlyOnceWith(principal, { assignee: a, status: "OPEN", limit: 50 });
  });
  it("ACTIVE ADMIN과 ACTIVE/PENDING 직원은 진행 상담을 조회하지 않는다", async () => {
    const { services, search } = fixture([
      user(a, { role: "ADMIN", status: "ACTIVE" }), user(b, { status: "ACTIVE" }),
      user(uuid(14), { role: "ADMIN", status: "PENDING" }), user(uuid(15), { status: "PENDING" }),
    ]);
    await expect(summarizeAdminAttention(principal, services)).resolves.toEqual({ authSyncRequired: 0, inactiveAssignees: [] });
    expect(search).not.toHaveBeenCalled();
  });
  it("빈 목록은 정상 0건이며 상담 검색을 호출하지 않는다", async () => {
    const { services, search } = fixture([]);
    await expect(summarizeAdminAttention(principal, services)).resolves.toEqual({ authSyncRequired: 0, inactiveAssignees: [] });
    expect(search).not.toHaveBeenCalled();
  });
  it.each([[49, null, false], [50, null, false], [50, "opaque-cursor", true]] as const)("%s건·cursor=%s의 하한 표시를 구분한다", async (count, cursor, atLeast) => {
    const { services, search } = fixture(); search.mockResolvedValueOnce(page(count, cursor));
    expect((await summarizeAdminAttention(principal, services)).inactiveAssignees).toEqual([{ userId: a, displayName: "합성 시술자", openConsultations: count, atLeast }]);
    expect(search).toHaveBeenCalledTimes(1);
  });
  it.each(["accountAdmin", "consultations"] as const)("%s 미구성을 빈 결과로 숨기지 않는다", async name => {
    const { services, list, search } = fixture(); delete services[name];
    await expect(summarizeAdminAttention(principal, services)).rejects.toMatchObject({ status: 500, code: "CONFIG_INVALID" });
    expect(list).not.toHaveBeenCalled(); expect(search).not.toHaveBeenCalled();
  });
  it("직접 호출에서도 시술자는 서비스 조회 전에 거부한다", async () => {
    const { services, list, search } = fixture();
    await expect(summarizeAdminAttention({ ...principal, role: "PRACTITIONER" }, services)).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
    expect(list).not.toHaveBeenCalled(); expect(search).not.toHaveBeenCalled();
  });
  it("계정 목록 실패를 전파하고 상담 검색을 시작하지 않는다", async () => {
    const { services, list, search } = fixture(); const error = new RouteError(403, "ACCOUNT_DISABLED"); list.mockRejectedValueOnce(error);
    await expect(summarizeAdminAttention(principal, services)).rejects.toBe(error); expect(search).not.toHaveBeenCalled();
  });
  it("직원별 조회 실패 시 앞선 결과도 반환하지 않으며 후속 조회를 시작하지 않는다", async () => {
    const { services, search } = fixture([user(a), user(b, { role: "ADMIN" }), user(uuid(14))]);
    const error = new Error("synthetic failure"); search.mockResolvedValueOnce(page(3)).mockRejectedValueOnce(error);
    await expect(summarizeAdminAttention(principal, services)).rejects.toBe(error); expect(search).toHaveBeenCalledTimes(2);
    expect(search.mock.calls).toEqual([[principal, { assignee: a, status: "OPEN", limit: 50 }], [principal, { assignee: b, status: "OPEN", limit: 50 }]]);
  });
  it("직원별 조회를 겹치지 않게 실행하고 계정 목록 순서를 보존한다", async () => {
    const { services, search } = fixture([user(a), user(b, { role: "ADMIN" })]);
    let release!: (value: ReturnType<typeof page>) => void;
    search.mockImplementationOnce(() => new Promise(resolve => { release = resolve; })).mockResolvedValueOnce(page(2));
    const result = summarizeAdminAttention(principal, services);
    await vi.waitFor(() => expect(search).toHaveBeenCalledTimes(1));
    release(page(1));
    expect((await result).inactiveAssignees.map(item => item.userId)).toEqual([a, b]);
  });
  it("실제 기존 서비스에 현재 기관/OPEN/담당/51행 조건을 전달하고 읽기만 한다(메모리 저장소)", async () => {
    const accounts: AccountRecord[] = [
      { ...user(), organizationId: org, authUserId: uuid(21) },
      { ...user(b, { authSyncRequired: true }), organizationId: foreignOrg, authUserId: uuid(22) },
      { ...user(uuid(16), { role: "ADMIN", displayName: "합성 관리자" }), organizationId: org, authUserId: uuid(23) },
    ];
    const listByOrganization = vi.fn(async (organizationId: string) => accounts.filter(row => row.organizationId === organizationId));
    const forbidden = vi.fn(async (): Promise<never> => { throw new Error("unexpected operation"); });
    const accountAdmin = createAccountAdmin({ store: { listByOrganization, transaction: forbidden }, authAdmin: { createUser: forbidden, getUser: forbidden, updateUser: forbidden, deleteUser: forbidden }, authEmailDomain: "staff.outfoot.test" });
    const row: ConsultationListRow = { id: uuid(31), organizationId: org, patientId: uuid(41), practitionerId: a, sequence: 1, status: "INTAKE", finalDecision: null, version: 1, createRequestKey: null, initialPractitionerId: a, createdAt: at, updatedAt: at, cursorKey: at, patientName: "합성 환자", patientPhoneEncrypted: null, practitionerName: "합성 시술자", practitionerRole: "PRACTITIONER", practitionerStatus: "INACTIVE", patientSelected: ["NAIL"], practitionerConfirmed: [], latestLink: null };
    const rows = [row, { ...row, id: uuid(32), organizationId: foreignOrg },
      { ...row, id: uuid(33), practitionerId: uuid(16), practitionerRole: "ADMIN" as const, practitionerName: "합성 관리자" }];
    const search = vi.fn<ConsultationStore["search"]>(async filter => rows.filter(item => item.organizationId === filter.organizationId && item.practitionerId === filter.practitionerId).slice(0, filter.limit));
    const consultations = createConsultationService({ store: { search, get: forbidden, listAssignees: forbidden, queueCounts: forbidden, transaction: forbidden }, phone: { encrypt: forbidden, decrypt: forbidden, lookupHash: forbidden } });
    const before = JSON.stringify({ accounts, rows });
    await expect(summarizeAdminAttention(principal, { accountAdmin, consultations })).resolves.toEqual({ authSyncRequired: 0, inactiveAssignees: [
      { userId: a, displayName: "합성 시술자", openConsultations: 1, atLeast: false },
      { userId: uuid(16), displayName: "합성 관리자", openConsultations: 1, atLeast: false },
    ] });
    expect(listByOrganization).toHaveBeenCalledExactlyOnceWith(org);
    expect(search.mock.calls).toEqual([
      [{ organizationId: org, after: undefined, practitionerId: a, status: "OPEN", limit: 51 }],
      [{ organizationId: org, after: undefined, practitionerId: uuid(16), status: "OPEN", limit: 51 }],
    ]);
    expect(forbidden).not.toHaveBeenCalled(); expect(JSON.stringify({ accounts, rows })).toBe(before);
  });
});
