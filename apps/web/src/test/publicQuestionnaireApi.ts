import { vi } from "vitest";
import { currentQuestionnaire, validateAnswers, type AnswerValue } from "@outfoot/questionnaire-definitions";
import type { ApiErrorCode, PublicQuestionnaireState } from "@outfoot/contracts";
import { testApiBaseUrl } from "./session";

// 테스트 전용 공개 질문지 API 흉내(T07). 링크 상태·제출·같은 제출 키 재전송을 흉내 내고, 답 검증은 서버와 같은 공유 정의 함수를 씁니다.
// 실제 서버 규칙(토큰 해시·잠금·동시성·트리거)은 api-core 테스트와 로컬 통합 검사(npm run questionnaires:check-local)에서 확인합니다.

export const syntheticQuestionnaireToken = "SyntheticQuestionnaireToken0000000000000001";

type Override = { status: number; code?: ApiErrorCode; network?: boolean; fieldErrors?: Record<string, string>; apply?: () => void };
export interface RecordedPublicRequest { path: string; url: string; body: Record<string, unknown> | null; authorization: string | null }

export function installFakePublicQuestionnaireApi(options: { token?: string; expiresAt?: string; state?: PublicQuestionnaireState; definitionVersion?: string; initialAnswers?: Record<string, AnswerValue>; revokeReason?: "REISSUED" | "REVOKED_BY_STAFF" | null } = {}) {
  vi.stubEnv("VITE_API_BASE_URL", testApiBaseUrl);
  const state = {
    linkState: options.state ?? ("OPEN" as PublicQuestionnaireState),
    definitionVersion: options.definitionVersion ?? currentQuestionnaire.version,
    revokeReason: options.revokeReason ?? null,
    submittedAt: null as string | null,
    submission: null as { key: string; answers: Record<string, unknown>; version?: number; mediaIds?: string[] } | null,
    requests: [] as RecordedPublicRequest[],
    overrides: [] as Array<{ path: string; override: Override }>,
    holds: [] as Array<{ path: string; resolve?: () => void; consumed: boolean }>,
  };
  const data = (status: number, body: unknown) => new Response(JSON.stringify({ data: body }), { status, headers: { "content-type": "application/json" } });
  const error = (status: number, code: ApiErrorCode, extra: Record<string, unknown> = {}) => new Response(JSON.stringify({ error: { code, message: `합성 ${code}`, requestId: "req-test", ...extra } }), { status, headers: { "content-type": "application/json" } });

  function respond(path: string, body: Record<string, unknown> | null): Response {
    if (!body || body.token !== (options.token ?? syntheticQuestionnaireToken)) return error(404, "NOT_FOUND");
    if (path === "/public/questionnaire/open") {
      const open = state.linkState === "OPEN" || state.linkState === "SUBMITTED" && state.submission !== null;
      return data(200, {
        state: state.linkState, definitionVersion: open ? state.definitionVersion : null, expiresAt: open ? (options.expiresAt ?? "2026-10-10T00:00:00.000Z") : null,
        submittedAt: state.linkState === "SUBMITTED" ? state.submittedAt ?? "2026-10-07T01:00:00.000Z" : null, revokeReason: state.linkState === "REVOKED" ? state.revokeReason : null,
        ...(open && state.submission ? { revision: { version: state.submission.version ?? 1, answers: state.submission.answers, mediaIds: state.submission.mediaIds } } : {}),
        ...(state.linkState === "OPEN" && !state.submission && options.initialAnswers ? { initialAnswers: options.initialAnswers } : {}),
      });
    }
    if (path === "/public/questionnaire/submit") {
      if (state.linkState === "SUBMITTED") {
        if (state.submission?.key === body.submissionKey) return data(200, { submittedAt: state.submittedAt, created: false });
        if (!state.submission || body.expectedSubmissionVersion === undefined) return error(409, "QUESTIONNAIRE_ALREADY_SUBMITTED");
        if (body.expectedSubmissionVersion !== (state.submission.version ?? 1)) return error(409, "VERSION_CONFLICT");
      }
      const closed: Partial<Record<PublicQuestionnaireState, ApiErrorCode>> = { EXPIRED: "QUESTIONNAIRE_EXPIRED", REVOKED: "QUESTIONNAIRE_REVOKED", CLOSED: "QUESTIONNAIRE_CLOSED" };
      if (closed[state.linkState]) return error(409, closed[state.linkState]!);
      if (body.definitionVersion !== currentQuestionnaire.version) return error(409, "QUESTIONNAIRE_VERSION_MISMATCH");
      const result = validateAnswers(currentQuestionnaire, body.answers);
      if (!result.ok) return error(400, "VALIDATION_ERROR", { fieldErrors: result.fieldErrors });
      state.linkState = "SUBMITTED";
      state.submittedAt = "2026-10-07T02:30:00.000Z";
      state.submission = {
        key: String(body.submissionKey), answers: result.answers, version: state.submission ? (state.submission.version ?? 1) + 1 : 1,
        mediaIds: (state.submission ? body.revisionMediaIds ?? state.submission.mediaIds : body.mediaIds) as string[] | undefined,
      };
      return data(201, { submittedAt: state.submittedAt, created: true });
    }
    return error(404, "NOT_FOUND");
  }

  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const path = url.pathname.replace(/^.*\/api\/v1/, "");
    const body = typeof init?.body === "string" ? JSON.parse(init.body) as Record<string, unknown> : null;
    state.requests.push({ path, url: url.toString(), body, authorization: new Headers(init?.headers).get("authorization") });
    const hold = state.holds.find((item) => !item.consumed && item.path === path);
    if (hold) { hold.consumed = true; await new Promise<void>((resolve) => { hold.resolve = resolve; }); }
    const index = state.overrides.findIndex((item) => item.path === path);
    if (index !== -1) {
      const [{ override }] = state.overrides.splice(index, 1);
      // apply: 서버가 실제로 처리한 뒤 응답만 잃은 경우 흉내(처리를 먼저 적용).
      if (override.apply) override.apply();
      if (override.network) throw new TypeError("synthetic network failure");
      if (override.code) return error(override.status, override.code, override.fieldErrors ? { fieldErrors: override.fieldErrors } : {});
      return new Response("not json", { status: override.status });
    }
    return respond(path, body);
  });
  vi.stubGlobal("fetch", fetcher);
  return {
    state, fetcher,
    /** 다음 해당 경로 요청을 응답 대신 실패시킵니다. */
    failNext: (path: string, override: Override) => { state.overrides.push({ path, override }); },
    holdNext: (path: string) => { state.holds.push({ path, consumed: false }); },
    release: (path: string) => { state.holds.filter((item) => item.path === path && item.resolve).forEach((item) => item.resolve!()); state.holds = state.holds.filter((item) => item.path !== path); },
    /** 실제 처리(제출 저장) 뒤 응답을 잃은 경우의 서버 쪽 효과. */
    acceptSubmission: (submissionKey: string, answers: Record<string, unknown>) => {
      state.linkState = "SUBMITTED";
      state.submittedAt = "2026-10-07T02:30:00.000Z";
      state.submission = { key: submissionKey, answers };
    },
  };
}
