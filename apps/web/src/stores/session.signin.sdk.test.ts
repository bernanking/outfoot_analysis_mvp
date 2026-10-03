import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

import { authStorageKey, createStaffAuth, setStaffAuthForTest } from "../services/auth";
import { useSessionStore } from "./session";
import { createAuthNetwork, notifyOtherTabChange, sdkTestConfig, syntheticSession, users } from "../test/sdkHarness";
import { syntheticMe, testApiBaseUrl } from "../test/session";

// T03 1단계 재검토 P1: 로그인 호출의 수명주기(대기·실행·응답 처리) 회귀 테스트.
// 설치된 @supabase/auth-js와 jsdom localStorage를 그대로 쓰고, 중단 신호에 즉시 응답하는 합성 네트워크로 요청 시작·취소·응답 해제 순서를 직접 제어합니다.
// 지연 시간에 기대지 않습니다(요청 수·보류 목록으로 시점을 확인).

const clients: Array<{ stopAutoRefresh(): void }> = [];
function tab(network: ReturnType<typeof createAuthNetwork>, events: Window | null = window) {
  const { service, client } = createStaffAuth(sdkTestConfig, { storage: window.localStorage, fetch: network.fetch, events });
  clients.push(client as unknown as { stopAutoRefresh(): void });
  return service;
}
function setupNetwork() {
  const network = createAuthNetwork();
  network.addAccount(users.kim);
  network.addAccount(users.park);
  return network;
}
const storedUser = () => (JSON.parse(localStorage.getItem(authStorageKey) ?? "null") as { user: { id: string } } | null)?.user.id ?? null;
/** 새 탭(새 SDK 클라이언트)으로 저장 세션을 복원했을 때의 사용자 */
const restoredUser = async (network: ReturnType<typeof createAuthNetwork>) => (await tab(network, null).getSessionUser())?.authUserId ?? null;
/** 다른 탭이 저장 세션을 바꾸거나 지운 상태를 만들고 이 탭에 storage 이벤트를 보냅니다(동기). */
function otherTabStores(user: { id: string; email: string } | null) {
  if (user) localStorage.setItem(authStorageKey, JSON.stringify(syntheticSession(user)));
  else localStorage.removeItem(authStorageKey);
  notifyOtherTabChange(authStorageKey);
}
const settle = (promises: Array<Promise<unknown>>) => Promise.allSettled(promises);

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  vi.stubGlobal("BroadcastChannel", undefined);
  vi.stubEnv("VITE_API_BASE_URL", testApiBaseUrl);
  vi.stubGlobal("fetch", vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    const token = new Headers(init?.headers).get("authorization")?.replace(/^Bearer /, "") ?? "";
    const sub = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub as string;
    return new Response(JSON.stringify({ data: syntheticMe(sub === users.park.id ? "ADMIN" : "PRACTITIONER") }), { status: 200 });
  }));
});
afterEach(() => {
  clients.splice(0).forEach((client) => client.stopAutoRefresh());
  localStorage.clear();
});

