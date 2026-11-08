/* eslint-disable vue/one-component-per-file -- 모달 소비 흐름별 테스트 호스트입니다. */
// apps/web/src/app/modalStack.test.ts — JSDOM은 inert의 실제 포커스·포인터 차단을 구현하지 않으므로
// DOM 구조(층 위치·inert 속성과 조상)·Esc 전파·초점 복귀 호출만 검사합니다. 실제 차단은 Task 23 브라우저 확인.
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { defineComponent, ref } from "vue";
import UiConfirmDialog from "../components/ui/UiConfirmDialog.vue";
import UiDialog from "../components/ui/UiDialog.vue";
import UiSidePanel from "../components/ui/UiSidePanel.vue";
import { appRoot, bodyFind, bodyGet, topModalLayer } from "../test/dom";
import { closeModal, openModalCount, restoreFocus } from "./modalStack";

const mounted: VueWrapper[] = [];
it.each(["dialog", "side", "confirm"])("%s Tab 경계는 닫힌 details 본문을 빼고 보이는 summary만 남긴다", async (kind) => {
  const slot = '<button id="slot-first">첫 행동</button><details id="outer"><summary id="outer-summary">더보기</summary><input id="hidden-input"><details id="inner"><summary id="inner-summary">안쪽 더보기</summary><input id="deep-input"></details></details>';
  const Host = defineComponent({
    components: { UiDialog, UiSidePanel, UiConfirmDialog },
    template: kind === "dialog" ? `<UiDialog title="합성 대화상자">${slot}</UiDialog>`
      : kind === "side" ? `<UiSidePanel open title="합성 패널">${slot}</UiSidePanel>`
        : `<UiConfirmDialog title="합성 확인" confirm-label="확인" :target="[]" cancel-disabled confirm-disabled>${slot}</UiConfirmDialog>`,
  });
  const wrapper = mount(Host, { attachTo: appRoot() }); mounted.push(wrapper); await flushPromises();
  const panel = bodyGet('[role="dialog"], [role="alertdialog"]');
  const first = panel.element.querySelector<HTMLButtonElement>("button:not([disabled])")!;
  for (const target of ["outer-summary", "inner-summary", "deep-input"]) {
    first.focus();
    await panel.trigger("keydown", { key: "Tab", shiftKey: true });
    expect(document.activeElement?.id).toBe(target);
    await panel.trigger("keydown", { key: "Tab" });
    expect(document.activeElement).toBe(first);
    if (target === "outer-summary") (bodyGet("#outer").element as HTMLDetailsElement).open = true;
    if (target === "inner-summary") (bodyGet("#inner").element as HTMLDetailsElement).open = true;
  }
});
afterEach(() => { mounted.splice(0).forEach((wrapper) => wrapper.unmount()); document.body.innerHTML = ""; });
// 실제 화면처럼 대화상자 안의 버튼이 확인 창을 엽니다(계정 관리 → 위험 행동 확인과 같은 중첩).
const Nested = defineComponent({
  components: { UiDialog, UiConfirmDialog },
  props: { persistent: { type: Boolean, default: false } },
  setup() { return { dialog: ref(false), confirm: ref(false), closed: ref(0) }; },
  template: `<button id="opener-a" type="button" @click="dialog = true">계정 관리</button>
    <UiDialog v-if="dialog" title="계정 관리" :persistent="persistent" @close="dialog = false; closed++">
      <button id="opener-b" type="button" @click="confirm = true">사용 중지…</button>
      <input id="dialog-input" aria-label="합성 입력">
      <UiConfirmDialog v-if="confirm" title="사용 중지할까요?" confirm-label="사용 중지" :target="[{ label: '계정', value: '합성 시술자' }]" data-test="confirm-layer" @cancel="confirm = false" @confirm="confirm = false" />
    </UiDialog>`,
});
async function openDialog(props: { persistent?: boolean } = {}) {
  const wrapper = mount(Nested, { attachTo: appRoot(), props }); mounted.push(wrapper);
  const opener = bodyGet("#opener-a"); (opener.element as HTMLElement).focus();
  await opener.trigger("click"); await flushPromises();
  return wrapper;
}
async function openConfirm() {
  const opener = bodyGet("#opener-b"); (opener.element as HTMLElement).focus();
  await opener.trigger("click"); await flushPromises();
}
// 층이 없으면(예: Teleport 전 구조) TypeError가 아니라 기대값 불일치로 실패하도록 먼저 확인합니다(하네스 규칙 3).
const layerOf = (selector: string) => { const layer = bodyGet(selector).element.closest(".modal-layer"); expect(layer, `${selector}의 모달 층`).not.toBeNull(); return layer!; };

