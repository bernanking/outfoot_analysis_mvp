import { defineStore } from "pinia";
import { ref } from "vue";
import type { FootprintJobRequest } from "@outfoot/contracts";

// 응답 유실 후 재진입에도 같은 요청을 복구합니다. 브라우저 영구 저장소에는 쓰지 않습니다.
export const useFootprintRequestsStore = defineStore("footprintRequests", () => {
  const pending = ref<Record<string, FootprintJobRequest>>({});
  function clearAll() { pending.value = {}; }
  function set(id: string, request: FootprintJobRequest) { pending.value[id] = request; }
  function clear(id: string) { delete pending.value[id]; }
  return { pending, clearAll, set, clear };
});
