import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import type postgres from 'postgres';
import { loginIdSchema, workQueueOf, type ConsultationStatus, type QuestionnaireLinkState, type WorkQueueKey } from '@outfoot/contracts';
import { createPostgresConsultationStore } from '../../../packages/server-adapters/src/postgres/stores.ts';

import type { Target } from './target.ts';
import { queueTargetIdentity, recoverQueueRecord, type QueueRecords, type QueueRecord } from './work-queue-state.ts';

type Check = (name: string, run: () => Promise<void>) => Promise<void>;
// Synthetic historical-state fixtures for SQL reads, not proof of API transitions or clinical finalization.
// Literal expectations are independent of workQueueOf / the generated SQL.
export const queueCases: ReadonlyArray<{ name: string; status: ConsultationStatus; links: QuestionnaireLinkState[]; expected: WorkQueueKey }> = [
  { name: 'intake', status: 'INTAKE', links: [], expected: 'LINK_NEEDED' },
  { name: 'active', status: 'QUESTIONNAIRE', links: ['ACTIVE'], expected: 'AWAITING_QUESTIONNAIRE' },
  { name: 'submitted', status: 'QUESTIONNAIRE', links: ['SUBMITTED'], expected: 'READY_FOR_VISIT' },
  { name: 'visit', status: 'IN_VISIT', links: [], expected: 'IN_VISIT' },
  { name: 'analysis', status: 'ANALYSIS_REVIEW', links: [], expected: 'ANALYSIS_REVIEW' },
  { name: 'expired', status: 'QUESTIONNAIRE', links: ['EXPIRED'], expected: 'LINK_NEEDED' },
  { name: 'revoked', status: 'QUESTIONNAIRE', links: ['REVOKED'], expected: 'LINK_NEEDED' },
  { name: 'latest-active', status: 'QUESTIONNAIRE', links: ['SUBMITTED', 'ACTIVE'], expected: 'AWAITING_QUESTIONNAIRE' },
];