describe("로그인 A → B가 A의 종료를 기다림 → 취소 → A 종료", () => {
  it("인증 연동: 대기 중인 B도 로그아웃으로 취소되어 요청을 보내지 않고 세션을 저장하지 않는다", async () => {
    const network = setupNetwork();
    const service = tab(network, null);
    network.holdNext();
    const pA = service.signIn("practitioner.kim", "synthetic-pass-1");
    await vi.waitFor(() => expect(network.heldEmails()).toEqual([users.kim.email]));
    const pB = service.signIn("practitioner.kim", "synthetic-pass-1");
    await service.signOut();
    const [a, b] = await settle([pA, pB]);
    expect(network.passwordRequests.length).toBe(1);
    expect(a).toMatchObject({ value: { ok: false, reason: "CANCELLED" } });
    expect(b).toMatchObject({ value: { ok: false, reason: "CANCELLED" } });
    expect(localStorage.getItem(authStorageKey)).toBeNull();
    expect(await restoredUser(network)).toBeNull();
    // 취소 뒤 정상 로그인은 교착 없이 끝납니다.
    await expect(service.signIn("practitioner.kim", "synthetic-pass-1")).resolves.toMatchObject({ ok: true });
    expect(storedUser()).toBe(users.kim.id);
  });

  it("세션 스토어: 로그인 A 대기 중 로그인 B를 시작하고 로그아웃하면 저장 세션이 남지 않고 새 클라이언트에서도 복원되지 않는다", async () => {
    const network = setupNetwork();
    setStaffAuthForTest(tab(network));
    const session = useSessionStore();
    network.holdNext();
    const pA = session.login("practitioner.kim", "synthetic-pass-1");
    await vi.waitFor(() => expect(network.heldEmails().length).toBe(1));
    const pB = session.login("admin.park", "synthetic-pass-1");
    await session.logout();
    const requestsAtLogout = network.passwordRequests.length;
    await settle([pA, pB]);
    expect(requestsAtLogout).toBe(1);
    expect(network.passwordRequests.length).toBe(1);
    expect(session.status).toBe("anonymous");
    expect(localStorage.getItem(authStorageKey)).toBeNull();
    expect(await restoredUser(network)).toBeNull();
    await expect(session.login("practitioner.kim", "synthetic-pass-1")).resolves.toEqual({ ok: true });
  });

  it.each([
    ["다른 탭 로그아웃", null],
    ["다른 탭 사용자 교체", users.park],
  ])("세션 스토어: 같은 대기 상태에서 %s → 대기 중인 B도 무효, 다른 탭의 세션은 그대로", async (_label, otherUser) => {
    const network = setupNetwork();
    setStaffAuthForTest(tab(network));
    const session = useSessionStore();
    network.holdNext();
    const pA = session.login("practitioner.kim", "synthetic-pass-1");
    await vi.waitFor(() => expect(network.heldEmails().length).toBe(1));
    const pB = session.login("practitioner.kim", "synthetic-pass-1");
    otherTabStores(otherUser);
    const otherSession = localStorage.getItem(authStorageKey);
    await settle([pA, pB]);
    expect(network.passwordRequests.length).toBe(1);
    expect(session.status).not.toBe("authenticated");
    expect(localStorage.getItem(authStorageKey)).toBe(otherSession);
    expect(await restoredUser(network)).toBe(otherUser?.id ?? null);
  });
});

