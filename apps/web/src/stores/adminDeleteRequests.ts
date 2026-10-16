import { defineStore } from "pinia";
import { ref } from "vue";
import type { AdminRecord,DeleteConsultation } from "@outfoot/contracts";
export const useAdminDeleteRequestsStore=defineStore('adminDeleteRequests',()=>{
 const pending=ref<Record<string,{record:AdminRecord;body:DeleteConsultation}>>({});
 function set(record:AdminRecord,body:DeleteConsultation){pending.value[record.id]=JSON.parse(JSON.stringify({record,body}));}
 function clear(id:string){delete pending.value[id];}
 function clearAll(){pending.value={};}
 return{pending,set,clear,clearAll};
});
