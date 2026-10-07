import type { z } from "zod";
import { RouteError } from "../../errors.ts";

/**
 * 요청 본문 검사(환자·상담 공통). 항목별 안내(fieldErrors)만 돌려주고 입력값 원문은 담지 않습니다.
 * 정의하지 않은 항목(기관 ID·역할 등)은 받지 않습니다(기관·권한은 서버가 업무 DB로 정함).
 */
export function parseRequestBody<T extends z.ZodType>(schema: T, body: unknown, messages: Readonly<Record<string, string>>): z.output<T> {
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;
  const fieldErrors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    if (issue.code === "unrecognized_keys") fieldErrors._unknown = "정의하지 않은 항목은 보낼 수 없습니다(기관·권한은 서버가 정합니다).";
    else {
      const key = typeof issue.path[0] === "string" ? issue.path[0] : "_body";
      fieldErrors[key] = messages[key] ?? "입력값을 확인해 주세요.";
    }
  }
  throw new RouteError(400, "VALIDATION_ERROR", { fieldErrors, detail: `validation:${Object.keys(fieldErrors).sort().join(",")}` });
}
