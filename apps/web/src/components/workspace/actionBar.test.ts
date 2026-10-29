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
});
