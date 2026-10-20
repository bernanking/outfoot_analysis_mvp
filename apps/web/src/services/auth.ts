import {createNodeStaffAuth} from './nodeAuth';
import { AuthClient, isAuthRetryableFetchError, type SupportedStorage } from "@supabase/auth-js";
import { loginIdSchema, loginIdToAuthEmail, normalizeLoginId } from "@outfoot/contracts";
import { isNodeWeb, WebConfigError, readAuthConfig, type AuthConfig } from "./config";

// 직원 로그인 연동(Supabase Auth). 화면·스토어는 이 모듈의 StaffAuthService만 쓰고 SDK를 직접 쓰지 않습니다.
// - Supabase SDK는 로그인·로그아웃·세션 복원·토큰 갱신에만 씁니다. 업무 데이터(Data API)·Storage 클라이언트는 만들지 않습니다(@supabase/auth-js만 사용).
// - 로그인 아이디는 공용 계약의 규칙(P20·P24 제안, O13 전)으로 정규화해 내부 인증 이메일로 바꿉니다. 비밀번호 검증은 Supabase Auth가 합니다.
// - 세션은 브라우저 localStorage(키 outfoot-staff-auth)에 보관해 새로고침 후 복원합니다. 권한 판단은 세션이 아니라 /me(업무 DB 현재 값)로 합니다.
// - SDK 내부 메서드에는 의존하지 않고 공개 옵션(storage·fetch)·공개 API(signInWithPassword·getSession·onAuthStateChange·admin.signOut)만 씁니다.
//
// 세션 식별(T03 1단계 재검토 보완): 세션은 "인증 사용자 ID + 접근 토큰의 session_id 클레임"으로 구분합니다. 토큰 갱신은 같은 세션,
// 같은 사용자의 새 로그인은 다른 세션입니다. 토큰 내용은 비교용으로만 읽으며(서명 확인 아님) 인증 판단에 쓰지 않습니다.

export type SignInFailure = "INVALID_CREDENTIALS" | "ACCOUNT_DISABLED" | "RATE_LIMITED" | "NETWORK" | "UNAVAILABLE" | "CANCELLED";

/** 하나의 로그인 세션. accessToken은 그 시점의 토큰이며 갱신되면 바뀝니다(같은 세션 여부는 sameSession으로 비교). */
export interface SessionRef {
  /** Cookie transport carries no JS-accessible authentication credential. */
  transport?: "cookie";
  accessToken: string;
  authUserId: string;
  sessionId: string | null;
}
export type SignInResult = { ok: true; session: SessionRef } | { ok: false; reason: SignInFailure };
/** 저장 세션 변화. external은 다른 탭에서 바뀐 경우(표준 storage 이벤트), stored는 바뀐 뒤의 저장 세션입니다. */
export interface SessionChange {
  external: boolean;
  stored: SessionRef | null;
}
export type SessionChangeListener = (change: SessionChange) => void;

/**
 * 세션은 남아 있지만 토큰 갱신이 네트워크·서버(5xx) 문제로 실패해 지금 토큰을 줄 수 없음. 인증 무효(세션 없음)와 구분하며,
 * 받는 쪽은 세션을 끝내지 않고 장애로 처리합니다.
 */
export class StaffAuthUnavailableError extends Error {
  constructor() {
    super("로그인 상태를 지금 확인하지 못했습니다.");
    this.name = "StaffAuthUnavailableError";
  }
}

