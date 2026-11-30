import type { VueWrapper } from "@vue/test-utils";
import type { WorkspaceInfo } from "../components/workspace/context";

// 하위 화면이 변경을 알릴 때 사용하는 작업 공간 재조회를 실행한다.
export function refreshVisitWorkspace(wrapper: VueWrapper): void {
  const workspace = wrapper.getComponent({ name: "ConsultationWorkspace" }).vm as unknown as Pick<WorkspaceInfo, "refreshWork">;
  workspace.refreshWork();
}
