import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type postgres from 'postgres';
import type { StaffPrincipal } from '@outfoot/api-core';
import { createPostgresCareAnalysisStore } from '../../../packages/server-adapters/src/postgres/care-analysis.ts';

// Used only by the first-deploy disposable PG17 container.
export async function checkCareAnalysisStore(owner: postgres.Sql, api: postgres.Sql) {
  const store = createPostgresCareAnalysisStore(api);
  const org = randomUUID(), otherOrg = randomUUID(), patient = randomUUID(), consult = randomUUID();
  const assigned = randomUUID(), peer = randomUUID(), admin = randomUUID(), outsider = randomUUID();
  await owner`insert into public.organizations(id,name) values (${org},'합성 기관 A'),(${otherOrg},'합성 기관 B')`;
  for (const [organization, id, role] of [[org,assigned,'PRACTITIONER'],[org,peer,'PRACTITIONER'],[org,admin,'ADMIN'],[otherOrg,outsider,'ADMIN']] as const) {
    await owner`insert into public.app_users(id,organization_id,login_id,display_name,role)
      values (${id},${organization},${id.slice(0,12)},'합성 직원',${role})`;
  }
  await owner`insert into public.patients(id,organization_id,name) values (${patient},${org},'합성 고객')`;
  await owner`insert into public.consultations(id,organization_id,patient_id,practitioner_id,sequence,status)
    values (${consult},${org},${patient},${assigned},1,'IN_VISIT')`;
  const principal = (appUserId: string, organizationId = org): StaffPrincipal => ({
    appUserId, organizationId, role:'ADMIN', authUserId:randomUUID(), loginId:'synthetic',
    displayName:'합성 직원', organizationName:'합성 기관', passwordChangeRequired:false,
  });
  const context = (who: StaffPrincipal) => store.transaction(tx => tx.context(who,consult));
  const view = await context(principal(assigned));
  assert.ok(view);
  assert.deepEqual(view.identity, {patientName:'합성 고객',sequence:1});
  assert.equal(view.canEdit,true);
  assert.equal(view.snapshot.consultationId,consult);
  assert.equal((await context(principal(peer)))?.canEdit,false);
  assert.equal((await context(principal(admin)))?.canEdit,false);
  assert.equal(await context(principal(outsider,otherOrg)),null);

  const first = {id:randomUUID(),key:randomUUID(),inputHash:'a'.repeat(64),model:'synthetic',actorId:assigned,previousRunId:null};
  const result = {summary:'합성 요약',procedure:[],care:[],cautions:[]};
  const run = () => store.transaction(tx => tx.latest(org,consult));
  await store.transaction(tx => tx.insert(org,consult,first));
  assert.equal((await run())?.status,'RUNNING');
  await assert.rejects(store.transaction(tx => tx.insert(org,consult,{...first,id:randomUUID()})),{code:'23505'});
  await store.transaction(tx => tx.finish(org,consult,first.id,result));
  await store.transaction(tx => tx.finish(org,consult,first.id,null));
  await store.transaction(tx => tx.save(org,consult,first.id,'합성 의견',assigned));
  const saved = await run();
  assert.ok(saved);
  assert.equal(saved.status,'SUCCEEDED');
  assert.deepEqual(saved.result,result);
  assert.equal(saved.saveVersion,1);
  assert.ok(saved.savedAt);
  const second = {...first,id:randomUUID(),key:randomUUID(),previousRunId:first.id};
  await store.transaction(tx => tx.insert(org,consult,second));
  await store.transaction(tx => tx.finish(org,consult,second.id,null));
  const failed = await run();
  assert.deepEqual([failed?.id, failed?.status, failed?.opinion, failed?.saveVersion, failed?.savedAt],
    [second.id,'FAILED','합성 의견',0,null]);
  assert.equal(failed?.previousRunId,first.id);
  const third = {...first,id:randomUUID(),key:randomUUID(),previousRunId:second.id};
  await store.transaction(tx => tx.insert(org,consult,third));
  await store.transaction(tx => tx.finish(org,consult,third.id,null,true));
  await store.transaction(tx => tx.finish(org,consult,third.id,result));
  const unknown = await store.transaction(tx => tx.byKey(org,consult,third.key));
  assert.equal(unknown?.status,'OUTCOME_UNKNOWN');
  assert.equal(unknown.result,null);
  await assert.rejects(store.transaction(tx => tx.save(org,consult,third.id,'합성 의견',assigned)), {code:'VERSION_CONFLICT'});
  assert.deepEqual(await store.transaction(tx => tx.byKey(org,consult,first.key)),saved);
  assert.equal(await store.transaction(tx => tx.byKey(otherOrg,consult,first.key)),null);
  await assert.rejects(owner`update public.care_analysis_runs set result='{}' where id=${first.id}`,{code:'23514'});
  const [access] = await owner`select has_any_column_privilege('outfoot_worker','public.care_analysis_runs','select,insert,update') as worker,
    has_table_privilege('outfoot_api','public.care_analysis_runs','delete') as remove,
    has_column_privilege('outfoot_api','public.care_analysis_runs','input_hash','update') as alter_input`;
  assert.deepEqual([access.worker,access.remove,access.alter_input],[false,false,false]);
  const legacy = createPostgresCareAnalysisStore(api, {schemaInstalled:false});
  assert.equal((await legacy.transaction(tx => tx.context(principal(assigned),consult)))?.canEdit,false);
  assert.equal(await legacy.transaction(tx => tx.latest(org,consult)),null);
  assert.equal(await legacy.transaction(tx => tx.byKey(org,consult,first.key)),null);
  await assert.rejects(legacy.transaction(tx => tx.insert(org,consult,second)), {code:'CONFIG_INVALID'});

  const closed = randomUUID();
  await owner`insert into public.consultations(id,organization_id,patient_id,practitioner_id,sequence,status,final_decision)
    values (${closed},${org},${patient},${assigned},2,'FINALIZED','ON_HOLD')`;
  assert.equal((await store.transaction(tx => tx.context(principal(assigned),closed)))?.canEdit,false);
  await owner`update public.consultations set deleted_at=now(),deleted_by=${admin},deletion_reason='합성' where id=${consult}`;
  assert.equal(await context(principal(assigned)),null);
  await owner`update public.app_users set status='INACTIVE' where id=${assigned}`;
  await assert.rejects(context(principal(assigned)),{code:'ACCOUNT_DISABLED'});
}
