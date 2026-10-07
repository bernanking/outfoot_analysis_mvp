import { z } from "zod";
import { RouteError } from "../../errors.ts";

// 목록 위치(커서, 환자·상담 공통): 마지막 행의 생성 시각(마이크로초 UTC 문자열)과 ID. 내용을 숨기려는 값이 아니라 형식만 감싼 것입니다.
const cursorSchema = z.object({ c: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/), i: z.uuid() });

export function encodeListCursor(row: { cursorKey: string; id: string }): string {
  return btoa(JSON.stringify({ c: row.cursorKey, i: row.id })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** 형식이 틀린(변조된) 커서는 VALIDATION_ERROR(fieldErrors.cursor)입니다. */
export function decodeListCursor(raw: string, message: string): { createdAt: string; id: string } {
  try {
    const parsed = cursorSchema.parse(JSON.parse(atob(raw.replace(/-/g, "+").replace(/_/g, "/"))));
    return { createdAt: parsed.c, id: parsed.i.toLowerCase() };
  } catch {
    throw new RouteError(400, "VALIDATION_ERROR", { fieldErrors: { cursor: message }, detail: "validation:cursor" });
  }
}
