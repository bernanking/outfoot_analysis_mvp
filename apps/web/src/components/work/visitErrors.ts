// visitErrors.ts — 저장 검증 오류 키를 화면 라벨과 입력 ID로 바꿉니다(최종 검토 R5). 내부 경로는 화면에 쓰지 않습니다.
import { visitFields, type QuestionnaireDefinition } from "@outfoot/questionnaire-definitions";
import { visitLabels } from "./visitLayout";
const ID = "([A-Z][A-Z0-9_]{0,39})";
const patterns: ReadonlyArray<[RegExp, (match: RegExpExecArray) => string]> = [
  [new RegExp(`^fields\\.${ID}$`), (m) => `visit-${m[1]}`],
  [new RegExp(`^additionalAnswers\\.${ID}$`), (m) => `additional-${m[1]}`],
  [new RegExp(`^confirmations\\.${ID}\\.value(?:\\.\\d+)?$`), (m) => `confirmed-${m[1]}`],
  [new RegExp(`^confirmations\\.${ID}\\.(reason|note)$`), (m) => `confirm-${m[2]}-${m[1]}`],
  [new RegExp(`^confirmations\\.${ID}$`), (m) => `confirm-status-${m[1]}`],
];
export function errorAnchor(key: string): string | null {
  if (key === "confirmedTypes") return "visit-types-title";
  for (const [pattern, anchor] of patterns) { const match = pattern.exec(key); if (match) return anchor(match); }
  return null;   // definitionVersion 등: 연결할 입력이 없으므로 글자만
}
export function errorLabel(key: string, definition: QuestionnaireDefinition | undefined): string {
  if (key === "confirmedTypes") return "상담 유형 확인";
  const id = new RegExp(`^(?:fields|additionalAnswers|confirmations)\\.${ID}`).exec(key)?.[1];
  if (!id) return "입력 확인";
  if (key.startsWith("fields.")) return visitLabels[id] ?? visitFields.find((field) => field.id === id)?.label ?? "방문 입력";
  const label = definition?.fields.find((field) => field.id === id)?.label ?? "원답 확인";
  if (key.startsWith("additionalAnswers.")) return `${label} (추가 유형)`;
  if (/\.value(?:\.\d+)?$/.test(key)) return `${label} 확인값`;
  if (key.endsWith(".reason")) return `${label} 정정 이유`;
  if (key.endsWith(".note")) return `${label} 확인 메모`;
  return `${label} 확인 상태`;
}
