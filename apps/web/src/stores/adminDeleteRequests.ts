import { defineStore } from "pinia";
import { ref } from "vue";
import type { AdminRecord, DeleteConsultation } from "@outfoot/contracts";

export type AdminDeleteTarget = Pick<AdminRecord, "id" | "patientName" | "sequence" | "createdAt" | "version">;

export const useAdminDeleteRequestsStore = defineStore("adminDeleteRequests", () => {
  const pending = ref<Record<string, { record: AdminDeleteTarget; body: DeleteConsultation }>>({});
  function set({ id, patientName, sequence, createdAt, version }: AdminDeleteTarget, body: DeleteConsultation) {
    pending.value[id] = { record: { id, patientName, sequence, createdAt, version }, body: { ...body } };
  }
  function clear(id: string) { delete pending.value[id]; }
  function clearAll() { pending.value = {}; }
  return { pending, set, clear, clearAll };
});
