<script setup lang="ts">
import { computed,onUnmounted,reactive,ref,watch } from 'vue';
import { RouterLink,useRouter } from 'vue-router';
import { auditActions,consultationStatusSchema,type AdminRecord,type AuditRecord,type RecordCursor,type AdminHistory,type AdminHistorySearch,type AdminUser,type DeleteConsultation } from '@outfoot/contracts';
import { searchAdminRecords,searchAuditRecords,getAdminHistory,deleteConsultation } from '../../services/adminRecords';
import { listAdminUsers } from '../../services/adminUsers';
import { ApiError } from '../../services/http';
import { useSessionStore } from '../../stores/session';
import { useAdminDeleteRequestsStore } from '../../stores/adminDeleteRequests';
import { formatDateTime } from '../patients/patientFormat';
import UiDialog from '../ui/UiDialog.vue';
import { adminLabel } from './adminLabels';
import AdminHistoryView from './AdminHistoryView.vue';
const props=defineProps<{mode:'records'|'audit'}>(),session=useSessionStore(),requests=useAdminDeleteRequestsStore(),router=useRouter();
const records=ref<AdminRecord[]>([]),audits=ref<AuditRecord[]>([]),history=ref<AdminHistory|null>(null),selectedAudit=ref<AuditRecord|null>(null),selected=ref<AdminRecord|null>(null);
const busy=ref(false),fresh=ref(false),error=ref(''),notice=ref(''),reason=ref(''),next=ref<RecordCursor|null>(null),coverage=ref('');
const staff=ref<AdminUser[]>([]),staffError=ref(false);
const lastFailureCollectedAt=ref<string|null>(null);
async function loadStaff(g:number){try{const r=await listAdminUsers();if(valid(g)){staff.value=r.users;staffError.value=false;}}catch{if(valid(g)){staff.value=[];staffError.value=true;}}}
const filters=reactive({query:'',practitionerId:'',status:'',deletion:'ALL',from:'',to:'',nail:false,pain:false,actorId:'',actorType:'',action:'',entityType:'',result:''});
let generation=0,disposed=false;
const allowed=computed(()=>session.status==='authenticated'&&session.isAdmin);
const pending=computed(()=>Object.values(requests.pending));
function valid(g:number){return !disposed&&generation===g&&allowed.value;}
async function fail(cause:unknown,g:number){if(!valid(g))return;fresh.value=false;
 error.value=cause instanceof ApiError&&cause.code==='VERSION_CONFLICT'?'다른 변경이 먼저 반영됐습니다. 다시 조회하고 대상과 사유를 확인해 주세요.':cause instanceof ApiError&&cause.code==='INVALID_STATE'?'이미 삭제되었거나 처리할 수 없는 상담입니다. 다시 조회해 주세요.':'기록을 조회하지 못했습니다. 최신 상태를 다시 확인해 주세요.';
 if(cause instanceof ApiError&&cause.code==='FORBIDDEN'){records.value=[];audits.value=[];history.value=null;selected.value=null;selectedAudit.value=null;requests.clearAll();await session.revalidate(0);if(!disposed)await router.replace('/403');}
}
function body(cursor:RecordCursor|null){const dates={...(filters.from?{from:filters.from}:{}),...(filters.to?{to:filters.to}:{})};return props.mode==='records'?{...dates,cursor,query:filters.query,deletion:filters.deletion,...(filters.practitionerId?{practitionerId:filters.practitionerId}:{}),...(filters.status?{status:filters.status}:{}),concernTypes:[...(filters.nail?['NAIL']:[]),...(filters.pain?['PAIN_INSOLE']:[])]}:{...dates,cursor,...Object.fromEntries(['actorId','actorType','action','entityType','result'].flatMap(k=>{const value=filters[k as keyof typeof filters];return value?[[k,value]]:[]}))};}
async function load(cursor:RecordCursor|null=null){if(busy.value||!allowed.value)return;const g=++generation;busy.value=true;fresh.value=false;error.value='';selected.value=null;selectedAudit.value=null;history.value=null;void loadStaff(g);
 try{if(props.mode==='records'){const result=await searchAdminRecords(body(cursor));if(!valid(g))return;records.value=result.records;next.value=result.nextCursor;}else{const result=await searchAuditRecords(body(cursor));if(!valid(g))return;audits.value=result.records;next.value=result.nextCursor;coverage.value=result.authenticationCoverage;lastFailureCollectedAt.value=result.passwordFailureCollection?.lastCollectedAt??null;}fresh.value=true;}catch(e){await fail(e,g);}finally{if(valid(g))busy.value=false;}
}
async function openHistory(id:string,cursor:RecordCursor|null=null,reference:AdminHistorySearch={}){if(busy.value||!allowed.value)return;const g=++generation;busy.value=true;error.value='';history.value=null;selectedAudit.value=null;
 try{const data=await getAdminHistory(id,{cursor,...reference});if(valid(g)){if(data.record.id!==id)throw new Error('target mismatch');history.value=data;}}catch(e){await fail(e,g);}finally{if(valid(g))busy.value=false;}
}
function openAuditHistory(a:AuditRecord){
 if(!a.consultationId)return;
 const value=(key:string)=>a.summary.find(s=>s.label===key)?.value;
 if(a.action==='MEDIA_ASSESSED'&&value('revision')){void openHistory(a.consultationId,null,{assessmentMediaId:a.entityId,assessmentVersion:Number(value('revision'))});return;}
 if(a.action==='FOOTPRINT_SLOT_UPDATED'&&value('revision')&&['LEFT','RIGHT'].includes(value('laterality')??'')){void openHistory(a.consultationId,null,{slotLaterality:value('laterality') as 'LEFT'|'RIGHT',slotVersion:Number(value('revision'))});return;}
 const itemId=value('reportId')??value('jobId')??(['MEDIA_ASSET','QUESTIONNAIRE_SUBMISSION','AI_JOB','FOOTPRINT_JOB'].includes(a.entityType)?a.entityId:undefined);
 void openHistory(a.consultationId,null,itemId?{itemId}:a.action==='VISIT_SAVED'&&value('revision')?{visitVersion:Number(value('revision'))}:{});
}
function openDelete(record:AdminRecord){if(!fresh.value||busy.value||pending.value.length)return;selected.value=record;reason.value='';error.value='';}
async function remove(recoverId?:string){if(busy.value||!allowed.value)return;
 let target:AdminRecord,request:DeleteConsultation;
 if(recoverId){const p=requests.pending[recoverId];if(!p)return;target=p.record;request=p.body;}else{if(!selected.value||!reason.value.trim()||!fresh.value)return;target=selected.value;request={idempotencyKey:crypto.randomUUID(),version:target.version,reason:reason.value.trim()};requests.set(target,request);}
 const g=generation;busy.value=true;error.value='';notice.value='';
 try{const result=await deleteConsultation(target.id,request);if(!valid(g))return;if(result.record.id!==target.id)throw new Error('target mismatch');requests.clear(target.id);selected.value=null;history.value=null;notice.value=`${target.patientName} ${target.sequence}회 상담을 논리삭제했습니다. 원본과 개정은 보존됩니다.`;busy.value=false;await load();}
 catch(e){if(!valid(g))return;if(e instanceof ApiError&&e.status>=400&&e.status<500){requests.clear(target.id);selected.value=null;}await fail(e,g);if(requests.pending[target.id])error.value='삭제 결과 확인 필요 · 같은 요청으로 다시 확인해 주세요.';}
 finally{if(valid(g))busy.value=false;}
}
watch(()=>[props.mode,session.status,session.userId,session.role],()=>{generation++;busy.value=false;fresh.value=false;records.value=[];audits.value=[];history.value=null;selected.value=null;selectedAudit.value=null;error.value='';notice.value='';next.value=null;coverage.value='';lastFailureCollectedAt.value=null;staff.value=[];staffError.value=false;Object.assign(filters,{query:'',practitionerId:'',status:'',deletion:'ALL',from:'',to:'',nail:false,pain:false,actorId:'',actorType:'',action:'',entityType:'',result:''});if(!allowed.value)requests.clearAll();else void load();},{immediate:true,flush:'sync'});
onUnmounted(()=>{disposed=true;generation++;});
</script>
<template>
  <section class="surface-card form-stack">
    <h2>{{ mode==='records'?'전체 상담 기록':'감사 기록' }}</h2>
    <p>실제 업무 API에 연결된 관리자 조회입니다. 합성 시안과 구분하며 감사 원문·비밀값을 노출하지 않습니다.</p>
    <p v-if="!allowed">관리자 권한이 필요합니다.</p>
    <template v-else>
      <p v-if="error" role="alert">{{ error }}<span v-if="records.length||audits.length"> 아래는 마지막 조회 결과이며 최신 여부를 확인하지 못했습니다.</span></p><p v-if="notice" role="status">{{ notice }}</p>
      <div v-for="p in pending" :key="p.record.id" class="pending-note"><strong>삭제 결과 확인 필요 · {{ p.record.patientName }} {{ p.record.sequence }}회</strong><button v-if="!selected" data-test="delete-recover" class="secondary-button" :disabled="busy" @click="remove(p.record.id)">같은 요청으로 결과 확인</button></div>
      <form class="filter-bar" @submit.prevent="load()">
        <fieldset :disabled="busy||pending.length>0" class="filter-bar">
          <template v-if="mode==='records'"><label>환자 이름<input v-model="filters.query" maxlength="80" type="search"></label><label>담당자<select v-model="filters.practitionerId"><option value="">전체</option><option v-for="u in staff" :key="u.id" :value="u.id">{{ u.displayName }} · {{ adminLabel(u.status) }}</option></select></label><label>상담 상태<select v-model="filters.status"><option value="">전체</option><option v-for="s in consultationStatusSchema.options" :key="s" :value="s">{{ adminLabel(s) }}</option></select></label><label>삭제 여부<select v-model="filters.deletion"><option value="ALL">전체</option><option value="ACTIVE">일반</option><option value="DELETED">삭제됨</option></select></label><label><input v-model="filters.nail" type="checkbox">발톱</label><label><input v-model="filters.pain" type="checkbox">통증·인솔</label></template>
          <template v-else><label>직원 행위자<select v-model="filters.actorId"><option value="">전체</option><option v-for="u in staff" :key="u.id" :value="u.id">{{ u.displayName }} · {{ adminLabel(u.status) }}</option></select></label><label>행위자 종류<select v-model="filters.actorType"><option value="">전체</option><option value="STAFF">{{ adminLabel('STAFF') }}</option><option value="QUESTIONNAIRE_LINK">{{ adminLabel('QUESTIONNAIRE_LINK') }}</option><option value="INTERNAL">{{ adminLabel('INTERNAL') }}</option><option value="AUTH">{{ adminLabel('AUTH') }}</option><option value="UNVERIFIED">{{ adminLabel('UNVERIFIED') }}</option></select></label><label>행위<select v-model="filters.action"><option value="">전체</option><option v-for="a in auditActions" :key="a" :value="a">{{ adminLabel(a) }}</option></select></label><label>대상 종류<select v-model="filters.entityType"><option value="">전체</option><option value="APP_USER">{{ adminLabel('APP_USER') }}</option><option value="PATIENT">{{ adminLabel('PATIENT') }}</option><option value="CONSULTATION">{{ adminLabel('CONSULTATION') }}</option><option value="QUESTIONNAIRE_LINK">{{ adminLabel('QUESTIONNAIRE_LINK') }}</option><option value="QUESTIONNAIRE_SUBMISSION">{{ adminLabel('QUESTIONNAIRE_SUBMISSION') }}</option><option value="MEDIA_ASSET">{{ adminLabel('MEDIA_ASSET') }}</option><option value="FOOTPRINT_JOB">{{ adminLabel('FOOTPRINT_JOB') }}</option><option value="AI_JOB">{{ adminLabel('AI_JOB') }}</option></select></label><label>결과<select v-model="filters.result"><option value="">전체</option><option value="SUCCEEDED">{{ adminLabel('SUCCEEDED') }}</option><option value="FAILED">{{ adminLabel('FAILED') }}</option><option value="OUTCOME_UNKNOWN">{{ adminLabel('OUTCOME_UNKNOWN') }}</option><option value="REQUESTED">{{ adminLabel('REQUESTED') }}</option></select></label></template>
          <label>시작일<input v-model="filters.from" type="date"></label><label>종료일<input v-model="filters.to" type="date"></label><button class="primary-button" type="submit">다시 조회</button>
        </fieldset>
      </form>
      <p v-if="staffError" role="alert">직원 필터 목록을 불러오지 못했습니다. 다시 조회해 주세요.</p><p class="muted">기간은 한국 시간 기준입니다. 최신 발생순으로 조회합니다.</p>
      <p v-if="mode==='audit'&&coverage==='SUCCESS_ONLY'" class="pending-note">로그인 성공은 Auth 감사 근거입니다. 로그인 실패 수집은 아직 연결되지 않았으며, 실패 기록이 없다고 판단할 수 없습니다.</p>
      <p v-if="mode==='audit'&&coverage==='PASSWORD_FAILURES'" class="pending-note" data-test="auth-coverage">로그인 성공은 서버의 인증 완료 감사, 실패는 Auth가 확인한 대상 계정의 비밀번호 불일치만 조회합니다. 실패 행위자는 미확인입니다. 미등록 계정·선행 차단·속도 제한·네트워크 실패·수집 오류는 이 목록에 포함되지 않습니다. 현재 연속 수집 여부는 이 조회로 확인되지 않으며, 빈 목록을 전체 실패 0건으로 판단할 수 없습니다. 마지막 수집: {{ lastFailureCollectedAt?formatDateTime(lastFailureCollectedAt):'미확인' }}. {{ fresh?'':'조회가 최신인지 확인이 필요합니다.' }}</p>
      <p v-if="busy" role="status">처리 중입니다.</p>
      <p v-if="fresh&&!(mode==='records'?records:audits).length">조건에 맞는 기록이 없습니다.</p>
      <div v-if="mode==='records'&&records.length" class="table-scroll"><table class="data-table"><thead><tr><th>환자·회차·유형</th><th>담당자·상태·결론</th><th>상담일·최근 수정</th><th>삭제 정보</th><th>행동</th></tr></thead><tbody><tr v-for="r in records" :key="r.id"><td>{{ r.patientName }} · {{ r.sequence }}회<small>{{ r.concernTypes.map(adminLabel).join(' · ') }}</small></td><td>{{ r.practitionerName }}<small>{{ adminLabel(r.status) }} · {{ r.finalDecision?adminLabel(r.finalDecision):'미확정' }}</small></td><td>{{ formatDateTime(r.createdAt) }}<small>{{ formatDateTime(r.updatedAt) }}</small></td><td>{{ r.deletedAt?'삭제됨':'일반' }}<template v-if="r.deletedAt"><small>{{ r.deletedByName }} · {{ formatDateTime(r.deletedAt) }}</small>{{ r.deletionReason }}</template></td><td class="row-actions"><RouterLink v-if="!r.deletedAt&&fresh" :to="`/consultations/${r.id}/intake`">상담 열기</RouterLink><button :disabled="busy||!fresh" @click="openHistory(r.id)">개정 이력</button><button v-if="!r.deletedAt" data-test="delete-open" :disabled="busy||!fresh||pending.length>0" @click="openDelete(r)">삭제 확인</button></td></tr></tbody></table></div>
      <div v-if="mode==='audit'&&audits.length" class="table-scroll"><table class="data-table"><thead><tr><th>발생시각</th><th>행위자</th><th>행위·대상</th><th>결과</th><th>상세</th></tr></thead><tbody><tr v-for="a in audits" :key="`${a.source}:${a.id}`"><td>{{ formatDateTime(a.occurredAt) }}<small v-if="a.archive" data-test="archive-origin">과거 합성 기록 · {{ a.archive.sourceSystem }} / {{ a.archive.stream }}</small><small v-else>{{ a.source }}</small></td><td>{{ adminLabel(a.actorType) }}<small>{{ a.actorName??'직원 행위자 없음' }}</small></td><td>{{ adminLabel(a.action) }}<small>{{ adminLabel(a.entityType) }}</small></td><td>{{ adminLabel(a.result) }}</td><td><button :disabled="busy||!fresh" @click="selectedAudit=a">상세</button></td></tr></tbody></table></div>
      <button v-if="next" class="secondary-button" :disabled="busy||!fresh||pending.length>0" @click="load(next)">다음 페이지</button>
      <section v-if="history" class="form-stack"><h3>{{ history.record.patientName }} {{ history.record.sequence }}회 · {{ history.record.deletedAt?'삭제된 상담의 보존 이력':'상담 개정 이력' }}</h3><p>기록은 조회 전용입니다. 원답·확인값·분석 작업·확정 개정을 구분합니다.</p><AdminHistoryView :items="history.items" /><button v-if="history.nextCursor" :disabled="busy" @click="openHistory(history.record.id,history.nextCursor)">다음 이력 페이지</button><button @click="history=null">이력 닫기</button></section>
      <UiDialog v-if="selectedAudit" title="감사 기록 상세" @close="selectedAudit=null"><p>{{ adminLabel(selectedAudit.action) }} · {{ adminLabel(selectedAudit.result) }} · {{ selectedAudit.source }}</p><section v-if="selectedAudit.archive" data-test="archive-detail"><p>과거 합성 기록 · 전체 원본 로그의 사본이 아닙니다. 최근 로그인에 반영하지 않습니다.</p><p>원본 {{ selectedAudit.archive.sourceSystem }} / {{ selectedAudit.archive.stream }} · {{ selectedAudit.archive.sourceInstance }}</p><p>원본 사건 {{ selectedAudit.archive.originalEventId }}</p><p>발생시각 {{ formatDateTime(selectedAudit.occurredAt) }} · 수입시각 {{ formatDateTime(selectedAudit.archive.importedAt) }}</p><p>당시 수집 범위: {{ selectedAudit.archive.coverage }} · 당시 확인된 기관 귀속</p></section><p v-if="selectedAudit.action==='LOGIN_FAILED'">Auth가 확인한 대상 계정이며 로그인 시도 행위자는 미확인입니다. 이 사건은 비밀번호 불일치이며 수집기 오류를 뜻하지 않습니다.</p><p>대상 {{ selectedAudit.entityId }} · 요청 {{ selectedAudit.requestId??'수집 없음' }}</p><dl><template v-for="s in selectedAudit.summary" :key="s.label"><dt>{{ adminLabel(s.label) }}</dt><dd>{{ adminLabel(s.value) }}</dd></template></dl><button v-if="selectedAudit.consultationId" @click="openAuditHistory(selectedAudit)">해당 원본·개정 확인</button><RouterLink v-else-if="selectedAudit.entityType==='APP_USER'" to="/admin/users">사용자 관리</RouterLink><RouterLink v-else-if="selectedAudit.entityType==='PATIENT'" :to="`/patients/${selectedAudit.entityId}`">환자 상세</RouterLink></UiDialog>
      <UiDialog v-if="selected" title="상담 삭제 확인" :busy="busy" @close="!busy&&!requests.pending[selected.id]&&(selected=null)"><p>{{ selected.patientName }} · {{ selected.sequence }}회 · {{ formatDateTime(selected.createdAt) }}</p><p>연결된 질문지·파일·분석·최종본은 일반 업무 화면에서 숨겨지고 원본과 개정은 보존됩니다. 논리삭제는 개인정보의 실제 파기나 백업 삭제가 아닙니다.</p><label>삭제 사유<textarea v-model="reason" maxlength="500" :disabled="busy||!!requests.pending[selected.id]" /></label><div v-if="requests.pending[selected.id]" class="action-bar"><button data-test="delete-recover" :disabled="busy" @click="remove(selected.id)">같은 요청으로 결과 확인</button><button :disabled="busy" @click="selected=null">닫고 나중에 확인</button></div><div class="action-bar"><button :disabled="busy||!!requests.pending[selected.id]" @click="selected=null">취소</button><button data-test="delete-submit" class="danger-button" :disabled="busy||!reason.trim()||!fresh||!!requests.pending[selected.id]" @click="remove()">상담 삭제</button></div></UiDialog>
    </template>
  </section>
</template>
