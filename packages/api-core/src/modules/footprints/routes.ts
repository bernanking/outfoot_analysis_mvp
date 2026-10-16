import { z } from "zod";
import type { ApiRoute, RouteServices } from "../../app.ts";
import { RouteError } from "../../errors.ts";
const id = (value: string | undefined) => {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw new RouteError(404, "NOT_FOUND");
  return parsed.data.toLowerCase();
};
const service = (services: RouteServices) => {
  if (!services.footprintJobs) throw new RouteError(500, "CONFIG_INVALID");
  return services.footprintJobs;
};
export const footprintJobRoutes: readonly ApiRoute[] = [
  { name: "footprints.list", method: "GET", path: "/consultations/:consultationId/footprint-jobs", access: "staff",
    handle: async ({ services, principal, params }) => ({ status: 200, body: { data: await service(services).list(principal, id(params.consultationId)) } }) },
  { name: "footprints.get", method: "GET", path: "/consultations/:consultationId/footprint-jobs/:jobId", access: "staff",
    handle: async ({ services, principal, params }) => ({ status: 200, body: { data: await service(services).list(principal, id(params.consultationId), id(params.jobId)) } }) },
  { name: "footprints.request", method: "POST", path: "/consultations/:consultationId/footprint-jobs", access: "staff",
    handle: async ({ services, principal, params, readJson, requestId }) => {
      const data = await service(services).request(principal, id(params.consultationId), await readJson(), requestId);
      return { status: data.created ? 202 : 200, body: { data } };
    } },
  { name: "footprints.run", method: "POST", path: "/internal/footprint-jobs/run", access: "internal",
    handle: async ({ services }) => {
      if (!services.runFootprintJobs) throw new RouteError(500, "CONFIG_INVALID");
      return { status: 200, body: { data: await services.runFootprintJobs() } };
    } },
];
