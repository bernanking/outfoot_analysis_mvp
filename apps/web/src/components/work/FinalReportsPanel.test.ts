import { createPinia } from "pinia";
import { mount,flushPromises } from "@vue/test-utils";
import PrimeVue from "primevue/config";
import { createMemoryHistory,createRouter } from "vue-router";
import { afterEach,beforeEach,expect,it,vi } from "vitest";
import { signInForTest } from "../../test/session";
import { useSessionStore } from "../../stores/session";
import { listFinalReports,saveFinalDraft,finalizeReport } from "../../services/finalReports";
import { listAiJobs } from "../../services/aiJobs";
import FinalReportsPanel from "./FinalReportsPanel.vue";
import { appRoot, bodyGet } from "../../test/dom";
vi.mock("../../services/finalReports",()=>({listFinalReports:vi.fn(),saveFinalDraft:vi.fn(),finalizeReport:vi.fn()}));
vi.mock("../../services/aiJobs",()=>({listAiJobs:vi.fn()}));
const id="00000000-0000-4000-8000-000000000015",other="00000000-0000-4000-8000-000000000016";
const response=()=>({consultationId:id,version:3,canEdit:true,mockEligible:true,currentRevisionId:null,currentInputHash:"a".repeat(64),draft:null,blockingReasons:["NO_DRAFT" as const],revisions:[]});
const wrappers:ReturnType<typeof mount>[]=[];
beforeEach(()=>{vi.clearAllMocks();vi.mocked(listFinalReports).mockResolvedValue(response());vi.mocked(listAiJobs).mockResolvedValue({version:3,canRequest:true,mockEligible:true,jobs:[]});});
afterEach(()=>{wrappers.forEach(w=>w.unmount());wrappers.length=0;document.body.innerHTML="";vi.unstubAllGlobals();vi.unstubAllEnvs();});
async function open(){const pinia=createPinia(),auth=await signInForTest(pinia);const router=createRouter({history:createMemoryHistory(),routes:[{path:"/:pathMatch(.*)*",component:{template:"<div />"}}]});await router.push("/consultations/"+id+"/result");await router.isReady();const w=mount(FinalReportsPanel,{attachTo:appRoot(),props:{consultationId:id},global:{plugins:[pinia,router,PrimeVue]}});wrappers.push(w);await flushPromises();return{w,pinia,auth};}
it("loads connected data and requires saving/review before finalization",async()=>{const{w}=await open();expect(w.text()).toContain("합성 검증");expect(w.find('[data-test="finalize"]').attributes("disabled")).toBeDefined();await w.get('input[value="ON_HOLD"]').setValue(true);await w.find('[data-test="summary"]').setValue("수정 중");expect(w.text()).toContain("저장하지 않은 변경");});
it("failed refresh removes currentness and prevents writes without discarding edits",async()=>{const{w}=await open();await w.get('input[value="ON_HOLD"]').setValue(true);await w.find('[data-test="summary"]').setValue("유지할 초안");vi.mocked(listFinalReports).mockRejectedValue(new Error("offline"));await w.find('[data-test="refresh"]').trigger("click");await flushPromises();expect(w.text()).toContain("최신 상태 확인 실패");expect(w.find('[data-test="save"]').attributes("disabled")).toBeDefined();expect((w.find('[data-test="summary"]').element as HTMLTextAreaElement).value).toBe("유지할 초안");});
it("rejects another consultation's response",async()=>{vi.mocked(listFinalReports).mockResolvedValue({...response(),consultationId:other});const{w}=await open();expect(w.text()).toContain("최신 상태 확인 실패");expect(w.find('[data-test="summary"]').exists()).toBe(false);});
it("double click and lost response keep one key for explicit retry",async()=>{vi.mocked(saveFinalDraft).mockRejectedValue(new Error("network"));const{w}=await open();await w.get('[data-test="decision"] input[value="ON_HOLD"]').setValue(true);const save=w.get('[data-test="save"]');await Promise.all([save.trigger("click"),save.trigger("click")]);await flushPromises();expect(saveFinalDraft).toHaveBeenCalledTimes(1);const first=vi.mocked(saveFinalDraft).mock.calls[0]![1];await w.find('[data-test="recover"]').trigger("click");await flushPromises();expect(vi.mocked(saveFinalDraft).mock.calls[1]![1]).toEqual(first);});
it("logout discards the visible draft and pending request",async()=>{const{w,pinia,auth}=await open();await w.get('input[value="ON_HOLD"]').setValue(true);await w.find('[data-test="summary"]').setValue("비공개 편집");useSessionStore(pinia).expire("ACCOUNT_DISABLED",auth.stored()!.accessToken);await flushPromises();expect(w.find('[data-test="summary"]').exists()).toBe(false);});
it("refresh cannot silently rebase unsaved edits onto another writer's version",async()=>{
 const{w}=await open();await w.get('[data-test="decision"] input[value="ON_HOLD"]').setValue(true);await w.find('[data-test="summary"]').setValue("기존 기준의 편집");
 vi.mocked(listFinalReports).mockResolvedValue({...response(),version:4});
 await w.find('[data-test="refresh"]').trigger("click");await flushPromises();
 vi.mocked(saveFinalDraft).mockRejectedValue(new Error("offline"));
 await w.find('[data-test="save"]').trigger("click");await flushPromises();
 expect(vi.mocked(saveFinalDraft).mock.calls[0]![1].version).toBe(3);
 expect(vi.mocked(saveFinalDraft).mock.calls[0]![1].content.customer.summary).toBe("기존 기준의 편집");
});
it("late save response after switching consultation cannot replace the new screen",async()=>{
 let resolve!:(r:Awaited<ReturnType<typeof saveFinalDraft>>)=>void;
 vi.mocked(saveFinalDraft).mockImplementation(()=>new Promise(r=>{resolve=r;}));
 const{w}=await open();await w.get('[data-test="decision"] input[value="ON_HOLD"]').setValue(true);await w.find('[data-test="save"]').trigger("click");
 vi.mocked(listFinalReports).mockResolvedValue({...response(),consultationId:other,canEdit:false});
 await w.setProps({consultationId:other});await flushPromises();
 resolve({consultationId:id,replayed:false,draft:null,revision:null});await flushPromises();
 expect(w.text()).toContain("조회 전용");expect(w.emitted("changed")).toBeUndefined();
 expect(vi.mocked(listFinalReports).mock.calls.at(-1)?.[0]).toBe(other);
});
it("final confirmation displays saved customer and internal text and sends only reviewed CAS",async()=>{
 const basis={inputHash:"a".repeat(64),consultationVersion:3,analysisInputVersion:3,visitVersion:1,
 configuration:{promptVersion:"synthetic-v1",knowledgeVersion:"synthetic-v1",schemaVersion:"ai-draft-v1" as const,status:"SYNTHETIC_TEST_ONLY" as const,promptContentHash:"a".repeat(64),knowledgeContentHash:"b".repeat(64)},
 dataOrigin:"UNVERIFIED" as const,analysisOrigin:"NONE" as const,ai:null,footprint:null,practitionerSupplement:"NOT_STORED" as const};
 const draft={version:2,baseRevisionId:null,content:{decision:"ON_HOLD" as const,internalConclusion:"직원 검토 내용",customer:{summary:"저장된 고객 안내",direction:"",precautions:"합성 주의",followUpDate:null,followUpReason:"미정"},closureReason:"확인 필요",revisionReason:"",sourceRunId:null},basis,savedBy:id,savedAt:"2026-10-15T00:00:00.000Z",consumedBy:null};
 vi.mocked(listFinalReports).mockResolvedValue({...response(),draft,blockingReasons:[]});
 vi.mocked(finalizeReport).mockRejectedValue(new Error("lost response"));
 const{w}=await open();await w.find('[data-test="finalize"]').trigger("click");await flushPromises();
 const dialog=bodyGet('[role="alertdialog"]');expect(dialog.text()).toContain("저장된 고객 안내");expect(dialog.text()).toContain("직원 검토 내용");
 const submit=dialog.find("button.primary-button");expect(submit.attributes("disabled")).toBeDefined();
 await dialog.find('input[type="checkbox"]').setValue(true);await submit.trigger("click");await submit.trigger("click");await flushPromises();
 expect(finalizeReport).toHaveBeenCalledTimes(1);expect(vi.mocked(finalizeReport).mock.calls[0]![1]).toMatchObject({version:3,draftVersion:2,baseRevisionId:null,reviewed:true});
 expect(vi.mocked(finalizeReport).mock.calls[0]![1]).not.toHaveProperty("content");
});
it("새 작성본은 결론이 선택되지 않은 상태로 시작하고, 고르기 전에는 초안 저장을 보내지 않는다",async()=>{
 const{w}=await open();
 // Task15: 결론 선택 상자를 카드 라디오로 이전. 요청 없음/본문/CAS 기대값은 유지합니다.
 expect(w.findAll('[data-test="decision"] input:checked')).toHaveLength(0);
 await w.get('[data-test="save"]').trigger("click");await flushPromises();
 expect(saveFinalDraft).not.toHaveBeenCalled();
 expect(w.text()).toContain("결론을 먼저 선택해 주세요");
 await w.get('input[value="ON_HOLD"]').setValue(true);await w.get('[data-test="save"]').trigger("click");await flushPromises();
 expect(vi.mocked(saveFinalDraft).mock.calls[0]![1].content.decision).toBe("ON_HOLD");
 expect(w.text()).not.toContain("결론을 먼저 선택해 주세요");
});
