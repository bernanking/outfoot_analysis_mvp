import type postgres from "postgres";
import { RouteError, type CareAnalysisStore, type CareRun } from "@outfoot/api-core";
import { careAnalysisResultSchema } from "@outfoot/contracts";
import { consultationOperations, withApiRole } from "../../../../supabase/functions/api/database.ts";
import { readAiInput } from "../../../../supabase/functions/api/aiDatabase.ts";

type RunRow = Omit<CareRun, "createdAt" | "savedAt" | "result"> & {
  createdAt: Date;
  savedAt: Date | null;
  result: unknown;
};

export function createPostgresCareAnalysisStore(sql: postgres.Sql, { schemaInstalled = true } = {}): CareAnalysisStore {
  function requireSchema() {
    if (!schemaInstalled) throw new RouteError(503, "CONFIG_INVALID");
  }
  const { transactionFor } = consultationOperations();
  return {
    transaction: work => withApiRole(sql, async tx => {
      const { lockStaff, lockConsultation } = transactionFor(tx);
      async function read(org: string, id: string, key?: string): Promise<CareRun | null> {
        if (!schemaInstalled) return null;
        const [row] = await tx<RunRow[]>`
          select id, request_key as key, previous_run_id as "previousRunId", actor_id as "actorId",
            input_hash as "inputHash", model, status, result, opinion, save_version as "saveVersion",
            saved_at as "savedAt", created_at as "createdAt"
          from public.care_analysis_runs where organization_id = ${org}::uuid and consultation_id = ${id}::uuid
            ${key === undefined ? tx`` : tx`and request_key = ${key}::uuid`}
          order by run_order desc limit 1`;
        if (!row) return null;
        return { ...row, result: row.result === null ? null : careAnalysisResultSchema.parse(row.result),
          createdAt: row.createdAt.toISOString(), savedAt: row.savedAt?.toISOString() ?? null };
      }
      return work({
        async context(principal, id) {
          const org = principal.organizationId;
          const [actor] = await lockStaff(org, [principal.appUserId]);
          if (!actor || actor.status !== "ACTIVE" || actor.organizationStatus !== "ACTIVE") throw new RouteError(403, "ACCOUNT_DISABLED");
          // Same staff → organization/patient → consultation lock order as final reports.
          const [row] = await tx`select public.lock_final_identity(${org}::uuid, ${id}::uuid) as identity`;
          if (!row.identity) return null;
          if (row.identity.organizationStatus !== "ACTIVE") throw new RouteError(403, "ACCOUNT_DISABLED");
          const consultation = await lockConsultation(org, id);
          if (!consultation) return null;
          const { snapshot } = await readAiInput(tx, consultation);
          const canEdit = schemaInstalled && actor.role === "PRACTITIONER" && actor.id === consultation.practitionerId &&
            (consultation.status === "IN_VISIT" || consultation.status === "ANALYSIS_REVIEW");
          return { canEdit, snapshot, identity: { patientName: row.identity.patientName, sequence: consultation.sequence } };
        },
        latest: (org, id) => read(org, id),
        byKey: (org, id, key) => read(org, id, key),
        async insert(org, id, input) {
          requireSchema();
          await tx`insert into public.care_analysis_runs
              (id,organization_id,consultation_id,request_key,previous_run_id,actor_id,input_hash,model,opinion)
            values (${input.id}::uuid,${org}::uuid,${id}::uuid,${input.key}::uuid,${input.previousRunId}::uuid,
              ${input.actorId}::uuid,${input.inputHash},${input.model},
              coalesce((select opinion from public.care_analysis_runs where organization_id = ${org}::uuid
                and consultation_id = ${id}::uuid and id = ${input.previousRunId}::uuid),''))`;
        },
        async finish(org, id, runId, result, outcomeUnknown = false) {
          requireSchema();
          const failureStatus = outcomeUnknown ? "OUTCOME_UNKNOWN" : "FAILED";
          await tx`update public.care_analysis_runs set status = ${result === null ? failureStatus : "SUCCEEDED"},
              result = ${result === null ? null : tx.json(result)}
            where organization_id = ${org}::uuid and consultation_id = ${id}::uuid and id = ${runId}::uuid
              and status = 'RUNNING'`;
        },
        async save(org, id, runId, opinion, actorId) {
          requireSchema();
          const saved = await tx`update public.care_analysis_runs set opinion = ${opinion}, save_version = save_version + 1,
              saved_by = ${actorId}::uuid, saved_at = clock_timestamp()
            where organization_id = ${org}::uuid and consultation_id = ${id}::uuid and id = ${runId}::uuid
              and status = 'SUCCEEDED' returning id`;
          if (!saved.length) throw new RouteError(409, "VERSION_CONFLICT");
        },
      });
    }),
  };
}
