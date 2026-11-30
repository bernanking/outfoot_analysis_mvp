import { watch } from "vue";
import { createRouter, createWebHistory, type Router, type RouterHistory } from "vue-router";

import { ADMIN_REVALIDATE_MAX_AGE_MS, STAFF_REVALIDATE_MAX_AGE_MS, useSessionStore } from "../stores/session";
import { consultationFor } from "../data/preview";
import { scrollBehavior } from "../app/navigation";
import { onAuthFailure } from "../services/http";
import { safeRedirect } from "../app/redirect";

export { safeRedirect };

// Resolve the page after route guards so the entry does not include every screen.
const StaffLayout = () => import("../layouts/StaffLayout.vue");
const ConsultationsPage = () => import("../pages/ConsultationsPage.vue");
const ErrorPage = () => import("../pages/ErrorPage.vue");
const LoginPage = () => import("../pages/LoginPage.vue");
const PatientsPage = () => import("../pages/PatientsPage.vue");
const IntakePage = () => import("../pages/IntakePage.vue");
const ConsultationWorkPage = () => import("../pages/ConsultationWorkPage.vue");
const CapturePage = () => import("../pages/CapturePage.vue");
const QuestionnairePage = () => import("../pages/QuestionnairePage.vue");
const AdminPage = () => import("../pages/AdminPage.vue");
const PreviewAdminPage = () => import("../pages/PreviewAdminPage.vue");
const PrintPage = () => import("../pages/PrintPage.vue");

