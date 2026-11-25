import { createPinia, setActivePinia } from "pinia";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { createMemoryHistory } from "vue-router";
import PrimeVue from "primevue/config";
import AdminPage from "./PreviewAdminPage.vue";
import ConsultationWorkPage from "./ConsultationWorkPage.vue";
import PatientsPage from "./PatientsPage.vue";
import { createAppRouter } from "../router";
import { installFakeAdminApi } from "../test/adminApi";
import { signInForTest } from "../test/session";
import { appRoot, bodyButton, bodyFind, bodyGet, chooseOption } from "../test/dom";

const mounted: Array<ReturnType<typeof mount>> = [];
afterEach(() => { mounted.forEach((wrapper) => wrapper.unmount()); mounted.length = 0; document.body.innerHTML = ""; });

async function open(component: Parameters<typeof mount>[0], path: string, role: "PRACTITIONER" | "ADMIN" = "PRACTITIONER") {
  const pinia = createPinia();
  setActivePinia(pinia);
  await signInForTest(pinia, role);
  // 사용자 관리는 실제 API에 연결됐으므로(T03 후속) 관리자 화면 테스트는 가짜 관리자 API(합성 seed 직원)로 응답합니다.
  if (role === "ADMIN") installFakeAdminApi();
  const router = createAppRouter(createMemoryHistory());
  await router.push(path);
  await router.isReady();
  const wrapper = mount(component, { attachTo: appRoot(), global: { plugins: [pinia, router, PrimeVue] } });
  mounted.push(wrapper);
  await flushPromises();
  return { wrapper, router };
}

