import type postgres from "postgres";
import { buildFootprintSnapshot, type FootprintJobStore, type FootprintWorkerStore, type StoredFootprintJob } from "@outfoot/api-core";
import { footprintJobSchema, footprintJobRequestSchema, footprintInputSnapshotSchema, footprintMockScenarioSchema } from "@outfoot/contracts";
import { consultationOperations, withApiRole } from "./database.ts";
import { mediaOperations } from "./mediaDatabase.ts";

import type { ConsultationRecord } from "@outfoot/api-core";
type Tx = postgres.TransactionSql;
type JsonRow = Record<string, unknown>;
function stored(row: JsonRow, events: unknown[]): StoredFootprintJob {
  const value = footprintJobSchema.parse({
    id: row.id, consultationId: row.consultation_id, idempotencyKey: row.idempotency_key, inputVersion: row.input_version,
    inputSnapshotHash: row.input_hash, requestedBy: row.requested_by, createdAt: row.created_at, finishedAt: row.finished_at,
    status: row.status, attempt: row.attempt, maxAttempts: row.max_attempts, runAfter: row.run_after,
    dispatchState: row.dispatch_state, retryOf: row.retry_of, retryAcknowledgedAt: row.retry_acknowledged_at,
    provenance: row.provenance, errorCode: row.error_code, result: row.result, events, currentness: "CURRENT",
  });
  const { currentness, ...job } = value;
  void currentness; // 최신성은 저장하지 않고 조회마다 계산합니다.
  return { ...job, organizationId: String(row.organization_id), inputSnapshot: footprintInputSnapshotSchema.parse(row.input_snapshot), request: footprintJobRequestSchema.parse(row.request_payload) };
}
// PostgreSQL json timestamptz는 +00:00이므로 공통 계약의 UTC ISO 형식으로 명시 변환합니다.
function timestamps(row: JsonRow): JsonRow {
  for (const key of ["created_at", "finished_at", "run_after", "retry_acknowledged_at"]) if (row[key] !== null) row[key] = new Date(String(row[key])).toISOString();
  return row;
}
export function createPostgresFootprintJobStore(sql: postgres.Sql): FootprintJobStore {
  const { transactionFor } = consultationOperations();
  const read = async (tx: Tx, org: string, consult: string, filter = tx``): Promise<StoredFootprintJob[]> => {
    const rows = await tx<{ job: JsonRow }[]>`select to_jsonb(j) as job from (select id,organization_id,consultation_id,requested_by,idempotency_key,request_payload,
      input_version,input_snapshot,input_hash,provenance,status,attempt,max_attempts,run_after,dispatch_state,retry_of,retry_acknowledged_at,error_code,result,created_at,finished_at
      from public.footprint_jobs) j
      where organization_id = ${org}::uuid and consultation_id = ${consult}::uuid ${filter} order by created_at desc, id desc limit 20`;
    return Promise.all(rows.map(async ({ job }) => {
      const events = await tx`select sequence::integer, attempt, event, status, error_code as "errorCode", occurred_at as "occurredAt"
        from public.footprint_job_events where job_id = ${String(job.id)}::uuid order by sequence`;
      return stored(timestamps(job), events.map(e => ({ ...e, occurredAt: (e.occurredAt as Date).toISOString() })));
    }));
  };
  return { transaction: work => withApiRole(sql, async tx => {
    const { lockStaff, lockConsultation } = transactionFor(tx);
    return work({
      lockStaff, lockConsultation,
      async readInput(c) {
        return readFootprintInput(tx, c);
      },
      jobs: (org, consult) => read(tx, org, consult),
      findKey: async (org, consult, key) => (await read(tx, org, consult, tx`and idempotency_key = ${key}::uuid`))[0] ?? null,
      findJob: async (org, consult, id) => (await read(tx, org, consult, tx`and id = ${id}::uuid`))[0] ?? null,
      async insert(input) {
        const [row] = await tx`insert into public.footprint_jobs(organization_id,consultation_id,requested_by,idempotency_key,request_payload,
          input_version,input_snapshot,input_hash,provenance,retry_of,retry_acknowledged_at)
          values(${input.organizationId}::uuid,${input.consultationId}::uuid,${input.requestedBy}::uuid,${input.request.idempotencyKey}::uuid,
            ${tx.json(input.request)},${input.request.version},${tx.json(input.snapshot)},${input.hash},${tx.json(input.provenance)},
            ${input.request.retryOf}::uuid,case when ${input.request.acknowledgeDuplicate} then clock_timestamp() else null end) returning id::text`;
        await tx`insert into public.audit_logs(organization_id,actor_user_id,action,entity_type,entity_id,metadata,request_id)
          values(${input.organizationId}::uuid,${input.requestedBy}::uuid,${input.request.retryOf ? "FOOTPRINT_JOB_RETRIED" : "FOOTPRINT_JOB_REQUESTED"},
            'CONSULTATION',${input.consultationId}::uuid,${tx.json({ jobId: row.id, inputVersion: String(input.request.version), ...(input.request.retryOf ? { retryOf: input.request.retryOf } : {}) })},${input.requestId.slice(0,100)})`;
        return (await read(tx, input.organizationId, input.consultationId, tx`and id = ${row.id}::uuid`))[0]!;
      },
    });
  }) };
}

