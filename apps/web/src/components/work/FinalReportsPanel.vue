<script setup lang="ts">
import { computed,onUnmounted,ref,watch } from "vue";
import { RouterLink } from "vue-router";
import type { AiJob,FinalDecision,FinalReportContent,FinalReportsResponse,FinalReportBlock } from "@outfoot/contracts";
import { listFinalReports,saveFinalDraft,finalizeReport } from "../../services/finalReports";
import { listAiJobs } from "../../services/aiJobs";
import { useSessionStore } from "../../stores/session";
import { useFinalReportRequestsStore,type PendingFinalRequest } from "../../stores/finalReportRequests";
import { ApiError } from "../../services/http";
import { consultationErrorText } from "../consultations/consultationFormat";
import { formatDateTime } from "../patients/patientFormat";
import { useUnsavedGuard } from "../../composables/useUnsavedGuard";
import LeaveGuardDialog from "../patients/LeaveGuardDialog.vue";
import UiNotice from "../ui/UiNotice.vue";
import UiDialog from "../ui/UiDialog.vue";
import AiAnalysisStatus from "./AiAnalysisStatus.vue";
const props=defineProps<{consultationId:string}>(),emit=defineEmits<{changed:[]}>();
// 새 작성본은 결론을 고르기 전까지 비어 있습니다(기본 ‘보류’ 없음). 저장 요청은 결론이 있을 때만 만듭니다.
type EditContent=Omit<FinalReportContent,"decision">&{decision:FinalDecision|null};
const session=useSessionStore(),requests=useFinalReportRequestsStore();
const data=ref<FinalReportsResponse|null>(null),jobs=ref<AiJob[]>([]),edit=ref<EditContent|null>(null),baseline=ref("");
const decisionError=ref("");
const busy=ref(false),fresh=ref(false),error=ref(""),confirming=ref(false),reviewed=ref(false),selectedId=ref("");
let generation=0,disposed=false;
let editCas={version:0,draftVersion:0,baseRevisionId:null as string|null};
const pending=computed(()=>requests.pending[props.consultationId]),dirty=computed(()=>!!edit.value&&JSON.stringify(edit.value)!==baseline.value);
const writable=computed(()=>fresh.value&&data.value?.canEdit&&!busy.value&&!pending.value);
const selected=computed(()=>data.value?.revisions.find(r=>r.id===selectedId.value));
const source=computed(()=>jobs.value.find(j=>j.id===edit.value?.sourceRunId));
const labels={CARE_PLANNED:"관리 검토",NEEDS_MORE_INFO:"추가 확인 필요",REFER_MEDICAL:"의료기관 우선",ON_HOLD:"보류"};
const blockLabels:Record<FinalReportBlock,string>={NO_DRAFT:"먼저 초안을 저장해 주세요.",DRAFT_CONSUMED:"확정된 초안입니다. 새 개정을 작성해 주세요.",SOURCE_STALE:"입력 또는 분석 근거가 바뀌었습니다. 방문·분석을 확인하고 초안을 다시 저장해 주세요.",AI_REQUIRED:"일반 결론에는 최신 AI 검토본이 필요합니다.",AI_UNAVAILABLE:"선택한 AI 결과를 확정 근거로 사용할 수 없습니다.",REVIEW_FIELDS_REQUIRED:"고객 요약·주의 안내·추후 확인과 종결 사유를 확인해 주세요.",REVISION_REASON_REQUIRED:"새 개정에는 변경 사유가 필요합니다.",SYNTHETIC_ONLY:"일반 결론은 현재 승인된 합성 상담에서만 검증합니다.",MOCK_BLOCKED:"현재 환경이나 합성 승인 상태에서 mock 근거를 확정할 수 없습니다.",SPECIAL_CLOSURE_CARE_BLOCKED:"의료기관 우선·보류에는 일반 관리 방향을 넣을 수 없습니다.",CONSULTATION_NOT_READY:"방문상담 이후 작성할 수 있습니다.",SOURCE_CHANGED:"참조 근거가 변경되었습니다."};
const guard=useUnsavedGuard({isDirty:()=>dirty.value,isBusy:()=>busy.value&&!!pending.value});
function valid(g:number,id:string){return !disposed&&generation===g&&props.consultationId===id&&session.status==="authenticated";}
function blank():EditContent{return {decision:null,internalConclusion:"",customer:{summary:"",direction:"",precautions:"",followUpDate:null,followUpReason:""},closureReason:"",revisionReason:"",sourceRunId:null};}
function resetEdit(){editCas={version:data.value?.version??0,draftVersion:data.value?.draft?.version??0,baseRevisionId:data.value?.currentRevisionId??null};edit.value=JSON.parse(JSON.stringify(data.value?.draft?.content??data.value?.revisions[0]?.content??blank()));baseline.value=JSON.stringify(edit.value);confirming.value=false;reviewed.value=false;}
async function load(reset=false){
 if(busy.value||session.status!=="authenticated")return;
 const g=generation,id=props.consultationId;busy.value=true;fresh.value=false;error.value="";
 try{const[next,ai]=await Promise.all([listFinalReports(id),listAiJobs(id)]);if(!valid(g,id))return;
  if(next.consultationId!==id||next.revisions.some(r=>r.consultationId!==id)||ai.jobs.some(j=>j.consultationId!==id))throw new Error("response mismatch");
  data.value=next;jobs.value=ai.jobs;fresh.value=true;if(reset||!edit.value||!dirty.value)resetEdit();
  if(!next.revisions.some(r=>r.id===selectedId.value))selectedId.value=next.currentRevisionId??"";
 }catch(cause){if(valid(g,id)){fresh.value=false;error.value=consultationErrorText(cause);}}
 finally{if(valid(g,id))busy.value=false;}
}
async function send(recover=false,final=false){
 if(busy.value||session.status!=="authenticated"||(!recover&&!writable.value))return;
 if(final&&(!reviewed.value||dirty.value||data.value?.blockingReasons.length))return;
 if(!recover&&!final&&edit.value&&edit.value.decision===null){decisionError.value="결론을 먼저 선택해 주세요.";return;}
 decisionError.value="";
 const g=generation,id=props.consultationId;
 const cas={idempotencyKey:crypto.randomUUID(),...editCas};
 const request:PendingFinalRequest|undefined=recover?pending.value:final?{kind:"FINALIZE",body:{...cas,reviewed:true}}:edit.value?{kind:"SAVE",body:{...cas,content:JSON.parse(JSON.stringify(edit.value))}}:undefined;
 if(!request)return;requests.set(id,JSON.parse(JSON.stringify(request)));busy.value=true;error.value="";
 try{const next=request.kind==="SAVE"?await saveFinalDraft(id,request.body):await finalizeReport(id,request.body);
  if(!valid(g,id))return;if(next.consultationId!==id||(next.revision&&next.revision.consultationId!==id))throw new Error("response mismatch");
  requests.clear(id);confirming.value=false;reviewed.value=false;baseline.value=JSON.stringify(edit.value);busy.value=false;guard.clearBusy();
  await load(true);emit("changed");
 }catch(cause){if(!valid(g,id))return;
  if(cause instanceof ApiError&&cause.status>=400&&cause.status<500&&(!recover||["VERSION_CONFLICT","REQUEST_KEY_REUSED"].includes(cause.code)))requests.clear(id);
  fresh.value=false;confirming.value=false;error.value=cause instanceof ApiError&&cause.code==="VERSION_CONFLICT"?"다른 변경이 먼저 저장되었습니다. 다시 불러온 뒤 편집 내용을 확인해 주세요.":consultationErrorText(cause);
 }finally{if(valid(g,id))busy.value=false;}
}
function startRevision(){if(!writable.value)return;resetEdit();edit.value=JSON.parse(JSON.stringify(data.value?.revisions[0]?.content??blank()));edit.value!.revisionReason="";baseline.value="";confirming.value=false;reviewed.value=false;}
function beforeUnload(e:BeforeUnloadEvent){if(dirty.value||pending.value){e.preventDefault();e.returnValue="";}}
window.addEventListener("beforeunload",beforeUnload);
watch(()=>[props.consultationId,session.status,session.userId],()=>{generation++;data.value=null;jobs.value=[];edit.value=null;baseline.value="";busy.value=false;fresh.value=false;error.value="";confirming.value=false;reviewed.value=false;selectedId.value="";if(session.status==="authenticated")void load(true);},{immediate:true,flush:"sync"});
onUnmounted(()=>{disposed=true;generation++;window.removeEventListener("beforeunload",beforeUnload);});
</script>
<template>
  <section class="surface-card form-stack final-reports" aria-label="시술자 최종결과">
    <h2>시술자 최종결과</h2>
    <p>AI 검토 초안을 참고해 별도의 최종본을 작성합니다. 내부 메모는 고객 안내에 포함하지 않습니다.</p>
    <UiNotice v-if="error" tone="warning" title="최신 상태 확인 실패">{{ error }} 마지막 조회 기록의 최신 여부를 확인해야 합니다.</UiNotice>
    <UiNotice v-if="pending" tone="warning" title="저장 결과 확인 필요">같은 요청으로 결과를 확인해 주세요. 새 요청 키로 중복 확정하지 않습니다.</UiNotice>
    <UiNotice v-if="data?.mockEligible" tone="warning" title="합성 검증 상담">mock 기반 업무 흐름 검증이며 실제 분석·임상 승인·운영 케어 확정이 아닙니다.</UiNotice>
    <p v-if="data&&!data.canEdit">조회 전용 · 담당 시술자만 작성·확정할 수 있습니다. 관리자 확정 권한은 미정입니다.</p>
    <div class="action-row"><button data-test="refresh" class="secondary-button" :disabled="busy" @click="load()">최신 상태 다시 조회</button><button v-if="pending" data-test="recover" class="secondary-button" :disabled="busy" @click="send(true)">같은 요청으로 결과 확인</button></div>
    <template v-if="data&&edit">
      <p role="status">{{ dirty?'저장하지 않은 변경 있음':data.draft?.consumedBy?'확정된 초안':data.draft?'저장된 초안':'미작성' }} · {{ fresh?'최근 조회 기준':'최신 여부 확인 필요' }}</p>
      <p v-if="data.draft">초안 {{ data.draft.version }} · 저장 {{ formatDateTime(data.draft.savedAt) }} · 입력 {{ data.draft.basis.analysisInputVersion }}</p>
      <details v-if="source?.result"><summary>선택한 AI 원본 · 읽기 전용</summary><AiAnalysisStatus :result="source.result" :currentness="fresh?source.currentness:null" /></details>
      <fieldset :disabled="!writable||!!data.draft?.consumedBy&&!dirty" class="form-stack final-fields">
        <legend>시술자 작성본</legend>
        <label>최종 결론<select v-model="edit.decision" data-test="decision" :aria-describedby="decisionError?'final-decision-error':undefined"><option :value="null" disabled>결론 선택</option><option v-for="(label,key) in labels" :key="key" :value="key">{{ label }}</option></select></label>
        <p v-if="decisionError" id="final-decision-error" class="field-error" role="alert">{{ decisionError }}</p>
        <label>참조 AI 작업<select v-model="edit.sourceRunId"><option :value="null">참조 없음 · 의료기관 우선/보류 종결</option><option v-for="j in jobs" :key="j.id" :value="j.id">{{ formatDateTime(j.createdAt) }} · {{ j.status }} · {{ j.currentness }} · {{ j.provenance.kind }}</option></select></label>
        <p class="field-help">최신 AI 요약 결과도 임상 승인이나 케어 권고가 아닙니다. 의료기관 우선·보류는 AI 없이 사유와 안내를 기록할 수 있습니다.</p>
        <label>내부 결론·메모<textarea v-model="edit.internalConclusion" maxlength="2000" rows="3" /></label>
        <label>고객 상태 요약<textarea v-model="edit.customer.summary" data-test="summary" maxlength="2000" rows="4" /></label>
        <label>고객 관리 방향<textarea v-model="edit.customer.direction" maxlength="2000" rows="4" /></label>
        <p class="field-help">의료기관 우선·보류에는 일반 관리 방향을 입력하지 않습니다.</p>
        <label>고객 주의 안내<textarea v-model="edit.customer.precautions" maxlength="2000" rows="4" /></label>
        <label>추후 확인 날짜<input :value="edit.customer.followUpDate??''" type="date" @input="edit.customer.followUpDate=($event.target as HTMLInputElement).value||null"></label>
        <label>날짜 미정 사유<textarea v-model="edit.customer.followUpReason" maxlength="500" /></label>
        <label>의료기관 우선·보류 사유<textarea v-model="edit.closureReason" maxlength="500" /></label>
        <p>확인 담당자는 확정 시 현재 담당 시술자로 기록됩니다.</p>
        <label v-if="data.currentRevisionId">개정 사유<textarea v-model="edit.revisionReason" maxlength="500" /></label>
      </fieldset>
      <ul v-if="fresh&&data.blockingReasons.length"><li v-for="reason in data.blockingReasons" :key="reason">{{ blockLabels[reason] }}</li></ul>
      <div class="action-row"><button data-test="save" class="secondary-button" :disabled="!writable||!!data.draft?.consumedBy&&!dirty" @click="send()">초안 임시저장</button><button class="secondary-button" :disabled="busy||!dirty" @click="resetEdit">편집 취소</button><button v-if="data.currentRevisionId" class="secondary-button" :disabled="!writable || dirty" @click="startRevision">새 개정 작성</button><button data-test="finalize" class="primary-button" :disabled="!writable||dirty||!!data.blockingReasons.length" @click="confirming=true;reviewed=false">최종확정 검토</button></div>
      <UiDialog v-if="confirming&&data.draft" title="최종확정 검토" :persistent="busy" @close="!busy && (confirming=false)">
        <div class="form-stack">
          <h3>저장된 작성본을 확정합니다</h3><p>{{ labels[data.draft.content.decision] }} · 초안 {{ data.draft.version }} · {{ data.draft.basis.analysisOrigin }}</p>
          <p class="report-text">내부 결론: {{ data.draft.content.internalConclusion||'없음' }}</p>
          <p>고객 요약: {{ data.draft.content.customer.summary }}</p><p>관리 방향: {{ data.draft.content.customer.direction||'없음' }}</p><p>주의 안내: {{ data.draft.content.customer.precautions }}</p><p>추후 확인: {{ data.draft.content.customer.followUpDate??data.draft.content.customer.followUpReason }}</p>
          <p v-if="data.draft.content.closureReason">별도 종결 사유: {{ data.draft.content.closureReason }}</p><p v-if="data.draft.content.revisionReason">개정 사유: {{ data.draft.content.revisionReason }}</p>
          <p>참조 AI: {{ data.draft.content.sourceRunId??'없음' }} · 입력 {{ data.draft.basis.analysisInputVersion }}</p>
          <p v-if="data.draft.basis.ai">프롬프트 {{ data.draft.basis.ai.configuration.promptVersion }} · 지식 {{ data.draft.basis.ai.configuration.knowledgeVersion }}</p>
          <p v-if="data.draft.basis.footprint">발도장 작업 {{ data.draft.basis.footprint.jobId }} · {{ data.draft.basis.footprint.status }} · {{ data.draft.basis.footprint.currentness }}</p>
          <label><input v-model="reviewed" type="checkbox"> 고객 안내와 근거를 직접 검토했습니다. 합성 검증은 임상 승인이 아닙니다.</label>
          <div class="action-row"><button class="primary-button" :disabled="!reviewed||!writable" @click="send(false,true)">검토한 작성본 확정</button><button class="secondary-button" :disabled="busy" @click="confirming=false">돌아가기</button></div>
        </div>
      </UiDialog>
      <section class="form-stack">
        <h3>확정본 이력</h3><p v-if="!data.revisions.length">확정본 없음 · 작성 중 초안은 인쇄하지 않습니다.</p>
        <select v-if="data.revisions.length" v-model="selectedId" aria-label="확정 개정 선택"><option v-for="r in data.revisions" :key="r.id" :value="r.id">개정 {{ r.revision }} · {{ r.id===data.currentRevisionId?'현재 확정본':'이전 개정' }} · {{ formatDateTime(r.finalizedAt) }}</option></select>
        <template v-if="selected">
          <h4>개정 {{ selected.revision }} · {{ labels[selected.content.decision] }}</h4><p>{{ selected.identity.finalizerName }} · {{ formatDateTime(selected.finalizedAt) }} · {{ selected.basis.analysisOrigin }} · {{ fresh?(selected.basis.inputHash===data.currentInputHash?'현재 입력과 일치':'현재 입력과 다름'):'최신 여부 확인 필요' }}</p>
          <p v-if="selected.basis.dataOrigin==='SYNTHETIC'||selected.basis.analysisOrigin==='MOCK'">합성 자료 / mock · 실제 분석 아님</p>
          <details><summary>내부 결론 · 고객 안내에 나오지 않음</summary><p class="report-text">{{ selected.content.internalConclusion }}</p></details><p class="report-text">{{ selected.content.customer.summary }}</p><p class="report-text">{{ selected.content.customer.precautions }}</p>
          <RouterLink class="secondary-link" :to="`/consultations/${consultationId}/print?revision=${selected.id}`">확정 고객 안내 인쇄</RouterLink>
        </template>
      </section>
    </template>
    <LeaveGuardDialog v-if="guard.pending.value" :pending="guard.pending.value" unsaved-title="저장하지 않은 최종본이 있습니다" unsaved-text="이동하면 저장하지 않은 편집은 사라집니다." busy-text="요청 결과는 같은 요청 키로 다시 확인할 수 있습니다." @stay="guard.stay" @leave="guard.leave(()=>{edit=null;baseline=''})" />
  </section>
</template>
<style scoped>
.final-fields{border:1px solid var(--color-border,#d9dee8);border-radius:12px;padding:16px;min-width:0}.final-fields label{display:grid;gap:6px}.final-fields textarea{width:100%;box-sizing:border-box;resize:vertical}.report-text{white-space:pre-wrap;overflow-wrap:anywhere}
</style>
