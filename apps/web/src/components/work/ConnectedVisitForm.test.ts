import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import PrimeVue from "primevue/config";
import { createMemoryHistory, createRouter } from "vue-router";
import { afterEach, expect, it, vi } from "vitest";
import type { ConsultationSubmission, VisitPayload } from "@outfoot/contracts";
import { validateVisitPayload, visitFields, visitFieldVisible, type QuestionnaireAnswers } from "@outfoot/questionnaire-definitions";
import ConnectedVisitForm from "./ConnectedVisitForm.vue";
import { workFixture, workId } from "../../test/workFixtures";
import { appRoot, bodyButton, bodyGet, chooseOption, openOptions } from "../../test/dom";
import { stubMatchMedia } from "../../test/media";
vi.mock("qrcode", () => ({ default: { toDataURL: vi.fn(async () => "data:image/png;base64,c3ludGhldGlj") } }));
const mounted: VueWrapper[] = [];
afterEach(() => { mounted.splice(0).forEach(wrapper => wrapper.unmount()); document.body.innerHTML = ""; });
const visitSubmission = { ...workFixture().submission!, answers: { ...workFixture().submission!.answers, C05: ["출혈", "고름"] } } satisfies ConsultationSubmission;
const visitSubmissionWith = (answers: QuestionnaireAnswers): ConsultationSubmission => ({ ...visitSubmission, answers: { ...visitSubmission.answers, ...answers } });
function draftWith(options: Partial<VisitPayload> = {}): VisitPayload {
  return structuredClone({ completionState: "DRAFT", confirmedTypes: ["NAIL", "PAIN_INSOLE"], fields: {}, additionalAnswers: {}, confirmations: {}, ...options });
}
type Options = Partial<VisitPayload> & { answers?: QuestionnaireAnswers; patientTypes?: VisitPayload["confirmedTypes"]; errors?: Record<string, string>; disabled?: boolean };
async function mountVisitForm(options: Options = {}) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/:pathMatch(.*)*", component: { template: "<div />" } }] });
  await router.push(`/consultations/${workId}/visit`); await router.isReady();
  const submission = visitSubmissionWith({ ...options.answers, ...(options.patientTypes ? { C01: options.patientTypes } : {}) });
  const initial = draftWith(Object.fromEntries(Object.entries(options).filter(([key]) => ["completionState", "confirmedTypes", "fields", "additionalAnswers", "confirmations"].includes(key))));
  const wrapper = mount(ConnectedVisitForm, { props: { draft: initial, submission, disabled: options.disabled ?? false, errors: options.errors ?? {}, cautionIds: [], resetKey: 0, mediaPath: `/consultations/${workId}/media`,
    "onUpdate:draft": (value: VisitPayload) => { void wrapper.setProps({ draft: value }); } }, attachTo: appRoot(), global: { plugins: [router, PrimeVue] } });
  mounted.push(wrapper); return wrapper;
}
function lastDraft(wrapper: Awaited<ReturnType<typeof mountVisitForm>>): VisitPayload { return wrapper.props("draft"); }

it("방문 입력이 잠겨도 촬영 QR은 열 수 있고 방문 값은 바꾸지 않는다", async () => {
  stubMatchMedia(false);
  const wrapper = await mountVisitForm({ disabled: true, fields: { V02: "보존할 합성 방문 값" } });
  await wrapper.setProps({ consultationId: workId });
  const before = JSON.parse(JSON.stringify(lastDraft(wrapper))) as VisitPayload;
  const qr = wrapper.get('[data-test="capture-summary"]').findAll("button").find(button => button.text() === "휴대폰으로 촬영 (QR)")!;
  expect(qr.element.matches(":disabled")).toBe(false);
  (qr.element as HTMLButtonElement).click(); await flushPromises();
  expect(bodyGet('[role="dialog"]').text()).toContain(`/capture/${workId}`);
  await bodyButton("닫기").trigger("click"); await flushPromises();
  const fields = wrapper.findAll(".visit-form input, .visit-form textarea");
  expect(fields.length).toBeGreaterThan(0);
  expect(fields.every(field => field.element.matches(":disabled"))).toBe(true);
  const representative = wrapper.get('#visit-NV01_REP[role="combobox"]');
  expect(representative.attributes("aria-disabled")).toBe("true");
  await representative.trigger("click");
  expect(representative.attributes("aria-expanded")).toBe("false");
  await wrapper.get("#visit-V02").setValue("잠금 중 변경 시도");
  expect(lastDraft(wrapper)).toEqual(before);
});

