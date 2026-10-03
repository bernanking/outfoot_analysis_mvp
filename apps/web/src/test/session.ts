import { vi } from "vitest";
import { setActivePinia, type Pinia } from "pinia";
import type { MeResponse, StaffRole } from "@outfoot/contracts";

import { useSessionStore } from "../stores/session";
import { installFakeStaffAuth } from "./fakeAuth";

// 테스트 전용: 합성 seed 직원(같은 ID·이름)으로 로그인한 세션을 만듭니다.
// 스토어를 직접 바꾸지 않고 실제 login() 흐름(가짜 인증 연동 + /me 응답)을 거쳐, 라우터의 /me 재확인도 같은 응답을 받습니다.
export const testApiBaseUrl = "http://127.0.0.1:54321/functions/v1/api/v1";

export function syntheticMe(role: StaffRole = "PRACTITIONER"): MeResponse {
  const organization = { id: "00000000-0000-4000-8000-000000000001", name: "OUTFOOT 합성 기관" };
  return role === "ADMIN"
    ? { user: { id: "00000000-0000-4000-8000-000000000013", loginId: "admin.park", displayName: "관리자 박", role, status: "ACTIVE", passwordChangeRequired: false }, organization }
    : { user: { id: "00000000-0000-4000-8000-000000000011", loginId: "practitioner.kim", displayName: "시술자 김", role, status: "ACTIVE", passwordChangeRequired: false }, organization };
}

export const meResponse = (me: MeResponse) => new Response(JSON.stringify({ data: me }), { status: 200, headers: { "content-type": "application/json" } });

export async function signInForTest(pinia: Pinia, role: StaffRole = "PRACTITIONER") {
  setActivePinia(pinia);
  const me = syntheticMe(role);
  const auth = installFakeStaffAuth();
  vi.stubEnv("VITE_API_BASE_URL", testApiBaseUrl);
  const fetcher = vi.fn(async (url: RequestInfo | URL) => (String(url).endsWith("/me")
    ? meResponse(me)
    : new Response(JSON.stringify({ error: { code: "NOT_FOUND", message: "합성 테스트 경로 없음", requestId: "test" } }), { status: 404 })));
  vi.stubGlobal("fetch", fetcher);
  const result = await useSessionStore(pinia).login(me.user.loginId, "synthetic-pass-1");
  if (!result.ok) throw new Error(`테스트 로그인 실패: ${result.reason}`);
  return { ...auth, fetcher };
}
