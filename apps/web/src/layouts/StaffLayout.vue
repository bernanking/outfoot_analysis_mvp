<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { RouterLink, RouterView, useRoute, useRouter } from "vue-router";

import TemporaryPasswordChange from "../components/admin/TemporaryPasswordChange.vue";
import UiBrandLogo from "../components/ui/UiBrandLogo.vue";
import UiStatusBadge from "../components/ui/UiStatusBadge.vue";
import { useSessionStore } from "../stores/session";
import { installStickyFocusGuard } from "../app/stickyFocus";
import { consultationFor } from "../data/preview";

const route = useRoute();
const router = useRouter();
const menuOpen = ref(false);
// 현재 사용자·역할·기관은 실제 로그인 세션의 /me(업무 DB 현재 값)입니다. 업무 화면은 환자 관리(T05)·상담 목록·접수·접수 상세(T06)·
// 사용자 관리와 실제 상담의 사전답변·방문상담(T08)은 실제 API에 연결됩니다. 명시된 예시 상담과 기록 화면은 합성 시안입니다.
// 상단 배지는 경로 meta.connected로 구분합니다.
const session = useSessionStore();
const isAdmin = computed(() => session.isAdmin);
const loggingOut = ref(false);

// 로그아웃은 /logout으로 이동해 처리합니다. 저장하지 않은 입력이 있으면 화면의 이탈 확인이 먼저 열리고, 취소하면 로그인 상태가 유지됩니다.
async function logout(): Promise<void> {
  loggingOut.value = true;
  await router.push({ name: "logout" });
  loggingOut.value = false;
}
const navSection = computed(() => route.meta.nav);
const captureRoute = computed(() => route.meta.capture === true);
const connectedScreen = computed(() => route.meta.connected === true || route.meta.connectedWork === true && !consultationFor(route.params.consultationId));
const menuToggle = ref<HTMLButtonElement | null>(null);
const sidebar = ref<HTMLElement | null>(null);
const mainContent = ref<HTMLElement | null>(null);

async function openMenu(): Promise<void> {
  menuOpen.value = true;
  await nextTick();
  sidebar.value?.querySelector<HTMLAnchorElement>(".side-nav .nav-link")?.focus();
}

async function closeMenu(focusTarget: "toggle" | "main" = "toggle"): Promise<void> {
  menuOpen.value = false;
  await nextTick();
  (focusTarget === "main" ? mainContent.value : menuToggle.value)?.focus();
}

function onSidebarNavigation(): void {
  if (menuOpen.value) void closeMenu("main");
}

function onKeydown(event: KeyboardEvent): void {
  if (menuOpen.value && event.key === "Escape") {
    event.preventDefault();
    void closeMenu();
  }
}

function onResize(): void {
  if (menuOpen.value && window.innerWidth > 767) void closeMenu("main");
}

watch(() => route.fullPath, () => {
  if (menuOpen.value) void closeMenu("main");
});
// 역할이 바뀌면 해당 역할의 전용 화면을 벗어납니다.
watch(() => session.role, (role) => {
  if (role === null) return;
  if (role === "ADMIN") {
    if (route.meta.requiresPractitioner) void router.replace("/403");
    return;
  }
  if (route.meta.requiresAdmin) void router.replace("/403");
  else if (consultationFor(route.params.consultationId)?.deleted) void router.replace("/404");
});
let removeStickyFocusGuard: (() => void) | null = null;
onMounted(() => {
  window.addEventListener("keydown", onKeydown);
  window.addEventListener("resize", onResize);
  removeStickyFocusGuard = installStickyFocusGuard();
});
onUnmounted(() => {
  window.removeEventListener("keydown", onKeydown);
  window.removeEventListener("resize", onResize);
  removeStickyFocusGuard?.();
});
</script>

