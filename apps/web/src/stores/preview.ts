import { defineStore } from "pinia";
import { ref } from "vue";

// 합성 시안 화면의 탐색 기억(목록으로 돌아갈 때 검색·필터 유지)만 둡니다.
// 현재 사용자·역할은 실제 로그인 세션(stores/session.ts)이 맡으며, 시안 역할 선택은 T03에서 없앴습니다.
export const usePreviewStore = defineStore("preview", () => {
  // 상담 상세에서 목록으로 돌아갈 때 마지막 검색·필터 조건을 유지합니다.
  // 환자 목록은 T05부터 실제 데이터라 검색어를 URL에 넣지 않고 stores/patientList.ts(메모리)에 둡니다.
  const lastConsultationListPath = ref("/consultations");
  /** 로그인 세션이 끝날 때 검색·필터 기억을 지웁니다(다음 사용자에게 남지 않게). */
  function resetPaths(): void {
    lastConsultationListPath.value = "/consultations";
  }
  return { lastConsultationListPath, resetPaths };
});
