// inputs.test.ts
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import UiChoiceGroup from "./UiChoiceGroup.vue";
import UiScoreSelect from "./UiScoreSelect.vue";
import UiToeSelect from "./UiToeSelect.vue";
import UiField from "./UiField.vue";
import { defineComponent } from "vue";

it.each(["UiChoiceGroup", "UiScoreSelect", "UiToeSelect"])("%s는 기본 표시를 유지하고 요청한 선택 표시·도움말만 추가한다", async (name) => {
  const Host = defineComponent({
    components: { UiChoiceGroup, UiScoreSelect, UiToeSelect },
    props: { showOptional: Boolean, required: Boolean, help: { type: String, default: undefined }, error: { type: String, default: undefined } },
    template: `<${name} id="test-group" legend="합성 문항" :model-value="${name === "UiToeSelect" ? "[]" : "undefined"}" ${name === "UiChoiceGroup" ? ':options="[{value: \'one\', label: \'하나\'}]"' : ""} :show-optional="showOptional" :required="required" :help="help" :error="error" />`,
  });
  const wrapper = mount(Host);
  expect(wrapper.get("legend").text()).toBe("합성 문항");
  await wrapper.setProps({ showOptional: true, help: "원문 도움말", error: "합성 오류" });
  expect(wrapper.get("legend").text()).toContain("선택");
  expect(wrapper.get("fieldset").attributes("aria-describedby")).toContain("test-group-help");
  expect(wrapper.get("fieldset").attributes("aria-describedby")).toContain("test-group-error");
  expect(wrapper.get("#test-group-help").element.compareDocumentPosition(wrapper.get("input").element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await wrapper.setProps({ required: true });
  expect(wrapper.get("legend").text()).toContain("필수"); expect(wrapper.get("legend").text()).not.toContain("선택");
  wrapper.unmount();
});

describe("공통 입력 부품", () => {
  it("UiField는 라벨·도움말·오류를 입력과 연결한다", () => {
    const wrapper = mount(UiField, { props: { id: "f1", label: "주호소", required: true, help: "짧게", error: "입력해 주세요" },
      slots: { default: `<template #default="{ id, describedBy, invalid }"><input :id="id" :aria-describedby="describedBy" :aria-invalid="invalid"></template>` } });
    const input = wrapper.find("input");
    expect(wrapper.find("label").attributes("for")).toBe("f1");
    expect(input.attributes("aria-invalid")).toBe("true");
    expect(input.attributes("aria-describedby")).toBe("f1-help f1-error");
    expect(wrapper.text()).toContain("필수");
  });
  it("UiChoiceGroup 복수 선택에서 '없음'(exclusive)을 고르면 나머지를 해제한다", async () => {
    const wrapper = mount(UiChoiceGroup, { props: { legend: "현재 불편", multiple: true, modelValue: ["통증"], options: [{ value: "통증", label: "통증" }, { value: "없음", label: "없음", exclusive: true }] } });
    await wrapper.findAll("input")[1].setValue(true);
    expect(wrapper.emitted("update:modelValue")!.at(-1)).toEqual([["없음"]]);
  });
  it("UiScoreSelect는 0을 유효값으로 보내고 양끝 설명을 보여 준다", async () => {
    const wrapper = mount(UiScoreSelect, { props: { legend: "현재 불편 정도", modelValue: undefined, minLabel: "불편 없음", maxLabel: "가장 심함" } });
    expect(wrapper.findAll('input[type="radio"]')).toHaveLength(11);
    await wrapper.findAll('input[type="radio"]')[0].setValue(true);
    expect(wrapper.emitted("update:modelValue")!.at(-1)).toEqual([0]);
    expect(wrapper.text()).toContain("0 불편 없음");
  });
  it("선택 해제(clearable): 초기 미입력·선택·해제·저장값 0 재표시·비활성을 구분한다(최종 검토 R6)", async () => {
    const wrapper = mount(UiScoreSelect, { props: { id: "visit-NV02_PRESSURE", legend: "압박 시 점수", modelValue: undefined, clearable: true } });
    expect(wrapper.findAll("input:checked")).toHaveLength(0);                          // 초기 미입력: 아무것도 선택 안 됨
    expect(wrapper.find('[data-test="clear-score"]').exists()).toBe(false);            // 미입력이면 해제 버튼 없음
    await wrapper.get('input[value="3"]').setValue(true);
    expect(wrapper.emitted("update:modelValue")!.at(-1)).toEqual([3]);
    await wrapper.setProps({ modelValue: 0 });                                         // 저장값 0 재표시(0은 미입력이 아님)
    expect(wrapper.get('input[value="0"]').element).toHaveProperty("checked", true);
    await wrapper.get('[data-test="clear-score"]').trigger("click");
    expect(wrapper.emitted("update:modelValue")!.at(-1)).toEqual([undefined]);          // 해제는 0이 아니라 undefined
    await wrapper.setProps({ modelValue: undefined });
    expect(wrapper.findAll("input:checked")).toHaveLength(0);
    await wrapper.setProps({ modelValue: 3, disabled: true });
    expect(wrapper.find('[data-test="clear-score"]').exists()).toBe(false);            // 비활성이면 해제도 없음
    expect(wrapper.findAll("input:disabled")).toHaveLength(11);
  });
  it("clearable이 아니면 해제 버튼이 없고, 받은 id로 fieldset·legend·라디오 이름을 만든다(최종 검토 R5)", () => {
    const wrapper = mount(UiScoreSelect, { props: { id: "visit-V04", legend: "현재 불편점수", modelValue: 5, required: true } });
    expect(wrapper.find('[data-test="clear-score"]').exists()).toBe(false);
    expect(wrapper.get("fieldset").attributes("id")).toBe("visit-V04");
    expect(wrapper.get("legend").attributes("id")).toBe("visit-V04-label");
    expect(wrapper.findAll('input[type="radio"]').every((input) => input.attributes("name") === "visit-V04-score")).toBe(true);
  });
  it("단일 UiChoiceGroup(clearable)은 ‘선택 해제’로 미입력으로 돌아가고 받은 id를 쓴다", async () => {
    const wrapper = mount(UiChoiceGroup, { props: { id: "visit-V03", legend: "사전 이후 변화", modelValue: "호전", clearable: true, options: [{ value: "호전", label: "호전" }, { value: "동일", label: "동일" }] } });
    expect(wrapper.get("legend").attributes("id")).toBe("visit-V03-label");
    expect(wrapper.findAll('input[type="radio"]').every((input) => input.attributes("name") === "visit-V03-option")).toBe(true);
    await wrapper.get('[data-test="clear-choice"]').trigger("click");
    expect(wrapper.emitted("update:modelValue")!.at(-1)).toEqual([undefined]);
    await wrapper.setProps({ modelValue: undefined });
    expect(wrapper.find('[data-test="clear-choice"]').exists()).toBe(false);
  });
  it("UiToeSelect는 왼발·오른발을 따로 묶고 한글 위치를 표시한다", () => {
    const wrapper = mount(UiToeSelect, { props: { id: "visit-NV01", legend: "불편한 발톱", modelValue: ["R1"] } });
    const sets = wrapper.findAll("fieldset fieldset");
    expect(sets.map((set) => set.find("legend").text())).toEqual(["왼발", "오른발"]);
    expect(sets[0].text()).toContain("엄지");
    expect(sets[1].find('input[value="R1"]').element).toHaveProperty("checked", true);
    expect(wrapper.get("fieldset").attributes("id")).toBe("visit-NV01");
  });
});