<template>
  <div class="staff-layout" :class="{ 'staff-layout--capture': captureRoute }">
    <div v-if="menuOpen && !captureRoute" class="mobile-scrim" @click="closeMenu()" />
    <aside v-if="!captureRoute" id="staff-menu" ref="sidebar" class="sidebar" :class="{ 'sidebar--open': menuOpen }" aria-label="주 메뉴">
      <div class="sidebar-header">
        <RouterLink class="brand brand--sidebar" to="/consultations" aria-label="OUTFOOT 상담" @click="onSidebarNavigation">
          <UiBrandLogo symbol-only alt="" />
        </RouterLink>
      </div>
      <nav class="side-nav" aria-label="주요 메뉴">
        <RouterLink to="/consultations" class="nav-link" :class="{ 'nav-link--active': navSection === 'consultations' }" title="상담" aria-label="상담" @click="onSidebarNavigation">
          <svg class="nav-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2Z" /><path d="M7 9h10M7 13h6" /></svg>
          <span class="nav-text">상담</span>
        </RouterLink>
        <RouterLink to="/patients" class="nav-link" :class="{ 'nav-link--active': navSection === 'patients' || navSection === 'patient-new' }" title="고객" aria-label="고객" @click="onSidebarNavigation">
          <svg class="nav-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="9" cy="7" r="3" /><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 4v3" /></svg>
          <span class="nav-text">고객</span>
        </RouterLink>
        <template v-if="isAdmin">
          <RouterLink to="/admin/users" class="nav-link" :class="{ 'nav-link--active': navSection === 'admin-users' }" title="사용자" aria-label="사용자" @click="onSidebarNavigation">
            <svg class="nav-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="7" r="4" /><path d="M5 21v-2a7 7 0 0 1 14 0v2Z" /></svg>
            <span class="nav-text">사용자</span>
          </RouterLink>
          <RouterLink to="/admin/records/consultations" class="nav-link" :class="{ 'nav-link--active': navSection === 'admin-consultation-records' }" title="상담 기록" aria-label="상담 기록" @click="onSidebarNavigation">
            <svg class="nav-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 7h8M8 11h8M8 15h5" /></svg>
            <span class="nav-text">상담 기록</span>
          </RouterLink>
          <RouterLink to="/admin/records/audit" class="nav-link" :class="{ 'nav-link--active': navSection === 'admin-audit-records' }" title="감사 기록" aria-label="감사 기록" @click="onSidebarNavigation">
            <svg class="nav-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M11 21H4V3h12v5M7 7h5M7 11h3" /><circle cx="16" cy="15" r="4" /><path d="m19 18 3 3" /></svg>
            <span class="nav-text">감사 기록</span>
          </RouterLink>
        </template>
      </nav>
      <div class="sidebar-foot">
        <button class="sidebar-logout" type="button" :disabled="loggingOut" @click="logout">로그아웃</button>
      </div>
    </aside>

    <div class="staff-content" :inert="menuOpen || undefined">
      <a class="skip-link" href="#main-content">본문으로 건너뛰기</a>
      <header class="staff-topbar">
        <button v-if="!captureRoute" ref="menuToggle" class="menu-toggle" type="button" :aria-expanded="menuOpen" aria-controls="staff-menu" aria-label="메뉴 열기" @click="openMenu()">☰</button>
        <div class="topbar-organization">
          <span class="organization-name">{{ session.me?.organization.name }}</span><span class="organization-short">OUTFOOT</span>
          <UiStatusBadge v-if="!connectedScreen" class="preview-badge" label="시안" tone="info" />
        </div>
        <div class="topbar-user">
          <span class="current-user" title="로그인한 계정">{{ session.displayName }} · {{ session.roleLabel }}</span>
          <TemporaryPasswordChange />
          <button class="logout-link" type="button" :disabled="loggingOut" @click="logout">로그아웃</button>
        </div>
      </header>
      <main id="main-content" ref="mainContent" class="staff-main" tabindex="-1"><RouterView /></main>
    </div>
  </div>
</template>

<style scoped>
.staff-layout.staff-layout--capture { grid-template-columns: minmax(0, 1fr); }
</style>
