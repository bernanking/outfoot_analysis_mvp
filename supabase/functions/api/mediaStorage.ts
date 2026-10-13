import { mediaLimits } from "@outfoot/contracts";
import { MediaValidationError, type MediaObjectStorage, type StoredObjectRef } from "@outfoot/api-core";
import { verifyMediaImage } from "../../../packages/api-core/src/modules/media/image.ts";

// Storage REST만 서버 키로 호출합니다. 업무 테이블은 이 키로 조회하지 않습니다.
// 공급자 오류·요청 URL·원문 응답은 예외/로그에 넣지 않습니다.
export function createSupabaseMediaStorage(options: { supabaseUrl: string; publicStorageUrl: string; serviceRoleKey: string; fetch?: typeof fetch }): MediaObjectStorage {
  const fetcher = options.fetch ?? fetch;
  const base = `${options.supabaseUrl.replace(/\/+$/, "")}/storage/v1`;
  const publicBase = options.publicStorageUrl.replace(/\/+$/, "");
  const failed = () => new Error("media:storage_unavailable");
  const refPath = (ref: StoredObjectRef) => {
    if (ref.provider !== "SUPABASE_STORAGE" || !/^outfoot-(media|quarantine)$/.test(ref.bucket) || !/^[a-f0-9/-]+$/.test(ref.objectPath)) throw failed();
    return `${ref.bucket}/${ref.objectPath}`;
  };
  async function call(path: string, init: RequestInit = {}): Promise<Response> {
    try {
      return await fetcher(`${base}${path}`, { ...init, redirect: "error", signal: AbortSignal.timeout(20_000), headers: { authorization: `Bearer ${options.serviceRoleKey}`, apikey: options.serviceRoleKey, ...init.headers } });
    } catch { throw failed(); }
  }
  async function json(response: Response): Promise<Record<string, unknown>> {
    if (!response.ok) { await response.body?.cancel(); throw failed(); }
    try { const data: unknown = await response.json(); if (!data || typeof data !== "object" || Array.isArray(data)) throw failed(); return data as Record<string, unknown>; } catch { throw failed(); }
  }
  async function bytes(ref: StoredObjectRef): Promise<Uint8Array | null> {
    const response = await call(`/object/authenticated/${refPath(ref)}`);
    if (response.status === 404) { await response.body?.cancel(); return null; }
    // Storage reports missing objects as HTTP400 on some releases. Inspect only the fixed code, never propagate text.
    if (response.status === 400) {
      try { const error = await response.json(); if (error?.code === "NoSuchKey" || error?.error === "not_found" || error?.statusCode === "404") return null; } catch { /* fixed failure below */ }
      throw failed();
    }
    if (!response.ok || !response.body) { await response.body?.cancel(); throw failed(); }
    const declared = Number(response.headers.get("content-length"));
    if (declared > mediaLimits.maxBytes) { await response.body.cancel(); throw new MediaValidationError("SIZE"); }
    const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
    try {
      for (;;) {
        const part = await reader.read(); if (part.done) break;
        size += part.value.length;
        if (size > mediaLimits.maxBytes) throw new MediaValidationError("SIZE");
        chunks.push(part.value);
      }
    } catch (error) { await reader.cancel().catch(() => undefined); if (error instanceof MediaValidationError) throw error; throw failed(); }
    finally { reader.releaseLock(); }
    const result = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length; } return result;
  }
  const check = verifyMediaImage;
  function publicUrl(value: unknown, expected: string): string {
    if (typeof value !== "string") throw failed();
    let parsed: URL; try { parsed = new URL(value, base + "/"); } catch { throw failed(); }
    // REST returns /object/... rather than /storage/v1/object/...; never use its host/path to select a destination.
    if (!parsed.pathname.endsWith(expected) || !parsed.searchParams.get("token")) throw failed();
    return `${publicBase}${expected}?token=${encodeURIComponent(parsed.searchParams.get("token")!)}`;
  }
  return {
    async createUploadUrl(ref) {
      if (ref.bucket !== "outfoot-quarantine") throw failed();
      const path = `/object/upload/sign/${refPath(ref)}`;
      const data = await json(await call(path, { method: "POST", headers: { "content-type": "application/json", "x-upsert": "false" }, body: "{}" }));
      return { url: publicUrl(data.url, path), expiresAt: new Date(Date.now() + 2 * 3600_000).toISOString() };
    },
    async inspectAndPromote(input) {
      if (input.quarantine.bucket !== "outfoot-quarantine" || input.object.bucket !== "outfoot-media") throw failed();
      const existing = await bytes(input.object);
      if (existing) return check(existing, input);
      const source = await bytes(input.quarantine); if (!source) throw new MediaValidationError("MISSING");
      const dimensions = await check(source, input);
      // Write exactly the verified bytes to a different private object, never overwrite. The signed upload cannot address this bucket.
      const saved = await call(`/object/${refPath(input.object)}`, { method: "POST", headers: { "content-type": input.mime, "x-upsert": "false", "cache-control": "private, no-store" }, body: source.buffer as ArrayBuffer });
      if (!saved.ok) {
        await saved.body?.cancel();
        const raced = await bytes(input.object);
        if (!raced) throw failed();
        return check(raced, input);
      }
      await saved.body?.cancel(); return dimensions;
    },
    async createReadUrl(ref, expiresInSeconds) {
      if (ref.bucket !== "outfoot-media" || expiresInSeconds < 1 || expiresInSeconds > mediaLimits.downloadSeconds) throw failed();
      const path = `/object/sign/${refPath(ref)}`;
      const data = await json(await call(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ expiresIn: expiresInSeconds }) }));
      return { url: publicUrl(data.signedURL, path), expiresAt: new Date(Date.now() + expiresInSeconds * 1000).toISOString() };
    },
  };
}
