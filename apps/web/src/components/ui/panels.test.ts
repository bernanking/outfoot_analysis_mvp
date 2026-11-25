/* eslint-disable vue/one-component-per-file -- 검사용 부품 두 개(중첩·형제 패널)를 한 테스트 파일에 둡니다. wrapper.vm 타입 추론이 필요해 defineComponent를 씁니다. */
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent, ref } from "vue";
import PrimeVue from "primevue/config";
import { openModalCount } from "../../app/modalStack";
import { appRoot, bodyButton, bodyFind, bodyGet, closeOptionList, openOptions, topModalLayer } from "../../test/dom";
import UiConfirmDialog from "./UiConfirmDialog.vue";
import UiSidePanel from "./UiSidePanel.vue";
import UiSelect from "./UiSelect.vue";
import UiEmptyState from "./UiEmptyState.vue";
import UiSkeleton from "./UiSkeleton.vue";

const mounted: VueWrapper[] = [];
afterEach(() => { mounted.splice(0).forEach((wrapper) => wrapper.unmount()); document.body.innerHTML = ""; });
// 실제 사용처처럼 패널 안의 버튼이 위 패널·확인 창을 엽니다(관리자 사용자 패널 → 사용 중지 확인과 같은 중첩, 최종 검토 R1).
const Nested = defineComponent({
  components: { UiSidePanel, UiConfirmDialog },
  setup() { return { a: ref(false), b: ref(false), confirm: ref(false), hideOpenerB: ref(false) }; },
  template: `<button id="opener-a" type="button" @click="a = true">A 열기</button>
    <UiSidePanel v-model:open="a" title="A">
      <button v-if="!hideOpenerB" id="opener-b" type="button" @click="b = true">B 열기</button>
      <button id="opener-confirm" type="button" @click="confirm = true">삭제…</button>
      <UiSidePanel v-model:open="b" title="B"><p>B 내용</p></UiSidePanel>
      <UiConfirmDialog v-if="confirm" title="삭제할까요?" confirm-label="삭제" :target="[]" @cancel="confirm = false" @confirm="confirm = false" />
    </UiSidePanel>`,
});
async function click(selector: string) {
  const target = bodyGet(selector); (target.element as HTMLElement).focus();
  await target.trigger("click"); await flushPromises();
}
async function openA() {
  const wrapper = mount(Nested, { attachTo: appRoot() }); mounted.push(wrapper);
  await click("#opener-a");
  return wrapper;
}
const layerOf = (label: string) => { const layer = bodyGet(`[aria-label="${label}"]`).element.closest(".modal-layer"); expect(layer, `${label} 패널의 모달 층`).not.toBeNull(); return layer!; };

