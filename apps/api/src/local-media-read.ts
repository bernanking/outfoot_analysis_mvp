import { randomUUID } from "node:crypto";
import { dataEnvelope, mediaDownloadResponseSchema, mediaLimits, mediaMimeSchema } from "@outfoot/contracts";

type Handler = (request: Request) => Promise<Response>;

function wantsImage(request: Request): boolean {
  if (request.headers.get("accept") !== "image/*") return false;
  const { pathname } = new URL(request.url);
  return request.method === "POST" && pathname === "/api/v1/public/questionnaire/media/download"
    || request.method === "GET" && /^\/api\/v1\/media\/[0-9a-f-]{36}\/download$/i.test(pathname);
}

// The regular download route still checks access and selects the exact object.
// Only the file transport changes in local mode, where Node trusts the review CA.
export function withLocalMediaRead(api: Handler, storageOrigin: string, fetcher: typeof fetch = fetch): Handler {
  const grantSchema = dataEnvelope(mediaDownloadResponseSchema);
  return async request => {
    const image = wantsImage(request);
    const result = await api(request);
    if (!image || result.status !== 200) return result;

    const headers = new Headers(result.headers);
    headers.set("cache-control", "no-store");
    headers.set("x-content-type-options", "nosniff");
    headers.append("vary", "accept");
    try {
      const grant = grantSchema.parse(await result.json()).data;
      const url = new URL(grant.url);
      if (url.origin !== storageOrigin || url.username || url.password || url.hash) throw new Error();
      const object = await fetcher(grant.url, {
        redirect: "error", credentials: "omit",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]),
      });
      const mime = mediaMimeSchema.safeParse(object.headers.get("content-type"));
      const bytes = object.headers.get("content-length");
      if (object.status !== 200 || !mime.success || !object.body
        || bytes !== null && (!/^\d+$/.test(bytes) || Number(bytes) < 1 || Number(bytes) > mediaLimits.maxBytes)) {
        await object.body?.cancel().catch(() => undefined);
        throw new Error();
      }

      let received = 0;
      const bounded = object.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          received += chunk.byteLength;
          if (received > mediaLimits.maxBytes) throw new Error("MEDIA_READ_SIZE");
          controller.enqueue(chunk);
        },
      }));
      headers.set("content-type", mime.data);
      headers.delete("content-length");
      return new Response(bounded, { headers });
    } catch {
      const requestId = headers.get("x-request-id") ?? randomUUID();
      headers.set("x-request-id", requestId);
      headers.set("content-type", "application/json; charset=utf-8");
      return new Response(JSON.stringify({
        error: { code: "INTERNAL_ERROR", message: "사진을 불러오지 못했습니다.", requestId },
      }), { status: 503, headers });
    }
  };
}
