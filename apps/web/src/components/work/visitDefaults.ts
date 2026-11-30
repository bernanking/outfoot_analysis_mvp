import type { ConsultationSubmission, VisitPayload } from "@outfoot/contracts";
import { answerText, cleanAnswers, definitionByVersion, visitFields } from "@outfoot/questionnaire-definitions";

// 여러 설문 항목을 한 방문 입력란에서 다룰 때는 질문 이름을 붙여 답의 맥락을 보존한다.
const textSources: Record<string, string[]> = {
  V02: ["C02"],
  V02_GOAL: ["C13"],
  V06: ["C12", "P11", "P11_WEEKLY"],
  V07: ["C11", "N13"],
  V07_PRESSURE: ["P13"],
  V08: ["N10", "N10_DETAIL"],
  NV06: ["N09"],
  NV07: ["N06", "N06_DETAIL", "N07"],
  PV02: ["P06", "P09"],
};

export function visitDefaults(submission: ConsultationSubmission | null): VisitPayload["fields"] {
  const fields: VisitPayload["fields"] = {};
  const definition = submission && definitionByVersion(submission.definitionVersion);
  if (!submission || !definition) return fields;
  const answers = cleanAnswers(definition, submission.answers);
  for (const [target, sources] of Object.entries(textSources)) {
    const lines: string[] = [];
    for (const id of sources) {
      const field = definition.fields.find(item => item.id === id);
      if (!field) continue;
      const text = answerText(definition, field, answers);
      if (text !== null) lines.push(sources.length === 1 ? text : `${field.label} · ${text}`);
    }
    if (lines.length) fields[target] = lines.join("\n");
  }

  for (const [source, target] of [["C04", "V04"], ["P05", "PV02_MAX"]] as const) {
    const score = answers[source];
    if (typeof score === "number" && Number.isInteger(score) && score >= 0 && score <= 10) fields[target] = score;
  }
  for (const [source, representative, target] of [["N01", "N01_REP", "NV01"], ["P01", "P02", "PV01"]] as const) {
    const selected = answers[source];
    if (!Array.isArray(selected)) continue;
    const options = visitFields.find(field => field.id === target)?.options;
    const sites = selected.filter(site => options?.includes(site));
    if (!sites.length) continue;
    fields[target] = sites;
    const rep = answers[representative];
    if (typeof rep === "string" && sites.includes(rep)) fields[`${target}_REP`] = rep;
  }
  // 해외 사이즈나 범위 표기는 mm 정수 입력란에 추정해서 넣지 않는다.
  const size = answers.P12_SHOE;
  if (typeof size === "string" && /^(?:[1-9]\d{2}|[1-9]\d{0,3}\s*mm)$/i.test(size)) {
    const mm = parseInt(size, 10);
    if (mm <= 1000) fields.V07_SIZE = mm;
  }
  return fields;
}
