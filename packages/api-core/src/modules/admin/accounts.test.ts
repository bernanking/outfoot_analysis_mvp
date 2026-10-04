import { describe, expect, it } from "vitest";
import { adminUserCredentialResponseSchema, adminUserListResponseSchema, adminUserMutationResponseSchema } from "@outfoot/contracts";
import { RouteError } from "../../errors.ts";
import type { AccountRecord, AccountStore, AccountTransaction, AuditEntry, AuthAdmin, AuthAdminUser, StaffPrincipal } from "../../ports.ts";
import { AuthAdminUnavailable, authAppMetadataKey, createAccountAdmin } from "./accounts.ts";
import { generateTemporaryPassword } from "./temporaryPassword.ts";

// 계정관리 업무 규칙 단위 테스트. DB는 트랜잭션(커밋·되돌림)을 흉내 낸 메모리 저장소, 인증 서버는 실패를 주입할 수 있는 가짜입니다.
// 실제 Postgres 잠금·동시 요청과 실제 Supabase Auth 동작은 scripts/check-admin-accounts.mjs(로컬 통합 검사)에서 따로 확인합니다.

const org = "00000000-0000-4000-8000-000000000001";
const otherOrg = "00000000-0000-4000-8000-000000000002";
const ids = {
  admin: "00000000-0000-4000-8000-000000000013",
  kim: "00000000-0000-4000-8000-000000000011",
  admin2: "00000000-0000-4000-8000-000000000015",
  other: "00000000-0000-4000-8000-000000000021",
};
const domain = "staff.outfoot.test";
const created = "2026-10-03T00:00:00.000Z";
const record = (overrides: Partial<AccountRecord> & Pick<AccountRecord, "id" | "loginId">): AccountRecord => ({
  organizationId: org, authUserId: `${overrides.id.slice(0, 24)}aaaaaaaaaaaa`, displayName: "합성 직원", role: "PRACTITIONER", status: "ACTIVE",
  passwordChangeRequired: false, authSyncRequired: false, version: 1, createdAt: created, ...overrides,
});
const principal: StaffPrincipal = {
  authUserId: `${ids.admin.slice(0, 24)}aaaaaaaaaaaa`, appUserId: ids.admin, organizationId: org, organizationName: "합성 기관",
  role: "ADMIN", loginId: "admin.park", displayName: "관리자 박", passwordChangeRequired: false,
};

interface State { accounts: Map<string, AccountRecord>; audits: AuditEntry[]; organizations: Map<string, "ACTIVE" | "INACTIVE"> }

/** 트랜잭션을 흉내 낸 메모리 저장소. work가 끝나면 복사본을 반영하고(failCommit이면 반영하지 않고 예외), 예외면 버립니다. */
function memoryStore(initial: AccountRecord[]) {
  let state: State = { accounts: new Map(initial.map((item) => [item.id, { ...item }])), audits: [], organizations: new Map([[org, "ACTIVE"], [otherOrg, "ACTIVE"]]) };
  const control = { failCommit: 0, transactions: 0, lockedIds: [] as string[][] };
  const clone = (source: State): State => ({ accounts: new Map([...source.accounts].map(([key, value]) => [key, { ...value }])), audits: source.audits.map((item) => ({ ...item, metadata: { ...item.metadata } })), organizations: new Map(source.organizations) });
  let seq = 100;
  const store: AccountStore = {
    async listByOrganization(organizationId) {
      return [...state.accounts.values()].filter((item) => item.organizationId === organizationId).map((item) => ({ ...item }));
    },
    async transaction(work) {
      control.transactions += 1;
      const working = clone(state);
      const tx: AccountTransaction = {
        async lockAccounts(organizationId, lockIds) {
          control.lockedIds.push([...lockIds]);
          return [...working.accounts.values()].filter((item) => item.organizationId === organizationId && lockIds.includes(item.id))
            .sort((a, b) => a.id.localeCompare(b.id)).map((item) => ({ ...item }));
        },
        async organizationStatus(organizationId) { return working.organizations.get(organizationId) ?? null; },
        async insertPending(input) {
          if ([...working.accounts.values()].some((item) => item.loginId === input.loginId)) return null;
          seq += 1;
          const row = record({ ...input, id: `00000000-0000-4000-8000-000000000${seq}`, status: "PENDING", passwordChangeRequired: true });
          working.accounts.set(row.id, row);
          return { ...row };
        },
        async findByLoginId(loginId) { const row = [...working.accounts.values()].find((item) => item.loginId === loginId); return row ? { ...row } : null; },
        async update(id, changes, options) {
          const row = working.accounts.get(id)!;
          if (changes.status !== undefined && changes.status !== row.status
            && !((row.status === "PENDING" && changes.status === "ACTIVE") || (row.status !== "PENDING" && changes.status !== "PENDING"))) throw new Error("transition");
          const next = { ...row, ...changes, version: row.version + (options.bumpVersion ? 1 : 0) };
          working.accounts.set(id, next);
          return { ...next };
        },
        async deletePending(id) { const row = working.accounts.get(id); if (row?.status !== "PENDING") return false; working.accounts.delete(id); return true; },
        async appendAudit(entry) { working.audits.push({ ...entry, metadata: { ...entry.metadata } }); },
      };
      const result = await work(tx);
      if (control.failCommit > 0) { control.failCommit -= 1; throw new Error("commit failed"); }
      state = working;
      return result;
    },
  };
  return { store, control, get: (id: string) => state.accounts.get(id), all: () => [...state.accounts.values()], audits: () => state.audits, setOrganization: (id: string, status: "ACTIVE" | "INACTIVE") => state.organizations.set(id, status) };
}

