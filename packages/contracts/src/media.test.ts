import { describe, expect, it } from "vitest";
import { mediaUploadRequestSchema, mediaAssessmentRequestSchema, mediaSlotRequestSchema, publicQuestionnaireSubmitRequestSchema } from "./index.ts";
const input = { requestKey: "00000000-0000-4000-8000-000000000001", mediaType: "FOOTPRINT", laterality: "LEFT", mimeType: "image/png", sizeBytes: 70, checksum: "a".repeat(64) };
describe("T09 file contracts", () => {
  it.each(["", " \t\n ", null, undefined])("normalizes optional empty reasons (%s) to null", reason => {
    expect(mediaAssessmentRequestSchema.parse({ version: 0, quality: "USABLE", reason }).reason).toBeNull();
    expect(mediaSlotRequestSchema.parse({ version: 0, state: "NOT_PROVIDED", reason }).reason).toBeNull();
    expect(mediaAssessmentRequestSchema.safeParse({ version: 0, quality: "UNUSABLE", reason }).success).toBe(false);
    expect(mediaSlotRequestSchema.safeParse({ version: 0, state: "CAPTURE_UNAVAILABLE", reason }).success).toBe(false);
  });
  it("trims real reasons and retains the length limit for required and optional reasons", () => {
    for (const quality of ["USABLE", "UNUSABLE"] as const) {
      expect(mediaAssessmentRequestSchema.parse({ version: 0, quality, reason: " 합성 사유 " }).reason).toBe("합성 사유");
      expect(mediaAssessmentRequestSchema.safeParse({ version: 0, quality, reason: "가".repeat(501) }).success).toBe(false);
    }
    for (const state of ["NOT_PROVIDED", "CAPTURE_UNAVAILABLE"] as const) {
      expect(mediaSlotRequestSchema.parse({ version: 0, state, reason: " 합성 사유 " }).reason).toBe("합성 사유");
      expect(mediaSlotRequestSchema.safeParse({ version: 0, state, reason: "가".repeat(501) }).success).toBe(false);
    }
  });
  it("requires explicit footprint side and refuses file paths/names and tenant injection", () => {
    expect(mediaUploadRequestSchema.safeParse(input).success).toBe(true);
    for(const extra of [{laterality:"UNSPECIFIED"},{toeNumber:1},{fileName:"patient.png"},{objectPath:"foreign"},{organizationId:input.requestKey}]) expect(mediaUploadRequestSchema.safeParse({...input,...extra}).success).toBe(false);
  });
  it("rejects excessive bytes, unsafe MIME, malformed hashes and duplicate submission IDs", () => {
    for(const extra of [{sizeBytes:10*1024*1024+1},{mimeType:"image/svg+xml"},{checksum:"raw"}]) expect(mediaUploadRequestSchema.safeParse({...input,...extra}).success).toBe(false);
    expect(publicQuestionnaireSubmitRequestSchema.safeParse({token:"x".repeat(43),submissionKey:input.requestKey,definitionVersion:"v1",answers:{},mediaIds:[input.requestKey,input.requestKey]}).success).toBe(false);
  });
  it("requires a reason for unusable files and unavailable capture and rejects identity injection", () => {
    expect(mediaAssessmentRequestSchema.safeParse({version:0,quality:"UNUSABLE"}).success).toBe(false);
    expect(mediaSlotRequestSchema.safeParse({version:0,state:"CAPTURE_UNAVAILABLE"}).success).toBe(false);
    expect(mediaAssessmentRequestSchema.safeParse({version:0,quality:"USABLE",recordedBy:input.requestKey}).success).toBe(false);
  });
});
