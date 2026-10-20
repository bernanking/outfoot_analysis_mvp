import { z } from "zod";
import type { ApiRoute, RouteServices } from "../../app.ts";
import { RouteError } from "../../errors.ts";
import type { MediaService } from "./media.ts";
import {mediaTransferMaxBodyBytes} from '@outfoot/contracts';
function media(services: RouteServices): MediaService {
  const service = services.media;
  if (!service) throw new RouteError(500, "CONFIG_INVALID", { detail: "media:not_configured" });
  return service;
}
function id(params: Readonly<Record<string, string>>, key: string): string {
  const parsed = z.uuid().safeParse(params[key]);
  if (!parsed.success) throw new RouteError(404, "NOT_FOUND", { detail: "media:invalid_id" });
  return parsed.data.toLowerCase();
}
function side(params: Readonly<Record<string, string>>): "LEFT" | "RIGHT" {
  const parsed = z.enum(["LEFT", "RIGHT"]).safeParse(params.side);
  if (!parsed.success) throw new RouteError(404, "NOT_FOUND", { detail: "media:invalid_side" });
  return parsed.data;
}
const response = (data: unknown) => ({ status: 200, body: { data } });
export const mediaRoutes: readonly ApiRoute[] = [
  { name: "media.list", method: "GET", path: "/consultations/:consultationId/media", access: "staff", handle: async ({ services, principal, params }) => response(await media(services).list(principal, id(params, "consultationId"))) },
  { name: "media.reserve", method: "POST", path: "/consultations/:consultationId/media/upload-request", access: "staff", handle: async ({ services, principal, params, readJson, requestId }) => response(await media(services).reserve(principal, id(params, "consultationId"), await readJson(), requestId)) },
  { name: "media.complete", method: "POST", path: "/consultations/:consultationId/media/complete", access: "staff", handle: async ({ services, principal, params, readJson, requestId }) => response(await media(services).complete(principal, id(params, "consultationId"), await readJson(), requestId)) },
  { name: "media.remove", method: "DELETE", path: "/media/:mediaId", access: "staff", handle: async ({ services, principal, params, readJson, requestId }) => response(await media(services).remove(principal, id(params, "mediaId"), await readJson(), requestId)) },
  { name: "media.assess", method: "PATCH", path: "/media/:mediaId/assessment", access: "staff", handle: async ({ services, principal, params, readJson, requestId }) => response(await media(services).assess(principal, id(params, "mediaId"), await readJson(), requestId)) },
  { name: "media.slot", method: "PUT", path: "/consultations/:consultationId/media/slots/:side", access: "staff", handle: async ({ services, principal, params, readJson, requestId }) => response(await media(services).updateSlot(principal, id(params, "consultationId"), side(params), await readJson(), requestId)) },
  { name: "media.download", method: "GET", path: "/media/:mediaId/download", access: "staff", handle: async ({ services, principal, params }) => response(await media(services).download(principal, id(params, "mediaId"))) },
  { name: "publicMedia.list", method: "POST", path: "/public/questionnaire/media/list", access: "questionnaire", handle: async ({ services, readJson }) => response(await media(services).publicList(await readJson())) },
  { name: "publicMedia.reserve", method: "POST", path: "/public/questionnaire/media/upload-request", access: "questionnaire", handle: async ({ services, readJson, requestId }) => response(await media(services).publicReserve(await readJson(), requestId)) },
  { name: "publicMedia.complete", method: "POST", path: "/public/questionnaire/media/complete", access: "questionnaire", handle: async ({ services, readJson, requestId }) => response(await media(services).publicComplete(await readJson(), requestId)) },
  { name: "publicMedia.remove", method: "POST", path: "/public/questionnaire/media/remove", access: "questionnaire", handle: async ({ services, readJson, requestId }) => response(await media(services).publicRemove(await readJson(), requestId)) },
  { name: "publicMedia.download", method: "POST", path: "/public/questionnaire/media/download", access: "questionnaire", handle: async ({ services, readJson }) => response(await media(services).publicDownload(await readJson())) },
];
/** Node-only bounded ingress. The legacy Supabase route table does not expose these paths. */
export const mediaTransferRoutes: readonly ApiRoute[] = [
 {name:'media.transfer',method:'POST',path:'/consultations/:consultationId/media/transfer',access:'staff',maxBodyBytes:mediaTransferMaxBodyBytes,
  handle:async({services,principal,params,readJson,signal})=>{const s=media(services);if(!s.transfer)throw new RouteError(503,'CONFIG_INVALID');return response(await s.transfer(principal,id(params,'consultationId'),await readJson(),signal));}},
 {name:'publicMedia.transfer',method:'POST',path:'/public/questionnaire/media/transfer',access:'questionnaire',maxBodyBytes:mediaTransferMaxBodyBytes,
  handle:async({services,readJson,signal})=>{const s=media(services);if(!s.publicTransfer)throw new RouteError(503,'CONFIG_INVALID');return response(await s.publicTransfer(await readJson(),signal));}},
];
