<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { displayNameMaxLength, loginIdSchema, normalizeLoginId, type AdminUser, type AdminUserCredentialResponse, type AuthSyncResult, type StaffRole } from "@outfoot/contracts";
import DataList from "../lists/DataList.vue";
import FilterBar from "../lists/FilterBar.vue";
import UiSidePanel from "../ui/UiSidePanel.vue";
import AssignedConsultations from "./AssignedConsultations.vue";
import UiDialog from "../ui/UiDialog.vue";
import UiNotice from "../ui/UiNotice.vue";
import UiSelect from "../ui/UiSelect.vue";
import UiStatusBadge from "../ui/UiStatusBadge.vue";
import TemporaryPasswordDialog from "./TemporaryPasswordDialog.vue";
import {
  cancelAdminUserProvisioning, completeAdminUserProvisioning, createAdminUser, listAdminUsers, resetAdminUserPassword, updateAdminUser,
} from "../../services/adminUsers";
import { isNodeWeb } from "../../services/config";
import { ApiError } from "../../services/http";
import { listRecentLogins } from "../../services/adminRecords";
import { formatDateTime } from "../patients/patientFormat";
import { ADMIN_REVALIDATE_MAX_AGE_MS, useSessionStore } from "../../stores/session";

// 사용자 관리(T03 후속, 실제 API 연결). 현재 사용자·기관·관리자 여부는 세션의 /me와 서버 응답으로만 판단하고,
// 권한은 서버가 요청마다 업무 DB로 다시 확인합니다. 이 화면은 기관 ID·역할 근거를 보내지 않습니다.
// 임시 비밀번호는 전달 대화상자(credential)에만 두고 닫으면 지웁니다. 목록·URL·브라우저 저장소에 넣지 않습니다.

type Tone = "info" | "success" | "warning" | "danger";
type Message = { tone: Tone; title: string; body: string };
type Confirming = "deactivate" | "reactivate" | "role" | "reset" | "resume" | "cancel" | null;

const session = useSessionStore();
const nodeMode = isNodeWeb();
const router = useRouter();
const route = useRoute();
const users = ref<AdminUser[]>([]);
const recentLogins = ref<Record<string,string|null>>({});
const recentLoginError = ref(false);
const loadState = ref<"loading" | "ready" | "error">("loading");
const refreshing = ref(false);
const loadError = ref("");
const query = ref("");
const filter = ref("ALL");
const selectedId = ref<string | null>(null);
const confirming = ref<Confirming>(null);
const confirmationBack = ref<HTMLButtonElement | null>(null);
const statusAction = ref<HTMLButtonElement | null>(null);
const roleAction = ref<HTMLButtonElement | null>(null);
const resetAction = ref<HTMLButtonElement | null>(null);
const cancelAction = ref<HTMLButtonElement | null>(null);
/** 인라인 확인으로 버튼이 교체돼도 초점이 body로 빠지지 않게 합니다. 업무 요청은 보내지 않습니다. */
async function beginConfirmation(kind: Exclude<Confirming, null>): Promise<void> {
  const userId = selectedId.value;
  confirming.value = kind;
  await nextTick();
  if (selectedId.value === userId && confirming.value === kind) confirmationBack.value?.focus();
}
async function cancelConfirmation(): Promise<void> {
  const kind = confirming.value, userId = selectedId.value;
  confirming.value = null;
  await nextTick();
  if (selectedId.value !== userId || confirming.value !== null) return;
  const target = kind === "deactivate" || kind === "reactivate" ? statusAction.value
    : kind === "role" ? roleAction.value : kind === "reset" ? resetAction.value : kind === "cancel" ? cancelAction.value : null;
  target?.focus();
}
const roleDraft = ref<StaffRole>("PRACTITIONER");
const busy = ref(false);
type TargetRef = Pick<AdminUser, "id" | "displayName" | "loginId">;
/** 계정 관리 창 안내. 작업 대상 ID에 묶어 그 계정의 창이 열려 있을 때만 보여 줍니다(늦은 결과가 다른 계정 창에 섞이지 않게). */
const dialogMessage = ref<{ userId: string; message: Message } | null>(null);
/** 페이지 안내: 대상 창이 닫혔거나 다른 계정 창이 열린 뒤 도착한 작업 결과(대상 이름 포함), 생성 취소 등. 목록 조회 오류와 따로 둡니다. */
const pageMessage = ref<Message | null>(null);
/** 목록 조회 오류 안내. 다음 조회에 성공하면 지웁니다(작업 결과 안내는 건드리지 않음). */
const listNotice = ref<Message | null>(null);
const credential = ref<(AdminUserCredentialResponse & { reason: "CREATED" | "RESET" | "RESUMED" }) | null>(null);
const createOpen = ref(false);
const form = reactive({ displayName: "", loginId: "", role: "PRACTITIONER" as StaffRole });
const formErrors = ref<Record<string, string>>({});
const createError = ref<Message | null>(null);
/** 현재 상태를 확인하지 못한 사용자(FAILED 뒤 재조회 실패). 목록의 값은 마지막으로 불러온 것이라 지금과 다를 수 있습니다. 재조회에 성공하면 풀립니다. */
const uncertainIds = ref<ReadonlySet<string>>(new Set());
let loadSequence = 0;
let disposed = false;

