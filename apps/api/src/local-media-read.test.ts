import { expect, it, vi } from "vitest";
import { withLocalMediaRead } from "./local-media-read.ts";

const storage = "https://127.0.0.1:50854";
const grant = storage + "/synthetic?signature=synthetic";
const app = "http://127.0.0.1:50852";
const publicPath = "/api/v1/public/questionnaire/media/download";
const request = (path = publicPath, method = "POST") => new Request(app + path, {
  method, headers: { accept: "image/*" },
});
const allowed = () => Response.json({ data: { url: grant, expiresAt: "2099-01-01T00:00:00Z" } });

it("returns authorized bytes with no-store even when storage requires a private certificate", async () => {
  const api = vi.fn(async () => allowed());
  const bytes = Uint8Array.of(137, 80, 78, 71);
  const fetcher = vi.fn(async () => new Response(bytes, { headers: { "content-type": "image/png" } }));
  const response = await withLocalMediaRead(api, storage, fetcher)(request());
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("image/png");
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
  expect(fetcher).toHaveBeenCalledExactlyOnceWith(grant, expect.objectContaining({ redirect: "error" }));
});

it("keeps authorization failures and the JSON grant contract for other requests", async () => {
  const denied = Response.json({ error: { code: "NOT_FOUND" } }, { status: 404 });
  const api = vi.fn(async () => denied).mockImplementationOnce(async () => allowed()).mockImplementationOnce(async () => allowed());
  const fetcher = vi.fn();
  const handle = withLocalMediaRead(api, storage, fetcher);
  const json = await handle(new Request(app + publicPath, { method: "POST" }));
  expect((await json.json()).data.url).toBe(grant);
  const other = await handle(request("/api/v1/ready", "GET"));
  expect((await other.json()).data.url).toBe(grant);
  expect(await handle(request())).toBe(denied);
  expect(fetcher).not.toHaveBeenCalled();
});

it("rejects a grant for any other storage authority", async () => {
  const api = async () => Response.json({ data: { url: "https://outside.invalid/private", expiresAt: "2099-01-01T00:00:00Z" } });
  const fetcher = vi.fn();
  const response = await withLocalMediaRead(api, storage, fetcher)(request());
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain("outside.invalid");
  expect(fetcher).not.toHaveBeenCalled();
});

it("denies non-image responses from storage", async () => {
  const fetcher = vi.fn(async () => new Response("<html>synthetic</html>", { headers: { "content-type": "text/html" } }));
  const response = await withLocalMediaRead(async () => allowed(), storage, fetcher)(request());
  expect(response.status).toBe(503);
});

it("accepts the staff download path and refuses an oversized storage reply", async () => {
  const fetcher = vi.fn(async () => new Response("synthetic", {
    headers: { "content-type": "image/png", "content-length": String(11 * 1024 * 1024) },
  }));
  const handle = withLocalMediaRead(async () => allowed(), storage, fetcher);
  const response = await handle(request("/api/v1/media/00000000-0000-4000-8000-000000000001/download", "GET"));
  expect(fetcher).toHaveBeenCalledOnce();
  expect(response.status).toBe(503);
});
