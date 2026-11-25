import PrimeVue from "primevue/config";
import { createPinia } from "pinia";
import { flushPromises,mount } from "@vue/test-utils";
import { createMemoryHistory,createRouter } from "vue-router";
import { afterEach,beforeEach,describe,it,expect,vi } from "vitest";
import { signInForTest } from "../../test/session";
import FilterBar from "../lists/FilterBar.vue";
import { useAdminDeleteRequestsStore } from "../../stores/adminDeleteRequests";
import { useSessionStore } from "../../stores/session";
import { auditSearchSchema } from "@outfoot/contracts";
import { ApiError } from "../../services/http";
import AdminRecordsPanel from "./AdminRecordsPanel.vue";
import { appRoot, bodyButton, bodyFind, bodyGet, chooseOption } from "../../test/dom";
const api=vi.hoisted(()=>({search:vi.fn(),audit:vi.fn(),history:vi.fn(),remove:vi.fn(),logins:vi.fn(),users:vi.fn()}));
vi.mock("../../services/adminRecords",()=>({searchAdminRecords:api.search,searchAuditRecords:api.audit,getAdminHistory:api.history,deleteConsultation:api.remove,listRecentLogins:api.logins}));
vi.mock("../../services/adminUsers",async original=>({...await original<object>(),listAdminUsers:api.users}));
const id="00000000-0000-4000-8000-000000000016";
const record={id,patientId:id,patientName:"T16 합성 고객",sequence:1,practitionerId:id,practitionerName:"합성 시술자",status:"INTAKE",finalDecision:null,concernTypes:["NAIL"],version:1,createdAt:"2026-10-16T00:00:00Z",updatedAt:"2026-10-16T00:00:00Z",deletedAt:null,deletedBy:null,deletedByName:null,deletionReason:null};
const mounted: Array<ReturnType<typeof mount>> = [];
afterEach(() => { mounted.splice(0).forEach(w => w.unmount()); document.body.innerHTML = ""; });
beforeEach(()=>{vi.resetAllMocks();api.users.mockResolvedValue({users:[{id,displayName:"합성 관리자",status:"ACTIVE"}]});api.search.mockResolvedValue({records:[record],nextCursor:null});api.audit.mockResolvedValue({records:[],nextCursor:null,authenticationCoverage:"SUCCESS_ONLY"});api.history.mockResolvedValue({record,items:[],nextCursor:null});});
async function open(pinia=createPinia()){if(useSessionStore(pinia).status!=="authenticated")await signInForTest(pinia,"ADMIN");const router=createRouter({history:createMemoryHistory(),routes:[{path:"/:pathMatch(.*)*",component:{template:"<div />"}}]});await router.push('/admin/records/consultations');const w=mount(AdminRecordsPanel,{attachTo:appRoot(),props:{mode:"records"},global:{plugins:[pinia,router,PrimeVue]}});mounted.push(w);await flushPromises();return{w,pinia,session:useSessionStore(pinia)};}
describe("T16 실제 API 관리자 화면",()=>{
 it("실패 수집 범위·미확인 행위자를 표시하고 로그아웃 시 제거",async()=>{
  api.audit.mockResolvedValue({records:[{id,occurredAt:record.createdAt,actorType:'UNVERIFIED',actorId:null,actorName:null,action:'LOGIN_FAILED',entityType:'APP_USER',entityId:id,consultationId:null,result:'FAILED',requestId:null,source:'AUTH_HOOK',summary:[]}],nextCursor:null,authenticationCoverage:'PASSWORD_FAILURES',passwordFailureCollection:{runtimeStatus:'UNVERIFIED',lastCollectedAt:record.createdAt}});
  const{w,session}=await open();await w.setProps({mode:'audit'});await flushPromises();
  expect(w.text()).toContain('비밀번호 불일치');expect(w.text()).toContain('미등록');expect(w.text()).toContain('현재 연속 수집');
  expect(w.text()).toContain('행위자 미확인');await session.logout();await flushPromises();expect(w.text()).not.toContain('비밀번호 불일치');w.unmount();
 });
 it("조회 실패는 빈 목록이 아니며 삭제를 열지 않는다",async()=>{api.search.mockRejectedValueOnce(new Error());const{w}=await open();expect(w.text()).toContain("조회하지 못했습니다");expect(w.text()).not.toContain("조건에 맞는 기록이 없습니다");w.unmount();});
 it("삭제 사유와 같은 요청 키를 응답 유실 뒤 유지",async()=>{const{w}=await open();await w.get('[data-test="delete-open"]').trigger('click');await bodyGet('[role="alertdialog"] textarea').setValue('합성 중복 접수');api.remove.mockRejectedValueOnce(new ApiError(0,'NETWORK_ERROR'));await bodyGet('[role="alertdialog"] [data-test="confirm"]').trigger('click');await flushPromises();expect(w.text()).toContain('결과 확인 필요');expect(bodyFind('[role="alertdialog"] [data-test="delete-recover"]')).not.toBeNull();const first=api.remove.mock.calls[0];api.remove.mockResolvedValueOnce({record:{...record,deletedAt:'2026-10-16T01:00:00Z'},replayed:true});await bodyGet('[role="alertdialog"] [data-test="delete-recover"]').trigger('click');await flushPromises();expect(api.remove.mock.calls[1]).toEqual(first);w.unmount();});
 it("버전 충돌 후 자동 재삭제하지 않는다",async()=>{const{w}=await open();await w.get('[data-test="delete-open"]').trigger('click');await bodyGet('[role="alertdialog"] textarea').setValue('사유');api.remove.mockRejectedValueOnce(new ApiError(409,'VERSION_CONFLICT'));await bodyGet('[role="alertdialog"] [data-test="confirm"]').trigger('click');await flushPromises();expect(w.text()).toContain('다시 조회');expect(api.remove).toHaveBeenCalledTimes(1);expect(w.find('[data-test="delete-recover"]').exists()).toBe(false);expect(bodyFind('[data-test="delete-recover"]')).toBeNull();w.unmount();});
 it("늦은 조회는 감사 화면에 섞이지 않는다",async()=>{let resolve!:(v:unknown)=>void;api.search.mockImplementationOnce(()=>new Promise(r=>resolve=r));const{w}=await open();await w.setProps({mode:'audit'});await flushPromises();resolve({records:[record],nextCursor:null});await flushPromises();expect(w.text()).not.toContain('T16 합성 고객');w.unmount();});
 it("로그아웃 시 문서와 선택 삭제",async()=>{const{w,session}=await open();expect(w.text()).toContain('T16 합성 고객');await session.logout();await flushPromises();expect(w.text()).not.toContain('T16 합성 고객');w.unmount();});
});