const roleLabel = (role: StaffRole) => role === "ADMIN" ? "관리자" : "시술자";
const roleOptions = (["PRACTITIONER", "ADMIN"] as const).map((value) => ({ value, label: roleLabel(value) }));
const statusLabel = { ACTIVE: "사용 중", INACTIVE: "사용 중지", PENDING: "생성 미완료" } as const;
const statusTone = { ACTIVE: "success", INACTIVE: "neutral", PENDING: "warning" } as const;
const dateFormat = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Seoul" });
const formatDate = (iso: string) => dateFormat.format(new Date(iso));
const isSelf = (user: AdminUser) => user.id === session.me?.user.id;
const needsAttention = (user: AdminUser) => user.status === "PENDING" || user.authSyncRequired;

const visibleUsers = computed(() => users.value.filter((user) => {
  const text = query.value.trim().toLowerCase();
  const matchesText = text === "" || `${user.displayName} ${user.loginId}`.toLowerCase().includes(text);
  const matchesFilter = filter.value === "ALL"
    || (filter.value === "INACTIVE" ? user.status === "INACTIVE"
      : filter.value === "ATTENTION" ? needsAttention(user)
        : user.status === "ACTIVE");
  return matchesText && matchesFilter;
}));
const selected = computed(() => users.value.find((user) => user.id === selectedId.value) ?? null);
const shownDialogMessage = computed(() => (dialogMessage.value && selected.value && dialogMessage.value.userId === selected.value.id ? dialogMessage.value.message : null));
const normalizedLoginId = computed(() => normalizeLoginId(form.loginId));

watch(selectedId, (next) => {
  confirming.value = null;
  if(next!==null)credential.value = null;
  dialogMessage.value = null;
  if (selected.value) roleDraft.value = selected.value.role;
});

function upsert(user: AdminUser): void {
  const index = users.value.findIndex((item) => item.id === user.id);
  if (index === -1) users.value = [...users.value, user];
  else users.value = users.value.map((item) => item.id === user.id ? user : item);
}

/** 목록을 다시 읽습니다. 이번 요청의 결과로 목록을 바꿨으면 true, 실패·나중 요청에 밀림·화면 종료면 false입니다. */
async function load(): Promise<boolean> {
  const sequence = ++loadSequence;
  if (loadState.value === "ready") refreshing.value = true;
  else loadState.value = "loading";
  try {
    const result = await listAdminUsers();
    if (disposed || sequence !== loadSequence) return false;
    users.value = result.users;
    recentLogins.value={}; recentLoginError.value=false;
    void listRecentLogins().then(result=>{if(!disposed&&sequence===loadSequence&&session.isAdmin)recentLogins.value=Object.fromEntries(result.users.map(u=>[u.id,u.lastLoginAt]));}).catch(()=>{if(!disposed&&sequence===loadSequence)recentLoginError.value=true;});
    uncertainIds.value = new Set();
    listNotice.value = null;
    loadState.value = "ready";
    return true;
  } catch (error) {
    if (disposed || sequence !== loadSequence) return false;
    if (await handleAccessError(error)) return false;
    loadError.value = errorText(error);
    if (loadState.value !== "ready") loadState.value = "error";
    else listNotice.value = { tone: "danger", title: "목록을 새로 고치지 못했습니다", body: `${loadError.value} 아래 목록은 마지막으로 불러온 내용입니다.` };
    return false;
  } finally {
    if (sequence === loadSequence) refreshing.value = false;
  }
}

/** 권한·세션 오류: 관리자 권한이 없어졌으면 다시 확인 뒤 권한 없음 화면으로, 인증 무효·사용 중지는 세션 스토어가 로그인 화면으로 보냅니다. */
async function handleAccessError(error: unknown): Promise<boolean> {
  if (!(error instanceof ApiError)) return false;
  if (error.code === "FORBIDDEN") {
    await session.revalidate(ADMIN_REVALIDATE_MAX_AGE_MS);
    if (!disposed) await router.replace({ name: "forbidden" });
    return true;
  }
  return error.code === "AUTH_INVALID" || error.code === "ACCOUNT_DISABLED";
}

function errorText(error: unknown): string {
  if (!(error instanceof ApiError)) return "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";
  if (error.code === "NETWORK_ERROR") return "서버 응답을 받지 못했습니다. 처리됐는지 알 수 없으니 목록을 새로 고쳐 결과를 확인한 뒤 다시 시도해 주세요.";
  if (error.code === "INVALID_RESPONSE") return "서버 응답 형식이 올바르지 않습니다. 목록을 새로 고쳐 결과를 확인해 주세요.";
  return error.message;
}

function showCredential(result: AdminUserCredentialResponse, reason: "CREATED" | "RESET" | "RESUMED"): void {
  if(disposed || !session.isAdmin)return;
  if(reason!=="CREATED"&&selectedId.value!==result.user.id){notify(result.user,{tone:"warning",title:"요청 처리가 완료되었습니다",body:"대상이 바뀌어 임시 비밀번호를 표시하지 않았습니다. 필요한 경우 해당 계정을 다시 확인해 명시적으로 초기화해 주세요."});return;}
  if(result.temporaryPassword===null){notify(result.user,{tone:"info",title:"이미 완료된 요청입니다",body:"비밀번호를 다시 변경하지 않았습니다. 임시 비밀번호는 저장하지 않아 재전달할 수 없습니다. 필요한 경우 새 초기화를 명시적으로 요청해 주세요."});void load();return;}
  upsert(result.user);
  selectedId.value = null;
  credential.value = { ...result, reason };
}

