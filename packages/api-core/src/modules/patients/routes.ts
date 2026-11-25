import { z } from "zod";
import type { ApiRoute, RouteServices } from "../../app.ts";
import { RouteError } from "../../errors.ts";
import type { PatientService } from "./patients.ts";

// 환자 경로(T05). 모두 직원 인증이 필요하고 시술자·관리자 모두 쓸 수 있습니다(docs/03 권한표: 기관 내 조회, 환자 등록·수정).
// roles를 두지 않으므로 업무 DB 현재 상태가 사용 중인 직원이면 역할과 관계없이 들어오며, 기관 경계는 처리기가 요청자의 업무 DB 기관으로 지킵니다.
// 역할 변경(관리자 → 시술자) 직후에도 같은 접근 토큰으로 계속 쓸 수 있습니다(AT-24, JWT 클레임이 아니라 DB 현재 값으로 판단).

function patients(services: RouteServices): PatientService {
  if (!services.patients) throw new RouteError(500, "CONFIG_INVALID", { detail: "고객 설정 없음" });
  return services.patients;
}

/** 경로의 환자 ID. UUID가 아니면 대상 없음으로 답합니다(인증 뒤). */
function patientIdParam(params: Readonly<Record<string, string>>): string {
  const parsed = z.uuid().safeParse(params.patientId);
  if (!parsed.success) throw new RouteError(404, "NOT_FOUND", { detail: "patient:invalid_id" });
  return parsed.data.toLowerCase();
}

export const patientRoutes: readonly ApiRoute[] = [
  {
    name: "patients.search", method: "POST", path: "/patients/search", access: "staff",
    // 검색어는 JSON 본문으로만 받습니다(전체 목록은 {}). URL 쿼리로 받지 않아 이름·전화번호가 경로 기록에 남지 않습니다.
    handle: async ({ principal, services, readJson }) => {
      const service = patients(services);
      const { data, logDetail } = await service.search(principal, await readJson());
      return { status: 200, body: { data }, logDetail };
    },
  },
  {
    name: "patients.create", method: "POST", path: "/patients", access: "staff",
    handle: async ({ principal, services, readJson, requestId }) => {
      const service = patients(services);
      return { status: 201, body: { data: await service.create(principal, await readJson(), requestId) } };
    },
  },
  {
    name: "patients.get", method: "GET", path: "/patients/:patientId", access: "staff",
    handle: async ({ principal, services, params }) => {
      const service = patients(services);
      const { data, logDetail } = await service.get(principal, patientIdParam(params));
      return { status: 200, body: { data }, logDetail };
    },
  },
  {
    name: "patients.update", method: "PATCH", path: "/patients/:patientId", access: "staff",
    handle: async ({ principal, services, params, readJson, requestId }) => {
      const service = patients(services);
      const patientId = patientIdParam(params);
      return { status: 200, body: { data: await service.update(principal, patientId, await readJson(), requestId) } };
    },
  },
  {
    name: "patients.consultations", method: "GET", path: "/patients/:patientId/consultations", access: "staff",
    handle: async ({ principal, services, params }) => {
      const service = patients(services);
      return { status: 200, body: { data: await service.listConsultations(principal, patientIdParam(params)) } };
    },
  },
];
