import { patientAddressSchema, type PatientAddress } from "@outfoot/contracts";
import type { CountryCode } from "libphonenumber-js/min";

export function addressDraftFrom(address?: PatientAddress) {
  const base = { postalCode: "", addressLine1: "", addressLine2: "" };
  const fields = {
    postalCode: address?.postalCode ?? "",
    addressLine1: address?.addressLine1 ?? "",
    addressLine2: address?.addressLine2 ?? "",
  };
  const overseas = address?.residence === "OVERSEAS" ? address : undefined;
  return {
    residence: address?.residence ?? "DOMESTIC",
    domestic: address?.residence === "DOMESTIC" ? fields : base,
    overseas: {
      ...(overseas ? fields : base),
      country: (overseas?.country ?? "") as CountryCode | "",
      city: overseas?.city ?? "",
      region: overseas?.region ?? "",
    },
  };
}
export type PatientAddressDraft = ReturnType<typeof addressDraftFrom>;

export function readAddressDraft(draft: PatientAddressDraft): { address?: PatientAddress; error?: string } {
  const fields = draft.residence === "DOMESTIC" ? draft.domestic : draft.overseas;
  const entered = Object.entries(fields).filter(([, value]) => value.trim() !== "");
  if (entered.length === 0) return {};
  const parsed = patientAddressSchema.safeParse({ residence: draft.residence, ...Object.fromEntries(entered) });
  if (parsed.success) return { address: parsed.data };
  return {
    error: draft.residence === "DOMESTIC"
      ? "기본주소를 입력해 주세요. 우편번호는 숫자 5자리입니다."
      : "국가, 도로명·번지, 도시를 입력해 주세요.",
  };
}