describe("로그인 3건 연속 → 최신 요청 하나만 실행, 응답 순서가 바뀌어도 최신 결과만 남음", () => {
  it.each([
    ["같은 사용자 재로그인", "practitioner.kim", "synthetic-pass-1", users.kim.id],
    ["다른 사용자 로그인", "admin.park", "synthetic-pass-1", users.park.id],
    ["최신 로그인 실패", "admin.park", "wrong-pass-1", null],
  ])("인증 연동: %s", async (_label, latestId, latestPassword, expectedUser) => {
    const network = setupNetwork();
    const service = tab(network, null);
    network.holdNext();
    network.holdNext();
    network.holdNext();
    const pA = service.signIn("practitioner.kim", "synthetic-pass-1");
    await vi.waitFor(() => expect(network.heldEmails().length).toBe(1));
    const pB = service.signIn("practitioner.kim", "synthetic-pass-1");
    const pC = service.signIn(latestId, latestPassword);
    // A는 중단되고, 그 뒤 대기자 중 최신(C) 하나만 요청을 보냅니다.
    await vi.waitFor(() => expect(network.passwordRequests.length).toBe(2));
    expect(network.heldEmails()).toEqual([`${latestId}@staff.outfoot.test`]);
    // 응답 순서 역전: 나중에 멈춘 것(최신)부터 풀고, 남은 것이 있으면 모두 풉니다.
    while (network.releaseLastHeld()) { /* 남은 보류 응답 해제 */ }
    const [a, b, c] = await settle([pA, pB, pC]);
    expect(a).toMatchObject({ value: { ok: false, reason: "CANCELLED" } });
    expect(b).toMatchObject({ value: { ok: false, reason: "CANCELLED" } });
    expect(c).toMatchObject({ value: { ok: expectedUser !== null } });
    expect(network.passwordRequests.length).toBe(2);
    expect(storedUser()).toBe(expectedUser);
    expect(await restoredUser(network)).toBe(expectedUser);
  });

  it("세션 스토어: 세 번 연속 로그인하면 최신 로그인만 인증되고 이전 결과는 밀림으로 끝난다", async () => {
    const network = setupNetwork();
    setStaffAuthForTest(tab(network));
    const session = useSessionStore();
    network.holdNext();
    network.holdNext();
    const pA = session.login("practitioner.kim", "synthetic-pass-1");
    await vi.waitFor(() => expect(network.heldEmails().length).toBe(1));
    const pB = session.login("practitioner.kim", "synthetic-pass-1");
    const pC = session.login("admin.park", "synthetic-pass-1");
    await vi.waitFor(() => expect(network.passwordRequests.length).toBe(2));
    while (network.releaseLastHeld()) { /* 남은 보류 응답 해제 */ }
    const [a, b, c] = await settle([pA, pB, pC]);
    expect(a).toMatchObject({ value: { ok: false, reason: "SUPERSEDED" } });
    expect(b).toMatchObject({ value: { ok: false, reason: "SUPERSEDED" } });
    expect(c).toMatchObject({ value: { ok: true } });
    expect(session.role).toBe("ADMIN");
    expect(storedUser()).toBe(users.park.id);
  });

  it("인증 연동: 응답이 이미 오는 중이라 중단이 늦은 A가 최신 로그인 뒤에 도착해도 덮어쓰지 않는다", async () => {
    const network = setupNetwork();
    const service = tab(network, null);
    network.holdNext({ ignoreAbort: true });
    network.holdNext();
    const pA = service.signIn("practitioner.kim", "synthetic-pass-1");
    await vi.waitFor(() => expect(network.heldEmails().length).toBe(1));
    const pB = service.signIn("admin.park", "synthetic-pass-1");
    // B는 A가 끝날 때까지 요청을 보내지 않습니다. A 응답이 도착(중단 무시)해 끝난 뒤 B가 요청합니다.
    expect(network.passwordRequests.length).toBe(1);
    network.releaseHeld(users.kim.email);
    await vi.waitFor(() => expect(network.passwordRequests.length).toBe(2));
    network.releaseHeld(users.park.email);
    const [a, b] = await settle([pA, pB]);
    expect(a).toMatchObject({ value: { ok: false, reason: "CANCELLED" } });
    expect(b).toMatchObject({ value: { ok: true } });
    expect(storedUser()).toBe(users.park.id);
    expect(await restoredUser(network)).toBe(users.park.id);
  });
});