export function createAppRouter(history: RouterHistory = createWebHistory()) {
  const router = createRouter({
    history,
    scrollBehavior,
    routes: [
      { path: "/", name: "root", redirect: "/consultations" },
      { path: "/login", name: "login", component: LoginPage },
      // 사용자 로그아웃은 이 경로로 이동해 처리합니다. 화면의 이탈 가드(저장하지 않은 입력 확인)가 먼저 실행되므로
      // 취소하면 로그인 상태와 입력이 그대로 남고, 확인한 뒤에만 인증을 해제합니다. 화면을 그리지 않고 로그인 화면으로 보냅니다.
      { path: "/logout", name: "logout", component: LoginPage, beforeEnter: async () => {
        await useSessionStore().logout();
        return { name: "login" };
      } },
      { path: "/403", name: "forbidden", component: ErrorPage, props: { kind: "403" } },
      { path: "/404", name: "not-found", component: ErrorPage, props: { kind: "404" } },
      { path: "/error", name: "error", component: ErrorPage, props: { kind: "error" } },
      // 실제 발급 링크는 토큰을 URL 조각에 두고(/q#<토큰>, P39), T07 공개 질문지에 연결합니다.
      { path: "/q", name: "public-questionnaire-link", component: QuestionnairePage },
      { path: "/q/:token", name: "public-questionnaire", component: QuestionnairePage },
      { path: "/q/:token/complete", name: "public-questionnaire-complete", component: QuestionnairePage },
      {
        path: "/", name: "staff-layout", component: StaffLayout, meta: { requiresStaff: true }, children: [
          { path: "home", redirect: { name: "consultations" } },
          { path: "capture/:consultationId", name: "capture", component: CapturePage, meta: { requiresStaff: true, connected: true, capture: true } },
          // connected: 실제 API·업무 DB에 연결된 화면(T03 사용자 관리, T05 환자 관리, T06 상담 목록·접수·접수 상세). 나머지 직원 화면은 합성 시안입니다(상단 배지·메뉴 안내).
          { path: "consultations", name: "consultations", component: ConsultationsPage, meta: { nav: "consultations", connected: true } },
          { path: "consultations/new", name: "consultation-new", component: IntakePage, meta: { requiresPractitioner: true, nav: "consultations", connected: true } },
          { path: "patients", name: "patients", component: PatientsPage, meta: { nav: "patients", connected: true } },
          { path: "patients/new", name: "patient-new", component: PatientsPage, meta: { nav: "patient-new", connected: true } },
          { path: "patients/:patientId/edit", name: "patient-edit", component: PatientsPage, meta: { nav: "patients", connected: true } },
          { path: "patients/:patientId", redirect: to => ({ name: "patient-edit", params: { patientId: to.params.patientId }, query: {}, hash: "" }) },
          { path: "consultations/:consultationId/intake", name: "consultation-intake", component: IntakePage, meta: { nav: "consultations", connected: true } },
          { path: "consultations/:consultationId/questionnaire", name: "consultation-questionnaire", component: ConsultationWorkPage, meta: { nav: "consultations", connectedWork: true } },
          { path: "consultations/:consultationId/visit", name: "consultation-visit", component: ConsultationWorkPage, meta: { nav: "consultations", connectedWork: true } },
          { path: "consultations/:consultationId/photos", redirect: to => ({ name: "consultation-visit", params: to.params, hash: "#visit-observe" }) },
          { path: "consultations/:consultationId/media", name: "consultation-media", component: ConsultationWorkPage, meta: { nav: "consultations", connectedWork: true } },
          { path: "consultations/:consultationId/analysis", name: "consultation-analysis", component: ConsultationWorkPage, meta: { nav: "consultations", connectedWork: true } },
          { path: "consultations/:consultationId/result", name: "consultation-result", component: ConsultationWorkPage, meta: { nav: "consultations", connectedWork: true } },
          { path: "consultations/:consultationId/print", name: "consultation-print", component: PrintPage, meta: { nav: "consultations", connectedWork: true } },
          { path: "admin/users", name: "admin-users", component: AdminPage, meta: { requiresAdmin: true, nav: "admin-users", connected: true } },
          { path: "preview/admin/records/consultations", component: PreviewAdminPage, meta: { requiresAdmin: true } },
          { path: "preview/admin/records/audit", component: PreviewAdminPage, meta: { requiresAdmin: true } },
          { path: "admin/records", name: "admin-records", redirect: "/admin/records/consultations" },
          { path: "admin/records/consultations", name: "admin-consultation-records", component: AdminPage, meta: { requiresAdmin: true, nav: "admin-consultation-records", connected: true } },
          { path: "admin/records/audit", name: "admin-audit-records", component: AdminPage, meta: { requiresAdmin: true, nav: "admin-audit-records", connected: true } },
        ],
      },
      { path: "/:pathMatch(.*)*", name: "unknown-path", redirect: "/404" },
    ],
  });
  // 직원 화면은 실제 로그인과 업무 사용자 확인(/me)이 필요합니다. 역할은 /me의 업무 DB 현재 값만 씁니다.
  // 환자 질문지(/q/...)·로그인·오류 화면은 직원 로그인을 요구하지 않습니다.
  // 로그인 뒤에도 /me를 다시 확인합니다(P27): 관리자 경로는 진입할 때마다, 그 밖의 직원 경로는 마지막 확인 뒤 60초가 지났으면.
  // 확인 결과 세션이 끝났으면 로그인 화면, 장애로 확인하지 못하면 관리자 경로만 오류 화면으로 보내고 세션은 유지합니다.
  router.beforeEach(async (to) => {
    const requiresStaff = to.matched.some((record) => record.meta.requiresStaff);
    if (!requiresStaff && to.name !== "login") return;
    const session = useSessionStore();
    const verifiedNow = await session.ensureRestored();
    if (to.name === "login") return session.status === "authenticated" ? safeRedirect(to.query.redirect) : undefined;
    if (session.status !== "authenticated") return { name: "login", query: { redirect: to.fullPath } };
    if (!verifiedNow) {
      const requiresRole = to.meta.requiresAdmin || to.meta.requiresPractitioner;
      const result = await session.revalidate(requiresRole ? ADMIN_REVALIDATE_MAX_AGE_MS : STAFF_REVALIDATE_MAX_AGE_MS);
      if (session.status !== "authenticated") return { name: "login", query: { redirect: to.fullPath } };
      if (result === "UNAVAILABLE" && requiresRole) return "/error";
    }
    if (to.meta.requiresAdmin && !session.isAdmin) return "/403";
    if (to.meta.requiresPractitioner && session.role !== "PRACTITIONER") return "/403";
    // 논리삭제된 상담(합성 시안 데이터)은 관리자 기록 조회에서만 열 수 있습니다. 시술자에게는 존재를 드러내지 않습니다.
    // 실제 연결된 접수 상세(T06)는 서버가 삭제된 상담을 404로 답하므로 이 합성 시안 판정과 무관합니다.
    if (consultationFor(to.params.consultationId)?.deleted && !session.isAdmin) return "/404";
  });
  return router;
}

/**
 * 세션이 화면 밖에서 끝났을 때(업무 API의 AUTH_INVALID·ACCOUNT_DISABLED, 다른 탭 로그아웃·사용자 교체) 직원 화면을 로그인 화면으로 돌립니다.
 * 이 이동은 강제 이동이라 화면의 이탈 가드가 막지 않습니다(가드는 로그인 상태에서만 동작). 사용자 로그아웃(/logout)은 직접 이동하므로 제외합니다.
 * 역할이 바뀌어 관리자 화면을 벗어나야 하는 경우는 StaffLayout이 처리합니다.
 * Pinia를 설치한 뒤 한 번 호출합니다(main.ts). 해제 함수를 돌려줍니다.
 */
export function installSessionRedirect(router: Router): () => void {
  const session = useSessionStore();
  const stopAuthFailure = onAuthFailure((code, usedAccessToken) => session.expire(code, usedAccessToken));
  const stopWatch = watch(() => session.status, (status) => {
    const current = router.currentRoute.value;
    if (status === "anonymous" && session.notice !== "SIGNED_OUT" && current.matched.some((record) => record.meta.requiresStaff)) {
      void router.replace({ name: "login", query: { redirect: current.fullPath } });
    }
  });
  return () => {
    stopAuthFailure();
    stopWatch();
  };
}

export const router = createAppRouter();
