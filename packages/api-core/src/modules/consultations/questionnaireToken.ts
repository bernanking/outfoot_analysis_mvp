import { questionnaireTokenPattern } from "@outfoot/contracts";

// 질문지 링크 토큰(T06, 구현 제안 P39). 웹 표준 WebCrypto만 써서 Deno·Node 어디서나 같습니다.
// 32바이트 토큰은 base64url 43자입니다. DB에는 SHA-256만 저장하고 원문은 로그에 남기지 않습니다.

export interface IssuedQuestionnaireToken {
  token: string;
  tokenHash: string;
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function hex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** 토큰 원문의 SHA-256(소문자 16진수). 공개 질문지 경로(T07)도 같은 함수로 찾습니다. 형식이 맞지 않으면 예외(값은 메시지에 넣지 않음). */
export async function hashQuestionnaireToken(token: string): Promise<string> {
  if (!questionnaireTokenPattern.test(token)) throw new Error("질문지 토큰 형식이 올바르지 않습니다.");
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
}

export async function generateQuestionnaireToken(): Promise<IssuedQuestionnaireToken> {
  const token = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  return { token, tokenHash: await hashQuestionnaireToken(token) };
}

type DeriveQuestionnaireToken = (organizationId: string, consultationId: string, linkId: string) => Promise<IssuedQuestionnaireToken>;

/** Node API의 서버 비밀에서 질문지 전용 키를 분리합니다. 링크 ID가 달라지면 토큰도 달라집니다. */
export function createRecoverableQuestionnaireTokens(secret: string): DeriveQuestionnaireToken {
  const encoder = new TextEncoder();
  const key = crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, ["deriveKey"]).then((material) =>
    crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: encoder.encode("outfoot-api"), info: encoder.encode("questionnaire-link-v1") },
      material, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign"],
    ),
  );
  return async (organizationId, consultationId, linkId) => {
    const ids = encoder.encode(JSON.stringify([organizationId, consultationId, linkId]));
    const signature = await crypto.subtle.sign("HMAC", await key, ids);
    const token = base64Url(new Uint8Array(signature));
    return { token, tokenHash: await hashQuestionnaireToken(token) };
  };
}
