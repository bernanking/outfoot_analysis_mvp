import { describe, expect, it } from "vitest";
import { callingCodeOptions, normalizeRegistrationPhone, overseasCountryOptions } from "./patientCountry";

describe("customer registration phone country", () => {
  it("defaults to Korea and accepts unformatted domestic numbers with or without the leading zero", () => {
    expect(callingCodeOptions[0]).toEqual({ value: "KR", label: "대한민국 +82", selectedLabel: "+82" });
    expect(normalizeRegistrationPhone("01012345678", "KR")).toBe("01012345678");
    expect(normalizeRegistrationPhone("1012345678", "KR")).toBe("01012345678");
    expect(normalizeRegistrationPhone("+14155550100", "KR")).toBeNull();
  });
  it("normalizes national and international inputs for the selected code", () => {
    expect(normalizeRegistrationPhone("4155550100", "US")).toBe("+14155550100");
    expect(normalizeRegistrationPhone("07700900123", "GB")).toBe("+447700900123");
    expect(normalizeRegistrationPhone("+44 7700 900123", "GB")).toBe("+447700900123");
    expect(normalizeRegistrationPhone("+44 7700 900123", "US")).toBeNull();
    expect(normalizeRegistrationPhone("123ext1", "US")).toBeNull();
    expect(overseasCountryOptions.map(option => option.value)).not.toContain("KR");
  });
});
