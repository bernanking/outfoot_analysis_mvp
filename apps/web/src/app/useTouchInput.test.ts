import { mount } from "@vue/test-utils";
import { defineComponent, h, nextTick } from "vue";
import { expect, it, vi } from "vitest";
import { useTouchInput } from "./useTouchInput";
import { stubMatchMedia } from "../test/media";
const Probe = defineComponent({ setup() { const touch = useTouchInput(); return () => h("span", String(touch.value)); } });
it("입력 방식 조건 하나만 구독하고 변경·해제한다", async () => {
  const query = stubMatchMedia(true); const wrapper = mount(Probe);
  expect(window.matchMedia).toHaveBeenCalledWith("(hover: none) and (pointer: coarse)");
  expect(wrapper.text()).toBe("true"); query.set(false); await nextTick(); expect(wrapper.text()).toBe("false");
  wrapper.unmount(); expect(query.listenerCount()).toBe(0);
});
it("matchMedia 미지원은 일반 업로드용 false다", () => {
  vi.stubGlobal("matchMedia", undefined); const wrapper = mount(Probe); expect(wrapper.text()).toBe("false"); wrapper.unmount();
});
