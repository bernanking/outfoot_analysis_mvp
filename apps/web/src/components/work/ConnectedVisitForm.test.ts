import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import { afterEach, expect, it, vi } from "vitest";
import type { ConsultationSubmission, VisitPayload } from "@outfoot/contracts";
import { validateVisitPayload, visitFields, visitFieldVisible, type QuestionnaireAnswers } from "@outfoot/questionnaire-definitions";
import ConnectedVisitForm from "./ConnectedVisitForm.vue";
import { workFixture, workId } from "../../test/workFixtures";
import { appRoot, bodyButton, bodyGet } from "../../test/dom";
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
    "onUpdate:draft": (value: VisitPayload) => { void wrapper.setProps({ draft: value }); } }, attachTo: appRoot(), global: { plugins: [router] } });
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
  const fields = wrapper.findAll(".visit-form input, .visit-form textarea, .visit-form select");
  expect(fields.length).toBeGreaterThan(0);
  expect(fields.every(field => field.element.matches(":disabled"))).toBe(true);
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
it("짧은 단일은 선택 해제를 지원하고 optionsFrom 대표 선택은 select로 유지한다", async () => {
  const wrapper = await mountVisitForm({ fields: { NV01: ["L1"], NV01_REP: "L1", V03: "동일" } });
  expect(wrapper.find("select#visit-NV01_REP").exists()).toBe(true);
  expect(wrapper.get("select#visit-NV01_REP").findAll("option").map(option => option.attributes("value"))).toEqual(["", "L1"]);
  expect(wrapper.find('#visit-V03 input[value="동일"]').exists()).toBe(true);
  await wrapper.get('#visit-V03 [data-test="clear-choice"]').trigger("click");
  expect(lastDraft(wrapper).fields).not.toHaveProperty("V03");
  expect(lastDraft(wrapper).fields.NV01_REP).toBe("L1");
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