function closeCredential(): void {
  credential.value = null;
}

function openCreate(): void {
  form.displayName = "";
  form.loginId = "";
  form.role = "PRACTITIONER";
  formErrors.value = {};
  createError.value = null;
  createOpen.value = true;
}

async function submitCreate(): Promise<void> {
  if (busy.value) return;
  const errors: Record<string, string> = {};
  const name = form.displayName.trim();
  if (name.length === 0 || name.length > displayNameMaxLength) errors.displayName = `이름을 1~${displayNameMaxLength}자로 입력해 주세요.`;
  if (!loginIdSchema.safeParse(normalizedLoginId.value).success) errors.loginId = "로그인 아이디는 3~32자 영문 소문자·숫자이며, 사이에 마침표(.)·밑줄(_)·하이픈(-)을 하나씩 쓸 수 있습니다.";
  formErrors.value = errors;
  createError.value = null;
  if (Object.keys(errors).length > 0) return;
  busy.value = true;
  try {
    const result = await createAdminUser({ loginId: form.loginId, displayName: name, role: form.role });
    if(disposed || !session.isAdmin)return;
    createOpen.value = false;
    showCredential(result, "CREATED");
  } catch (error) {
    if (await handleAccessError(error)) return;
    if (error instanceof ApiError && error.code === "VALIDATION_ERROR") {
      formErrors.value = { ...error.fieldErrors };
      if (error.fieldErrors._unknown || error.fieldErrors._body) createError.value = { tone: "danger", title: "입력값을 확인해 주세요", body: error.fieldErrors._unknown ?? error.fieldErrors._body ?? "" };
    } else if (error instanceof ApiError && error.code === "LOGIN_ID_TAKEN") {
      formErrors.value = { loginId: error.message };
    } else {
      const lost = error instanceof ApiError && (error.code === "NETWORK_ERROR" || error.code === "INVALID_RESPONSE");
      createError.value = {
        tone: error instanceof ApiError && error.code === "ACCOUNT_PROVISIONING_INCOMPLETE" ? "warning" : "danger",
        title: lost ? "등록 결과를 확인하지 못했습니다" : "사용자를 등록하지 못했습니다",
        body: lost ? "목록을 새로 고쳤습니다. 같은 아이디가 목록에 있으면 계정은 만들어졌지만 임시 비밀번호가 전달되지 않았으니 '비밀번호 초기화'로 새로 발급해 주세요." : errorText(error),
      };
    }
    void load();
  } finally {
    busy.value = false;
  }
}

const targetName = (target: TargetRef) => `${target.displayName}(${target.loginId})`;

/**
 * 비동기 작업 결과를 그 작업의 대상에 알립니다. 결과가 도착했을 때 대상 계정의 창이 열려 있으면 창에, 닫혔거나 다른 계정 창이 열려 있으면
 * 대상 이름을 붙여 페이지에 표시합니다. 화면을 떠났으면 버립니다.
 */
function notify(target: TargetRef, message: Message): void {
  if (disposed) return;
  if (selected.value?.id === target.id) dialogMessage.value = { userId: target.id, message };
  else pageMessage.value = { ...message, title: `${targetName(target)} 계정: ${message.title}` };
}

/** 계정 작업 공통 처리: 두 번 누름을 막고, 충돌·상태 오류·결과 불명이면 목록을 다시 불러옵니다. 오류 안내도 작업 대상에 묶습니다. */
async function run(target: TargetRef, action: () => Promise<void>): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  dialogMessage.value = null;
  try {
    await action();
  } catch (error) {
    if (await handleAccessError(error)) return;
    const code = error instanceof ApiError ? error.code : null;
    notify(target, code === "VERSION_CONFLICT"
      ? { tone: "warning", title: "다른 변경이 먼저 반영되었습니다", body: "최신 내용으로 다시 불러왔습니다. 확인한 뒤 필요하면 다시 시도해 주세요." }
      : { tone: code === "ACCOUNT_PROVISIONING_INCOMPLETE" ? "warning" : "danger", title: "처리하지 못했습니다", body: errorText(error) });
    await load();
  } finally {
    busy.value = false;
    confirming.value = null;
  }
}

/** 인증 서버 동기화 결과를 응답의 현재 상태 기준으로 설명합니다(요청값 기준이 아님). */
function syncSentence(current: "ACTIVE" | "INACTIVE", authSync: AuthSyncResult): string {
  if (authSync === "NOT_REQUIRED") return "로그인 차단은 이미 지금 상태에 맞춰져 있습니다.";
  return current === "INACTIVE" ? "로그인 차단은 지금 상태(사용 중지)에 맞춰 적용했습니다(새 로그인·로그인 유지 차단)." : "로그인 차단은 지금 상태(사용 중)에 맞춰 해제했습니다.";
}

