import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import PrimeVue from "primevue/config";
import { createMemoryHistory, createRouter } from "vue-router";
import { afterEach, expect, it, vi } from "vitest";
import type { ConsultationSubmission, VisitPayload } from "@outfoot/contracts";
import { visitFields, visitFieldVisible, type QuestionnaireAnswers } from "@outfoot/questionnaire-definitions";
import ConnectedVisitForm from "./ConnectedVisitForm.vue";
import { workFixture, workId } from "../../test/workFixtures";
import { appRoot, chooseOption, openOptions } from "../../test/dom";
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
  const wrapper = mount(ConnectedVisitForm, { props: { draft: initial, submission, disabled: options.disabled ?? false, errors: options.errors ?? {},
    "onUpdate:draft": (value: VisitPayload) => { void wrapper.setProps({ draft: value }); } }, attachTo: appRoot(), global: { plugins: [router, PrimeVue], stubs: { MediaPanel: true } } });
  mounted.push(wrapper); return wrapper;
}
function lastDraft(wrapper: Awaited<ReturnType<typeof mountVisitForm>>): VisitPayload { return wrapper.props("draft"); }

it("오늘의 상담에서 사전 질문 답변을 한 번 모아 보여 주고 세부 입력은 방문 상담 기록에 배치한다", async () => {
  const wrapper = await mountVisitForm({ answers: { C13: ["불편 줄이기"] } });
  const panel = wrapper.get("#visit-today");
  const sections = panel.findAll("section[aria-labelledby]");
  expect(sections.map(section => section.get("h3").text())).toEqual(["사전 질문 답변", "방문 상담 기록"]);
  const answers = sections[0]!;
  const record = sections[1]!;
  expect(answers.findAll("dt")).toHaveLength(5);
  for (const question of ["C01", "C02", "C03", "C04", "C13"]) {
    expect(answers.get(`#confirmation-${question} dd`).isVisible()).toBe(true);
    expect(panel.findAll(`#confirmation-${question}`)).toHaveLength(1);
  }
  expect(answers.find("input, textarea, button, select").exists()).toBe(false);
  expect(record.find("dl").exists()).toBe(false);
  expect(record.findAll("h4").map(heading => heading.text())).toEqual(["불편한 점과 변화", "불편 정도", "상담 목표"]);
  expect(record.findAll("[data-field]").map(field => field.attributes("data-field"))).toEqual(["V02", "V03", "V03_NOTE", "V04", "V02_GOAL"]);
  expect(panel.find("details").exists()).toBe(false);
  expect(wrapper.emitted("update:draft")).toBeUndefined();
});

it("고객이 고른 유형은 사전 답변에 보여 주고 방문 상담 기록에서 추가할 유형을 선택한다", async () => {
  const wrapper = await mountVisitForm({ patientTypes: ["NAIL"], confirmedTypes: ["NAIL"] });
  const panel = wrapper.get("#visit-today");
  expect(panel.get(".visit-sources #confirmation-C01 dd").text()).toBe("발톱");
  const types = panel.get('[aria-labelledby="visit-today-record-title"]').get('[data-visit-block="types"]');
  expect(types.get("h4").text()).toBe("추가 상담 유형");
  expect(types.find('input[value="NAIL"]').exists()).toBe(false);
  const add = types.get('input[value="PAIN_INSOLE"]');
  await add.setValue(true);
  expect(lastDraft(wrapper).confirmedTypes).toEqual(["NAIL", "PAIN_INSOLE"]);
  await add.setValue(false);
  expect(lastDraft(wrapper).confirmedTypes).toEqual(["NAIL"]);
  expect(wrapper.props("submission").answers.C01).toEqual(["NAIL"]);
});