it("과거 합성 감사는 원본 출처·발생/수입 시각을 구분한다",async()=>{
 api.audit.mockResolvedValue({records:[{id,occurredAt:record.createdAt,actorType:'UNVERIFIED',actorId:null,actorName:null,action:'LOGIN_FAILED',entityType:'APP_USER',entityId:id,consultationId:null,result:'FAILED',requestId:null,source:'AUTH_ARCHIVE',summary:[],archive:{sourceSystem:'SUPABASE',sourceInstance:id,stream:'PASSWORD_HOOK',originalEventId:id,importedAt:'2026-10-17T00:00:00Z',coverage:'CONFIRMED_PASSWORD_MISMATCH',dataOrigin:'SYNTHETIC',affiliationEvidence:'AT_EVENT'}}],nextCursor:null,authenticationCoverage:'PASSWORD_FAILURES',passwordFailureCollection:{runtimeStatus:'UNVERIFIED',lastCollectedAt:null}});
 const{w,session}=await open();await w.setProps({mode:'audit'});await flushPromises();expect(w.text()).toContain('과거 합성 기록');expect(w.text()).toContain('SUPABASE');
 await w.get('tbody button').trigger('click');expect(bodyGet('[role="dialog"]').text()).toContain('수입시각');expect(bodyGet('[role="dialog"]').text()).toContain('최근 로그인에 반영하지 않습니다');
 await session.logout();await flushPromises();expect(w.text()).not.toContain('과거 합성 기록');expect(bodyFind('[role="dialog"]')).toBeNull();w.unmount();
});


