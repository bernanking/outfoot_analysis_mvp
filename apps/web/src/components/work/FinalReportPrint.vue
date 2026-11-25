<script setup lang="ts">
import { computed,onUnmounted,ref,watch } from "vue";
import { RouterLink,useRoute } from "vue-router";
import type { FinalReportPrint,FinalPrintIndex } from "@outfoot/contracts";
import { getFinalPrint,listFinalPrint } from "../../services/finalReports";
import { useSessionStore } from "../../stores/session";
import { consultationErrorText } from "../consultations/consultationFormat";
import { formatDateTime,concernText } from "../patients/patientFormat";
import UiSelect from "../ui/UiSelect.vue";
const props=defineProps<{consultationId:string}>(),route=useRoute(),session=useSessionStore();
const report=ref<FinalReportPrint|null>(null),index=ref<FinalPrintIndex|null>(null),selected=ref(""),busy=ref(false),error=ref("");
const revisionOptions = computed(() => {
 const revisions = index.value;
 return revisions?.revisions.map(revision => ({
  value: revision.id,
  label: `개정 ${revision.revision} · ${revision.id === revisions.currentRevisionId ? "현재 확정본" : "이전 개정"}`,
 })) ?? [];
});
let generation=0,disposed=false;
const labels={CARE_PLANNED:"관리 검토",NEEDS_MORE_INFO:"추가 확인 필요",REFER_MEDICAL:"의료기관 우선",ON_HOLD:"보류"};
async function load(){const g=++generation,id=props.consultationId;report.value=null;error.value="";busy.value=true;
 try{const revisions=await listFinalPrint(id);if(disposed||g!==generation||session.status!=="authenticated")return;if(revisions.consultationId!==id)throw new Error("mismatch");index.value=revisions;
  const requested=selected.value||String(route.query.revision??"")||revisions.currentRevisionId;
  if(!requested){return;}if(!revisions.revisions.some(r=>r.id===requested))throw new Error("revision unavailable");selected.value=requested;
  const next=await getFinalPrint(id,requested);if(disposed||g!==generation||session.status!=="authenticated")return;
  if(next.consultationId!==id||next.id!==requested)throw new Error("mismatch");report.value=next;
 }catch(cause){if(!disposed&&g===generation){report.value=null;error.value=consultationErrorText(cause);}}finally{if(!disposed&&g===generation)busy.value=false;}}
function print(){if(report.value&&!busy.value&&!error.value)window.print();}
watch(()=>[props.consultationId,route.query.revision,session.status,session.userId],()=>{generation++;report.value=null;index.value=null;selected.value="";error.value="";if(session.status==="authenticated")void load();},{immediate:true,flush:"sync"});
onUnmounted(()=>{disposed=true;generation++;});
</script>
<template>
  <div class="page-stack final-print-page">
    <div class="print-controls form-stack">
      <h1>확정 고객 안내 인쇄</h1><p>확정 당시 저장된 고객 안내입니다. 내부 메모와 AI 원본은 포함하지 않습니다.</p>
      <RouterLink class="secondary-link" :to="`/consultations/${consultationId}/result`">최종결과로 돌아가기</RouterLink>
      <p v-if="error" role="alert">조회 실패 · {{ error }} 인쇄할 최신 문서를 확인하지 못했습니다.</p>
      <p v-if="busy" role="status">확정본 확인 중…</p>
      <UiSelect v-if="revisionOptions.length" v-model="selected" aria-label="인쇄 개정 선택" :options="revisionOptions" :disabled="busy" @change="load" />
      <div class="action-row"><button class="primary-button" :disabled="!report||busy||!!error" @click="print">고객 안내 인쇄</button><button class="secondary-button" :disabled="busy" @click="load">다시 조회</button></div>
      <p v-if="!busy&&!error&&!report">인쇄할 확정본이 없습니다.</p>
    </div>
    <article v-if="report" class="surface-card print-document final-print-document">
      <table class="print-frame">
        <thead><tr><td><div class="print-running-label">OUTFOOT · {{ report.identity.organizationName }} · 개정 {{ report.revision }}<br><strong v-if="report.dataOrigin==='SYNTHETIC'||report.analysisOrigin==='MOCK'">합성 자료 / {{ report.analysisOrigin }} · 실제 분석·임상 승인 아님</strong><span v-if="!report.isCurrentRevision"> · 이전 개정</span></div></td></tr></thead>
        <tbody>
          <tr>
            <td>
              <h2>고객 안내 · {{ labels[report.decision] }}</h2>
              <p v-if="!report.isCurrentRevision">이전 개정 · 현재 확정본과 다를 수 있습니다.</p><p v-if="report.inputCurrentness==='STALE'">확정 이후 입력 기준이 변경되었습니다. 당시 확정 기록이며 현재 입력과 다릅니다.</p>
              <dl class="detail-grid"><div><dt>고객</dt><dd>{{ report.identity.patientName }}</dd></div><div><dt>상담일·회차</dt><dd>{{ formatDateTime(report.identity.consultationAt) }} · {{ report.identity.sequence }}회</dd></div><div><dt>상담 유형</dt><dd>{{ concernText(report.identity.concernTypes) }}</dd></div><div><dt>확정자·확정일</dt><dd>{{ report.identity.finalizerName }} · {{ formatDateTime(report.finalizedAt) }}</dd></div></dl>
              <section><h3>현재 상태 요약</h3><p>{{ report.customer.summary }}</p></section><section v-if="report.customer.direction"><h3>관리 방향</h3><p>{{ report.customer.direction }}</p></section><section><h3>주의 안내</h3><p>{{ report.customer.precautions }}</p></section><section><h3>추후 확인</h3><p>{{ report.customer.followUpDate??report.customer.followUpReason }}</p></section>
            </td>
          </tr>
        </tbody>
      </table>
    </article>
  </div>
</template>
<style scoped>
.print-frame{width:100%;border-collapse:collapse;table-layout:fixed}.print-frame td{padding:0;border:0}.print-running-label{padding:8px 0;border-bottom:1px solid #ccd2dc;overflow-wrap:anywhere}.final-print-document p{white-space:pre-wrap;overflow-wrap:anywhere}.final-print-document h3{break-after:avoid}.final-print-document section{break-inside:auto}.print-frame thead{display:table-header-group}
@media print{.final-print-document{font-size:11pt;line-height:1.6}.print-running-label{font-size:9pt}.print-frame tr{break-inside:auto}.final-print-document p{orphans:3;widows:3}}
</style>
<style>
@media print{@page{size:A4;margin:16mm}body:has(.final-print-page) .staff-main>:not(.final-print-page){display:none!important}body:not(:has(.final-print-document)) .final-reports{display:none!important}}
</style>
