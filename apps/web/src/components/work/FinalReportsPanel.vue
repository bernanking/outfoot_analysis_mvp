<script setup lang="ts">
import { computed,inject,nextTick,onUnmounted,ref,watch } from "vue";
import { RouterLink } from "vue-router";
import { aiAnalysisResultSchema, type AiJob,type FinalDecision,type FinalReportContent,type FinalReportsResponse,type FinalReportBlock } from "@outfoot/contracts";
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
import UiConfirmDialog from "../ui/UiConfirmDialog.vue";
import UiChoiceGroup from "../ui/UiChoiceGroup.vue";
import UiField from "../ui/UiField.vue";
import UiSelect from "../ui/UiSelect.vue";
import WorkActionBar from "../workspace/WorkActionBar.vue";
import { workspaceKey } from "../workspace/context";
import { blockerTarget, decisionLabels as labels, fieldsFor, finalPanelMode, isSpecialClosure } from "./finalReportForm";
import { jobStateLabel, analysisErrorText } from "./analysisPresentation";
import FinalCustomerPreview from "./FinalCustomerPreview.vue";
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
const sourceOptions = computed(() => {
 const options: Array<{ value: string | null; label: string }> = [{ value: null, label: "참조 없음" }];
 if (edit.value?.sourceRunId && !source.value) {
  options.push({ value: edit.value.sourceRunId, label: "기존 참조 · 현재 조회에서 확인 불가" });
 }
 for (const job of jobs.value) {
  const state = jobStateLabel(job.status, job.currentness, fresh.value).label;
  const origin = job.provenance.kind === "MOCK" ? " · 합성 mock" : "";
  options.push({ value: job.id, label: `${formatDateTime(job.createdAt)} · ${state}${origin}` });
 }
 return options;
});
const revisionOptions = computed(() => {
 const report = data.value;
 return report?.revisions.map(revision => ({
  value: revision.id,
  label: `개정 ${revision.revision} · ${revision.id === report.currentRevisionId ? "현재 확정본" : "이전 개정"} · ${formatDateTime(revision.finalizedAt)}`,
 })) ?? [];
});
const sourceResultValid=computed(()=>!source.value?.result||aiAnalysisResultSchema.safeParse(source.value.result).success);
const sourceError=computed(()=>source.value?.result?.error?.code??source.value?.errorCode);
const workspace=inject(workspaceKey,null),root=ref<HTMLElement|null>(null),startingRevision=ref(false);
const decisionChange=ref<FinalDecision|null>(null);
const mode=computed(()=>finalPanelMode({canEdit:data.value?.canEdit??false,pending:!!pending.value,draft:data.value?.draft??null,currentRevisionId:data.value?.currentRevisionId??null,startingRevision:startingRevision.value}));
const showForm=computed(()=>mode.value!=="READ_ONLY"&&mode.value!=="LOCKED");
const currentRevision=computed(()=>data.value?.revisions.find(r=>r.id===data.value?.currentRevisionId));
const fields=computed(()=>fieldsFor(edit.value?.decision??null));
const special=computed(()=>isSpecialClosure(edit.value?.decision??null));
const sourceVisible=computed(()=>fields.value.includes("sourceRunId")||!!edit.value?.sourceRunId||data.value?.blockingReasons.some(r=>r==="AI_UNAVAILABLE"||r==="SOURCE_CHANGED"));
const revisionRequired=computed(()=>!!editCas.baseRevisionId||!!data.value?.draft?.baseRevisionId||!!data.value?.currentRevisionId);
const decisionOptions=Object.entries(labels).map(([value,label])=>({value,label}));
const confirmationTarget=computed(()=>{
 const consultation=workspace?.work.value?.consultation;
 const own=consultation?.id===props.consultationId?consultation:null;
 return [{label:"고객",value:own?.patient.name??"공통 정보 확인 불가"},{label:"회차",value:own?`${own.sequence}회`:"확인 불가"},{label:"상담일",value:own?formatDateTime(own.createdAt):"확인 불가"},{label:"결론",value:data.value?.draft?labels[data.value.draft.content.decision]:"미선택"}];
});
// 편집 중 조회에서 보존한 CAS와 현재 저장 초안이 다르면, 서로 다른 대상을 검토/확정하지 않습니다.
function draftMatchesCas(){return !!data.value?.draft&&editCas.version===data.value.version&&editCas.draftVersion===data.value.draft.version&&editCas.baseRevisionId===data.value.draft.baseRevisionId;}
const finalizeDisabled=computed(()=>!writable.value||!showForm.value||dirty.value||!data.value?.draft||!!data.value.draft.consumedBy||!draftMatchesCas()||!!data.value.blockingReasons.length);
const actionStatus=computed(()=>pending.value?"저장 결과 확인 필요 · 같은 요청으로 확인해 주세요.":!fresh.value?"최신 여부 확인 필요 · 다시 조회해 주세요.":busy.value?"처리 중입니다.":dirty.value?"저장하지 않은 변경이 있습니다. 먼저 초안을 저장해 주세요.":data.value?.draft&&!draftMatchesCas()?"저장 기준이 바뀌었습니다. 최신 상태를 다시 조회한 뒤 검토해 주세요.":data.value?.blockingReasons.length?"확정 전 확인할 항목을 해결해 주세요.":data.value?.draft?`초안 저장됨 ${formatDateTime(data.value.draft.savedAt)}`:"결론을 고르고 초안을 저장해 주세요.");
function chooseDecision(value:string|string[]|undefined){
 if(!writable.value||!showForm.value||!edit.value||typeof value!=="string"||!(value in labels))return;
 const next=value as FinalDecision;
 if(next!==edit.value.decision&&isSpecialClosure(next)&&edit.value.customer.direction.trim()){decisionChange.value=next;return;}
 edit.value.decision=next;decisionError.value="";
}
function acceptDecision(){if(!writable.value||!edit.value||!decisionChange.value)return;edit.value.decision=decisionChange.value;edit.value.customer.direction="";decisionChange.value=null;decisionError.value="";}
function clearDirection(){if(writable.value&&edit.value&&special.value)edit.value.customer.direction="";}
function clearClosureReason(){if(writable.value&&edit.value?.decision&&!special.value)edit.value.closureReason="";}
function blockerField(reason:FinalReportBlock):string|null{
 const field=blockerTarget(reason).field;
 if(!field||!showForm.value)return null;
 if(!edit.value?.decision)return "decision";
 if(field==="revisionReason")return revisionRequired.value?field:null;
 if(field==="sourceRunId")return sourceVisible.value?field:null;
 return fields.value.includes(field as ReturnType<typeof fieldsFor>[number])?field:null;
}
async function focusField(field:string){
 await nextTick();if(disposed)return;
 const target=root.value?.querySelector<HTMLElement>(`#final-${field}`);
 let parent=target?.parentElement;
 while(parent){if(parent instanceof HTMLDetailsElement)parent.open=true;parent=parent.parentElement;}
 target?.focus();target?.scrollIntoView?.({block:"start"});
}
function discardEdit(){if(!writable.value)return;resetEdit();}
function openConfirmation(){if(finalizeDisabled.value)return;confirming.value=true;reviewed.value=false;}
const guard=useUnsavedGuard({isDirty:()=>dirty.value,isBusy:()=>busy.value&&!!pending.value});
function valid(g:number,id:string){return !disposed&&generation===g&&props.consultationId===id&&session.status==="authenticated";}
function blank():EditContent{return {decision:null,internalConclusion:"",customer:{summary:"",direction:"",precautions:"",followUpDate:null,followUpReason:""},closureReason:"",revisionReason:"",sourceRunId:null};}
function resetEdit(){startingRevision.value=false;decisionChange.value=null;editCas={version:data.value?.version??0,draftVersion:data.value?.draft?.version??0,baseRevisionId:data.value?.currentRevisionId??null};edit.value=JSON.parse(JSON.stringify(data.value?.draft?.content??currentRevision.value?.content??blank()));baseline.value=JSON.stringify(edit.value);confirming.value=false;reviewed.value=false;}
async function load(reset=false){
 if(busy.value||session.status!=="authenticated")return;
 const g=generation,id=props.consultationId;busy.value=true;fresh.value=false;error.value="";
 try{const[next,ai]=await Promise.all([listFinalReports(id),listAiJobs(id)]);if(!valid(g,id))return;
  if(next.consultationId!==id||next.revisions.some(r=>r.consultationId!==id)||ai.jobs.some(j=>j.consultationId!==id))throw new Error("response mismatch");
  data.value=next;jobs.value=ai.jobs;fresh.value=true;if(!pending.value&&(reset||!edit.value||!dirty.value))resetEdit();
  else if(!edit.value){resetEdit();if(pending.value?.kind==="SAVE"){edit.value=JSON.parse(JSON.stringify(pending.value.body.content));editCas={version:pending.value.body.version,draftVersion:pending.value.body.draftVersion,baseRevisionId:pending.value.body.baseRevisionId};baseline.value=JSON.stringify(edit.value);}}
  if(!next.revisions.some(r=>r.id===selectedId.value))selectedId.value=next.currentRevisionId??"";
 }catch(cause){if(valid(g,id)){fresh.value=false;error.value=consultationErrorText(cause);}}
 finally{if(valid(g,id))busy.value=false;}
}
async function send(recover=false,final=false){
 if(busy.value||session.status!=="authenticated"||(!recover&&!writable.value))return;
 if(final&&(!reviewed.value||finalizeDisabled.value))return;
 if(!recover&&!showForm.value)return;
 if(!recover&&!final&&edit.value&&edit.value.decision===null){decisionError.value="결론을 먼저 선택해 주세요.";return;}
 decisionError.value="";
 const g=generation,id=props.consultationId;
 const cas={idempotencyKey:crypto.randomUUID(),...editCas};
 const request:PendingFinalRequest|undefined=recover?pending.value:final?{kind:"FINALIZE",body:{...cas,reviewed:true}}:edit.value?{kind:"SAVE",body:{...cas,content:JSON.parse(JSON.stringify(edit.value))}}:undefined;
 if(!request)return;requests.set(id,JSON.parse(JSON.stringify(request)));busy.value=true;error.value="";
 try{const next=request.kind==="SAVE"?await saveFinalDraft(id,request.body):await finalizeReport(id,request.body);
  if(!valid(g,id))return;if(next.consultationId!==id||(next.revision&&next.revision.consultationId!==id))throw new Error("response mismatch");
  requests.clear(id);startingRevision.value=false;decisionChange.value=null;confirming.value=false;reviewed.value=false;baseline.value=JSON.stringify(edit.value);busy.value=false;guard.clearBusy();
  await load(true);emit("changed");
 }catch(cause){if(!valid(g,id))return;
  if(cause instanceof ApiError&&cause.status>=400&&cause.status<500&&(!recover||["VERSION_CONFLICT","REQUEST_KEY_REUSED"].includes(cause.code)))requests.clear(id);
  fresh.value=false;confirming.value=false;error.value=cause instanceof ApiError&&cause.code==="VERSION_CONFLICT"?"다른 변경이 먼저 저장되었습니다. 다시 불러온 뒤 편집 내용을 확인해 주세요.":consultationErrorText(cause);
 }finally{if(valid(g,id))busy.value=false;}
}
function startRevision(){if(!writable.value||mode.value!=="LOCKED"||!currentRevision.value)return;resetEdit();startingRevision.value=true;edit.value=JSON.parse(JSON.stringify(currentRevision.value.content));edit.value!.revisionReason="";baseline.value="";confirming.value=false;reviewed.value=false;}
function beforeUnload(e:BeforeUnloadEvent){if(dirty.value||pending.value){e.preventDefault();e.returnValue="";}}
window.addEventListener("beforeunload",beforeUnload);
watch(()=>[props.consultationId,session.status,session.userId],()=>{generation++;startingRevision.value=false;decisionChange.value=null;data.value=null;jobs.value=[];edit.value=null;baseline.value="";busy.value=false;fresh.value=false;error.value="";confirming.value=false;reviewed.value=false;selectedId.value="";if(session.status==="authenticated")void load(true);},{immediate:true,flush:"sync"});
onUnmounted(()=>{disposed=true;generation++;window.removeEventListener("beforeunload",beforeUnload);});
</script>
<template>
  <section ref="root" class="surface-card form-stack final-reports" aria-label="시술자 최종결과" :data-mode="mode">
    <h2>시술자 최종결과</h2>
    <p>AI 검토 초안을 참고해 별도의 최종본을 작성합니다. 내부 메모는 고객 안내에 포함하지 않습니다.</p>
    <UiNotice v-if="error" tone="warning" title="최신 상태 확인 실패">{{ error }} 마지막 조회 기록의 최신 여부를 확인해야 합니다.</UiNotice>
    <UiNotice v-if="pending" tone="warning" title="저장 결과 확인 필요">같은 요청으로 결과를 확인해 주세요. 새 요청 키로 중복 확정하지 않습니다. 조회 권한이나 화면 상태가 바뀌어도 이전 요청의 미접수를 뜻하지 않습니다.</UiNotice>
    <UiNotice v-if="data?.mockEligible" tone="warning" title="합성 검증 상담">mock 기반 업무 흐름 검증이며 실제 분석·임상 승인·운영 케어 확정이 아닙니다.</UiNotice>
    <p v-if="data&&!data.canEdit">조회 전용 · 담당 시술자가 작성·확정합니다.</p>
    <div class="action-row"><button data-test="refresh" class="secondary-button" :disabled="busy" @click="load()">최신 상태 다시 조회</button><button v-if="pending&&!showForm" data-test="recover" class="primary-button" :disabled="busy" @click="send(true)">같은 요청으로 결과 확인</button></div>
    <template v-if="data&&edit">
      <template v-if="mode==='LOCKED'">
        <p v-if="currentRevision">현재 확정본 · 확정 r{{ currentRevision.revision }} · {{ currentRevision.identity.finalizerName }} · {{ formatDateTime(currentRevision.finalizedAt) }} · {{ fresh?(currentRevision.basis.inputHash===data.currentInputHash?'현재 입력과 일치':'현재 입력과 다름'):'최신성 확인 불가' }}</p>
        <p v-else>현재 확정본 확인 불가 · 다시 조회해 주세요.</p>
        <p>바꾸려면 새 개정을 작성합니다. 이미 확정된 원본은 그대로 보존합니다.</p>
        <button data-test="new-revision" class="secondary-button" :disabled="!writable||!currentRevision" @click="startRevision">새 개정 작성</button>
      </template>
      <template v-if="showForm">
        <p role="status">{{ dirty?'저장하지 않은 변경 있음':data.draft?.consumedBy?'새 개정 작성 중':data.draft?'저장된 초안':'미작성' }} · {{ fresh?'최근 조회 기준':'최신 여부 확인 필요' }}</p>
        <details v-if="data.draft" data-tech><summary>작성본 기술 정보</summary><p>초안 {{ data.draft.version }} · 저장 {{ formatDateTime(data.draft.savedAt) }} · 입력 {{ data.draft.basis.analysisInputVersion }}</p></details>
        <UiChoiceGroup id="final-decision" data-test="decision" legend="최종 결론" variant="card" required :model-value="decisionChange??edit.decision??undefined" :options="decisionOptions" :disabled="!writable" :error="decisionError" @update:model-value="chooseDecision" />
        <div v-if="edit.decision" class="final-editor-grid">
          <fieldset class="form-stack final-fields" data-test="final-fields" :disabled="!writable">
            <legend>시술자 작성본</legend>
            <UiField id="final-summary" data-field="summary" label="고객 상태 요약" required><textarea id="final-summary" v-model="edit.customer.summary" data-test="summary" aria-required="true" maxlength="2000" rows="4" /></UiField>
            <UiField v-if="fields.includes('direction')" id="final-direction" data-field="direction" label="고객 관리 방향"><textarea id="final-direction" v-model="edit.customer.direction" maxlength="2000" rows="4" /></UiField>
            <UiField id="final-precautions" data-field="precautions" label="고객 주의 안내" required><textarea id="final-precautions" v-model="edit.customer.precautions" aria-required="true" maxlength="2000" rows="4" /></UiField>
            <fieldset class="form-stack follow-up">
              <legend>추후 확인 · 날짜 또는 미정 사유 필수</legend>
              <UiField id="final-followUpDate" label="추후 확인 날짜" :required="!edit.customer.followUpReason.trim()"><input id="final-followUpDate" :value="edit.customer.followUpDate??''" type="date" :aria-required="!edit.customer.followUpReason.trim()" @input="edit.customer.followUpDate=($event.target as HTMLInputElement).value||null"></UiField>
              <UiField id="final-followUpReason" label="날짜 미정 사유" :required="!edit.customer.followUpDate"><textarea id="final-followUpReason" v-model="edit.customer.followUpReason" :aria-required="!edit.customer.followUpDate" maxlength="500" /></UiField>
            </fieldset>
            <UiField v-if="fields.includes('closureReason')" id="final-closureReason" data-field="closureReason" label="의료기관 우선·보류 사유" required><textarea id="final-closureReason" v-model="edit.closureReason" aria-required="true" maxlength="500" /></UiField>
            <details v-if="sourceVisible" :open="!special" data-test="source-fields">
              <summary>{{ special?'기존 참조 AI 확인 · 별도 종결에서는 선택 사항':'참조 AI 검토 초안' }}</summary>
              <UiField id="final-sourceRunId" label="참조 AI 작업" :required="!special">
                <UiSelect id="final-sourceRunId" v-model="edit.sourceRunId" labelled-by="final-sourceRunId-label" :options="sourceOptions" :disabled="!writable" :required="!special" />
              </UiField>
              <p class="field-help">최신 AI 요약 결과도 임상 승인이나 케어 권고가 아닙니다. 의료기관 우선·보류는 AI 없이 사유와 안내를 기록할 수 있습니다.</p>
            </details>
            <UiField id="final-internalConclusion" label="내부 결론·메모 · 고객 안내에 포함하지 않음"><textarea id="final-internalConclusion" v-model="edit.internalConclusion" maxlength="2000" rows="3" /></UiField>
            <UiField v-if="revisionRequired" id="final-revisionReason" data-field="revisionReason" label="개정 사유" required><textarea id="final-revisionReason" v-model="edit.revisionReason" aria-required="true" maxlength="500" /></UiField>
            <p>확인 담당자는 확정 시 현재 담당 시술자로 기록됩니다.</p>
          </fieldset>
          <aside class="customer-preview form-stack" aria-label="편집 중 고객 안내 미리보기">
            <h3>편집 중 고객 안내 미리보기 · 인쇄용 확정본 아님</h3>
            <p>고객 안내에는 주의 후보 목록·내부 메모·AI 원본이 들어가지 않습니다.</p>
            <p v-if="data.mockEligible||data.draft?.basis.dataOrigin==='SYNTHETIC'||data.draft?.basis.analysisOrigin==='MOCK'">합성 자료 / mock · 실제 분석 아님</p>
            <p v-if="dirty">미저장 입력입니다. 확정 검토에는 저장된 초안을 사용합니다.</p>
            <p v-if="!fresh">최신 여부 확인 필요</p><p v-else-if="data.draft&&data.draft.basis.inputHash!==data.currentInputHash">저장된 초안의 근거가 현재 입력과 다름 · 다시 검토하고 저장해 주세요.</p>
            <FinalCustomerPreview :customer="edit.customer" />
          </aside>
        </div>
        <UiNotice v-if="edit.decision&&!special&&edit.closureReason.trim()" data-test="remaining-closure" tone="warning" title="남은 종결 사유 확인">
          <p>이전 종결 사유가 편집값에 남아 있습니다. 필요하지 않으면 직접 지운 뒤 초안을 저장해 주세요.</p>
          <p class="report-text">{{ edit.closureReason }}</p><button class="secondary-button" :disabled="!writable" @click="clearClosureReason">종결 사유 지우기</button>
        </UiNotice>
        <UiNotice v-if="special&&edit.customer.direction.trim()&&!data.blockingReasons.includes('SPECIAL_CLOSURE_CARE_BLOCKED')" tone="warning" title="남은 관리 방향 확인">
          <p class="report-text">{{ edit.customer.direction }}</p><button class="secondary-button" :disabled="!writable" @click="clearDirection">관리 방향 지우기</button>
        </UiNotice>
        <section v-if="fresh&&data.blockingReasons.length" class="form-stack" aria-label="확정 전 확인할 항목">
          <h3>확정 전 확인할 항목</h3><p>표시 기준이며 확정 요청 시 서버가 권한·현재 입력·근거를 다시 확인합니다.</p>
          <ul>
            <li v-for="reason in data.blockingReasons" :key="reason" :data-test="`blocker-${reason}`">
              {{ blockerTarget(reason).label }}
              <template v-if="reason==='SPECIAL_CLOSURE_CARE_BLOCKED'&&special">
                <p v-if="edit.customer.direction.trim()" class="report-text">{{ edit.customer.direction }}</p>
                <button v-if="edit.customer.direction.trim()" class="secondary-button" :disabled="!writable" @click="clearDirection">관리 방향 지우기</button><p v-else>정리한 입력을 초안으로 저장해 주세요.</p>
              </template>
              <RouterLink v-else-if="blockerTarget(reason).to!=='field'" :to="`/consultations/${consultationId}/${blockerTarget(reason).to}`">{{ blockerTarget(reason).to==='visit'?'③ 방문상담으로 이동':'⑤ AI 종합분석으로 이동' }}</RouterLink>
              <button v-else-if="blockerField(reason)" class="text-button" :disabled="!writable" @click="focusField(blockerField(reason)!)">해당 작성 칸 확인</button>
            </li>
          </ul>
        </section>
        <section v-if="source" class="form-stack" aria-label="참조 AI 상태">
          <p>{{ jobStateLabel(source.status,source.currentness,fresh).label }}</p>
          <UiNotice v-if="source.provenance.kind==='MOCK'" tone="warning" title="합성 mock · 실제 AI 분석 아님">시술자 검토용이며 임상 승인·최종본이 아닙니다.</UiNotice>
          <UiNotice v-if="!sourceResultValid" tone="warning" title="AI 결과 계약 오류">결과를 표시할 수 없습니다.</UiNotice>
          <p v-if="sourceError">{{ analysisErrorText[sourceError] }}</p>
        </section>
        <details v-if="source?.result"><summary>선택한 AI 원본 · 읽기 전용</summary><AiAnalysisStatus :result="source.result" :currentness="fresh?source.currentness:null" /></details>
        <WorkActionBar :status-text="actionStatus" :tone="dirty||pending||!fresh?'warning':undefined">
          <template v-if="!pending" #secondary><button data-test="save" class="secondary-button" :disabled="!writable" @click="send()">초안 임시저장</button></template>
          <template #primary><button v-if="pending" data-test="recover" class="primary-button" :disabled="busy" @click="send(true)">같은 요청으로 결과 확인</button><button v-else data-test="finalize" class="primary-button" :disabled="finalizeDisabled" @click="openConfirmation">최종확정 검토</button></template>
          <template v-if="!pending" #more><button class="secondary-button" :disabled="!writable||!dirty" @click="discardEdit">편집 취소</button></template>
        </WorkActionBar>
      </template>
      <UiConfirmDialog v-if="decisionChange" title="관리 방향 입력을 지울까요?" confirm-label="관리 방향 지우고 결론 변경" :target="[{label:'변경할 결론',value:labels[decisionChange]}]" :confirm-disabled="!writable" @cancel="decisionChange=null" @confirm="acceptDecision">
        <p>의료기관 우선·보류에는 일반 관리 방향을 넣지 않습니다. 편집 중 관리 방향만 비우며 자동으로 저장하지 않습니다.</p>
      </UiConfirmDialog>
      <UiConfirmDialog v-if="confirming&&data.draft" title="최종확정 검토" tone="primary" confirm-label="검토한 작성본 확정" :target="confirmationTarget" :busy="busy" :confirm-disabled="!reviewed||finalizeDisabled" @cancel="!busy&&(confirming=false)" @confirm="send(false,true)">
        <h3>저장된 작성본을 확정합니다</h3>
        <p v-if="data.draft.basis.dataOrigin==='SYNTHETIC'||data.draft.basis.analysisOrigin==='MOCK'">합성 자료 / mock · 실제 분석·임상 승인 아님</p>
        <p v-if="!fresh">최신 여부 확인 필요</p><p v-else-if="data.draft.basis.inputHash!==data.currentInputHash">현재 입력과 다름 · 확정에 사용 불가</p>
        <FinalCustomerPreview :customer="data.draft.content.customer" />
        <p class="report-text">내부 결론 · 고객 안내에 포함하지 않음: {{ data.draft.content.internalConclusion||'없음' }}</p>
        <p v-if="isSpecialClosure(data.draft.content.decision)&&data.draft.content.closureReason">별도 종결 사유: {{ data.draft.content.closureReason }}</p><p v-if="data.draft.content.revisionReason">개정 사유: {{ data.draft.content.revisionReason }}</p>
        <details data-tech>
          <summary>기술 정보</summary>
          <p>초안 {{ data.draft.version }} · {{ data.draft.basis.analysisOrigin }} · 참조 AI {{ data.draft.content.sourceRunId??'없음' }} · 입력 {{ data.draft.basis.analysisInputVersion }} · 해시 {{ data.draft.basis.inputHash }}</p>
          <p v-if="data.draft.basis.ai">프롬프트 {{ data.draft.basis.ai.configuration.promptVersion }} · 지식 {{ data.draft.basis.ai.configuration.knowledgeVersion }}</p>
          <p v-if="data.draft.basis.footprint">발도장 작업 {{ data.draft.basis.footprint.jobId }} · {{ data.draft.basis.footprint.status }} · {{ data.draft.basis.footprint.currentness }}</p>
        </details>
        <label><input v-model="reviewed" type="checkbox" :disabled="busy"> 고객 안내와 근거를 직접 검토했습니다.</label>
      </UiConfirmDialog>
      <section class="form-stack" data-test="revision-history">
        <h3>확정본 이력</h3><p v-if="!data.revisions.length">확정본 없음 · 작성 중 초안은 인쇄하지 않습니다.</p>
        <UiSelect v-if="revisionOptions.length" v-model="selectedId" aria-label="확정 개정 선택" :options="revisionOptions" />
        <template v-if="selected">
          <h4>개정 {{ selected.revision }} · {{ labels[selected.content.decision] }}</h4>
          <p>{{ selected.identity.patientName }} · {{ selected.identity.sequence }}회 · {{ formatDateTime(selected.identity.consultationAt) }} · {{ selected.identity.finalizerName }} · {{ formatDateTime(selected.finalizedAt) }}</p>
          <p>{{ selected.id===data.currentRevisionId?'현재 확정본':'이전 개정' }} · {{ fresh?(selected.basis.inputHash===data.currentInputHash?'현재 입력과 일치':'현재 입력과 다름'):'최신 여부 확인 필요' }}</p>
          <p v-if="selected.basis.dataOrigin==='SYNTHETIC'||selected.basis.analysisOrigin==='MOCK'">합성 자료 / mock · 실제 분석 아님</p>
          <details><summary>내부 결론 · 고객 안내에 나오지 않음</summary><p class="report-text">{{ selected.content.internalConclusion }}</p></details>
          <FinalCustomerPreview :customer="selected.content.customer" />
          <RouterLink class="secondary-link" :to="`/consultations/${consultationId}/print?revision=${selected.id}`">확정 고객 안내 인쇄</RouterLink>
        </template>
      </section>
    </template>
    <LeaveGuardDialog v-if="guard.pending.value" :pending="guard.pending.value" unsaved-title="저장하지 않은 최종본이 있습니다" unsaved-text="이동하면 저장하지 않은 편집은 사라집니다." busy-text="요청 결과는 같은 요청 키로 다시 확인할 수 있습니다." @stay="guard.stay" @leave="guard.leave(()=>{edit=null;baseline=''})" />
  </section>
</template>
<style scoped>
.final-editor-grid { display: grid; gap: var(--space-4, 16px); }
.final-fields { border: 1px solid var(--color-border, #d9dee8); border-radius: 12px; padding: 16px; min-width: 0; }
.final-fields textarea { width: 100%; box-sizing: border-box; resize: vertical; }
.follow-up { border: 0; padding: 0; min-width: 0; }
.customer-preview { min-width: 0; align-self: start; border: 1px solid var(--color-border); border-radius: 12px; padding: 16px; }
.report-text { white-space: pre-wrap; overflow-wrap: anywhere; }
@media (width >= 1024px) { .final-editor-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
</style>