it("네 탭의 사전 답변은 읽기 전용이고 답변이 없는 질문은 생략한다", async () => {
  const wrapper = await mountVisitForm({
    answers: { C02: "고객 원답", C04: 0, C05: ["출혈"], C11: ["운동화"], P14: "없음" },
    confirmations: { C02: { status: "CONFIRMED", value: "이전 정정", note: "이전 메모", reason: "이전 방문" } },
  });
  for (const [tab, question, answer] of [
    ["today", "C02", "고객 원답"], ["safety", "C05", "출혈"], ["observe", "C11", "운동화"], ["decision", "P14", "없음"],
  ]) {
    await wrapper.get(`#visit-tab-${tab}`).trigger("click");
    const panel = wrapper.get(`#visit-${tab}`);
    expect(panel.get(`#confirmation-${question} .readonly-answer`).text()).toBe(answer);
    expect(panel.get(".visit-sources").find("input, textarea, button, select").exists()).toBe(false);
    expect(panel.find('[id^="confirm-note-"], [id^="confirm-status-"], [id^="confirm-reason-"]').exists()).toBe(false);
    expect(panel.text()).not.toContain("이전 메모");
  }
  expect(wrapper.get("#confirmation-C04 .readonly-answer").text()).toBe("0 / 10");
  expect(wrapper.find("#confirmation-C13").exists()).toBe(false);
  expect(wrapper.emitted("update:draft")).toBeUndefined();
});
it("다른 세 탭도 사전 답변을 상단 한 곳에 모으고 방문 입력과 부가 기능은 기록 영역에 둔다", async () => {
  const wrapper = await mountVisitForm({
    answers: { C11: ["운동화"], P14: "기성 인솔" }, fields: { V02_GOAL: "다시 오래 걷기" },
  });
  await wrapper.setProps({ consultationId: workId });
  for (const [tab, question, field] of [
    ["safety", "C05", "V10_SAFETY"], ["observe", "C11", "V07"], ["decision", "P14", "V10"],
  ]) {
    await wrapper.get(`#visit-tab-${tab}`).trigger("click");
    const panel = wrapper.get(`#visit-${tab}`);
    expect(panel.findAll("h3").map(heading => heading.text())).toEqual(["사전 질문 답변", "방문 상담 기록"]);
    const source = panel.get(`section[aria-labelledby="visit-${tab}-answers-title"]`);
    const record = panel.get(`section[aria-labelledby="visit-${tab}-record-title"]`);
    expect(source.get(`#confirmation-${question} dd`).isVisible()).toBe(true);
    expect(source.find("[data-field]").exists()).toBe(false);
    expect(record.find(".readonly-answer, details").exists()).toBe(false);
    expect(record.get(`[data-field="${field}"]`).isVisible()).toBe(true);
  }
  expect(wrapper.find('#visit-observe a[href$="/photos"]').exists()).toBe(false);
  expect(wrapper.get('[data-visit-block="observations"] .visit-inputs').findAll('[data-field]').at(-1)?.attributes("data-field")).toBe("V09_JUDGEMENT");
  expect(wrapper.get('#visit-decision .visit-record .visit-goal').text()).toContain("다시 오래 걷기");
  expect(wrapper.emitted("update:draft")).toBeUndefined();
});

it("관련 사전 답변이 없는 결과 탭은 방문 상담 기록부터 보여 준다", async () => {
  const wrapper = await mountVisitForm({ patientTypes: ["NAIL"], confirmedTypes: ["NAIL"] });
  await wrapper.get("#visit-tab-decision").trigger("click");
  const panel = wrapper.get("#visit-decision");
  expect(panel.findAll("h3").map(heading => heading.text())).toEqual(["방문 상담 기록"]);
  expect(panel.get("#visit-NV08").isVisible()).toBe(true);
  expect(panel.find("#visit-PV11").exists()).toBe(false);
});
it("네 탭에서 한 영역씩 열고 다시 돌아와도 입력값을 유지한다", async () => {
  const wrapper = await mountVisitForm();
  const tabs = wrapper.get('[role="tablist"]').findAll('[role="tab"]');
  expect(tabs.map(tab => tab.text())).toEqual(["오늘의 상담", "주의사항 확인", "부위별 확인", "상담 결과와 다음 계획"]);
  const visible = () => wrapper.findAll('[role="tabpanel"]').filter(panel => panel.isVisible()).map(panel => panel.attributes("id"));
  expect(visible()).toEqual(["visit-today"]);
  await wrapper.get("#visit-V02").setValue("오래 서 있을 때 불편");
  await tabs[2]!.trigger("click");
  expect(visible()).toEqual(["visit-observe"]);
  expect(tabs[2]!.attributes("aria-selected")).toBe("true");
  await tabs[2]!.trigger("keydown", { key: "ArrowRight" });
  expect(visible()).toEqual(["visit-decision"]);
  expect(document.activeElement).toBe(tabs[3]!.element);
  await tabs[3]!.trigger("keydown", { key: "Home" });
  expect(visible()).toEqual(["visit-today"]);
  expect(wrapper.get<HTMLTextAreaElement>("#visit-V02").element.value).toBe("오래 서 있을 때 불편");
});