export async function workQueueScenarios(sql: postgres.Sql, owner: postgres.Sql, reportCheck: Check, attest: () => Promise<void>, records: QueueRecords, target: Target) {
  // Names are fixed below. Never log exception messages, values, SQL or stacks.
  const check: Check = (name, run) => reportCheck(name, async () => {
    try { await run(); }
    catch (error) {
      console.error('FAIL ' + name + ' ' + (error instanceof assert.AssertionError ? 'AssertionError' : 'OTHER'));
      throw error;
    }
  });
  const run = randomUUID(), org = randomUUID(), other = randomUUID();
  const ids = { me: randomUUID(), peer: randomUUID(), outsider: randomUUID(), patient: randomUUID(), otherPatient: randomUUID() };
  const owned: QueueRecord = { version: 1, run, marker: 'UI16 SYNTHETIC ' + run, target: queueTargetIdentity(target), organizations: [org, other], users: [ids.me, ids.peer, ids.outsider], patients: [ids.patient, ids.otherPatient], consultations: [] as string[], links: [] as string[] };
  const marker = owned.marker;
  const manifestPath = await records.save(owned); // Durable ownership record before any preparation.
  const saveManifest = () => records.save(owned);
  const store = createPostgresConsultationStore(sql);
  const consultations = new Map<string, string>();
  // Never reset existing rows, change roles/triggers, or delete by prefix alone.
  async function prepare() {
    await attest();
    await owner.begin(async tx => {
      const [clock] = await tx`select clock_timestamp()-interval '2 days' as issued`;
      await tx`insert into public.organizations(id,name) values(${org},${marker}),(${other},${marker})`;
      for (const [id, organization] of [[ids.me, org], [ids.peer, org], [ids.outsider, other]]) {
        const loginId = loginIdSchema.parse('ui16.' + id!.replaceAll('-', '').slice(0, 27));
        await tx`insert into public.app_users(id,organization_id,login_id,display_name,role) values(${id!},${organization!},${loginId},'UI16 synthetic','PRACTITIONER')`;
      }
      await tx`insert into public.patients(id,organization_id,name) values(${ids.patient},${org},'UI16 synthetic'),(${ids.otherPatient},${other},'UI16 synthetic')`;
      const cases = [...queueCases.map(c => ({ ...c, organization: org, practitioner: ids.me, deleted: false })),
        { name: 'finalized', status: 'FINALIZED' as const, links: [], expected: null, organization: org, practitioner: ids.me, deleted: false },
        { name: 'deleted', status: 'INTAKE' as const, links: [], expected: null, organization: org, practitioner: ids.me, deleted: true },
        { name: 'peer', status: 'IN_VISIT' as const, links: [], expected: 'IN_VISIT', organization: org, practitioner: ids.peer, deleted: false },
        { name: 'other', status: 'IN_VISIT' as const, links: [], expected: 'IN_VISIT', organization: other, practitioner: ids.outsider, deleted: false }];
      for (const [index, c] of cases.entries()) {
        const id = randomUUID(); owned.consultations.push(id); consultations.set(c.name, id);
        await tx`insert into public.consultations(id,organization_id,patient_id,practitioner_id,sequence,status,final_decision,deleted_at,deleted_by,deletion_reason,created_at)
          values(${id},${c.organization},${c.organization === org ? ids.patient : ids.otherPatient},${c.practitioner},${index + 1},${c.status},${c.status === 'FINALIZED' ? 'ON_HOLD' : null},
            ${c.deleted ? '2026-01-01T00:00:00Z' : null}::timestamptz,${c.deleted ? ids.me : null}::uuid,${c.deleted ? 'UI16 synthetic deletion fixture' : null},'2026-01-01T00:00:00.123456Z')`;
        // Same created_at for the two links proves id desc breaks ties. UUID suffix order is fixed only inside this fresh consultation.
        for (const [i, state] of c.links.entries()) {
          const linkId = id.slice(0, 24) + String(i + 1).padStart(12, '0'); owned.links.push(linkId);
          await tx`insert into public.questionnaire_links(id,organization_id,consultation_id,issued_by,token_hash,created_at,expires_at,submitted_at,revoked_at,revoked_by,revoke_reason)
            values(${linkId},${c.organization},${id},${c.practitioner},${randomBytes(32).toString('hex')},${clock!.issued},
              ${state === 'ACTIVE' ? tx`clock_timestamp()+interval '1 day'` : tx`clock_timestamp()-interval '1 day'`},
              ${state === 'SUBMITTED' ? tx`(clock_timestamp()-interval '36 hours')` : null}::timestamptz,
              ${state === 'REVOKED' ? tx`(clock_timestamp()-interval '36 hours')` : null}::timestamptz,${state === 'REVOKED' ? c.practitioner : null}::uuid,${state === 'REVOKED' ? 'REVOKED_BY_STAFF' : null})`;
        }
      }
      await saveManifest(); // Record all IDs before COMMIT, including an ambiguous COMMIT response.
    });
  }
  async function cleanup() {
    try {
      await recoverQueueRecord(records, manifestPath, { target, owner, attest }, true);
      console.log('CLEANUP UI16 owned synthetic rows absent; record removed; no roles/triggers/configuration changed');
    } catch (error) {
      console.error('CLEANUP FAILED: retain ownership record ' + manifestPath);
      throw error;
    }
  }
  try {
    await prepare();
    const mine = { LINK_NEEDED: 3, AWAITING_QUESTIONNAIRE: 2, READY_FOR_VISIT: 1, IN_VISIT: 1, ANALYSIS_REVIEW: 1 };
    await check('MINE/organization counts exclude finalized, deleted and the other organization', async () => {
      assert.deepEqual(await store.queueCounts(org, ids.me), mine);
      assert.deepEqual(await store.queueCounts(org, null), { ...mine, IN_VISIT: 2 });
      assert.deepEqual(await store.queueCounts(other, null), { LINK_NEEDED: 0, AWAITING_QUESTIONNAIRE: 0, READY_FOR_VISIT: 0, IN_VISIT: 1, ANALYSIS_REVIEW: 0 });
      assert.deepEqual(await store.queueCounts(org, ids.outsider), { LINK_NEEDED: 0, AWAITING_QUESTIONNAIRE: 0, READY_FOR_VISIT: 0, IN_VISIT: 0, ANALYSIS_REVIEW: 0 });
    });
    await check('each queue returns its exact IDs and agrees with literal contract cases', async () => {
      for (const queue of Object.keys(mine) as WorkQueueKey[]) {
        const rows = await store.search({ organizationId: org, practitionerId: ids.me, queue, limit: 50 });
        const expected = queueCases.filter(c => c.expected === queue).map(c => consultations.get(c.name)!).sort();
        assert.deepEqual(rows.map(r => r.id).sort(), expected);
      }
      for (const c of queueCases) {
        const row = await store.get(org, consultations.get(c.name)!); assert.ok(row);
        assert.equal(workQueueOf(row.status, c.links.at(-1) ?? null), c.expected);
      }
    });
    await check('queue paging preserves created_at/id order without repeats; unfiltered search retains finalized', async () => {
      const expected = queueCases.filter(c => c.expected === 'LINK_NEEDED').map(c => consultations.get(c.name)!).sort().reverse();
      let after: { createdAt: string; id: string } | undefined; const seen: string[] = [];
      for (let i = 0; i < 4; i++) {
        const rows = await store.search({ organizationId: org, practitionerId: ids.me, queue: 'LINK_NEEDED', limit: 1, after });
        if (!rows.length) break;
        seen.push(rows[0]!.id); after = { createdAt: rows[0]!.cursorKey, id: rows[0]!.id };
      }
      assert.deepEqual(seen, expected);
      const all = await store.search({ organizationId: org, limit: 50 });
      assert.equal(all.length, 10); assert.ok(all.some(c => c.id === consultations.get('finalized')));
      assert.equal((await store.search({ organizationId: org, status: 'CLOSED', queue: 'LINK_NEEDED', limit: 50 })).length, 0);
    });
    await check('created_at outranks link id; revoked/expired latest link never falls back to older active/submitted', async () => {
      await attest();
      const consultation = consultations.get('latest-active')!, id = consultation.slice(0, 24) + '000000000000';
      owned.links.push(id); await saveManifest();
      await owner`insert into public.questionnaire_links(id,organization_id,consultation_id,issued_by,token_hash,created_at,expires_at,revoked_at,revoked_by,revoke_reason)
        values(${id},${org},${consultation},${ids.me},${randomBytes(32).toString('hex')},clock_timestamp()-interval '1 hour',clock_timestamp()-interval '1 minute',clock_timestamp(),${ids.me},'REVOKED_BY_STAFF')`;
      const view = await store.get(org, consultation); assert.equal(view?.latestLink?.id, id);
      assert.equal(view?.latestLink?.expired, true); assert.ok(view?.latestLink?.revokedAt);
      assert.deepEqual(await store.queueCounts(org, ids.me), { ...mine, LINK_NEEDED: 4, AWAITING_QUESTIONNAIRE: 1 });
      const rows = await store.search({ organizationId: org, practitionerId: ids.me, queue: 'LINK_NEEDED', limit: 50 });
      assert.ok(rows.some(r => r.id === consultation));
    });
  } finally { await cleanup(); }
}
