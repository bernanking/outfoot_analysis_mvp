import { defineStore } from "pinia";
import { reactive, ref } from "vue";
import type { ConsultationStatusFilter, ConsultationSearchRequest } from "@outfoot/contracts";

export type ConsultationHistoryFilters = Required<Pick<ConsultationSearchRequest, "query" | "status" | "assignee" | "concernType" | "safety">>;
type IssuedLink = { linkId: string; url: string };

// 상담 목록의 검색어·조건 기억(T06). 환자 이름·전화번호가 브라우저 주소·방문 기록·정적 호스팅 요청 기록에 남지 않도록 URL에 넣지 않고
// 이 탭의 메모리에만 둡니다(새로 고침하면 사라짐). 로그인 세션이 끝나면 지웁니다(다음 사용자에게 남지 않게).
export const useConsultationListStore = defineStore("consultationList", () => {
  const query = ref("");
  const draftQuery = ref<string | null>(null);
  const historyRequest = ref<ConsultationHistoryFilters | null>(null);
  const status = ref<ConsultationStatusFilter>("ALL");
  /** ALL · MINE · 담당자 ID */
  const assignee = ref<string>("ALL");
  const concernType = ref<NonNullable<ConsultationSearchRequest["concernType"]>>("ALL");
  const safety = ref<NonNullable<ConsultationSearchRequest["safety"]>>("ALL");
  /** 접수 직후 접수 상세에 한 번 보여 줄 안내(상담 ID만, URL에 넣지 않음). REPLAYED는 같은 요청 키로 이미 만든 상담을 돌려받은 경우. */
  const pendingNotice = ref<{ consultationId: string; kind: "CREATED" | "REPLAYED" } | null>(null);
  // 발급 응답의 원문은 이 탭의 메모리에만 둡니다. 현재 상세의 링크 상태·권한과 대조한 뒤 표시합니다.
  const issuedLinks = reactive(new Map<string, IssuedLink>());
  const issuedLinkGeneration = ref(0);
  function getIssuedLink(consultationId: string): IssuedLink | undefined {
    return issuedLinks.get(consultationId);
  }
  function rememberIssuedLink(consultationId: string, link: IssuedLink): void {
    issuedLinks.set(consultationId, link);
  }
  function forgetIssuedLink(consultationId: string): void {
    issuedLinks.delete(consultationId);
  }
  function clearIssuedLinks(): void {
    issuedLinkGeneration.value++;
    issuedLinks.clear();
  }
  function takeNotice(consultationId: string): "CREATED" | "REPLAYED" | null {
    const notice = pendingNotice.value;
    pendingNotice.value = null;
    return notice && notice.consultationId === consultationId ? notice.kind : null;
  }
  function reset(): void {
    query.value = "";
    draftQuery.value = null;
    historyRequest.value = null;
    status.value = "ALL";
    assignee.value = "ALL";
    concernType.value = "ALL";
    safety.value = "ALL";
    pendingNotice.value = null;
    clearIssuedLinks();
  }
  return { query, draftQuery, historyRequest, status, assignee, concernType, safety, pendingNotice, takeNotice, reset,
    issuedLinkGeneration, getIssuedLink, rememberIssuedLink, forgetIssuedLink, clearIssuedLinks };
});
