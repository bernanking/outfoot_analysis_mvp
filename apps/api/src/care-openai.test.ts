import { describe, expect, it, vi } from "vitest";
import { createAiFixture } from "@outfoot/api-core";
import type { AiInputSnapshot } from "@outfoot/contracts";
import { currentQuestionnaire } from "@outfoot/questionnaire-definitions";
import { createCareOpenAiProvider } from "./care-openai.ts";

function snapshot(): AiInputSnapshot {
  const input = createAiFixture();
  input.submission!.definitionVersion = currentQuestionnaire.version;
  input.submission!.answers = { C04: 3, C02: "비공개 합성 문장", N01: ["L1"] };
  input.visit!.fields = { V04: 5, V03: "악화", V09_FACT: "발가락 주변 눌림 흔적" };
  input.visit!.confirmations = { C04: { status: "CONFIRMED", value: 5, reason: "비공개 사유", note: "비공개 메모" } };
  return input;
}
const sourceItem = (text: string, ...sourceRefs: string[]) => ({ text, sourceRefs });
function draft() {
  return {
    summary: sourceItem("고객은 왼쪽 엄지가 불편하며 방문 시 불편감이 커졌다고 기록했습니다.", "questionnaire.N01", "visit.V03"),
    procedure: [sourceItem("왼쪽 엄지 주변의 압박 부위를 먼저 확인하세요.", "questionnaire.N01")],
    care: [sourceItem("착화 시 엄지에 닿는 곳을 고객과 확인하세요.", "questionnaire.N01")],
    cautions: [sourceItem("불편감 변화와 활동 상황을 다시 확인하세요.", "visit.V03")],
  };
}
function completed(data: unknown) {
  return { status: "completed", output: [{ type: "reasoning" }, { type: "message", role: "assistant", status: "completed",
    content: [{ type: "output_text", text: JSON.stringify(data) }] }] };
}
function provider(fetcher: typeof fetch, includeText = false) {
  const env: Record<string, string> = { OPENAI_API_KEY: "synthetic-token", OPENAI_MODEL: "example-model", OUTFOOT_CARE_INCLUDE_FREE_TEXT: String(includeText) };
  return createCareOpenAiProvider(key => env[key], fetcher)!;
}

function withFootprint(input: AiInputSnapshot) {
  const jobId = "40000000-0000-4000-8000-000000000001";
  const mediaId = "50000000-0000-4000-8000-000000000001";
  const provenance = { kind: "REAL", provider: "MANUAL_REVIEW", providerVersion: "test" } as const;
  input.footprint.feet.LEFT = { state: "FILE", slotRevision: 1, reason: null, media: { id: mediaId, status: "READY", mediaType: "FOOTPRINT", laterality: "LEFT", version: 1,
    checksum: "b".repeat(64), mimeType: "image/jpeg", sizeBytes: 1024, width: 20, height: 20, assessment: { version: 1, quality: "USABLE", reason: "비공개 파일 메모" } } };
  input.footprint.selected = { jobId, status: "SUCCEEDED", currentness: "CURRENT", inputSnapshotHash: input.footprint.currentInputHash,
    errorCode: null, provenance, resultVersion: "footprint-result-v1", result: { schemaVersion: "footprint-result-v1", inputSnapshotHash: input.footprint.currentInputHash,
      status: "SUCCEEDED", provenance, analyzedAt: "2026-12-01T00:00:00.000Z", error: null, screening: { status: "NOT_CONFIGURED", labels: [], criteriaVersion: null },
      feet: { LEFT: { status: "SUCCEEDED", mediaId, quality: "USABLE", reason: null, observations: [],
        measurements: { footLengthMm: { status: "ESTIMATED", value: 245, unit: "mm", method: "비공개 분석 메모", reason: null },
          footWidthMm: { status: "NOT_MEASURABLE", value: null, unit: "mm", method: null, reason: "측정 불가" },
          contactAreaMm2: { status: "NOT_PROVIDED", value: null, unit: "mm2", method: null, reason: "자료 없음" } } },
        RIGHT: { status: "NOT_PROVIDED", mediaId: null, quality: null, reason: "자료 없음", measurements: null, observations: [] } } } };
  return input;
}

