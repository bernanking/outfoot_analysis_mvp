import { createPinia, setActivePinia } from "pinia";
import { DOMWrapper, flushPromises, mount } from "@vue/test-utils";
import { afterEach, vi } from "vitest";
import PrimeVue from "primevue/config";
import { createMemoryHistory, RouterView } from "vue-router";
import { consultationWorkResponseSchema, workStepSummarySchema, type StaffRole } from "@outfoot/contracts";
import { createAppRouter, installSessionRedirect } from "../../router";
import { signInForTest, syntheticMe } from "../../test/session";
import { appRoot, topModalLayer } from "../../test/dom";
import { workFixture, workId, workTime } from "../../test/workFixtures";
import { getConsultationWork, saveConsultationVisit } from "../../services/consultationWork";
import { getWorkSteps } from "../../services/workSteps";

vi.mock("../../services/consultationWork", () => ({ getConsultationWork: vi.fn(), saveConsultationVisit: vi.fn() }));
vi.mock("../../services/workSteps", () => ({ getWorkSteps: vi.fn() }));
vi.mock("../../services/aiJobs", () => ({ listAiJobs: vi.fn(async () => ({ version: 4, canRequest: true, mockEligible: false, jobs: [] })), requestAiJob: vi.fn() }));
vi.mock("../../services/footprintJobs", () => ({ listFootprintJobs: vi.fn(async () => ({ version: 4, canRequest: true, mockEligible: false, jobs: [] })), requestFootprintJob: vi.fn() }));
vi.mock("../../services/media", async original => ({ ...await original<typeof import("../../services/media")>(), listMedia: vi.fn(async () => ({ assets: [], slots: [], canEdit: false })) }));
const mounted: Array<ReturnType<typeof mount>> = [];
const stops: Array<() => void> = [];
afterEach(() => { mounted.splice(0).forEach(w => w.unmount()); stops.splice(0).forEach(stop => stop()); document.body.innerHTML = ""; });
export const api = { getConsultationWork: vi.mocked(getConsultationWork), getWorkSteps: vi.mocked(getWorkSteps), saveConsultationVisit: vi.mocked(saveConsultationVisit) };
export async function mountWorkspace(options: { route: string; role?: StaffRole; canSave?: boolean; submission?: null; definitionVersion?: string }) {
  Object.values(api).forEach(mock => mock.mockReset());
  api.getConsultationWork.mockResolvedValue(workFixture({ canSave: options.canSave, submission: options.submission === null ? null : options.definitionVersion ? { definitionVersion: options.definitionVersion } : undefined }));
  api.getWorkSteps.mockResolvedValue(workStepSummarySchema.parse({ capture: { left: "NOT_PROVIDED", right: "NOT_PROVIDED", photoCount: 0, needsQualityCheck: 0 }, ai: "NONE", footprint: "NONE", result: { state: "NONE", revision: null, inputCurrentness: null } }));
  const pinia = createPinia(); setActivePinia(pinia); const auth = await signInForTest(pinia, options.role ?? "PRACTITIONER");
  const router = createAppRouter(createMemoryHistory()); stops.push(installSessionRedirect(router));
  await router.push(`/consultations/${workId}/${options.route}`); await router.isReady();
  const wrapper = mount({ components: { RouterView }, template: "<RouterView />" }, { attachTo: appRoot(), global: { plugins: [pinia, router, PrimeVue] } });
  mounted.push(wrapper); await flushPromises();
  return { wrapper, router, api, consultationId: workId, pinia, auth };
}
export const button = (wrapper: ReturnType<typeof mount>, label: string) => (topModalLayer() ? [...topModalLayer()!.querySelectorAll("button")].map(item => new DOMWrapper(item)) : wrapper.findAll("button")).find(item => item.text() === label)!;
export const deferred = <T,>() => { let resolve!: (value: T) => void; let reject!: (reason: unknown) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
export function savedWork(text: string) {
  const work = workFixture();
  return consultationWorkResponseSchema.parse({ ...work, consultation: { ...work.consultation, version: 5 }, visit: { completionState: "DRAFT", confirmedTypes: ["NAIL", "PAIN_INSOLE"], fields: { V02: text }, additionalAnswers: {}, confirmations: {}, version: 1, recordedAt: workTime, recordedBy: { id: syntheticMe().user.id, displayName: "시술자 이" } } });
}
