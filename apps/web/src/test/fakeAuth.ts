import { vi } from "vitest";
import { sameSession, setStaffAuthForTest, type SessionChangeListener, type SessionRef, type SignInResult, type StaffAuthService } from "../services/auth";

// 테스트 전용 가짜 직원 인증 연동. 실제 세션 스토어·라우터·HTTP 서비스는 그대로 쓰고 Supabase Auth 호출만 대신합니다.
// 세션 경합·저장소 동작은 실제 SDK로 따로 확인합니다(services/auth.sdk.test.ts, stores/session.sdk.test.ts).
export const TEST_AUTH_USER_ID = "5f0c2a8e-3b1d-4c6e-9a7f-1d2e3f4a5b6c";

let sessionCounter = 0;
const b64url = (value: unknown) => btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** 합성 세션(서명 없는 JWT 형식, sub·session_id만 의미 있음) */
export function fakeSession(authUserId = TEST_AUTH_USER_ID, sessionId = `fake-session-${++sessionCounter}`): SessionRef {
  return { accessToken: `${b64url({ alg: "none" })}.${b64url({ sub: authUserId, session_id: sessionId })}.sig`, authUserId, sessionId };
}

type FakeSignIn = { ok: true } | Extract<SignInResult, { ok: false }>;

export function installFakeStaffAuth(options: { token?: string | null; signInResult?: FakeSignIn; authUserId?: string } = {}) {
  const userId = options.authUserId ?? TEST_AUTH_USER_ID;
  let stored: SessionRef | null = options.token ? fakeSession(userId) : null;
  const listeners = new Set<SessionChangeListener>();
  const service = {
    signIn: vi.fn(async (...credentials: [loginId: string, password: string]): Promise<SignInResult> => {
      void credentials;
      const result = options.signInResult ?? { ok: true };
      if (!result.ok) return result;
      stored = fakeSession(userId);
      return { ok: true, session: stored };
    }),
    cancelPendingSignIn: vi.fn(),
    signOut: vi.fn(async (signOutOptions?: { only?: SessionRef }) => {
      if (!signOutOptions?.only || sameSession(stored, signOutOptions.only)) stored = null;
    }),
    getAccessToken: vi.fn(async () => stored?.accessToken ?? null),
    getSessionUser: vi.fn(async () => stored),
    peekStoredSession: vi.fn(() => stored),
    onSessionChange: vi.fn((listener: SessionChangeListener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    }),
  } satisfies StaffAuthService;
  setStaffAuthForTest(service);
  const emit = (external: boolean) => listeners.forEach((listener) => listener({ external, stored }));
  return {
    service,
    stored: () => stored,
    setToken(value: string | null) { stored = value ? fakeSession(userId) : null; },
    /** 다른 탭 로그아웃: 저장 세션이 사라지고 이 탭에 storage 이벤트가 옵니다. */
    otherTabSignOut() { stored = null; emit(true); },
    /** 다른 탭 로그인(같은 사용자 또는 다른 사용자): 저장 세션이 바뀌고 이 탭에 storage 이벤트가 옵니다. */
    otherTabSignIn(authUserId = userId) { stored = fakeSession(authUserId); emit(true); return stored; },
  };
}
