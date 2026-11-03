/// <reference types="vite/client" />

import "vue-router";

// 이 파일은 vue-router를 import하는 모듈이므로, 전역 ImportMetaEnv 병합은 declare global 안에 둡니다.
// 웹 번들에 들어가는 공개 설정만 선언합니다. 타입 선언은 오타·형식 실수를 줄이는 장치일 뿐 비밀값 유출을 막지 않습니다
// (유출 방지는 VITE_ 이름 규칙과 scripts/check-web-bundle.mjs 검사).
declare global {
  interface ImportMetaEnv {
    readonly VITE_PLATFORM?: "supabase" | "node";
    readonly VITE_APP_NAME?: string;
    readonly VITE_API_BASE_URL?: string;
    /** Supabase 프로젝트 주소(로그인·세션 갱신에만 사용). */
    readonly VITE_SUPABASE_URL?: string;
    /** publishable(공개) 키만. secret·service_role 키를 넣지 않습니다. */
    readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
    /** 로그인 아이디를 내부 인증 이메일로 바꿀 때 쓰는 도메인(P20 제안, O13 전). 서버·준비 스크립트와 같은 값. */
    readonly VITE_AUTH_EMAIL_DOMAIN?: string;
    /** 검수 환경 띠 표시(공개 표시용 불리언, 운영에는 넣지 않음). */
    readonly VITE_SYNTHETIC_ENVIRONMENT?: "true" | "false";
  }
}

declare module "vue-router" {
  interface RouteMeta {
    title?: string;
    /** 직원 로그인(실제 인증)과 업무 사용자 확인(/me)이 필요한 화면 */
    requiresStaff?: boolean;
    requiresAdmin?: boolean;
    /** 상세 화면에서도 활성으로 표시할 전역 메뉴 */
    nav?: "home" | "consultations" | "consultation-new" | "patients" | "patient-new" | "admin-users" | "admin-consultation-records" | "admin-audit-records";
    /** 실제 API·업무 DB에 연결된 화면(환자 관리·사용자 관리). 없으면 합성 시안 화면입니다. */
    connected?: boolean;
  }
}
