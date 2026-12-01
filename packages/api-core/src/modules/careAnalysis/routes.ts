import { z } from "zod";
import type { ApiRoute, RouteServices } from "../../app.ts";
import { RouteError } from "../../errors.ts";

function target(services: RouteServices, raw: string | undefined) {
  const id = z.uuid().safeParse(raw);
  if (!id.success) throw new RouteError(404, "NOT_FOUND");
  if (!services.careAnalysis) throw new RouteError(503, "CONFIG_INVALID");
  return { service: services.careAnalysis, id: id.data.toLowerCase() };
}
const path = "/consultations/:consultationId/care-analysis";
export const careAnalysisRoutes: readonly ApiRoute[] = [
  { name: "careAnalysis.get", method: "GET", path, access: "staff",
    handle: async ({ principal, services, params }) => {
      const { service, id } = target(services, params.consultationId);
      return { status: 200, body: { data: await service.get(principal, id) } };
    } },
  { name: "careAnalysis.analyze", method: "POST", path, access: "staff",
    handle: async ({ principal, services, params, readJson }) => {
      const { service, id } = target(services, params.consultationId);
      return { status: 200, body: { data: await service.analyze(principal, id, await readJson()) } };
    } },
  { name: "careAnalysis.save", method: "PUT", path: path + "/opinion", access: "staff", maxBodyBytes: 32 * 1024,
    handle: async ({ principal, services, params, readJson }) => {
      const { service, id } = target(services, params.consultationId);
      return { status: 200, body: { data: await service.save(principal, id, await readJson()) } };
    } },
];