export interface StaffAuthService {
  /**
   * 로그인합니다. 대기 중이거나 실행 중인 이전 로그인 시도는 취소되고, 한 번에 최신 시도 하나만 요청을 보냅니다.
   * 취소된 시도는 요청을 보내지 않거나 중단되며, 늦게 온 응답도 세션을 저장·덮어쓰지 못합니다(CANCELLED).
   */
  signIn(loginId: string, password: string): Promise<SignInResult>;
  /** 대기 중·실행 중인 로그인 시도를 모두 취소합니다(동기). 응답이 늦게 와도 그 세션은 저장되지 않고, 이미 저장됐으면 그 세션일 때만 지웁니다. */
  cancelPendingSignIn(): void;
  /**
   * only가 없으면(사용자 로그아웃) 진행 중 로그인을 취소하고 이 브라우저의 저장 세션을 지웁니다.
   * only가 있으면(자동 종료) 저장 세션이 그 세션일 때만 지웁니다(다른 탭·새 로그인의 세션은 건드리지 않음).
   * 지운 세션은 늦은 갱신으로도 다시 저장되지 않으며, 서버에는 그 세션의 토큰으로 종료(scope: local)를 요청하되 기다리지 않습니다.
   * 서버 요청이 실패하면 서버 쪽 세션·갱신 토큰은 남을 수 있고, 이미 발급된 접근 토큰은 만료까지 서명상 유효합니다.
   */
  signOut(options?: { only?: SessionRef }): Promise<void>;
  /**
   * 현재 접근 토큰. 만료가 가까우면 갱신합니다. 세션이 없거나 갱신이 거절되면(세션 종료) null,
   * 갱신이 네트워크·서버 장애로 실패하면 StaffAuthUnavailableError를 던집니다.
   */
  getAccessToken(): Promise<string | null>;
  /** 현재 세션(필요하면 갱신). 세션이 없으면 null, 장애면 StaffAuthUnavailableError입니다. */
  getSessionUser(): Promise<SessionRef | null>;
  /** 저장 세션을 갱신 없이 그대로 읽습니다(동기, 비교용). */
  peekStoredSession(): SessionRef | null;
  /** 저장 세션 변화를 받습니다. 리스너는 짧게 동기 처리하고 SDK 비동기 메서드를 부르지 않아야 합니다(SDK가 콜백을 순서대로 기다림). */
  onSessionChange(listener: SessionChangeListener): () => void;
}

export type AuthClientLike = Pick<InstanceType<typeof AuthClient>, "signInWithPassword" | "getSession" | "onAuthStateChange"> & {
  admin: Pick<InstanceType<typeof AuthClient>["admin"], "signOut">;
};

export const authStorageKey = "outfoot-staff-auth";

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
    const json = new TextDecoder().decode(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)));
    const payload: unknown = JSON.parse(json);
    return payload !== null && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** 접근 토큰만으로 세션을 식별합니다(sub·session_id). 형식이 다르면 null입니다. */
export function sessionRefFromAccessToken(accessToken: string | null | undefined): SessionRef | null {
  if (!accessToken) return null;
  const payload = decodeJwtPayload(accessToken);
  const sub = payload?.sub;
  if (typeof sub !== "string" || sub.length === 0) return null;
  const sessionId = typeof payload?.session_id === "string" ? payload.session_id : null;
  return { accessToken, authUserId: sub, sessionId };
}

/** SDK 세션 객체(저장 형식·응답 형식)에서 세션을 식별합니다. */
export function sessionRefFromSession(value: unknown): SessionRef | null {
  if (value === null || typeof value !== "object") return null;
  const session = value as { access_token?: unknown; user?: { id?: unknown } | null };
  if (typeof session.access_token !== "string") return null;
  const fromToken = sessionRefFromAccessToken(session.access_token);
  const userId = typeof session.user?.id === "string" ? session.user.id : fromToken?.authUserId;
  if (!userId) return null;
  return { accessToken: session.access_token, authUserId: userId, sessionId: fromToken?.sessionId ?? null };
}

const sessionKey = (ref: SessionRef) => `${ref.authUserId}:${ref.sessionId ?? `token:${ref.accessToken}`}`;

/** 같은 로그인 세션인지(같은 사용자·같은 session_id). 토큰 갱신으로 접근 토큰이 바뀌어도 같은 세션입니다. */
export function sameSession(a: SessionRef | null | undefined, b: SessionRef | null | undefined): boolean {
  return Boolean(a && b) && sessionKey(a!) === sessionKey(b!);
}

/**
 * 세션 저장소 경계. SDK의 공개 옵션 storage로 넘기며, 끝낸 세션(로그아웃·자동 종료·취소된 로그인)이 다시 저장되지 않게 거부합니다.
 * 세션 단위로 거부하므로 다른 세션(다른 탭의 로그인, 새 로그인)과 그 갱신은 그대로 저장됩니다.
 */
export interface SessionStorageGuard {
  storage: SupportedStorage;
  peek(): SessionRef | null;
  /** 이 세션은 앞으로 저장하지 않습니다(늦은 갱신·취소된 로그인 응답). */
  reject(ref: SessionRef): void;
  /** 저장 세션이 ref와 같은 세션이면 세션 키를 지웁니다. 지웠으면 true입니다. */
  clearIf(ref: SessionRef): boolean;
  /** 세션 키(접두사 포함)를 모두 지웁니다. */
  clearAll(): void;
}

