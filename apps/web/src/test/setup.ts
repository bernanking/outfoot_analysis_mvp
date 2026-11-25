import { afterEach, beforeEach } from "vitest";
import { resetModalStackForTest } from "../app/modalStack";
import { setStaffAuthForTest } from "../services/auth";
import { stubMatchMedia } from "./media";

// jsdom은 window.scrollTo를 구현하지 않아 라우터 스크롤 복원 시 경고를 남기므로 테스트에서만 대체합니다.
window.scrollTo = () => undefined;

// PrimeVue 선택 목록은 마운트할 때 화면 방향 변경을 구독합니다.
beforeEach(() => {
  if (!window.matchMedia) stubMatchMedia(false);
});

// 테스트마다 넣은 가짜 인증 연동과 브라우저 세션 저장소를 비웁니다(전역 fetch·환경변수 대체는 vitest 설정으로 자동 복원).
afterEach(() => {
  setStaffAuthForTest(null);
  window.localStorage.clear();
  // 공통 모달 층 안전망(R1). 잔여가 없다는 검사는 각 모달 테스트가 직접 합니다.
  resetModalStackForTest();
});