it("구역 5개와 확인 항목을 렌더하고 나머지 항목은 접어 둔다", async () => {
  const wrapper = await mountVisitForm();   // 발톱+통증 합성 제출, 주의 C05·C09
  expect(wrapper.findAll("section.visit-section h2").map((h) => h.text())).toEqual(["1. 오늘 달라진 점", "2. 안전정보 확인", "3. 생활·신발", "4. 부위별 관찰", "5. 오늘의 진행 결정"]);
  expect(wrapper.findAll("section.visit-section details summary").map(item => item.text()).join(" ")).toMatch(/나머지 발톱 항목 \d+/);
});
it("확인 항목은 미확인/원답대로 확인/값 정정 중 하나이고 정정일 때만 값과 필수 사유를 보인다", async () => {
  const wrapper = await mountVisitForm();
  const item = () => { const node = wrapper.find('[data-confirmation="C05"]'); expect(node.exists()).toBe(true); return node; };
  expect(item().find('[data-test="reason"]').exists()).toBe(false);
  await item().get('input[value="AS_ORIGINAL"]').setValue(true);
  expect(lastDraft(wrapper).confirmations.C05).toMatchObject({ status: "CONFIRMED", value: ["출혈", "고름"] });
  await item().get('input[value="CORRECTED"]').setValue(true);
  expect(item().get('input[value="CORRECTED"]').element).toHaveProperty("checked", true);   // 값이 원답과 같아도 정정 모드 유지
  expect(item().get('[data-test="reason"]').text()).toContain("필수");
  await item().get('[data-field="C05"] input[value="열감"]').setValue(true);                 // 정정 값 입력
  expect(item().get('.readonly-answer').text()).toContain("출혈, 고름");
  expect(item().get('.readonly-answer').text()).not.toContain("열감");
  await item().get('[data-test="reason"] textarea').setValue("방문 확인 결과 열감 추가");
  expect(lastDraft(wrapper).confirmations.C05).toMatchObject({ status: "CONFIRMED", reason: "방문 확인 결과 열감 추가" });
  expect(lastDraft(wrapper).confirmations.C05.value).toEqual(expect.arrayContaining(["출혈", "고름", "열감"]));
});
it("두 유형의 실제 표시 대상 방문 필드를 중복·누락 없이 배치한다", async () => {
  const fields = { PV07_STATE: "측정", V03: "악화", V10: "의료기관 우선", V10_SAFETY: "합성 안전 확인" };
  const wrapper = await mountVisitForm({ fields });
  const expected = visitFields.filter(field => visitFieldVisible(field, ["NAIL", "PAIN_INSOLE"])).map(field => field.id).sort();
  const actual = wrapper.findAll(".visit-section .work-field").map(field => field.attributes("data-field")).filter(id => visitFields.some(field => field.id === id)).sort();
  expect(actual).toEqual(expected);
});
it("주의 후보는 원답대로 확인·값 정정 모두 확인 메모를 입력하고, 메모가 없으면 실제 검증기가 거부한다(최종 검토 R3)", async () => {
  const wrapper = await mountVisitForm();
  const item = () => { const node = wrapper.find('[data-confirmation="C05"]'); expect(node.exists()).toBe(true); return node; };
  const errorsOf = () => Object.keys(validateVisitPayload(lastDraft(wrapper), visitSubmission).fieldErrors).filter((key) => key.startsWith("confirmations.C05"));
  await item().get('input[value="AS_ORIGINAL"]').setValue(true);
  expect(item().get('[data-test="note"]').text()).toContain("필수");                       // 기존 주의 판단(deriveSafetyFlags)과 같은 기준
  expect(errorsOf()).toEqual(["confirmations.C05.note"]);                                   // 원답대로 확인 + 메모 없음 → 거부
  await item().get('[data-test="note"] textarea').setValue("합성 확인 메모");
  expect(lastDraft(wrapper).confirmations.C05).toMatchObject({ status: "CONFIRMED", reason: "", note: "합성 확인 메모" });
  expect(errorsOf()).toEqual([]);                                                            // 메모 입력 → 허용
  await item().get('input[value="CORRECTED"]').setValue(true);
  expect(lastDraft(wrapper).confirmations.C05.note).toBe("합성 확인 메모");                // 모드를 바꿔도 메모 유지
  await item().get('[data-field="C05"] input[value="열감"]').setValue(true);
  expect(errorsOf()).toEqual(["confirmations.C05.reason"]);                                 // 정정 이유는 메모와 별개(메모로 이유를 대신할 수 없음)
  await item().get('[data-test="reason"] textarea').setValue("방문 확인 결과 열감 추가");
  await item().get('[data-test="note"] textarea').setValue("");
  expect(errorsOf()).toEqual(["confirmations.C05.note"]);                                   // 값 정정 + 메모 없음 → 거부(이유로 메모를 대신할 수 없음)
  await item().get('[data-test="note"] textarea').setValue("합성 확인 메모");
  expect(errorsOf()).toEqual([]);
});
it("주의 후보가 아닌 항목의 확인 메모는 선택이며 ‘필수’ 표시가 없다", async () => {
  const wrapper = await mountVisitForm();
  const item = () => wrapper.get('[data-confirmation="C03"]');
  await item().get('input[value="AS_ORIGINAL"]').setValue(true);
  expect(item().get('[data-test="note"]').text()).not.toContain("필수");
  expect(Object.keys(validateVisitPayload(lastDraft(wrapper), visitSubmission).fieldErrors).filter((key) => key.startsWith("confirmations.C03"))).toEqual([]);
});
it.each(["C07_DETAIL", "C10_DETAIL"] as const)("주의 문항이 주의 후보여도 상세 칸 %s의 확인 메모는 선택이고, 표시가 실제 검증기와 같다(재검토 N2)", async (id) => {
  const answers = { C07: "예", C07_DETAIL: "합성 상세", C10: "있음", C10_DETAIL: "합성 상세" };   // C07·C10은 주의 후보, 상세 칸은 그 문항(question)에 속함
  const wrapper = await mountVisitForm({ answers });
  const submission = visitSubmissionWith(answers);
  expect(wrapper.get(`[data-confirmation="${id}"]`).attributes("open")).toBeDefined();      // 확인 전에도 펼침은 지금처럼 문항(question) 기준
  await wrapper.get(`[data-confirmation="${id}"] input[value="AS_ORIGINAL"]`).setValue(true);
  expect(wrapper.get(`[data-confirmation="${id}"] [data-test="note"]`).text()).not.toContain("필수");
  expect(validateVisitPayload(lastDraft(wrapper), submission).fieldErrors).not.toHaveProperty([`confirmations.${id}.note`]);
  const parent = id.replace("_DETAIL", "");                                                  // 같은 문항의 주 항목은 메모 필수(검증기와 같음)
  await wrapper.get(`[data-confirmation="${parent}"] input[value="AS_ORIGINAL"]`).setValue(true);
  expect(wrapper.get(`[data-confirmation="${parent}"] [data-test="note"]`).text()).toContain("필수");
  expect(validateVisitPayload(lastDraft(wrapper), submission).fieldErrors).toHaveProperty([`confirmations.${parent}.note`]);
});
it("미확인 상태에서도 메모를 입력·보존하고(필수 표시 없음), ‘현재 저장값으로 다시 시작’하면 저장값으로 돌아간다(재검토 N2)", async () => {
  const wrapper = await mountVisitForm();
  const item = () => { const node = wrapper.find('[data-confirmation="C05"]'); expect(node.exists()).toBe(true); return node; };
  expect(item().get('input[value="UNCONFIRMED"]').element).toHaveProperty("checked", true);
  expect(item().get('[data-test="note"]').text()).not.toContain("필수");
  await item().get('[data-test="note"] textarea').setValue("확인 전 합성 메모");
  expect(lastDraft(wrapper).confirmations.C05).toMatchObject({ status: "UNCONFIRMED", note: "확인 전 합성 메모" });
  expect(lastDraft(wrapper).confirmations.C05).not.toHaveProperty("value");
  expect(Object.keys(validateVisitPayload(lastDraft(wrapper), visitSubmission).fieldErrors).filter((key) => key.startsWith("confirmations.C05"))).toEqual([]);
  await item().get('input[value="AS_ORIGINAL"]').setValue(true);
  expect(lastDraft(wrapper).confirmations.C05.note).toBe("확인 전 합성 메모");               // 모드를 바꿔도 보존
  await wrapper.setProps({ draft: draftWith({}), resetKey: 1 });
  expect((wrapper.get("#confirm-note-C05").element as HTMLTextAreaElement).value).toBe("");   // 저장값(메모 없음)으로 초기화
  expect(item().get('input[value="UNCONFIRMED"]').element).toHaveProperty("checked", true);
});
it("저장된 확인 메모를 보여 주고 고칠 수 있으며, ‘현재 저장값으로 다시 시작’하면 저장된 메모로 돌아간다", async () => {
  const saved = { status: "CONFIRMED", value: ["출혈", "고름"], reason: "", note: "저장된 합성 메모" } satisfies VisitPayload["confirmations"][string];
  const wrapper = await mountVisitForm({ confirmations: { C05: saved } });
  const note = () => wrapper.get("#confirm-note-C05");
  expect((note().element as HTMLTextAreaElement).value).toBe("저장된 합성 메모");
  await note().setValue("고친 합성 메모");
  expect(lastDraft(wrapper).confirmations.C05.note).toBe("고친 합성 메모");
  await wrapper.setProps({ draft: draftWith({ confirmations: { C05: saved } }), resetKey: 1 });
  expect((note().element as HTMLTextAreaElement).value).toBe("저장된 합성 메모");
});
it("같은 상담 버전으로 ‘현재 저장값으로 다시 시작’하면 정정 모드도 저장값 기준으로 돌아간다(재검토 F1)", async () => {
  const wrapper = await mountVisitForm();
  const item = () => { const node = wrapper.find('[data-confirmation="C05"]'); expect(node.exists()).toBe(true); return node; };
  await item().get('input[value="CORRECTED"]').setValue(true);
  await wrapper.setProps({ draft: draftWith({}), resetKey: 1 });   // resetDraft(): 버전 같음, resetGeneration +1
  expect(item().get('input[value="UNCONFIRMED"]').element).toHaveProperty("checked", true);
  expect(item().find('[data-test="reason"]').exists()).toBe(false);
});
it("발가락은 왼발/오른발로, 점수는 0~10 버튼으로 입력하고 0을 저장값으로 보낸다", async () => {
  const wrapper = await mountVisitForm();
  expect(wrapper.find('[data-field="NV01"] fieldset fieldset legend').text()).toBe("왼발");
  await wrapper.find('[data-field="V04"] input[value="0"]').setValue(true);
  expect(lastDraft(wrapper).fields.V04).toBe(0);
});
it("선택 점수 NV02_PRESSURE는 잘못 고른 값을 ‘선택 해제’로 미입력으로 되돌리고, 0과 구분하며 다른 입력은 그대로 둔다(최종 검토 R6)", async () => {
  const wrapper = await mountVisitForm();
  const pressure = () => wrapper.get('[data-field="NV02_PRESSURE"]');
  await wrapper.get("#visit-V02").setValue("합성 주호소");
  expect(pressure().find('[data-test="clear-score"]').exists()).toBe(false);          // 초기 미입력
  await pressure().get('input[value="3"]').setValue(true);
  expect(lastDraft(wrapper).fields.NV02_PRESSURE).toBe(3);
  await pressure().get('[data-test="clear-score"]').trigger("click");
  expect(lastDraft(wrapper).fields).not.toHaveProperty("NV02_PRESSURE");               // undefined → 현행 setAnswer가 키 삭제
  expect(lastDraft(wrapper).fields.V02).toBe("합성 주호소");                           // 초안 전체 초기화 아님
  await pressure().get('input[value="0"]').setValue(true);
  expect(lastDraft(wrapper).fields.NV02_PRESSURE).toBe(0);                             // 0은 유효값
  await wrapper.setProps({ disabled: true });
  expect(pressure().find('[data-test="clear-score"]').exists()).toBe(false);
});
it("저장값 0인 선택 점수는 0으로 다시 보이고 해제할 수 있다", async () => {
  const wrapper = await mountVisitForm({ fields: { NV02_PRESSURE: 0 } });
  expect(wrapper.get('[data-field="NV02_PRESSURE"] input[value="0"]').element).toHaveProperty("checked", true);
  expect(wrapper.find('[data-field="NV02_PRESSURE"] [data-test="clear-score"]').exists()).toBe(true);
});
it("같은 문항이 추가 유형 답변과 확인값에 함께 나와도 ID가 겹치지 않고 라벨·설명 연결이 실제 요소를 가리킨다(최종 검토 R5)", async () => {
  // 환자 원선택은 통증·인솔만, 방문에서 발톱을 추가 → N02가 추가 유형 답변(additional-N02)과 확인 항목의 정정 값(confirmed-N02)에 함께 나옴
  const wrapper = await mountVisitForm({ patientTypes: ["PAIN_INSOLE"], confirmedTypes: ["PAIN_INSOLE", "NAIL"], additionalAnswers: { N02: ["붉음"] },
    confirmations: { N02: { status: "CONFIRMED", value: ["붉음", "붓기"], reason: "합성 정정", note: "합성 메모" } },
    errors: { "additionalAnswers.N02": "추가 답변을 확인해 주세요.", "confirmations.N02.value": "확인값을 기록해 주세요." } });
  const ids = [...wrapper.element.querySelectorAll("[id]")].map((element) => element.id);
  expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  const byId = (id: string) => wrapper.element.querySelector(`[id="${id}"]`);
  for (const element of wrapper.element.querySelectorAll("[aria-labelledby], [aria-describedby], label[for]")) {
    const refs = [...(element.getAttribute("aria-labelledby") ?? "").split(" "), ...(element.getAttribute("aria-describedby") ?? "").split(" "), element.getAttribute("for") ?? ""].filter(Boolean);
    for (const ref of refs) expect(byId(ref), ref).not.toBeNull();
  }
  expect(wrapper.get("#additional-N02").attributes("aria-describedby")).toContain("additional-N02-error");
  expect(wrapper.get("#confirmed-N02").attributes("aria-describedby")).toContain("confirmed-N02-error");
  expect(byId("additional-N02-label")).not.toBeNull();
  expect(byId("confirmed-N02-label")).not.toBeNull();
});
it("오류 요약은 내부 경로 대신 라벨 링크로 보여 주고, 각 링크는 오류가 난 영역의 입력을 가리킨다(최종 검토 R5)", async () => {
  const wrapper = await mountVisitForm({
    confirmations: { C05: { status: "CONFIRMED", value: ["출혈", "고름", "열감"], reason: "", note: "" } },
    errors: { "fields.V04": "선택해 주세요", "confirmations.C05.reason": "정정 이유를 기록해 주세요.", "confirmations.C05.note": "주의 항목의 확인 메모를 기록해 주세요." } });
  const summary = wrapper.get(".work-error-summary");
  expect(summary.text()).not.toMatch(/fields\.|confirmations\./);
  const links = summary.findAll("a");
  expect(links.map((link) => [link.text(), link.attributes("href")])).toEqual([
    ["현재 불편점수", "#visit-V04"], ["출혈·고름·상처·심한 붓기·열감 정정 이유", "#confirm-reason-C05"], ["출혈·고름·상처·심한 붓기·열감 확인 메모", "#confirm-note-C05"]]);
  for (const link of links) expect(wrapper.element.querySelector(`[id="${link.attributes("href")!.slice(1)}"]`), link.attributes("href")).not.toBeNull();
  expect(wrapper.get("#confirm-note-C05").attributes("aria-describedby")).toContain("confirm-note-C05-error");
  expect(wrapper.get("#confirm-note-C05").attributes("aria-invalid")).toBe("true");
});