const businessSentence = (status: "ACTIVE" | "INACTIVE") => status === "INACTIVE" ? "업무 기능 사용은 막혀 있습니다(업무 DB 상태 기준)." : "업무 기능은 쓸 수 있습니다(업무 DB 상태 기준).";

/** 재조회한 현재 값 기준의 인증 서버 동기화 설명. authSyncRequired가 false면 그사이 다른 요청이 지금 상태에 맞춘 것입니다. */
function pendingSyncSentence(user: AdminUser): string {
  if (!user.authSyncRequired) return "이 요청의 인증 서버 반영은 확인하지 못했지만, 그사이 다른 요청이 지금 상태에 맞춰 로그인 차단을 처리했습니다.";
  return user.status === "INACTIVE"
    ? "인증 서버의 새 로그인·로그인 유지(토큰 갱신) 차단이 적용됐는지는 확인하지 못했습니다(적용됐을 수도, 아닐 수도 있습니다). '로그인 차단 다시 맞추기'를 눌러 맞춰 주세요."
    : "인증 서버 차단 해제가 적용됐는지는 확인하지 못했습니다(이미 해제돼 로그인할 수 있을 수도, 아직 막혀 있을 수도 있습니다). '로그인 차단 다시 맞추기'를 눌러 맞춰 주세요.";
}

/**
 * authSync=FAILED 뒤 안내. FAILED 응답의 user는 서버가 이 요청에서 저장한 값이라(동기화 실패 때 최신 상태를 다시 읽지 않음)
 * 그사이 다른 관리자의 변경이 있었다면 과거 값입니다. 그래서 응답 값은 쓰지 않고 목록을 다시 읽어 그 결과로 안내합니다.
 * 다시 읽지 못하면 현재 업무 상태와 인증 서버 반영 여부를 모두 모른다고 안내하고, 목록의 값은 마지막으로 불러온 것임을 표시합니다.
 */
async function explainFailedSync(target: TargetRef, requested: "ACTIVE" | "INACTIVE", changed: boolean): Promise<void> {
  const reloaded = await load();
  if (disposed) return;
  const latest = reloaded ? users.value.find((item) => item.id === target.id) : undefined;
  const requestedPart = `요청한 '${statusLabel[requested]}'${changed ? "는 업무 DB에 저장됐지만" : "는 이미 그 상태였지만"}`;
  if (reloaded && !latest) {
    // 조회는 성공했지만 대상이 목록에 없음: 조회 실패와 구분하고, 과거 응답 값을 되살리거나 삭제·차단 완료로 단정하지 않습니다.
    if (selectedId.value === target.id) selectedId.value = null;
    pageMessage.value = {
      tone: "warning",
      title: `${targetName(target)} 계정을 목록에서 확인하지 못했습니다`,
      body: `${requestedPart}, 다시 불러온 목록에 이 계정이 없습니다. 목록에 없다는 것만으로 삭제나 로그인 차단이 끝났다고 볼 수 없으며, 현재 업무 상태와 로그인 차단 반영 여부를 확인하지 못했습니다. `
        + "목록을 다시 새로 고쳐도 보이지 않으면 운영 담당자에게 확인을 요청해 주세요.",
    };
    return;
  }
  if (!latest || latest.status === "PENDING") {
    // 다시 읽지 못함(실패·나중 요청에 밀림): 목록 값은 마지막으로 불러온 것이라 "상태 확인 필요"로 표시하고(목록 오류 안내는 load가 함), 현재 상태를 단정하지 않습니다.
    uncertainIds.value = new Set([...uncertainIds.value, target.id]);
    notify(target, {
      tone: "warning",
      title: "현재 업무 상태와 로그인 차단 반영 여부를 확인하지 못했습니다",
      body: `${requestedPart}, 그 뒤 다른 변경이 있었는지와 인증 서버 반영 여부를 확인하지 못했습니다. 목록도 다시 불러오지 못했으니 '목록 새로 고침'으로 현재 상태를 확인한 다음 필요하면 '로그인 차단 다시 맞추기'를 눌러 주세요.`,
    });
    return;
  }
  if (latest.status !== requested) {
    notify(target, {
      tone: "warning",
      title: `다른 변경이 반영되어 지금은 '${statusLabel[latest.status]}' 상태입니다`,
      body: `요청한 '${statusLabel[requested]}'${changed ? "는 저장됐지만 그 뒤" : "와 달리"} 다른 관리자의 변경이 반영됐습니다. ${businessSentence(latest.status)} ${pendingSyncSentence(latest)}`,
    });
    return;
  }
  if (!latest.authSyncRequired) {
    notify(target, { tone: "info", title: `지금 상태는 '${statusLabel[latest.status]}'이고 로그인 차단도 맞춰져 있습니다`, body: `${businessSentence(latest.status)} ${pendingSyncSentence(latest)}` });
    return;
  }
  notify(target, requested === "INACTIVE"
    ? { tone: "warning", title: "사용 중지 상태는 저장돼 있지만 로그인 차단이 적용됐는지 확인하지 못했습니다", body: "업무 기능 사용은 이미 막혔습니다(업무 DB 상태 기준). 인증 서버의 새 로그인·로그인 유지(토큰 갱신) 차단은 적용됐을 수도, 아직 아닐 수도 있습니다. '로그인 차단 다시 맞추기'를 눌러 맞춰 주세요." }
    : { tone: "warning", title: "사용 중 상태는 저장돼 있지만 로그인 차단 해제가 적용됐는지 확인하지 못했습니다", body: "업무 기능은 다시 쓸 수 있습니다. 인증 서버 차단이 이미 해제되어 로그인할 수 있을 수도, 아직 로그인이 막혀 있을 수도 있습니다. '로그인 차단 다시 맞추기'를 눌러 맞춰 주세요." });
}

