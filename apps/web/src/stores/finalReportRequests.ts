import { defineStore } from "pinia";
import { ref } from "vue";
import type { FinalDraftSave, FinalizeReport } from "@outfoot/contracts";
export type PendingFinalRequest = { kind: "SAVE"; body: FinalDraftSave } | { kind: "FINALIZE"; body: FinalizeReport };
// Same-login memory only. A lost response must use the exact original body/key.
export const useFinalReportRequestsStore = defineStore("finalReportRequests", () => {
 const pending=ref<Record<string,PendingFinalRequest>>({});
 function set(id:string,request:PendingFinalRequest){pending.value[id]=structuredClone(request);}
 function clear(id:string){delete pending.value[id];}
 function clearAll(){pending.value={};}
 return {pending,set,clear,clearAll};
});
