<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { RouterLink, RouterView, useRoute, useRouter } from "vue-router";

import TemporaryPasswordChange from "../components/admin/TemporaryPasswordChange.vue";
import UiEnvironmentBanner from "../components/ui/UiEnvironmentBanner.vue";
import UiStatusBadge from "../components/ui/UiStatusBadge.vue";
import { useSessionStore } from "../stores/session";
import { installStickyFocusGuard } from "../app/stickyFocus";
import { stepFromRouteName } from "../app/workSteps";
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
const workspaceRoute = computed(() => route.matched.some(record => stepFromRouteName(String(record.name)) !== null) && !consultationFor(route.params.consultationId));
const connectedScreen = computed(() => route.meta.connected === true || route.meta.connectedWork === true && !consultationFor(route.params.consultationId));
// 768~1279px에서는 본문 공간을 위해 좌측 메뉴를 축소 상태로 시작합니다. 1280px 이상에는 영향이 없습니다.
const compactMenu = ref(true);
const menuToggle = ref<HTMLButtonElement | null>(null);
const sidebar = ref<HTMLElement | null>(null);
const mainContent = ref<HTMLElement | null>(null);

async function openMenu(): Promise<void> {
  menuOpen.value = true;
  await nextTick();
  sidebar.value?.querySelector<HTMLAnchorElement>(".side-nav-new")?.focus();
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
// 역할이 바뀌어(/me 재확인 등) 관리자가 아니게 되면 관리자 화면·삭제된 상담 화면을 벗어납니다.
watch(() => session.role, (role) => {
  if (role === null || role === "ADMIN") return;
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
  <div class="staff-layout" :class="{ 'staff-layout--compact': compactMenu && !captureRoute, 'staff-layout--rail': workspaceRoute && !captureRoute, 'staff-layout--capture': captureRoute }">
    <UiEnvironmentBanner />
    <div v-if="menuOpen && !captureRoute" class="mobile-scrim" @click="closeMenu()" />
    <aside v-if="!captureRoute" id="staff-menu" ref="sidebar" class="sidebar" :class="{ 'sidebar--open': menuOpen }" aria-label="주 메뉴">
      <div class="sidebar-header">
        <RouterLink class="brand brand--sidebar" to="/home" @click="onSidebarNavigation">
          <span class="brand-mark" aria-hidden="true">O</span><span>OUTFOOT</span>
        </RouterLink>
        <button class="sidebar-close" type="button" aria-label="메뉴 닫기" @click="closeMenu()">×</button>
      </div>
      <p class="sidebar-caption">족부 상담 기록</p>
      <RouterLink to="/consultations/new" class="side-nav-new nav-link primary-link" :class="{ 'nav-link--active': navSection === 'consultation-new' }" title="신규 접수" aria-label="신규 접수" @click="onSidebarNavigation">
        <svg class="nav-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="5" y="5" width="14" height="16" rx="2" /><rect x="9" y="2" width="6" height="5" rx="1" /><path d="M12 11v6m-3-3h6" /></svg>
        <span class="nav-text">+ 신규 접수</span>
      </RouterLink>
      <nav class="side-nav" aria-label="주요 메뉴">
        <button v-if="!workspaceRoute" class="sidebar-compact-toggle" type="button" :aria-expanded="!compactMenu" @click="compactMenu = !compactMenu">{{ compactMenu ? '메뉴 펼치기' : '메뉴 축소' }}</button>
        <RouterLink to="/home" class="nav-link" :class="{ 'nav-link--active': navSection === 'home' }" title="홈" aria-label="홈" @click="onSidebarNavigation">
          <svg class="nav-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m3 10 9-7 9 7M5 9v12h5v-7h4v7h5V9" /></svg>
          <span class="nav-text">홈</span>
        </RouterLink>
        <RouterLink to="/consultations" class="nav-link" :class="{ 'nav-link--active': navSection === 'consultations' }" title="상담" aria-label="상담" @click="onSidebarNavigation">
          <svg class="nav-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2Z" /><path d="M7 9h10M7 13h6" /></svg>
          <span class="nav-text">상담</span>
        </RouterLink>
        <RouterLink to="/patients" class="nav-link" :class="{ 'nav-link--active': navSection === 'patients' || navSection === 'patient-new' }" title="환자" aria-label="환자" @click="onSidebarNavigation">
          <svg class="nav-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="9" cy="7" r="3" /><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 4v3" /></svg>
          <span class="nav-text">환자</span>
        </RouterLink>
        <template v-if="isAdmin">
          <p class="nav-heading">관리</p>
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
.side-nav-new { margin: 20px 0 12px; border-color: #b0c4d1; gap: 4px; }
.side-nav-new.nav-link--active { background: #31526d; }
@media (768px <= width < 1024px) { .side-nav-new { font-size: var(--text-xs); padding: 8px 2px; } }
</style>
