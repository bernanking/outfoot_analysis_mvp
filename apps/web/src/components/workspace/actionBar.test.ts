import { afterEach, describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import WorkActionBar from "./WorkActionBar.vue";

let wrapper: ReturnType<typeof mount> | undefined;
afterEach(() => { wrapper?.unmount(); vi.unstubAllGlobals(); });
describe("행동 바의 보조 행동", () => {
  it("matchMedia 미지원 때도 모든 행동을 제공한다", () => {
    wrapper = mount(WorkActionBar, { props: { statusText: "작성 중" }, slots: { more: '<button>변경 취소</button>', secondary: '<button>작성 중으로 저장</button>', primary: '<button>확인 완료로 저장</button>' } });
    expect(wrapper.findAll("button")).toHaveLength(3); expect(wrapper.find("details").exists()).toBe(false);
    expect(wrapper.get('[role="status"]').text()).toBe("작성 중");
  });
  it("화면 조건 변화에 따라 더보기만 이동하고 구독을 정리한다", async () => {
    let notify: (() => void) | undefined;
    const query = { matches: false, addEventListener: vi.fn((_event: string, listener: () => void) => { notify = listener; }), removeEventListener: vi.fn() };
    const match = vi.fn(() => query); vi.stubGlobal("matchMedia", match);
    wrapper = mount(WorkActionBar, { props: { statusText: "작성 중" }, slots: { more: '<button>변경 취소</button>', secondary: '<button>저장</button>' } });
    expect(match).toHaveBeenCalledWith("(width < 768px)"); expect(wrapper.find("details").exists()).toBe(false);
    query.matches = true; notify!(); await nextTick();
    expect(wrapper.get('[data-test="more-menu"] button').text()).toBe("변경 취소");
    expect(wrapper.findAll("button")).toHaveLength(2);
    wrapper.unmount(); expect(query.removeEventListener).toHaveBeenCalledWith("change", notify); wrapper = undefined;
  });
  it("명시 초점 복귀 호출만 더보기를 닫고 상태를 초점 가능하게 한다", async () => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    const bar = mount(WorkActionBar, { attachTo: document.body, props: { statusText: "저장 기준으로 되돌렸습니다" }, slots: { more: '<button>변경 취소</button>' } }); wrapper = bar;
    const menu = bar.get<HTMLDetailsElement>('details'); menu.element.open = true;
    const cancel = bar.get<HTMLButtonElement>('button').element; cancel.focus();
    await bar.setProps({ statusText: '화면 입력과 저장 기준이 같습니다' });
    expect(document.activeElement).toBe(cancel); expect(menu.element.open).toBe(true);
    bar.vm.focusStatus();
    expect(menu.element.open).toBe(false); expect(document.activeElement).toBe(bar.get('[role="status"]').element);
    expect(bar.get('[role="status"]').attributes('tabindex')).toBe('-1');
  });

});
