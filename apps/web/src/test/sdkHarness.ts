import { vi } from "vitest";

// 실제 @supabase/auth-js로 세션 경합을 확인하기 위한 테스트 도구. SDK·저장소(jsdom localStorage)는 그대로 쓰고
// Supabase Auth 네트워크 응답만 흉내 냅니다. 브라우저가 다른 탭에 보내는 storage 이벤트는 jsdom이 만들지 않으므로 직접 보냅니다.

export const sdkTestConfig = { supabaseUrl: "http://127.0.0.1:54321", publishableKey: "sb_publishable_synthetic", authEmailDomain: "staff.outfoot.test" };
export const users = {
  kim: { id: "5f0c2a8e-3b1d-4c6e-9a7f-1d2e3f4a5b6c", email: "practitioner.kim@staff.outfoot.test" },
  park: { id: "6a1d3b9f-4c2e-4d7f-8b10-2e3f4a5b6c7d", email: "admin.park@staff.outfoot.test" },
};

const b64url = (value: unknown) => btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
let sessionCounter = 0;

/** 서명 없는 합성 JWT(sub·session_id만 의미 있음). 실제 서버 검증과 무관하며 세션 식별 테스트용입니다. */
export function syntheticSession(user: { id: string; email: string }, sessionId = `session-${++sessionCounter}`) {
  const now = Math.floor(Date.now() / 1000);
  const accessToken = `${b64url({ alg: "ES256", typ: "JWT" })}.${b64url({ sub: user.id, session_id: sessionId, aud: "authenticated", exp: now + 3600 })}.sig-${sessionId}`;
  return {
    access_token: accessToken, refresh_token: `refresh-${sessionId}`, token_type: "bearer", expires_in: 3600, expires_at: now + 3600,
    user: { id: user.id, aud: "authenticated", role: "authenticated", email: user.email, app_metadata: {}, user_metadata: {}, created_at: "2026-10-03T00:00:00Z" },
  };
}

export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/**
 * Supabase Auth 네트워크 흉내. 로그인은 holdNext()로 응답을 멈출 수 있고, 중단 신호(abort)를 실제 fetch처럼 존중합니다.
 * 로그아웃(/logout) 요청의 Authorization 헤더를 기록합니다.
 */
export function createAuthNetwork() {
  const logouts: string[] = [];
  const passwordRequests: string[] = [];
  /** 로그인 성공 응답으로 발급한 세션 ID(발급 순서) */
  const issuedSessionIds: string[] = [];
  const holds: Array<{ email: string; gate: ReturnType<typeof deferred<Response>> }> = [];
  const holdQueue: Array<{ ignoreAbort: boolean }> = [];
  const accounts = new Map<string, { password: string; user: { id: string; email: string } }>();
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.includes("/logout")) {
      logouts.push(new Headers(init?.headers).get("authorization") ?? "");
      return new Response(null, { status: 204 });
    }
    if (url.includes("grant_type=password")) {
      const body = JSON.parse(String(init?.body ?? "{}")) as { email: string; password: string };
      passwordRequests.push(body.email);
      const account = accounts.get(body.email);
      const respond = () => {
        if (!account || account.password !== body.password) return json(400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
        const issued = syntheticSession(account.user);
        issuedSessionIds.push(JSON.parse(atob(issued.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).session_id);
        return json(200, issued);
      };
      const held = holdQueue.shift();
      if (held) {
        const hold = deferred<Response>();
        const entry = { email: body.email, gate: hold };
        holds.push(entry);
        const signal = init?.signal;
        return new Promise<Response>((resolve, reject) => {
          // 실제 fetch처럼 중단 신호를 존중합니다(중단된 요청은 즉시 실패하고 응답을 만들지 않으며 보류 목록에서 빠짐).
          // ignoreAbort는 "응답이 이미 오는 중이라 중단이 늦은" 경우입니다.
          let aborted = false;
          const onAbort = () => {
            aborted = true;
            const index = holds.indexOf(entry);
            if (index >= 0) holds.splice(index, 1);
            reject(new DOMException("aborted", "AbortError"));
          };
          if (!held.ignoreAbort) {
            if (signal?.aborted) onAbort();
            else signal?.addEventListener("abort", onAbort);
          }
          void hold.promise.then(() => { if (!aborted) resolve(respond()); });
        });
      }
      return respond();
    }
    return json(404, {});
  });
  return {
    fetch: fetcher as unknown as typeof fetch,
    logouts,
    passwordRequests,
    issuedSessionIds,
    addAccount(user: { id: string; email: string }, password = "synthetic-pass-1") { accounts.set(user.email, { password, user }); },
    holdNext(options: { ignoreAbort?: boolean } = {}) { holdQueue.push({ ignoreAbort: options.ignoreAbort ?? false }); },
    /** 멈춘 로그인 응답을 차례로 풉니다. */
    /** 멈춘 로그인 응답을 풉니다. 순서를 지정하지 않으면 가장 먼저 멈춘 것부터 풉니다(email로 특정 요청 지정 가능). */
    releaseHeld(email?: string) {
      const index = email === undefined ? 0 : holds.findIndex((hold) => hold.email === email);
      if (index < 0 || index >= holds.length) return false;
      holds.splice(index, 1)[0].gate.resolve(new Response());
      return true;
    },
    /** 가장 나중에 멈춘 로그인 응답부터 풉니다(응답 순서 역전 재현). */
    releaseLastHeld() {
      const hold = holds.pop();
      hold?.gate.resolve(new Response());
      return Boolean(hold);
    },
    /** 현재 응답을 멈추고 있는 로그인 요청의 이메일 목록 */
    heldEmails() { return holds.map((hold) => hold.email); },
  };
}

/** 다른 탭이 저장소를 바꿨을 때 이 탭이 받는 storage 이벤트를 보냅니다(현재 저장값 기준). */
export function notifyOtherTabChange(key: string) {
  window.dispatchEvent(new StorageEvent("storage", { key, newValue: window.localStorage.getItem(key) }));
}