it("uses PC tables, inline filters and separate open/menu actions", async () => {
 const { w } = await open();
 expect(w.find(".data-list").exists()).toBe(true); expect(w.find(".record-cards").exists()).toBe(false);
 expect(w.findAll('.filter-chips input').map(i => i.attributes('value'))).toEqual(['ALL','ACTIVE','DELETED']);
 expect(w.find('details.filter-more [role="combobox"]').exists()).toBe(true);
 expect(w.get('tbody a').text()).toBe('상담 열기'); expect(w.get('tbody details summary').text()).toBe('⋯');
 expect(w.find('tbody .row-link').exists()).toBe(false);
 await w.get('tbody details button').trigger('click'); await flushPromises(); expect(bodyGet('.side-panel').text()).toContain('상담 개정 이력');
});
it("does not offer an open link or deletion for deleted records", async () => {
 api.search.mockResolvedValue({ records: [{ ...record, deletedAt: record.createdAt }], nextCursor: null }); const { w } = await open();
 expect(w.find('tbody a').exists()).toBe(false); expect(w.find('[data-test="delete-open"]').exists()).toBe(false);
});
it("maps each audit chip to a single-value server query and clears previous chip conditions", async () => {
 const { w } = await open(); await w.setProps({ mode: 'audit' }); await flushPromises();
 expect(api.audit.mock.lastCall?.[0]).toEqual({ cursor: null, actorType: 'STAFF' }); expect(w.find('input[type="search"]').exists()).toBe(false);
 for (const [chip, conditions] of [['ACCOUNT',{actorType:'STAFF',entityType:'APP_USER'}], ['LOGIN_FAILED',{action:'LOGIN_FAILED'}], ['LOGIN_SUCCEEDED',{action:'LOGIN_SUCCEEDED'}], ['QUESTIONNAIRE_SUBMITTED',{action:'QUESTIONNAIRE_SUBMITTED'}], ['ALL',{}], ['STAFF',{actorType:'STAFF'}]] as const) {
  await w.get(`.filter-chips input[value="${chip}"]`).setValue(); await flushPromises();
  expect(api.audit.mock.lastCall?.[0]).toEqual({cursor:null,...conditions}); expect(auditSearchSchema.safeParse(api.audit.mock.lastCall?.[0]).success).toBe(true);
 }
 expect(w.get('details[data-test="coverage"]').attributes('open')).toBeUndefined(); expect(w.text()).not.toContain('직원');
});
it("keeps server results without filtering the current audit page again", async () => {
 api.audit.mockResolvedValue({ records: [{ id, occurredAt: record.createdAt, actorType:'UNVERIFIED',actorName:null,action:'LOGIN_FAILED',entityType:'APP_USER',result:'FAILED',source:'AUTH_HOOK',summary:[] }],nextCursor:null,authenticationCoverage:'SUCCESS_ONLY' });
 const { w } = await open(); await w.setProps({ mode:'audit' }); await flushPromises(); expect(w.findAll('tbody tr')).toHaveLength(1); expect(w.text()).toContain('행위자 미확인');
});
it("uses a cursor stack for previous/next positions and resets it with filters", async () => {
 const cursor={at:record.createdAt,id,source:'AUTH_ARCHIVE'};
 const rows=[{ id,occurredAt:record.createdAt,actorType:'STAFF',actorName:'합성',action:'USER_CREATED',entityType:'APP_USER',result:'SUCCEEDED',source:'BUSINESS',summary:[] }];
 api.audit.mockResolvedValueOnce({ records:rows,nextCursor:cursor,authenticationCoverage:'SUCCESS_ONLY' }).mockResolvedValueOnce({records:rows,nextCursor:null,authenticationCoverage:'SUCCESS_ONLY'}).mockResolvedValue({records:rows,nextCursor:cursor,authenticationCoverage:'SUCCESS_ONLY'});
 const { w } = await open(); await w.setProps({mode:'audit'}); await flushPromises();
 expect(w.get('[data-test="position"]').text()).toBe('1–1번째 기록'); expect(w.find('[data-test="previous"]').exists()).toBe(false);
 await w.get('[data-test="next"]').trigger('click'); await flushPromises();
 expect(api.audit.mock.lastCall?.[0].cursor).toEqual(cursor); expect(w.get('[data-test="position"]').text()).toBe('2–2번째 기록'); expect(w.find('[data-test="next"]').exists()).toBe(false);
 await w.get('[data-test="previous"]').trigger('click'); await flushPromises(); expect(api.audit.mock.lastCall?.[0].cursor).toBeNull(); expect(w.get('[data-test="position"]').text()).toBe('1–1번째 기록');
 await w.get('[data-test="next"]').trigger('click'); await flushPromises(); await w.get('.filter-chips input[value="ALL"]').setValue(); await flushPromises();
 expect(api.audit.mock.lastCall?.[0].cursor).toBeNull(); expect(w.find('[data-test="previous"]').exists()).toBe(false); expect(w.get('[data-test="position"]').text()).toBe('1–1번째 기록');
});
it("discards a late page when filters change during its load", async () => {
 let resolve!:(value:unknown)=>void; api.search.mockImplementationOnce(()=>new Promise(r=>{resolve=r;})); const { w } = await open();
 api.search.mockResolvedValue({records:[{...record,patientName:'새 조건'}],nextCursor:null}); await w.get('.filter-chips input[value="DELETED"]').setValue(); await flushPromises();
 expect(api.search.mock.lastCall?.[0].deletion).toBe('DELETED'); resolve({records:[record],nextCursor:{at:record.createdAt,id}}); await flushPromises(); expect(w.text()).toContain('새 조건'); expect(w.text()).not.toContain('T16 합성 고객'); expect(w.find('[data-test="next"]').exists()).toBe(false);
});
it.each([0,503])("locks cancellation, Escape and reason while outcome is unknown (%s)", async status => {
 const { w } = await open(); await w.get('[data-test="delete-open"]').trigger('click');
 const dialog=bodyGet('[role="alertdialog"]'); expect(dialog.text()).toContain('고객'); expect(dialog.text()).toContain('상담일');
 expect(bodyGet('[data-test="confirm"]').attributes('disabled')).toBeDefined(); await dialog.get('textarea').setValue('합성 중복');
 api.remove.mockRejectedValueOnce(new ApiError(status,status?'INTERNAL_ERROR':'NETWORK_ERROR')); await bodyGet('[data-test="confirm"]').trigger('click'); await flushPromises();
 expect(bodyButton('취소').attributes('disabled')).toBeDefined(); expect(dialog.get('textarea').attributes('disabled')).toBeDefined();
 await dialog.trigger('keydown',{key:'Escape'}); expect(bodyFind('[role="alertdialog"]')).not.toBeNull();
 await bodyButton('닫고 나중에 확인').trigger('click'); await flushPromises(); expect(bodyFind('[role="alertdialog"]')).toBeNull(); expect(w.find('[data-test="delete-recover"]').exists()).toBe(true);
});
it("retries a failed list without presenting it as an empty result", async () => {
 api.search.mockRejectedValueOnce(new Error('synthetic')); const { w }=await open(); expect(w.text()).not.toContain('조건에 맞는 기록이 없습니다');
 await w.get('[data-test="retry"]').trigger('click'); await flushPromises(); expect(w.text()).toContain(record.patientName);
});