describe("입력 검증 실패도 이전 로그인 시도를 취소함(재검토 P1)", () => {
  const invalidInputs: Array<[string, string, string]> = [
    ["아이디 형식 오류", "admin park", "synthetic-pass-1"],
    ["빈 비밀번호", "practitioner.kim", ""],
  ];

  it.each(invalidInputs.flatMap(([label, id, pw]) => [false, true].map((late) => [`${label}${late ? "·중단 늦음" : ""}`, id, pw, late] as const)))(
    "인증 연동: A 실행 중 → 최신 시도 %s → 서버 요청 없이 INVALID_CREDENTIALS, A 취소·미저장",
    async (_label, invalidId, invalidPassword, lateAbort) => {
      const network = setupNetwork();
      const service = tab(network, null);
      network.holdNext({ ignoreAbort: lateAbort });
      const pA = service.signIn("practitioner.kim", "synthetic-pass-1");
      await vi.waitFor(() => expect(network.heldEmails().length).toBe(1));
      // 입력 오류는 이전 시도 종료를 기다리지 않고 바로 답합니다(A는 아직 보류 중일 수 있음).
      await expect(service.signIn(invalidId, invalidPassword)).resolves.toEqual({ ok: false, reason: "INVALID_CREDENTIALS" });
      expect(network.passwordRequests.length).toBe(1);
      network.releaseHeld(users.kim.email);
      await expect(pA).resolves.toEqual({ ok: false, reason: "CANCELLED" });
      expect(localStorage.getItem(authStorageKey)).toBeNull();
      expect(await restoredUser(network)).toBeNull();
      await expect(service.signIn("admin.park", "synthetic-pass-1")).resolves.toMatchObject({ ok: true });
      expect(storedUser()).toBe(users.park.id);
    },
  );

  it.each(invalidInputs)("인증 연동: A 실행 → B 종료 대기 → 최신 C %s → B도 요청하지 않음", async (_label, invalidId, invalidPassword) => {
    const network = setupNetwork();
    const service = tab(network, null);
    network.holdNext();
    const pA = service.signIn("practitioner.kim", "synthetic-pass-1");
    await vi.waitFor(() => expect(network.heldEmails().length).toBe(1));
    const pB = service.signIn("admin.park", "synthetic-pass-1");
    const pC = service.signIn(invalidId, invalidPassword);
    const [a, b, c] = await settle([pA, pB, pC]);
    expect(a).toMatchObject({ value: { ok: false, reason: "CANCELLED" } });
    expect(b).toMatchObject({ value: { ok: false, reason: "CANCELLED" } });
    expect(c).toMatchObject({ value: { ok: false, reason: "INVALID_CREDENTIALS" } });
    expect(network.passwordRequests.length).toBe(1);
    expect(localStorage.getItem(authStorageKey)).toBeNull();
    expect(await restoredUser(network)).toBeNull();
    await expect(service.signIn("practitioner.kim", "synthetic-pass-1")).resolves.toMatchObject({ ok: true });
  });

  it.each(invalidInputs)("세션 스토어: A 실행 → B 대기 → C %s → 화면·새 스토어 모두 미인증", async (_label, invalidId, invalidPassword) => {
    const network = setupNetwork();
    setStaffAuthForTest(tab(network));
    const session = useSessionStore();
    network.holdNext();
    const pA = session.login("practitioner.kim", "synthetic-pass-1");
    await vi.waitFor(() => expect(network.heldEmails().length).toBe(1));
    const pB = session.login("admin.park", "synthetic-pass-1");
    const pC = session.login(invalidId, invalidPassword);
    const [a, b, c] = await settle([pA, pB, pC]);
    expect(a).toMatchObject({ value: { ok: false, reason: "SUPERSEDED" } });
    expect(b).toMatchObject({ value: { ok: false, reason: "SUPERSEDED" } });
    expect(c).toMatchObject({ value: { ok: false, reason: "INVALID_CREDENTIALS" } });
    expect(network.passwordRequests.length).toBe(1);
    expect(session.status).not.toBe("authenticated");
    // 새 클라이언트·새 스토어로 복원해도 로그인되지 않습니다.
    setActivePinia(createPinia());
    setStaffAuthForTest(tab(network));
    await useSessionStore().ensureRestored();
    expect(useSessionStore().status).toBe("anonymous");
    await expect(useSessionStore().login("practitioner.kim", "synthetic-pass-1")).resolves.toEqual({ ok: true });
  });

  it("다른 탭의 별도 세션은 이전 시도 취소·입력 오류 뒤에도 그대로 남는다", async () => {
    const network = setupNetwork();
    const service = tab(network, null);
    otherTabStores(users.park);
    const parkSession = localStorage.getItem(authStorageKey);
    network.holdNext({ ignoreAbort: true });
    const pA = service.signIn("practitioner.kim", "synthetic-pass-1");
    await vi.waitFor(() => expect(network.heldEmails().length).toBe(1));
    await expect(service.signIn("admin park", "synthetic-pass-1")).resolves.toEqual({ ok: false, reason: "INVALID_CREDENTIALS" });
    network.releaseHeld(users.kim.email);
    await expect(pA).resolves.toEqual({ ok: false, reason: "CANCELLED" });
    expect(localStorage.getItem(authStorageKey)).toBe(parkSession);
    expect(await restoredUser(network)).toBe(users.park.id);
  });
});
