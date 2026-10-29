// apps/web/src/app/uiCopy.test.ts
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// jsdom 환경의 import.meta.url은 file: 주소가 아니므로 웹 작업 공간(apps/web) 기준으로 src를 찾습니다(Task 1 판단과 같음).
const root = resolve(process.cwd(), "src");
const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : path.endsWith(".vue") ? [path] : [];
});
// 합성 시안 화면은 별도 검토 대상이라 제외합니다.
// 합성 시안 화면(pages/Preview*Page.vue 포함)은 별도 검토 대상이라 제외합니다.
const excluded = /(Preview|QuestionnaireTab|VisitTab|MediaTab|AnalysisTab|ResultTab)\.vue$|\/pages\/Preview\w*Page\.vue$/;
const forbidden = [/\b[OPT]\d{2}\b/, /업무 DB/, /\bAPI\b/, /\bAuth\b/, /SUMMARY_ONLY/, /\bCURRENT\b/, /\bSTALE\b/, /실제 서버 연결/, /제안값/, /직원/];   // U5: 사용자 유형은 시술자·관리자·환자뿐
// 기술 정보 접힘은 반드시 <details data-tech>로 표시합니다(예외 대상 식별).
// 2026-10-18 Codex 지적 15: 보이는 문자열과 접근성 라벨을 모두 검사하고, ‘기술 정보’ 본문만 예외로 둡니다.
// - 예외: <details data-tech> … </details>의 summary 뒤 본문(summary 자체는 보이므로 검사)
// - 포함: 태그 사이 텍스트, {{ }} 안의 문자열 리터럴, label/aria-label/title/placeholder/confirm-label 속성값
// 재검토 F8: 정규식 대신 Vue 템플릿 AST와 표현식 AST로 ‘출력될 수 있는’ 문자열만 모읍니다.
// vue 패키지에 포함된 vue/compiler-sfc(parse, babelParse)를 쓰므로 새 패키지가 필요 없습니다.
import { babelParse, parse } from "vue/compiler-sfc";
// AST는 노드마다 모양이 달라, 필요한 필드만 확인하며 읽는 느슨한 형식으로 다룹니다(no-explicit-any 대신 unknown).
type AstNode = { readonly [key: string]: unknown };
const isAst = (value: unknown): value is AstNode => !!value && typeof value === "object";
const str = (value: unknown): string => (typeof value === "string" ? value : "");
const list = (value: unknown): AstNode[] => (Array.isArray(value) ? value.filter(isAst) : []);
const cooked = (quasi: AstNode): string => (isAst(quasi.value) ? str(quasi.value.cooked) : "");
const DISPLAY_ATTRS = new Set(["label", "aria-label", "title", "placeholder", "confirm-label", "alt", "description"]);
const COMPARISONS = new Set(["===", "!==", "==", "!="]);
function outputStrings(expression: string): string[] {
  const found: string[] = [];
  const visit = (node: unknown, parent: AstNode | null, key: string): void => {
    if (!isAst(node) || typeof node.type !== "string") return;
    // 출력되지 않는 위치는 제외: 비교 연산 피연산자(currentness === 'STALE'), 객체 키, 멤버 접근 속성
    const excluded = (parent?.type === "BinaryExpression" && COMPARISONS.has(str(parent.operator)))
      || (parent?.type === "ObjectProperty" && key === "key") || (parent?.type === "MemberExpression" && key === "property");
    if (node.type === "StringLiteral" && !excluded) found.push(str(node.value));
    if (node.type === "TemplateLiteral") found.push(...list(node.quasis).map(cooked));
    for (const [childKey, child] of Object.entries(node)) {
      if (["loc", "start", "end", "extra", "leadingComments", "trailingComments", "innerComments"].includes(childKey)) continue;
      if (Array.isArray(child)) child.forEach((item) => visit(item, node, childKey));
      else if (child && typeof child === "object") visit(child, node, childKey);
    }
  };
  visit(babelParse(`(${expression})`, { plugins: ["typescript"] }).program, null, "");
  return found;
}
// 템플릿 AST 노드 종류: 0 루트, 1 요소, 2 텍스트, 5 보간, 6 정적 속성, 7 디렉티브
const visibleText = (source: string): string => {
  const ast = parse(source).descriptor.template?.ast;
  const out: string[] = [];
  const walk = (node: AstNode): void => {
    if (node.type === 2) out.push(str(node.content));
    if (node.type === 5 && isAst(node.content)) out.push(...outputStrings(str(node.content.content)));
    if (node.type !== 0 && node.type !== 1) return;
    for (const prop of list(node.props)) {
      if (prop.type === 6 && DISPLAY_ATTRS.has(str(prop.name)) && isAst(prop.value)) out.push(str(prop.value.content));
      if (prop.type === 7 && prop.name === "bind" && isAst(prop.arg) && DISPLAY_ATTRS.has(str(prop.arg.content)) && isAst(prop.exp)) out.push(...outputStrings(str(prop.exp.content)));
    }
    const techDetails = node.tag === "details" && list(node.props).some((prop) => prop.type === 6 && prop.name === "data-tech");
    (techDetails ? list(node.children).filter((child) => child.type === 1 && child.tag === "summary") : list(node.children)).forEach(walk);
  };
  if (ast) walk(ast as unknown as AstNode);
  return out.join("\n");
};
it.each([
  ['<template><UiField :label="\'API\'" /></template>', /API/, true],                       // 바인딩 속성의 문자열
  ["<template><UiField label='API' /></template>", /API/, true],                           // 작은따옴표 정적 속성
  ['<template><p>{{ currentness === \'STALE\' ? \'마지막으로 불러온 값\' : \'\' }}</p></template>', /STALE/, false],   // 비교값은 출력 아님
  ['<template><p>{{ currentness === \'STALE\' ? \'마지막으로 불러온 값\' : \'\' }}</p></template>', /마지막으로 불러온 값/, true],
  ["<template><details data-tech><summary>업무 DB</summary><p>SUMMARY_ONLY</p></details></template>", /업무 DB/, true],   // summary는 보임
  ["<template><details data-tech><summary>기술 정보</summary><p>SUMMARY_ONLY</p></details></template>", /SUMMARY_ONLY/, false], // 기술 정보 본문만 예외
  ["<template><p>SUMMARY_ONLY</p></template>", /SUMMARY_ONLY/, true],
] as const)("검사기 자체 사례 %s", (source, pattern, expected) => {
  expect(pattern.test(visibleText(source))).toBe(expected);
});

