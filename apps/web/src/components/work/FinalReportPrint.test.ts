import { createPinia } from "pinia";
import { mount,flushPromises } from "@vue/test-utils";
import { createMemoryHistory,createRouter } from "vue-router";
import { afterEach,expect,it,vi } from "vitest";
import { signInForTest } from "../../test/session";
import { getFinalPrint,listFinalPrint } from "../../services/finalReports";
import FinalReportPrint from "./FinalReportPrint.vue";
vi.mock("../../services/finalReports",()=>({getFinalPrint:vi.fn(),listFinalPrint:vi.fn()}));
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
it("only prints the authenticated frozen customer DTO with synthetic and historical labels",async()=>{
 const id="00000000-0000-4000-8000-000000000015";
 vi.mocked(getFinalPrint).mockResolvedValue({schemaVersion:"final-print-v1",id,consultationId:id,revision:1,isCurrentRevision:false,inputCurrentness:"STALE",decision:"ON_HOLD",customer:{summary:"<script>合成</script>",direction:"",precautions:"합성 주의",followUpDate:null,followUpReason:"미정"},identity:{organizationName:"과거 기관",patientName:"합성 고객",consultationAt:"2026-10-15T00:00:00.000Z",sequence:1,concernTypes:["NAIL"],finalizerName:"과거 직원"},finalizedAt:"2026-10-15T00:00:00.000Z",dataOrigin:"SYNTHETIC",analysisOrigin:"MOCK"});
 vi.mocked(listFinalPrint).mockResolvedValue({consultationId:id,currentRevisionId:id,revisions:[{id,revision:1,finalizedAt:"2026-10-15T00:00:00.000Z"}]});
 const pinia=createPinia();await signInForTest(pinia);const router=createRouter({history:createMemoryHistory(),routes:[{path:"/:pathMatch(.*)*",component:{template:"<div />"}}]});await router.push(`/consultations/${id}/print?revision=${id}`);await router.isReady();
 const w=mount(FinalReportPrint,{props:{consultationId:id},global:{plugins:[pinia,router]}});await flushPromises();
 expect(w.text()).toContain("합성 자료 / MOCK");expect(w.text()).toContain("이전 개정");expect(w.text()).toContain("과거 기관");expect(w.find("script").exists()).toBe(false);expect(w.text()).toContain("<script>");w.unmount();
});
