import { defineStore } from "pinia";
import { ref } from "vue";
import type { CareRunRequest } from "../services/careAnalysis";
import type { AiJobRequest } from "@outfoot/contracts";

// 응답 유실 후 재진입에도 같은 요청을 복구합니다. 브라우저 영구 저장소에는 쓰지 않습니다.
export const useAiRequestsStore = defineStore("aiRequests", () => {
  const pending = ref<Record<string, AiJobRequest>>({});
  const care = ref<Record<string, CareRunRequest>>({});
  function clearAll() { pending.value = {}; care.value = {}; }
  function set(id: string, request: AiJobRequest) { pending.value[id] = request; }
  function clear(id: string) { delete pending.value[id]; }
  return { pending, care, clearAll, set, clear };
});
