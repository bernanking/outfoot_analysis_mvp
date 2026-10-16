import { vi } from "vitest";
import { normalizeLoginId, type AdminUser, type ApiErrorCode, type MeResponse } from "@outfoot/contracts";
import { meResponse, syntheticMe } from "./session";

// 테스트 전용: 관리자 계정관리 API(/admin/users…)를 메모리에서 흉내 냅니다(합성 데이터). 실제 서버 규칙 전체가 아니라
// 화면이 다루는 응답 형식·상태 변화·실패 경로를 재현하는 용도입니다. 실제 규칙은 packages/api-core 테스트와 로컬 통합 검사에서 확인합니다.

const created = "2026-10-01T00:00:00.000Z";
export const seedAdminUsers = (): AdminUser[] => [
  { id: "00000000-0000-4000-8000-000000000011", loginId: "practitioner.kim", displayName: "시술자 김", role: "PRACTITIONER", status: "ACTIVE", passwordChangeRequired: false, authSyncRequired: false, version: 2, createdAt: created },
  { id: "00000000-0000-4000-8000-000000000012", loginId: "practitioner.lee", displayName: "시술자 이", role: "PRACTITIONER", status: "ACTIVE", passwordChangeRequired: false, authSyncRequired: false, version: 2, createdAt: created },
  { id: "00000000-0000-4000-8000-000000000013", loginId: "admin.park", displayName: "관리자 박", role: "ADMIN", status: "ACTIVE", passwordChangeRequired: false, authSyncRequired: false, version: 2, createdAt: created },
  { id: "00000000-0000-4000-8000-000000000014", loginId: "practitioner.choi", displayName: "시술자 최", role: "PRACTITIONER", status: "INACTIVE", passwordChangeRequired: false, authSyncRequired: true, version: 2, createdAt: created },
];

/** 다음 응답 하나를 바꿉니다. data가 있으면 그 성공 응답을(서버에서 동시에 일어난 일을 흉내 낼 때 apply로 상태도 맞춤), 없으면 오류 응답을 돌려줍니다. */
type Override = { status: number; code?: ApiErrorCode; fieldErrors?: Record<string, string>; network?: boolean; data?: unknown; apply?: () => void };
export interface RecordedRequest { method: string; path: string; body: unknown; authorization: string | null }

const errorResponse = (status: number, code: ApiErrorCode, fieldErrors?: Record<string, string>) => new Response(JSON.stringify({
  error: { code, message: `합성 ${code}`, requestId: "req-test", ...(fieldErrors ? { fieldErrors } : {}) },
}), { status, headers: { "content-type": "application/json" } });
const dataResponse = (status: number, data: unknown) => new Response(JSON.stringify({ data }), { status, headers: { "content-type": "application/json" } });