describe("화면 문구 규칙", () => {
  it.each(files(root).filter((file) => !excluded.test(file)))("%s 화면 문구에 내부 코드·시스템 용어가 없다", (file) => {
    const text = visibleText(readFileSync(file, "utf8"));
    for (const pattern of forbidden) expect(text, `${pattern}`).not.toMatch(pattern);
  });
});

// U5(2026-10-21): 템플릿 밖에서 화면으로 나가는 문자열(라벨 표·오류 문장)도 ‘직원’을 쓰지 않습니다.
// 주석은 AST 문자열이 아니므로 검사하지 않고, 테스트 파일·src/test(합성 자료)는 제외합니다.
const scriptFiles = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  if (statSync(path).isDirectory()) return name === "test" ? [] : scriptFiles(path);
  return /\.(ts|vue)$/.test(path) && !/\.(test|d)\.ts$/.test(path) ? [path] : [];
});
const scriptStrings = (file: string): string[] => {
  const source = readFileSync(file, "utf8");
  const descriptor = file.endsWith(".vue") ? parse(source).descriptor : null;
  // .vue의 <script>와 <script setup>은 따로 파싱합니다(합치면 같은 이름 선언이 충돌할 수 있음).
  const blocks = descriptor ? [descriptor.script?.content, descriptor.scriptSetup?.content].filter((block): block is string => !!block) : [source];
  const found: string[] = [];
  const visit = (node: unknown): void => {
    if (!isAst(node) || typeof node.type !== "string") return;
    if (node.type === "StringLiteral") found.push(str(node.value));
    if (node.type === "TemplateLiteral") found.push(...list(node.quasis).map(cooked));
    for (const [key, child] of Object.entries(node)) {
      if (["loc", "start", "end", "extra", "leadingComments", "trailingComments", "innerComments"].includes(key)) continue;
      if (Array.isArray(child)) child.forEach(visit); else if (child && typeof child === "object") visit(child);
    }
  };
  for (const code of blocks) visit(babelParse(code, { sourceType: "module", plugins: ["typescript"] }).program);
  return found;
};
it.each(scriptFiles(root))("%s의 화면 문자열에 ‘직원’이 없다", (file) => {
  expect(scriptStrings(file).filter((text) => text.includes("직원"))).toEqual([]);
});
