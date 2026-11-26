import {clearAccountRequests} from '../services/adminUsers';
import { useAdminDeleteRequestsStore } from "./adminDeleteRequests";
import { useFinalReportRequestsStore } from "./finalReportRequests";
import { useAiRequestsStore } from "./aiRequests";
import { defineStore } from "pinia";
import { computed, ref, watch } from "vue";
import type { MeResponse, NodeChangePassword } from "@outfoot/contracts";

import {
  sameSession, sessionRefFromAccessToken, staffAuth, StaffAuthUnavailableError,
  type SessionChange, type SessionRef, type StaffAuthService,
} from "../services/auth";
import { isNodeWeb, WebConfigError } from "../services/config";
import { changeNodeTemporaryPassword, type ChangePasswordOutcome } from "../services/nodeAuth";
import { ApiError } from "../services/http";
import { getMe } from "../services/me";
import { usePreviewStore } from "./preview";
import { useConsultationListStore } from "./consultationList";
import { usePatientListStore } from "./patientList";
import { useWorkDraftStore } from "./workDraft";
import { useFootprintRequestsStore } from "./footprintRequests";

// 직원 로그인 상태(실제 인증, T03). 화면의 현재 사용자·역할·관리자 메뉴는 이 스토어의 /me 결과(업무 DB 현재 값)만 근거로 합니다.
// 업무 화면의 내용은 아직 합성 데이터 시안이며, 이 스토어는 업무 기능 권한(T05 이후 서버 검사)을 대신하지 않습니다.
//
// 세션 경합 처리(T03 1단계 검토·재검토 보완):
// - 세션은 인증 사용자 ID + session_id로 구분합니다(services/auth.ts sameSession). 토큰 갱신은 같은 세션입니다.
// - 세대 번호: 로그인 시작·세션 종료·로그인/복원 중 다른 탭의 세션 변화 때 올립니다. 비동기 작업은 시작 때의 세대를 기억하고,
//   끝났을 때 세대가 바뀌었으면 결과(성공·실패 모두)를 버립니다.
// - 결과 적용 전 세션 확인: /me는 확인하려는 세션의 토큰으로 부르고, 결과를 반영하기 직전에 저장 세션이 같은 세션인지 다시 봅니다.
//   성공·실패 모두 저장 세션이 바뀌었으면 적용하지 않으며, 자동 로그아웃은 "그 세션일 때만" 지웁니다(다른 탭·새 로그인의 세션 보호).
// - 로그인·복원 중 다른 탭에서 세션이 끝나거나 바뀌면 진행 중 작업을 무효로 하고 진행 중 로그인 요청을 취소합니다
//   (늦은 Auth 응답의 세션 저장 거부는 services/auth.ts).
// - 인증 변화 구독은 처음 연동을 쓸 때 한 번만 합니다. 콜백은 동기로 상태만 바꾸고 SDK 비동기 메서드를 부르지 않습니다.
// - /me 재확인 정책(P27): 관리자 경로는 진입할 때마다, 그 밖의 직원 경로는 마지막 확인 뒤 60초가 지났으면 확인합니다.
//   인증 무효·사용자/기관 비활성은 세션 종료, 네트워크·서버(JWKS·DB)·토큰 갱신 장애는 세션을 유지합니다(관리자 경로는 열지 않음).

export type SessionStatus = "unknown" | "anonymous" | "authenticated";
/** 로그인 화면에 보여 줄 이전 세션의 종료 이유 */
export type SessionNotice = "EXPIRED" | "DISABLED" | "UNMAPPED" | "SIGNED_OUT" | "PASSWORD_CHANGED" | "CONFIG" | "NETWORK" | "UNAVAILABLE";
/** SUPERSEDED는 더 새 로그인·로그아웃에 밀려 결과를 버린 경우(화면에 표시하지 않음), INTERRUPTED는 확인 중 세션이 끝나거나 바뀐 경우입니다. */
export type LoginFailure = "INVALID_CREDENTIALS" | "ACCOUNT_DISABLED" | "UNMAPPED" | "RATE_LIMITED" | "NETWORK" | "CONFIG" | "UNAVAILABLE" | "INTERRUPTED" | "SUPERSEDED";
export type RevalidateResult = "OK" | "ENDED" | "UNAVAILABLE";