/**
 * 사용 중지·다시 사용·로그인 차단 다시 맞추기. 안내는 요청한 값이 아니라 서버의 현재 상태로 정합니다.
 * - APPLIED·NOT_REQUIRED: 응답 user는 서버가 동기화 때 잠그고 읽은 현재 상태입니다. 그사이 다른 관리자가 바꿨다면 요청값과 다를 수 있습니다.
 * - FAILED: 인증 서버 반영 여부를 확인하지 못했고(요청 전 실패일 수도, 적용 뒤 응답 유실일 수도 있음) 응답 user는 과거 값일 수 있어
 *   목록을 다시 읽어 안내합니다(explainFailedSync). 업무 기능 사용 여부는 업무 DB 상태가 정하고, 로그인 차단은 "다시 맞추기"로 맞춥니다.
 */
function changeStatus(user: AdminUser, status: "ACTIVE" | "INACTIVE"): Promise<void> {
  return run(user, async () => {
    const result = await updateAdminUser(user.id, { version: user.version, status });
    if(result.replayed){await load();notify(user,{tone:"info",title:"이미 완료된 상태 변경입니다",body:"이전 요청을 재확인했습니다. 현재 상태는 다시 불러온 목록을 확인해 주세요."});return;}
    if (result.authSync === "FAILED") {
      await explainFailedSync(user, status, result.changed);
      return;
    }
    upsert(result.user);
    const current = result.user.status === "INACTIVE" ? "INACTIVE" : "ACTIVE";
    if (current !== status) {
      notify(user, { tone: "warning", title: `다른 변경이 반영되어 지금은 '${statusLabel[current]}' 상태입니다`, body: `요청한 '${statusLabel[status]}'와 다릅니다. 다른 관리자의 변경이 함께 처리되었으니 목록에서 확인해 주세요. ${syncSentence(current, result.authSync)}` });
      await load();
      return;
    }
    if (!result.changed) {
      notify(user, result.authSync === "APPLIED"
        ? { tone: "success", title: "로그인 차단 상태를 다시 맞췄습니다", body: current === "INACTIVE" ? "지금 상태(사용 중지)에 맞춰 새 로그인·로그인 유지(토큰 갱신)를 차단했습니다." : "지금 상태(사용 중)에 맞춰 로그인 차단을 해제했습니다." }
        : { tone: "info", title: current === "INACTIVE" ? "이미 사용 중지된 계정입니다" : "이미 사용 중인 계정입니다", body: "바뀐 내용이 없습니다." });
    } else {
      notify(user, current === "INACTIVE"
        ? { tone: "success", title: "계정을 사용 중지했습니다", body: "업무 화면 사용, 새 로그인, 로그인 유지(토큰 갱신)가 모두 막혔습니다." }
        : { tone: "success", title: "계정을 다시 사용하도록 바꿨습니다", body: nodeMode ? "기존 아이디·비밀번호로 새 로그인해야 합니다. 사용 중지 전 세션은 복원되지 않습니다." : "기존 아이디·비밀번호로 로그인할 수 있습니다. 사용 중지 전의 로그인 세션도 다시 이어질 수 있으니, 분실·유출 때문에 중지했다면 비밀번호를 초기화해 이전 세션을 끝내 주세요." });
    }
  });
}

function changeRole(user: AdminUser): Promise<void> {
  return run(user, async () => {
    const result = await updateAdminUser(user.id, { version: user.version, role: roleDraft.value });
    if(result.replayed){await load();notify(user,{tone:"info",title:"이미 완료된 역할 변경입니다",body:"이전 요청을 재확인했습니다. 현재 역할은 다시 불러온 목록을 확인해 주세요."});return;}
    upsert(result.user);
    notify(user, result.changed
      ? { tone: "success", title: `역할을 ${roleLabel(result.user.role)}로 바꿨습니다`, body: "다음 요청부터 바뀐 권한이 적용됩니다. 로그인은 유지됩니다." }
      : { tone: "info", title: "이미 같은 역할입니다", body: "바뀐 내용이 없습니다." });
  });
}

function startStatusChange(user: AdminUser): void {
  void beginConfirmation(user.status === "ACTIVE" ? "deactivate" : "reactivate");
}

/** 로그인 차단 동기화 재시도: 지금 상태 그대로 다시 요청하면 서버가 변경 없이 인증 서버 차단만 맞춥니다. */
function retryAuthSync(user: AdminUser): Promise<void> {
  return user.status === "PENDING" ? Promise.resolve() : changeStatus(user, user.status);
}

function resetPassword(user: AdminUser): Promise<void> {
  return run(user, async () => showCredential(await resetAdminUserPassword(user.id, user.version), "RESET"));
}

