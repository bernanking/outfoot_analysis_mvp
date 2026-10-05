import { defineStore } from "pinia";
import { ref } from "vue";

// 환자 목록의 검색어 기억(T05). 이름·전화번호가 브라우저 주소·방문 기록·정적 호스팅 요청 기록에 남지 않도록 URL 쿼리에 넣지 않고
// 이 탭의 메모리에만 둡니다(새로 고침하면 사라짐). 로그인 세션이 끝나면 지웁니다(다음 사용자에게 남지 않게).
export const usePatientListStore = defineStore("patientList", () => {
  const query = ref("");
  /** 등록 직후 상세 화면에 한 번 보여 줄 안내(환자 ID만, URL에 넣지 않음). */
  const pendingNotice = ref<{ patientId: string; kind: "CREATED" } | null>(null);
  function takeNotice(patientId: string): "CREATED" | null {
    const notice = pendingNotice.value;
    pendingNotice.value = null;
    return notice && notice.patientId === patientId ? notice.kind : null;
  }
  function reset(): void {
    query.value = "";
    pendingNotice.value = null;
  }
  return { query, pendingNotice, takeNotice, reset };
});
