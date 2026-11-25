// apps/web/src/test/dom.ts — Teleport로 #modal-root에 렌더되는 모달·패널·QR 조회용(재검토 F6, 최종 검토 R1·R7). Task 4에서 만듭니다.
import { DOMWrapper, flushPromises } from "@vue/test-utils";
import { vi } from "vitest";
export function bodyFind(selector: string): DOMWrapper<Element> | null {
  const element = document.body.querySelector(selector);
  return element ? new DOMWrapper(element) : null;
}
export function bodyGet(selector: string): DOMWrapper<Element> {
  const found = bodyFind(selector);
  if (!found) throw new Error(`body에서 찾지 못함: ${selector}`);
  return found;
}
/** 실제 화면과 같은 앱 루트. 모달을 여는 테스트는 mount(..., { attachTo: appRoot() })로 씁니다. */
export function appRoot(): HTMLElement {
  const existing = document.getElementById("app");
  if (existing) return existing;
  const element = document.createElement("div");
  element.id = "app";
  document.body.append(element);
  return element;
}
/** 실제 최상위 모달 층: 모달 순서 깊이(data-modal-depth)가 가장 큰 층. DOM의 마지막 층이 아닐 수 있습니다(재검토 N1). */
export function topModalLayer(): HTMLElement | null {
  const layers = [...document.querySelectorAll<HTMLElement>("#modal-root > .modal-layer")];
  return layers.reduce<HTMLElement | null>((top, layer) => !top || Number(layer.dataset.modalDepth) > Number(top.dataset.modalDepth) ? layer : top, null);
}
/** 최상위 모달 층에서 글자가 같은 버튼. 아래 층의 같은 이름 버튼은 고르지 않습니다. */
export function bodyButton(label: string): DOMWrapper<HTMLButtonElement> {
  const top = topModalLayer();
  const found = [...(top?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find((button) => button.textContent?.trim() === label);
  if (!found) throw new Error(`맨 위 모달에서 버튼을 찾지 못함: ${label}`);
  return new DOMWrapper(found);
}

/** 공통 드롭다운의 실제 조작 요소와 Teleport로 열린 선택 목록. */
type DropdownControl = Omit<DOMWrapper<Element>, "exists">;

export function dropdownTrigger(control: DropdownControl): DropdownControl {
  return control.attributes("role") === "combobox" ? control : control.get('[role="combobox"]');
}

export async function openOptions(control: DropdownControl): Promise<DOMWrapper<Element>> {
  const trigger = dropdownTrigger(control);
  if (trigger.attributes("aria-expanded") !== "true") await trigger.trigger("click");
  return bodyGet(`[id="${trigger.attributes("aria-controls")}"]`);
}

export async function closeOptionList(control: DropdownControl): Promise<void> {
  const trigger = dropdownTrigger(control);
  if (trigger.attributes("aria-expanded") !== "true") return;
  await trigger.trigger("keydown", { key: "Escape", code: "Escape" });
  await vi.waitFor(() => {
    if (trigger.attributes("aria-expanded") === "true") throw new Error("선택 목록이 닫히지 않았습니다");
  });
}

export async function chooseOption(control: DropdownControl, label: string): Promise<void> {
  const list = await openOptions(control);
  const option = list.findAll('[role="option"]').find((item) => item.attributes("aria-label") === label);
  if (!option) throw new Error(`선택 항목을 찾지 못함: ${label}`);
  await option.trigger("mousedown");
  await flushPromises();
}
