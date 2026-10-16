import type postgres from "postgres";
import { RouteError, type FinalReportStore, type FinalContext } from "@outfoot/api-core";
import { type FinalReportDraft, finalReportDraftSchema, finalReportRevisionSchema, finalReportMutationSchema, aiAnalysisResultSchema } from "@outfoot/contracts";
import { consultationOperations, withApiRole } from "./database.ts";
import { readAiInput } from "./aiDatabase.ts";
export function createPostgresFinalReportStore(sql: postgres.Sql): FinalReportStore {
  return { transaction: work => withApiRole(sql, async tx => {
    const ops = consultationOperations().transactionFor(tx);
    const draft = async (org: string, id: string) => {
      const [r] = await tx`select version,base_revision_id as "baseRevisionId",content,basis,saved_by::text as "savedBy",saved_at as "savedAt",consumed_by::text as "consumedBy"
        from public.final_report_drafts where organization_id=${org}::uuid and consultation_id=${id}::uuid`;
      return r ? finalReportDraftSchema.parse({ ...r, savedAt: (r.savedAt as Date).toISOString() }) : null;
    };
    const revisions = async (org: string, id: string) => (await tx`select report from public.final_report_revisions
      where organization_id=${org}::uuid and consultation_id=${id}::uuid order by revision desc`).map(r => finalReportRevisionSchema.parse(r.report));
    return work({
      async lockContext(p, id) {
        const actor = (await ops.lockStaff(p.organizationId,[p.appUserId]))[0];
        if (!actor || actor.status!=="ACTIVE" || actor.organizationStatus!=="ACTIVE") throw new RouteError(403,"ACCOUNT_DISABLED");
        const [row] = await tx`select public.lock_final_identity(${p.organizationId}::uuid,${id}::uuid) as identity`;
        if (!row.identity) return null;
        actor.organizationStatus = row.identity.organizationStatus;
        if (actor.organizationStatus!=="ACTIVE") throw new RouteError(403,"ACCOUNT_DISABLED");
        const consultation = await ops.lockConsultation(p.organizationId,id);
        if (!consultation) return null;
        const { snapshot, scenario } = await readAiInput(tx,consultation);
        return { actor,consultation,snapshot,approved:scenario!==null,identity: { organizationName:row.identity.organizationName,
          patientName:row.identity.patientName,consultationAt:consultation.createdAt,sequence:consultation.sequence,concernTypes:snapshot.concernTypes,finalizerName:actor.displayName } };
      }, draft, revisions,
      async source(org, id, sourceId) {
        const [r] = await tx`select id::text,input_hash as hash,result from public.ai_jobs where organization_id=${org}::uuid and consultation_id=${id}::uuid and id=${sourceId}::uuid`;
        return r ? { id:r.id,inputSnapshotHash:r.hash,result:r.result ? aiAnalysisResultSchema.parse(r.result):null } : null;
      },
      async request(org,id,key) {
        const [r] = await tx`select actor_id::text as "actorId",request_hash as "requestHash",response from public.final_report_requests
          where organization_id=${org}::uuid and consultation_id=${id}::uuid and idempotency_key=${key}::uuid`;
        return r ? { actorId:r.actorId,requestHash:r.requestHash,response:finalReportMutationSchema.parse(r.response) }:null;
      },
      async saveDraft(c,d,snapshot) {
        await tx`insert into public.final_report_drafts(organization_id,consultation_id,version,base_revision_id,content,basis,input_snapshot,saved_by)
          values(${c.consultation.organizationId}::uuid,${c.consultation.id}::uuid,${d.version},${d.baseRevisionId}::uuid,${tx.json(d.content)},${tx.json(d.basis)},${tx.json(snapshot)},${d.savedBy}::uuid)
          on conflict(consultation_id) do update set version=excluded.version,base_revision_id=excluded.base_revision_id,content=excluded.content,
            basis=excluded.basis,input_snapshot=excluded.input_snapshot,saved_by=excluded.saved_by,saved_at=clock_timestamp(),consumed_by=null`;
        return (await draft(c.consultation.organizationId,c.consultation.id))!;
      },
      async finalize(c: FinalContext,d: FinalReportDraft,contentHash,requestId) {
        const [{ id, at }] = await tx`select gen_random_uuid()::text as id,clock_timestamp() as at`;
        const history = await revisions(c.consultation.organizationId,c.consultation.id);
        const r = finalReportRevisionSchema.parse({ id,consultationId:c.consultation.id,revision:(history[0]?.revision??0)+1,previousRevisionId:d.baseRevisionId,
          content:d.content,basis:d.basis,identity:c.identity,finalizedBy:c.actor.id,finalizedAt:(at as Date).toISOString(),contentHash });
        await tx`insert into public.final_report_revisions(id,organization_id,consultation_id,revision,previous_revision_id,draft_version,consultation_version_after,report,input_snapshot)
          select ${id}::uuid,organization_id,consultation_id,${r.revision},base_revision_id,version,${c.consultation.version+1},${tx.json(r)},input_snapshot
          from public.final_report_drafts where organization_id=${c.consultation.organizationId}::uuid and consultation_id=${c.consultation.id}::uuid and version=${d.version}`;
        await tx`update public.consultations set status='FINALIZED',final_decision=${d.content.decision},version=version+1
          where organization_id=${c.consultation.organizationId}::uuid and id=${c.consultation.id}::uuid and version=${c.consultation.version}`;
        await tx`update public.final_report_drafts set consumed_by=${id}::uuid where organization_id=${c.consultation.organizationId}::uuid and consultation_id=${c.consultation.id}::uuid`;
        await tx`insert into public.audit_logs(organization_id,actor_user_id,action,entity_type,entity_id,metadata,request_id)
          values(${c.consultation.organizationId}::uuid,${c.actor.id}::uuid,${d.baseRevisionId?"FINAL_REPORT_REVISED":"FINAL_REPORT_FINALIZED"},'CONSULTATION',${c.consultation.id}::uuid,
          ${tx.json({ reportId:id,revision:String(r.revision),inputHash:d.basis.inputHash,...(d.baseRevisionId?{previousRevisionId:d.baseRevisionId}:{}) })},${requestId.slice(0,100)})`;
        return r;
      },
      async remember(c,key,hash,response) {
        await tx`insert into public.final_report_requests(organization_id,consultation_id,idempotency_key,actor_id,request_hash,response)
          values(${c.consultation.organizationId}::uuid,${c.consultation.id}::uuid,${key}::uuid,${c.actor.id}::uuid,${hash},${tx.json(response)})`;
      },
    });
  }) };
}
