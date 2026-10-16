import type postgres from "postgres";
import { type AiJobStore, type AiWorkerStore, type StoredAiJob } from "@outfoot/api-core";
import { aiJobSchema, aiJobRequestSchema, aiInputSnapshotSchema, aiMockScenarioSchema } from "@outfoot/contracts";
import { consultationOperations, withApiRole } from "./database.ts";
import { readFootprintInput, analysisConsultation } from "./footprintDatabase.ts";
import { prepareFootprintInput, canonicalAiJson, currentAiConfiguration } from "@outfoot/api-core";
import { definitionByVersion, deriveSafetyFlags } from "@outfoot/questionnaire-definitions";

import type { ConsultationRecord } from "@outfoot/api-core";
type Tx = postgres.TransactionSql;
type JsonRow = Record<string, unknown>;
function stored(row: JsonRow, events: unknown[]): StoredAiJob {
  const value = aiJobSchema.parse({
    id: row.id, consultationId: row.consultation_id, idempotencyKey: row.idempotency_key, inputVersion: row.input_version,
    inputSnapshotHash: row.input_hash, requestedBy: row.requested_by, createdAt: row.created_at, finishedAt: row.finished_at,
    status: row.status, attempt: row.attempt, maxAttempts: row.max_attempts, runAfter: row.run_after,
    dispatchState: row.dispatch_state, retryOf: row.retry_of, retryAcknowledgedAt: row.retry_acknowledged_at,
    provenance: row.provenance, errorCode: row.error_code, result: row.result, events, currentness: "CURRENT",
  });
  const { currentness, ...job } = value;
  void currentness; // 최신성은 저장하지 않고 조회마다 계산합니다.
  return { ...job, organizationId: String(row.organization_id), inputSnapshot: aiInputSnapshotSchema.parse(row.input_snapshot), request: aiJobRequestSchema.parse(row.request_payload) };
}
// PostgreSQL json timestamptz는 +00:00이므로 공통 계약의 UTC ISO 형식으로 명시 변환합니다.
function timestamps(row: JsonRow): JsonRow {
  for (const key of ["created_at", "finished_at", "run_after", "retry_acknowledged_at"]) if (row[key] !== null) row[key] = new Date(String(row[key])).toISOString();
  return row;
}
export function createPostgresAiJobStore(sql: postgres.Sql): AiJobStore {
  const { transactionFor } = consultationOperations();
  const read = async (tx: Tx, org: string, consult: string, filter = tx``): Promise<StoredAiJob[]> => {
    const rows = await tx<{ job: JsonRow }[]>`select to_jsonb(j) as job from (select id,organization_id,consultation_id,requested_by,idempotency_key,request_payload,
      input_version,input_snapshot,input_hash,provenance,status,attempt,max_attempts,run_after,dispatch_state,retry_of,retry_acknowledged_at,error_code,result,created_at,finished_at
      from public.ai_jobs) j
      where organization_id = ${org}::uuid and consultation_id = ${consult}::uuid ${filter} order by created_at desc, id desc limit 20`;
    return Promise.all(rows.map(async ({ job }) => {
      const events = await tx`select sequence::integer, attempt, event, status, error_code as "errorCode", occurred_at as "occurredAt"
        from public.ai_job_events where job_id = ${String(job.id)}::uuid order by sequence`;
      return stored(timestamps(job), events.map(e => ({ ...e, occurredAt: (e.occurredAt as Date).toISOString() })));
    }));
  };
  return { transaction: work => withApiRole(sql, async tx => {
    const { lockStaff, lockConsultation } = transactionFor(tx);
    return work({
      lockStaff, lockConsultation,
      async readInput(c) {
        return readAiInput(tx, c);
      },
      jobs: (org, consult) => read(tx, org, consult),
      findKey: async (org, consult, key) => (await read(tx, org, consult, tx`and idempotency_key = ${key}::uuid`))[0] ?? null,
      findJob: async (org, consult, id) => (await read(tx, org, consult, tx`and id = ${id}::uuid`))[0] ?? null,
      async insert(input) {
        const [row] = await tx`insert into public.ai_jobs(organization_id,consultation_id,requested_by,idempotency_key,request_payload,
          input_version,input_snapshot,input_hash,provenance,retry_of,retry_acknowledged_at)
          values(${input.organizationId}::uuid,${input.consultationId}::uuid,${input.requestedBy}::uuid,${input.request.idempotencyKey}::uuid,
            ${tx.json(input.request)},${input.request.version},${tx.json(input.snapshot)},${input.hash},${tx.json(input.provenance)},
            ${input.request.retryOf}::uuid,case when ${input.request.acknowledgeDuplicate} then clock_timestamp() else null end) returning id::text`;
        await tx`insert into public.audit_logs(organization_id,actor_user_id,action,entity_type,entity_id,metadata,request_id)
          values(${input.organizationId}::uuid,${input.requestedBy}::uuid,${input.request.retryOf ? "AI_JOB_RETRIED" : "AI_JOB_REQUESTED"},
            'CONSULTATION',${input.consultationId}::uuid,${tx.json({ jobId: row.id, inputVersion: String(input.request.version), ...(input.request.retryOf ? { retryOf: input.request.retryOf } : {}) })},${input.requestId.slice(0,100)})`;
        return (await read(tx, input.organizationId, input.consultationId, tx`and id = ${row.id}::uuid`))[0]!;
      },
    });
  }) };
}