type AuthUser = AuthAdminUser & { password: string; banned: boolean };
/**
 * 인증 서버 가짜. fail에 연산 이름을 넣으면 그 연산을 결과 불명으로 실패시킵니다(lostAfterApply면 반영한 뒤 실패).
 * 생성은 설치된 Auth(v2.197.0, admin.go)처럼 이메일 중복을 지정 ID보다 먼저 검사합니다(같은 ID·같은 이메일 재생성도 email_exists, 로컬 확인).
 * beforeCreate는 생성 요청이 처리되기 직전에 한 번 실행됩니다(이전 요청의 늦은 완료 같은 끼어들기 재현).
 */
function fakeAuth(existing: AuthUser[] = []) {
  const users = new Map(existing.map((user) => [user.id, { ...user }]));
  const control = { fail: new Set<string>(), lostAfterApply: new Set<string>(), calls: [] as string[], beforeCreate: null as null | (() => void) };
  const maybeFail = (name: string, beforeApply: boolean) => {
    if (beforeApply && control.fail.has(name)) throw new AuthAdminUnavailable(`${name}:503`);
    if (!beforeApply && control.lostAfterApply.has(name)) throw new AuthAdminUnavailable(`${name}:timeout`);
  };
  const auth: AuthAdmin = {
    async createUser(input) {
      control.calls.push("create");
      const hook = control.beforeCreate;
      control.beforeCreate = null;
      hook?.();
      maybeFail("create", true);
      if ([...users.values()].some((user) => user.email === input.email)) return { ok: false, reason: "EMAIL_EXISTS" };
      if (users.has(input.id)) throw new AuthAdminUnavailable("create:500");
      users.set(input.id, { id: input.id, email: input.email, appMetadata: { ...input.appMetadata }, password: input.password, banned: false });
      maybeFail("create", false);
      return { ok: true };
    },
    async getUser(id) { control.calls.push("get"); maybeFail("get", true); const user = users.get(id); return user ? { id: user.id, email: user.email, appMetadata: { ...user.appMetadata } } : null; },
    async updateUser(id, changes) {
      control.calls.push(changes.password !== undefined ? "password" : changes.banned ? "ban" : "unban");
      maybeFail(changes.password !== undefined ? "password" : "ban", true);
      const user = users.get(id);
      if (!user) return "NOT_FOUND";
      if (changes.password !== undefined) user.password = changes.password;
      if (changes.banned !== undefined) user.banned = changes.banned;
      maybeFail(changes.password !== undefined ? "password" : "ban", false);
      return "UPDATED";
    },
    async deleteUser(id) { control.calls.push("delete"); maybeFail("delete", true); return users.delete(id) ? "DELETED" : "NOT_FOUND"; },
  };
  return { auth, control, users };
}

function setup(options: { accounts?: AccountRecord[]; authUsers?: AuthUser[] } = {}) {
  const accounts = options.accounts ?? [
    record({ id: ids.admin, loginId: "admin.park", role: "ADMIN" }),
    record({ id: ids.kim, loginId: "practitioner.kim" }),
    record({ id: ids.admin2, loginId: "admin.second", role: "ADMIN" }),
    record({ id: ids.other, loginId: "other.org.staff", organizationId: otherOrg, role: "ADMIN" }),
  ];
  const db = memoryStore(accounts);
  const authUsers = options.authUsers ?? accounts.map((item) => ({ id: item.authUserId!, email: `${item.loginId}@${domain}`, appMetadata: {}, password: "synthetic-old-1", banned: false }));
  const authServer = fakeAuth(authUsers);
  let passwordSeq = 0;
  const admin = createAccountAdmin({
    store: db.store, authAdmin: authServer.auth, authEmailDomain: domain,
    generatePassword: () => `Temp-Synth-${(passwordSeq += 1).toString().padStart(4, "0")}`,
    newAuthUserId: () => "00000000-0000-4000-8000-0000000000b9",
  });
  return { admin, db, authServer };
}

async function expectRouteError(promise: Promise<unknown>, status: number, code: string) {
  const error = await promise.then(() => null, (caught: unknown) => caught);
  expect(error).toBeInstanceOf(RouteError);
  expect(error).toMatchObject({ status, code });
  return error as RouteError;
}

const authUserOf = (env: ReturnType<typeof setup>, appUserId: string) => env.authServer.users.get(env.db.get(appUserId)!.authUserId!);

describe("list", () => {
  it("returns only the caller's organization from the DB without internal auth ids", async () => {
    const env = setup();
    const result = adminUserListResponseSchema.parse(await env.admin.list(principal));
    expect(result.users.map((user) => user.loginId).sort()).toEqual(["admin.park", "admin.second", "practitioner.kim"]);
    expect(JSON.stringify(result)).not.toContain("aaaaaaaaaaaa");
    expect(Object.keys(result.users[0]).sort()).toEqual(["authSyncRequired", "createdAt", "displayName", "id", "loginId", "passwordChangeRequired", "role", "status", "version"]);
  });
});

