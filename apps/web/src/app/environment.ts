// 검수 환경 띠 표시 여부(공개 설정, Task 5). 비밀값이 아니며 운영 빌드에는 넣지 않습니다.
export function isSyntheticEnvironment(env: Partial<ImportMetaEnv> = import.meta.env): boolean {
  return env.VITE_SYNTHETIC_ENVIRONMENT === "true";
}
