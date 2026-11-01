import { createPinia } from "pinia";
import { describe, expect, it, vi } from "vitest";
import { signInForTest } from "../test/session";
import { getWorkQueueSummary } from "./workQueue";

const counts = { LINK_NEEDED: 3, AWAITING_QUESTIONNAIRE: 2, READY_FOR_VISIT: 1, IN_VISIT: 1, ANALYSIS_REVIEW: 1 };
describe("작업함 웹 서비스(인증/fetch 대역)", () => {
  it.each(["MINE", "ORGANIZATION"] as const)("%s를 인증된 POST 본문으로만 보내고 DTO를 검증한다", async scope => {
    const auth = await signInForTest(createPinia());
    const result = { scope, counts, total: 8 };
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ data: result })));
    vi.stubGlobal("fetch", fetcher);
    await expect(getWorkQueueSummary(scope)).resolves.toEqual(result);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toMatch(/\/consultations\/queue-summary$/); expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ scope });
    expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${auth.stored()!.accessToken}`);
  });
  it("잘못된 건수/합계와 조회 실패를 0건으로 바꾸지 않는다", async () => {
    await signInForTest(createPinia());
    const fetcher = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", fetcher);
    for (const data of [{ scope: "MINE", counts: {}, total: 0 }, { scope: "MINE", counts, total: 0 }]) {
      fetcher.mockResolvedValueOnce(new Response(JSON.stringify({ data })));
      await expect(getWorkQueueSummary("MINE")).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
    }
    fetcher.mockRejectedValueOnce(new TypeError("synthetic network failure"));
    await expect(getWorkQueueSummary("MINE")).rejects.toMatchObject({ code: "NETWORK_ERROR" });
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: "ACCOUNT_DISABLED", message: "사용 중지", requestId: "queue-test" } }), { status: 403 }));
    await expect(getWorkQueueSummary("MINE")).rejects.toMatchObject({ status: 403, code: "ACCOUNT_DISABLED" });
  });
});
