import { afterEach } from "vitest";
import { setStaffAuthForTest } from "../services/auth";

// jsdom은 window.scrollTo를 구현하지 않아 라우터 스크롤 복원 시 경고를 남기므로 테스트에서만 대체합니다.
window.scrollTo = () => undefined;

// 테스트마다 넣은 가짜 인증 연동과 브라우저 세션 저장소를 비웁니다(전역 fetch·환경변수 대체는 vitest 설정으로 자동 복원).
afterEach(() => {
  setStaffAuthForTest(null);
  window.localStorage.clear();
});
