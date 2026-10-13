import { describe, expect, it } from "vitest";
import { linkBadge, linkExpiringSoonMs, safetySummary } from "./consultationFormat";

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


describe("주의신호 요약", () => {
  it("distinguishes unknown/submission-missing counts from a checked zero", () => {
    expect(safetySummary({})).toBe("주의신호 미확인");
    expect(safetySummary({ safetyFlagCount: null, unreviewedSafetyFlagCount: null })).toBe("주의신호 미확인");
    expect(safetySummary({ safetyFlagCount: 0, unreviewedSafetyFlagCount: 0 })).toBe("주의신호 0 · 미확인 0");
    expect(safetySummary({ safetyFlagCount: 3, unreviewedSafetyFlagCount: 1 })).toBe("주의신호 3 · 미확인 1");
  });
});
