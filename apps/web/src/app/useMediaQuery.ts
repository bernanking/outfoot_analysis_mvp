import { onUnmounted, ref, readonly } from "vue";

/** 화면 조건만 구독합니다. 지원하지 않는 환경에서는 false이며 권한 판단에 쓰지 않습니다. */
export function useMediaQuery(condition: string) {
  const query = typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(condition) : null;
  const matches = ref(query?.matches ?? false);
  const update = () => { matches.value = query?.matches ?? false; };
  query?.addEventListener("change", update);
  onUnmounted(() => query?.removeEventListener("change", update));
  return readonly(matches);
}
