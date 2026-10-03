import type { LocationQueryValue } from "vue-router";

/** 로그인 뒤 돌아갈 경로. 앱 내부 절대 경로만 받고(`//`·`/\` 시작, 로그인 화면 자신은 제외) 그 밖은 기본 화면입니다. */
export function safeRedirect(value: LocationQueryValue | LocationQueryValue[] | undefined): string {
  const path = Array.isArray(value) ? value[0] : value;
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\") || path.startsWith("/login")) return "/consultations";
  return path;
}