it("접힌 나머지 필드는 값을 유지하고 조건부 실측만 기존 규칙대로 정리한다", async () => {
  const wrapper = await mountVisitForm({ fields: { NV02_PRESSURE: 3, V02: "합성 편집", PV07_STATE: "측정", PV07_LEFT_LENGTH: 240 } });
  const field = wrapper.get('[data-field="NV02_PRESSURE"]');
  const details = field.element.closest("details");
  expect(details).not.toBeNull(); expect(details!.open).toBe(false);
  details!.open = true; details!.open = false;
  await wrapper.get("#visit-V02").setValue("합성 변경");
  expect(lastDraft(wrapper).fields.NV02_PRESSURE).toBe(3);
  await wrapper.get('#visit-PV07_STATE input[value="미측정"]').setValue(true);
  expect(lastDraft(wrapper).fields).not.toHaveProperty("PV07_LEFT_LENGTH");
  expect(wrapper.find("#visit-PV07_LEFT_LENGTH").exists()).toBe(false);
});
it("짧은 단일은 선택 해제를 지원하고 대표 드롭다운은 고른 대상만 제공한다", async () => {
  const wrapper = await mountVisitForm({ fields: { NV01: ["L1"], NV01_REP: "L1", V03: "동일" } });
  const representative = wrapper.get('#visit-NV01_REP[role="combobox"]');
  const options = await openOptions(representative);
  expect(options.findAll('[role="option"]').map(option => option.text())).toEqual(["선택하지 않음", "L1"]);
  expect(wrapper.find('#visit-V03 input[value="동일"]').exists()).toBe(true);
  await wrapper.get('#visit-V03 [data-test="clear-choice"]').trigger("click");
  expect(lastDraft(wrapper).fields).not.toHaveProperty("V03");
  expect(lastDraft(wrapper).fields.NV01_REP).toBe("L1");
  await chooseOption(representative, "선택하지 않음");
  expect(lastDraft(wrapper).fields).not.toHaveProperty("NV01_REP");
});
it("누락 원답은 원답대로 확인할 수 없으며 disabled일 때 초안 변경을 내보내지 않는다", async () => {
  const wrapper = await mountVisitForm({ patientTypes: ["NAIL"], confirmedTypes: ["NAIL", "PAIN_INSOLE"], answers: { C09: [] } });
  expect(wrapper.find('#confirm-status-C12 input[value="AS_ORIGINAL"]').exists()).toBe(true);
  expect(wrapper.get('#confirm-status-C12 input[value="AS_ORIGINAL"]').attributes("disabled")).toBeDefined();
  await wrapper.setProps({ disabled: true });
  await wrapper.get("#confirm-note-C05").setValue("차단할 합성 입력");
  await wrapper.get("#visit-V02").setValue("차단할 합성 입력");
  expect(wrapper.emitted("update:draft")).toBeUndefined();
});
it("오류 링크는 접힌 묶음을 열고 실제 입력에 초점을 주며 연결 불가 오류는 글자로 둔다", async () => {
  const wrapper = await mountVisitForm({ errors: { "fields.NV02_LOCATION": "합성 오류", definitionVersion: "버전 확인" } });
  expect(wrapper.find(".work-error-summary").exists()).toBe(true);
  const target = wrapper.get("#visit-NV02_LOCATION"); const details = target.element.closest("details")!;
  expect(details).not.toBeNull(); details.open = false;
  const summary = wrapper.get(".work-error-summary"); expect(summary.findAll("a")).toHaveLength(1);
  await summary.get('a[href="#visit-NV02_LOCATION"]').trigger("click");
  expect(details.open).toBe(true); expect(document.activeElement).toBe(target.element);
  expect(summary.text()).toContain("입력 확인 · 버전 확인");
});
it("실제 입력이 없는 오류에는 링크를 만들지 않고 정정 입력이 열리면 연결한다", async () => {
  const wrapper = await mountVisitForm({ confirmedTypes: ["NAIL"], patientTypes: ["NAIL"],
    errors: { "fields.PV07_LEFT_LENGTH": "숨겨진 값 확인", "fields.UNKNOWN": "알 수 없는 입력", "confirmations.C05.value": "확인값 확인" } });
  expect(wrapper.get(".work-error-summary").findAll("a")).toHaveLength(0);
  await wrapper.get('#confirm-status-C05 input[value="CORRECTED"]').setValue(true);
  expect(wrapper.get(".work-error-summary").findAll("a").map(link => link.attributes("href"))).toEqual(["#confirmed-C05"]);
  await wrapper.get('#confirm-status-C05 input[value="UNCONFIRMED"]').setValue(true);
  expect(wrapper.get(".work-error-summary").findAll("a")).toHaveLength(0);
});
it.each(["UNCONFIRMED", "AS_ORIGINAL"] as const)("정정에서 %s로 바꿔도 다시 정정을 고르면 값·이유를 복원하고 메모는 현재 값을 쓴다", async mode => {
  const wrapper = await mountVisitForm();
  await wrapper.get('#confirm-status-C05 input[value="CORRECTED"]').setValue(true);
  await wrapper.get('#confirmed-C05 input[value="열감"]').setValue(true);
  await wrapper.get('#confirm-reason-C05').setValue("합성 정정 이유");
  await wrapper.get('#confirm-note-C05').setValue("처음 메모");
  await wrapper.get(`#confirm-status-C05 input[value="${mode}"]`).setValue(true);
  const item = lastDraft(wrapper).confirmations.C05!;
  expect(item.reason).toBe("");
  if (mode === "UNCONFIRMED") { expect(item.status).toBe(mode); expect(item).not.toHaveProperty("value"); }
  else expect(item.value).toEqual(["출혈", "고름"]);
  await wrapper.get('#confirm-note-C05').setValue("나중 메모");
  await wrapper.get('#confirm-status-C05 input[value="CORRECTED"]').setValue(true);
  expect(lastDraft(wrapper).confirmations.C05).toEqual({ status: "CONFIRMED", value: ["출혈", "고름", "열감"], reason: "합성 정정 이유", note: "나중 메모" });
  expect(wrapper.get('[data-confirmation="C05"] .readonly-answer').text()).not.toContain("열감");
  await wrapper.get('#confirm-status-C05 input[value="UNCONFIRMED"]').setValue(true);
  await wrapper.setProps({ draft: draftWith({}), resetKey: 1 });
  await wrapper.get('#confirm-status-C05 input[value="CORRECTED"]').setValue(true);
  expect(lastDraft(wrapper).confirmations.C05).toEqual({ status: "CONFIRMED", value: ["출혈", "고름"], reason: "", note: "" });
});
it.each([0, undefined])("정정 점수 %s의 모드 복귀는 0과 미입력을 원답으로 대체하지 않는다", async value => {
  const wrapper = await mountVisitForm({ answers: { C04: 5 } });
  await wrapper.get('#confirm-status-C04 input[value="CORRECTED"]').setValue(true);
  await wrapper.get('#confirmed-C04 input[value="0"]').setValue(true);
  if (value === undefined) await wrapper.get('#confirmed-C04 [data-test="clear-score"]').trigger("click");
  await wrapper.get('#confirm-reason-C04').setValue("합성 점수 정정");
  await wrapper.get('#confirm-status-C04 input[value="AS_ORIGINAL"]').setValue(true);
  expect(lastDraft(wrapper).confirmations.C04!.value).toBe(5);
  await wrapper.get('#confirm-status-C04 input[value="CORRECTED"]').setValue(true);
  expect(lastDraft(wrapper).confirmations.C04!.value).toBe(value);
  expect(lastDraft(wrapper).confirmations.C04!.reason).toBe("합성 점수 정정");
});
it("확인값 배열 원소 오류를 그룹 아래에 표시하고 요약에서 해당 그룹으로 연결한다", async () => {
  const wrapper = await mountVisitForm({ confirmations: { C05: { status: "CONFIRMED", value: ["출혈", "고름", "열감"], reason: "합성 정정", note: "합성 확인" } },
    errors: { "confirmations.C05.value.0": "입력 형식을 확인해 주세요." } });
  expect(wrapper.get('.work-error-summary').text()).toContain("출혈·고름·상처·심한 붓기·열감 확인값");
  const group = wrapper.get('#confirmed-C05');
  expect(group.attributes("aria-invalid")).toBe("true");
  expect(wrapper.get('#confirmed-C05-error').text()).toBe("입력 형식을 확인해 주세요.");
  await wrapper.get('.work-error-summary a[href="#confirmed-C05"]').trigger("click");
  expect(document.activeElement).toBe(group.element);
});