it("keeps previous available if a later page becomes empty", async () => {
 const cursor={at:record.createdAt,id}; api.search.mockResolvedValueOnce({records:[record],nextCursor:cursor}).mockResolvedValueOnce({records:[],nextCursor:null}).mockResolvedValue({records:[record],nextCursor:cursor});
 const {w}=await open(); await w.get('[data-test="next"]').trigger('click'); await flushPromises();
 expect(w.text()).toContain('조건에 맞는 기록이 없습니다'); expect(w.find('[data-test="position"]').exists()).toBe(false);
 await w.get('[data-test="previous"]').trigger('click'); await flushPromises(); expect(w.get('[data-test="position"]').text()).toBe('1–1번째 기록');
});


// Task22 검토 P2: 결과 불명 보관과 화면 자동 조회는 서로 다른 수명을 갖습니다.
async function leavePending(w: ReturnType<typeof mount>): Promise<void> {
 await w.get('[data-test="row-menu"] summary').trigger('click');
 await w.get('[data-test="delete-open"]').trigger('click');
 await bodyGet('[role="alertdialog"] textarea').setValue('합성 중복 접수');
 api.remove.mockRejectedValueOnce(new ApiError(0,'NETWORK_ERROR'));
 await bodyGet('[data-test="confirm"]').trigger('click'); await flushPromises();
 await bodyButton('닫고 나중에 확인').trigger('click'); await flushPromises();
}
const auditRow={id,occurredAt:record.createdAt,actorType:'STAFF',actorId:id,actorName:'합성 관리자',action:'USER_CREATED',entityType:'APP_USER',entityId:id,consultationId:null,result:'SUCCEEDED',requestId:null,source:'BUSINESS',summary:[]};
it('P2: pending deletion permits a remounted records list while user controls remain locked', async () => {
 const cursor={at:record.createdAt,id}; api.search.mockResolvedValue({records:[record],nextCursor:cursor});
 const {w,pinia}=await open(); await leavePending(w); const saved=JSON.stringify(useAdminDeleteRequestsStore(pinia).pending);w.unmount();api.search.mockClear();
 const {w:again}=await open(pinia);
 expect(api.search).toHaveBeenCalledTimes(1); expect(again.findAll('tbody tr')).toHaveLength(1); expect(again.text()).toContain('삭제 결과 확인 필요');
 expect(again.get('form fieldset').attributes('disabled')).toBeDefined(); expect(again.get('[data-test="delete-open"]').attributes('disabled')).toBeDefined(); expect(again.get('[data-test="next"]').attributes('disabled')).toBeDefined(); expect(again.find('[data-test="retry"]').exists()).toBe(false);
 await again.get('input[value="DELETED"]').setValue(); await again.get('form').trigger('submit'); await again.get('details.filter-more button[type="submit"]').trigger('click'); await again.get('[data-test="next"]').trigger('click');
 const bar=again.getComponent(FilterBar); bar.vm.$emit('update:chip','DELETED');bar.vm.$emit('submit','chip');bar.vm.$emit('submit','search');await flushPromises();
 expect(api.search).toHaveBeenCalledTimes(1);expect(bar.props('chip')).toBe('ALL');expect(JSON.stringify(useAdminDeleteRequestsStore(pinia).pending)).toBe(saved);
});
it('P2: pending deletion permits the audit default query and keeps the pending row', async () => {
 api.audit.mockResolvedValue({records:[auditRow],nextCursor:null,authenticationCoverage:'SUCCESS_ONLY'});
 const {w}=await open();await leavePending(w);await w.setProps({mode:'audit'});await flushPromises();
 expect(api.audit).toHaveBeenCalledTimes(1);expect(api.audit.mock.lastCall?.[0]).toEqual({cursor:null,actorType:'STAFF'});expect(w.findAll('tbody tr')).toHaveLength(1);expect(w.text()).toContain('삭제 결과 확인 필요');expect(w.get('form fieldset').attributes('disabled')).toBeDefined();
 const bar=w.getComponent(FilterBar);bar.vm.$emit('update:chip','LOGIN_FAILED');bar.vm.$emit('submit','chip');await w.get('form').trigger('submit');await flushPromises();expect(api.audit).toHaveBeenCalledTimes(1);expect(bar.props('chip')).toBe('STAFF');
});
it('P2: recovery 409 then audit retry never reuses the second records page or its fields', async () => {
 const cursor={at:record.createdAt,id};api.search.mockResolvedValue({records:[record],nextCursor:cursor});
 const {w}=await open();await w.get('[data-test="next"]').trigger('click');await flushPromises();await leavePending(w);
 expect(w.find('[data-test="previous"]').exists()).toBe(false); // fail()은 fresh=false로 페이지 행동을 숨깁니다.
 await w.setProps({mode:'audit'});await flushPromises();api.remove.mockRejectedValueOnce(new ApiError(409,'VERSION_CONFLICT'));
 await w.get('[data-test="delete-recover"]').trigger('click');await flushPromises();await w.get('[data-test="retry"]').trigger('click');await flushPromises();
 const sent=api.audit.mock.lastCall?.[0];expect(sent).toEqual({cursor:null,actorType:'STAFF'});expect(auditSearchSchema.safeParse(sent).success).toBe(true);expect(api.remove.mock.calls[1]).toEqual(api.remove.mock.calls[0]);
});
it('P2: a session identity change reloads the current screen despite a pending deletion', async () => {
 const {w,session}=await open();await leavePending(w);api.search.mockClear();session.me={...session.me!,user:{...session.me!.user,id:'00000000-0000-4000-8000-000000000099'}};await flushPromises();
 expect(api.search).toHaveBeenCalledTimes(1);expect(api.search.mock.lastCall?.[0]).toEqual({cursor:null,query:'',deletion:'ALL',concernTypes:[]});expect(w.findAll('tbody tr')).toHaveLength(1);expect(w.text()).toContain('삭제 결과 확인 필요');
});


