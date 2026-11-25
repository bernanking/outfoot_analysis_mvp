// apps/web/src/styles/globalCss.test.ts
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// jsdom 환경의 import.meta.url은 file: 주소가 아니고, Vitest는 기본 설정에서 CSS를 처리하지 않아 `?raw` 가져오기도 빈 문자열입니다.
// 웹 작업 공간(apps/web)에서 실행하는 기준으로 원문을 읽습니다. 경로가 틀리면 조용히 통과하지 않고 바로 실패합니다.
const css = readFileSync(resolve(process.cwd(), "src/styles/global.css"), "utf8");

describe("입력 기본 스타일", () => {
  // 원문을 실제로 읽지 못하면 아래 부정 검사가 빈 입력으로 통과하므로 먼저 확인합니다.
  it("global.css 원문을 읽는다", () => {
    expect(css).toContain("--control-height");
  });
  // 선택자 문자열 하나에 의존하지 않고, 범위 제한 없는 규칙이 실제 속성을 갖는지 검사합니다(2026-10-18 Codex 지적 15).
  // 규칙 앞의 주석이 선택자 문자열에 섞이지 않도록 CSS 주석을 먼저 걷어 냅니다.
  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector.trim(), body }));
  const unscoped = rules.filter((rule) => /^:where\(input:not\(\[type="checkbox"\]\)/.test(rule.selector) && !/^:where\(\./.test(rule.selector));
  it("입력·선택·장문 기본 규칙이 특정 클래스 범위 밖에서도 실제 높이·테두리를 준다", () => {
    expect(unscoped.length).toBeGreaterThan(0);
    const base = unscoped.find((rule) => !rule.selector.includes(":hover"))!;
    expect(base.selector).toMatch(/select/); expect(base.selector).toMatch(/textarea/);
    expect(base.body).toMatch(/min-height:\s*var\(--control-height\)/);
    expect(base.body).toMatch(/border:/);
  });
  it("예전의 클래스 범위 제한 규칙은 남아 있지 않다", () => {
    expect(rules.some((rule) => /^:where\(\.field-grid, \.filter-bar/.test(rule.selector) && /input/.test(rule.selector))).toBe(false);
  });
});

describe("실제 검수에서 확인한 방문 입력 배치 회귀", () => {
  it("필드 격자의 일반 라벨이 체크·라디오 행의 flex 배치를 덮어쓰지 않는다", () => {
    expect(css).not.toMatch(/\.field-grid label\s*,/);
    expect(css).toContain(".field-grid :where(label)");
  });
  it("점수는 화면 폭 대신 사용 가능한 칸 너비에 맞춰 44/48px 최소 조작 영역을 유지한다", () => {
    expect(css).toMatch(/\.score-buttons\s*\{[^}]*repeat\(auto-fit,\s*minmax\(var\(--control-height\),\s*1fr\)\)/);
    expect(css).not.toMatch(/\.score-buttons\s*\{[^}]*repeat\((?:11|6),/);
  });
  it("방문 선택 묶음은 좁은 단일 입력 열 대신 전체 행을 사용한다", () => {
    expect(css).toMatch(/\.visit-form \.field-grid > :has\(\.choice-fieldset, \.choice-grid\)\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/);
  });
});


describe("좁은 공개 사진 입력 배치 회귀", () => {
  it("업로드 fieldset의 기본 최소 너비를 해제하고 파일 입력을 가용 폭에 맞춘다", () => {
    expect(css).toMatch(/\.media-upload\s*\{[^}]*min-inline-size:\s*0/);
    expect(css).toMatch(/\.media-upload input\[type="file"\]\s*\{[^}]*width:\s*100%/);
    expect(css).toMatch(/\.media-upload input\[type="file"\]\s*\{[^}]*min-width:\s*0/);
    expect(css).toMatch(/\.media-upload input\[type="file"\]::file-selector-button\s*\{[^}]*min-height:\s*var\(--control-height\)/);
  });
});


describe("촬영 카드 내부의 좁은 필드 격자", () => {
  it("180px보다 좁은 카드에서는 열 최소 너비를 카드 폭으로 제한한다", () => {
    expect(css).toMatch(/\.field-grid\s*\{[^}]*repeat\(auto-fit,\s*minmax\(min\(100%,\s*180px\),\s*1fr\)\)/);
  });
});


describe("공개 질문지의 48px 조작 영역", () => {
  it("직원 화면의 44px 기본값 대신 환자 질문지에서만 48px 높이를 사용한다", () => {
    expect(css).toMatch(/\.questionnaire-page\s*\{[^}]*--control-height:\s*48px/);
  });
});

describe("방문 높이 개선의 표시 전용 경계", () => {
  it("확인 목록은 읽을 수 있는 320px 열을 쓰고 펼친 항목은 전체 폭을 사용한다", () => {
    expect(css).toMatch(/\.confirmation-list\s*\{[^}]*minmax\(min\(100%,\s*320px\),\s*1fr\)/);
    expect(css).toMatch(/\.confirmation-list > details\[open\]\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/);
  });
  it("대표 입력의 컨테이너 맞춤 열과 방문 발가락 안의 줄바꿈만 추가한다", () => {
    expect(css).toMatch(/\.visit-primary-grid\s*\{[^}]*minmax\(min\(100%,\s*320px\),\s*1fr\)/);
    expect(css).toMatch(/\.visit-form \.toe-side\s*\{[^}]*repeat\(auto-fit,\s*minmax\(88px,\s*1fr\)\)/);
    expect(css).toMatch(/\.visit-form \.visit-primary-grid > :has\(\.toe-select\)\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/);
  });
});

describe("보조 접기 제목과 분석 이동 링크의 조작 높이", () => {
  it("클래스 없는 summary도 공통 44px 높이를 적용한다", () => {
    expect(css).toMatch(/^summary\s*\{[^}]*min-height:\s*var\(--control-height\)/m);
  });
  it("분석 화면의 업무 이동 링크에 44px 조작 영역을 둔다", () => {
    expect(css).toMatch(/\.analysis-step a\s*\{[^}]*display:\s*inline-flex[^}]*min-height:\s*var\(--control-height\)/);
  });
});

it("방문 오류 이동 링크도 줄바꿈 상태에서 연속된 44px 조작 영역을 제공한다", () => {
  expect(css).toMatch(/\.work-error-summary a\s*\{[^}]*display:\s*inline-flex/);
  expect(css).toMatch(/\.work-error-summary a\s*\{[^}]*min-height:\s*var\(--control-height\)/);
});


it("방문 폼의 일반 라벨만 코드·필수 표시와 자연스럽게 줄바꿈하며 체크 행은 바꾸지 않는다", () => {
  expect(css).toMatch(/\.visit-form \.work-field > label\s*\{[^}]*display:\s*block/);
  expect(css).toMatch(/\.visit-form \.work-field > label > :is\(\.field-code, \.required-mark\)\s*\{[^}]*margin-inline-start:\s*0\.35rem/);
});

it("재조회 aria-disabled 버튼은 hover보다 우선하는 대기 표현을 공유한다", () => {
  expect(css).toMatch(/button\.secondary-button\[aria-disabled="true"\]\s*\{[^}]*background:\s*var\(--color-disabled-bg\)/);
  expect(css).toMatch(/button\.secondary-button\[aria-disabled="true"\]\s*\{[^}]*cursor:\s*progress/);
});

it("일반 hover 색은 aria-disabled 재조회 버튼에 적용하지 않는다", () => {
  expect(css).toContain('.secondary-button:hover:not(:disabled):not([aria-disabled="true"])');
});
