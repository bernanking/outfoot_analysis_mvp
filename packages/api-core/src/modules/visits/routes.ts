import { visitSaveMaxBytes } from "@outfoot/contracts";
import { z } from "zod";
import type { ApiRoute, RouteServices } from "../../app.ts";
import { RouteError } from "../../errors.ts";
import type { VisitService } from "./visits.ts";

function visits(services: RouteServices): VisitService {
  if (!services.visits) throw new RouteError(500, "CONFIG_INVALID", { detail: "방문 상담 설정 없음" });
  return services.visits;
}

function consultationId(params: Readonly<Record<string, string>>): string {
  const parsed = z.uuid().safeParse(params.consultationId);
  if (!parsed.success) throw new RouteError(404, "NOT_FOUND", { detail: "visit:invalid_id" });
  return parsed.data.toLowerCase();
}

export const visitRoutes: readonly ApiRoute[] = [
  {
    name: "visits.get", method: "GET", path: "/consultations/:consultationId/work", access: "staff",
    handle: async ({ principal, services, params }) => ({ status: 200, body: { data: await visits(services).get(principal, consultationId(params)) } }),
  },
  {
    name: "visits.save", method: "PUT", path: "/consultations/:consultationId/visit", access: "staff", maxBodyBytes: visitSaveMaxBytes,
    handle: async ({ principal, services, params, readJson, requestId }) => {
      const service = visits(services);
      const id = consultationId(params);
      const data = await service.save(principal, id, await readJson(), requestId);
      return { status: 200, body: { data }, logDetail: data.changed ? undefined : "visit:unchanged" };
    },
  },
];