it('P3-1: a records chip applies only the chip, keeping the submitted search text', async () => {
 const {w}=await open();await w.get('input[type="search"]').setValue('적용한 이름');await w.get('form').trigger('submit');await flushPromises();
 await w.get('input[type="search"]').setValue('아직 입력 중인 이름');await w.get('input[value="DELETED"]').setValue();await flushPromises();
 expect(api.search.mock.lastCall?.[0]).toEqual({cursor:null,query:'적용한 이름',deletion:'DELETED',concernTypes:[]});
 expect(w.get<HTMLInputElement>('input[type="search"]').element.value).toBe('아직 입력 중인 이름');
});
it('P3-1: records chips keep applied extra filters and the count ignores drafts', async () => {
 const {w}=await open();await w.get('input[type="checkbox"]').setValue(true);await w.findAll('input[type="date"]')[0].setValue('2026-11-01');
 expect(w.get('details.filter-more summary').text()).toContain('(0)');
 await w.get('input[value="ACTIVE"]').setValue();await flushPromises();expect(api.search.mock.lastCall?.[0]).toEqual({cursor:null,query:'',deletion:'ACTIVE',concernTypes:[]});
 await w.get('details.filter-more button[type="submit"]').trigger('click');await flushPromises();
 expect(api.search.mock.lastCall?.[0]).toMatchObject({from:'2026-11-01',concernTypes:['NAIL']});expect(w.get('details.filter-more summary').text()).toContain('(2)');
 await w.get('input[type="checkbox"]').setValue(false);await w.findAll('input[type="date"]')[0].setValue('2026-11-02');await w.get('input[value="DELETED"]').setValue();await flushPromises();
 expect(api.search.mock.lastCall?.[0]).toMatchObject({from:'2026-11-01',concernTypes:['NAIL'],deletion:'DELETED'});expect(w.get('details.filter-more summary').text()).toContain('(2)');
 await w.get('form').trigger('submit');await flushPromises();expect(api.search.mock.lastCall?.[0]).toMatchObject({from:'2026-11-02',concernTypes:[]});expect(w.get('details.filter-more summary').text()).toContain('(1)');
});
it('P3-1: deletion success reloads applied conditions without submitting drafts', async () => {
 const {w}=await open();await w.get('input[type="search"]').setValue('적용한 이름');await w.findAll('input[type="date"]')[0].setValue('2026-11-01');await w.get('form').trigger('submit');await flushPromises();
 await w.get('input[type="search"]').setValue('입력 중');await w.findAll('input[type="date"]')[0].setValue('2026-11-02');
 await w.get('[data-test="row-menu"] summary').trigger('click');await w.get('[data-test="delete-open"]').trigger('click');await bodyGet('textarea').setValue('합성 사유');api.remove.mockResolvedValue({record:{...record,deletedAt:record.createdAt},replayed:false});
 await bodyGet('[data-test="confirm"]').trigger('click');await flushPromises();expect(api.search.mock.lastCall?.[0]).toMatchObject({cursor:null,query:'적용한 이름',from:'2026-11-01'});
});
it('P3-1: audit chips keep applied actor/result/dates until filter apply', async () => {
 const {w}=await open();await w.setProps({mode:'audit'});await flushPromises();
 await w.get('details.filter-more summary').trigger('click');
 const actor=w.get('#admin-audit-actor'),result=w.get('#admin-audit-result');
 await chooseOption(actor,'합성 관리자 · 사용 중');await chooseOption(result,'실패');await w.findAll('input[type="date"]')[0].setValue('2026-11-01');
 await w.get('input[value="LOGIN_FAILED"]').setValue();await flushPromises();expect(api.audit.mock.lastCall?.[0]).toEqual({cursor:null,action:'LOGIN_FAILED'});expect(w.get('details.filter-more summary').text()).toContain('(0)');
 await w.get('details.filter-more button[type="submit"]').trigger('click');await flushPromises();expect(api.audit.mock.lastCall?.[0]).toEqual({cursor:null,action:'LOGIN_FAILED',actorId:id,result:'FAILED',from:'2026-11-01'});expect(w.get('details.filter-more summary').text()).toContain('(3)');
 await chooseOption(actor,'전체');await chooseOption(result,'성공');await w.findAll('input[type="date"]')[0].setValue('2026-11-02');await w.get('input[value="ACCOUNT"]').setValue();await flushPromises();
 expect(api.audit.mock.lastCall?.[0]).toEqual({cursor:null,actorType:'STAFF',entityType:'APP_USER',actorId:id,result:'FAILED',from:'2026-11-01'});expect(w.get('details.filter-more summary').text()).toContain('(3)');
});
