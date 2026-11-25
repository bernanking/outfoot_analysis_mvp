import type { ComputedRef, InjectionKey, Ref } from "vue";
import type { ConsultationWorkResponse, WorkStepSummary } from "@outfoot/contracts";
import type { ConsultationWorkController } from "./useConsultationWork";

export interface WorkspaceInfo {
  work: Ref<ConsultationWorkResponse | null>;
  steps: Ref<WorkStepSummary | null>;
  stepsLoading: Ref<boolean>;
  definitionSupported: ComputedRef<boolean>;
  reloadSteps(): Promise<void>;
  refreshWork(): void;
}
export const workspaceKey: InjectionKey<WorkspaceInfo> = Symbol("workspace");
export const visitEditorKey: InjectionKey<ConsultationWorkController> = Symbol("visitEditor");

export const reloadWorkKey: InjectionKey<(event: Event) => Promise<void>> = Symbol("reloadWork");
