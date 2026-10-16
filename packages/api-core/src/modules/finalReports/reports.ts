import { finalDraftSaveSchema, finalizeReportSchema, finalReportPrintSchema, type AiInputSnapshot, type FinalReportBasis, type FinalReportBlock,
  type FinalReportDraft, type FinalReportRevision, type FinalReportsResponse, type FinalReportMutation, type FinalPrintIndex, type FinalReportPrint } from "@outfoot/contracts";
import { RouteError } from "../../errors.ts";
import type { StaffPrincipal } from "../../ports.ts";
import { aiContentHash, prepareAiInput } from "../ai/input.ts";
import { parseRequestBody } from "../shared/requestBody.ts";
import type { FinalAiSource, FinalContext, FinalReportStore, FinalReportTransaction } from "./ports.ts";
export interface FinalReportConfig { appEnv: "local" | "staging" | "production"; mockEnabled: boolean }
export function reportBasis(snapshot: AiInputSnapshot, hash: string, version: number, source: FinalAiSource | null): FinalReportBasis {
  const f = snapshot.footprint.selected, a = source?.result;
  return { inputHash: hash, consultationVersion: version, analysisInputVersion: snapshot.consultationVersion, visitVersion: snapshot.visit?.version ?? null,
    configuration: snapshot.configuration, dataOrigin: snapshot.dataOrigin,
    analysisOrigin: a?.provenance.kind === "MOCK" || f?.provenance.kind === "MOCK" ? "MOCK" : f?.provenance.kind === "REAL" ? "REAL" : "NONE",
    ai: source && a ? { jobId: source.id, inputHash: source.inputSnapshotHash, resultVersion: a.schemaVersion, mode: a.mode, provenance: a.provenance, configuration: a.configuration } : null,
    footprint: f ? { jobId: f.jobId, inputHash: f.inputSnapshotHash, status: f.status, currentness: f.currentness, provenance: f.provenance } : null,
    practitionerSupplement: "NOT_STORED" };
}
export function finalizationBlocks(draft: FinalReportDraft | null, state: { currentHash: string; source: FinalAiSource | null; syntheticAllowed: boolean; appEnv: string; status: string }): FinalReportBlock[] {
  if (!draft) return ["NO_DRAFT"];
  const reasons = new Set<FinalReportBlock>(), c = draft.content, special = c.decision === "REFER_MEDICAL" || c.decision === "ON_HOLD";
  if (draft.consumedBy) reasons.add("DRAFT_CONSUMED");
  if (!["IN_VISIT", "ANALYSIS_REVIEW", "FINALIZED"].includes(state.status)) reasons.add("CONSULTATION_NOT_READY");
  if (draft.basis.inputHash !== state.currentHash) reasons.add("SOURCE_STALE");
  if (!c.customer.summary || !c.customer.precautions || (!c.customer.followUpDate && !c.customer.followUpReason) || (special && !c.closureReason)) reasons.add("REVIEW_FIELDS_REQUIRED");
  if (draft.baseRevisionId && !c.revisionReason) reasons.add("REVISION_REASON_REQUIRED");
  if (special && c.customer.direction) reasons.add("SPECIAL_CLOSURE_CARE_BLOCKED");
  if (!special && !state.syntheticAllowed) reasons.add("SYNTHETIC_ONLY");
  if (!special && !c.sourceRunId) reasons.add("AI_REQUIRED");
  if (draft.basis.analysisOrigin === "MOCK" && (!state.syntheticAllowed || state.appEnv === "production")) reasons.add("MOCK_BLOCKED");
  if (c.sourceRunId) {
    const a = state.source;
    if (!a || a.id !== c.sourceRunId || a.result?.status !== "SUCCEEDED" || a.result.validation.status !== "REVIEW_REQUIRED") reasons.add("AI_UNAVAILABLE");
    else if (a.inputSnapshotHash !== state.currentHash || draft.basis.ai?.jobId !== a.id || draft.basis.ai.inputHash !== a.inputSnapshotHash) reasons.add("SOURCE_STALE");
  }
  return [...reasons];
}
export function printReport(r: FinalReportRevision, currentId: string | null, currentHash: string): FinalReportPrint {
  return finalReportPrintSchema.parse({ schemaVersion: "final-print-v1", id: r.id, consultationId: r.consultationId, revision: r.revision,
    isCurrentRevision: currentId === r.id, inputCurrentness: r.basis.inputHash === currentHash ? "CURRENT" : "STALE", decision: r.content.decision,
    customer: r.content.customer, identity: r.identity, finalizedAt: r.finalizedAt, dataOrigin: r.basis.dataOrigin, analysisOrigin: r.basis.analysisOrigin });
}
export interface FinalReportService {
  list(p: StaffPrincipal, id: string): Promise<FinalReportsResponse>;
  save(p: StaffPrincipal, id: string, raw: unknown): Promise<FinalReportMutation>;
  finalize(p: StaffPrincipal, id: string, raw: unknown, requestId: string): Promise<FinalReportMutation>;
  printIndex(p: StaffPrincipal, id: string): Promise<FinalPrintIndex>;
  print(p: StaffPrincipal, id: string, revisionId: string): Promise<FinalReportPrint>;
}
export function createFinalReportService(store: FinalReportStore, config: FinalReportConfig): FinalReportService {
  async function context(tx: FinalReportTransaction, p: StaffPrincipal, id: string, edit = false) {
    const c = await tx.lockContext(p, id);
    if (!c) throw new RouteError(404, "NOT_FOUND");
    if (c.actor.status !== "ACTIVE" || c.actor.organizationStatus !== "ACTIVE") throw new RouteError(403, "ACCOUNT_DISABLED");
    const canEdit = c.actor.role === "PRACTITIONER" && c.actor.id === c.consultation.practitionerId;
    if (edit && !canEdit) throw new RouteError(403, "FORBIDDEN");
    return { c, canEdit };
  }
  const allowed = (c: FinalContext) => config.appEnv !== "production" && config.mockEnabled && c.approved && c.snapshot.dataOrigin === "SYNTHETIC";
  async function state(tx: FinalReportTransaction, c: FinalContext) {
    const draft = await tx.draft(c.consultation.organizationId, c.consultation.id), revisions = await tx.revisions(c.consultation.organizationId, c.consultation.id);
    const source = draft?.content.sourceRunId ? await tx.source(c.consultation.organizationId, c.consultation.id, draft.content.sourceRunId) : null;
    const { inputSnapshotHash: hash } = await prepareAiInput(c.snapshot);
    return { draft, revisions, source, hash, currentId: revisions[0]?.id ?? null };
  }
  async function mutate(p: StaffPrincipal, id: string, raw: unknown, mode: "SAVE" | "FINALIZE", requestId = "") {
    const request = mode === "SAVE" ? parseRequestBody(finalDraftSaveSchema, raw, {}) : parseRequestBody(finalizeReportSchema, raw, {});
    const requestHash = await aiContentHash({ mode, request });
    return store.transaction(async tx => {
      const { c } = await context(tx, p, id, true);
      const previous = await tx.request(p.organizationId, id, request.idempotencyKey);
      if (previous) {
        if (previous.actorId !== p.appUserId || previous.requestHash !== requestHash) throw new RouteError(409, "REQUEST_KEY_REUSED");
        return { ...previous.response, replayed: true };
      }
      const s = await state(tx, c);
      if (request.version !== c.consultation.version || request.draftVersion !== (s.draft?.version ?? 0) || request.baseRevisionId !== s.currentId) throw new RouteError(409, "VERSION_CONFLICT");
      if (!["IN_VISIT", "ANALYSIS_REVIEW", "FINALIZED"].includes(c.consultation.status)) throw new RouteError(409, "INVALID_STATE");
      let response: FinalReportMutation;
      if ("content" in request) {
        const source = request.content.sourceRunId ? await tx.source(p.organizationId, id, request.content.sourceRunId) : null;
        if (request.content.sourceRunId && !source) throw new RouteError(400, "VALIDATION_ERROR");
        const draft = await tx.saveDraft(c, { version: request.draftVersion + 1, baseRevisionId: s.currentId, content: request.content,
          basis: reportBasis(c.snapshot, s.hash, c.consultation.version, source), savedBy: p.appUserId, consumedBy: null }, c.snapshot);
        response = { consultationId: id, replayed: false, draft, revision: null };
      } else {
        const blocks = finalizationBlocks(s.draft, { currentHash: s.hash, source: s.source, syntheticAllowed: allowed(c), appEnv: config.appEnv, status: c.consultation.status });
        if (blocks.length) throw new RouteError(409, "INVALID_STATE", { fieldErrors: { finalization: blocks.join(",") } });
        if (s.draft!.baseRevisionId !== s.currentId) throw new RouteError(409, "VERSION_CONFLICT");
        const revision = await tx.finalize(c, s.draft!, await aiContentHash({ content: s.draft!.content, basis: s.draft!.basis, identity: c.identity }), requestId);
        response = { consultationId: id, replayed: false, draft: null, revision };
      }
      await tx.remember(c, request.idempotencyKey, requestHash, response);
      return response;
    });
  }
  return {
    list: (p, id) => store.transaction(async tx => {
      const { c, canEdit } = await context(tx, p, id), s = await state(tx, c);
      return { consultationId: id, version: c.consultation.version, canEdit, mockEligible: allowed(c), currentRevisionId: s.currentId, currentInputHash: s.hash,
        draft: s.draft, revisions: s.revisions, blockingReasons: finalizationBlocks(s.draft, { currentHash: s.hash, source: s.source, syntheticAllowed: allowed(c), appEnv: config.appEnv, status: c.consultation.status }) };
    }),
    save: (p, id, raw) => mutate(p, id, raw, "SAVE"),
    finalize: (p, id, raw, requestId) => mutate(p, id, raw, "FINALIZE", requestId),
    printIndex: (p, id) => store.transaction(async tx => {
      await context(tx, p, id);
      const revisions = await tx.revisions(p.organizationId, id);
      return { consultationId: id, currentRevisionId: revisions[0]?.id ?? null, revisions: revisions.map(({ id, revision, finalizedAt }) => ({ id, revision, finalizedAt })) };
    }),
    print: (p, id, revisionId) => store.transaction(async tx => {
      const { c } = await context(tx, p, id), s = await state(tx, c), r = s.revisions.find(r => r.id === revisionId);
      if (!r) throw new RouteError(404, "NOT_FOUND");
      return printReport(r, s.currentId, s.hash);
    }),
  };
}
