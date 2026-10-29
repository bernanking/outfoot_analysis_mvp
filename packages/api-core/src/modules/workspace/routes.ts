// packages/api-core/src/modules/workspace/routes.ts
import { z } from "zod";
import type { ApiRoute } from "../../app.ts";
import { RouteError } from "../../errors.ts";
import { summarizeWorkSteps } from "./steps.ts";
export const workspaceRoutes: readonly ApiRoute[] = [{
  name: "workspace.steps", method: "GET", path: "/consultations/:consultationId/steps", access: "staff",
  handle: async ({ principal, services, params }) => {
    const id = z.uuid().safeParse(params.consultationId);
    if (!id.success) throw new RouteError(404, "NOT_FOUND", { detail: "consultation:invalid_id" });
    const data = await summarizeWorkSteps(principal, id.data.toLowerCase(), services);
    return { status: 200, body: { data }, logDetail: Object.values(data).some(value => value === null) ? "workspace:steps_partial" : undefined };
  },
}];