describe("create", () => {
  it("normalizes the login id, reserves, creates the auth user with the reserved id and activates with an audit record", async () => {
    const env = setup();
    const result = adminUserCredentialResponseSchema.parse(await env.admin.create(principal, { loginId: "  Ｎew.Staff ", displayName: " 신규 직원 ", role: "PRACTITIONER" }, "req-1"));
    expect(result.user).toMatchObject({ loginId: "new.staff", displayName: "신규 직원", role: "PRACTITIONER", status: "ACTIVE", passwordChangeRequired: true, version: 2 });
    expect(result.temporaryPassword).toBe("Temp-Synth-0001");
    const authUser = env.authServer.users.get("00000000-0000-4000-8000-0000000000b9")!;
    expect(authUser).toMatchObject({ email: "new.staff@staff.outfoot.test", password: "Temp-Synth-0001", appMetadata: { [authAppMetadataKey]: result.user.id } });
    expect(env.db.audits()).toEqual([expect.objectContaining({ action: "USER_CREATED", actorUserId: ids.admin, organizationId: org, entityId: result.user.id, requestId: "req-1", metadata: { role: "PRACTITIONER", resumed: false } })]);
    expect(JSON.stringify(env.db.audits())).not.toContain("Temp-Synth");
  });

  it("rejects invalid input, unknown fields such as organizationId, and never echoes the input", async () => {
    const env = setup();
    for (const body of [
      { loginId: "admin park", displayName: "x", role: "PRACTITIONER" },
      { loginId: "ok.staff", displayName: "", role: "PRACTITIONER" },
      { loginId: "ok.staff", displayName: "x", role: "OWNER" },
      { loginId: "ok.staff", displayName: "x", role: "ADMIN", organizationId: otherOrg },
      null,
    ]) {
      const error = await expectRouteError(env.admin.create(principal, body, "req"), 400, "VALIDATION_ERROR");
      expect(JSON.stringify(error.fieldErrors)).not.toMatch(/admin park|OWNER|00000000/);
    }
    const unknown = await expectRouteError(env.admin.create(principal, { loginId: "ok.staff", displayName: "x", role: "ADMIN", organizationId: otherOrg }, "req"), 400, "VALIDATION_ERROR");
    expect(unknown.fieldErrors).toHaveProperty("_unknown");
    expect(env.db.all().filter((item) => item.loginId === "ok.staff")).toEqual([]);
    expect(env.authServer.control.calls).toEqual([]);
  });

  it("refuses duplicates without creating auth users: existing account, pending reservation, or another organization's id", async () => {
    const env = setup();
    await expectRouteError(env.admin.create(principal, { loginId: "Practitioner.Kim", displayName: "x", role: "PRACTITIONER" }, "req"), 409, "LOGIN_ID_TAKEN");
    await expectRouteError(env.admin.create(principal, { loginId: "other.org.staff", displayName: "x", role: "PRACTITIONER" }, "req"), 409, "LOGIN_ID_TAKEN");
    env.authServer.control.fail.add("create");
    await expectRouteError(env.admin.create(principal, { loginId: "pending.one", displayName: "x", role: "PRACTITIONER" }, "req"), 502, "ACCOUNT_PROVISIONING_INCOMPLETE");
    env.authServer.control.fail.clear();
    await expectRouteError(env.admin.create(principal, { loginId: "pending.one", displayName: "x", role: "PRACTITIONER" }, "req"), 409, "ACCOUNT_PROVISIONING_INCOMPLETE");
    expect(env.authServer.control.calls.filter((call) => call === "create")).toHaveLength(1);
  });

  it("keeps the reservation PENDING when the auth result is unknown, and resumes without duplicating the auth user", async () => {
    for (const mode of ["fail", "lostAfterApply"] as const) {
      const env = setup();
      env.authServer.control[mode].add("create");
      await expectRouteError(env.admin.create(principal, { loginId: "lost.reply", displayName: "x", role: "PRACTITIONER" }, "req"), 502, "ACCOUNT_PROVISIONING_INCOMPLETE");
      const pending = env.db.all().find((item) => item.loginId === "lost.reply")!;
      expect(pending).toMatchObject({ status: "PENDING", authUserId: "00000000-0000-4000-8000-0000000000b9" });
      expect(env.db.audits()).toEqual([]);
      // 로그인 불가 상태이며 임시 비밀번호는 누구에게도 전달되지 않았습니다. 이어서 하기:
      env.authServer.control[mode].clear();
      const resumed = await env.admin.completeProvisioning(principal, pending.id, "req-2");
      expect(resumed.user.status).toBe("ACTIVE");
      expect(resumed.temporaryPassword).toBe("Temp-Synth-0002");
      const matching = [...env.authServer.users.values()].filter((user) => user.email === "lost.reply@staff.outfoot.test");
      expect(matching).toHaveLength(1);
      expect(matching[0].password).toBe("Temp-Synth-0002");
      expect(env.db.audits()).toEqual([expect.objectContaining({ action: "USER_CREATED", metadata: { role: "PRACTITIONER", resumed: true } })]);
      await expectRouteError(env.admin.completeProvisioning(principal, pending.id, "req-3"), 409, "INVALID_STATE");
    }
  });

  it("keeps the reservation when the DB commit fails after the auth user was created, and resumes it", async () => {
    const env = setup();
    // 첫 트랜잭션(예약)은 커밋하고 두 번째(인증 사용자 생성 뒤 활성화)의 커밋만 실패시킵니다.
    const original = env.db.store.transaction.bind(env.db.store);
    let call = 0;
    env.db.store.transaction = (work) => { call += 1; if (call === 2) env.db.control.failCommit = 1; return original(work); };
    await expectRouteError(env.admin.create(principal, { loginId: "commit.fail", displayName: "x", role: "PRACTITIONER" }, "req"), 502, "ACCOUNT_PROVISIONING_INCOMPLETE");
    const pending = env.db.all().find((item) => item.loginId === "commit.fail")!;
    expect(pending.status).toBe("PENDING");
    expect(env.authServer.users.has(pending.authUserId!)).toBe(true);
    expect((await env.admin.completeProvisioning(principal, pending.id, "req")).user.status).toBe("ACTIVE");
  });

  it("never links or deletes an auth user that this reservation did not create (same email, different id)", async () => {
    const stranger = { id: "00000000-0000-4000-8000-0000000000c1", email: "taken.in.auth@staff.outfoot.test", appMetadata: {}, password: "synthetic-x-1", banned: false };
    const env = setup();
    env.authServer.users.set(stranger.id, { ...stranger });
    await expectRouteError(env.admin.create(principal, { loginId: "taken.in.auth", displayName: "x", role: "ADMIN" }, "req"), 409, "AUTH_ACCOUNT_CONFLICT");
    // email_exists 뒤 예약 ID를 다시 조회해 없음을 확인한 다음에만 "다른 사용자"로 판단하고 예약을 지웁니다.
    expect(env.authServer.control.calls).toEqual(["create", "get"]);
    expect(env.authServer.users.get(stranger.id)).toEqual(stranger);
    expect(env.db.all().find((item) => item.loginId === "taken.in.auth")).toBeUndefined();
    expect(env.db.audits()).toEqual([]);
  });

  describe("email_exists on resume: the reservation's own auth user may have been created late", () => {
    const lateOwned = (env: ReturnType<typeof setup>, pending: AccountRecord, overrides: Partial<AuthUser> = {}): AuthUser => ({
      id: pending.authUserId!, email: `${pending.loginId}@${domain}`, appMetadata: { [authAppMetadataKey]: pending.id }, password: "synthetic-original-1", banned: false, ...overrides,
    });
    async function pendingAfterUnknownCreate(loginId: string) {
      const env = setup();
      env.authServer.control.fail.add("create");
      await expectRouteError(env.admin.create(principal, { loginId, displayName: "x", role: "PRACTITIONER" }, "req"), 502, "ACCOUNT_PROVISIONING_INCOMPLETE");
      env.authServer.control.fail.clear();
      env.authServer.control.calls.length = 0;
      return { env, pending: env.db.all().find((item) => item.loginId === loginId)! };
    }

    it("recovers the reservation-owned user that appeared between the lookup and the retry (no orphan, no duplicate)", async () => {
      const { env, pending } = await pendingAfterUnknownCreate("late.create");
      // 이어서 하기: 예약 ID 조회는 미존재 → 그 직후 이전 생성 요청이 완료됨 → 재생성은 email_exists
      env.authServer.control.beforeCreate = () => env.authServer.users.set(pending.authUserId!, lateOwned(env, pending));
      const resumed = await env.admin.completeProvisioning(principal, pending.id, "req-2");
      expect(env.authServer.control.calls).toEqual(["get", "create", "get", "password"]);
      expect(resumed.user).toMatchObject({ id: pending.id, status: "ACTIVE" });
      expect(env.db.get(pending.id)?.status).toBe("ACTIVE");
      const owned = [...env.authServer.users.values()].filter((user) => user.email === "late.create@staff.outfoot.test");
      expect(owned).toHaveLength(1);
      expect(owned[0]).toMatchObject({ id: pending.authUserId, password: resumed.temporaryPassword });
      expect(env.db.audits()).toEqual([expect.objectContaining({ action: "USER_CREATED", entityId: pending.id, metadata: { role: "PRACTITIONER", resumed: true } })]);
    });

    it("keeps the reservation PENDING and touches nothing when the re-lookup itself fails", async () => {
      const { env, pending } = await pendingAfterUnknownCreate("late.lookup");
      env.authServer.control.beforeCreate = () => {
        env.authServer.users.set(pending.authUserId!, lateOwned(env, pending));
        env.authServer.control.fail.add("get");
      };
      await expectRouteError(env.admin.completeProvisioning(principal, pending.id, "req"), 502, "ACCOUNT_PROVISIONING_INCOMPLETE");
      expect(env.db.get(pending.id)?.status).toBe("PENDING");
      expect(env.authServer.users.get(pending.authUserId!)?.password).toBe("synthetic-original-1");
      expect(env.db.audits()).toEqual([]);
      env.authServer.control.fail.clear();
      expect((await env.admin.completeProvisioning(principal, pending.id, "req")).user.status).toBe("ACTIVE");
    });

    it("refuses without deleting the reservation when the reserved id holds the email but ownership cannot be proved", async () => {
      const { env, pending } = await pendingAfterUnknownCreate("late.unproven");
      env.authServer.control.beforeCreate = () => env.authServer.users.set(pending.authUserId!, lateOwned(env, pending, { appMetadata: {} }));
      await expectRouteError(env.admin.completeProvisioning(principal, pending.id, "req"), 409, "AUTH_ACCOUNT_CONFLICT");
      expect(env.db.get(pending.id)?.status).toBe("PENDING");
      expect(env.authServer.users.get(pending.authUserId!)).toMatchObject({ password: "synthetic-original-1", appMetadata: {} });
      expect(env.authServer.control.calls).toEqual(["get", "create", "get"]);
    });

    it("still treats a different user holding the email as a conflict on resume, leaving that user untouched", async () => {
      const { env, pending } = await pendingAfterUnknownCreate("late.other");
      const other = { id: "00000000-0000-4000-8000-0000000000c2", email: "late.other@staff.outfoot.test", appMetadata: {}, password: "synthetic-z-1", banned: false };
      env.authServer.users.set(other.id, { ...other });
      await expectRouteError(env.admin.completeProvisioning(principal, pending.id, "req"), 409, "AUTH_ACCOUNT_CONFLICT");
      expect(env.authServer.control.calls).toEqual(["get", "create", "get"]);
      expect(env.authServer.users.get(other.id)).toEqual(other);
      expect(env.db.get(pending.id)).toBeUndefined();
    });
  });

  it("refuses to resume or cancel when the reserved auth id belongs to a user it cannot prove it created", async () => {
    const env = setup();
    env.authServer.control.fail.add("create");
    await expectRouteError(env.admin.create(principal, { loginId: "odd.case", displayName: "x", role: "PRACTITIONER" }, "req"), 502, "ACCOUNT_PROVISIONING_INCOMPLETE");
    env.authServer.control.fail.clear();
    const pending = env.db.all().find((item) => item.loginId === "odd.case")!;
    env.authServer.users.set(pending.authUserId!, { id: pending.authUserId!, email: "someone.else@staff.outfoot.test", appMetadata: {}, password: "synthetic-y-1", banned: false });
    await expectRouteError(env.admin.completeProvisioning(principal, pending.id, "req"), 409, "AUTH_ACCOUNT_CONFLICT");
    await expectRouteError(env.admin.cancelProvisioning(principal, pending.id, "req"), 409, "AUTH_ACCOUNT_CONFLICT");
    expect(env.authServer.users.get(pending.authUserId!)?.email).toBe("someone.else@staff.outfoot.test");
    expect(env.db.get(pending.id)?.status).toBe("PENDING");
  });
});