export const STAFF_REVALIDATE_MAX_AGE_MS = 60_000;
export const ADMIN_REVALIDATE_MAX_AGE_MS = 0;

type MeFailure = "UNMAPPED" | "ACCOUNT_DISABLED" | "NETWORK" | "CONFIG" | "UNAVAILABLE";
type MeResult = { ok: true; me: MeResponse } | { ok: false; failure: MeFailure };

function meFailure(error: unknown): MeFailure {
  if (error instanceof WebConfigError) return "CONFIG";
  if (error instanceof ApiError) {
    if (error.code === "AUTH_INVALID") return "UNMAPPED";
    if (error.code === "ACCOUNT_DISABLED") return "ACCOUNT_DISABLED";
    if (error.code === "NETWORK_ERROR") return "NETWORK";
    if (error.code === "CONFIG_INVALID") return "CONFIG";
  }
  return "UNAVAILABLE";
}

/** 지정한 세션의 토큰으로 /me를 부릅니다. 인증 실패는 스토어가 직접 처리하므로 전역 처리기(만료 안내)에 알리지 않습니다. */
async function fetchMe(session: SessionRef): Promise<MeResult> {
  try {
    return { ok: true, me: await getMe({ notifyAuthFailure: false, tokenProvider: async () => session.accessToken }) };
  } catch (error) {
    return { ok: false, failure: meFailure(error) };
  }
}

const isAuthEnding = (failure: MeFailure) => failure === "UNMAPPED" || failure === "ACCOUNT_DISABLED";