it("안전정보는 하나의 안정된 격자 부모에서 순서를 바꾸며 정정 임시값을 보존한다", async () => {
  const wrapper = await mountVisitForm();
  const list = wrapper.get(".confirmation-list");
  expect(list.findAll(":scope > details[data-confirmation]").length).toBe(wrapper.findAll("[data-confirmation]").length);
  const originalNode = wrapper.get('[data-confirmation="C05"]').element;
  await wrapper.get('#confirm-status-C05 input[value="CORRECTED"]').setValue(true);
  await wrapper.get('#confirmed-C05 input[value="없음"]').setValue(true);
  await wrapper.get('#confirm-reason-C05').setValue("합성 확인 결과");
  await wrapper.get('#confirm-status-C05 input[value="UNCONFIRMED"]').setValue(true);
  await wrapper.get('#confirm-status-C05 input[value="CORRECTED"]').setValue(true);
  expect(wrapper.get('[data-confirmation="C05"]').element).toBe(originalNode);
  expect(lastDraft(wrapper).confirmations.C05).toMatchObject({ value: ["없음"], reason: "합성 확인 결과" });
});

it("오늘·관찰의 대표 입력만 넓은 칸으로 배치하고 기존 나머지 항목의 접힘과 입력을 보존한다", async () => {
  const wrapper = await mountVisitForm();
  expect(wrapper.findAll(".visit-primary-grid").map(grid => grid.element.closest("section")?.id)).toEqual(["visit-today", "visit-observe"]);
  expect(wrapper.findAll(".visit-rest .visit-primary-grid")).toHaveLength(0);
  expect(wrapper.findAll(".visit-rest").every(item => !(item.element as HTMLDetailsElement).open)).toBe(true);
});