describe("패널과 빈 상태", () => {
  it("사이드 패널에서 Tab은 선택을 유지하고 Escape는 선택 목록과 창을 차례로 닫는다", async () => {
    const host = defineComponent({
      components: { UiSidePanel, UiSelect },
      setup: () => ({ open: ref(true), role: ref("USER"), options: [{ value: "USER", label: "시술자" }, { value: "ADMIN", label: "관리자" }] }),
      template: `
        <UiSidePanel v-model:open="open" title="역할">
          <UiSelect v-model="role" label="역할 선택" :options="options" />
        </UiSidePanel>`,
    });
    mounted.push(mount(host, { attachTo: appRoot(), global: { plugins: [PrimeVue] } }));
    await flushPromises();
    const control = bodyGet('[role="combobox"]');
    const list = await openOptions(control);
    expect(bodyGet('[role="dialog"]').element.contains(list.element)).toBe(true);
    await control.trigger("keydown", { key: "ArrowDown", code: "ArrowDown" });
    await control.trigger("keydown", { key: "Tab", code: "Tab" });
    await vi.waitFor(() => expect(control.attributes("aria-expanded")).toBe("false"));
    expect(control.text()).toBe("시술자");
    await openOptions(control);
    await closeOptionList(control);
    expect(bodyFind('[role="dialog"]')).not.toBeNull();
    await control.trigger("keydown", { key: "Escape", code: "Escape" });
    expect(bodyFind('[role="dialog"]')).toBeNull();
  });
  // UiSidePanel은 Teleport로 #modal-root에 렌더하므로 wrapper.find가 아니라 document에서 찾습니다(하네스 bodyGet, R7).
  it("열린 패널은 제목과 dialog 역할을 갖고 Esc로 닫힌다", async () => {
    const wrapper = mount(UiSidePanel, { attachTo: appRoot(), props: { open: true, title: "요약·주의" }, slots: { default: "<p>내용</p>" } });
    mounted.push(wrapper); await flushPromises();
    const dialog = bodyGet('[role="dialog"]');
    expect(dialog.attributes("aria-label")).toBe("요약·주의");
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);          // Teleport: wrapper 안에는 없음
    await dialog.trigger("keydown", { key: "Escape" });
    expect(wrapper.emitted("update:open")!.at(-1)).toEqual([false]);
  });
  it("패널 안에서 연 위 패널은 아래 패널의 하위가 아닌 형제 층이고, 아래 층과 #app만 inert다(R1)", async () => {
    await openA(); await click("#opener-b");
    expect(layerOf("B").parentElement?.id).toBe("modal-root");
    expect(layerOf("A").contains(layerOf("B"))).toBe(false);
    expect(layerOf("A").hasAttribute("inert")).toBe(true);
    expect(bodyGet('[aria-label="B"]').element.closest("[inert]")).toBeNull();
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(true);
  });
  it("위 패널을 닫아도 아래 패널이 열려 있는 동안 #app은 inert이고, 초점은 위 패널을 연 버튼으로 돌아온다(재검토 F3)", async () => {
    const wrapper = await openA(); await click("#opener-b");
    await bodyGet('[aria-label="B"]').trigger("keydown", { key: "Escape" }); await flushPromises();
    expect(bodyFind('[aria-label="B"]')).toBeNull();
    expect(bodyFind('[aria-label="A"]')).not.toBeNull();                    // Esc가 아래 패널로 전파되지 않음
    expect(wrapper.vm.a).toBe(true);
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(true);
    expect(layerOf("A").hasAttribute("inert")).toBe(false);
    expect(document.activeElement?.id).toBe("opener-b");
    await bodyGet('[aria-label="A"]').trigger("keydown", { key: "Escape" }); await flushPromises();
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(false);   // 마지막이 닫힌 뒤 해제
    expect(document.activeElement?.id).toBe("opener-a");                         // 해제 뒤 초점 복귀
  });
  it("패널 안에서 연 확인 창은 inert 조상이 없고, 취소하면 패널로 초점이 돌아온다(Codex 메모리 검사 사례)", async () => {
    await openA(); await click("#opener-confirm");
    expect(bodyGet('[role="alertdialog"]').element.closest("[inert]")).toBeNull();
    expect(layerOf("A").hasAttribute("inert")).toBe(true);
    await bodyGet('[role="alertdialog"] .secondary-button').trigger("click"); await flushPromises();
    expect(layerOf("A").hasAttribute("inert")).toBe(false);
    expect(document.activeElement?.id).toBe("opener-confirm");
  });
  it("Tab은 맨 위 패널 안에서 순환한다", async () => {
    await openA();
    (document.getElementById("opener-confirm") as HTMLElement).focus();     // A의 마지막 요소
    bodyGet('[aria-label="A"]').element.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    expect(document.activeElement?.textContent).toBe("닫기");               // 마지막 → 첫 요소(헤더의 닫기)
  });
  it("열린 채 언마운트해도 모달 순서·#app inert·층이 남지 않는다", async () => {
    const wrapper = await openA(); await click("#opener-b");
    expect(openModalCount()).toBe(2);
    mounted.splice(mounted.indexOf(wrapper), 1); wrapper.unmount(); await flushPromises();
    expect(openModalCount()).toBe(0);
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(false);
    expect(document.querySelectorAll("#modal-root > .modal-layer")).toHaveLength(0);
  });
  // 재검토 N1: 미리 마운트된 형제 패널은 닫혀 있어도 Teleport 위치(DOM 앞뒤)가 마운트 순서로 정해집니다. 연 순서와 DOM 순서가 달라도
  // 표시 순서(z-index)·inert·키 처리·bodyButton이 모두 모달 순서를 따르는지 검사합니다. 열기는 상태로 직접 바꾸는 (가) 부품 검사입니다.
  // 실제 화면에서 역순이 생기는지는 이 사례로 판단하지 않습니다(예: 요약 패널 → 그 안의 QR 패널은 중첩이라 역순을 보장하지 않음).
  // 실제 화면·검증 전용 하네스의 겹침 표시는 Task 23 ‘모달 층 실제 브라우저 절차’ ⑥에서 DOM 순서·깊이를 먼저 기록한 뒤 판정합니다.
  const Siblings = defineComponent({
    components: { UiSidePanel },
    setup() { return { a: ref(false), b: ref(false), c: ref(false), showC: ref(true) }; },
    template: `<button id="opener-a" type="button" @click="a = true">A 열기</button><button id="opener-b" type="button" @click="b = true">B 열기</button>
      <UiSidePanel v-model:open="a" title="A"><p>A 내용</p></UiSidePanel>
      <UiSidePanel v-model:open="b" title="B"><input id="b-input" aria-label="B 입력"></UiSidePanel>
      <UiSidePanel v-if="showC" v-model:open="c" title="C"><p>C 내용</p></UiSidePanel>`,
  });
  const zOf = (label: string) => Number((layerOf(label) as HTMLElement).style.zIndex);
  async function openSiblings(order: ReadonlyArray<"a" | "b">) {
    const wrapper = mount(Siblings, { attachTo: appRoot() }); mounted.push(wrapper);
    for (const key of order) { (document.getElementById(`opener-${key}`) as HTMLElement).focus(); wrapper.vm[key] = true; await flushPromises(); }
    return wrapper;
  }
  it("미리 마운트된 형제 패널을 DOM 역순(B → A)으로 열어도 표시 순서·inert·최상위 버튼은 연 순서를 따른다", async () => {
    const wrapper = await openSiblings(["b", "a"]);
    expect(layerOf("A").compareDocumentPosition(layerOf("B")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();   // DOM은 A가 앞
    expect(zOf("A")).toBeGreaterThan(zOf("B"));                                      // 표시는 나중에 연 A가 위
    expect(layerOf("A").hasAttribute("inert")).toBe(false);
    expect(layerOf("B").hasAttribute("inert")).toBe(true);
    expect(topModalLayer()).toBe(layerOf("A"));
    expect(bodyButton("닫기").element.closest("[aria-label]")?.getAttribute("aria-label")).toBe("A");   // 두 층의 같은 이름 버튼 중 최상위 것
    await bodyButton("닫기").trigger("click"); await flushPromises();
    expect([wrapper.vm.a, wrapper.vm.b]).toEqual([false, true]);
    expect(layerOf("B").hasAttribute("inert")).toBe(false);                          // 위 층을 닫은 뒤 아래 층 inert 해제
    expect(document.activeElement).toBe(bodyGet('[aria-label="B"]').element);      // A를 연 위치(#app)는 아직 inert이므로 남은 최상위 패널로
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(true);
    await bodyButton("닫기").trigger("click"); await flushPromises();
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(false);
    expect(document.activeElement?.id).toBe("opener-b");                            // 마지막을 닫으면 B를 연 버튼으로
  });
  it("닫았다가 다시 열면 DOM 위치와 관계없이 다시 최상위가 된다", async () => {
    const wrapper = await openSiblings(["a", "b"]);
    expect(topModalLayer()).toBe(layerOf("B"));
    wrapper.vm.b = false; await flushPromises();
    wrapper.vm.b = true; await flushPromises();
    expect(topModalLayer()).toBe(layerOf("B"));
    wrapper.vm.a = false; await flushPromises();                                     // 아래 층을 먼저 닫음(순서 밖 닫기)
    wrapper.vm.a = true; await flushPromises();                                      // 다시 열면 A가 최상위(DOM은 여전히 앞)
    expect(topModalLayer()).toBe(layerOf("A"));
    expect(zOf("A")).toBeGreaterThan(zOf("B"));
    expect(layerOf("B").hasAttribute("inert")).toBe(true);
    expect(bodyButton("닫기").element.closest("[aria-label]")?.getAttribute("aria-label")).toBe("A");
  });
  // 재검토 N4: 다른 층의 정리가 지금 입력 중인 칸의 초점을 빼앗지 않아야 합니다(정상 닫기의 연 버튼 복귀·대체 이동은 위 사례들이 유지).
  it("위 층 B의 입력칸에 초점이 있는 동안 아래 층 A를 닫아도 초점은 그 입력칸에 남는다", async () => {
    const wrapper = await openSiblings(["a", "b"]);
    const input = bodyGet("#b-input").element as HTMLInputElement; input.focus();
    wrapper.vm.a = false; await flushPromises();
    expect(bodyFind('[aria-label="A"]')).toBeNull();
    expect(document.activeElement).toBe(input);
    expect(topModalLayer()).toBe(layerOf("B"));
  });
  it("처음부터 닫혀 있던 형제 패널이 언마운트돼도 열린 패널의 입력 초점과 순서가 바뀌지 않는다", async () => {
    const wrapper = await openSiblings(["b"]);
    const input = bodyGet("#b-input").element as HTMLInputElement; input.focus();
    wrapper.vm.showC = false; await flushPromises();
    expect(document.activeElement).toBe(input);
    expect(openModalCount()).toBe(1);
  });
  it("위 패널을 연 버튼이 사라졌으면 닫을 때 남은 최상위 패널로 초점을 옮긴다(대체 이동 유지)", async () => {
    const wrapper = await openA(); await click("#opener-b");
    wrapper.vm.hideOpenerB = true; await flushPromises();
    await bodyGet('[aria-label="B"]').trigger("keydown", { key: "Escape" }); await flushPromises();
    expect(bodyFind('[aria-label="B"]')).toBeNull();
    expect(document.activeElement).toBe(bodyGet('[aria-label="A"]').element);
  });
  it("형제 패널이 열린 채 언마운트돼도 순서·층·배경 inert가 남지 않는다", async () => {
    const wrapper = await openSiblings(["b", "a"]);
    expect(openModalCount()).toBe(2);
    mounted.splice(mounted.indexOf(wrapper), 1); wrapper.unmount(); await flushPromises();
    expect(openModalCount()).toBe(0);
    expect(document.querySelectorAll("#modal-root > .modal-layer")).toHaveLength(0);
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(false);
  });
  it("닫힌 패널은 그리지 않는다", () => {
    mounted.push(mount(UiSidePanel, { attachTo: appRoot(), props: { open: false, title: "x" } }));
    expect(bodyFind('[role="dialog"]')).toBeNull();
    expect(openModalCount()).toBe(0);
  });
  it("빈 상태는 무엇이 없는지와 다음 행동을 보여 준다", () => {
    const wrapper = mount(UiEmptyState, { props: { title: "등록된 파일이 없습니다", description: "왼쪽 발도장부터 올려 주세요." }, slots: { action: "<button>이미지 업로드</button>" } });
    expect(wrapper.text()).toContain("등록된 파일이 없습니다");
    expect(wrapper.find("button").text()).toBe("이미지 업로드");
  });
});
// 계획 Task 7 본문의 Skeleton 사례: 회색 막대 + 화면낭독기용 status 문장 하나.
describe("로딩 자리", () => {
  it("UiSkeleton은 줄 수만큼 회색 막대를 두고 status 문장 하나로 알린다", () => {
    const wrapper = mount(UiSkeleton, { props: { lines: 3, label: "상담을 불러오는 중" } });
    mounted.push(wrapper);
    expect(wrapper.findAll(".skeleton-line")).toHaveLength(3);
    expect(wrapper.findAll('[role="status"]')).toHaveLength(1);
    expect(wrapper.get('[role="status"]').text()).toBe("상담을 불러오는 중");
    expect(wrapper.get(".skeleton").attributes("aria-busy")).toBe("true");
  });
});