describe("cancel provisioning", () => {
  it("deletes only the auth user this reservation created, then the reservation, with an audit record", async () => {
    const env = setup();
    env.authServer.control.lostAfterApply.add("create");
    await expectRouteError(env.admin.create(principal, { loginId: "to.cancel", displayName: "x", role: "PRACTITIONER" }, "req"), 502, "ACCOUNT_PROVISIONING_INCOMPLETE");
    env.authServer.control.lostAfterApply.clear();
    const pending = env.db.all().find((item) => item.loginId === "to.cancel")!;
    env.authServer.control.fail.add("delete");
    await expectRouteError(env.admin.cancelProvisioning(principal, pending.id, "req"), 502, "AUTH_ADMIN_FAILED");
    expect(env.db.get(pending.id)?.status).toBe("PENDING");
    env.authServer.control.fail.clear();
    expect(await env.admin.cancelProvisioning(principal, pending.id, "req-c")).toEqual({ id: pending.id, cancelled: true });
    expect(env.db.get(pending.id)).toBeUndefined();
    expect(env.authServer.users.has(pending.authUserId!)).toBe(false);
    expect(env.db.audits()).toEqual([expect.objectContaining({ action: "USER_PROVISIONING_CANCELLED", entityId: pending.id, metadata: { authUserDeleted: true } })]);
    // 사용 중인 계정은 취소(삭제) 대상이 아님
    await expectRouteError(env.admin.cancelProvisioning(principal, ids.kim, "req"), 409, "INVALID_STATE");
  });
});

