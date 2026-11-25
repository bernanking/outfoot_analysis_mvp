import { normalizePatientPhone, patientAddressSchema } from "@outfoot/contracts";
import type { PatientPhoneProtector } from "../../ports.ts";

// 환자 전화번호 보호(T05, 구현 제안 P31). 웹 표준 WebCrypto만 써서 Deno(Edge Functions)·Node 양쪽에서 같은 코드가 돕니다.
// - 암호화: AES-256-GCM. 저장 형식 = 형식 버전 1바이트(1) + 무작위 IV 12바이트 + 암호문·인증 태그(16바이트).
//   추가 인증 데이터(AAD)에 기관·환자 ID를 넣어, 암호문을 다른 환자 행으로 옮기면 복호화가 실패합니다.
// - 조회 해시: HMAC-SHA-256(기관 ID + 정규화 번호), 소문자 16진수 64자. 같은 기관의 같은 번호만 같은 값이 되어 중복 후보·번호 검색에 씁니다.
//   키 없이 DB만으로는 번호를 알 수 없지만, 키가 있으면 국내 번호 범위를 대입해 되찾을 수 있으므로 키는 암호화 키와 같은 수준으로 보관합니다.
// - 키는 진입점이 함수 비밀값에서 읽어 넘깁니다(각 32바이트, base64). 두 키는 서로 달라야 합니다. 키 교체(재암호화·해시 재계산)는 이후 운영 작업입니다.

export const phoneCipherFormatVersion = 1;
const ivLength = 12;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

/** 복호화 실패. 원인(키 불일치·손상)을 구분하지 않고 값·키를 담지 않습니다. */
export class PatientPhoneUnreadable extends Error {
  constructor() {
    super("저장된 전화번호를 복호화하지 못했습니다.");
    this.name = "PatientPhoneUnreadable";
  }
}

export class PatientAddressUnreadable extends Error {
  constructor() {
    super("PATIENT_ADDRESS_UNREADABLE");
    this.name = "PatientAddressUnreadable";
  }
}

/** base64(표준·URL 안전) 32바이트 키. 형식이 틀리면 null(값은 어디에도 남기지 않음). */
export function parsePhoneKey(raw: string | undefined): Uint8Array | null {
  const text = raw?.trim();
  if (!text || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(text)) return null;
  try {
    const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    if (binary.length !== 32) return null;
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((value, index) => value === b[index]);
const aad = (organizationId: string, patientId: string) => encoder.encode(`outfoot/patient-phone/v1/${organizationId}/${patientId}`);
const addressAad = (organizationId: string, patientId: string) => encoder.encode(`outfoot/patient-address/v1/${organizationId}/${patientId}`);
const toHex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (value) => value.toString(16).padStart(2, "0")).join("");

export function createWebCryptoPhoneProtector(keys: { encryptionKey: Uint8Array; lookupKey: Uint8Array }): PatientPhoneProtector {
  if (keys.encryptionKey.length !== 32 || keys.lookupKey.length !== 32) throw new Error("전화번호 보호 키는 각각 32바이트여야 합니다.");
  if (sameBytes(keys.encryptionKey, keys.lookupKey)) throw new Error("전화번호 암호화 키와 조회 키는 서로 달라야 합니다.");
  // 키 바이트를 복사해 두고 가져오기는 처음 쓸 때 한 번만 합니다(추출 불가 키).
  const encryptionKey = crypto.subtle.importKey("raw", keys.encryptionKey.slice(), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  const lookupKey = crypto.subtle.importKey("raw", keys.lookupKey.slice(), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);

  async function seal(value: string, additionalData: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
    const iv = crypto.getRandomValues(new Uint8Array(ivLength));
    const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData }, await encryptionKey, encoder.encode(value)));
    const out = new Uint8Array(1 + ivLength + sealed.length);
    out[0] = phoneCipherFormatVersion;
    out.set(iv, 1);
    out.set(sealed, 1 + ivLength);
    return out;
  }

  async function open(encrypted: Uint8Array, additionalData: Uint8Array<ArrayBuffer>): Promise<string> {
    if (encrypted.length < 1 + ivLength + 16 || encrypted[0] !== phoneCipherFormatVersion) throw new Error("INVALID_CIPHER_FORMAT");
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: encrypted.slice(1, 1 + ivLength), additionalData }, await encryptionKey, encrypted.slice(1 + ivLength),
    );
    return decoder.decode(plain);
  }

  return {
    async encrypt({ organizationId, patientId, phone }) {
      if (normalizePatientPhone(phone) !== phone) throw new Error("정규화한 전화번호만 암호화합니다.");
      return seal(phone, aad(organizationId, patientId));
    },
    async decrypt({ organizationId, patientId, encrypted }) {
      try {
        const phone = await open(encrypted, aad(organizationId, patientId));
        if (normalizePatientPhone(phone) !== phone) throw new PatientPhoneUnreadable();
        return phone;
      } catch {
        throw new PatientPhoneUnreadable();
      }
    },
    async encryptAddress({ organizationId, patientId, address }) {
      return seal(JSON.stringify(address), addressAad(organizationId, patientId));
    },
    async decryptAddress({ organizationId, patientId, encrypted }) {
      try {
        const value = await open(encrypted, addressAad(organizationId, patientId));
        return patientAddressSchema.parse(JSON.parse(value));
      } catch {
        throw new PatientAddressUnreadable();
      }
    },
    async lookupHash({ organizationId, phone }) {
      if (normalizePatientPhone(phone) !== phone) throw new Error("정규화한 전화번호만 조회 해시를 만듭니다.");
      return toHex(await crypto.subtle.sign("HMAC", await lookupKey, encoder.encode(`outfoot/patient-phone-lookup/v1/${organizationId}/${phone}`)));
    },
  };
}
