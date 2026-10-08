// 환자 사전질문지 정의의 형식(T07). 정의는 버전별로 고정하며 제출 스냅샷에 버전을 함께 저장합니다(docs/05, docs/09).
// 웹(작성 화면)과 서버(검증)가 같은 정의·같은 판단 함수를 씁니다. 런타임 의존이 없는 순수 TypeScript입니다.

export type ConcernType = "NAIL" | "PAIN_INSOLE";
/** 질문이 속한 범위. nail·pain 질문은 상담 유형(C01)에 그 유형이 있을 때만 보입니다. */
export type QuestionScope = "common" | "nail" | "pain";

export interface QuestionOption {
  /** 저장값. v1은 발가락(L1~R5)·상담 유형 코드 외에는 표시 문구와 같습니다(문구가 바뀌면 새 버전, 구현 제안). */
  value: string;
  label: string;
  /** 고르면 다른 선택을 해제하는 값(없음). */
  exclusive?: boolean;
}

/** 답변 칸의 종류. concernTypes는 C01(상담 유형 코드 배열), score는 0~10 정수, toggle은 참/거짓입니다. */
export type FieldKind = "concernTypes" | "single" | "multiple" | "text" | "score" | "integer" | "toggle";

/** 칸이 보이는 조건. 보이지 않는 칸의 답은 제출하지 않습니다(서버도 거부). */
export type FieldCondition =
  | { field: string; includes: string }
  | { field: string; equals: string }
  | { field: string; oneOf: readonly string[] }
  | { field: string; anyOtherThan: readonly string[] }
  | { field: string; nonEmpty: true }
  | { field: string; notTrue: true };

export interface QuestionnaireField {
  /** 답변 키. 단순 문항은 문항 ID와 같고, 보조 칸은 `C07_DETAIL`·`N01_REP`·`P12_LENGTH`처럼 문항 ID로 시작합니다. */
  id: string;
  /** 이 칸이 속한 문항 ID(화면·확인 단계 묶음). */
  question: string;
  label: string;
  kind: FieldKind;
  /** 보일 때 필수인지. 보이지 않으면 필수가 아닙니다. */
  required: boolean;
  options?: readonly QuestionOption[];
  /** 선택지를 다른 칸에서 고른 값으로 정합니다(P02 ← P01, N01_REP ← N01). */
  optionsFrom?: string;
  maxLength?: number;
  min?: number;
  max?: number;
  visibleWhen?: FieldCondition;
  /** 보조 칸(상세 설명·대표 발톱·주당 횟수 등). 확인 단계에서 문항 아래에 붙여 보여 줍니다. */
  supplementary?: boolean;
}

export interface QuestionnaireQuestion {
  id: string;
  scope: QuestionScope;
  label: string;
  required: boolean;
  /** 환자 화면 도움말. */
  help?: string;
  /** 직원 화면·문서용 설명(환자 화면에 표시하지 않음, P15). */
  staffNote?: string;
}

export interface QuestionnaireStep {
  title: string;
  kind: "intro" | "questions" | "photo" | "review";
  scope: QuestionScope | "all";
  /** 이 단계에 보이는 문항 ID(상담 내용 단계의 C01은 화면이 따로 그림). */
  questionIds: readonly string[];
}

export interface QuestionnaireDefinition {
  /** 제출 스냅샷에 저장하는 버전. 한 번 쓴 버전의 문항·선택지·조건은 바꾸지 않습니다. */
  version: string;
  /** 문구·선택지·동의 안내가 클라이언트·전문가 확인 전인지(O03·O07). */
  status: "DRAFT_REVIEW_REQUIRED";
  questions: readonly QuestionnaireQuestion[];
  fields: readonly QuestionnaireField[];
  steps: readonly QuestionnaireStep[];
}

export type AnswerValue = string | readonly string[] | number | boolean;
export type QuestionnaireAnswers = Readonly<Record<string, AnswerValue>>;