describe("status changes and auth ban sync", () => {
  it("commits the DB block and audit first, then bans; reactivation unbans", async () => {
    const env = setup();
    const result = adminUserMutationResponseSchema.parse(await env.admin.update(principal, ids.kim, { version: 1, status: "INACTIVE" }, "req-d"));
    expect(result).toMatchObject({ changed: true, authSync: "APPLIED", user: { status: "INACTIVE", authSyncRequired: false, version: 2 } });
    expect(authUserOf(env, ids.kim)?.banned).toBe(true);
    expect(env.db.audits()).toEqual([expect.objectContaining({ action: "USER_DEACTIVATED", metadata: { from: "ACTIVE", to: "INACTIVE" }, requestId: "req-d" })]);
    const back = await env.admin.update(principal, ids.kim, { version: 2, status: "ACTIVE" }, "req-r");
    expect(back).toMatchObject({ changed: true, authSync: "APPLIED", user: { status: "ACTIVE", version: 3 } });
    expect(authUserOf(env, ids.kim)?.banned).toBe(false);
    expect(env.db.audits().map((entry) => entry.action)).toEqual(["USER_DEACTIVATED", "USER_REACTIVATED"]);
  });

  it("reports an unknown ban result as FAILED without assuming the auth state (applied or not)", async () => {
    for (const mode of ["fail", "lostAfterApply"] as const) {
      const env = setup();
      env.authServer.control[mode].add("ban");
      const result = await env.admin.update(principal, ids.kim, { version: 1, status: "INACTIVE" }, "req");
      expect(result).toMatchObject({ changed: true, authSync: "FAILED", user: { status: "INACTIVE", authSyncRequired: true } });
      // 업무 API 차단은 DB 상태로 이미 확정. 인증 서버 ban은 요청 전 실패면 미적용, 적용 뒤 응답 유실이면 이미 적용
      expect(authUserOf(env, ids.kim)?.banned).toBe(mode === "lostAfterApply");
      env.authServer.control[mode].clear();
      expect(await env.admin.update(principal, ids.kim, { version: 2, status: "INACTIVE" }, "req")).toMatchObject({ changed: false, authSync: "APPLIED" });
      expect(authUserOf(env, ids.kim)?.banned).toBe(true);
    }
  });

  it("does not hide a ban failure: the DB stays INACTIVE with the sync flag, and repeating the request retries only the sync", async () => {
    const env = setup();
    env.authServer.control.fail.add("ban");
    const failed = await env.admin.update(principal, ids.kim, { version: 1, status: "INACTIVE" }, "req");
    expect(failed).toMatchObject({ changed: true, authSync: "FAILED", user: { status: "INACTIVE", authSyncRequired: true } });
    expect(failed.logDetail).toBe("authSync:FAILED:auth:ban:503");
    expect(env.db.get(ids.kim)).toMatchObject({ status: "INACTIVE", authSyncRequired: true });
    expect(authUserOf(env, ids.kim)?.banned).toBe(false);
    env.authServer.control.fail.clear();
    // 같은 요청 재전송(화면의 버전이 오래돼도 바꿀 것이 없으므로 충돌 아님): 감사 기록을 더하지 않고 동기화만
    const retried = await env.admin.update(principal, ids.kim, { version: 1, status: "INACTIVE" }, "req");
    expect(retried).toMatchObject({ changed: false, authSync: "APPLIED", user: { status: "INACTIVE", authSyncRequired: false, version: 2 } });
    expect(authUserOf(env, ids.kim)?.banned).toBe(true);
    expect(env.db.audits()).toHaveLength(1);
    const again = await env.admin.update(principal, ids.kim, { version: 2, status: "INACTIVE" }, "req");
    expect(again).toMatchObject({ changed: false, authSync: "NOT_REQUIRED" });
  });

  it("reports an unknown unban result on reactivation as FAILED: the auth server may or may not still block login", async () => {
    for (const mode of ["fail", "lostAfterApply"] as const) {
      const env = setup();
      await env.admin.update(principal, ids.kim, { version: 1, status: "INACTIVE" }, "req");
      env.authServer.control[mode].add("ban");
      const result = await env.admin.update(principal, ids.kim, { version: 2, status: "ACTIVE" }, "req");
      expect(result).toMatchObject({ authSync: "FAILED", user: { status: "ACTIVE", authSyncRequired: true } });
      // 요청 전 실패면 아직 차단(로그인 불가), 해제가 적용된 뒤 응답만 잃었으면 이미 로그인 가능 — 어느 쪽인지 서버는 모름
      expect(authUserOf(env, ids.kim)?.banned).toBe(mode === "fail");
      env.authServer.control[mode].clear();
      expect((await env.admin.update(principal, ids.kim, { version: 3, status: "ACTIVE" }, "req")).authSync).toBe("APPLIED");
      expect(authUserOf(env, ids.kim)?.banned).toBe(false);
    }
  });

  it("returns the value it stored (possibly outdated) when its own ban sync fails after another admin's change", async () => {
    const env = setup();
    const otherAdmin = { ...principal, appUserId: ids.admin2, loginId: "admin.second" };
    const original = env.db.store.transaction.bind(env.db.store);
    let call = 0;
    env.db.store.transaction = async (work) => {
      call += 1;
      // A의 사용 중지 커밋(1번째) 뒤, A의 동기화(2번째) 전에 B가 다시 사용. B의 해제는 인증 서버에 적용됐지만 응답 유실(FAILED)
      if (call === 2) await env.admin.update(otherAdmin, ids.kim, { version: 2, status: "ACTIVE" }, "req-b");
      return original(work);
    };
    env.authServer.control.lostAfterApply.add("ban");
    const result = await env.admin.update(principal, ids.kim, { version: 1, status: "INACTIVE" }, "req-a");
    // A의 동기화도 결과 불명 → 서버는 A가 커밋한 값(INACTIVE·version 2)을 그대로 돌려줌. 실제 현재 값은 ACTIVE·version 3, 인증 서버도 해제됨
    expect(result).toMatchObject({ changed: true, authSync: "FAILED", user: { status: "INACTIVE", version: 2 } });
    expect(env.db.get(ids.kim)).toMatchObject({ status: "ACTIVE", version: 3, authSyncRequired: true });
    expect(authUserOf(env, ids.kim)?.banned).toBe(false);
  });

  it("answers with the current status when another admin changes it between the DB commit and the ban sync", async () => {
    const env = setup();
    const otherAdmin = { ...principal, appUserId: ids.admin2, loginId: "admin.second" };
    const original = env.db.store.transaction.bind(env.db.store);
    let call = 0;
    env.db.store.transaction = async (work) => {
      call += 1;
      // A의 사용 중지 커밋(1번째) 뒤, A의 ban 동기화(2번째) 전에 B가 최신 버전으로 다시 사용
      if (call === 2) await env.admin.update(otherAdmin, ids.kim, { version: 2, status: "ACTIVE" }, "req-b");
      return original(work);
    };
    const result = await env.admin.update(principal, ids.kim, { version: 1, status: "INACTIVE" }, "req-a");
    expect(result).toMatchObject({ changed: true, authSync: "APPLIED", user: { status: "ACTIVE", authSyncRequired: false, version: 3 } });
    expect(authUserOf(env, ids.kim)?.banned).toBe(false);
    expect(env.db.audits().map((entry) => [entry.action, entry.actorUserId])).toEqual([["USER_DEACTIVATED", ids.admin], ["USER_REACTIVATED", ids.admin2]]);
  });

  it("refuses a stale version when something would change, and PENDING targets", async () => {
    const env = setup();
    await expectRouteError(env.admin.update(principal, ids.kim, { version: 7, status: "INACTIVE" }, "req"), 409, "VERSION_CONFLICT");
    await expectRouteError(env.admin.update(principal, ids.kim, { version: 7, role: "ADMIN" }, "req"), 409, "VERSION_CONFLICT");
    expect(env.db.get(ids.kim)).toMatchObject({ status: "ACTIVE", role: "PRACTITIONER", version: 1 });
    await expectRouteError(env.admin.update(principal, ids.kim, { version: 1, status: "INACTIVE", role: "ADMIN" }, "req"), 400, "VALIDATION_ERROR");
    await expectRouteError(env.admin.update(principal, ids.kim, { version: 1 }, "req"), 400, "VALIDATION_ERROR");
    expect(env.db.audits()).toEqual([]);
  });
});