export function createSessionStorageGuard(base: Storage, storageKey = authStorageKey): SessionStorageGuard {
  const rejected = new Set<string>();
  const owns = (key: string) => key === storageKey || key.startsWith(`${storageKey}-`);
  const parse = (raw: string | null): SessionRef | null => {
    try {
      return raw === null ? null : sessionRefFromSession(JSON.parse(raw));
    } catch {
      return null;
    }
  };
  const clearAll = () => {
    const keys: string[] = [];
    for (let index = 0; index < base.length; index += 1) {
      const key = base.key(index);
      if (key !== null && owns(key)) keys.push(key);
    }
    keys.forEach((key) => base.removeItem(key));
  };
  return {
    storage: {
      getItem: (key) => base.getItem(key),
      setItem: (key, value) => {
        if (key === storageKey) {
          const ref = parse(value);
          if (ref && rejected.has(sessionKey(ref))) return;
        }
        base.setItem(key, value);
      },
      removeItem: (key) => base.removeItem(key),
    },
    peek: () => parse(base.getItem(storageKey)),
    reject(ref) {
      rejected.add(sessionKey(ref));
      // 오래 쓰는 탭에서 끝없이 쌓이지 않게 최근 것만 둡니다(끝낸 세션의 늦은 응답은 수 초~수십 초 안에 옵니다).
      if (rejected.size > 50) rejected.delete(rejected.values().next().value!);
    },
    clearIf(ref) {
      if (!sameSession(parse(base.getItem(storageKey)), ref)) return false;
      clearAll();
      return true;
    },
    clearAll,
  };
}

interface SignInAttempt {
  controller: AbortController;
  cancelled: boolean;
  /** 이 로그인 요청에 서버가 발급한 세션(응답을 SDK에 넘기기 전에 기록) */
  issued: SessionRef | null;
  /** 이 시도가 끝났을 때(실행하지 않고 끝난 경우 포함) 풀립니다. */
  settled: Promise<void>;
  settle: () => void;
}

/**
 * 로그인 시도의 수명주기 추적(공개 옵션 fetch로 연결). 로그인 호출이 시작되는 순간부터 시도 단위를 두고 대기·실행·응답 처리까지 취소 여부를 봅니다.
 * - 새 시도를 등록하면 대기 중인 이전 시도와 실행 중인 시도를 모두 취소합니다.
 * - 한 번에 하나만 실행합니다. 대기자는 실행 중인 시도가 끝난 뒤 자신이 최신이고 취소되지 않았을 때만 실행하므로,
 *   여러 대기자가 함께 깨어나도 최신 시도 하나만 요청을 보냅니다.
 * - 로그인(grant_type=password) 요청에 실행 중인 시도의 중단 신호를 붙이고, 응답을 SDK에 넘기기 전에 발급된 세션을 기록합니다.
 *   취소된 시도는 중단하며, 응답이 이미 왔으면 그 세션의 저장을 거부합니다.
 */
export function createSignInTracker(baseFetch: typeof fetch, guard: SessionStorageGuard) {
  let latest: SignInAttempt | null = null;
  let running: SignInAttempt | null = null;
  const cancel = (attempt: SignInAttempt | null) => {
    if (!attempt || attempt.cancelled) return;
    attempt.cancelled = true;
    attempt.controller.abort();
    if (attempt.issued) guard.reject(attempt.issued);
  };
  const trackedFetch: typeof fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.includes("grant_type=password")) return baseFetch(input, init);
    const attempt = running;
    if (!attempt || attempt.cancelled) throw new DOMException("로그인 요청이 취소되었습니다.", "AbortError");
    const response = await baseFetch(input, { ...init, signal: attempt.controller.signal });
    if (response.ok) {
      attempt.issued = sessionRefFromSession(await response.clone().json().catch(() => null));
      if (attempt.cancelled && attempt.issued) guard.reject(attempt.issued);
    }
    return response;
  };
  return {
    fetch: trackedFetch,
    /** 새 로그인 시도를 등록합니다. 대기 중이거나 실행 중인 이전 시도는 모두 취소됩니다. */
    register(): SignInAttempt {
      cancel(latest);
      cancel(running);
      let settle!: () => void;
      const settled = new Promise<void>((resolve) => { settle = resolve; });
      latest = { controller: new AbortController(), cancelled: false, issued: null, settled, settle };
      return latest;
    },
    /** 실행 중인 시도가 끝날 때까지 기다린 뒤, 이 시도가 최신이고 취소되지 않았으면 실행 권한을 받습니다(true). */
    async acquire(attempt: SignInAttempt): Promise<boolean> {
      while (running && running !== attempt) {
        await running.settled;
        if (attempt.cancelled) return false;
      }
      if (attempt.cancelled || latest !== attempt) return false;
      running = attempt;
      return true;
    },
    finish(attempt: SignInAttempt) {
      if (running === attempt) running = null;
      if (latest === attempt) latest = null;
      attempt.settle();
    },
    /** 대기 중·실행 중인 시도를 모두 취소하고 실행 중이던 시도를 돌려줍니다(없으면 null). */
    cancelAll(): SignInAttempt | null {
      const wasRunning = running;
      cancel(latest);
      cancel(running);
      return wasRunning;
    },
  };
}
export type SignInTracker = ReturnType<typeof createSignInTracker>;

