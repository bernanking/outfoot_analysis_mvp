import { z } from "zod";
import type { ApiRoute, RouteServices } from "../../app.ts";
import { RouteError } from "../../errors.ts";
import type { ConsultationService } from "./consultations.ts";

// 상담 경로(T06). 모두 직원 인증이 필요합니다. 조회·접수·링크 관리는 시술자·관리자 모두 들어오고(담당 여부는 처리기가 업무 DB로 판단),
// 담당자 변경(PATCH)은 업무 DB 현재 역할 ADMIN만 들어옵니다(docs/03, S05). 기관 경계는 처리기가 요청자의 업무 DB 기관으로 지킵니다.
// 역할 변경(관리자 → 시술자) 직후에도 같은 접근 토큰으로 조회·담당 상담 링크 관리를 계속할 수 있고, 관리자 전용 경로는 거부됩니다(AT-24).

function consultations(services: RouteServices): ConsultationService {
  if (!services.consultations) throw new RouteError(500, "CONFIG_INVALID", { detail: "상담 설정 없음" });
  return services.consultations;
}

/** 경로의 ID. UUID가 아니면 대상 없음으로 답합니다(인증 뒤). */
function idParam(params: Readonly<Record<string, string>>, name: string, entity: string): string {
  const parsed = z.uuid().safeParse(params[name]);
  if (!parsed.success) throw new RouteError(404, "NOT_FOUND", { detail: `${entity}:invalid_id` });
  return parsed.data.toLowerCase();
}

export const consultationRoutes: readonly ApiRoute[] = [
  {
    name: "consultations.queueSummary", method: "POST", path: "/consultations/queue-summary", access: "staff",
    handle: async ({ principal, services, readJson }) => ({ status: 200, body: { data: await consultations(services).queueSummary(principal, await readJson()) } }),
  },
  {
    name: "consultations.search", method: "POST", path: "/consultations/search", access: "staff",
    // 검색어는 JSON 본문으로만 받습니다(전체 목록은 {}). URL 쿼리로 받지 않아 이름·전화번호가 경로 기록에 남지 않습니다.
    handle: async ({ principal, services, readJson }) => {
      const { data, logDetail } = await consultations(services).search(principal, await readJson());
      return { status: 200, body: { data }, logDetail };
    },
  },
  {
    name: "consultations.create", method: "POST", path: "/patients/:patientId/consultations", access: "staff",
    handle: async ({ principal, services, params, readJson, requestId }) => {
      const service = consultations(services);
      const patientId = idParam(params, "patientId", "patient");
      const { status, data } = await service.create(principal, patientId, await readJson(), requestId);
      return { status, body: { data }, logDetail: data.created ? undefined : "consultation:request_key_replayed" };
    },
  },
  {
    name: "consultations.get", method: "GET", path: "/consultations/:consultationId", access: "staff",
    handle: async ({ principal, services, params }) => {
      const { data, logDetail } = await consultations(services).get(principal, idParam(params, "consultationId", "consultation"));
      return { status: 200, body: { data }, logDetail };
    },
  },
  {
    name: "consultations.update", method: "PATCH", path: "/consultations/:consultationId", access: "staff", roles: ["ADMIN"],
    handle: async ({ principal, services, params, readJson, requestId }) => {
      const service = consultations(services);
      const consultationId = idParam(params, "consultationId", "consultation");
      return { status: 200, body: { data: await service.update(principal, consultationId, await readJson(), requestId) } };
    },
  },
  {
    name: "consultations.links.issue", method: "POST", path: "/consultations/:consultationId/questionnaire-links", access: "staff",
    // 로그에는 경로 이름만 남고 본문·토큰은 남지 않습니다(app.ts).
    handle: async ({ principal, services, params, readJson, requestId }) => {
      const service = consultations(services);
      const consultationId = idParam(params, "consultationId", "consultation");
      return { status: 201, body: { data: await service.issueLink(principal, consultationId, await readJson(), requestId) } };
    },
  },
  {
    name: "consultations.links.token", method: "GET", path: "/consultations/:consultationId/questionnaire-links/:linkId/token", access: "staff",
    handle: async ({ principal, services, params }) => {
      const consultationId = idParam(params, "consultationId", "consultation");
      const linkId = idParam(params, "linkId", "link");
      return { status: 200, body: { data: await consultations(services).recoverLink(principal, consultationId, linkId) } };
    },
  },
  {
    name: "consultations.links.revoke", method: "POST", path: "/consultations/:consultationId/questionnaire-links/:linkId/revoke", access: "staff",
    handle: async ({ principal, services, params, readJson, requestId }) => {
      const service = consultations(services);
      const consultationId = idParam(params, "consultationId", "consultation");
      const linkId = idParam(params, "linkId", "link");
      return { status: 200, body: { data: await service.revokeLink(principal, consultationId, linkId, await readJson(), requestId) } };
    },
  },
  {
    name: "consultations.assignees", method: "GET", path: "/consultation-assignees", access: "staff",
    handle: async ({ principal, services }) => ({ status: 200, body: { data: await consultations(services).listAssignees(principal) } }),
  },
];