function resumeProvisioning(user: AdminUser): Promise<void> {
  return run(user, async () => showCredential(await completeAdminUserProvisioning(user.id), "RESUMED"));
}

function cancelProvisioning(user: AdminUser): Promise<void> {
  return run(user, async () => {
    await cancelAdminUserProvisioning(user.id);
    users.value = users.value.filter((item) => item.id !== user.id);
    selectedId.value = null;
    pageMessage.value = { tone: "success", title: "계정 생성을 취소했습니다", body: `${user.loginId} 예약과 이번에 만든 인증 계정을 지웠습니다.` };
  });
}

// URL에는 허용한 상태 칩만 쓰며 검색 입력이나 계정 정보는 추가하지 않습니다.
const userFilters = ['ALL', 'ACTIVE', 'INACTIVE', 'ATTENTION'];
watch(() => route.query.filter, (value) => {
  filter.value = typeof value === 'string' && userFilters.includes(value) ? value : 'ALL';
  if (value !== undefined && value !== filter.value) {
    const query = { ...route.query }; delete query.filter;
    void router.replace({ query });
  }
}, { immediate: true });
function chooseUserFilter(value: string): void {
  if (!userFilters.includes(value)) return;
  filter.value = value;
  const query = { ...route.query };
  if (value === 'ALL') delete query.filter;
  else query.filter = value;
  void router.replace({ query });
}

// 계정 패널 링크는 목록에서 확인한 계정만 열며, 조회에 기관·역할 근거를 보내지 않습니다.
watch([() => route.query.userId, () => loadState.value], () => {
  const id = route.query.userId;
  if (typeof id === "string" && loadState.value === "ready" && users.value.some(user => user.id === id)) selectedId.value = id;
});
function closeAccount(): void {
  selectedId.value = null;
  if (route.query.userId) { const query = { ...route.query }; delete query.userId; void router.replace({ query }); }
}
watch([() => session.userId, () => session.role, () => session.status, () => session.me?.organization.id], () => {
  loadSequence++; credential.value = null; users.value = []; recentLogins.value = {}; selectedId.value = null; createOpen.value = false;
  pageMessage.value = null; listNotice.value = null;
  if (session.status === "authenticated" && session.isAdmin) void load();
}, { flush: "sync" });
onMounted(load);
onUnmounted(() => {
  disposed = true;
  credential.value = null;
});
</script>

