import { aiInputSnapshotSchema, type AiInputSnapshot } from "@outfoot/contracts";
import { definitionByVersion, visitFields, type QuestionOption, type QuestionnaireField, type VisitField } from "@outfoot/questionnaire-definitions";

type Field = QuestionnaireField | VisitField;
type SourceGroup = "questionnaire" | "visit" | "footprint";
type SourceValue = string | string[] | number | boolean;
export interface CareSource {
  id: string;
  group: SourceGroup;
  label: string;
  value: SourceValue;
  status?: string;
  unit?: "mm" | "mm2";
  dimension?: "length" | "width" | "area" | "shoeSize";
  side?: "LEFT" | "RIGHT";
}

// This catches common direct identifiers. Opaque names or other identifying narrative
// cannot be reliably scrubbed, so external transmission of free text is opt-in.
export function hasDirectIdentifier(text: string) {
  return /https?:\/\/|data:\w+\/|[\w.+-]+@[\w.-]+\.[a-z]+|\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b|(?:\+82[ -]?|0)\d{1,2}[ .-]?\d{3,4}[ .-]?\d{4}|\d{6}[- ]?[1-8]\d{6}|(?:성명|연락처|주소|전화번호|고객명|환자명)\s*[:：]/i.test(text);
}

function knownValue(field: Field, fields: readonly Field[], raw: unknown, allowText: boolean): SourceValue | undefined {
  if (field.kind === "text") {
    if (!allowText || typeof raw !== "string" || hasDirectIdentifier(raw)) return;
    return raw.trim() || undefined;
  }
  if (field.kind === "toggle") return typeof raw === "boolean" ? raw : undefined;
  if (field.kind === "score" || field.kind === "integer") {
    const min = "min" in field ? field.min ?? 0 : 0;
    const max = field.kind === "score" ? 10 : ("max" in field ? field.max ?? 1000 : 1000);
    return typeof raw === "number" && Number.isInteger(raw) && raw >= min && raw <= max ? raw : undefined;
  }
  const options = field.optionsFrom ? fields.find(f => f.id === field.optionsFrom)?.options : field.options;
  function label(value: unknown) {
    const match = (options as readonly (string | QuestionOption)[] | undefined)?.find(o => (typeof o === "string" ? o : o.value) === value);
    return typeof match === "string" ? match : match?.label;
  }
  if (field.kind === "single") return label(raw);
  if (!Array.isArray(raw) || !raw.length) return;
  const selected = raw.map(label);
  if (selected.every((s): s is string => s !== undefined)) return selected;
}

const sideLabel = { LEFT: "왼발", RIGHT: "오른발" } as const;
const measurements = {
  footLengthMm: { label: "길이", dimension: "length" }, footWidthMm: { label: "폭", dimension: "width" },
  contactAreaMm2: { label: "접촉면적", dimension: "area" },
} as const;