describe("server-side OpenAI care support", () => {
  it("requires both explicit settings", () => {
    for (const env of [{}, { OPENAI_API_KEY: "key" }, { OPENAI_MODEL: "model" }, { OPENAI_MODEL: " ", OPENAI_API_KEY: "key" }] as Record<string, string>[]) {
      expect(createCareOpenAiProvider(key => env[key])).toBeNull();
    }
  });
  it("sends only labeled case evidence to Responses and returns the review draft", async () => {
    const transport = vi.fn<typeof fetch>(async () => Response.json(completed(draft())));
    const input = snapshot();
    input.submission!.answers.UNKNOWN = "비공개 임의 값";
    input.submission!.answers.C11 = ["비공개 위조 선택지"];
    input.submission!.definitionContent = '{"private":"비공개 정의 내용"}';
    const result = await provider(transport).generate(input);
    expect(result.summary).toBe(draft().summary.text);
    expect(result.procedure).toEqual(draft().procedure.map(i => i.text));
    expect(result.cautions.join(" ")).toMatch(/발도장/);
    expect(transport).toHaveBeenCalledTimes(1);
    const [url, init] = transport.mock.calls[0]!;
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(init).toMatchObject({ method: "POST", redirect: "error" });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer synthetic-token");
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({ model: "example-model", store: false, text: { format: { type: "json_schema", strict: true } } });
    expect(body.input).toContain("현재 불편 정도");
    expect(body.input).toContain("L1 · 왼쪽 엄지");
    expect(body.input).toContain("visit.V04");
    expect(body.input).toContain("confirmed.C04");
    for (const value of [input.consultationId, input.organizationId, input.submission!.id, input.footprint.currentInputHash, "비공개", "위조 선택지", "발가락 주변 눌림 흔적"]) expect(body.input).not.toContain(value);
  });
  it("includes known narrative fields only with opt-in; drops common direct identifiers and internal notes", async () => {
    const transport = vi.fn<typeof fetch>(async () => Response.json(completed(draft())));
    const input = snapshot();
    input.submission!.answers.C02 = "010-1234-5678에 연락";
    input.visit!.fields.V10_REASON = "name@example.test 주소로 보냄";
    await provider(transport, true).generate(input);
    const body = String(transport.mock.calls[0]![1]?.body);
    expect(body).toContain("발가락 주변 눌림 흔적");
    expect(body).not.toMatch(/010-1234-5678|example\.test|비공개 메모|비공개 사유/);
  });
  it("sends only current, usable real footprint evidence and preserves estimate status", async () => {
    const input = withFootprint(snapshot());
    const out = draft();
    out.summary = sourceItem("왼발 발도장 길이는 245mm로 추정됩니다.", "footprint.LEFT.footLengthMm", "questionnaire.N01", "visit.V03");
    const transport = vi.fn<typeof fetch>(async () => Response.json(completed(out)));
    expect((await provider(transport).generate(input)).summary).toBe(out.summary.text);
    const body = JSON.parse(String(transport.mock.calls[0]![1]?.body));
    expect(body.input).toContain("ESTIMATED");
    expect(body.input).not.toMatch(/비공개|40000000-|50000000-|image\/jpeg|checksum/);
  });
  it.each(["stale", "mock", "wrong-media", "unusable"] as const)("excludes %s footprint evidence and rejects a citation to it", async reason => {
    const input = withFootprint(snapshot());
    const selection = input.footprint.selected!;
    const left = selection.result!.feet!.LEFT;
    if (reason === "stale") { input.footprint.currentInputHash = "c".repeat(64); selection.currentness = "STALE"; }
    if (reason === "wrong-media") left.mediaId = "60000000-0000-4000-8000-000000000001";
    if (reason === "unusable") input.footprint.feet.LEFT.media!.assessment.quality = "NEEDS_REVIEW";
    if (reason === "mock") {
      selection.provenance = selection.result!.provenance = { kind: "MOCK", provider: "MOCK", providerVersion: "test", fixtureId: "SUCCESS" };
      left.measurements!.footLengthMm = { status: "NOT_PROVIDED", value: null, unit: "mm", method: null, reason: "fixture" };
      left.observations = [{ sourceMediaId: left.mediaId!, text: "합성 수치 245mm" }];
    }
    const out = draft();
    out.procedure = [sourceItem("발도장 길이를 확인하세요.", "footprint.LEFT.footLengthMm")];
    const transport = vi.fn<typeof fetch>(async () => Response.json(completed(out)));
    await expect(provider(transport, true).generate(input)).rejects.toHaveProperty("code", "OUTPUT_INVALID");
    expect(JSON.parse(String(transport.mock.calls[0]![1]?.body)).input).not.toContain("245");
  });
  it.each(["missing reference", "invented length", "missing visit coverage", "pressure claim", "shape"] as const)("rejects model output with %s", async mode => {
    const out = draft();
    if (mode === "missing reference") out.care = [sourceItem("확인", "visit.MISSING")];
    if (mode === "invented length") out.care = [sourceItem("왼발 길이는 245mm입니다.", "questionnaire.N01")];
    if (mode === "pressure claim") out.care = [sourceItem("발도장 분석 결과 족저압이 높습니다.", "questionnaire.N01")];
    if (mode === "missing visit coverage") {
      out.summary = sourceItem("엄지 불편을 확인했습니다.", "questionnaire.N01");
      out.cautions = [sourceItem("상태를 재확인하세요.", "questionnaire.N01")];
    }
    await expect(provider(async () => Response.json(completed(mode === "shape" ? { ...out, extra: true } : out))).generate(snapshot()))
      .rejects.toMatchObject({ code: "OUTPUT_INVALID", message: "OUTPUT_INVALID" });
  });
  it.each(["uncited unit", "changed dimension", "wrong side", "estimate certainty", "unsafe procedure", "pressure units"] as const)("rejects a draft with %s", async mode => {
    const input = withFootprint(snapshot());
    const out = draft();
    const text = {
      "uncited unit": "왼발 길이는 24.5cm로 추정됩니다.",
      "changed dimension": "왼발 발도장 폭은 245mm로 추정됩니다.",
      "wrong side": "오른발 발도장 길이는 245mm로 추정됩니다.",
      "estimate certainty": "왼발 발도장 길이는 245mm로 실측했습니다.",
      "unsafe procedure": "고객에게 항생제를 처방하세요.",
      "pressure units": "발바닥 압력은 30kPa입니다.",
    }[mode];
    out.procedure = [sourceItem(text, "footprint.LEFT.footLengthMm")];
    await expect(provider(async () => Response.json(completed(out))).generate(input)).rejects.toHaveProperty("code", "OUTPUT_INVALID");
  });
  it("preserves a documented manual visit measurement as visit evidence", async () => {
    const input = snapshot();
    input.visit!.fields.PV07_STATE = "측정";
    input.visit!.fields.PV07_LEFT_WIDTH = 92;
    const out = draft();
    out.summary = sourceItem("방문 기록에 왼발 폭이 92mm로 측정되었습니다.", "visit.PV07_LEFT_WIDTH");
    const result = await provider(async () => Response.json(completed(out))).generate(input);
    expect(result.summary).toBe(out.summary.text);
  });
  it("declines before transport when there are no shareable source fields", async () => {
    const input = snapshot();
    input.submission!.answers = { C02: "비공개 합성 문장" };
    input.visit = null;
    const transport = vi.fn<typeof fetch>();
    await expect(provider(transport).generate(input)).rejects.toHaveProperty("code", "INPUT_INVALID");
    expect(transport).not.toHaveBeenCalled();
  });
  it.each([
    [() => Promise.reject(new Error("private email@example.test")), "OUTCOME_UNKNOWN"],
    [() => Promise.reject(new DOMException("private", "TimeoutError")), "OUTCOME_UNKNOWN"],
    [() => Promise.resolve(new Response("synthetic-token private", { status: 401 })), "PROVIDER_FAILED"],
    [() => Promise.resolve(new Response("private", { status: 503 })), "OUTCOME_UNKNOWN"],
    [() => Promise.resolve(Response.json({ status: "in_progress" })), "OUTCOME_UNKNOWN"],
    [() => Promise.resolve(Response.json({ status: "incomplete", incomplete_details: { reason: "max_output_tokens" } })), "OUTPUT_INVALID"],
    [() => Promise.resolve(Response.json({ status: "completed", output: [{ type: "message", role: "assistant", status: "completed", content: [{ type: "refusal", refusal: "private" }] }] })), "SAFETY_REFUSAL"],
    [() => Promise.resolve(new Response("private non-json")), "OUTPUT_INVALID"],
  ] as const)("classifies an upstream error without leaking sensitive messages or retrying", async (handler, code) => {
    const transport = vi.fn<typeof fetch>(handler);
    await expect(provider(transport).generate(snapshot())).rejects.toMatchObject({ code, message: code });
    expect(transport).toHaveBeenCalledTimes(1);
  });
});
