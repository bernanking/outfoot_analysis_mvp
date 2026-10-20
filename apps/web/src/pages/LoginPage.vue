<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";

import { isNodeWeb } from "../services/config";
import UiButton from "../components/ui/UiButton.vue";
import UiNotice from "../components/ui/UiNotice.vue";
import UiTextField from "../components/ui/UiTextField.vue";
import { safeRedirect } from "../app/redirect";
import { useSessionStore, type LoginFailure, type SessionNotice } from "../stores/session";

// 직원 로그인(실제 인증, T03). 아이디는 공용 규칙(P20 제안, O13 전)으로 정규화해 Supabase Auth에 보내고,
// 로그인 뒤 /me로 업무 사용자·활성 상태를 확인합니다. 업무 화면 내용은 아직 합성 데이터 시안입니다.
const nodeWeb = isNodeWeb();
const session = useSessionStore();
const route = useRoute();
const router = useRouter();
const loginId = ref("");
const password = ref("");
const showPassword = ref(false);
const showRequired = ref(false);
const submitting = ref(false);
const failure = ref<Exclude<LoginFailure, "SUPERSEDED"> | null>(null);
const loginIdError = computed(() => showRequired.value && !loginId.value.trim() ? "아이디를 입력해 주세요." : "");
const passwordError = computed(() => showRequired.value && !password.value ? "비밀번호를 입력해 주세요." : "");

const failureMessages: Record<Exclude<LoginFailure, "SUPERSEDED">, { title: string; body: string; tone: "danger" | "warning" }> = {
  INVALID_CREDENTIALS: { title: "로그인하지 못했습니다", body: "아이디 또는 비밀번호를 확인해 주세요.", tone: "danger" },
  ACCOUNT_DISABLED: { title: "사용 중지된 계정입니다", body: "관리자에게 계정 상태 확인을 요청해 주세요.", tone: "warning" },
  UNMAPPED: { title: "업무 계정이 연결되지 않았습니다", body: "로그인 정보는 맞지만 사용할 업무 계정이 없습니다. 관리자에게 문의해 주세요.", tone: "warning" },
  RATE_LIMITED: { title: "로그인 시도가 많습니다", body: "잠시 후 다시 시도해 주세요.", tone: "warning" },
  NETWORK: { title: "서버에 연결하지 못했습니다", body: "네트워크 상태를 확인한 뒤 다시 시도해 주세요.", tone: "danger" },
  CONFIG: { title: "로그인 설정이 없습니다", body: "로그인 연결 설정을 확인해야 합니다. 관리자에게 문의해 주세요.", tone: "danger" },
  UNAVAILABLE: { title: "일시적으로 로그인할 수 없습니다", body: "잠시 후 다시 시도해 주세요.", tone: "danger" },
  INTERRUPTED: { title: "로그인 확인 중 세션이 끝났습니다", body: "다른 창에서 로그아웃했을 수 있습니다. 다시 로그인해 주세요.", tone: "warning" },
};
const noticeMessages: Record<SessionNotice, { title: string; body: string; tone: "info" | "warning" | "danger" }> = {
  EXPIRED: { title: "로그인이 만료되었습니다", body: "다시 로그인해 주세요.", tone: "info" },
  DISABLED: { title: "사용 중지된 계정입니다", body: "관리자에게 계정 상태 확인을 요청해 주세요.", tone: "warning" },
  UNMAPPED: { title: "업무 계정이 연결되지 않았습니다", body: "관리자에게 문의해 주세요.", tone: "warning" },
  SIGNED_OUT: { title: "로그아웃했습니다", body: "공용 기기라면 브라우저를 닫아 주세요.", tone: "info" },
  CONFIG: failureMessages.CONFIG,
  NETWORK: { title: "로그인 상태를 확인하지 못했습니다", body: "서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.", tone: "danger" },
  UNAVAILABLE: { title: "로그인 상태를 확인하지 못했습니다", body: "잠시 후 다시 시도해 주세요.", tone: "danger" },
};
const message = computed(() => failure.value ? failureMessages[failure.value] : session.notice ? noticeMessages[session.notice] : null);

async function submit(): Promise<void> {
  failure.value = null;
  showRequired.value = true;
  await nextTick();
  if (!loginId.value.trim()) {
    document.getElementById("login-id")?.focus();
    return;
  }
  if (!password.value) {
    document.getElementById("password")?.focus();
    return;
  }
  submitting.value = true;
  const result = await session.login(loginId.value, password.value);
  submitting.value = false;
  if (result.ok) {
    password.value = "";
    await router.replace(safeRedirect(route.query.redirect));
    return;
  }
  // 더 새 로그인·로그아웃에 밀려 버린 결과(SUPERSEDED)는 화면에 표시하지 않습니다.
  if (result.reason !== "SUPERSEDED") failure.value = result.reason;
  password.value = "";
}
</script>

<template>
  <main class="auth-page">
    <div class="auth-intro">
      <RouterLink class="brand brand--auth" to="/login"><span class="brand-mark" aria-hidden="true">O</span><span>OUTFOOT</span></RouterLink>
      <p class="eyebrow">족부 상담 기록</p>
      <h1>상담 기록을 한곳에서 관리하세요</h1>
      <p>시술자와 관리자를 위한 업무 화면입니다. 환자는 상담별 질문지 링크로 접근합니다.</p>
    </div>
    <section class="auth-card" aria-labelledby="login-title">
      <h2 id="login-title">로그인</h2>
      <p class="muted">계정 발급과 초기화는 관리자에게 요청해 주세요.</p>
      <UiNotice v-if="nodeWeb" title="Node 환경 로그인" tone="info">직원 인증은 새 서버에 연결됩니다. 계정관리·감사 조회는 연결됐으며 파일·분석 실행 전환은 진행 중입니다. 합성 검증 계정만 사용해 주세요.</UiNotice>
      <form class="login-form" novalidate @submit.prevent="submit">
        <UiTextField id="login-id" v-model="loginId" label="아이디" autocomplete="username" :error="loginIdError" />
        <UiTextField id="password" v-model="password" label="비밀번호" :type="showPassword ? 'text' : 'password'" autocomplete="current-password" :error="passwordError" />
        <label class="checkbox-row"><input v-model="showPassword" type="checkbox"> 비밀번호 표시</label>
        <UiNotice v-if="message" live :title="message.title" :tone="message.tone">{{ message.body }}</UiNotice>
        <UiButton class="full-width" type="submit" :label="submitting ? '확인 중' : '로그인'" :loading="submitting" />
      </form>
      <p v-if="!nodeWeb" class="auth-footnote">환자·상담·질문지·방문·사진, 분석 작업·최종결과·고객 안내 인쇄와 사용자·기록 관리(관리자)는 실제 서버에 연결되어 있습니다. 분석과 일반 결론 확정은 승인된 합성 자료와 mock으로 검증합니다. 별도 예시 경로의 상담과 관리 기록은 합성 시안입니다. 실제 환자정보 수집 전에는 합성 정보만 입력해 주세요. 운영기관·개인정보 안내 문구는 확정 전입니다.</p>
    </section>
  </main>
</template>