export function installFakeAdminApi(options: { users?: AdminUser[]; me?: MeResponse } = {}) {
  const state = {
    users: options.users ?? seedAdminUsers(),
    me: options.me ?? syntheticMe("ADMIN"),
    requests: [] as RecordedRequest[],
    /** 다음 요청(경로 앞부분·방식 일치) 하나의 응답을 바꿉니다. */
    overrides: [] as Array<{ method: string; pathPrefix: string; override: Override }>,
    /** 인증 서버 동기화 결과(사용 중지·다시 사용 응답의 authSync) */
    authSync: "APPLIED" as "APPLIED" | "FAILED",
    /** 보류할 요청: 값이 있으면 해당 방식·경로의 응답을 release() 때까지 붙잡습니다. */
    hold: null as null | { method: string; pathPrefix: string },
    held: [] as Array<() => void>,
    passwordSeq: 0,
  };
  const nextPassword = () => `Synth-Temp-${String((state.passwordSeq += 1)).padStart(4, "0")}`;
  const find = (id: string) => state.users.find((user) => user.id === id);
  const replace = (user: AdminUser) => { state.users = state.users.map((item) => item.id === user.id ? user : item); return user; };

  async function respond(method: string, path: string, body: Record<string, unknown> | null): Promise<Response> {
    if (path === "/me") return meResponse(state.me);
    const overrideIndex = state.overrides.findIndex((item) => item.method === method && path.startsWith(item.pathPrefix));
    if (overrideIndex !== -1) {
      const [{ override }] = state.overrides.splice(overrideIndex, 1);
      if (override.network) throw new TypeError("synthetic network failure");
      if (override.data !== undefined) {
        override.apply?.();
        return dataResponse(override.status, override.data);
      }
      return errorResponse(override.status, override.code ?? "INTERNAL_ERROR", override.fieldErrors);
    }
    if (method === "GET" && path === "/admin/users") return dataResponse(200, { users: state.users });
    if (method === "GET" && path === "/admin/recent-logins") return dataResponse(200, { users: state.users.map(user => ({ id: user.id, lastLoginAt: null })), source: "AUTH_LOGIN_AUDIT" });
    if (method === "POST" && path === "/admin/users") {
      const loginId = normalizeLoginId(String(body?.loginId ?? ""));
      if (state.users.some((user) => user.loginId === loginId)) return errorResponse(409, "LOGIN_ID_TAKEN");
      const user: AdminUser = {
        id: `00000000-0000-4000-8000-0000000009${String(state.users.length).padStart(2, "0")}`, loginId, displayName: String(body?.displayName ?? ""),
        role: body?.role === "ADMIN" ? "ADMIN" : "PRACTITIONER", status: "ACTIVE", passwordChangeRequired: true, authSyncRequired: false, version: 2, createdAt: created,
      };
      state.users = [...state.users, user];
      return dataResponse(201, { user, temporaryPassword: nextPassword() });
    }
    const match = /^\/admin\/users\/([^/]+)(?:\/(password-reset|provisioning))?$/.exec(path);
    const target = match ? find(match[1]) : undefined;
    if (!match || !target) return errorResponse(404, "NOT_FOUND");
    if (method === "PATCH" && !match[2]) {
      const status = body?.status as AdminUser["status"] | undefined;
      const role = body?.role as AdminUser["role"] | undefined;
      if (status !== undefined) {
        if (target.status === status) {
          const synced = target.authSyncRequired && state.authSync === "APPLIED";
          const user = replace({ ...target, authSyncRequired: synced ? false : target.authSyncRequired });
          return dataResponse(200, { user, changed: false, authSync: target.authSyncRequired ? state.authSync : "NOT_REQUIRED" });
        }
        if (body?.version !== target.version) return errorResponse(409, "VERSION_CONFLICT");
        const user = replace({ ...target, status, version: target.version + 1, authSyncRequired: state.authSync === "FAILED" });
        return dataResponse(200, { user, changed: true, authSync: state.authSync });
      }
      if (target.role === role) return dataResponse(200, { user: target, changed: false, authSync: "NOT_REQUIRED" });
      if (body?.version !== target.version) return errorResponse(409, "VERSION_CONFLICT");
      const user = replace({ ...target, role: role ?? target.role, version: target.version + 1 });
      return dataResponse(200, { user, changed: true, authSync: "NOT_REQUIRED" });
    }
    if (method === "POST" && match[2] === "password-reset") {
      if (body?.version !== target.version) return errorResponse(409, "VERSION_CONFLICT");
      const user = replace({ ...target, passwordChangeRequired: true, version: target.version + 1 });
      return dataResponse(200, { user, temporaryPassword: nextPassword() });
    }
    if (method === "POST" && match[2] === "provisioning") {
      if (target.status !== "PENDING") return errorResponse(409, "INVALID_STATE");
      const user = replace({ ...target, status: "ACTIVE", version: target.version + 1 });
      return dataResponse(200, { user, temporaryPassword: nextPassword() });
    }
    if (method === "DELETE" && match[2] === "provisioning") {
      if (target.status !== "PENDING") return errorResponse(409, "INVALID_STATE");
      state.users = state.users.filter((user) => user.id !== target.id);
      return dataResponse(200, { id: target.id, cancelled: true });
    }
    return errorResponse(405, "METHOD_NOT_ALLOWED");
  }

  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const path = url.pathname.replace(/^\/functions\/v1\/api\/v1/, "");
    const method = (init?.method ?? "GET").toUpperCase();
    const body = typeof init?.body === "string" ? JSON.parse(init.body) as Record<string, unknown> : null;
    const headers = new Headers(init?.headers);
    state.requests.push({ method, path, body, authorization: headers.get("authorization") });
    if (state.hold && method === state.hold.method && path.startsWith(state.hold.pathPrefix)) {
      await new Promise<void>((resolve) => state.held.push(resolve));
    }
    return respond(method, path, body);
  });
  vi.stubGlobal("fetch", fetcher);
  return {
    state,
    fetcher,
    adminRequests: () => state.requests.filter((request) => request.path.startsWith("/admin")),
    failNext: (method: string, pathPrefix: string, override: Override) => state.overrides.push({ method, pathPrefix, override }),
    release: () => state.held.splice(0).forEach((resolve) => resolve()),
  };
}
