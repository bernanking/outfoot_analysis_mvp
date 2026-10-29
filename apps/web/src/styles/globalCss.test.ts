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