it("주제 제목과 미확인 수를 남기고 주의 출처만 처음 펼치며 모든 확인 입력을 보존한다", async () => {
  const wrapper = await mountVisitForm();
  const topics = wrapper.findAll('[data-confirmation-topic]');
  expect(topics.length).toBeGreaterThan(3);
  expect(topics[0].text()).toContain("주의신호 출처");
  expect(topics[0].get('button').attributes('aria-expanded')).toBe('true');
  expect(topics.slice(1).every(t => t.get('button').attributes('aria-expanded') === 'false')).toBe(true);
  expect(wrapper.get('[data-test="confirmation-progress"]').text()).toContain('미확인');
  expect(wrapper.get('[data-test="confirmation-progress"]').text()).toContain('주의 필수 확인');
  for (const topic of topics) for (const id of topic.get('button').attributes('aria-controls')!.split(' ')) expect(wrapper.find('#' + id).exists()).toBe(true);
  const ids = wrapper.findAll('[data-confirmation]').map(e => e.attributes('data-confirmation'));
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.slice(0, 2)).toEqual(['C05', 'C09']);
  expect(wrapper.get('[data-confirmation="C05"]').isVisible()).toBe(true);
  expect(wrapper.get('[data-confirmation="C02"]').isVisible()).toBe(false);
});