export function createPostgresAiWorkerStore(sql: postgres.Sql): AiWorkerStore {
  const run = async <T>(work: (tx: Tx) => Promise<T>): Promise<T> => (await sql.begin(async tx => {
    await tx.unsafe("set local role outfoot_worker"); return work(tx);
  })) as T;
  return {
    claim: () => run(async tx => {
      const [{ job }] = await tx<{ job: JsonRow | null }[]>`select public.claim_ai_job() as job`;
      if (!job) return null;
      const parsed = stored(timestamps(job), []);
      return { id: parsed.id, lockToken: String(job.lock_token), inputSnapshot: parsed.inputSnapshot,
        inputSnapshotHash: parsed.inputSnapshotHash, provenance: parsed.provenance };
    }),
    startDispatch: (id, token) => run(async tx => (await tx`select public.dispatch_ai_job(${id}::uuid,${token}::uuid) as ok`)[0]!.ok as boolean),
    finish: (id, token, execution, error) => run(async tx => (await tx`select public.finish_ai_job(${id}::uuid,${token}::uuid,${execution === null ? null : tx.json(execution.result)},${error},${execution?.raw ?? null},${execution?.parsed == null ? null : tx.json(execution.parsed as postgres.JSONValue)}) as ok`)[0]!.ok as boolean),
    retryBeforeDispatch: (id, token) => run(async tx => (await tx`select public.retry_ai_before_dispatch(${id}::uuid,${token}::uuid) as ok`)[0]!.ok as boolean),
  };
}

export function createPostgresAiInvocationGuard(sql: postgres.Sql) {
  return async (nonce: string, issuedAt: number): Promise<boolean> => (await sql.begin(async tx => {
    await tx.unsafe("set local role outfoot_worker");
    return (await tx`select public.consume_ai_invocation(${nonce}::uuid,${issuedAt}::bigint) as ok`)[0]!.ok as boolean;
  })) as boolean;
}

export async function readAiInput(tx: Tx, c: ConsultationRecord) {
  c = await analysisConsultation(tx, c);
  const [original] = await tx`select id::text,definition_version as "definitionVersion",answers
    from public.questionnaire_submissions where organization_id=${c.organizationId}::uuid and consultation_id=${c.id}::uuid`;
  const [visitRow] = await tx`select version,completion_state as "completionState",confirmed_types as "confirmedTypes",fields,
    additional_answers as "additionalAnswers",confirmations from public.visit_records
    where organization_id=${c.organizationId}::uuid and consultation_id=${c.id}::uuid order by version desc limit 1`;
  const [approval] = await tx`select scenario from public.ai_synthetic_approvals
    where organization_id=${c.organizationId}::uuid and consultation_id=${c.id}::uuid and version=${c.version}`;
  const scenario = approval ? aiMockScenarioSchema.parse(approval.scenario) : null;
  const footprint = await readFootprintInput(tx, c);
  const currentInputHash = (await prepareFootprintInput(footprint.snapshot)).inputSnapshotHash;
  // Pending/running attempts do not replace the latest terminal evidence. Failures are not skipped.
  const [selected] = await tx`select id::text as "jobId",input_hash as "inputSnapshotHash",status,provenance,error_code as "errorCode",result
    from public.footprint_jobs where organization_id=${c.organizationId}::uuid and consultation_id=${c.id}::uuid
    and status not in ('QUEUED','RUNNING') order by created_at desc,id desc limit 1`;
  const cleanFoot = (side: "LEFT" | "RIGHT") => {
    const f = footprint.snapshot.feet[side];
    if (!f.media) return f;
    const { object, ...media } = f.media; void object;
    return { ...f, media };
  };
  const definition = original ? definitionByVersion(String(original.definitionVersion)) : null;
  const submission = aiInputSnapshotSchema.shape.submission.parse(original ? { ...original, definitionStatus: definition ? "AVAILABLE" : "UNAVAILABLE", definitionContent: canonicalAiJson(definition ?? { status: "DEFINITION_UNAVAILABLE", version: original.definitionVersion }) } : null);
  const visit = aiInputSnapshotSchema.shape.visit.parse(visitRow ? { ...visitRow, confirmations: Object.fromEntries(Object.entries(visitRow.confirmations).map(([id, raw]) => {
    const { status, value, reason, note } = raw as { status: string; value?: unknown; reason: string; note: string };
    return [id, { status, ...(value === undefined ? {} : { value }), reason, note }];
  })) } : null);
  const types = await tx`select concern_type from public.consultation_concern_types
    where organization_id=${c.organizationId}::uuid and consultation_id=${c.id}::uuid order by concern_type`;
  const snapshot = aiInputSnapshotSchema.parse({ schemaVersion: "ai-input-v1", mode: "SUMMARY_ONLY", organizationId: c.organizationId, consultationId: c.id,
    consultationVersion: c.version, dataOrigin: scenario ? "SYNTHETIC" : "UNVERIFIED",
    concernTypes: visit?.confirmedTypes ?? [...new Set(types.map(t => t.concern_type))], submission, visit,
    safetyFlags: deriveSafetyFlags(submission, visit),
    footprint: { currentInputHash, feet: { LEFT: cleanFoot("LEFT"), RIGHT: cleanFoot("RIGHT") }, selected: selected ? { ...selected,
      resultVersion: selected.result ? "footprint-result-v1" : null, currentness: selected.inputSnapshotHash === currentInputHash ? "CURRENT" : "STALE" } : null },
    practitionerSupplement: "NOT_STORED", configuration: await currentAiConfiguration(),
  });
  return { snapshot, scenario };
}
