import { normalizePatientPhone } from "@outfoot/contracts";
import { getCountries, getCountryCallingCode, getExampleNumber, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/min";
import mobileExamples from "libphonenumber-js/mobile/examples";

const regions = new Intl.DisplayNames("ko", { type: "region" });
const countryName = (code: CountryCode) => regions.of(code) ?? code;
const countries = getCountries().sort((a, b) => countryName(a).localeCompare(countryName(b), "ko"));
export const callingCodeOptions = ["KR" as const, ...countries.filter(code => code !== "KR")].map(value => {
  const selectedLabel = `+${getCountryCallingCode(value)}`;
  return { value, label: `${countryName(value)} ${selectedLabel}`, selectedLabel };
});
export const overseasCountryOptions = countries.filter(code => code !== "KR").map(value => ({ value, label: countryName(value) }));

export function registrationPhonePlaceholder(country: CountryCode): string | undefined {
  const example = getExampleNumber(country, mobileExamples)?.formatNational().replace(/\D/g, "");
  return example ? `예: ${example}` : undefined;
}

export function normalizeRegistrationPhone(value: string, country: CountryCode): string | null {
  const input = value.normalize("NFKC").trim();
  if (!/^[0-9+\-().\s]+$/.test(input)) return null;
  const digits = input.replace(/[\s\-().]/g, "");
  if (country === "KR") {
    if (digits.startsWith("+") && !digits.startsWith("+82")) return null;
    return normalizePatientPhone(digits.startsWith("0") || digits.startsWith("+") ? digits : `+82${digits}`);
  }
  const phone = parsePhoneNumberFromString(digits, { defaultCountry: country, extract: false });
  if (!phone?.isPossible() || phone.countryCallingCode !== getCountryCallingCode(country)) return null;
  return normalizePatientPhone(phone.number);
}
