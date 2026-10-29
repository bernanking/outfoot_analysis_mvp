import { questionnaireV1 } from "@outfoot/questionnaire-definitions";
import { describe, expect, it } from "vitest";
import { linkBadge, linkExpiringSoonMs, safetyBadge, safetySummary, workSafetyBadge } from "./consultationFormat";

// 질문지 링크 상태 표시(T06, 2026-10-07 날짜 의존 테스트 보완). 화면 시각(now)을 직접 넘겨 실행 날짜와 무관하게 경계를 확인합니다.
// 만료·폐기·제출은 서버 상태(state)로만 정하고, 화면 시각은 서버가 ACTIVE로 답한 링크의 "만료 예정"(남은 시간 24시간 이하)만 정합니다.
const now = Date.parse("2026-10-05T00:00:00.000Z");
const expiringIn = (ms: number) => new Date(now + ms).toISOString();

describe("linkBadge: 서버 상태와 화면의 만료 예정 판단", () => {
  it("uses 24 hours as the expiring-soon window", () => {
    expect(linkExpiringSoonMs).toBe(24 * 3600_000);
  });

  it("labels an ACTIVE link in use above 24 h left and expiring at exactly 24 h or less", () => {
    expect(linkBadge({ state: "ACTIVE", expiresAt: expiringIn(linkExpiringSoonMs + 1) }, now)).toEqual({ label: "사용 가능", tone: "info" });
    expect(linkBadge({ state: "ACTIVE", expiresAt: expiringIn(linkExpiringSoonMs) }, now)).toEqual({ label: "만료 예정", tone: "warning" });
    expect(linkBadge({ state: "ACTIVE", expiresAt: expiringIn(linkExpiringSoonMs - 1) }, now)).toEqual({ label: "만료 예정", tone: "warning" });
    expect(linkBadge({ state: "ACTIVE", expiresAt: expiringIn(72 * 3600_000) }, now).label).toBe("사용 가능");
  });

  it("never decides expiry on the client: an ACTIVE link past its time stays expiring, and server states win over the clock", () => {
    expect(linkBadge({ state: "ACTIVE", expiresAt: expiringIn(-60_000) }, now).label).toBe("만료 예정");
    expect(linkBadge({ state: "EXPIRED", expiresAt: expiringIn(72 * 3600_000) }, now).label).toBe("만료");
    expect(linkBadge({ state: "REVOKED", expiresAt: expiringIn(72 * 3600_000) }, now).label).toBe("폐기");
    expect(linkBadge({ state: "SUBMITTED", expiresAt: expiringIn(-60_000) }, now).label).toBe("제출 완료");
    expect(linkBadge(null, now).label).toBe("미발급");
  });
});


describe("목록 주의 표시(건수만 있는 곳)", () => {
  it.each([
    ["미제출(건수 null)", { safetyFlagCount: null, unreviewedSafetyFlagCount: null }, { label: "판정 불가", tone: "unavailable" }],
    ["미지원 버전(서버가 같은 null을 보냄)", { safetyFlagCount: null, unreviewedSafetyFlagCount: null }, { label: "판정 불가", tone: "unavailable" }],
    ["지원 버전·후보 0건", { safetyFlagCount: 0, unreviewedSafetyFlagCount: 0 }, { label: "주의 없음", tone: "neutral" }],
    ["미확인 후보", { safetyFlagCount: 3, unreviewedSafetyFlagCount: 2 }, { label: "주의 미확인 2", tone: "warning" }],
    ["모두 확인", { safetyFlagCount: 3, unreviewedSafetyFlagCount: 0 }, { label: "주의 모두 확인 3", tone: "success" }],
  ] as const)("%s", (_name, counts, expected) => {
    expect(safetyBadge(counts)).toEqual(expected);
  });
  it("건수가 없으면 사유를 단정하지 않는다(‘원답 없음’을 붙이지 않음)", () => {
    expect(safetySummary({})).toBe("판정 불가");
    expect(safetySummary({ safetyFlagCount: null, unreviewedSafetyFlagCount: null })).not.toContain("원답 없음");
  });
});
describe("작업 공간 주의 표시(서버가 보낸 제출 원답으로 구분)", () => {
  const flag = (reviewStatus: "UNCONFIRMED" | "CONFIRMED") => ({ questionId: "C05", label: "합성 주의", values: ["출혈"], reviewStatus, note: "" });
  it("제출이 없으면 ‘원답 없음’, 제출은 있으나 정의 버전이 없으면 ‘지원하지 않는 질문지’, 지원 버전이면 건수", () => {
    expect(workSafetyBadge({ submission: null, safetyFlags: [] })).toEqual({ label: "판정 불가 · 원답 없음", tone: "unavailable" });
    expect(workSafetyBadge({ submission: { definitionVersion: "unsupported-v0" } as never, safetyFlags: [] })).toEqual({ label: "판정 불가 · 지원하지 않는 질문지", tone: "unavailable" });
    expect(workSafetyBadge({ submission: { definitionVersion: questionnaireV1.version } as never, safetyFlags: [] })).toEqual({ label: "주의 없음", tone: "neutral" });
    expect(workSafetyBadge({ submission: { definitionVersion: questionnaireV1.version } as never, safetyFlags: [flag("UNCONFIRMED"), flag("CONFIRMED")] })).toEqual({ label: "주의 미확인 1", tone: "warning" });
  });
});