describe("role changes", () => {
  it("changes only the DB role with an audit record, without touching the auth server", async () => {
    const env = setup();
    const result = await env.admin.update(principal, ids.kim, { version: 1, role: "ADMIN" }, "req");
    expect(result).toMatchObject({ changed: true, authSync: "NOT_REQUIRED", user: { role: "ADMIN", status: "ACTIVE", version: 2 } });
    const demoted = await env.admin.update(principal, ids.kim, { version: 2, role: "PRACTITIONER" }, "req");
    expect(demoted.user.role).toBe("PRACTITIONER");
    expect(env.authServer.control.calls).toEqual([]);
    expect(authUserOf(env, ids.kim)?.banned).toBe(false);
    expect(env.db.audits().map((entry) => [entry.action, entry.metadata])).toEqual([
      ["USER_ROLE_CHANGED", { from: "PRACTITIONER", to: "ADMIN" }], ["USER_ROLE_CHANGED", { from: "ADMIN", to: "PRACTITIONER" }],
    ]);
  });
});

describe("password reset", () => {
  it("sets a new temporary password on the auth server, flags the change and audits without the password", async () => {
    const env = setup();
    const result = adminUserCredentialResponseSchema.parse(await env.admin.resetPassword(principal, ids.kim, { version: 1 }, "req-p"));
    expect(result).toMatchObject({ temporaryPassword: "Temp-Synth-0001", user: { passwordChangeRequired: true, version: 2 } });
    expect(authUserOf(env, ids.kim)?.password).toBe("Temp-Synth-0001");
    expect(env.db.audits()).toEqual([expect.objectContaining({ action: "USER_PASSWORD_RESET", metadata: {} })]);
    expect(JSON.stringify(env.db.audits())).not.toContain("Temp-Synth");
    // 두 번 누름·동시 초기화: 같은 버전의 두 번째 요청은 충돌이라 비밀번호가 하나만 유효합니다.
    await expectRouteError(env.admin.resetPassword(principal, ids.kim, { version: 1 }, "req"), 409, "VERSION_CONFLICT");
    expect(authUserOf(env, ids.kim)?.password).toBe("Temp-Synth-0001");
  });

  it("reports an unknown auth result as PASSWORD_RESET_FAILED and leaves the DB unchanged", async () => {
    for (const mode of ["fail", "lostAfterApply"] as const) {
      const env = setup();
      env.authServer.control[mode].add("password");
      await expectRouteError(env.admin.resetPassword(principal, ids.kim, { version: 1 }, "req"), 502, "PASSWORD_RESET_FAILED");
      expect(env.db.get(ids.kim)).toMatchObject({ passwordChangeRequired: false, version: 1 });
      expect(env.db.audits()).toEqual([]);
      // 결과 불명(lostAfterApply)이면 인증 서버 비밀번호는 이미 바뀌었을 수 있지만 그 값은 누구에게도 전달되지 않았습니다. 다시 초기화:
      env.authServer.control[mode].clear();
      expect((await env.admin.resetPassword(principal, ids.kim, { version: 1 }, "req")).temporaryPassword).toBe("Temp-Synth-0002");
    }
  });

  it("allows resetting an inactive account but not a pending reservation", async () => {
    const env = setup();
    await env.admin.update(principal, ids.kim, { version: 1, status: "INACTIVE" }, "req");
    expect((await env.admin.resetPassword(principal, ids.kim, { version: 2 }, "req")).user.status).toBe("INACTIVE");
    env.authServer.control.fail.add("create");
    await expectRouteError(env.admin.create(principal, { loginId: "pending.two", displayName: "x", role: "PRACTITIONER" }, "req"), 502, "ACCOUNT_PROVISIONING_INCOMPLETE");
    const pending = env.db.all().find((item) => item.loginId === "pending.two")!;
    await expectRouteError(env.admin.resetPassword(principal, pending.id, { version: 1 }, "req"), 409, "INVALID_STATE");
  });
});

