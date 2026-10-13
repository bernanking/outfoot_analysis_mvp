import { createPinia } from "pinia";
import { describe, expect, it, vi } from "vitest";
import { getConsultationWork, saveConsultationVisit } from "./consultationWork";
import { signInForTest } from "../test/session";

// 요청의 업무 토큰·경로·본문과 응답 계약 경계 검사. 실제 DB 저장 검사는 아닙니다.
describe("상담 작업 서비스", () => {
  it("uses staff-authenticated GET/PUT with the frozen version/body in JSON and no answer in the URL", async () => {
    const auth = await signInForTest(createPinia());
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ error: { code: "NOT_FOUND", message: "합성 찾을 수 없음", requestId: "work-test" } }), { status: 404 }));
    vi.stubGlobal("fetch", fetcher);
    const body = { version: 4, completionState: "DRAFT" as const, confirmedTypes: ["NAIL" as const], fields: { V02: "합성 검사 입력", V04: 0 }, additionalAnswers: {}, confirmations: {} };
    await expect(getConsultationWork("id/unsafe")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(saveConsultationVisit("id/unsafe", body)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const calls = fetcher.mock.calls as unknown as Array<[string, RequestInit]>;
    expect(calls[0]![0]).toMatch(/\/consultations\/id%2Funsafe\/work$/); expect(calls[0]![1].method).toBe("GET");
    expect(calls[1]![0]).toMatch(/\/consultations\/id%2Funsafe\/visit$/); expect(calls[1]![1].method).toBe("PUT");
    expect(JSON.parse(String(calls[1]![1].body))).toEqual(body);
    expect(calls.every(([url]) => !url.includes("합성 검사 입력"))).toBe(true);
    expect(new Headers(calls[1]![1].headers).get("authorization")).toBe(`Bearer ${auth.stored()!.accessToken}`);
  });
  it("rejects unstructured successful responses instead of accepting a claimed saved result", async () => {
    await signInForTest(createPinia());
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: { changed: true, work: { consultation: {}, visit: { fields: { V04: 0 } } } } }), { status: 200 })));
    await expect(getConsultationWork("00000000-0000-4000-8000-000000000102")).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
    await expect(saveConsultationVisit("00000000-0000-4000-8000-000000000102", { version: 4, completionState: "DRAFT", confirmedTypes: ["NAIL"], fields: {}, additionalAnswers: {}, confirmations: {} })).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });
});
