// apps/web/src/app/modalStack.ts — 열린 모달(UiDialog·UiConfirmDialog·UiSidePanel)의 공통 층과 순서(최종 검토 R1)
import { nextTick, shallowRef } from "vue";
type Entry = { id: symbol; returnFocus: HTMLElement | null };
const HOST_ID = "modal-root";
const stack = shallowRef<readonly Entry[]>([]);
/** 모든 모달이 Teleport할 독립 영역. body 직속이라 #app의 inert를 상속하지 않습니다. */
export function modalHost(): HTMLElement {
  let host = document.getElementById(HOST_ID);
  if (!host) { host = document.createElement("div"); host.id = HOST_ID; document.body.append(host); }
  return host;
}
function syncBackground(): void {
  const app = document.getElementById("app");
  if (stack.value.length) app?.setAttribute("inert", ""); else app?.removeAttribute("inert");
}
export function openModal(id: symbol): void {
  if (stack.value.some((entry) => entry.id === id)) return;
  const active = document.activeElement;
  stack.value = [...stack.value, { id, returnFocus: active instanceof HTMLElement && active !== document.body ? active : null }];
  syncBackground();
}
/** closeModal 결과(재검토 N4). null = 순서에 없던 모달(처음부터 닫혀 있었거나 이미 정리됨) → 초점을 건드리지 않음.
 * 객체 = 실제로 순서에서 뺐음. returnFocus는 그 모달을 열 때의 초점 요소(없으면 null). */
export type ClosedModal = { returnFocus: HTMLElement | null };
/** 순서에서 빼고 배경을 맞춥니다. 여러 번 불러도 안전하며, 두 번째부터는 null입니다. */
export function closeModal(id: symbol): ClosedModal | null {
  const entry = stack.value.find((item) => item.id === id);
  if (!entry) return null;
  stack.value = stack.value.filter((item) => item.id !== id);
  syncBackground();
  return { returnFocus: entry.returnFocus };
}
/** 키보드로 조작 가능한 위치에 있는 초점인지: 문서에 붙어 있고, body가 아니며, inert 조상이 없음. */
const usableFocus = (element: Element | null): element is HTMLElement =>
  element instanceof HTMLElement && element !== document.body && element.isConnected && !element.closest("[inert]");
/** 남은 최상위 층(모달 순서의 마지막 = data-modal-depth가 가장 큰 층)의 초점 대상(tabindex="-1" 패널·제목). N1과 같은 순서를 씁니다. */
function topLayerFocusTarget(): HTMLElement | null {
  const depth = stack.value.length - 1;
  return depth < 0 ? null : document.querySelector<HTMLElement>(`#${HOST_ID} > .modal-layer[data-modal-depth="${depth}"] [tabindex="-1"]`);
}
/** 닫힌 층 제거·남은 층의 inert 해제가 DOM에 반영된 뒤(nextTick) 실제 상태로 판단합니다(재검토 N1·N4).
 * 1) 순서에 없던 모달의 정리(null) → 아무것도 하지 않음(다른 모달의 초점 보존)
 * 2) 지금 초점이 조작 가능한 위치에 있음(예: 아래 층을 닫는 동안 위 층 입력칸에 있던 초점) → 그대로 둠
 * 3) 연 버튼이 조작 가능함 → 연 버튼으로(정상적인 최상위 닫기)
 * 4) 연 버튼이 사라졌거나 아직 inert 안 → 남은 최상위 층으로(없으면 그대로) */
export async function restoreFocus(closed: ClosedModal | null): Promise<void> {
  if (!closed) return;
  await nextTick();
  if (usableFocus(document.activeElement)) return;
  if (usableFocus(closed.returnFocus)) { closed.returnFocus.focus(); return; }
  topLayerFocusTarget()?.focus();
}
export const isTopModal = (id: symbol): boolean => stack.value.at(-1)?.id === id;
export const openModalCount = (): number => stack.value.length;

export function isModalEscape(event: KeyboardEvent): boolean {
  return event.key === "Escape" && !(event.target instanceof Element &&
    event.target.closest('[role="combobox"][aria-expanded="true"], [role="listbox"]'));
}

/** 세 모달의 공통 Tab 후보. 닫힌 details는 첫 summary(그 안의 조작 요소 포함)만 보입니다.
 * 중첩 details는 모든 조상을 확인하므로 바깥이 닫혔다면 안쪽 summary도 제외합니다.
 * 실제 CSS 배치와 브라우저의 Tab 이동은 Task23 4단계에서 별도 검수합니다. */
export function modalTabStops(panel: HTMLElement | null): HTMLElement[] {
  const selector = "a[href], button, input, select, textarea, summary, [tabindex]";
  return [...(panel?.querySelectorAll<HTMLElement>(selector) ?? [])].filter(element => {
    if (element.matches(":disabled, input[type='hidden']") || element.closest("[hidden], [inert], [aria-hidden='true']")) return false;
    if (element.hasAttribute("tabindex") && element.tabIndex < 0) return false;
    if (element.tagName === "SUMMARY" && (element.parentElement?.tagName !== "DETAILS" || element.parentElement.querySelector(":scope > summary") !== element)) return false;
    for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
      if (ancestor instanceof HTMLDetailsElement && !ancestor.open && !ancestor.querySelector(":scope > summary")?.contains(element)) return false;
    }
    return true;
  });
}
/** 재검토 N1: 표시 순서는 DOM 위치가 아니라 이 순서(깊이)로 정합니다. 열린 순서의 깊이(0부터), 닫혀 있으면 -1. */
export const MODAL_BASE_Z_INDEX = 50;
export const modalDepth = (id: symbol): number => stack.value.findIndex((entry) => entry.id === id);
/** 층 요소에 그대로 v-bind합니다. z-index·깊이 표시·inert가 모두 같은 순서(isTopModal)를 씁니다. */
export function modalLayerAttrs(id: symbol): { style: { zIndex: number }; "data-modal-depth": number; inert: true | undefined } {
  const depth = modalDepth(id);
  return { style: { zIndex: MODAL_BASE_Z_INDEX + Math.max(depth, 0) }, "data-modal-depth": depth, inert: isTopModal(id) ? undefined : true };
}
/** 테스트 격리용 안전망: 남은 순서·#app inert·모달 영역을 지웁니다. 잔여 검사는 각 모달 테스트가 직접 합니다. */
export function resetModalStackForTest(): void {
  stack.value = [];
  document.getElementById("app")?.removeAttribute("inert");
  document.getElementById(HOST_ID)?.remove();
}
