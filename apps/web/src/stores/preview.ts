import { defineStore } from "pinia";
import { ref } from "vue";

// 합성 시안 화면의 탐색 기억(목록으로 돌아갈 때 검색·필터 유지)만 둡니다.
// 현재 사용자·역할은 실제 로그인 세션(stores/session.ts)이 맡으며, 시안 역할 선택은 T03에서 없앴습니다.
export const usePreviewStore = defineStore("preview", () => {
  // 상담 상세에서 목록으로 돌아갈 때 마지막 검색·필터 조건을 유지합니다.
  const lastConsultationListPath = ref("/consultations");
  // 환자 상세에서 목록으로 돌아갈 때도 마지막 검색 조건을 유지합니다. 상세로 바로 들어오면 기본 목록입니다.
  const lastPatientListPath = ref("/patients");
  /** 로그인 세션이 끝날 때 검색·필터 기억을 지웁니다(다음 사용자에게 남지 않게). */
  function resetPaths(): void {
    lastConsultationListPath.value = "/consultations";
    lastPatientListPath.value = "/patients";
  }
  return { lastConsultationListPath, lastPatientListPath, resetPaths };
});