it("주제를 접고 열어도 저장 초안·정정 임시값·컴포넌트 인스턴스가 바뀌지 않는다", async () => {
  const wrapper = await mountVisitForm();
  const item = wrapper.get('[data-confirmation="C05"]'); const originalNode = item.element;
  await item.get('input[value="CORRECTED"]').setValue(true);
  await wrapper.get('#confirmed-C05 input[value="없음"]').setValue(true);
  await wrapper.get('#confirm-reason-C05').setValue('보존할 합성 정정');
  await item.get('input[value="UNCONFIRMED"]').setValue(true);
  const before = JSON.parse(JSON.stringify(lastDraft(wrapper))) as VisitPayload; const emitted = wrapper.emitted('update:draft')!.length;
  const button = wrapper.get('[data-confirmation-topic="caution-0"] button');
  await button.trigger('click'); expect(item.isVisible()).toBe(false);
  await button.trigger('click'); expect(item.isVisible()).toBe(true);
  expect(wrapper.emitted('update:draft')!.length).toBe(emitted); expect(lastDraft(wrapper)).toEqual(before);
  await item.get('input[value="CORRECTED"]').setValue(true);
  expect(wrapper.get('[data-confirmation="C05"]').element).toBe(originalNode);
  expect(lastDraft(wrapper).confirmations.C05).toMatchObject({ value: ['없음'], reason: '보존할 합성 정정' });
});

it("주의 필수 확인은 확인 상태만 아니라 메모와 정정 검증까지 충족해야 완료로 센다", async () => {
  const wrapper = await mountVisitForm(); const progress = () => wrapper.get('[data-test="confirmation-progress"]').text();
  expect(progress()).toContain('주의 필수 확인 0/2');
  await wrapper.get('#confirm-status-C05 input[value="AS_ORIGINAL"]').setValue(true);
  expect(progress()).toContain('주의 필수 확인 0/2');
  await wrapper.get('#confirm-note-C05').setValue('합성 확인 메모');
  expect(progress()).toContain('주의 필수 확인 1/2');
  await wrapper.get('#confirm-status-C05 input[value="CORRECTED"]').setValue(true);
  await wrapper.get('#confirmed-C05 input[value="없음"]').setValue(true);
  expect(progress()).toContain('주의 필수 확인 0/2');
  await wrapper.get('#confirm-reason-C05').setValue('합성 정정 근거');
  expect(progress()).toContain('주의 필수 확인 1/2');
});

it("접힌 주제의 오류 링크가 주제와 항목을 열고 실제 오류 입력으로 초점을 옮긴다", async () => {
  const wrapper = await mountVisitForm({ confirmations: { C02: { status: 'CONFIRMED', value: '원답과 다른 합성 값', reason: '', note: '' } }, errors: { 'confirmations.C02.reason': '정정 이유를 기록해 주세요.' } });
  const item = wrapper.get('[data-confirmation="C02"]');
  const button = wrapper.get(`[data-confirmation-topic="${item.attributes('data-topic-id')}"] button`);
  await button.trigger('click'); expect(item.isVisible()).toBe(false);
  await wrapper.get('.work-error-summary a[href="#confirm-reason-C02"]').trigger('click'); await flushPromises();
  expect(button.attributes('aria-expanded')).toBe('true'); expect(item.isVisible()).toBe(true);
  expect(document.activeElement).toBe(wrapper.get('#confirm-reason-C02').element);
});

it("편집 잠금 중에도 주제는 펼칠 수 있지만 어떤 입력값도 바꾸지 않는다", async () => {
  const wrapper = await mountVisitForm({ disabled: true }); const before = JSON.parse(JSON.stringify(lastDraft(wrapper))) as VisitPayload;
  const item = wrapper.get('[data-confirmation="C02"]');
  const button = wrapper.get(`[data-confirmation-topic="${item.attributes('data-topic-id')}"] button`);
  expect(button.element.matches(':disabled')).toBe(false); await button.trigger('click'); expect(item.isVisible()).toBe(true);
  expect(wrapper.findAll('.visit-form input, .visit-form textarea').every(e => e.element.matches(':disabled'))).toBe(true);
  expect(lastDraft(wrapper)).toEqual(before); expect(wrapper.emitted('update:draft')).toBeUndefined();
});