describe("T04A preview review fixes", () => {
  it("links breadcrumb parents and marks the current screen", async () => {
    const { wrapper } = await open(ConsultationWorkPage, "/consultations/c-103/visit");
    const crumb = wrapper.get('nav[aria-label="현재 위치"]');
    expect(crumb.findAll("a").map((link) => link.attributes("href"))).toEqual(["/consultations", "/patients/00000000-0000-4000-8000-0000000000a3/edit"]);
    expect(crumb.get('[aria-current="page"]').text()).toBe("방문상담");
  });

  // 상담 목록·접수(S02·S05)는 T06부터 실제 API에 연결되어 시안 검토 도구·합성 목록 검사를 components/consultations/ConsultationsPage.test.ts로 옮겼습니다.

  it("clears administrator selection and search when switching sections in either direction", async () => {
    const { wrapper, router } = await open(AdminPage, "/admin/users", "ADMIN");
    await wrapper.get('input[type="search"]').setValue("시술자 김");
    await wrapper.get("button.text-button").trigger("click");
    expect(bodyGet('[role="dialog"]').text()).toContain("시술자 김 계정");
    await router.push("/preview/admin/records/consultations");
    await flushPromises();
    expect(bodyFind('[role="dialog"]')).toBeNull();
    expect((wrapper.get('input[type="search"]').element as HTMLInputElement).value).toBe("");
    await wrapper.findAll("tbody tr").find((row) => row.text().includes("합성 고객 가 · 1회"))!.get("button.text-button").trigger("click");
    const confirm = bodyGet('[role="dialog"]');
    expect(confirm.text()).toContain("상담 삭제 확인");
    expect(confirm.text()).toContain("합성 고객 가");
    expect(confirm.text()).toContain("1회 · 2026-09-23");
    await router.push("/admin/users");
    await flushPromises();
    expect(bodyFind('[role="dialog"]')).toBeNull();
  });

  it("applies administrator user filters and preview record filters", async () => {
    const { wrapper, router } = await open(AdminPage, "/admin/users", "ADMIN");
    // Task22: 같은 실제 계정 부품을 소비하는 시안도 역할 select 대신 사용 상태 칩을 사용합니다.
    await wrapper.get('input[value="ACTIVE"]').setValue();
    expect(wrapper.findAll("tbody tr")).toHaveLength(3);
    await wrapper.get('input[type="search"]').setValue("관리자 박");
    expect(wrapper.findAll("tbody tr")).toHaveLength(1);
    expect(wrapper.text()).toContain("관리자 박");
    await router.push("/preview/admin/records/consultations");
    await flushPromises();
    expect(wrapper.findAll("tbody tr")).toHaveLength(9);
    await chooseOption(wrapper.get('#preview-admin-deletion'), "삭제됨");
    expect(wrapper.findAll("tbody tr")).toHaveLength(1);
    const deletedRow = wrapper.get("tbody tr");
    expect(deletedRow.text()).toContain("합성 고객 가 · 2회");
    expect(deletedRow.text()).toContain("삭제됨 · 예시");
    expect(deletedRow.text()).toContain("합성 중복 접수 정리 예시");
    expect(deletedRow.find("button").text()).toBe("삭제 정보 보기");
    await deletedRow.get("button").trigger("click");
    const info = bodyGet('[role="dialog"]');
    expect(info.text()).toContain("상담 삭제 정보");
    expect(info.text()).toContain("관리자 박");
    expect(info.text()).toContain("2026-09-24 11:00");
    expect(info.text()).not.toContain("상담 삭제 확인");
    // 재검토 P3: 모달이 열린 동안 배경은 inert라 사용자가 조작할 수 없습니다. 먼저 닫고 배경이 다시 열린 뒤 필터를 바꿉니다.
    await bodyButton("닫기").trigger("click");
    await flushPromises();
    expect(bodyFind('[role="dialog"]')).toBeNull();
    expect(appRoot().hasAttribute("inert")).toBe(false);
    await chooseOption(wrapper.get('#preview-admin-deletion'), "일반");
    expect(wrapper.findAll("tbody tr")).toHaveLength(8);
    expect(wrapper.text()).not.toContain("합성 중복 접수 정리 예시");
    await chooseOption(wrapper.get('#preview-admin-deletion'), "전체");
    expect(wrapper.findAll("tbody tr")).toHaveLength(9);
    expect(wrapper.text()).toContain("합성 중복 접수 정리 예시");
  });

  // 상담 목록(T06부터 실제 API)과 환자 회차(T05)는 서버가 삭제된 상담을 빼고 돌려줍니다(api-core 테스트·consultations:check-local).

  it("shows unsubmitted type as unselected in the work header and questionnaire", async () => {
    const work = await open(ConsultationWorkPage, "/consultations/c-101/questionnaire");
    const typeTerm = work.wrapper.findAll("dt").find((item) => item.text() === "고객 선택 유형")!;
    expect(typeTerm.element.nextElementSibling?.textContent).toBe("고객 미선택");
    expect(work.wrapper.get(".page-heading").text()).toContain("고객 미선택");
    expect(work.wrapper.get(".summary-panel").text()).toContain("고객 미선택");
  });

  it("uses current user for read-only and editable consultation states", async () => {
    const readonly = await open(ConsultationWorkPage, "/consultations/c-103/visit");
    expect(readonly.wrapper.text()).toContain("조회 전용 · 담당자만 수정할 수 있습니다");
    const editable = await open(ConsultationWorkPage, "/consultations/c-101/questionnaire");
    expect(editable.wrapper.get(".context-strip").text()).toContain("담당 시술자 김 · 수정 가능");
    expect(editable.wrapper.text()).not.toContain("조회 전용 · 담당자만 수정할 수 있습니다");
    const admin = await open(ConsultationWorkPage, "/consultations/c-101/result", "ADMIN");
    expect(admin.wrapper.text()).toContain("최종확정 권한 없음");
  });

  it("distinguishes optional, required, and unknown footprint status", async () => {
    // 좌우 발도장 칸을 묶는 영역 제목 옆에 한 번만 표시합니다.
    const requirement = (wrapper: ReturnType<typeof mount>) => wrapper.get('section[aria-labelledby="footprint-title"] .surface-heading .status-badge').text();
    const nail = await open(ConsultationWorkPage, "/consultations/c-105/media");
    expect(requirement(nail.wrapper)).toBe("발도장 선택");
    const pain = await open(ConsultationWorkPage, "/consultations/c-102/media");
    expect(requirement(pain.wrapper)).toBe("발도장 기본 필요");
    expect(pain.wrapper.findAll('section[aria-labelledby="footprint-title"] .media-slot')).toHaveLength(2);
    const unknown = await open(ConsultationWorkPage, "/consultations/c-101/media");
    expect(requirement(unknown.wrapper)).toBe("발도장 유형 확인 후 결정");
  });

  it("keeps unconfigured analysis and no-measurement example visible", async () => {
    const analysis = await open(ConsultationWorkPage, "/consultations/c-101/analysis");
    expect(analysis.wrapper.text()).toContain("발도장 분석 방식 준비 중");
    expect(analysis.wrapper.text()).toContain("측정값 없음");
    expect(analysis.wrapper.text()).not.toMatch(/\d+(\.\d+)?\s?(mm|점|%)/);
    await chooseOption(analysis.wrapper.get('.run-history [role="combobox"]'), "완료 구조 예시");
    expect(analysis.wrapper.text()).toContain("측정값 없음");
    const result = await open(ConsultationWorkPage, "/consultations/c-101/result");
    expect(result.wrapper.text()).toContain("현재 승인된 AI 결과는 없습니다");
    expect(result.wrapper.text()).toContain("미구성이며 측정값 없음");
  });

});

