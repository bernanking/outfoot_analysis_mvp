import type { PreviewConsultation } from "../data/preview";
import { useSessionStore } from "../stores/session";

// 합성 업무 화면의 '수정 가능 예시'·'최종확정 버튼' 표시용 판정입니다. 실제 업무 권한이 아닙니다(서버 검사는 T05 이후).
// 로그인한 직원의 업무 사용자 ID·역할(/me, 업무 DB 현재 값)과 합성 상담의 담당자 ID(seed와 같은 합성 ID)를 비교합니다.
// 이름은 비교하지 않으며, 시안 역할 선택 도구는 없앴습니다.
export function usePreviewAccess() {
  const session = useSessionStore();
  const isOwner = (item: Pick<PreviewConsultation, "ownerId">) => session.userId !== null && item.ownerId === session.userId;
  return {
    canEdit: (item: Pick<PreviewConsultation, "ownerId">) => session.isAdmin || isOwner(item),
    // 관리자의 최종확정은 O11 결정 전이라 담당 시술자만 표시합니다.
    canFinalize: (item: Pick<PreviewConsultation, "ownerId">) => session.role === "PRACTITIONER" && isOwner(item),
  };
}
