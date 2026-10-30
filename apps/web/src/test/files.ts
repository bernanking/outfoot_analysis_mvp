// apps/web/src/test/files.ts — 대상 입력을 지정하는 파일 선택(재검토 F6)
import { flushPromises, type DOMWrapper } from "@vue/test-utils";
export async function chooseFile(input: Pick<DOMWrapper<Element>, "element" | "trigger">, name = "synthetic.png"): Promise<File> {
  const file = new File(["synthetic image"], name, { type: "image/png" });
  Object.defineProperty(input.element, "files", { value: [file], configurable: true });
  await input.trigger("change"); await flushPromises();
  return file;
}
