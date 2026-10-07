import { questionnaireTokenPattern } from "@outfoot/contracts";

// 질문지 링크 토큰(T06, 구현 제안 P39). 웹 표준 WebCrypto만 써서 Deno·Node 어디서나 같습니다.
// - 원문: 32바이트(256비트) 난수를 base64url(패딩 없음)로 쓴 43자. 추측할 수 없는 길이입니다.
// - 저장: SHA-256 16진수 64자만 DB에 둡니다. 토큰 자체가 충분히 무작위라 키 기반 해시(HMAC)가 필요하지 않고, 서버 비밀값을 하나 더 늘리지 않습니다.
// 원문은 발급 응답에 한 번만 담고 로그·감사 기록·오류 메시지에 넣지 않습니다.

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
