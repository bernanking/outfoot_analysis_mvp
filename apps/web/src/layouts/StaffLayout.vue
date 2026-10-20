<script setup lang="ts">
import {isNodeWeb} from "../services/config";
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { RouterLink, RouterView, useRoute, useRouter } from "vue-router";

import UiStatusBadge from "../components/ui/UiStatusBadge.vue";
import { useSessionStore } from "../stores/session";
import { installStickyFocusGuard } from "../app/stickyFocus";
import { consultationFor } from "../data/preview";

const nodeWeb=isNodeWeb();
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
const connectedScreen = computed(() => route.meta.connected === true || route.meta.connectedWork === true && !consultationFor(route.params.consultationId));
// 768~1279px에서는 본문 공간을 위해 좌측 메뉴를 축소 상태로 시작합니다. 1280px 이상에는 영향이 없습니다.
const compactMenu = ref(true);
const menuToggle = ref<HTMLButtonElement | null>(null);
const sideNav = ref<HTMLElement | null>(null);
const mainContent = ref<HTMLElement | null>(null);

async function openMenu(): Promise<void> {
  menuOpen.value = true;
  await nextTick();
  sideNav.value?.querySelector<HTMLAnchorElement>("a")?.focus();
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
  <div class="staff-layout" :class="{ 'staff-layout--compact': compactMenu }">
    <div v-if="menuOpen" class="mobile-scrim" @click="closeMenu()" />
    <aside id="staff-menu" class="sidebar" :class="{ 'sidebar--open': menuOpen }" aria-label="직원용 메뉴">
      <div class="sidebar-header">
        <RouterLink class="brand brand--sidebar" to="/consultations" @click="onSidebarNavigation">
          <span class="brand-mark" aria-hidden="true">O</span><span>OUTFOOT</span>
        </RouterLink>
        <button class="sidebar-close" type="button" aria-label="메뉴 닫기" @click="closeMenu()">×</button>
      </div>
      <p class="sidebar-caption">족부 상담 기록</p>
      <nav ref="sideNav" class="side-nav" aria-label="주요 메뉴">
        <button class="sidebar-compact-toggle" type="button" :aria-expanded="!compactMenu" @click="compactMenu = !compactMenu">{{ compactMenu ? '메뉴 펼치기' : '메뉴 축소' }}</button>
        <p class="nav-heading">상담 관리</p>
        <RouterLink to="/consultations" class="nav-link" :class="{ 'nav-link--active': navSection === 'consultations' }" title="상담 목록" @click="onSidebarNavigation">상담 목록</RouterLink>
        <RouterLink to="/consultations/new" class="nav-link" :class="{ 'nav-link--active': navSection === 'consultation-new' }" title="신규 상담 접수" @click="onSidebarNavigation">신규 상담 접수</RouterLink>
        <p class="nav-heading">환자 관리</p>
        <RouterLink to="/patients" class="nav-link" :class="{ 'nav-link--active': navSection === 'patients' }" @click="onSidebarNavigation">환자 목록</RouterLink>
        <RouterLink to="/patients/new" class="nav-link" :class="{ 'nav-link--active': navSection === 'patient-new' }" @click="onSidebarNavigation">신규 환자 등록</RouterLink>
        <template v-if="isAdmin">
          <p class="nav-heading">운영 관리</p>
          <RouterLink to="/admin/users" class="nav-link" :class="{ 'nav-link--active': navSection === 'admin-users' }" @click="onSidebarNavigation">사용자 관리</RouterLink>
          <p class="nav-subheading">기록 관리</p>
          <RouterLink to="/admin/records/consultations" class="nav-link nav-link--child" :class="{ 'nav-link--active': navSection === 'admin-consultation-records' }" @click="onSidebarNavigation">상담 기록</RouterLink>
          <RouterLink to="/admin/records/audit" class="nav-link nav-link--child" :class="{ 'nav-link--active': navSection === 'admin-audit-records' }" @click="onSidebarNavigation">감사 기록</RouterLink>
        </template>
      </nav>
      <div class="sidebar-foot">
        <button class="sidebar-logout" type="button" :disabled="loggingOut" @click="logout">로그아웃</button>
        <p>로그인: 실제 인증 연결</p>
        <p v-if="nodeWeb">전환 검증: 직원 로그인·현재 권한·관리자 계정관리·감사 조회 연결. 파일·분석 실행은 후속 연결 대상입니다.</p>
        <p v-else>실제 연결: 환자·상담·질문지·방문·사진·분석 작업·최종결과·인쇄{{ isAdmin ? ' · 사용자·기록 관리' : '' }}</p>
        <p>합성 시안: 예시 상담 작업(사진·분석·결과 포함){{ isAdmin ? '·기록 예시' : '' }} 화면</p>
      </div>
    </aside>

    <div class="staff-content" :inert="menuOpen || undefined">
      <a class="skip-link" href="#main-content">본문으로 건너뛰기</a>
      <header class="staff-topbar">
        <button ref="menuToggle" class="menu-toggle" type="button" :aria-expanded="menuOpen" aria-controls="staff-menu" aria-label="메뉴 열기" @click="openMenu()">☰</button>
        <div class="topbar-organization">
          <span class="organization-name">{{ session.me?.organization.name }}</span><span class="organization-short">OUTFOOT</span>
          <template v-if="connectedScreen">
            <UiStatusBadge class="desktop-preview-badge" :label="nodeWeb ? 'Node 전환 검증' : '실제 서버 연결 화면'" tone="success" />
            <UiStatusBadge class="mobile-preview-badge" label="실제" tone="success" />
          </template>
          <template v-else>
            <UiStatusBadge class="desktop-preview-badge" label="업무 화면 시안 · 합성 데이터" tone="info" />
            <UiStatusBadge class="mobile-preview-badge" label="시안" tone="info" />
          </template>
        </div>
        <div class="topbar-user">
          <span class="current-user" title="로그인한 계정(업무 DB 기준 역할)">{{ session.displayName }} · {{ session.roleLabel }}</span>
          <button class="logout-link" type="button" :disabled="loggingOut" @click="logout">로그아웃</button>
        </div>
      </header>
      <main id="main-content" ref="mainContent" class="staff-main" tabindex="-1"><RouterView /></main>
    </div>
  </div>
</template>