it("잠긴 방문상담에서는 입력을 바꿀 수 없고 발도장 도구가 보이지 않는다", async () => {
  const wrapper = await mountVisitForm({ disabled: true, fields: { V02: "보존할 합성 방문 값" } });
  await wrapper.setProps({ consultationId: workId });
  const before = JSON.parse(JSON.stringify(lastDraft(wrapper))) as VisitPayload;
  expect(wrapper.find('[data-test="capture-summary"]').exists()).toBe(false);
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

it("네 구역에 관련 답변을 배치하고 필수 입력을 바로 표시한다", async () => {
  const wrapper = await mountVisitForm();   // 발톱+통증 합성 제출, 주의 C05·C09
  expect(wrapper.findAll("section.visit-section h2").map((h) => h.text())).toEqual(["오늘의 상담", "주의사항 확인", "부위별 확인", "상담 결과와 다음 계획"]);
  expect(wrapper.get("#visit-NV10").element.closest("details")).toBeNull();
});
it("두 유형의 실제 표시 대상 방문 필드를 중복·누락 없이 배치한다", async () => {
  const fields = { PV07_STATE: "측정", V03: "악화", V10: "의료기관 우선", V10_SAFETY: "합성 안전 확인" };
  const wrapper = await mountVisitForm({ fields });
  const expected = visitFields.filter(field => visitFieldVisible(field, ["NAIL", "PAIN_INSOLE"])).map(field => field.id).sort();
  const actual = wrapper.findAll(".visit-section .work-field").map(field => field.attributes("data-field")).filter(id => visitFields.some(field => field.id === id)).sort();
  expect(actual).toEqual(expected);
});
it("발가락은 왼발/오른발로, 점수는 0~10 버튼으로 입력하고 0을 저장값으로 보낸다", async () => {
  const wrapper = await mountVisitForm();
  expect(wrapper.find('[data-field="NV01"] fieldset fieldset legend').text()).toBe("왼발");
  await wrapper.find('[data-field="V04"] input[value="0"]').setValue(true);
  expect(lastDraft(wrapper).fields.V04).toBe(0);
});
it("선택 점수 NV02_PRESSURE는 초기 미입력에서 선택할 수 있고 다른 값으로 바꿀 수 있다", async () => {
  const wrapper = await mountVisitForm();
  const pressure = () => wrapper.get('[data-field="NV02_PRESSURE"]');
  await wrapper.get("#visit-V02").setValue("합성 주호소");
  expect(pressure().find('input:checked').exists()).toBe(false);
  await pressure().get('input[value="3"]').setValue(true);
  expect(lastDraft(wrapper).fields.NV02_PRESSURE).toBe(3);
  expect(pressure().find('button').exists()).toBe(false);
  await pressure().get('input[value="0"]').setValue(true);
  expect(lastDraft(wrapper).fields.NV02_PRESSURE).toBe(0);
  expect(lastDraft(wrapper).fields.V02).toBe("합성 주호소");
  await wrapper.setProps({ disabled: true });
  expect(pressure().findAll('input:disabled')).toHaveLength(11);
});
it("저장값 0인 선택 점수는 0으로 다시 보인다", async () => {
  const wrapper = await mountVisitForm({ fields: { NV02_PRESSURE: 0 } });
  expect(wrapper.get('[data-field="NV02_PRESSURE"] input[value="0"]').element).toHaveProperty("checked", true);
  expect(wrapper.get('[data-field="NV02_PRESSURE"]').find('button').exists()).toBe(false);
});
it("다른 방문 필드는 값을 유지하고 조건부 실측만 기존 규칙대로 정리한다", async () => {
  const wrapper = await mountVisitForm({ fields: { NV02_PRESSURE: 3, V02: "합성 편집", PV07_STATE: "측정", PV07_LEFT_LENGTH: 240 } });
  const field = wrapper.get('[data-field="NV02_PRESSURE"]');
  const details = field.element.closest("details");
  expect(details).toBeNull();
  await wrapper.get("#visit-V02").setValue("합성 변경");
  expect(lastDraft(wrapper).fields.NV02_PRESSURE).toBe(3);
  await wrapper.get('#visit-PV07_STATE input[value="미측정"]').setValue(true);
  expect(lastDraft(wrapper).fields).not.toHaveProperty("PV07_LEFT_LENGTH");
  expect(wrapper.find("#visit-PV07_LEFT_LENGTH").exists()).toBe(false);
});
it("짧은 단일은 다른 답변을 선택할 수 있고 대표 드롭다운은 고른 대상만 제공한다", async () => {
  const wrapper = await mountVisitForm({ fields: { NV01: ["L1"], NV01_REP: "L1", V03: "동일" } });
  const representative = wrapper.get('#visit-NV01_REP[role="combobox"]');
  const options = await openOptions(representative);
  expect(options.findAll('[role="option"]').map(option => option.text())).toEqual(["하나를 선택해 주세요", "L1"]);
  const change = wrapper.get('#visit-V03');
  expect(change.get('input[value="동일"]').element).toHaveProperty("checked", true);
  expect(change.find('button').exists()).toBe(false);
  await change.get('input[value="호전"]').setValue(true);
  expect(lastDraft(wrapper).fields.V03).toBe("호전");
  expect(lastDraft(wrapper).fields.NV01_REP).toBe("L1");
  await chooseOption(representative, "하나를 선택해 주세요");
  expect(lastDraft(wrapper).fields).not.toHaveProperty("NV01_REP");
});
it("오류 링크는 해당 탭을 열고 실제 입력에 초점을 주며 연결 불가 오류는 글자로 둔다", async () => {
  const wrapper = await mountVisitForm({ errors: { "fields.NV02_LOCATION": "합성 오류", definitionVersion: "버전 확인" } });
  expect(wrapper.find(".work-error-summary").exists()).toBe(true);
  const target = wrapper.get("#visit-NV02_LOCATION"); expect(target.element.closest("details")).toBeNull();
  const summary = wrapper.get(".work-error-summary"); expect(summary.findAll("a")).toHaveLength(1);
  await summary.get('a[href="#visit-NV02_LOCATION"]').trigger("click");
  expect(target.isVisible()).toBe(true); expect(document.activeElement).toBe(target.element);
  expect(summary.text()).toContain("입력 확인 · 버전 확인");
});
it.each(["V02", "NV01_REP", "PV01"])("일반 라벨 %s의 코드·필수·입력 연결과 오류 이동을 보존한다", async id => {
  const wrapper = await mountVisitForm({ errors: { [`fields.${id}`]: "합성 필수 오류" } });
  const label = wrapper.get<HTMLLabelElement>(`#visit-${id}-label`);
  const control = wrapper.get<HTMLElement>(`#visit-${id}`);
  expect(label.find('.field-code').exists()).toBe(false); expect(label.get('.required-mark').text()).toBe('필수');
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


it("네 방문 탭에 사전 답변을 복사하는 버튼이 없고 고객이 고른 목표는 답변으로만 보인다", async () => {
  const wrapper = await mountVisitForm({ answers: { C02: "오래 걸으면 불편", C13: ["상태 확인", "신발 상담"], C11: ["운동화", "구두"], P01: ["왼쪽 뒤꿈치"] } });
  const buttons = wrapper.findAll(".visit-section button").map(button => button.text());
  expect(buttons).not.toContain("답변 그대로 사용");
  expect(buttons).not.toContain("신발 상담");
  expect(buttons).not.toContain("상태 확인");
  expect(wrapper.get("#confirmation-C13 dd").text()).toBe("상태 확인, 신발 상담");
  expect(lastDraft(wrapper).fields).toEqual({});
  await wrapper.get("#visit-V02_GOAL").setValue("오늘 정한 목표");
  expect(wrapper.get("#visit-decision .visit-goal").text()).toContain("오늘 정한 목표");
  expect(lastDraft(wrapper).fields).toEqual({ V02_GOAL: "오늘 정한 목표" });
  expect(wrapper.props("submission").answers.C13).toEqual(["상태 확인", "신발 상담"]);
});

it("주의사항은 안내 문구 없이 기존 안내를 열고 수정하며 필수 표시와 접근 가능한 이름을 유지한다", async () => {
  const existing = { status: "CONFIRMED", value: ["없음"], reason: "이전 정정", note: "과거 기록" } as const;
  const wrapper = await mountVisitForm({ fields: { V10: "보류", V10_SAFETY: "이전 안내 내용" }, confirmations: { C05: { ...existing, value: [...existing.value] } } });
  await wrapper.get("#visit-tab-safety").trigger("click");
  const panel = wrapper.get("#visit-safety");
  expect(panel.get("#confirmation-C05 .readonly-answer").text()).toBe("출혈, 고름");
  expect(panel.text()).not.toContain("과거 기록");
  const input = panel.get<HTMLTextAreaElement>(".visit-record #visit-V10_SAFETY");
  expect(input.element.value).toBe("이전 안내 내용");
  expect(input.attributes("aria-label")).toBe("고객에게 안내한 내용");
  expect(panel.text()).not.toContain("고객에게 안내한 내용");
  expect(panel.get('[data-field="V10_SAFETY"] .required-mark').text()).toBe("필수");
  await input.setValue("이번 방문에서 안내한 내용");
  expect(lastDraft(wrapper).fields.V10_SAFETY).toBe("이번 방문에서 안내한 내용");
  expect(lastDraft(wrapper).confirmations.C05).toEqual(existing);
  expect(wrapper.props("submission").answers.C05).toEqual(["출혈", "고름"]);
});

it("관련 질문의 답변은 고객이 작성한 조건과 유형을 기준으로 표시한다", async () => {
  const wrapper = await mountVisitForm({ patientTypes: ["NAIL"], answers: { N02: ["통증"], N05: ["신발"], P14: "기성 인솔" },
    confirmations: { N02: { status: "CONFIRMED", value: ["외관만"], reason: "이전 정정", note: "" } } });
  expect(wrapper.get("#confirmation-N05").text()).toContain("신발");
  expect(wrapper.find("#confirmation-P14").exists()).toBe(false);
  const ids = [...wrapper.element.querySelectorAll("[id]")].map(element => element.id);
  expect(new Set(ids).size).toBe(ids.length);
});

it("부위별 증상 중 주의 응답은 주의사항 탭에서도 원답으로 읽을 수 있다", async () => {
  const wrapper = await mountVisitForm({ answers: { N02: ["통증", "출혈"], P08: ["없음"] } });
  const safety = wrapper.get("#visit-safety");
  expect(safety.text()).toContain("통증, 출혈");
  expect(safety.text()).not.toContain("붓기·열감·멍·변색·감각");
  expect(wrapper.get("#visit-observe #confirmation-N02 dd").text()).toBe("통증, 출혈");
  expect(safety.find(".visit-sources textarea").exists()).toBe(false);
  const ids = wrapper.findAll("[id]").map(node => node.attributes("id"));
  expect(new Set(ids).size).toBe(ids.length);
});
