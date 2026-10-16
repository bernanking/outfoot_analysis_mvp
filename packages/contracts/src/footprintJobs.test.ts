import { describe, expect, it } from "vitest";
import * as contracts from "./index.ts";

const key = "00000000-0000-4000-8000-000000000001";
describe("T10A 요청 경계", () => {
  it("서버가 스냅샷을 구성하도록 요청은 키·기준 버전만 받는다", () => {
    expect(contracts.footprintJobRequestSchema?.safeParse({ idempotencyKey: key, version: 1 }).success).toBe(true);
  });
  it("수동 재시도는 대상과 명시적 확인을 요구한다", () => {
    expect(contracts.footprintJobRequestSchema?.safeParse({ idempotencyKey: key, version: 1, retryOf: key, acknowledgeDuplicate: true }).success).toBe(true);
  });
  it.each([
    { version: 0 }, { idempotencyKey: "bad" }, { snapshot: {} }, { inputSnapshotHash: "a".repeat(64) },
    { dataOrigin: "SYNTHETIC" }, { scenario: "SUCCESS" }, { retryOf: key }, { acknowledgeDuplicate: true },
  ])("클라이언트 권한 밖이거나 잘못된 요청 %j를 거부한다", patch => {
    expect(contracts.footprintJobRequestSchema.safeParse({ idempotencyKey: key, version: 1, ...patch }).success).toBe(false);
  });
});
