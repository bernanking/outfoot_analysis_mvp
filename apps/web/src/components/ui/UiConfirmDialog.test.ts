// UiConfirmDialog.test.ts
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { appRoot, bodyButton, bodyGet } from "../../test/dom";
import UiConfirmDialog from "./UiConfirmDialog.vue";

const mounted: VueWrapper[] = [];
afterEach(() => { mounted.splice(0).forEach((wrapper) => wrapper.unmount()); document.body.innerHTML = ""; });
describe("위험 행동 확인", () => {
  it("대상 정보와 영향을 보여 주고 취소에 첫 포커스를 둔다", async () => {
    const wrapper = mount(UiConfirmDialog, { attachTo: appRoot(), props: { title: "파일을 삭제할까요?", confirmLabel: "파일 삭제", target: [{ label: "파일", value: "발도장 · 왼쪽" }] }, slots: { default: "원본은 보존됩니다." } });
    mounted.push(wrapper); await flushPromises();
    expect(bodyGet('[role="alertdialog"]').attributes("aria-labelledby")).toBeTruthy();
    expect(bodyGet('[role="alertdialog"]').text()).toContain("발도장 · 왼쪽");   // Teleport되므로 wrapper.text()가 아님
    expect(document.activeElement?.textContent).toContain("취소");
  });
  it("Esc와 취소는 cancel, 확인은 confirm, 처리 중에는 닫지 않는다", async () => {
    const wrapper = mount(UiConfirmDialog, { attachTo: appRoot(), props: { title: "t", confirmLabel: "삭제", target: [], busy: true } });
    mounted.push(wrapper); await flushPromises();
    await bodyGet('[role="alertdialog"]').trigger("keydown", { key: "Escape" });
    expect(wrapper.emitted("cancel")).toBeUndefined();
    await wrapper.setProps({ busy: false });
    await bodyGet('[role="alertdialog"]').trigger("keydown", { key: "Escape" });
    expect(wrapper.emitted("cancel")).toHaveLength(1);
    await bodyGet('[data-test="confirm"]').trigger("click");
    expect(wrapper.emitted("confirm")).toHaveLength(1);
  });
  // 재검토 N3: JSDOM에서는 키 이벤트 차단(defaultPrevented)과 focus() 호출 결과만 검사합니다. 실제 Tab 이동은 Task 23 브라우저 확인.
  it("처리 중이라 누를 요소가 없으면 Tab·Shift+Tab을 막고 초점을 패널에 두며, Esc로 닫지 않는다", async () => {
    const wrapper = mount(UiConfirmDialog, { attachTo: appRoot(), props: { title: "t", confirmLabel: "삭제", target: [] } });
    mounted.push(wrapper); await flushPromises();
    const panel = bodyGet('[role="alertdialog"]').element as HTMLElement;
    expect(document.activeElement?.textContent).toBe("취소");
    await wrapper.setProps({ busy: true }); await flushPromises();
    expect(document.activeElement).toBe(panel);                     // 초점이 있던 취소 버튼이 비활성화되면 패널(tabindex="-1")로
    for (const shiftKey of [false, true]) {
      const event = new KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true });
      panel.dispatchEvent(event);
      expect(event.defaultPrevented, `shift=${shiftKey}`).toBe(true);
      expect(document.activeElement).toBe(panel);
    }
    panel.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(wrapper.emitted("cancel")).toBeUndefined();               // 처리 중 Esc·취소로 닫지 않는 기존 계약
  });
  it("처음부터 처리 중이면 패널에 초점을 두고, 처리가 끝나면 취소 버튼으로 돌려 Tab 순환을 이어 간다", async () => {
    const wrapper = mount(UiConfirmDialog, { attachTo: appRoot(), props: { title: "t", confirmLabel: "삭제", target: [], busy: true } });
    mounted.push(wrapper); await flushPromises();
    const panel = bodyGet('[role="alertdialog"]').element as HTMLElement;
    expect(document.activeElement).toBe(panel);
    await wrapper.setProps({ busy: false }); await flushPromises();
    expect(document.activeElement?.textContent).toBe("취소");
    (bodyGet('[data-test="confirm"]').element as HTMLElement).focus();
    const event = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    panel.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement?.textContent).toBe("취소");        // 마지막 → 첫 요소로 순환
  });
  it("cancelDisabled이면 취소·Esc로 닫지 않고 첫 조작 요소에 초점을 둔다(재검토 N5 — 결과 불명 대기용)", async () => {
    const wrapper = mount(UiConfirmDialog, { attachTo: appRoot(), props: { title: "t", confirmLabel: "삭제", target: [], cancelDisabled: true, confirmDisabled: true }, slots: { default: '<button id="recover" type="button">같은 요청으로 결과 확인</button>' } });
    mounted.push(wrapper); await flushPromises();
    expect(bodyButton("취소").attributes("disabled")).toBeDefined();
    expect(document.activeElement?.id).toBe("recover");
    bodyGet('[role="alertdialog"]').element.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(wrapper.emitted("cancel")).toBeUndefined();
  });
});
it("기술 정보 summary를 Tab 순환에 포함하고 처리 중에도 확인/취소 없이 읽을 수 있다", async () => {
  const wrapper = mount(UiConfirmDialog, { attachTo: appRoot(), props: { title: "확정 검토", confirmLabel: "확정", target: [] }, slots: { default: '<details><summary>기술 정보</summary><p>합성 버전</p></details><label><input type="checkbox">검토함</label>' } });
  mounted.push(wrapper); await flushPromises();
  const panel = bodyGet('[role="alertdialog"]').element as HTMLElement, summary = bodyGet('summary').element as HTMLElement;
  (bodyGet('[data-test="confirm"]').element as HTMLElement).focus();
  panel.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
  expect(document.activeElement).toBe(summary);
  panel.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true }));
  expect(document.activeElement).toBe(bodyGet('[data-test="confirm"]').element);
  await wrapper.setProps({ busy: true }); await flushPromises();
  panel.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
  expect(document.activeElement).toBe(summary); expect(wrapper.emitted('confirm')).toBeUndefined(); expect(wrapper.emitted('cancel')).toBeUndefined();
});