export function createPostgresFootprintWorkerStore(sql: postgres.Sql): FootprintWorkerStore {
  const run = async <T>(work: (tx: Tx) => Promise<T>): Promise<T> => (await sql.begin(async tx => {
    await tx.unsafe("set local role outfoot_worker"); return work(tx);
  })) as T;
  return {
    claim: () => run(async tx => {
      const [{ job }] = await tx<{ job: JsonRow | null }[]>`select public.claim_footprint_job() as job`;
      if (!job) return null;
      const parsed = stored(timestamps(job), []);
      return { id: parsed.id, lockToken: String(job.lock_token), inputSnapshot: parsed.inputSnapshot,
        inputSnapshotHash: parsed.inputSnapshotHash, provenance: parsed.provenance };
    }),
    startDispatch: (id, token) => run(async tx => (await tx`select public.dispatch_footprint_job(${id}::uuid,${token}::uuid) as ok`)[0]!.ok as boolean),
    finish: (id, token, result, error) => run(async tx => (await tx`select public.finish_footprint_job(${id}::uuid,${token}::uuid,${result === null ? null : tx.json(result)},${error}) as ok`)[0]!.ok as boolean),
    retryBeforeDispatch: (id, token) => run(async tx => (await tx`select public.retry_footprint_before_dispatch(${id}::uuid,${token}::uuid) as ok`)[0]!.ok as boolean),
  };
}

export function createPostgresFootprintInvocationGuard(sql: postgres.Sql) {
  return async (nonce: string, issuedAt: number): Promise<boolean> => (await sql.begin(async tx => {
    await tx.unsafe("set local role outfoot_worker");
    return (await tx`select public.consume_footprint_invocation(${nonce}::uuid,${issuedAt}::bigint) as ok`)[0]!.ok as boolean;
  })) as boolean;
}

export async function analysisConsultation(tx: Tx, c: ConsultationRecord): Promise<ConsultationRecord> {
  const [row] = await tx`select analysis_input_version from public.consultations where organization_id=${c.organizationId}::uuid and id=${c.id}::uuid`;
  return { ...c, version: Number(row.analysis_input_version) };
}
export async function readFootprintInput(tx: Tx, c: ConsultationRecord) {
  c = await analysisConsultation(tx, c);
  const media = mediaOperations();
        const [submission] = await tx`select id::text, definition_version as "definitionVersion" from public.questionnaire_submissions
          where organization_id = ${c.organizationId}::uuid and consultation_id = ${c.id}::uuid`;
        const [visit] = await tx`select version, completion_state as "completionState", confirmed_types as "confirmedTypes" from public.visit_records
          where organization_id = ${c.organizationId}::uuid and consultation_id = ${c.id}::uuid order by version desc limit 1`;
        const [approval] = await tx`select scenario from public.footprint_synthetic_approvals
          where organization_id = ${c.organizationId}::uuid and consultation_id = ${c.id}::uuid and version = ${c.version}`;
        const scenario = approval ? footprintMockScenarioSchema.parse(approval.scenario) : null;
        const base = {
          dataOrigin: scenario ? "SYNTHETIC" as const : "UNVERIFIED" as const, organizationId: c.organizationId,
          consultationId: c.id, consultationVersion: c.version, submission: footprintInputSnapshotSchema.shape.submission.parse(submission ?? null), visit: footprintInputSnapshotSchema.shape.visit.parse(visit ?? null),
        };
        const mt = media.transactionFor(tx);
        return { scenario, snapshot: buildFootprintSnapshot({ ...base, media: await mt.listMedia(c.organizationId, c.id), slots: await mt.listFootprintSlots(c.organizationId, c.id) }) };
}
