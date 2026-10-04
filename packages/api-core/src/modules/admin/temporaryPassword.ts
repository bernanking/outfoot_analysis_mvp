// 관리자가 직접 전달하는 임시 비밀번호(T03 후속, 구현 제안 · 정책은 O13 결정 전).
// - 웹 표준 crypto.getRandomValues만 씁니다(Deno·Node 공통). 값은 응답에 한 번만 담고 DB·로그·감사 기록에 남기지 않습니다.
// - 헷갈리는 글자(0·O·1·l·I)를 뺀 영문 대소문자·숫자 54자에서 16자를 뽑아 4자씩 하이픈으로 묶습니다(약 92비트).
//   영문 소문자·대문자·숫자를 모두 포함하게 해 로컬 Auth 정책(10자 이상, 영문+숫자)과 더 엄격한 원격 정책(대소문자·숫자)도 만족합니다.

const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
const groups = 4;
const groupLength = 4;
// 나머지 편향을 없애기 위해 alphabet 길이의 배수(216) 미만인 바이트만 씁니다.
const acceptBelow = Math.floor(256 / alphabet.length) * alphabet.length;

export type RandomBytes = (length: number) => Uint8Array;
const webRandom: RandomBytes = (length) => crypto.getRandomValues(new Uint8Array(length));

export function generateTemporaryPassword(random: RandomBytes = webRandom): string {
  for (;;) {
    const chars: string[] = [];
    while (chars.length < groups * groupLength) {
      for (const byte of random(32)) {
        if (byte < acceptBelow && chars.length < groups * groupLength) chars.push(alphabet[byte % alphabet.length]);
      }
    }
    const value = chars.join("");
    if (/[a-z]/.test(value) && /[A-Z]/.test(value) && /[0-9]/.test(value)) {
      return Array.from({ length: groups }, (_, index) => value.slice(index * groupLength, (index + 1) * groupLength)).join("-");
    }
  }
}
