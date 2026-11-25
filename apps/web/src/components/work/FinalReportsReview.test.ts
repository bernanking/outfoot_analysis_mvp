import { computed, ref } from "vue";
import { createPinia } from "pinia";
import { mount, flushPromises } from "@vue/test-utils";
import PrimeVue from "primevue/config";
import { createRouter, createMemoryHistory } from "vue-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { aiJobSchema, type FinalReportsResponse } from "@outfoot/contracts";
import { signInForTest } from "../../test/session";
import { appRoot, bodyFind, bodyGet, chooseOption } from "../../test/dom";
import { workFixture, workId } from "../../test/workFixtures";
import { analysisJob } from "../../test/analysisJobs";
import { finalResponse, savedFinalDraft, finalRevision, revisionId } from "../../test/finalReports";
import { listFinalReports, saveFinalDraft, finalizeReport } from "../../services/finalReports";
import { listAiJobs } from "../../services/aiJobs";
import { ApiError } from "../../services/http";
import { useFinalReportRequestsStore, type PendingFinalRequest } from "../../stores/finalReportRequests";
import { useSessionStore } from "../../stores/session";
import { workspaceKey } from "../workspace/context";
import { formatDateTime } from "../patients/patientFormat";
import FinalReportsPanel from "./FinalReportsPanel.vue";
vi.mock("../../services/finalReports", () => ({ listFinalReports: vi.fn(), saveFinalDraft: vi.fn(), finalizeReport: vi.fn() }));
vi.mock("../../services/aiJobs", () => ({ listAiJobs: vi.fn() }));
const wrappers: ReturnType<typeof mount>[] = [];
beforeEach(() => { vi.clearAllMocks(); vi.mocked(listAiJobs).mockResolvedValue({ version: 3, canRequest: true, mockEligible: true, jobs: [] }); });
afterEach(() => { wrappers.splice(0).forEach(w => w.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
async function open(patch: Partial<FinalReportsResponse> = {}, pending?: PendingFinalRequest) {
  vi.mocked(listFinalReports).mockResolvedValue(finalResponse(patch));
  const pinia = createPinia(), auth = await signInForTest(pinia);
  if(pending) useFinalReportRequestsStore(pinia).set(workId, pending);
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/:pathMatch(.*)*", component: { template: "<div />" } }] });
  await router.push(`/consultations/${workId}/result`); await router.isReady();
  const workspace = { work: ref(workFixture()), steps: ref(null), stepsLoading: ref(false), definitionSupported: computed(() => true), reloadSteps: vi.fn(), refreshWork: vi.fn() };
  const w = mount(FinalReportsPanel, { attachTo: appRoot(), props: { consultationId: workId }, global: { plugins: [pinia, router, PrimeVue], provide: { [workspaceKey as symbol]: workspace } } });
  wrappers.push(w); await flushPromises(); return { w, pinia, auth, router, workspace };
}
it("결론 미선택이면 본문 입력을 숨긴다", async () => {
  const { w } = await open(); expect(w.findAll("textarea")).toHaveLength(0); expect(w.findAll('[data-test="decision"] input')).toHaveLength(4);
});
it("조회 전용은 입력과 새 개정/저장 행동 없이 담당 시술자 안내와 이력만 제공한다", async () => {
  const { w } = await open({ canEdit: false }); expect(w.findAll("textarea")).toHaveLength(0); expect(w.find('[data-test="save"]').exists()).toBe(false);
  expect(w.text()).toContain("담당 시술자가 작성·확정합니다"); expect(w.text()).not.toContain("먼저 초안을 저장해 주세요");
});
it("소비된 초안은 잠그며 과거 선택과 무관하게 현재 확정본에서 명시적 새 개정을 시작한다", async () => {
  const { w } = await open({ revisions: [finalRevision(1), finalRevision(2)], currentRevisionId: revisionId(2), draft: savedFinalDraft("ON_HOLD", {}, { consumedBy: revisionId(2) }), blockingReasons: ["DRAFT_CONSUMED"] });
  expect(w.findAll("textarea")).toHaveLength(0); expect(w.text()).toContain("확정 r2");
  await chooseOption(w.get('[role="combobox"][aria-label="확정 개정 선택"]'), `개정 1 · 이전 개정 · ${formatDateTime(finalRevision(1).finalizedAt)}`);
  await w.get('[data-test="new-revision"]').trigger("click"); expect(w.get<HTMLTextAreaElement>('[data-test="summary"]').element.value).toBe("과거 고객 안내 2");
  expect(w.get('[data-field="revisionReason"]').text()).toContain("필수"); expect(saveFinalDraft).not.toHaveBeenCalled();
});
it("미소비 개정 초안이 확정본보다 우선이고 새 개정 버튼은 없다", async () => {
  const { w } = await open({ revisions: [finalRevision()], currentRevisionId: revisionId(1), draft: savedFinalDraft("ON_HOLD", { revisionReason: "저장된 개정 사유" }, { baseRevisionId: revisionId(1) }), blockingReasons: [] });
  expect(w.get<HTMLTextAreaElement>('[data-test="summary"]').element.value).toBe("저장된 합성 고객 요약"); expect(w.find('[data-test="new-revision"]').exists()).toBe(false);
  expect(w.findAll('button').filter(b => b.text() === "새 개정 작성")).toHaveLength(0);
});
it("관리 방향이 있는 결론 전환은 취소로 원상 유지하고 확인만으로 저장하지 않는다", async () => {
  const draft = savedFinalDraft("CARE_PLANNED"); draft.content.customer.direction = "편집 관리 방향";
  const { w } = await open({ draft, blockingReasons: [] });
  expect(w.findAll('[data-test="decision"] input')).toHaveLength(4);
  await w.get('[data-test="decision"] input[value="REFER_MEDICAL"]').setValue(true);
  expect(bodyGet('[role="alertdialog"]').text()).toContain("관리 방향 입력을 지울까요?");
  await bodyGet('[role="alertdialog"] .secondary-button').trigger("click"); await flushPromises();
  expect(w.get<HTMLInputElement>('input[value="CARE_PLANNED"]').element.checked).toBe(true);
  expect(w.get<HTMLTextAreaElement>('#final-direction').element.value).toBe("편집 관리 방향");
  await w.get('input[value="REFER_MEDICAL"]').setValue(true); await bodyGet('[data-test="confirm"]').trigger("click"); await flushPromises();
  expect(w.find('#final-direction').exists()).toBe(false); expect(saveFinalDraft).not.toHaveBeenCalled();
  vi.mocked(saveFinalDraft).mockRejectedValue(new Error("offline")); await w.get('[data-test="save"]').trigger("click"); await flushPromises();
  expect(vi.mocked(saveFinalDraft).mock.calls[0]![1].content).toMatchObject({ decision: "REFER_MEDICAL", customer: { direction: "" } });
});
it("숨겨진 불일치 관리 방향을 명시적으로 정리하고 고객 미리보기는 내부 메모를 제외한다", async () => {
  const draft = savedFinalDraft(); draft.content.customer.direction = "남은 관리 방향";
  const { w } = await open({ draft, blockingReasons: ["SPECIAL_CLOSURE_CARE_BLOCKED"] });
  expect(w.find('[data-test="blocker-SPECIAL_CLOSURE_CARE_BLOCKED"]').exists()).toBe(true);
  const blocker = w.get('[data-test="blocker-SPECIAL_CLOSURE_CARE_BLOCKED"]'); expect(blocker.text()).toContain("남은 관리 방향");
  await blocker.get('button').trigger('click'); expect(w.text()).toContain("저장하지 않은 변경"); expect(saveFinalDraft).not.toHaveBeenCalled();
  const preview = w.get('.customer-preview'); expect(preview.text()).toContain("합성 고객 주의 안내"); expect(preview.text()).not.toContain("내부 합성 메모");
});
it("확정 창은 저장된 고객 안내/대상과 체크를 쓰고 기술 ID는 접는다", async () => {
  const { w } = await open({ draft: savedFinalDraft(), blockingReasons: [] });
  await w.get('[data-test="finalize"]').trigger('click'); await flushPromises();
  expect(bodyFind('[role="alertdialog"]')).not.toBeNull(); const dialog = bodyGet('[role="alertdialog"]');
  for (const text of ["합성 환자 다", "1회", "보류", "저장된 합성 고객 요약"]) expect(dialog.text()).toContain(text);
  expect(dialog.get('[data-test="confirm"]').attributes('disabled')).toBeDefined();
  const visible = dialog.element.cloneNode(true) as HTMLElement; visible.querySelectorAll('details').forEach(d => d.remove());
  expect(visible.textContent).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/); expect(document.querySelector('#app')?.hasAttribute('inert')).toBe(true);
});
it.each(["CARE_PLANNED", "NEEDS_MORE_INFO", "REFER_MEDICAL", "ON_HOLD"] as const)("%s의 필수 표시·기존 값 보존·미리보기 순서", async decision => {
  const { w } = await open(); await w.get(`input[value="${decision}"]`).setValue(true);
  const special = decision === "REFER_MEDICAL" || decision === "ON_HOLD";
  expect(w.find('#final-closureReason').exists()).toBe(special); expect(w.find('#final-direction').exists()).toBe(!special); expect(w.find('#final-sourceRunId').exists()).toBe(!special);
  expect(w.get('#final-summary').attributes('aria-required')).toBe('true'); expect(w.get('#final-precautions').attributes('aria-required')).toBe('true');
  expect(w.get('#final-followUpReason').attributes('aria-required')).toBe('true');
  await w.get('#final-followUpDate').setValue('2026-12-01'); expect(w.get('#final-followUpReason').attributes('aria-required')).toBe('false');
  await w.get('#final-followUpReason').setValue('보존할 미정 사유'); await w.get('#final-followUpDate').setValue('');
  expect(w.get('#final-followUpDate').attributes('aria-required')).toBe('false'); expect(w.get<HTMLTextAreaElement>('#final-followUpReason').element.value).toBe('보존할 미정 사유');
  const fields = w.get('[data-test="final-fields"]').element, preview = w.get('.customer-preview').element;
  expect(fields.compareDocumentPosition(preview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const ids = w.findAll('[id]').map(node => node.attributes('id')); expect(new Set(ids).size).toBe(ids.length);
});
it("결론을 바꾸거나 접어도 다른 입력과 원본은 지우지 않는다", async () => {
  const draft = savedFinalDraft(), snapshot = JSON.stringify(draft); const { w } = await open({ draft });
  await w.get('input[value="CARE_PLANNED"]').setValue(true); await w.get('input[value="ON_HOLD"]').setValue(true);
  expect(w.get<HTMLTextAreaElement>('#final-closureReason').element.value).toBe(draft.content.closureReason);
  expect(w.get<HTMLTextAreaElement>('#final-internalConclusion').element.value).toBe(draft.content.internalConclusion);
  expect(w.text()).not.toContain('저장하지 않은 변경 있음'); expect(JSON.stringify(draft)).toBe(snapshot);
});
it("숨겨진 참조 AI 오류는 details를 열어 실제 선택 칸으로 초점을 옮긴다", async () => {
  const draft = savedFinalDraft('REFER_MEDICAL', { sourceRunId: revisionId(7) });
  const { w } = await open({ draft, blockingReasons: ['AI_UNAVAILABLE', 'SOURCE_CHANGED', 'SOURCE_STALE', 'CONSULTATION_NOT_READY'] });
  expect(w.get<HTMLDetailsElement>('[data-test="source-fields"]').element.open).toBe(false);
  await w.get('[data-test="blocker-AI_UNAVAILABLE"] button').trigger('click'); await flushPromises();
  expect(w.get<HTMLDetailsElement>('[data-test="source-fields"]').element.open).toBe(true); expect(document.activeElement?.id).toBe('final-sourceRunId');
  expect(w.get('#final-sourceRunId[role="combobox"]').text()).toBe('기존 참조 · 현재 조회에서 확인 불가');
  await chooseOption(w.get('#final-sourceRunId'), '참조 없음');
  expect(w.get('#final-sourceRunId').text()).toBe('참조 없음');
  expect(w.get('[data-test="blocker-SOURCE_STALE"] a').attributes('href')).toBe(`/consultations/${workId}/analysis`);
  expect(w.get('[data-test="blocker-CONSULTATION_NOT_READY"] a').attributes('href')).toBe(`/consultations/${workId}/visit`);
});
it("결론 미선택 오류는 실제 결론 그룹으로 이동하고 없는 개정 사유에는 죽은 링크가 없다", async () => {
  const { w } = await open({ blockingReasons: ['REVIEW_FIELDS_REQUIRED', 'REVISION_REASON_REQUIRED'] });
  await w.get('[data-test="blocker-REVIEW_FIELDS_REQUIRED"] button').trigger('click'); await flushPromises(); expect(document.activeElement?.id).toBe('final-decision');
  await w.get('input[value="ON_HOLD"]').setValue(true);
  expect(w.get('[data-test="blocker-REVISION_REASON_REQUIRED"]').find('button,a').exists()).toBe(false);
});
it("편집 미리보기/저장 초안/선택한 과거 개정은 섞이지 않고 미저장 입력은 확정 검토를 막는다", async () => {
  const draft = savedFinalDraft('ON_HOLD', {}, { baseRevisionId: revisionId(2) });
  const { w, workspace } = await open({ draft, currentRevisionId: revisionId(2), revisions: [finalRevision(2), finalRevision(1)], blockingReasons: [] });
  await chooseOption(w.get('[role="combobox"][aria-label="확정 개정 선택"]'), `개정 1 · 이전 개정 · ${formatDateTime(finalRevision(1).finalizedAt)}`);
  await w.get('[data-test="summary"]').setValue('미저장 고객 요약');
  expect(w.get('.customer-preview').text()).toContain('미저장 고객 요약'); expect(w.get('[data-test="finalize"]').attributes('disabled')).toBeDefined();
  const history = w.get('[data-test="revision-history"]'); expect(history.text()).toContain('과거 고객 안내 1'); expect(history.text()).toContain('확정 당시 고객 1'); expect(history.text()).not.toContain(workspace.work.value.consultation.patient.name);
  expect(history.get('a').attributes('href')).toContain(`revision=${revisionId(1)}`);
  await w.get('[data-test="summary"]').setValue(draft.content.customer.summary); await w.get('[data-test="finalize"]').trigger('click'); await flushPromises();
  const dialog = bodyGet('[role="alertdialog"]'); expect(dialog.text()).toContain(draft.content.customer.summary); expect(dialog.text()).not.toContain('과거 고객 안내 1');
  expect(finalizeReport).not.toHaveBeenCalled();
});
it("확정 처리 중 Esc/취소/Tab·중복 클릭을 보호하고 응답 유실 뒤 같은 FINALIZE CAS로 재확인한다", async () => {
  let reject!: (e: Error) => void; vi.mocked(finalizeReport).mockImplementationOnce(() => new Promise((_, no) => { reject = no; })).mockRejectedValue(new Error('offline'));
  const { w } = await open({ draft: savedFinalDraft(), blockingReasons: [] });
  await w.get('[data-test="finalize"]').trigger('click'); await flushPromises();
  const dialog = bodyGet('[role="alertdialog"]'); await dialog.get('input[type="checkbox"]').setValue(true); await dialog.get('[data-test="confirm"]').trigger('click'); await flushPromises();
  expect(dialog.get('input').attributes('disabled')).toBeDefined(); expect(dialog.get('.secondary-button').attributes('disabled')).toBeDefined();
  await dialog.trigger('keydown', { key: 'Escape' }); expect(bodyFind('[role="alertdialog"]')).not.toBeNull();
  const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }); dialog.element.dispatchEvent(tab); expect(tab.defaultPrevented).toBe(true); expect(document.activeElement).toBe(dialog.get('summary').element); // 처리 중에도 기술 정보 열기는 가능, 변경/취소는 금지
  await dialog.get('[data-test="confirm"]').trigger('click'); expect(finalizeReport).toHaveBeenCalledTimes(1);
  const first = structuredClone(vi.mocked(finalizeReport).mock.calls[0]![1]); reject(new Error('lost')); await flushPromises();
  expect(bodyFind('[role="alertdialog"]')).toBeNull(); expect(document.querySelector('#app')?.hasAttribute('inert')).toBe(false);
  await w.get('[data-test="recover"]').trigger('click'); await flushPromises(); expect(vi.mocked(finalizeReport).mock.calls[1]![1]).toEqual(first); expect(first).not.toHaveProperty('content');
});
it("SAVE 결과 불명에서 재조회/권한 상실 후에도 같은 본문·버전·키를 복구한다", async () => {
  vi.mocked(saveFinalDraft).mockRejectedValue(new Error('offline'));
  const { w, pinia } = await open({ draft: savedFinalDraft(), blockingReasons: [] }); await w.get('[data-test="summary"]').setValue('응답 유실 입력'); await w.get('[data-test="save"]').trigger('click'); await flushPromises();
  const first = structuredClone(vi.mocked(saveFinalDraft).mock.calls[0]![1]);
  vi.mocked(listFinalReports).mockResolvedValue(finalResponse({ version: 99, draft: savedFinalDraft('REFER_MEDICAL'), canEdit: false, blockingReasons: [] }));
  await w.get('[data-test="refresh"]').trigger('click'); await flushPromises();
  expect(w.find('[data-test="save"]').exists()).toBe(false); expect(w.find('[data-test="recover"]').exists()).toBe(true);
  vi.mocked(saveFinalDraft).mockRejectedValue(new ApiError(403, 'FORBIDDEN')); await w.get('[data-test="recover"]').trigger('click'); await flushPromises();
  expect(vi.mocked(saveFinalDraft).mock.calls[1]![1]).toEqual(first); expect(useFinalReportRequestsStore(pinia).pending[workId]?.body).toEqual(first);
});
it("같은 로그인 재진입의 미해결 SAVE는 새 조회값 대신 원래 요청 입력을 고정한다", async () => {
  const content = savedFinalDraft().content;
  const pending: PendingFinalRequest = { kind: 'SAVE', body: { idempotencyKey: revisionId(8), version: 3, draftVersion: 2, baseRevisionId: revisionId(1), content } };
  const newer = savedFinalDraft('REFER_MEDICAL'); newer.content.customer.summary = '다른 작성자의 새 초안';
  const { w } = await open({ version: 10, draft: newer, currentRevisionId: revisionId(1), revisions: [finalRevision()] }, pending);
  expect(w.attributes('data-mode')).toBe('RECOVERY'); expect(w.get<HTMLTextAreaElement>('[data-test="summary"]').element.value).toBe(content.customer.summary);
  expect(w.get('[data-test="final-fields"]').attributes('disabled')).toBeDefined();
  vi.mocked(saveFinalDraft).mockRejectedValue(new Error('offline')); await w.get('[data-test="recover"]').trigger('click'); await flushPromises(); expect(vi.mocked(saveFinalDraft).mock.calls[0]![1]).toEqual(pending.body);
});
it("409는 결과 불명과 구분하고 편집/기준 버전을 보존한다", async () => {
  vi.mocked(saveFinalDraft).mockRejectedValue(new ApiError(409, 'VERSION_CONFLICT'));
  const { w, pinia } = await open({ draft: savedFinalDraft(), blockingReasons: [] }); await w.get('[data-test="summary"]').setValue('충돌 전 입력'); await w.get('[data-test="save"]').trigger('click'); await flushPromises();
  expect(w.text()).toContain('다른 변경이 먼저 저장'); expect(useFinalReportRequestsStore(pinia).pending[workId]).toBeUndefined(); expect(w.find('[data-test="recover"]').exists()).toBe(false);
  vi.mocked(listFinalReports).mockResolvedValue(finalResponse({ version: 8, draft: savedFinalDraft(), blockingReasons: [] })); await w.get('[data-test="refresh"]').trigger('click'); await flushPromises();
  expect(w.get<HTMLTextAreaElement>('[data-test="summary"]').element.value).toBe('충돌 전 입력'); await w.get('[data-test="save"]').trigger('click'); await flushPromises();
  expect(vi.mocked(saveFinalDraft).mock.calls[1]![1]).toMatchObject({ version: 3, draftVersion: 2, content: { customer: { summary: '충돌 전 입력' } } });
});
it("새 개정 저장 성공은 초안 모드로 전환하고 변경 알림을 한 번 보낸다", async () => {
  const rev = finalRevision(), draft = savedFinalDraft('ON_HOLD', { revisionReason: '새 개정 사유' }, { baseRevisionId: rev.id, version: 3 });
  const { w } = await open({ revisions: [rev], currentRevisionId: rev.id, draft: savedFinalDraft('ON_HOLD', {}, { consumedBy: rev.id }), blockingReasons: ['DRAFT_CONSUMED'] });
  await w.get('[data-test="new-revision"]').trigger('click'); await w.get('#final-revisionReason').setValue('새 개정 사유');
  vi.mocked(saveFinalDraft).mockResolvedValue({ consultationId: workId, replayed: false, draft, revision: null });
  vi.mocked(listFinalReports).mockResolvedValue(finalResponse({ draft, version: 4, revisions: [rev], currentRevisionId: rev.id, blockingReasons: [] }));
  await w.get('[data-test="save"]').trigger('click'); await flushPromises(); expect(w.attributes('data-mode')).toBe('DRAFT'); expect(w.emitted('changed')).toHaveLength(1);
  expect(w.text()).not.toContain('저장하지 않은 변경 있음'); expect(w.find('[data-test="new-revision"]').exists()).toBe(false);
});
it("편집 중 경로 이동은 이탈 확인으로 막고 세션 종료는 모달·입력·요청을 지운다", async () => {
  const { w, router, pinia, auth } = await open({ draft: savedFinalDraft(), blockingReasons: [] });
  await w.get('[data-test="summary"]').setValue('입력'); await router.push('/consultations'); await flushPromises();
  expect(router.currentRoute.value.path).toContain('/result'); expect(bodyGet('[role="dialog"]').text()).toContain('저장하지 않은 최종본');
  await bodyGet('[role="dialog"] .secondary-button').trigger('click'); await flushPromises();
  await w.get('[data-test="summary"]').setValue(savedFinalDraft().content.customer.summary); await w.get('[data-test="finalize"]').trigger('click'); await flushPromises(); expect(bodyFind('[role="alertdialog"]')).not.toBeNull();
  useSessionStore(pinia).expire('ACCOUNT_DISABLED', auth.stored()!.accessToken); await flushPromises();
  expect(bodyFind('[role="alertdialog"]')).toBeNull(); expect(w.find('[data-test="summary"]').exists()).toBe(false); expect(document.querySelector('#app')?.hasAttribute('inert')).toBe(false);
  expect(useFinalReportRequestsStore(pinia).pending).toEqual({});
});
it("확정 창 열린 채 언마운트하면 층과 inert가 남지 않는다", async () => {
  const { w } = await open({ draft: savedFinalDraft(), blockingReasons: [] }); await w.get('[data-test="finalize"]').trigger('click'); await flushPromises();
  w.unmount(); wrappers.splice(wrappers.indexOf(w), 1); await flushPromises(); expect(document.querySelectorAll('.modal-layer')).toHaveLength(0); expect(document.querySelector('#app')?.hasAttribute('inert')).toBe(false);
});
it("새 개정 저장 성공 뒤 조회 실패라도 시작 화면 상태를 종료하고 다시 조회를 안내한다", async () => {
  const rev = finalRevision(); const { w } = await open({ currentRevisionId: rev.id, revisions: [rev], draft: null, blockingReasons: [] });
  await w.get('[data-test="new-revision"]').trigger('click');
  vi.mocked(saveFinalDraft).mockResolvedValue({ consultationId: workId, replayed: false, draft: savedFinalDraft(), revision: null }); vi.mocked(listFinalReports).mockRejectedValue(new Error('offline'));
  await w.get('[data-test="save"]').trigger('click'); await flushPromises();
  expect(w.attributes('data-mode')).not.toBe('NEW_REVISION'); expect(w.text()).toContain('최신 상태 확인 실패'); expect(w.get('[data-test="refresh"]').attributes('disabled')).toBeUndefined();
});
it("참조 AI의 mock/오래됨/실패 설명은 원본 details가 닫혀도 읽을 수 있다", async () => {
  const job = aiJobSchema.parse(analysisJob('ai', 'FAILED', { currentness: 'STALE' }));
  job.errorCode = 'SAFETY_REFUSAL';
  if(job.result?.error) job.result.error.code = 'SAFETY_REFUSAL';
  vi.mocked(listAiJobs).mockResolvedValue({ version: 3, canRequest: true, mockEligible: false, jobs: [aiJobSchema.parse(job)] });
  const { w } = await open({ mockEligible: false, draft: savedFinalDraft('REFER_MEDICAL', { sourceRunId: job.id }, { basis: { ...savedFinalDraft().basis, dataOrigin: 'UNVERIFIED' } }), blockingReasons: ['AI_UNAVAILABLE'] });
  const visible = w.element.cloneNode(true) as HTMLElement; visible.querySelectorAll('details').forEach(d => d.remove());
  expect(visible.textContent).toContain('합성 mock'); expect(visible.textContent).toContain('입력 변경됨 · 확정에 사용 불가'); expect(visible.textContent).toContain('안전상 이유로 거부');
});
it("확정 성공은 원본 개정을 보존하고 새 현재 개정으로 잠그며 인쇄 링크를 구분한다", async () => {
  const old = finalRevision(), next = finalRevision(2), snapshot = JSON.stringify(old);
  const draft = savedFinalDraft('ON_HOLD', { revisionReason: '합성 새 개정' }, { baseRevisionId: old.id });
  const { w } = await open({ currentRevisionId: old.id, revisions: [old], draft, blockingReasons: [] });
  vi.mocked(finalizeReport).mockResolvedValue({ consultationId: workId, replayed: false, draft: { ...draft, consumedBy: next.id }, revision: next });
  vi.mocked(listFinalReports).mockResolvedValue(finalResponse({ version: 4, currentRevisionId: next.id, revisions: [next, old], draft: { ...draft, consumedBy: next.id }, blockingReasons: ['DRAFT_CONSUMED'] }));
  await w.get('[data-test="finalize"]').trigger('click'); await bodyGet('[role="alertdialog"] input').setValue(true); await bodyGet('[data-test="confirm"]').trigger('click'); await flushPromises();
  expect(w.attributes('data-mode')).toBe('LOCKED'); expect(w.text()).toContain('확정 r2');
  // 기존 선택 ID 유지: 확정 성공이 과거 이력 선택을 몰래 바꾸지 않습니다.
  expect(w.get('[data-test="revision-history"] a').attributes('href')).toContain(`revision=${old.id}`);
  await chooseOption(w.get('[role="combobox"][aria-label="확정 개정 선택"]'), `개정 2 · 현재 확정본 · ${formatDateTime(next.finalizedAt)}`); expect(w.get('[data-test="revision-history"] a').attributes('href')).toContain(`revision=${next.id}`);
  expect(vi.mocked(finalizeReport).mock.calls[0]![1]).toMatchObject({ version: 3, draftVersion: 2, baseRevisionId: old.id, reviewed: true });
  expect(w.emitted('changed')).toHaveLength(1); expect(JSON.stringify(old)).toBe(snapshot); expect(bodyFind('[role="alertdialog"]')).toBeNull();
  await chooseOption(w.get('[role="combobox"][aria-label="확정 개정 선택"]'), `개정 1 · 이전 개정 · ${formatDateTime(old.finalizedAt)}`); expect(w.get('[data-test="revision-history"]').text()).toContain('과거 고객 안내 1');
});
it("저장 진행 중 세션 종료는 pending을 비우고 늦은 응답을 버린다", async () => {
  let resolve!: (r: Awaited<ReturnType<typeof saveFinalDraft>>) => void; vi.mocked(saveFinalDraft).mockImplementation(() => new Promise(yes => { resolve = yes; }));
  const { w, pinia, auth } = await open({ draft: savedFinalDraft(), blockingReasons: [] }); await w.get('[data-test="save"]').trigger('click');
  expect(useFinalReportRequestsStore(pinia).pending[workId]).toBeDefined();
  useSessionStore(pinia).expire('ACCOUNT_DISABLED', auth.stored()!.accessToken); await flushPromises();
  expect(useFinalReportRequestsStore(pinia).pending).toEqual({}); const readsAfterExpiry = vi.mocked(listFinalReports).mock.calls.length; resolve({ consultationId: workId, replayed: false, draft: savedFinalDraft(), revision: null }); await flushPromises();
  expect(w.emitted('changed')).toBeUndefined(); expect(w.find('[data-test="summary"]').exists()).toBe(false); expect(listFinalReports).toHaveBeenCalledTimes(readsAfterExpiry);
});
it("편집 중 재조회 뒤 입력을 되돌려도 다른 저장 초안과 이전 CAS를 섞어 확정 검토하지 않는다", async () => {
  const draft = savedFinalDraft(), { w } = await open({ draft, blockingReasons: [] });
  await w.get('[data-test="summary"]').setValue('편집 중');
  const newer = savedFinalDraft('REFER_MEDICAL', {}, { version: 3 });
  vi.mocked(listFinalReports).mockResolvedValue(finalResponse({ version: 4, draft: newer, blockingReasons: [] }));
  await w.get('[data-test="refresh"]').trigger('click'); await flushPromises();
  await w.get('[data-test="summary"]').setValue(draft.content.customer.summary);
  expect(w.text()).not.toContain('저장하지 않은 변경 있음'); expect(w.get('[data-test="finalize"]').attributes('disabled')).toBeDefined();
  expect(w.text()).toContain('저장 기준이 바뀌었습니다'); expect(finalizeReport).not.toHaveBeenCalled();
  await w.get('[data-test="refresh"]').trigger('click'); await flushPromises(); await w.get('[data-test="finalize"]').trigger('click'); await flushPromises();
  expect(bodyGet('[role="alertdialog"]').text()).toContain('의료기관 우선');
  vi.mocked(finalizeReport).mockRejectedValue(new Error('offline')); await bodyGet('[role="alertdialog"] input').setValue(true); await bodyGet('[data-test="confirm"]').trigger('click'); await flushPromises();
  expect(vi.mocked(finalizeReport).mock.calls[0]![1]).toMatchObject({ version: 4, draftVersion: 3 });
});

// Claude P3 보완: 실제 패널/Pinia/라우터를 재사용하고 외부 서비스만 대역으로 둡니다.
it("P3-1 보류에서 일반 결론으로 바꾼 뒤 남은 종결 사유를 명시적으로 지워 저장한다", async () => {
  const draft = savedFinalDraft(), original = JSON.stringify(draft);
  const { w } = await open({ draft, blockingReasons: [] });
  await w.get('#final-closureReason').setValue('편집한 종결 사유');
  await w.get('input[value="CARE_PLANNED"]').setValue(true);
  expect(w.find('[data-test="remaining-closure"]').exists()).toBe(true);
  const notice = w.get('[data-test="remaining-closure"]'); expect(notice.text()).toContain('남은 종결 사유 확인'); expect(notice.text()).toContain('편집한 종결 사유');
  await notice.get('button').trigger('click'); expect(saveFinalDraft).not.toHaveBeenCalled(); expect(finalizeReport).not.toHaveBeenCalled();
  expect(w.find('[data-test="remaining-closure"]').exists()).toBe(false);
  vi.mocked(saveFinalDraft).mockRejectedValue(new Error('offline')); await w.get('[data-test="save"]').trigger('click'); await flushPromises();
  expect(vi.mocked(saveFinalDraft).mock.calls[0]![1]).toMatchObject({ version: 3, draftVersion: 2, content: { decision: 'CARE_PLANNED', closureReason: '', internalConclusion: draft.content.internalConclusion, customer: draft.content.customer } });
  expect(JSON.stringify(draft)).toBe(original);
});
it.each(['ON_HOLD', 'REFER_MEDICAL'] as const)("P3-1 보호: %s 사유를 지우지 않고 돌아오면 입력·필수 표시·서버 안내를 유지한다", async decision => {
  const { w } = await open({ draft: savedFinalDraft(decision), blockingReasons: ['REVIEW_FIELDS_REQUIRED'] });
  await w.get('#final-closureReason').setValue('되돌릴 종결 사유');
  await w.get('input[value="NEEDS_MORE_INFO"]').setValue(true); await w.get(`input[value="${decision}"]`).setValue(true);
  expect(w.get<HTMLTextAreaElement>('#final-closureReason').element.value).toBe('되돌릴 종결 사유'); expect(w.get('[data-field="closureReason"]').text()).toContain('필수');
  expect(w.get('#final-closureReason').attributes('aria-required')).toBe('true'); expect(w.get('[data-test="blocker-REVIEW_FIELDS_REQUIRED"]').text()).toContain('종결 사유');
  expect(w.get('[data-test="finalize"]').attributes('disabled')).toBeDefined(); expect(saveFinalDraft).not.toHaveBeenCalled(); expect(finalizeReport).not.toHaveBeenCalled();
});
it.each(['CARE_PLANNED', 'NEEDS_MORE_INFO'] as const)("P3-1 %s의 저장 초안 검토에 별도 종결 사유를 표시하지 않는다", async decision => {
  const job = aiJobSchema.parse(analysisJob('ai', 'SUCCEEDED'));
  vi.mocked(listAiJobs).mockResolvedValue({ version: 3, canRequest: true, mockEligible: true, jobs: [job] });
  const basis = { ...savedFinalDraft().basis, analysisOrigin: 'MOCK' as const, configuration: job.result!.configuration,
    ai: { jobId: job.id, inputHash: job.inputSnapshotHash, resultVersion: 'ai-result-v1' as const, mode: 'SUMMARY_ONLY' as const, provenance: job.provenance, configuration: job.result!.configuration } };
  const { w } = await open({ draft: savedFinalDraft(decision, { sourceRunId: job.id, closureReason: '이전 종결 사유' }, { basis }), blockingReasons: [] });
  await w.get('[data-test="finalize"]').trigger('click'); await flushPromises();
  const dialog = bodyGet('[role="alertdialog"]'); expect(dialog.text()).not.toContain('별도 종결 사유'); expect(dialog.text()).not.toContain('이전 종결 사유');
  expect(dialog.text()).toContain('저장된 합성 고객 요약'); expect(dialog.text()).toContain('합성 고객 주의 안내'); expect(finalizeReport).not.toHaveBeenCalled();
});
it("P3-1 보호: 특별 종결 검토에는 저장된 종결 사유가 남는다", async () => {
  const { w } = await open({ draft: savedFinalDraft('REFER_MEDICAL'), blockingReasons: [] });
  await w.get('[data-test="finalize"]').trigger('click'); await flushPromises(); expect(bodyGet('[role="alertdialog"]').text()).toContain('별도 종결 사유: 합성 종결 사유');
});
it.each(['SAVE', 'FINALIZE'] as const)("P3-2 %s 복구는 바의 유일한 대표 행동이며 403 뒤 조회 전용에서도 원래 요청을 확인한다", async kind => {
  const cas = { idempotencyKey: revisionId(8), version: 3, draftVersion: 2, baseRevisionId: null };
  const pending: PendingFinalRequest = kind === 'SAVE' ? { kind, body: { ...cas, content: savedFinalDraft().content } } : { kind, body: { ...cas, reviewed: true } };
  const snapshot = JSON.parse(JSON.stringify(pending));
  const method = kind === 'SAVE' ? saveFinalDraft : finalizeReport;
  let reject!: (reason: Error) => void;
  vi.mocked(method).mockImplementation(() => new Promise((_, no) => { reject = no; }));
  const { w, pinia } = await open({ draft: savedFinalDraft(), blockingReasons: [] }, pending);
  const bar = w.get('[data-test="work-action-bar"]');
  expect(bar.findAll('button').map(b => b.text())).toEqual(['같은 요청으로 결과 확인']);
  expect(bar.text()).toContain('저장 결과 확인 필요'); expect(w.findAll('[data-test="recover"]')).toHaveLength(1); expect(w.findAll('button.primary-button')).toHaveLength(1);
  expect(bar.find('[data-test="save"],[data-test="finalize"]').exists()).toBe(false);
  await bar.get('[data-test="recover"]').trigger('click'); expect(bar.get('[data-test="recover"]').attributes('disabled')).toBeDefined();
  await bar.get('[data-test="recover"]').trigger('click'); expect(method).toHaveBeenCalledTimes(1);
  expect(vi.mocked(method).mock.calls[0]![1]).toEqual(snapshot.body);
  reject(new ApiError(403, 'FORBIDDEN')); await flushPromises(); expect(useFinalReportRequestsStore(pinia).pending[workId]).toEqual(snapshot);
  vi.mocked(listFinalReports).mockResolvedValue(finalResponse({ version: 99, canEdit: false, draft: savedFinalDraft(), blockingReasons: [] }));
  await w.get('[data-test="refresh"]').trigger('click'); await flushPromises();
  expect(w.attributes('data-mode')).toBe('READ_ONLY'); expect(w.find('[data-test="work-action-bar"]').exists()).toBe(false);
  expect(w.findAll('[data-test="recover"]')).toHaveLength(1); expect(w.get('[data-test="recover"]').classes()).toContain('primary-button');
  expect(w.find('[data-test="save"],[data-test="finalize"]').exists()).toBe(false);
  vi.mocked(method).mockRejectedValue(new ApiError(403, 'FORBIDDEN'));
  await w.get('[data-test="recover"]').trigger('click'); await flushPromises();
  expect(vi.mocked(method).mock.calls[1]![1]).toEqual(snapshot.body); expect(useFinalReportRequestsStore(pinia).pending[workId]).toEqual(snapshot);
  expect(kind === 'SAVE' ? finalizeReport : saveFinalDraft).not.toHaveBeenCalled();
});
