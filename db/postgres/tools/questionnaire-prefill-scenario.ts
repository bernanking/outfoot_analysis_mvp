import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type postgres from 'postgres';
import { createPublicQuestionnaireService, generateQuestionnaireToken } from '@outfoot/api-core';
import { currentQuestionnaire } from '@outfoot/questionnaire-definitions';
import { createPostgresPublicQuestionnaireStore } from '../../../packages/server-adapters/src/postgres/stores.ts';
import { syntheticAnswers } from '../../../scripts/check-questionnaires.mjs';

// Runs only in the disposable first-deploy PG17. Public operations use the limited API connection.
export async function checkQuestionnairePrefill(owner: postgres.Sql, api: postgres.Sql) {
  const service = createPublicQuestionnaireService({ store: createPostgresPublicQuestionnaireStore(api) });
  async function organization() {
    const id = randomUUID(), staff = randomUUID();
    await owner`insert into public.organizations(id,name) values (${id},'합성 기관')`;
    await owner`insert into public.app_users(id,organization_id,login_id,display_name,role)
      values (${staff},${id},${staff.slice(0,12)},'합성 시술자','PRACTITIONER')`;
    return { id, staff };
  }
  async function customer(org: Awaited<ReturnType<typeof organization>>) {
    const id = randomUUID();
    await owner`insert into public.patients(id,organization_id,name) values (${id},${org.id},'동명 합성 고객')`;
    return { id, org };
  }
  async function round(patient: Awaited<ReturnType<typeof customer>>, sequence: number) {
    const id = randomUUID(), link = randomUUID(), { token, tokenHash } = await generateQuestionnaireToken();
    await owner`insert into public.consultations(id,organization_id,patient_id,practitioner_id,sequence,status)
      values (${id},${patient.org.id},${patient.id},${patient.org.staff},${sequence},'QUESTIONNAIRE')`;
    await owner`insert into public.questionnaire_links(id,organization_id,consultation_id,issued_by,token_hash,expires_at)
      values (${link},${patient.org.id},${id},${patient.org.staff},${tokenHash},now()+interval '1 day')`;
    return { id, link, token };
  }
  const submit = (token: string, marker: string, expectedSubmissionVersion?: number) =>
    service.submit({ token, submissionKey: randomUUID(), definitionVersion: currentQuestionnaire.version,
      answers: syntheticAnswers(marker), expectedSubmissionVersion }, randomUUID());
  const org = await organization(), person = await customer(org);
  const first = await round(person, 1), source = await round(person, 2);
  assert.equal((await service.open({token: first.token})).data.initialAnswers, undefined);
  await submit(first.token, '1회');
  await submit(source.token, '2회');
  await submit(source.token, '2회 수정본', 1);
  await submit(first.token, '1회 나중에 수정한 답변', 1);
  await round(person, 3);
  const removed = await round(person, 4);
  await submit(removed.token, '삭제된 상담');
  await owner`update public.consultations set deleted_at=now(),deleted_by=${org.staff},deletion_reason='합성 삭제' where id=${removed.id}`;
  const current = await round(person, 5);
  await submit((await round(person, 6)).token, '후속 회차');
  await submit((await round(await customer(org), 4)).token, '동일 기관 다른 고객');
  await submit((await round(await customer(await organization()), 4)).token, '다른 기관 고객');

  const original = async () => (await owner`select to_jsonb(s) as snapshot from public.questionnaire_submissions s where consultation_id=${source.id}`)[0].snapshot;
  const before = await original();
  const opened = (await service.open({token: current.token})).data;
  assert.deepEqual(opened, {state:'OPEN', definitionVersion:currentQuestionnaire.version, expiresAt:opened.expiresAt,
    submittedAt:null, revokeReason:null, initialAnswers:syntheticAnswers('2회 수정본')});
  await submit(current.token, '이번 회차 변경');
  const saved = (await service.open({token: current.token})).data;
  assert.equal(saved.initialAnswers, undefined);
  assert.deepEqual(saved.revision, {version:1, mediaIds:[], answers:syntheticAnswers('이번 회차 변경')});
  assert.deepEqual(await original(), before);

  const obsolete = await round(person, 7);
  await owner`insert into public.questionnaire_submissions(organization_id,consultation_id,link_id,definition_version,submission_key,answers)
    values (${org.id},${obsolete.id},${obsolete.link},'old-definition',${randomUUID()},${owner.json(syntheticAnswers('과거 정의'))})`;
  const later = await round(person, 8);
  assert.equal((await service.open({token: later.token})).data.initialAnswers, undefined);
}
