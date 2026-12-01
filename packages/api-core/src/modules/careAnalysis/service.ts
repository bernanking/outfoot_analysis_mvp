import {
  careAnalysisOpinionSchema, careAnalysisRequestSchema, careAnalysisResultSchema, careAnalysisViewSchema,
  type AiInputSnapshot, type CareAnalysisResult, type CareAnalysisView,
} from "@outfoot/contracts";
import { RouteError } from "../../errors.ts";
import type { StaffPrincipal } from "../../ports.ts";
import { aiContentHash } from "../ai/input.ts";
import { parseRequestBody } from "../shared/requestBody.ts";

export interface CareRun {
  id: string; key: string; previousRunId: string | null; actorId: string; inputHash: string; model: string;
  status: "RUNNING" | "SUCCEEDED" | "FAILED" | "OUTCOME_UNKNOWN"; result: CareAnalysisResult | null;
  opinion: string; saveVersion: number; savedAt: string | null; createdAt: string;
}
interface Context {
  canEdit: boolean; snapshot: AiInputSnapshot; identity: { patientName: string; sequence: number };
}
type Reservation = Pick<CareRun, "id" | "key" | "previousRunId" | "actorId" | "inputHash" | "model">;
export interface CareAnalysisTransaction {
  context(principal: StaffPrincipal, id: string): Promise<Context | null>;
  latest(org: string, id: string): Promise<CareRun | null>;
  byKey(org: string, id: string, key: string): Promise<CareRun | null>;
  insert(org: string, id: string, input: Reservation): Promise<void>;
  finish(org: string, id: string, runId: string, result: CareAnalysisResult | null, unknownOutcome?: boolean): Promise<void>;
  save(org: string, id: string, runId: string, opinion: string, actorId: string): Promise<void>;
}
export interface CareAnalysisStore { transaction<T>(fn: (tx: CareAnalysisTransaction) => Promise<T>): Promise<T> }
interface Provider { model: string; generate(snapshot: AiInputSnapshot): Promise<CareAnalysisResult> }
export interface CareAnalysisService {
  get(principal: StaffPrincipal, id: string): Promise<CareAnalysisView>;
  analyze(principal: StaffPrincipal, id: string, raw: unknown): Promise<CareAnalysisView>;
  save(principal: StaffPrincipal, id: string, raw: unknown): Promise<CareAnalysisView>;
}

export function createCareAnalysisService(store: CareAnalysisStore, provider: Provider | null,
  allowUnverified: boolean, now = Date.now): CareAnalysisService {
  const abandoned = (run: CareRun) => run.status === "RUNNING" && now() - Date.parse(run.createdAt) >= 180_000;
  const available = (snapshot: AiInputSnapshot) => !!provider && (snapshot.dataOrigin === "SYNTHETIC" || allowUnverified);
  const ready = (snapshot: AiInputSnapshot) => !!snapshot.submission && snapshot.visit?.completionState === "COMPLETE";

  async function load(tx: CareAnalysisTransaction, p: StaffPrincipal, id: string) {
    const context = await tx.context(p, id);
    if (!context) throw new RouteError(404, "NOT_FOUND");
    const inputHash = await aiContentHash(context.snapshot);
    const run = await tx.latest(p.organizationId, id);
    return { ...context, inputHash, run };
  }
  type State = Awaited<ReturnType<typeof load>>;
  function view(id: string, state: State): CareAnalysisView {
    const { run, snapshot } = state;
    return careAnalysisViewSchema.parse({ consultationId: id, ...state.identity, available: available(snapshot),
      canEdit: state.canEdit, ready: ready(snapshot),
      run: run && { id: run.id, status: abandoned(run) ? "OUTCOME_UNKNOWN" : run.status, current: run.inputHash === state.inputHash,
        result: run.result, model: run.model, opinion: run.opinion, savedAt: run.savedAt, saveVersion: run.saveVersion, createdAt: run.createdAt },
    });
  }
  const get: CareAnalysisService["get"] = (p, id) => store.transaction(async tx => view(id, await load(tx, p, id)));

  return {
    get,
    async analyze(p, id, raw) {
      const request = parseRequestBody(careAnalysisRequestSchema, raw, {});
      const org = p.organizationId;
      const reservation = await store.transaction(async tx => {
        const state = await load(tx, p, id);
        if (!state.canEdit) throw new RouteError(403, "FORBIDDEN");
        const existing = await tx.byKey(org, id, request.requestKey);
        if (existing) {
          if (existing.actorId !== p.appUserId || existing.previousRunId !== request.previousRunId) throw new RouteError(409, "REQUEST_KEY_REUSED");
          return { view: view(id, state) };
        }
        if (!provider || !available(state.snapshot)) throw new RouteError(503, "CONFIG_INVALID");
        if (!ready(state.snapshot)) throw new RouteError(409, "INVALID_STATE");
        if (request.previousRunId !== (state.run?.id ?? null)) throw new RouteError(409, "VERSION_CONFLICT");
        if (state.run?.status === "RUNNING") {
          if (!abandoned(state.run)) throw new RouteError(409, "INVALID_STATE");
          await tx.finish(org, id, state.run.id, null, true);
        }
        const runId = crypto.randomUUID();
        await tx.insert(org, id, { id: runId, key: request.requestKey, previousRunId: request.previousRunId,
          inputHash: state.inputHash, model: provider.model, actorId: p.appUserId });
        return { runId, snapshot: state.snapshot, provider };
      });
      if (reservation.view) return reservation.view;
      // Reserve before dispatch so concurrent requests/replays never issue a second paid call.
      let result: CareAnalysisResult | null = null;
      let unknownOutcome = false;
      try { result = careAnalysisResultSchema.parse(await reservation.provider.generate(reservation.snapshot)); }
      catch (error) {
        unknownOutcome = error instanceof Error && "code" in error && error.code === "OUTCOME_UNKNOWN";
      }
      await store.transaction(tx => tx.finish(org, id, reservation.runId, result, unknownOutcome));
      return get(p, id);
    },
    async save(p, id, raw) {
      const request = parseRequestBody(careAnalysisOpinionSchema, raw, {});
      return store.transaction(async tx => {
        const state = await load(tx, p, id);
        if (!state.canEdit) throw new RouteError(403, "FORBIDDEN");
        const { run } = state;
        if (!run || run.id !== request.runId || run.inputHash !== state.inputHash) throw new RouteError(409, "VERSION_CONFLICT");
        if (run.status !== "SUCCEEDED") throw new RouteError(409, "INVALID_STATE");
        if (run.saveVersion !== request.saveVersion) {
          if (run.saveVersion === request.saveVersion + 1 && run.opinion === request.opinion) return view(id, state);
          throw new RouteError(409, "VERSION_CONFLICT");
        }
        await tx.save(p.organizationId, id, run.id, request.opinion, p.appUserId);
        return view(id, { ...state, run: await tx.latest(p.organizationId, id) });
      });
    },
  };
}