export function createAuthClient(config: AuthConfig, guard: SessionStorageGuard, fetchImpl?: typeof fetch): AuthClientLike {
  return new AuthClient({
    url: `${config.supabaseUrl}/auth/v1`,
    headers: { apikey: config.publishableKey },
    storageKey: authStorageKey,
    storage: guard.storage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    ...(fetchImpl ? { fetch: fetchImpl } : {}),
  });
}

export function createStaffAuthService(
  config: Pick<AuthConfig, "authEmailDomain">,
  client: AuthClientLike,
  guard: SessionStorageGuard,
  events: Pick<Window, "addEventListener" | "removeEventListener"> | null = typeof window === "undefined" ? null : window,
  tracker: SignInTracker = createSignInTracker((input, init) => fetch(input, init), guard),
): StaffAuthService {
  // 저장 세션을 읽습니다(만료가 가까우면 SDK가 갱신). 재시도 가능한 갱신 실패(네트워크·5xx)는 장애로, 그 밖의 오류는 세션 없음으로 봅니다.
  async function readSession() {
    let result: Awaited<ReturnType<AuthClientLike["getSession"]>>;
    try {
      result = await client.getSession();
    } catch {
      throw new StaffAuthUnavailableError();
    }
    if (result.error) {
      if (isAuthRetryableFetchError(result.error)) throw new StaffAuthUnavailableError();
      return null;
    }
    return result.data.session;
  }

  // 끝낸 세션의 서버 쪽 종료 요청(그 세션 자신의 토큰). 기다리지 않으며 실패해도 브라우저 쪽 처리에는 영향이 없습니다.
  const endOnServer = (ref: SessionRef) => {
    void client.admin.signOut(ref.accessToken, "local").catch(() => undefined);
  };

  // 취소된 로그인이 세션을 만들었으면 다시 저장되지 않게 하고, 이미 저장됐으면 그 세션일 때만 지웁니다.
  const discard = (ref: SessionRef | null) => {
    if (!ref) return;
    guard.reject(ref);
    guard.clearIf(ref);
    endOnServer(ref);
  };

  // 대기 중·실행 중인 로그인을 모두 취소합니다. 실행 중이던 시도가 이미 세션을 저장했으면 그 세션일 때만 지웁니다.
  const cancelPendingSignIn = () => {
    const wasRunning = tracker.cancelAll();
    if (wasRunning?.issued) guard.clearIf(wasRunning.issued);
  };

  return {
    async signIn(loginId, password) {
      // 호출 시작부터 시도로 등록합니다. 입력이 잘못된 호출도 새 로그인 시도이므로 대기·실행 중인 이전 시도를 모두 취소합니다.
      const attempt = tracker.register();
      try {
        const normalized = normalizeLoginId(loginId);
        // 형식이 맞지 않는 아이디·빈 비밀번호는 서버에 보내지 않고, 이전 시도 종료를 기다리지 않고 바로 잘못된 로그인 정보로 답합니다.
        if (!loginIdSchema.safeParse(normalized).success || password.length === 0) return { ok: false, reason: "INVALID_CREDENTIALS" };
        // 실행 중인 시도가 끝난 뒤 이 시도가 여전히 최신이고 취소되지 않았을 때만 요청을 보냅니다.
        if (!(await tracker.acquire(attempt))) return { ok: false, reason: "CANCELLED" };
        const { data, error } = await client.signInWithPassword({ email: loginIdToAuthEmail(normalized, config.authEmailDomain), password });
        if (attempt.cancelled) {
          discard(attempt.issued ?? sessionRefFromSession(data.session));
          return { ok: false, reason: "CANCELLED" };
        }
        if (!error) {
          const session = sessionRefFromSession(data.session);
          return session ? { ok: true, session } : { ok: false, reason: "UNAVAILABLE" };
        }
        if (isAuthRetryableFetchError(error)) return { ok: false, reason: "NETWORK" };
        if (error.code === "invalid_credentials") return { ok: false, reason: "INVALID_CREDENTIALS" };
        if (error.code === "user_banned") return { ok: false, reason: "ACCOUNT_DISABLED" };
        if (error.status === 429 || error.code === "over_request_rate_limit") return { ok: false, reason: "RATE_LIMITED" };
        return { ok: false, reason: "UNAVAILABLE" };
      } catch {
        return { ok: false, reason: attempt.cancelled ? "CANCELLED" : "NETWORK" };
      } finally {
        tracker.finish(attempt);
      }
    },
    cancelPendingSignIn,
    async signOut(options) {
      const only = options?.only;
      if (only) {
        // 자동 종료: 그 세션만 끝냅니다. 저장소가 이미 다른 세션이면 저장소는 그대로 둡니다.
        guard.reject(only);
        guard.clearIf(only);
        endOnServer(only);
        return;
      }
      // 사용자 로그아웃: 진행 중 로그인을 취소하고 이 브라우저의 저장 세션을 지웁니다(토큰 갱신·서버 응답과 무관).
      cancelPendingSignIn();
      const stored = guard.peek();
      if (stored) guard.reject(stored);
      guard.clearAll();
      if (stored) endOnServer(stored);
    },
    async getAccessToken() {
      const session = await readSession();
      return session?.access_token ?? null;
    },
    async getSessionUser() {
      return sessionRefFromSession(await readSession());
    },
    peekStoredSession() {
      return guard.peek();
    },
    onSessionChange(listener) {
      // 이 탭의 SDK 알림(갱신·로그인 저장·세션 삭제): 저장소를 동기로 다시 읽어 넘깁니다(SDK 메서드를 부르지 않음).
      const { data } = client.onAuthStateChange((event) => {
        if (event === "INITIAL_SESSION") return;
        listener({ external: false, stored: guard.peek() });
      });
      // 다른 탭이 저장 세션을 지우거나 바꾼 경우(표준 storage 이벤트, 바꾼 탭 자신에게는 오지 않음).
      const parseStored = (raw: string | null): SessionRef | null => {
        try {
          return raw === null ? null : sessionRefFromSession(JSON.parse(raw));
        } catch {
          return null;
        }
      };
      const onStorage = (event: StorageEvent) => {
        if (event.key !== null && event.key !== authStorageKey) return;
        listener({ external: true, stored: event.key === null ? null : parseStored(event.newValue) });
      };
      events?.addEventListener("storage", onStorage);
      return () => {
        data.subscription.unsubscribe();
        events?.removeEventListener("storage", onStorage);
      };
    },
  };
}

