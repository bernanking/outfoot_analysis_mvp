import { createPinia } from "pinia";
import { flushPromises,mount } from "@vue/test-utils";
import { createMemoryHistory,createRouter } from "vue-router";
import { beforeEach,describe,it,expect,vi } from "vitest";
import { signInForTest } from "../../test/session";
import { useSessionStore } from "../../stores/session";
import { ApiError } from "../../services/http";
import AdminRecordsPanel from "./AdminRecordsPanel.vue";
import { bodyFind, bodyGet } from "../../test/dom";
const api=vi.hoisted(()=>({search:vi.fn(),audit:vi.fn(),history:vi.fn(),remove:vi.fn(),logins:vi.fn()}));
vi.mock("../../services/adminRecords",()=>({searchAdminRecords:api.search,searchAuditRecords:api.audit,getAdminHistory:api.history,deleteConsultation:api.remove,listRecentLogins:api.logins}));
const id="00000000-0000-4000-8000-000000000016";
const record={id,patientId:id,patientName:"T16 합성 고객",sequence:1,practitionerId:id,practitionerName:"합성 시술자",status:"INTAKE",finalDecision:null,concernTypes:["NAIL"],version:1,createdAt:"2026-10-16T00:00:00Z",updatedAt:"2026-10-16T00:00:00Z",deletedAt:null,deletedBy:null,deletedByName:null,deletionReason:null};
beforeEach(()=>{vi.clearAllMocks();api.search.mockResolvedValue({records:[record],nextCursor:null});api.audit.mockResolvedValue({records:[],nextCursor:null,authenticationCoverage:"SUCCESS_ONLY"});api.history.mockResolvedValue({record,items:[],nextCursor:null});});
async function open(){const pinia=createPinia();await signInForTest(pinia,"ADMIN");const router=createRouter({history:createMemoryHistory(),routes:[{path:"/:pathMatch(.*)*",component:{template:"<div />"}}]});await router.push('/admin/records/consultations');const w=mount(AdminRecordsPanel,{props:{mode:"records"},global:{plugins:[pinia,router]}});await flushPromises();return{w,session:useSessionStore(pinia)};}
describe("T16 실제 API 관리자 화면",()=>{
 it("실패 수집 범위·미확인 행위자를 표시하고 로그아웃 시 제거",async()=>{
  api.audit.mockResolvedValue({records:[{id,occurredAt:record.createdAt,actorType:'UNVERIFIED',actorId:null,actorName:null,action:'LOGIN_FAILED',entityType:'APP_USER',entityId:id,consultationId:null,result:'FAILED',requestId:null,source:'AUTH_HOOK',summary:[]}],nextCursor:null,authenticationCoverage:'PASSWORD_FAILURES',passwordFailureCollection:{runtimeStatus:'UNVERIFIED',lastCollectedAt:record.createdAt}});
  const{w,session}=await open();await w.setProps({mode:'audit'});await flushPromises();
  expect(w.text()).toContain('비밀번호 불일치');expect(w.text()).toContain('미등록');expect(w.text()).toContain('현재 연속 수집');
  expect(w.text()).toContain('행위자 미확인');await session.logout();await flushPromises();expect(w.text()).not.toContain('비밀번호 불일치');w.unmount();
 });
 it("조회 실패는 빈 목록이 아니며 삭제를 열지 않는다",async()=>{api.search.mockRejectedValueOnce(new Error());const{w}=await open();expect(w.text()).toContain("조회하지 못했습니다");expect(w.text()).not.toContain("조건에 맞는 기록이 없습니다");w.unmount();});
 it("삭제 사유와 같은 요청 키를 응답 유실 뒤 유지",async()=>{const{w}=await open();await w.get('[data-test="delete-open"]').trigger('click');await bodyGet('[role="dialog"] textarea').setValue('합성 중복 접수');api.remove.mockRejectedValueOnce(new ApiError(0,'NETWORK_ERROR'));await bodyGet('[role="dialog"] [data-test="delete-submit"]').trigger('click');await flushPromises();expect(w.text()).toContain('결과 확인 필요');expect(bodyFind('[role="dialog"] [data-test="delete-recover"]')).not.toBeNull();const first=api.remove.mock.calls[0];api.remove.mockResolvedValueOnce({record:{...record,deletedAt:'2026-10-16T01:00:00Z'},replayed:true});await bodyGet('[role="dialog"] [data-test="delete-recover"]').trigger('click');await flushPromises();expect(api.remove.mock.calls[1]).toEqual(first);w.unmount();});
 it("버전 충돌 후 자동 재삭제하지 않는다",async()=>{const{w}=await open();await w.get('[data-test="delete-open"]').trigger('click');await bodyGet('[role="dialog"] textarea').setValue('사유');api.remove.mockRejectedValueOnce(new ApiError(409,'VERSION_CONFLICT'));await bodyGet('[role="dialog"] [data-test="delete-submit"]').trigger('click');await flushPromises();expect(w.text()).toContain('다시 조회');expect(api.remove).toHaveBeenCalledTimes(1);expect(w.find('[data-test="delete-recover"]').exists()).toBe(false);expect(bodyFind('[data-test="delete-recover"]')).toBeNull();w.unmount();});
 it("늦은 조회는 감사 화면에 섞이지 않는다",async()=>{let resolve!:(v:unknown)=>void;api.search.mockImplementationOnce(()=>new Promise(r=>resolve=r));const{w}=await open();await w.setProps({mode:'audit'});await flushPromises();resolve({records:[record],nextCursor:null});await flushPromises();expect(w.text()).not.toContain('T16 합성 고객');w.unmount();});
 it("로그아웃 시 문서와 선택 삭제",async()=>{const{w,session}=await open();expect(w.text()).toContain('T16 합성 고객');await session.logout();await flushPromises();expect(w.text()).not.toContain('T16 합성 고객');w.unmount();});
});

it("과거 합성 감사는 원본 출처·발생/수입 시각을 구분한다",async()=>{
 api.audit.mockResolvedValue({records:[{id,occurredAt:record.createdAt,actorType:'UNVERIFIED',actorId:null,actorName:null,action:'LOGIN_FAILED',entityType:'APP_USER',entityId:id,consultationId:null,result:'FAILED',requestId:null,source:'AUTH_ARCHIVE',summary:[],archive:{sourceSystem:'SUPABASE',sourceInstance:id,stream:'PASSWORD_HOOK',originalEventId:id,importedAt:'2026-10-17T00:00:00Z',coverage:'CONFIRMED_PASSWORD_MISMATCH',dataOrigin:'SYNTHETIC',affiliationEvidence:'AT_EVENT'}}],nextCursor:null,authenticationCoverage:'PASSWORD_FAILURES',passwordFailureCollection:{runtimeStatus:'UNVERIFIED',lastCollectedAt:null}});
 const{w,session}=await open();await w.setProps({mode:'audit'});await flushPromises();expect(w.text()).toContain('과거 합성 기록');expect(w.text()).toContain('SUPABASE');
 await w.get('tbody button').trigger('click');expect(bodyGet('[role="dialog"]').text()).toContain('수입시각');expect(bodyGet('[role="dialog"]').text()).toContain('최근 로그인에 반영하지 않습니다');
 await session.logout();await flushPromises();expect(w.text()).not.toContain('과거 합성 기록');expect(bodyFind('[role="dialog"]')).toBeNull();w.unmount();
});