describe("T04B registration, intake, and admin flows", () => {
  // 접수 화면의 환자 찾기·링크 상태별 행동은 T06부터 실제 API 기준으로 components/consultations/ConsultationsPage.test.ts에서 확인합니다.

  it("keeps the intake return path for registration opened from intake and says it returns to intake with the new patient", async () => {
    const { wrapper } = await open(PatientsPage, "/patients/new?from=intake");
    expect(wrapper.text()).toContain("등록을 마치면 상담 접수로 돌아가 이 고객을 선택합니다");
    expect(wrapper.get(".action-bar .primary-button").text()).toBe("고객 등록");
    expect(wrapper.get(".action-bar a").attributes("href")).toBe("/consultations/new");
    expect(wrapper.find("#register-birth-year").exists()).toBe(true);
    expect(wrapper.find('input[value="AGE"]').exists()).toBe(false);
    const general = await open(PatientsPage, "/patients/new");
    expect(general.wrapper.get(".action-bar .primary-button").text()).toContain("고객 등록");
    expect(general.wrapper.get(".action-bar a").attributes("href")).toBe("/patients");
  });

  it("hides deleted synthetic work consultations from practitioners and opens them read-only for administrators", async () => {
    // 합성 시안 상담 작업 화면의 판정입니다. 실제 접수 상세(T06)는 서버가 삭제된 상담을 404로 답합니다.
    const practitioner = await open(ConsultationWorkPage, "/consultations/c-106-deleted/questionnaire");
    expect(practitioner.router.currentRoute.value.path).toBe("/404");
    const admin = await open(ConsultationWorkPage, "/consultations/c-106-deleted/questionnaire", "ADMIN");
    expect(admin.router.currentRoute.value.path).toBe("/consultations/c-106-deleted/questionnaire");
    expect(admin.wrapper.text()).toContain("삭제된 상담 · 조회 전용");
  });

  it("focuses the account side panel, closes on Escape, and returns focus to the row action", async () => {
    const { wrapper } = await open(AdminPage, "/admin/users", "ADMIN");
    const trigger = wrapper.get<HTMLButtonElement>('button[aria-label="시술자 이 계정 관리"]');
    trigger.element.focus();
    await trigger.trigger("click");
    await flushPromises();
    const dialog = bodyGet('[role="dialog"]');
    expect(dialog.attributes("aria-modal")).toBe("true");
    expect(dialog.attributes("aria-label")).toBe("시술자 이 계정");
    expect(document.activeElement).toBe(dialog.element);
    expect(dialog.text()).toContain("practitioner.lee");
    expect(dialog.text()).toContain("계정 사용 중지");
    expect(dialog.text()).toContain("비밀번호 초기화");
    await dialog.trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(bodyFind('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger.element);
  });
});
