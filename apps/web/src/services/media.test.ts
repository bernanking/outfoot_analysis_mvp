import { createPinia } from "pinia";
import { describe, expect, it, vi } from "vitest";
import { assessMedia, completeMediaUpload, fetchMediaBlob, listMedia, prepareMediaUpload, putMediaFile, removeMedia, requestMediaUpload, saveMediaSlot } from "./media";
import { signInForTest } from "../test/session";
import { syntheticMediaAsset, syntheticUploadBody } from "../components/media/mediaTest";

const staff = { kind: "staff" as const, consultationId: "consultation/unsafe" };
const publicAccess = { kind: "public" as const, token: "SyntheticMediaQuestionnaireToken00000000000001" };
describe("T09 파일 서비스 경계", () => {
  it("sends staff operations with authentication, versions and encoded IDs", async () => {
    const auth = await signInForTest(createPinia());
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ error: { code: "NOT_FOUND", message: "합성 없음" } }), { status: 404 })); vi.stubGlobal("fetch", fetcher);
    const asset = syntheticMediaAsset({ id: "file/unsafe" });
    for (const call of [() => listMedia(staff), () => requestMediaUpload(staff, syntheticUploadBody()), () => completeMediaUpload(staff, asset.id), () => removeMedia(staff, asset), () => assessMedia(asset.id, { version: 0, quality: "UNUSABLE", reason: "합성 흐림" }), () => saveMediaSlot(staff.consultationId, "LEFT", { version: 0, state: "CAPTURE_UNAVAILABLE", reason: "합성 사유" })]) await expect(call()).rejects.toBeDefined();
    const calls = fetcher.mock.calls as unknown as Array<[string, RequestInit]>;
    expect(calls.map(([url]) => new URL(url).pathname.replace(/^.*\/api\/v1/, ""))).toEqual(["/consultations/consultation%2Funsafe/media", "/consultations/consultation%2Funsafe/media/upload-request", "/consultations/consultation%2Funsafe/media/complete", "/media/file%2Funsafe", "/media/file%2Funsafe/assessment", "/consultations/consultation%2Funsafe/media/slots/LEFT"]);
    expect(calls.map(([, init]) => init.method)).toEqual(["GET", "POST", "POST", "DELETE", "PATCH", "PUT"]);
    expect(calls.every(([, init]) => new Headers(init.headers).get("authorization") === `Bearer ${auth.stored()!.accessToken}`)).toBe(true);
    expect(JSON.parse(String(calls[3]![1].body))).toEqual({ version: 2 });
  });
  it("keeps public tokens in JSON bodies and never adds staff authorization", async () => {
    await signInForTest(createPinia());
    const fetcher = vi.fn(async () => new Response("{}", { status: 404 })); vi.stubGlobal("fetch", fetcher);
    const asset = syntheticMediaAsset();
    for (const call of [() => listMedia(publicAccess), () => requestMediaUpload(publicAccess, syntheticUploadBody()), () => completeMediaUpload(publicAccess, asset.id), () => removeMedia(publicAccess, asset)]) await expect(call()).rejects.toBeDefined();
    const calls = fetcher.mock.calls as unknown as Array<[string, RequestInit]>;
    expect(calls.map(([url]) => url.split("/").at(-1))).toEqual(["list", "upload-request", "complete", "remove"]);
    for (const [url, init] of calls) { expect(url).not.toContain(publicAccess.token); expect(init.method).toBe("POST"); expect(new Headers(init.headers).has("authorization")).toBe(false); expect(JSON.parse(String(init.body)).token).toBe(publicAccess.token); }
    expect(JSON.parse(String(calls[3]![1].body))).toEqual({ token: publicAccess.token, mediaId: asset.id, version: 2 });
  });
  it("passes exact file bytes to browser SHA-256 and excludes the filename from reservation metadata", async () => {
    const hash = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    const digest = vi.fn(async () => Uint8Array.from(hash.match(/../g)!, value => Number.parseInt(value, 16)).buffer);
    vi.stubGlobal("crypto", { randomUUID: () => syntheticUploadBody().requestKey, subtle: { digest } });
    const file = new File(["abc"], "합성-개인파일명.png", { type: "image/png" }); Object.defineProperty(file, "arrayBuffer", { value: async () => new TextEncoder().encode("abc").buffer });
    const body = await prepareMediaUpload(file, { mediaType: "FOOT_PHOTO", laterality: "LEFT", toeNumber: null, replaceAssetId: null });
    expect(digest).toHaveBeenCalledWith("SHA-256", new TextEncoder().encode("abc").buffer);
    expect(body.checksum).toBe(hash);
    expect(body.sizeBytes).toBe(3); expect(JSON.stringify(body)).not.toContain(file.name);
    await expect(prepareMediaUpload(new File(["x"], "x.svg", { type: "image/svg+xml" }), body)).rejects.toThrow("JPEG");
    const tooLarge = new File(["x"], "x.png", { type: "image/png" }); Object.defineProperty(tooLarge, "size", { value: 10 * 1024 * 1024 + 1 });
    await expect(prepareMediaUpload(tooLarge, body)).rejects.toThrow("10MiB");
    await expect(prepareMediaUpload(new File([], "empty.png", { type: "image/png" }), body)).rejects.toThrow("0바이트");
  });
  it("uses signed URLs without credentials or referrer and downloads into a blob", async () => {
    const signed = "https://storage.example.test/synthetic-object?token=synthetic-signed";
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(null, { status: 200 })).mockResolvedValueOnce(new Response(JSON.stringify({ data: { url: signed, expiresAt: "2026-10-13T01:00:00.000Z" } }))).mockResolvedValueOnce(new Response("synthetic image", { headers: { "content-type": "image/png" } })); vi.stubGlobal("fetch", fetcher);
    const file = new File(["x"], "private.png", { type: "image/png" }); await putMediaFile(signed, file);
    const blob = await fetchMediaBlob(publicAccess, syntheticMediaAsset().id);
    expect(blob.type).toBe("image/png");
    const upload = fetcher.mock.calls[0]![1] as RequestInit; const download = fetcher.mock.calls[2]![1] as RequestInit;
    expect(upload).toMatchObject({ method: "PUT", body: file, credentials: "omit", referrerPolicy: "no-referrer" });
    expect(Object.keys(upload.headers!)).toEqual(["content-type"]); expect(download).toMatchObject({ method: "GET", credentials: "omit", referrerPolicy: "no-referrer" });
    expect(download.headers).toBeUndefined();
    await expect(putMediaFile("javascript:synthetic", file)).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });
});

it("reads a local Node photo from the authorized same-origin download response", async () => {
  vi.stubEnv("VITE_PLATFORM", "node");
  const fetcher = vi.fn(async () =>
    new Response("synthetic photo", { headers: { "content-type": "image/png" } }),
  );
  vi.stubGlobal("fetch", fetcher);
  try {
    const asset = syntheticMediaAsset();
    const blob = await fetchMediaBlob(publicAccess, asset.id);
    expect(await blob.text()).toBe("synthetic photo");
    expect(fetcher).toHaveBeenCalledExactlyOnceWith("/api/v1/public/questionnaire/media/download", expect.objectContaining({
      method: "POST", credentials: "same-origin", headers: expect.objectContaining({ accept: "image/*" }),
      body: JSON.stringify({ token: publicAccess.token, mediaId: asset.id }),
    }));
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});
