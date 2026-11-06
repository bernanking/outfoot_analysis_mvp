import { mount } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import { describe, expect, it } from "vitest";
import AdminPage from "./AdminPage.vue";

describe("관리자 화면 틀", () => {
  it.each([["/admin/users", "사용자"], ["/admin/records/consultations", "상담 기록"], ["/admin/records/audit", "감사 기록"]])("%s의 제목·경로 안내만 표시한다", async (path, title) => {
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/:pathMatch(.*)*", component: { template: "<div />" } }] }); await router.push(path);
    const wrapper = mount(AdminPage, { global: { plugins: [router], stubs: { AdminUsersPanel: true, AdminRecordsPanel: true } } });
    expect(wrapper.get("h1").text()).toBe(title); expect(wrapper.get(".breadcrumb").text()).toContain("관리");
    expect(wrapper.get('[aria-current="page"]').text()).toBe(title); expect(wrapper.find(".local-tabs").exists()).toBe(false);
    expect(wrapper.get(".page-heading p").text()).not.toBe(""); wrapper.unmount();
  });
});
