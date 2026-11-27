<script setup lang="ts">
import { computed,onUnmounted,reactive,ref,watch } from 'vue';
import { RouterLink,useRouter } from 'vue-router';
import { consultationStatusSchema,type AuditSearch,type AdminRecord,type AuditRecord,type RecordCursor,type AdminHistory,type AdminHistorySearch,type AdminUser,type DeleteConsultation } from '@outfoot/contracts';
import { searchAdminRecords,searchAuditRecords,getAdminHistory,deleteConsultation } from '../../services/adminRecords';
import { listAdminUsers } from '../../services/adminUsers';
import { ApiError } from '../../services/http';
import { useSessionStore } from '../../stores/session';
import { useAdminDeleteRequestsStore, type AdminDeleteTarget } from '../../stores/adminDeleteRequests';
import { formatDateTime } from '../patients/patientFormat';
import DataList from '../lists/DataList.vue';
import FilterBar from '../lists/FilterBar.vue';
import UiSidePanel from '../ui/UiSidePanel.vue';
import UiSelect from '../ui/UiSelect.vue';
import UiConfirmDialog from '../ui/UiConfirmDialog.vue';
import UiField from '../ui/UiField.vue';
import { adminLabel } from './adminLabels';
import AdminHistoryView from './AdminHistoryView.vue';
const props=defineProps<{mode:'records'|'audit'}>(),session=useSessionStore(),requests=useAdminDeleteRequestsStore(),router=useRouter();
const records=ref<AdminRecord[]>([]),audits=ref<AuditRecord[]>([]),history=ref<AdminHistory|null>(null),selectedAudit=ref<AuditRecord|null>(null),selected=ref<AdminRecord|null>(null);
const busy=ref(false),fresh=ref(false),error=ref(''),notice=ref(''),reason=ref(''),next=ref<AuditSearch['cursor']>(null),coverage=ref('');
const loading=ref(false),auditChip=ref('STAFF');
const staff=ref<AdminUser[]>([]),staffError=ref(false);
const allOption = { value: '', label: '전체' };
const staffOptions = computed(() => [
 allOption,
 ...staff.value.map((user) => ({ value: user.id, label: `${user.displayName} · ${adminLabel(user.status)}` })),
]);
const statusOptions = [
 allOption,
 ...consultationStatusSchema.options.map((value) => ({ value, label: adminLabel(value) })),
];
const resultOptions = [
 allOption,
 ...['SUCCEEDED', 'FAILED', 'OUTCOME_UNKNOWN', 'REQUESTED'].map((value) => ({ value, label: adminLabel(value) })),
];
const lastFailureCollectedAt=ref<string|null>(null);
async function loadStaff(g:number){try{const r=await listAdminUsers();if(valid(g)){staff.value=r.users;staffError.value=false;}}catch{if(valid(g)){staff.value=[];staffError.value=true;}}}
const filters=reactive({query:'',practitionerId:'',status:'',deletion:'ALL',from:'',to:'',nail:false,pain:false,actorId:'',actorType:'',action:'',entityType:'',result:''});
// 입력 중인 값은 명시적인 검색/필터 적용 때만 조회 조건으로 보냅니다.
const appliedFilters = ref({ ...filters });
let generation=0,disposed=false;
const allowed=computed(()=>session.status==='authenticated'&&session.isAdmin);
const pending=computed(()=>Object.values(requests.pending));
const filtersDisabled = computed(() => (busy.value && !loading.value) || pending.value.length > 0);
function valid(g:number){return !disposed&&generation===g&&allowed.value;}
async function fail(cause:unknown,g:number){if(!valid(g))return;fresh.value=false;
 error.value=cause instanceof ApiError&&cause.code==='VERSION_CONFLICT'?'다른 변경이 먼저 반영됐습니다. 다시 조회하고 대상과 사유를 확인해 주세요.':cause instanceof ApiError&&cause.code==='INVALID_STATE'?'이미 삭제되었거나 처리할 수 없는 상담입니다. 다시 조회해 주세요.':'기록을 조회하지 못했습니다. 최신 상태를 다시 확인해 주세요.';
 if(cause instanceof ApiError&&cause.code==='FORBIDDEN'){records.value=[];audits.value=[];history.value=null;selected.value=null;selectedAudit.value=null;requests.clearAll();await session.revalidate(0);if(!disposed)await router.replace('/403');}
}
function body(cursor: RecordCursor | null) {
 const values = appliedFilters.value;
 const dates = { ...(values.from ? { from: values.from } : {}), ...(values.to ? { to: values.to } : {}) };
 return props.mode === 'records'
  ? { ...dates, cursor, query: values.query, deletion: values.deletion,
      ...(values.practitionerId ? { practitionerId: values.practitionerId } : {}), ...(values.status ? { status: values.status } : {}),
      concernTypes: [...(values.nail ? ['NAIL'] : []), ...(values.pain ? ['PAIN_INSOLE'] : [])] }
  : { ...dates, cursor, ...Object.fromEntries(['actorId', 'actorType', 'action', 'entityType', 'result'].flatMap(key => {
      const value = values[key as keyof typeof values]; return value ? [[key, value]] : [];
    })) };
}
// 커서는 메모리에만 두고 검색 원문은 URL로 옮기지 않습니다. 다음/이전은 마지막 제출 조건을 재사용합니다.
type Page = { cursor: AuditSearch['cursor']; start: number };
const pages = ref<Page[]>([{ cursor: null, start: 1 }]), pageIndex = ref(0);
const count = computed(() => props.mode === 'records' ? records.value.length : audits.value.length);
const position = computed(() => `${pages.value[pageIndex.value].start}–${pages.value[pageIndex.value].start + count.value - 1}번째 기록`);
const auditRows = computed(() => audits.value.map(record => ({ id: `${record.source}:${record.id}`, record })));
let appliedBody: Record<string, unknown> = {};
let attempt = { cursor: null, start: 1, index: 0 } as Page & { index: number };
const recordChips = [{ value: 'ALL', label: '전체' }, { value: 'ACTIVE', label: '일반' }, { value: 'DELETED', label: '삭제됨' }];
const auditChips = [{ value: 'STAFF', label: '시술자·관리자 업무' }, { value: 'LOGIN_SUCCEEDED', label: '로그인 성공' }, { value: 'LOGIN_FAILED', label: '로그인 실패' }, { value: 'ACCOUNT', label: '계정 관리' }, { value: 'QUESTIONNAIRE_SUBMITTED', label: '질문지 제출' }, { value: 'ALL', label: '전체' }];
const moreCount = computed(() => {
 const values = appliedFilters.value;
 return [values.from, values.to, ...(props.mode === 'records' ? [values.practitionerId, values.status, values.nail, values.pain] : [values.actorId, values.result])].filter(Boolean).length;
});
function chooseChip(value: string): void {
 if (pending.value.length) return;
 if (props.mode === 'records') { filters.deletion = value; return; }
 auditChip.value = value;
 // API가 지원하는 단일 값 조건만 조합합니다. 이전 분류의 조건을 남기지 않습니다.
 filters.actorType = value === 'STAFF' || value === 'ACCOUNT' ? 'STAFF' : '';
 filters.entityType = value === 'ACCOUNT' ? 'APP_USER' : '';
 filters.action = ['LOGIN_SUCCEEDED', 'LOGIN_FAILED', 'QUESTIONNAIRE_SUBMITTED'].includes(value) ? value : '';
}
async function load(cursor: AuditSearch['cursor'] = null, index = 0, start = 1, preserve = false): Promise<void> {
 if ((busy.value && !loading.value) || !allowed.value) return;
 if (!preserve) { pages.value = [{ cursor: null, start: 1 }]; pageIndex.value = 0; }
 attempt = { cursor, index, start };
 const g = ++generation; busy.value = true; loading.value = true; fresh.value = false; error.value = ''; selected.value = null; selectedAudit.value = null; history.value = null; void loadStaff(g);
 try {
  if (props.mode === 'records') {
   const result = await searchAdminRecords({ ...appliedBody, cursor }); if (!valid(g)) return;
   records.value = result.records; next.value = result.nextCursor;
  } else {
   const result = await searchAuditRecords({ ...appliedBody, cursor }); if (!valid(g)) return;
   audits.value = result.records; next.value = result.nextCursor; coverage.value = result.authenticationCoverage; lastFailureCollectedAt.value = result.passwordFailureCollection?.lastCollectedAt ?? null;
  }
  pages.value = [...pages.value.slice(0, index), { cursor, start }]; pageIndex.value = index; fresh.value = true;
 } catch (e) { await fail(e, g); } finally { if (valid(g)) { busy.value = false; loading.value = false; } }
}
// 자동 조회는 대기 중에도 허용하고, 사용자 조작 진입점은 잠급니다.
function submit(source: 'search' | 'chip'): void {
 if (pending.value.length || (busy.value && !loading.value) || !allowed.value) return;
 appliedFilters.value = source === 'search' ? { ...filters } : {
  ...appliedFilters.value, deletion: filters.deletion, actorType: filters.actorType, action: filters.action, entityType: filters.entityType,
 };
 appliedBody = body(null);
 void load();
}
function nextPage(): void { if (!pending.value.length && next.value) void load(next.value, pageIndex.value + 1, pages.value[pageIndex.value].start + count.value, true); }
function previousPage(): void { if (pending.value.length) return; const index = pageIndex.value - 1; if (index >= 0) void load(pages.value[index].cursor, index, pages.value[index].start, true); }
function retry(): void { if (pending.value.length) return; void load(attempt.cursor, attempt.index, attempt.start, true); }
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
 let target:AdminDeleteTarget,request:DeleteConsultation;
 if(recoverId){const p=requests.pending[recoverId];if(!p)return;target=p.record;request=p.body;}else{if(!selected.value||!reason.value.trim()||!fresh.value)return;target=selected.value;request={idempotencyKey:crypto.randomUUID(),version:target.version,reason:reason.value.trim()};requests.set(target,request);}
 const g=generation;busy.value=true;error.value='';notice.value='';
 try{const result=await deleteConsultation(target.id,request);if(!valid(g))return;if(result.record.id!==target.id)throw new Error('target mismatch');requests.clear(target.id);selected.value=null;history.value=null;notice.value=`${target.patientName} ${target.sequence}회 상담을 논리삭제했습니다. 원본과 개정은 보존됩니다.`;busy.value=false;await load();}
 catch(e){if(!valid(g))return;if(e instanceof ApiError&&e.status>=400&&e.status<500){requests.clear(target.id);selected.value=null;}await fail(e,g);if(requests.pending[target.id])error.value='삭제 결과 확인 필요 · 같은 요청으로 다시 확인해 주세요.';}
 finally{if(valid(g))busy.value=false;}
}
watch(()=>[props.mode,session.status,session.userId,session.role,session.me?.organization.id],()=>{generation++;busy.value=false;loading.value=false;fresh.value=false;records.value=[];audits.value=[];history.value=null;selected.value=null;selectedAudit.value=null;error.value='';notice.value='';next.value=null;coverage.value='';lastFailureCollectedAt.value=null;staff.value=[];staffError.value=false;Object.assign(filters,{query:'',practitionerId:'',status:'',deletion:'ALL',from:'',to:'',nail:false,pain:false,actorId:'',actorType:'',action:'',entityType:'',result:''});pages.value=[{cursor:null,start:1}];pageIndex.value=0;auditChip.value='STAFF';if(props.mode==='audit')filters.actorType='STAFF';appliedFilters.value={...filters};appliedBody=body(null);attempt={cursor:null,start:1,index:0};if(!allowed.value)requests.clearAll();else void load();},{immediate:true,flush:'sync'});
onUnmounted(()=>{disposed=true;generation++;});
</script>
<template>
  <section class="surface-card form-stack">
    <h2>{{ mode === 'records' ? '전체 상담 기록' : '감사 기록 목록' }}</h2>
    <p v-if="!allowed">관리자 권한이 필요합니다.</p>
    <template v-else>
      <p v-if="error" role="alert">
        {{ error }}<span v-if="records.length || audits.length"> 아래는 마지막 조회 결과이며 최신 여부를 확인하지 못했습니다.</span>
        <button v-if="!pending.length" class="secondary-button" data-test="retry" :disabled="busy && !loading" @click="retry">다시 시도</button>
      </p>
      <p v-if="notice" role="status">{{ notice }}</p>
      <div v-for="p in pending" :key="p.record.id" class="pending-note"><strong>삭제 결과 확인 필요 · {{ p.record.patientName }} {{ p.record.sequence }}회</strong><button v-if="!selected" data-test="delete-recover" class="secondary-button" :disabled="busy" @click="remove(p.record.id)">같은 요청으로 결과 확인</button></div>
      <FilterBar
        v-model:query="filters.query" :chip="mode === 'records' ? filters.deletion : auditChip" :chips="mode === 'records' ? recordChips : auditChips"
        :show-search="mode === 'records'" label="고객 이름" help="고객 이름의 일부로 찾습니다." :max-length="80" :chip-legend="mode === 'records' ? '삭제 여부' : '기록 분류'"
        more-layout="inline" :more-count="moreCount" :disabled="filtersDisabled" @update:chip="chooseChip" @submit="submit"
      >
        <template #more>
          <template v-if="mode === 'records'">
            <UiSelect id="admin-record-practitioner" v-model="filters.practitionerId" label="담당자" :options="staffOptions" :disabled="filtersDisabled" />
            <UiSelect id="admin-record-status" v-model="filters.status" label="상담 상태" :options="statusOptions" :disabled="filtersDisabled" />
            <div role="group" aria-label="상담 유형"><label><input v-model="filters.nail" type="checkbox">발톱</label><label><input v-model="filters.pain" type="checkbox">통증·인솔</label></div>
          </template>
          <template v-else>
            <UiSelect id="admin-audit-actor" v-model="filters.actorId" label="행위자(시술자·관리자)" :options="staffOptions" :disabled="filtersDisabled" />
            <UiSelect id="admin-audit-result" v-model="filters.result" label="결과" :options="resultOptions" :disabled="filtersDisabled" />
          </template>
          <label>시작일<input v-model="filters.from" type="date"></label><label>종료일<input v-model="filters.to" type="date"></label>
          <button class="secondary-button" type="submit">필터 적용</button>
          <p class="field-help">기간은 한국 시간 기준입니다. 최신 발생순으로 조회합니다.</p>
        </template>
      </FilterBar>
      <p v-if="staffError" role="alert">담당자·행위자 목록을 불러오지 못했습니다. 다시 조회해 주세요.</p>
      <details v-if="mode === 'audit'" data-tech data-test="coverage">
        <summary>수집 범위 안내</summary>
        <p v-if="mode==='audit'&&coverage==='SUCCESS_ONLY'" class="pending-note">로그인 성공은 인증 서버의 감사 기록입니다. 로그인 실패 수집은 아직 연결되지 않았으며, 실패 기록이 없다고 판단할 수 없습니다.</p>
        <p v-if="mode==='audit'&&coverage==='PASSWORD_FAILURES'" class="pending-note" data-test="auth-coverage">로그인 성공은 서버의 인증 완료 감사, 실패는 인증 서버가 확인한 대상 계정의 비밀번호 불일치만 조회합니다. 실패 행위자는 미확인입니다. 미등록 계정·선행 차단·속도 제한·네트워크 실패·수집 오류는 이 목록에 포함되지 않습니다. 현재 연속 수집 여부는 이 조회로 확인되지 않으며, 빈 목록을 전체 실패 0건으로 판단할 수 없습니다. 마지막 수집: {{ lastFailureCollectedAt?formatDateTime(lastFailureCollectedAt):'미확인' }}. {{ fresh?'':'조회가 최신인지 확인이 필요합니다.' }}</p>
      </details>
      <p v-if="busy" role="status">처리 중입니다.</p>
      <p v-if="fresh && !count">조건에 맞는 기록이 없습니다.</p>
      <DataList
        v-if="mode === 'records' && records.length" :rows="records" :cards="false" label="상담 기록"
        :columns="[{ key: 'patient', label: '고객·회차·유형' }, { key: 'status', label: '담당자·상태·결론' }, { key: 'date', label: '상담일·최근 수정' }, { key: 'deletion', label: '삭제 정보' }, { key: 'actions', label: '행동' }]"
      >
        <template #primary="{ row: r }">{{ r.patientName }} · {{ r.sequence }}회<small>{{ r.concernTypes.map(adminLabel).join(' · ') }}</small></template>
        <template #cell-status="{ row: r }">{{ r.practitionerName }}<small>{{ adminLabel(r.status) }} · {{ r.finalDecision ? adminLabel(r.finalDecision) : '미확정' }}</small></template>
        <template #cell-date="{ row: r }">{{ formatDateTime(r.createdAt) }}<small>{{ formatDateTime(r.updatedAt) }}</small></template>
        <template #cell-deletion="{ row: r }">{{ r.deletedAt ? '삭제됨' : '일반' }}<template v-if="r.deletedAt"><small>{{ r.deletedByName }} · {{ formatDateTime(r.deletedAt) }}</small>{{ r.deletionReason }}</template></template>
        <template #cell-actions="{ row: r }">
          <div class="record-actions">
            <RouterLink v-if="!r.deletedAt && fresh" class="text-link" :to="`/consultations/${r.id}/intake`">상담 열기</RouterLink>
            <details data-test="row-menu">
              <summary :aria-label="`${r.patientName} ${r.sequence}회 상담 행동`">⋯</summary>
              <div class="record-menu"><button class="secondary-button" :disabled="busy || !fresh" @click="openHistory(r.id)">개정 이력</button><button v-if="!r.deletedAt" class="danger-button" data-test="delete-open" :disabled="busy || !fresh || pending.length > 0" @click="openDelete(r)">상담 삭제…</button></div>
            </details>
          </div>
        </template>
      </DataList>
      <DataList
        v-if="mode === 'audit' && auditRows.length" :rows="auditRows" :cards="false" label="감사 기록"
        :columns="[{ key: 'date', label: '발생시각' }, { key: 'actor', label: '행위자' }, { key: 'action', label: '행위·대상' }, { key: 'result', label: '결과' }, { key: 'detail', label: '상세' }]"
      >
        <template #primary="{ row: { record: a } }">{{ formatDateTime(a.occurredAt) }}<small v-if="a.archive" data-test="archive-origin">과거 합성 기록 · {{ a.archive.sourceSystem }} / {{ a.archive.stream }}</small><small v-else>{{ a.source }}</small></template>
        <template #cell-actor="{ row: { record: a } }">{{ adminLabel(a.actorType) }}<small>{{ a.actorName ?? '행위자 이름 없음' }}</small></template>
        <template #cell-action="{ row: { record: a } }">{{ adminLabel(a.action) }}<small>{{ adminLabel(a.entityType) }}</small></template>
        <template #cell-result="{ row: { record: a } }">{{ adminLabel(a.result) }}</template>
        <template #cell-detail="{ row: { record: a } }"><button class="secondary-button" :disabled="busy || !fresh" @click="selectedAudit = a">상세</button></template>
      </DataList>
      <nav v-if="fresh && (count || pageIndex > 0)" class="record-pagination" aria-label="기록 페이지">
        <span v-if="count" data-test="position">{{ position }}</span>
        <button v-if="pageIndex > 0" class="secondary-button" data-test="previous" :disabled="busy || pending.length > 0" @click="previousPage">이전</button>
        <button v-if="next" class="secondary-button" data-test="next" :disabled="busy || pending.length > 0" @click="nextPage">다음</button>
      </nav>
      <UiSidePanel v-if="history" :open="true" title="상담 개정 이력" @update:open="history = null">
        <h3>{{ history.record.patientName }} {{ history.record.sequence }}회 · {{ history.record.deletedAt ? '삭제된 상담의 보존 이력' : '상담 개정 이력' }}</h3>
        <p>기록은 조회 전용입니다. 원답·확인값·분석 작업·확정 개정을 구분합니다.</p><AdminHistoryView :items="history.items" />
        <button v-if="history.nextCursor" class="secondary-button" :disabled="busy" @click="openHistory(history.record.id, history.nextCursor)">다음 이력 페이지</button>
      </UiSidePanel>
      <UiSidePanel v-if="selectedAudit" :open="true" title="감사 기록 상세" @update:open="selectedAudit=null"><p>{{ adminLabel(selectedAudit.action) }} · {{ adminLabel(selectedAudit.result) }} · {{ selectedAudit.source }}</p><section v-if="selectedAudit.archive" data-test="archive-detail"><p>과거 합성 기록 · 전체 원본 로그의 사본이 아닙니다. 최근 로그인에 반영하지 않습니다.</p><p>원본 {{ selectedAudit.archive.sourceSystem }} / {{ selectedAudit.archive.stream }} · {{ selectedAudit.archive.sourceInstance }}</p><p>원본 사건 {{ selectedAudit.archive.originalEventId }}</p><p>발생시각 {{ formatDateTime(selectedAudit.occurredAt) }} · 수입시각 {{ formatDateTime(selectedAudit.archive.importedAt) }}</p><p>당시 수집 범위: {{ selectedAudit.archive.coverage }} · 당시 확인된 기관 귀속</p></section><p v-if="selectedAudit.action==='LOGIN_FAILED'">인증 서버가 확인한 대상 계정이며 로그인 시도 행위자는 미확인입니다. 이 사건은 비밀번호 불일치이며 수집기 오류를 뜻하지 않습니다.</p><p>대상 {{ selectedAudit.entityId }} · 요청 {{ selectedAudit.requestId??'수집 없음' }}</p><dl><template v-for="s in selectedAudit.summary" :key="s.label"><dt>{{ adminLabel(s.label) }}</dt><dd>{{ adminLabel(s.value) }}</dd></template></dl><button v-if="selectedAudit.consultationId" class="secondary-button" @click="openAuditHistory(selectedAudit)">해당 원본·개정 확인</button><RouterLink v-else-if="selectedAudit.entityType==='APP_USER'" to="/admin/users">사용자 관리</RouterLink><RouterLink v-else-if="selectedAudit.entityType==='PATIENT'" :to="`/patients/${selectedAudit.entityId}/edit`">고객 정보 수정</RouterLink></UiSidePanel>
      <UiConfirmDialog
        v-if="selected" title="상담 삭제 확인" confirm-label="상담 삭제" :busy="busy" :cancel-disabled="!!requests.pending[selected.id]"
        :confirm-disabled="!reason.trim() || !fresh || !!requests.pending[selected.id]" :target="[{ label: '고객', value: selected.patientName }, { label: '회차', value: `${selected.sequence}회` }, { label: '상담일', value: formatDateTime(selected.createdAt) }]"
        @cancel="!busy && !requests.pending[selected.id] && (selected = null)" @confirm="remove()"
      >
        <p>연결된 질문지·파일·분석·최종본은 일반 업무 화면에서 숨겨지고 원본과 개정은 보존됩니다. 논리삭제는 개인정보의 실제 파기나 백업 삭제가 아닙니다.</p>
        <UiField id="admin-delete-reason" label="삭제 사유" required><template #default="field"><textarea :id="field.id" v-model="reason" required maxlength="500" :disabled="busy || !!requests.pending[selected.id]" /></template></UiField>
        <p v-if="error" role="alert">{{ error }}</p>
        <div v-if="requests.pending[selected.id]" class="action-bar"><button class="secondary-button" data-test="delete-recover" :disabled="busy" @click="remove(selected.id)">같은 요청으로 결과 확인</button><button class="secondary-button" :disabled="busy" @click="selected = null">닫고 나중에 확인</button></div>
      </UiConfirmDialog>
    </template>
  </section>
</template>
<style scoped>
.record-actions { display: grid; gap: 8px; min-width: 110px; }
.record-actions summary { cursor: pointer; min-height: 44px; min-width: 44px; list-style: none; font-size: 24px; }
.record-menu { display: grid; gap: 8px; }
.record-pagination { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
</style>