describe("공통 모달 층", () => {
  it("모달은 #app 밖 #modal-root의 자기 층에 렌더되고, 배경 #app만 inert다", async () => {
    await openDialog();
    const layer = layerOf('[role="dialog"]');
    expect(layer.parentElement?.id).toBe("modal-root");
    expect(document.getElementById("app")!.contains(layer)).toBe(false);
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(true);
    expect(layer.closest("[inert]")).toBeNull();
    expect(document.activeElement?.textContent).toBe("계정 관리");          // 제목에 첫 초점(현행 UiDialog)
  });
  it("대화상자 안에서 연 확인 창은 아래 대화상자의 하위가 아닌 형제 층이고, 아래 층만 inert다", async () => {
    await openDialog(); await openConfirm();
    const confirm = bodyGet('[role="alertdialog"]');
    expect(confirm.attributes("data-test")).toBe("confirm-layer");              // 나머지 속성은 패널에 붙음
    expect(confirm.element.closest("[inert]")).toBeNull();                      // 위 층은 inert 조상이 없음
    expect(layerOf('[role="dialog"]').hasAttribute("inert")).toBe(true);
    expect(document.querySelectorAll("#modal-root > .modal-layer")).toHaveLength(2);
    expect(document.activeElement?.textContent).toBe("취소");
    const confirmLayer = confirm.element.closest<HTMLElement>(".modal-layer")!;
    expect(Number(confirmLayer.style.zIndex)).toBeGreaterThan(Number((layerOf('[role="dialog"]') as HTMLElement).style.zIndex));   // 표시 순서 = 모달 순서(재검토 N1)
    expect(topModalLayer()).toBe(confirmLayer);
  });
  it("아래 층에서 일어난 Tab·Esc는 처리하지 않는다(맨 위 층만 키 처리, 재검토 N3)", async () => {
    await openDialog(); await openConfirm();
    const lower = bodyGet('[role="dialog"]').element;
    for (const key of ["Tab", "Escape"]) {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      lower.dispatchEvent(event);
      expect(event.defaultPrevented, key).toBe(false);
    }
    expect(bodyFind('[role="dialog"]')).not.toBeNull();
    expect(bodyFind('[role="alertdialog"]')).not.toBeNull();
  });
  it("위 확인 창의 Esc는 그 창만 닫고 아래 대화상자로 전파되지 않으며, 초점은 확인 창을 연 버튼으로 돌아온다", async () => {
    const wrapper = await openDialog(); await openConfirm();
    await bodyGet('[role="alertdialog"]').trigger("keydown", { key: "Escape" }); await flushPromises();
    expect(bodyFind('[role="alertdialog"]')).toBeNull();
    expect(bodyFind('[role="dialog"]')).not.toBeNull();
    expect(wrapper.vm.closed).toBe(0);
    expect(layerOf('[role="dialog"]').hasAttribute("inert")).toBe(false);       // 아래 층이 다시 맨 위
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(true);   // 아래 대화상자가 열려 있어 유지
    expect(document.activeElement?.id).toBe("opener-b");
  });
  it("아래 층의 바깥 영역을 눌러도 닫히지 않는다(맨 위 층만 처리)", async () => {
    await openDialog(); await openConfirm();
    await layerOf('[role="dialog"]').querySelector<HTMLElement>(".dialog-backdrop")!.click(); await flushPromises();
    expect(bodyFind('[role="dialog"]')).not.toBeNull();
    expect(bodyFind('[role="alertdialog"]')).not.toBeNull();
  });
  it("마지막 모달을 닫으면 #app inert를 풀고 처음 연 버튼으로 초점이 돌아간다", async () => {
    await openDialog();
    await bodyGet('[role="dialog"]').trigger("keydown", { key: "Escape" }); await flushPromises();
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(false);
    expect(document.activeElement?.id).toBe("opener-a");
    expect(openModalCount()).toBe(0);
  });
  it("persistent 대화상자는 바깥 클릭으로 닫히지 않고 Esc로는 닫힌다(임시 비밀번호 전달 의미 유지)", async () => {
    await openDialog({ persistent: true });
    await bodyGet(".dialog-backdrop").trigger("click"); await flushPromises();
    expect(bodyFind('[role="dialog"]')).not.toBeNull();
    await bodyGet('[role="dialog"]').trigger("keydown", { key: "Escape" }); await flushPromises();
    expect(bodyFind('[role="dialog"]')).toBeNull();
  });
  it("순서에 없던 모달을 정리해도(중복 정리·처음부터 닫힘) 순서와 현재 입력 초점이 바뀌지 않는다(재검토 N4)", async () => {
    await openDialog();
    const input = bodyGet("#dialog-input").element as HTMLInputElement; input.focus();
    const stale = Symbol("stale");
    expect(closeModal(stale)).toBeNull();                  // 실제로 뺀 항목이 없음
    await restoreFocus(closeModal(stale)); await flushPromises();
    expect(openModalCount()).toBe(1);
    expect(document.activeElement).toBe(input);            // 남은 최상위 층으로 끌어가지 않음
  });
  it("모달이 열린 채 화면이 언마운트되면 순서·#app inert·층이 남지 않는다", async () => {
    const wrapper = await openDialog(); await openConfirm();
    expect(openModalCount()).toBe(2);
    mounted.splice(mounted.indexOf(wrapper), 1); wrapper.unmount(); await flushPromises();
    expect(openModalCount()).toBe(0);
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(false);
    expect(document.querySelectorAll("#modal-root > .modal-layer")).toHaveLength(0);
  });
});