describe("permission re-check inside the transaction", () => {
  it("refuses self changes (status, role, password) so the acting admin always remains an active admin", async () => {
    const env = setup();
    await expectRouteError(env.admin.update(principal, ids.admin, { version: 1, status: "INACTIVE" }, "req"), 409, "SELF_CHANGE_NOT_ALLOWED");
    await expectRouteError(env.admin.update(principal, ids.admin, { version: 1, role: "PRACTITIONER" }, "req"), 409, "SELF_CHANGE_NOT_ALLOWED");
    await expectRouteError(env.admin.resetPassword(principal, ids.admin, { version: 1 }, "req"), 409, "SELF_CHANGE_NOT_ALLOWED");
    expect(env.db.control.transactions).toBe(0);
  });

  it("uses the current DB values of the caller, not the principal captured at authentication", async () => {
    const env = setup();
    // 다른 관리자가 먼저 이 요청자를 강등(또는 사용 중지)한 뒤 도착한 요청: 잠금 뒤 재확인으로 거부
    await env.admin.update({ ...principal, appUserId: ids.admin2, authUserId: "x", loginId: "admin.second" }, ids.admin, { version: 1, role: "PRACTITIONER" }, "req");
    await expectRouteError(env.admin.update(principal, ids.admin2, { version: 1, role: "PRACTITIONER" }, "req"), 403, "FORBIDDEN");
    expect(env.db.get(ids.admin2)).toMatchObject({ role: "ADMIN", status: "ACTIVE" });
    const env2 = setup();
    await env2.admin.update({ ...principal, appUserId: ids.admin2 }, ids.admin, { version: 1, status: "INACTIVE" }, "req");
    await expectRouteError(env2.admin.resetPassword(principal, ids.kim, { version: 1 }, "req"), 403, "ACCOUNT_DISABLED");
    await expectRouteError(env2.admin.create(principal, { loginId: "late.create", displayName: "x", role: "ADMIN" }, "req"), 403, "ACCOUNT_DISABLED");
    const env3 = setup();
    env3.db.setOrganization(org, "INACTIVE");
    await expectRouteError(env3.admin.update(principal, ids.kim, { version: 1, status: "INACTIVE" }, "req"), 403, "ACCOUNT_DISABLED");
  });

  it("treats users of another organization as not found for every change", async () => {
    const env = setup();
    await expectRouteError(env.admin.update(principal, ids.other, { version: 1, status: "INACTIVE" }, "req"), 404, "NOT_FOUND");
    await expectRouteError(env.admin.update(principal, ids.other, { version: 1, role: "PRACTITIONER" }, "req"), 404, "NOT_FOUND");
    await expectRouteError(env.admin.resetPassword(principal, ids.other, { version: 1 }, "req"), 404, "NOT_FOUND");
    await expectRouteError(env.admin.completeProvisioning(principal, ids.other, "req"), 404, "NOT_FOUND");
    await expectRouteError(env.admin.cancelProvisioning(principal, ids.other, "req"), 404, "NOT_FOUND");
    expect(env.db.get(ids.other)).toMatchObject({ status: "ACTIVE", role: "ADMIN", version: 1 });
    expect(env.authServer.control.calls).toEqual([]);
    // 잠금 요청은 항상 요청자 기관으로만 합니다(본문·토큰의 기관 값을 쓰지 않음).
    expect(env.db.control.lockedIds.every((lockIds) => lockIds[0] === ids.admin)).toBe(true);
  });
});

describe("temporary password", () => {
  it("uses 16 unambiguous characters in four groups with lower, upper and digits", () => {
    for (let index = 0; index < 200; index += 1) {
      const value = generateTemporaryPassword();
      expect(value).toMatch(/^[a-hjkmnp-zA-HJ-NP-Z2-9]{4}(-[a-hjkmnp-zA-HJ-NP-Z2-9]{4}){3}$/);
      expect(value).toMatch(/[a-z]/);
      expect(value).toMatch(/[A-Z]/);
      expect(value).toMatch(/[2-9]/);
    }
  });

  it("drops random bytes that would bias the alphabet", () => {
    let call = 0;
    // 첫 호출은 거부 대상(216 이상)뿐, 다음 호출은 소문자·대문자·숫자를 섞은 값
    const random = (length: number) => { call += 1; return call === 1 ? new Uint8Array(length).fill(250) : Uint8Array.from({ length }, (_, index) => [0, 23, 46][index % 3]); };
    expect(generateTemporaryPassword(random)).toBe("aA2a-A2aA-2aA2-aA2a");
  });
});