<template>
  <section class="surface-card" aria-labelledby="user-list-title">
    <div class="surface-heading">
      <h2 id="user-list-title">사용자 목록</h2>
      <span class="action-row">
        <button class="secondary-button" type="button" :disabled="refreshing || loadState === 'loading'" @click="load">목록 새로 고침</button>
        <button class="primary-button" type="button" :disabled="loadState !== 'ready'" @click="openCreate">사용자 등록</button>
      </span>
    </div>
    <UiNotice v-if="listNotice" :title="listNotice.title" :tone="listNotice.tone" live>{{ listNotice.body }}</UiNotice>
    <UiNotice v-if="pageMessage" :title="pageMessage.title" :tone="pageMessage.tone" live>{{ pageMessage.body }}</UiNotice>
    <FilterBar
      v-model:query="query" :chip="filter" more-layout="inline" label="이름·로그인 아이디" help="이름이나 로그인 아이디의 일부로 찾습니다." chip-legend="사용 상태" :chips="[{ value: 'ALL', label: '전체' }, { value: 'ACTIVE', label: '사용 중' }, { value: 'INACTIVE', label: '사용 중지' }, { value: 'ATTENTION', label: '확인 필요' }]"
      @update:chip="chooseUserFilter"
    />
    <p v-if="loadState === 'loading'" class="empty-panel" role="status">사용자 목록을 불러오는 중입니다.</p>
    <UiNotice v-else-if="loadState === 'error'" title="사용자 목록을 불러오지 못했습니다" tone="danger" live>
      <p>{{ loadError }}</p>
      <button class="secondary-button" type="button" @click="load">다시 시도</button>
    </UiNotice>
    <div v-else-if="users.length === 0" class="empty-panel"><strong>등록된 사용자가 없습니다</strong></div>
    <div v-else-if="visibleUsers.length === 0" class="empty-panel"><strong>조건에 맞는 사용자가 없습니다</strong></div>
    <DataList
      v-else :rows="visibleUsers" :cards="false" label="사용자 목록" :aria-busy="refreshing"
      :columns="[{ key: 'name', label: '이름' }, { key: 'loginId', label: '로그인 아이디' }, { key: 'role', label: '역할' }, { key: 'status', label: '상태' }, { key: 'created', label: '등록일' }, { key: 'login', label: '최근 로그인' }]"
    >
      <template #primary="{ row: user }"><button class="text-button" type="button" :aria-label="`${user.displayName} 계정 관리`" @click="selectedId = user.id">{{ user.displayName }}</button><small v-if="isSelf(user)">본인</small></template>
      <template #cell-role="{ row }">{{ roleLabel(row.role) }}</template>
      <template #cell-status="{ row: user }">
        <span class="badge-row">
          <UiStatusBadge :label="statusLabel[user.status]" :tone="statusTone[user.status]" />
          <UiStatusBadge v-if="uncertainIds.has(user.id)" label="상태 확인 필요" tone="warning" />
          <UiStatusBadge v-if="user.authSyncRequired" label="로그인 차단 확인 필요" tone="warning" />
          <UiStatusBadge v-if="user.passwordChangeRequired && user.status !== 'PENDING'" label="임시 비밀번호" tone="info" />
        </span>
      </template>
      <template #cell-created="{ row }">{{ formatDate(row.createdAt) }}</template>
      <template #cell-login="{ row }">{{ recentLoginError ? "조회 실패" : recentLogins[row.id] ? formatDateTime(recentLogins[row.id]!) : "미확인" }}</template>
    </DataList>

    <UiDialog v-if="createOpen" title="사용자 등록" @close="createOpen = false">
      <form class="form-stack" novalidate @submit.prevent="submitCreate">
        <label class="stacked-label"><span class="label-row">이름<span class="required-mark">필수</span></span>
          <input v-model="form.displayName" type="text" autocomplete="off" :maxlength="displayNameMaxLength" :aria-invalid="Boolean(formErrors.displayName)" :disabled="busy">
          <span v-if="formErrors.displayName" class="field-error">{{ formErrors.displayName }}</span>
        </label>
        <label class="stacked-label"><span class="label-row">로그인 아이디<span class="required-mark">필수</span></span>
          <input v-model="form.loginId" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" :aria-invalid="Boolean(formErrors.loginId)" :disabled="busy">
          <span class="field-help">영문 소문자·숫자 3~32자, 사이에 . _ - 하나씩. 대문자·앞뒤 공백은 자동으로 바뀝니다<template v-if="form.loginId.trim()"> → 저장될 아이디: <strong>{{ normalizedLoginId }}</strong></template></span>
          <span v-if="formErrors.loginId" class="field-error">{{ formErrors.loginId }}</span>
        </label>
        <div class="stacked-label">
          <UiSelect
            id="admin-create-role"
            v-model="form.role"
            :options="roleOptions"
            :disabled="busy"
            :invalid="Boolean(formErrors.role)"
            :described-by="formErrors.role ? 'admin-create-role-error' : undefined"
            required
          >
            <template #label><span class="label-row">역할<span class="required-mark">필수</span></span></template>
          </UiSelect>
          <span v-if="formErrors.role" id="admin-create-role-error" class="field-error">{{ formErrors.role }}</span>
        </div>
        <p class="field-help">초기 비밀번호: 서버가 임시 비밀번호를 만들어 등록 직후 한 번만 보여 줍니다(메일 발송 없음). 소속 기관은 로그인한 관리자의 기관입니다.</p>
        <UiNotice v-if="createError" :title="createError.title" :tone="createError.tone" live>{{ createError.body }}</UiNotice>
        <div class="action-bar">
          <button class="secondary-button" type="button" :disabled="busy" @click="createOpen = false">취소</button>
          <button class="primary-button" type="submit" :disabled="busy">{{ busy ? "등록 중…" : "등록" }}</button>
        </div>
      </form>
    </UiDialog>

    <UiSidePanel v-if="selected" :open="true" :title="`${selected.displayName} 계정`" @update:open="closeAccount">
      <dl class="detail-grid dialog-target">
        <div><dt>이름</dt><dd>{{ selected.displayName }}</dd></div>
        <div><dt>로그인 아이디</dt><dd>{{ selected.loginId }}</dd></div>
        <div><dt>역할</dt><dd>{{ roleLabel(selected.role) }}</dd></div>
        <div><dt>현재 상태</dt><dd>{{ statusLabel[selected.status] }}<template v-if="uncertainIds.has(selected.id)"> (마지막으로 불러온 값 · 확인 필요)</template></dd></div>
      </dl>
      <UiNotice v-if="shownDialogMessage" :title="shownDialogMessage.title" :tone="shownDialogMessage.tone" live>{{ shownDialogMessage.body }}</UiNotice>
      <p v-if="isSelf(selected)" class="field-help">본인 계정의 상태·역할·비밀번호는 이 화면에서 바꿀 수 없습니다(다른 관리자가 처리). 기관에 사용 중인 관리자가 남도록 하기 위한 제한입니다.</p>

      <template v-if="selected.status === 'PENDING'">
        <section class="dialog-section">
          <h3>생성 미완료</h3>
          <p class="muted">사용자 등록 예약은 있지만 인증 계정 생성 결과를 확인하지 못했습니다. 이 상태로는 로그인할 수 없습니다. 이어서 하면 인증 계정을 확인·생성하고 새 임시 비밀번호를 발급합니다.</p>
          <div class="action-row">
            <button class="secondary-button" type="button" :disabled="busy" @click="resumeProvisioning(selected)">생성 이어서 하기</button>
            <button v-if="confirming !== 'cancel'" ref="cancelAction" class="danger-button" type="button" :disabled="busy" @click="beginConfirmation('cancel')">생성 취소</button>
          </div>
          <div v-if="confirming === 'cancel'" class="action-row">
            <span>예약과 이번에 만든 인증 계정을 지웁니다. 다른 인증 계정은 건드리지 않습니다.</span>
            <button class="danger-button" type="button" :disabled="busy" @click="cancelProvisioning(selected)">취소 확정</button>
            <button ref="confirmationBack" class="secondary-button" type="button" :disabled="busy" @click="cancelConfirmation">돌아가기</button>
          </div>
        </section>
      </template>
      <template v-else>
        <section v-if="selected.authSyncRequired" class="dialog-section">
          <h3>로그인 차단 확인 필요</h3>
          <p class="muted">업무 상태({{ statusLabel[selected.status] }})를 인증 서버 로그인 차단에 아직 맞추지 못했습니다. 업무 기능 사용 여부는 이미 업무 상태를 따릅니다.</p>
          <button class="secondary-button" type="button" :disabled="busy" @click="retryAuthSync(selected)">로그인 차단 다시 맞추기</button>
        </section>
        <section class="dialog-section">
          <h3>{{ selected.status === "ACTIVE" ? "계정 사용 중지" : "계정 다시 사용" }}</h3>
          <p v-if="selected.status === 'ACTIVE'" class="muted">사용 중지하면 업무 화면 사용이 즉시 막히고, 인증 서버에서 새 로그인과 로그인 유지(토큰 갱신)도 차단합니다.</p>
          <p v-else class="muted">다시 사용하면 기존 아이디·비밀번호로 로그인할 수 있습니다. <template v-if="nodeMode">새 로그인이 필요하며 이전 세션은 복원되지 않습니다.</template><template v-else>사용 중지 전의 로그인 세션도 다시 이어질 수 있습니다.</template></p>
          <button v-if="confirming !== 'deactivate' && confirming !== 'reactivate'" ref="statusAction" :class="selected.status === 'ACTIVE' ? 'danger-button' : 'secondary-button'" type="button" :disabled="busy || isSelf(selected)" @click="startStatusChange(selected)">{{ selected.status === "ACTIVE" ? "계정 사용 중지" : "계정 다시 사용" }}</button>
          <div v-else class="action-row">
            <span>{{ selected.loginId }} 계정을 {{ confirming === "deactivate" ? "사용 중지" : "다시 사용" }}합니다.</span>
            <button :class="confirming === 'deactivate' ? 'danger-button' : 'primary-button'" type="button" :disabled="busy" @click="changeStatus(selected, confirming === 'deactivate' ? 'INACTIVE' : 'ACTIVE')">{{ busy ? "처리 중…" : confirming === "deactivate" ? "사용 중지 확정" : "다시 사용 확정" }}</button>
            <button ref="confirmationBack" class="secondary-button" type="button" :disabled="busy" @click="cancelConfirmation">돌아가기</button>
          </div>
        </section>
        <section class="dialog-section">
          <h3>역할 변경</h3>
          <p class="muted">다음 요청부터 바뀐 역할로 권한을 판단합니다. 로그인은 끊지 않습니다.</p>
          <div class="action-row">
            <UiSelect
              id="admin-update-role"
              v-model="roleDraft"
              label="역할"
              :options="roleOptions"
              :disabled="busy || isSelf(selected) || confirming === 'role'"
            />
            <button v-if="confirming !== 'role'" ref="roleAction" class="secondary-button" type="button" :disabled="busy || isSelf(selected) || roleDraft === selected.role" @click="beginConfirmation('role')">역할 변경</button>
            <template v-else>
              <button class="primary-button" type="button" :disabled="busy" @click="changeRole(selected)">{{ busy ? "처리 중…" : `${roleLabel(roleDraft)}로 변경 확정` }}</button>
              <button ref="confirmationBack" class="secondary-button" type="button" :disabled="busy" @click="cancelConfirmation">돌아가기</button>
            </template>
          </div>
        </section>
        <section class="dialog-section">
          <h3>비밀번호 초기화</h3>
          <p class="muted">새 임시 비밀번호를 만들어 한 번만 보여 줍니다(메일 발송 없음). 이 사용자의 기존 로그인 세션은 끝납니다. <template v-if="nodeMode">이전 세션과 초기화 전에 시작된 로그인은 다시 사용할 수 없습니다.</template><template v-else>이미 받은 접근 토큰은 만료(최대 1시간)까지 남을 수 있으니, 즉시 막아야 하면 사용 중지를 함께 하세요.</template></p>
          <button v-if="confirming !== 'reset'" ref="resetAction" class="secondary-button" type="button" :disabled="busy || isSelf(selected)" @click="beginConfirmation('reset')">비밀번호 초기화</button>
          <div v-else class="action-row">
            <span>{{ selected.loginId }}의 비밀번호를 초기화합니다.</span>
            <button class="primary-button" type="button" :disabled="busy" @click="resetPassword(selected)">{{ busy ? "처리 중…" : "초기화 확정" }}</button>
            <button ref="confirmationBack" class="secondary-button" type="button" :disabled="busy" @click="cancelConfirmation">돌아가기</button>
          </div>
        </section>
      </template>
      <AssignedConsultations :user-id="selected.id" />
    </UiSidePanel>

    <TemporaryPasswordDialog v-if="credential?.temporaryPassword" :login-id="credential.user.loginId" :display-name="credential.user.displayName" :password="credential.temporaryPassword" :reason="credential.reason" @close="closeCredential" />
  </section>
</template>