function documentedMeasurement(field: string): Partial<CareSource> {
  if (field === "V07_SIZE") return { dimension: "shoeSize", unit: "mm" };
  if (field === "P12_LENGTH") return { dimension: "length", unit: "mm", status: "SELF_REPORTED" };
  const match = /^PV07_(LEFT|RIGHT)_(LENGTH|WIDTH)$/.exec(field);
  if (!match) return {};
  return { side: match[1] === "LEFT" ? "LEFT" : "RIGHT", dimension: match[2] === "LENGTH" ? "length" : "width", unit: "mm", status: "MEASURED" };
}
function footprintSources(input: AiInputSnapshot, allowText: boolean) {
  const sources: CareSource[] = [];
  const limitations: string[] = [];
  const selected = input.footprint.selected;
  for (const side of ["LEFT", "RIGHT"] as const) {
    const slot = input.footprint.feet[side];
    const record = selected?.result?.feet?.[side];
    const usable = selected?.provenance.kind === "REAL" && selected.currentness === "CURRENT" && selected.status === "SUCCEEDED"
      && slot.state === "FILE" && slot.media?.assessment.quality === "USABLE"
      && record?.status === "SUCCEEDED" && record.quality === "USABLE" && record.mediaId === slot.media.id;
    const initialCount = sources.length;
    if (usable && record.measurements) {
      for (const id of Object.keys(measurements) as (keyof typeof measurements)[]) {
        const m = record.measurements[id];
        if (m.value === null) continue;
        sources.push({ id: `footprint.${side}.${id}`, group: "footprint", label: `${sideLabel[side]} 발도장 ${measurements[id].label}`, side,
          value: m.value, unit: m.unit, dimension: measurements[id].dimension, status: m.status });
      }
      if (allowText) for (const [index, observation] of record.observations.entries()) {
        if (!hasDirectIdentifier(observation.text)) sources.push({ id: `footprint.${side}.observation.${index + 1}`, group: "footprint",
          side, label: `${sideLabel[side]} 발도장 관찰 기록`, value: observation.text });
      }
    }
    if (sources.length === initialCount) {
      const reason = !selected ? "분석 결과 없음" : selected.currentness === "STALE" ? "이전 입력의 결과"
        : selected.provenance.kind === "MOCK" ? "모의 분석 결과"
        : slot.state === "CAPTURE_UNAVAILABLE" ? "촬영 불가" : slot.state === "NOT_PROVIDED" ? "파일 미제공"
        : "사용 가능한 분석값 없음";
      limitations.push(`${sideLabel[side]} 발도장(${reason})은 판단 근거에서 제외했습니다.`);
    }
  }
  return { sources, limitations };
}

export function careEvidence(snapshot: AiInputSnapshot, allowText: boolean) {
  const checked = aiInputSnapshotSchema.safeParse(snapshot);
  if (!checked.success) return null;
  const input = checked.data;
  const qFields = input.submission?.definitionStatus === "AVAILABLE" ? definitionByVersion(input.submission.definitionVersion)?.fields ?? [] : [];
  const { sources, limitations } = footprintSources(input, allowText);
  const addAnswer = (prefix: string, group: SourceGroup, fields: readonly Field[], id: string, raw: unknown, status?: string) => {
    const field = fields.find(f => f.id === id);
    if (!field) return;
    if (/^PV07_(?:LEFT|RIGHT)_/.test(id) && input.visit?.fields.PV07_STATE !== "측정") return;
    const value = knownValue(field, fields, raw, allowText);
    if (value !== undefined) sources.push({ id: `${prefix}.${id}`, group, label: field.label, value, status, ...documentedMeasurement(id) });
  };
  for (const [id, raw] of Object.entries(input.submission?.answers ?? {})) addAnswer("questionnaire", "questionnaire", qFields, id, raw);
  if (input.visit) {
    for (const [id, raw] of Object.entries(input.visit.fields)) addAnswer("visit", "visit", visitFields, id, raw);
    for (const [id, raw] of Object.entries(input.visit.additionalAnswers)) addAnswer("additional", "visit", qFields, id, raw);
    for (const [id, confirmation] of Object.entries(input.visit.confirmations)) {
      if (confirmation.status === "CONFIRMED") addAnswer("confirmed", "visit", qFields, id, confirmation.value, confirmation.status);
    }
  }
  for (const flag of input.safetyFlags) {
    const field = qFields.find(f => f.id === flag.questionId);
    if (!field || field.kind === "text") continue;
    const raw = field.kind === "single" ? flag.values[0] : flag.values;
    addAnswer("safety", "questionnaire", qFields, flag.questionId, raw, flag.reviewStatus);
  }
  if (!sources.length) return null;
  const data = JSON.stringify({ concernTypes: input.concernTypes, visitState: input.visit?.completionState ?? null, sources, limitations });
  if (Buffer.byteLength(data, "utf8") > 96 * 1024) return null;
  return { data, sources, limitations };
}