export const useSessionStore = defineStore("session", () => {
  const consultationList = useConsultationListStore();
  const status = ref<SessionStatus>("unknown");
  const me = ref<MeResponse | null>(null);
  const notice = ref<SessionNotice | null>(null);
  let generation = 0;
  /** 끝난 세대가 로그인 결과로 어떻게 보일지(밀림·중단) */
  const endedAs = new Map<number, "SUPERSEDED" | "INTERRUPTED">();
  /** 로그인한 세션(인증 사용자 ID·session_id). 화면 세션이 끝나면 null입니다. */
  let current: SessionRef | null = null;
  let verifiedAt = 0;
  /** 진행 중인 로그인·복원(세대·확인 중인 세션). 다른 탭의 세션 변화를 판단할 때 씁니다. */
  let pending: { kind: "login" | "restore"; gen: number; session: SessionRef | null } | null = null;
  let restoring: Promise<boolean> | null = null;
  let revalidating: Promise<RevalidateResult> | null = null;
  let subscribedService: StaffAuthService | null = null;

  const role = computed(() => me.value?.user.role ?? null);
  const isAdmin = computed(() => role.value === "ADMIN");
  const userId = computed(() => me.value?.user.id ?? null);
  const displayName = computed(() => me.value?.user.displayName ?? "");
  const roleLabel = computed(() => (role.value === "ADMIN" ? "관리자" : role.value === "PRACTITIONER" ? "시술자" : ""));

  watch([userId, role, () => me.value?.organization.id], () => {
    consultationList.reset();
  }, { flush: "sync" });

  function nextGeneration(endedReason: "SUPERSEDED" | "INTERRUPTED"): void {
    endedAs.set(generation, endedReason);
    if (endedAs.size > 20) endedAs.delete(endedAs.keys().next().value!);
    generation += 1;
    clearAccountRequests();
  }
  const staleLogin = (gen: number): { ok: false; reason: LoginFailure } => ({ ok: false, reason: endedAs.get(gen) ?? "SUPERSEDED" });

  /** 화면 세션을 끝내고 사용자별 로컬 상태(상담 초안·목록 검색 기억)를 지웁니다. 저장소는 건드리지 않습니다(호출자가 필요할 때만 지움). */
  function end(reason: SessionNotice | null): void {
    nextGeneration("SUPERSEDED");
    current = null;
    verifiedAt = 0;
    pending = null;
    me.value = null;
    status.value = "anonymous";
    notice.value = reason;
    useWorkDraftStore().clearAll();
    useFootprintRequestsStore().clearAll();
    useAiRequestsStore().clearAll();
    useFinalReportRequestsStore().clearAll();
    useAdminDeleteRequestsStore().clearAll();
    usePreviewStore().resetPaths();
    usePatientListStore().reset();
    consultationList.reset();
  }

  function accept(next: MeResponse, session: SessionRef): void {
    if (current && !sameSession(current, session)) consultationList.clearIssuedLinks();
    me.value = next;
    current = session;
    verifiedAt = Date.now();
    status.value = "authenticated";
    notice.value = null;
  }

  // 저장 세션 변화(이 탭의 SDK 알림, 다른 탭의 storage 이벤트). SDK 메서드를 부르지 않고 동기로 상태만 바꿉니다.
  function onSessionChange({ external, stored }: SessionChange): void {
    if (status.value === "authenticated" && current) {
      if (!stored || stored.authUserId !== current.authUserId) {
        end("EXPIRED");
        return;
      }
      // 같은 사용자의 새 로그인(다른 탭): 그 세션을 이어 쓰고 다음 이동 때 /me를 다시 확인합니다. 토큰 갱신은 같은 세션이라 변화 없음.
      if (!sameSession(stored, current)) {
        consultationList.clearIssuedLinks();
        current = stored;
        verifiedAt = 0;
      }
      return;
    }
    // 로그인·복원 중: 이 탭의 SDK 알림(자기 로그인 저장 등)은 결과 적용 직전 확인에 맡기고, 다른 탭의 변화만 진행 중 작업을 무효로 합니다.
    if (!external || !pending) return;
    if (pending.session && sameSession(stored, pending.session)) return;
    nextGeneration("INTERRUPTED");
    pending = null;
    subscribedService?.cancelPendingSignIn();
  }

  function auth(): StaffAuthService {
    const service = staffAuth();
    if (subscribedService !== service) {
      subscribedService = service;
      service.onSessionChange(onSessionChange);
    }
    return service;
  }

  /**
   * 저장된 세션이 있으면 /me로 업무 사용자를 확인합니다. 한 번만 실행하며 동시에 불려도 같은 작업을 기다립니다.
   * 확인 중 저장 세션이 바뀌면(다른 탭) 새 세션으로 한 번 더 확인합니다. 이번 호출에서 로그인 상태가 되었으면 true입니다.
   */
  function ensureRestored(): Promise<boolean> {
    if (status.value !== "unknown") return Promise.resolve(false);
    restoring ??= (async () => {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const gen = generation;
        let service: StaffAuthService;
        try {
          service = auth();
        } catch (error) {
          if (gen === generation) end(error instanceof WebConfigError ? "CONFIG" : "UNAVAILABLE");
          return false;
        }
        let session: SessionRef | null;
        try {
          session = await service.getSessionUser();
        } catch (error) {
          // 토큰 갱신 장애: 세션을 지우지 않고 연결 문제로 안내합니다.
          if (gen === generation) end(error instanceof StaffAuthUnavailableError ? "NETWORK" : "UNAVAILABLE");
          return false;
        }
        if (gen !== generation) {
          if (status.value !== "unknown" || pending?.kind === "login") return false;
          continue;
        }
        if (!session) {
          end(null);
          return false;
        }
        pending = { kind: "restore", gen, session };
        const result = await fetchMe(session);
        if (pending?.gen === gen) pending = null;
        if (gen !== generation) {
          if (status.value !== "unknown" || pending?.kind === "login") return false;
          continue;
        }
        // 성공·실패 모두 저장 세션이 그대로일 때만 적용합니다. 바뀌었으면 결과를 버리고 새 세션으로 다시 확인합니다.
        if (!sameSession(service.peekStoredSession(), session)) continue;
        if (result.ok) {
          accept(result.me, session);
          return true;
        }
        // 서버·네트워크 문제는 세션을 지우지 않고(다시 시도 가능) 로그인 화면에 안내만 합니다.
        if (!isAuthEnding(result.failure)) {
          end(result.failure as "NETWORK" | "UNAVAILABLE" | "CONFIG");
          return false;
        }
        // 복원 시점의 AUTH_INVALID는 토큰 무효·폐기와 업무 사용자 미연결을 구분할 수 없어 '만료'로 안내합니다(다시 로그인하면 구분됨).
        end(result.failure === "ACCOUNT_DISABLED" ? "DISABLED" : "EXPIRED");
        await service.signOut({ only: session });
        return false;
      }
      // 확인하는 동안 저장 세션이 계속 바뀌면 이번에는 판단하지 않고 다음 이동에서 다시 확인합니다(상태 unknown 유지).
      return false;
    })().finally(() => {
      restoring = null;
    });
    return restoring;
  }

  /**
   * 로그인한 상태에서 /me를 다시 확인합니다. maxAgeMs 안에 확인했으면 다시 부르지 않고, 동시에 불려도 요청은 하나입니다.
   * OK: 확인(또는 최근 확인)됨 · ENDED: 세션 종료(인증 무효·비활성·세션 없음·다른 사용자로 교체) · UNAVAILABLE: 장애로 확인 못 함(세션 유지).
   */
  function revalidate(maxAgeMs: number): Promise<RevalidateResult> {
    if (status.value !== "authenticated") return Promise.resolve("ENDED");
    if (maxAgeMs > 0 && Date.now() - verifiedAt < maxAgeMs) return Promise.resolve("OK");
    revalidating ??= (async (): Promise<RevalidateResult> => {
      const superseded = (): RevalidateResult => (status.value === "authenticated" ? "OK" : "ENDED");
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const gen = generation;
        const expected = current;
        if (!expected) return "ENDED";
        let service: StaffAuthService;
        let session: SessionRef | null;
        try {
          service = auth();
          session = await service.getSessionUser();
        } catch {
          return gen === generation ? "UNAVAILABLE" : superseded();
        }
        if (gen !== generation) return superseded();
        // 저장 세션이 없거나 다른 사용자: 이 탭의 화면 세션만 끝냅니다(저장소는 이미 비었거나 다른 사용자의 것이므로 건드리지 않음).
        if (!session || session.authUserId !== expected.authUserId) {
          end("EXPIRED");
          return "ENDED";
        }
        const result = await fetchMe(session);
        if (gen !== generation) return superseded();
        if (!sameSession(service.peekStoredSession(), session)) {
          // 요청 사이 저장 세션이 바뀜: 이 결과는 적용하지 않고 지금 세션으로 다시 확인합니다.
          continue;
        }
        if (result.ok) {
          accept(result.me, session);
          return "OK";
        }
        if (isAuthEnding(result.failure)) {
          end(result.failure === "ACCOUNT_DISABLED" ? "DISABLED" : "EXPIRED");
          await service.signOut({ only: session });
          return "ENDED";
        }
        return "UNAVAILABLE";
      }
      return "UNAVAILABLE";
    })().finally(() => {
      revalidating = null;
    });
    return revalidating;
  }

  async function login(loginId: string, password: string): Promise<{ ok: true } | { ok: false; reason: LoginFailure }> {
    // 새 로그인은 진행 중인 이전 로그인·복원·재확인의 결과를 무효로 만듭니다.
    nextGeneration("SUPERSEDED");
    const gen = generation;
    notice.value = null;
    let service: StaffAuthService;
    try {
      service = auth();
    } catch (error) {
      return { ok: false, reason: error instanceof WebConfigError ? "CONFIG" : "UNAVAILABLE" };
    }
    pending = { kind: "login", gen, session: null };
    try {
      const signedIn = await service.signIn(loginId, password);
      if (gen !== generation) return staleLogin(gen);
      if (!signedIn.ok) return { ok: false, reason: signedIn.reason === "CANCELLED" ? "INTERRUPTED" : signedIn.reason };
      const session = signedIn.session;
      if (pending?.gen === gen) pending.session = session;
      const result = await fetchMe(session);
      if (gen !== generation) return staleLogin(gen);
      // 확인 중 우리 세션이 사라지거나 바뀌었으면(다른 탭) 결과를 적용하지 않고 저장소도 건드리지 않습니다.
      if (!sameSession(service.peekStoredSession(), session)) {
        if (status.value !== "authenticated") end(null);
        return { ok: false, reason: "INTERRUPTED" };
      }
      if (result.ok) {
        accept(result.me, session);
        return { ok: true };
      }
      // Auth 로그인은 됐지만 업무 사용자로 확인되지 않으면 이 로그인 세션을 남기지 않습니다(그 세션일 때만 지움).
      end(null);
      await service.signOut({ only: session });
      return { ok: false, reason: result.failure };
    } finally {
      if (pending?.gen === gen) pending = null;
    }
  }

  async function changeTemporaryPassword(input: NodeChangePassword): Promise<ChangePasswordOutcome> {
    const expected = current;
    if (!isNodeWeb() || expected?.transport !== "cookie" || !expected.sessionId) return "AUTH_INVALID";
    const outcome = await changeNodeTemporaryPassword(expected.sessionId, input);
    if (!sameSession(current, expected)) return "AUTH_INVALID";
    if (outcome === "CHANGED") end("PASSWORD_CHANGED");
    else if (outcome === "AUTH_INVALID") end("EXPIRED");
    else if (outcome === "ACCOUNT_DISABLED") end("DISABLED");
    return outcome;
  }

  /** 사용자 로그아웃. 저장하지 않은 입력 확인은 이 함수를 부르기 전에 라우터(/logout 이동)에서 끝납니다. */
  async function logout(): Promise<void> {
    end("SIGNED_OUT");
    try {
      await auth().signOut();
    } catch {
      // 설정 오류 등으로 연동을 만들 수 없어도 화면 상태는 로그아웃입니다.
    }
  }

  /**
   * 업무 API가 AUTH_INVALID·ACCOUNT_DISABLED로 답했을 때(http.ts onAuthFailure) 그 요청의 세션이 지금 세션이면 끝냅니다.
   * 이전 세션의 토큰으로 보낸 요청의 실패는 새 세션(다른 탭·새 로그인)을 끝내지 않습니다.
   */
  function expire(code: "AUTH_INVALID" | "ACCOUNT_DISABLED", usedAccessToken: string | null = null): void {
    if (status.value !== "authenticated" || !current) return;
    const session = current;
    let service: StaffAuthService;
    try {
      service = auth();
    } catch {
      return;
    }
    const stored = service.peekStoredSession();
    if (usedAccessToken === null) {
      // 토큰 없이 실패(저장 세션 없음): 세션이 이미 끝났습니다.
      if (!stored) end("EXPIRED");
      return;
    }
    const used = session.transport === "cookie" ? (usedAccessToken === `cookie:${session.authUserId}:${session.sessionId}` ? session : null) : sessionRefFromAccessToken(usedAccessToken);
    if (!sameSession(used, session) || !sameSession(stored, session)) return;
    end(code === "ACCOUNT_DISABLED" ? "DISABLED" : "EXPIRED");
    void service.signOut({ only: session });
  }

  return { status, me, notice, role, isAdmin, userId, displayName, roleLabel, ensureRestored, revalidate, login, logout, expire, changeTemporaryPassword };
});
