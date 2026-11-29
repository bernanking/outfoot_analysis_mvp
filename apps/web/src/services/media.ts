import {
  mediaAssetSchema, mediaDownloadResponseSchema, mediaLimits, mediaListResponseSchema, mediaMimeSchema,
  mediaSlotSchema, mediaUploadResponseSchema, type MediaAssessmentRequest, type MediaAsset,
  type MediaSlotRequest, type MediaUploadRequest,
} from "@outfoot/contracts";
import { ApiError, readResponseData, requestData, requestResponse } from "./http";
import { isNodeWeb } from './config';

export type MediaAccess = { kind: "staff"; consultationId: string } | { kind: "public"; token: string };
const consultationPath = (id: string) => `/consultations/${encodeURIComponent(id)}/media`;
const assetPath = (id: string) => `/media/${encodeURIComponent(id)}`;
const publicOptions = (token: string, body = {}) => ({ method: "POST" as const, auth: "none" as const, notifyAuthFailure: false, body: { token, ...body } });

export const listMedia = (access: MediaAccess) => access.kind === "staff"
  ? requestData(consultationPath(access.consultationId), mediaListResponseSchema)
  : requestData("/public/questionnaire/media/list", mediaListResponseSchema, publicOptions(access.token));
export async function requestMediaUpload(access: MediaAccess, body: MediaUploadRequest) {
  const result = await (access.kind === 'staff'
    ? requestData(`${consultationPath(access.consultationId)}/upload-request`, mediaUploadResponseSchema, {method:'POST',body})
    : requestData('/public/questionnaire/media/upload-request', mediaUploadResponseSchema, publicOptions(access.token,body)));
  if (isNodeWeb() && result.uploadUrl && result.transport !== 'NODE_JSON') throw new ApiError(0,'INVALID_RESPONSE');
  return result;
}
export const completeMediaUpload = (access: MediaAccess, mediaId: string) => access.kind === "staff"
  ? requestData(`${consultationPath(access.consultationId)}/complete`, mediaAssetSchema, { method: "POST", body: { mediaId } })
  : requestData("/public/questionnaire/media/complete", mediaAssetSchema, publicOptions(access.token, { mediaId }));
export const removeMedia = (access: MediaAccess, asset: Pick<MediaAsset, "id" | "version">) => access.kind === "staff"
  ? requestData(assetPath(asset.id), mediaAssetSchema, { method: "DELETE", body: { version: asset.version } })
  : requestData("/public/questionnaire/media/remove", mediaAssetSchema, publicOptions(access.token, { mediaId: asset.id, version: asset.version }));
export const assessMedia = (mediaId: string, body: MediaAssessmentRequest) => requestData(`${assetPath(mediaId)}/assessment`, mediaAssetSchema, { method: "PATCH", body });
export const saveMediaSlot = (consultationId: string, side: "LEFT" | "RIGHT", body: MediaSlotRequest) => requestData(`${consultationPath(consultationId)}/slots/${side}`, mediaSlotSchema, { method: "PUT", body });
export async function transferMediaFile(access: MediaAccess, mediaId: string, file: File, signal?: AbortSignal): Promise<void> {
  if(!file.size||file.size>mediaLimits.maxBytes)throw new ApiError(400,"MEDIA_INVALID_FILE");
  const bytes=new Uint8Array(await file.arrayBuffer());let raw='';
  for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
  if(signal?.aborted)throw new ApiError(0,'NETWORK_ERROR');
  const body={mediaId,base64:btoa(raw)};
  if(access.kind==='staff')await requestData(`${consultationPath(access.consultationId)}/transfer`,mediaAssetSchema,{method:'POST',body,signal});
  else await requestData('/public/questionnaire/media/transfer',mediaAssetSchema,{...publicOptions(access.token,body),signal});
}
export type MediaSelection = Pick<MediaUploadRequest, "mediaType" | "laterality" | "toeNumber" | "replaceAssetId">;
export async function prepareMediaUpload(file: File, selection: MediaSelection): Promise<MediaUploadRequest> {
  const mime = mediaMimeSchema.safeParse(file.type);
  if (!mime.success) throw new Error("JPEG·PNG·WebP 사진만 올릴 수 있습니다.");
  if (!file.size || file.size > mediaLimits.maxBytes) throw new Error("파일은 0바이트보다 크고 10MiB 이하여야 합니다.");
  const bytes = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const checksum = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, "0")).join("");
  return { ...selection, requestKey: crypto.randomUUID(), mimeType: mime.data, sizeBytes: file.size, checksum };
}

// 서명 URL은 메모리에서만 사용하고 직원 토큰·쿠키·현재 페이지 주소를 저장소로 보내지 않습니다.
async function storageFetch(url: string, options: RequestInit): Promise<Response> {
  if (!/^https?:\/\//.test(url)) throw new ApiError(0, "INVALID_RESPONSE");
  let result: Response;
  try { result = await fetch(url, { ...options, credentials: "omit", referrerPolicy: "no-referrer" }); }
  catch { throw new ApiError(0, "NETWORK_ERROR"); }
  if (!result.ok) throw new ApiError(result.status, "INVALID_RESPONSE");
  return result;
}
export async function putMediaFile(url: string, file: File, signal?: AbortSignal): Promise<void> {
  await storageFetch(url, { method: "PUT", headers: { "content-type": file.type }, body: file, signal });
}
export async function fetchMediaBlob(access: MediaAccess, mediaId: string,signal?:AbortSignal): Promise<Blob> {
  const options = { signal, accept: isNodeWeb() ? "image/*" : undefined };
  const response = access.kind === "staff"
    ? await requestResponse(`${assetPath(mediaId)}/download`, options)
    : await requestResponse("/public/questionnaire/media/download", { ...publicOptions(access.token, { mediaId }), ...options });
  if (mediaMimeSchema.safeParse(response.headers.get("content-type")).success) return response.blob();
  const signed = await readResponseData(response, mediaDownloadResponseSchema);
  const result = await storageFetch(signed.url, { method: "GET", signal });
  return result.blob();
}
