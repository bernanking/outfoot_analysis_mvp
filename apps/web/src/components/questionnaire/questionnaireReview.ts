import {
  answerText, concernTypesOf, isFieldVisible, stepsFor,
  type QuestionnaireAnswers, type QuestionnaireDefinition,
} from "@outfoot/questionnaire-definitions";

interface ReviewRow {
  id: string;
  label: string;
  text: string;
  required: boolean;
  supplementary: boolean;
  error?: string;
}

export interface ReviewSection {
  title: string;
  index: number;
  rows: ReviewRow[];
  missing: number;
}

export function questionnaireReview(
  definition: QuestionnaireDefinition,
  answers: QuestionnaireAnswers,
  fieldErrors: Readonly<Record<string, string>> = {},
  requiredErrors: Readonly<Record<string, string>> = {},
): ReviewSection[] {
  const questions = new Map(definition.questions.map(question => [question.id, question]));
  return stepsFor(definition, concernTypesOf(answers)).flatMap((step, index) => {
    if (step.kind !== "questions") return [];
    const rows = step.questionIds.flatMap(id => definition.fields
      .filter(field => field.question === id && isFieldVisible(definition, field, answers))
      .map((field): ReviewRow => ({
        id: field.id,
        label: field.supplementary ? field.label : questions.get(id)?.label ?? field.label,
        text: answerText(definition, field, answers) ?? "미응답",
        required: field.required,
        supplementary: Boolean(field.supplementary),
        error: fieldErrors[field.id] ?? (field.required ? requiredErrors[field.id] : undefined),
      })));
    return [{ title: step.title, index, rows, missing: rows.filter(row => row.required && row.text === "미응답").length }];
  });
}