/** 저장소·네트워크를 받아 저장 경계·로그인 추적·SDK 클라이언트·연동을 함께 만듭니다(앱과 실제 SDK 테스트가 같은 조립을 씀). */
export function createStaffAuth(
  config: AuthConfig,
  options: { storage: Storage; fetch?: typeof fetch; events?: Pick<Window, "addEventListener" | "removeEventListener"> | null },
) {
  const guard = createSessionStorageGuard(options.storage);
  const tracker = createSignInTracker(options.fetch ?? ((input, init) => fetch(input, init)), guard);
  const client = createAuthClient(config, guard, tracker.fetch);
  const service = createStaffAuthService(config, client, guard, options.events === undefined ? window : options.events, tracker);
  return { service, client, guard };
}

let current: StaffAuthService | null = null;

/** 앱의 직원 인증 연동. 처음 쓸 때 공개 설정을 읽어 만들며, 설정이 없으면 WebConfigError를 던집니다. */
export function staffAuth(): StaffAuthService {
  if(isNodeWeb()) {
    if(!current){if(!navigator.locks)throw new WebConfigError("NODE_BROWSER_LOCKS_REQUIRED");current=createNodeStaffAuth({storage:window.localStorage,channel:new BroadcastChannel('outfoot-node-auth')});}
    return current;
  }
  if (!current) current = createStaffAuth(readAuthConfig(), { storage: window.localStorage }).service;
  return current;
}

/** 테스트에서 연동을 넣거나(null이면) 초기화합니다. */
export function setStaffAuthForTest(service: StaffAuthService | null): void {
  current = service;
}