it("새 주의 출처로 묶음이 바뀌어도 입력 순서·초점·정정 캐시를 보존한다", async () => {
  const wrapper = await mountVisitForm({ answers: { C06: ['없음'] } });
  const item = wrapper.get('[data-confirmation="C06"]'), node = item.element;
  const topicButton = () => wrapper.get(`[data-confirmation-topic="${item.attributes('data-topic-id')}"] button`);
  await topicButton().trigger('click'); (node as HTMLDetailsElement).open = true;
  await item.get('input[value="CORRECTED"]').setValue(true);
  const changed = wrapper.get('#confirmed-C06 input[value="색 변화"]'); (changed.element as HTMLElement).focus(); await changed.setValue(true);
  expect(wrapper.get('[data-confirmation="C06"]').element).toBe(node);
  expect(item.attributes('data-topic-id')).toBe('caution-0'); expect(topicButton().attributes('aria-expanded')).toBe('true');
  expect(node.contains(document.activeElement)).toBe(true);
  expect(wrapper.findAll('[data-confirmation]').slice(0, 3).map(e => e.attributes('data-confirmation'))).toEqual(['C05', 'C06', 'C09']);
  await wrapper.get('#confirm-reason-C06').setValue('합성 정정 보존');
  const unconfirmed = item.get('input[value="UNCONFIRMED"]'); (unconfirmed.element as HTMLElement).focus(); await unconfirmed.setValue(true);
  expect(item.attributes('data-topic-id')).not.toBe('caution-0'); expect(item.isVisible()).toBe(true); expect(node.contains(document.activeElement)).toBe(true);
  await item.get('input[value="CORRECTED"]').setValue(true);
  expect(lastDraft(wrapper).confirmations.C06).toMatchObject({ value: ['색 변화'], reason: '합성 정정 보존' });
  expect(wrapper.get('[data-confirmation="C06"]').element).toBe(node);
});

it("같은 문서의 입력 재설정은 접기 상태를 유지하며 새 저장 초안을 바꾸지 않는다", async () => {
  const wrapper = await mountVisitForm(); await wrapper.setProps({ topicResetKey: 0 }); const item = wrapper.get('[data-confirmation="C02"]');
  const button = wrapper.get(`[data-confirmation-topic="${item.attributes('data-topic-id')}"] button`);
  await button.trigger('click'); expect(item.isVisible()).toBe(true);
  await wrapper.get('[data-confirmation-topic="caution-0"] button').trigger('click');
  const replacement = draftWith({ fields: { V02: '새 저장값' } });
  await wrapper.setProps({ resetKey: 1, draft: replacement }); await flushPromises();
  expect(button.attributes('aria-expanded')).toBe('true'); expect(item.isVisible()).toBe(true);
  expect(wrapper.get('[data-confirmation-topic="caution-0"] button').attributes('aria-expanded')).toBe('false');
  expect(lastDraft(wrapper)).toEqual(replacement);
});

it("주의 상세 칸을 주의 필수 확인 개수로 잘못 세지 않는다", async () => {
  const wrapper = await mountVisitForm({ answers: { C05: ['없음'], C09: ['없음'], C07: '예', C07_DETAIL: '합성 상세' } });
  const topic = wrapper.get('[data-confirmation-topic="caution-0"]');
  expect(topic.text()).toContain('미확인 2/2'); expect(topic.text()).toContain('주의 필수 확인 0/1');
  await wrapper.get('#confirm-status-C07 input[value="AS_ORIGINAL"]').setValue(true);
  await wrapper.get('#confirm-note-C07').setValue('합성 확인 메모');
  expect(topic.text()).toContain('주의 필수 확인 1/1');
  expect(topic.text()).toContain('미확인 1/2');
});


it.each(["body", "other-input"] as const)("초점이 %s에 있어도 펼친 항목이 다른 주제로 이동하면 보존한다", async focus => {
  const wrapper = await mountVisitForm({ answers: { C06: ['없음'] }, confirmations: { C06: { status: 'CONFIRMED', value: ['색 변화'], reason: '보존할 합성 이유', note: '' } } });
  const item = wrapper.get('#confirmation-C06'), node = item.element;
  expect(item.isVisible()).toBe(true);
  if (focus === 'other-input') (wrapper.get('#visit-V02').element as HTMLElement).focus();
  const beforeFocus = document.activeElement;
  await item.get('input[value="UNCONFIRMED"]').setValue(true);
  expect(item.attributes('data-topic-id')).not.toBe('caution-0'); expect(item.isVisible()).toBe(true);
  expect(document.activeElement).toBe(beforeFocus); expect(wrapper.get('#confirmation-C06').element).toBe(node);
  await item.get('input[value="CORRECTED"]').setValue(true);
  expect(lastDraft(wrapper).confirmations.C06).toMatchObject({ value: ['색 변화'], reason: '보존할 합성 이유' });
});

it("접힌 주제의 배경 갱신은 일반 주제를 불필요하게 펼치지 않는다", async () => {
  const wrapper = await mountVisitForm({ answers: { C06: ['없음'] }, confirmations: { C06: { status: 'CONFIRMED', value: ['색 변화'], reason: '합성 이유', note: '' } } });
  await wrapper.get('[data-confirmation-topic="caution-0"] button').trigger('click');
  const next = JSON.parse(JSON.stringify(lastDraft(wrapper))) as VisitPayload; next.confirmations.C06 = { status: 'UNCONFIRMED', reason: '', note: '' };
  await wrapper.setProps({ draft: next }); await flushPromises();
  expect(wrapper.get('#confirmation-C06').isVisible()).toBe(false);
});

it.each(["consultation", "submission"] as const)("%s 식별자가 바뀐 새 문서는 주제 상태를 초기화한다", async kind => {
  const wrapper = await mountVisitForm(); await wrapper.setProps({ topicResetKey: 0 }); const item = wrapper.get('#confirmation-C02');
  await wrapper.get(`[data-confirmation-topic="${item.attributes('data-topic-id')}"] button`).trigger('click');
  await wrapper.get('[data-confirmation-topic="caution-0"] button').trigger('click');
  await wrapper.setProps({ resetKey: 1, draft: draftWith(), ...(kind === 'consultation' ? { consultationId: 'new-consultation' } : { submission: { ...wrapper.props('submission'), id: 'new-submission' } }) }); await flushPromises();
  expect(wrapper.get('#confirmation-C02').isVisible()).toBe(false);
  expect(wrapper.get('[data-confirmation-topic="caution-0"] button').attributes('aria-expanded')).toBe('true');
});

it("명시 접기 재설정 신호는 열린 일반 주제와 닫은 주의 주제를 기본값으로 돌린다", async () => {
  const wrapper = await mountVisitForm(); await wrapper.setProps({ topicResetKey: 0 });
  const item = wrapper.get('#confirmation-C02'); await wrapper.get(`[data-confirmation-topic="${item.attributes('data-topic-id')}"] button`).trigger('click');
  await wrapper.get('[data-confirmation-topic="caution-0"] button').trigger('click');
  await wrapper.setProps({ resetKey: 1, topicResetKey: 1, draft: draftWith() }); await flushPromises();
  expect(item.isVisible()).toBe(false); expect(wrapper.get('[data-confirmation-topic="caution-0"] button').attributes('aria-expanded')).toBe('true');
});


it.each(["V02", "NV01_REP", "PV01"])("일반 라벨 %s의 코드·필수·입력 연결과 오류 이동을 보존한다", async id => {
  const wrapper = await mountVisitForm({ errors: { [`fields.${id}`]: "합성 필수 오류" } });
  const label = wrapper.get<HTMLLabelElement>(`#visit-${id}-label`);
  const control = wrapper.get<HTMLElement>(`#visit-${id}`);
  expect(label.get('.field-code').text()).toBe(id); expect(label.get('.required-mark').text()).toBe('필수');
  expect(control.attributes('aria-invalid')).toBe('true'); expect(control.attributes('aria-describedby')).toBe(`visit-${id}-error`);
  expect(wrapper.get(`#visit-${id}-error`).text()).toBe('합성 필수 오류');
  if (id === 'PV01') { expect(label.attributes('for')).toBeUndefined(); expect(control.attributes('aria-labelledby')).toBe(`visit-${id}-label`); }
  else if (id === 'NV01_REP') {
    expect(control.attributes('role')).toBe('combobox');
    expect(control.attributes('aria-labelledby')).toBe('visit-NV01_REP-label');
    expect(control.attributes('aria-required')).toBe('true');
  } else expect(label.element.control).toBe(control.element);
  const before = JSON.parse(JSON.stringify(lastDraft(wrapper))) as VisitPayload;
  await wrapper.get(`.work-error-summary a[href="#visit-${id}"]`).trigger('click'); await flushPromises();
  expect(document.activeElement).toBe(control.element); expect(lastDraft(wrapper)).toEqual(before);
});


it("첫 화면 압축 배치에서도 유형·환자 원답·점수·입력 순서를 보존한다", async () => {
  const original = "긴 합성 원답 ".repeat(40);
  const wrapper = await mountVisitForm({ answers: { C02: original, C04: 0 } });
  const types = wrapper.get(".visit-types");
  expect(types.get(".visit-types-heading h2").text()).toBe("상담 유형 확인");
  expect(types.get(".visit-types-heading p").text()).toContain("고객 원선택:");
  expect(types.get(".field-help").text()).toContain("고객 선택은 해제할 수 없습니다");
  expect(types.findAll('input[type="checkbox"]').every(input => input.element.matches(":disabled"))).toBe(true);
  const source = wrapper.get(".visit-source-context");
  expect(source.get(".readonly-answer").element.textContent).toContain(original);
  expect(source.text()).toContain("사전 불편점수: 0 / 10");
  expect(source.element.compareDocumentPosition(wrapper.get("#visit-V02").element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(wrapper.get('[data-test="confirmation-progress"]').text()).toContain("주의 필수 확인");
  expect(wrapper.emitted("update:draft")).toBeUndefined();
});

it("방문 밀도 CSS는 로컬 카드 간격만 줄이고 원답 줄바꿈과 조작 크기를 유지한다", () => {
  const source = readFileSync(resolve(process.cwd(), "src/components/work/ConnectedVisitForm.vue"), "utf8");
  const css = source.match(/<style scoped>([\s\S]*?)<\/style>/)![1];
  expect(css).toMatch(/\.visit-form\s*\{[^}]*gap:\s*var\(--space-3\)/);
  expect(css).toMatch(/\.visit-form\s*>\s*\.surface-card\s*\{[^}]*padding:\s*var\(--space-3\) var\(--space-4\)/);
  expect(css).toMatch(/\.visit-types-heading\s*\{[^}]*flex-wrap:\s*wrap/);
  expect(css).toMatch(/\.readonly-answer\s*\{[^}]*white-space:\s*pre-wrap/);
  expect(css).not.toMatch(/(?:height|max-height|overflow|display):\s*(?:[0-9]|hidden|none)/);
  expect(css).not.toContain("--control-height:");
});


it("넓은 확인 항목도 원답 다음 확인 상태·메모의 읽기 순서를 보존한다", async () => {
  const wrapper = await mountVisitForm();
  const item = wrapper.get('.confirmation-item[data-confirmation="C05"]');
  const original = item.get(".readonly-answer");
  const status = item.get("#confirm-status-C05");
  expect(original.element.compareDocumentPosition(status.element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(status.findAll('input[type="radio"]').map(input => input.attributes("value"))).toEqual(["UNCONFIRMED", "AS_ORIGINAL", "CORRECTED"]);
  expect(item.get("#confirm-note-C05").element.tagName).toBe("TEXTAREA");
  expect(wrapper.emitted("update:draft")).toBeUndefined();
});

it("가로 배치는 실제 확인 카드가 충분히 넓을 때만 쓰고 원답 최소 너비를 보존한다", () => {
  const source = readFileSync(resolve(process.cwd(), "src/components/work/ConfirmationItem.vue"), "utf8");
  const css = source.match(/<style scoped>([\s\S]*?)<\/style>/)![1];
  expect(css).toMatch(/\.confirmation-item\s*\{[^}]*container-type:\s*inline-size/);
  expect(css).toContain("@container visit-confirmation (min-width: 680px)");
  expect(css).toMatch(/grid-template-columns:\s*minmax\(220px, 1fr\) minmax\(0, 2fr\)/);
  expect(css).toContain("@media (width < 768px)");
  expect(css).not.toContain("--control-height:");
});


it("관찰 입력은 태블릿 이상에서 두 열로 한정하고 세 열로 선택지를 좁히지 않는다", () => {
  const source = readFileSync(resolve(process.cwd(), "src/components/work/ConnectedVisitForm.vue"), "utf8");
  const css = source.match(/<style scoped>([\s\S]*?)<\/style>/)![1];
  expect(css).toMatch(/@media \(min-width: 768px\)[\s\S]*#visit-observe \.visit-primary-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
  expect(css).not.toMatch(/#visit-observe[^}]*repeat\(3/);
});
