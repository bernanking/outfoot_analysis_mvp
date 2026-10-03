import { describe, expect, it } from "vitest";
import { base64url, createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, errors, type JWK, type JWTVerifyGetKey } from "jose";
import type { StaffDirectory, StaffRecord } from "../../ports.ts";
import { AccessTokenVerificationUnavailable, createJwtAccessTokenVerifier, maxAccessTokenLength, readBearerToken } from "./accessToken.ts";
import { StaffRecordInvalid, createStaffAuthenticator, toMeResponse } from "./staffAuthenticator.ts";

const issuer = "http://127.0.0.1:54321/auth/v1";
const audience = "authenticated";
const authUserId = "5f0c2a8e-3b1d-4c6e-9a7f-1d2e3f4a5b6c";

async function keySet(kid = "test-key") {
  const { privateKey, publicKey } = await generateKeyPair("ES256", { extractable: true });
  const jwk: JWK = { ...(await exportJWK(publicKey)), kid, alg: "ES256", use: "sig" };
  return { privateKey, jwks: createLocalJWKSet({ keys: [jwk] }), kid };
}

type Claims = Record<string, unknown>;
async function sign(privateKey: CryptoKey, kid: string, claims: Claims = {}, options: { expiresIn?: string | number; omitExp?: boolean } = {}) {
  const jwt = new SignJWT({ role: "authenticated", ...claims }).setProtectedHeader({ alg: "ES256", kid, typ: "JWT" }).setIssuedAt();
  if (!("iss" in claims)) jwt.setIssuer(issuer);
  if (!("aud" in claims)) jwt.setAudience(audience);
  if (!("sub" in claims)) jwt.setSubject(authUserId);
  if (!options.omitExp) jwt.setExpirationTime(options.expiresIn ?? "1h");
  return jwt.sign(privateKey);
}

describe("access token verifier", () => {
  it("accepts a valid asymmetric token and returns only the auth user id", async () => {
    const { privateKey, jwks, kid } = await keySet();
    const verifier = createJwtAccessTokenVerifier({ keys: jwks, issuer, audience });
    expect(await verifier.verify(await sign(privateKey, kid, { role: "service_role", app_metadata: { role: "ADMIN" } }))).toEqual({ ok: true, authUserId });
  });

  it("rejects expired, wrong issuer, wrong audience, missing exp and non-uuid subjects", async () => {
    const { privateKey, jwks, kid } = await keySet();
    const verifier = createJwtAccessTokenVerifier({ keys: jwks, issuer, audience });
    const expired = await sign(privateKey, kid, {}, { expiresIn: Math.floor(Date.now() / 1000) - 10 });
    expect(await verifier.verify(expired)).toEqual({ ok: false, detail: "ERR_JWT_EXPIRED" });
    expect(await verifier.verify(await sign(privateKey, kid, { iss: "https://other.example/auth/v1" }))).toEqual({ ok: false, detail: "ERR_JWT_CLAIM_VALIDATION_FAILED" });
    expect(await verifier.verify(await sign(privateKey, kid, { aud: "anon" }))).toEqual({ ok: false, detail: "ERR_JWT_CLAIM_VALIDATION_FAILED" });
    expect(await verifier.verify(await sign(privateKey, kid, {}, { omitExp: true }))).toEqual({ ok: false, detail: "ERR_JWT_CLAIM_VALIDATION_FAILED" });
    expect(await verifier.verify(await sign(privateKey, kid, { sub: "not-a-uuid" }))).toEqual({ ok: false, detail: "SUBJECT_INVALID" });
  });

  it("rejects tampered payloads, foreign keys, shared-secret and unsigned tokens", async () => {
    const { privateKey, jwks, kid } = await keySet();
    const verifier = createJwtAccessTokenVerifier({ keys: jwks, issuer, audience });
    const valid = await sign(privateKey, kid);
    const [header, payload, signature] = valid.split(".");
    const forgedPayload = base64url.encode(JSON.stringify({ ...JSON.parse(new TextDecoder().decode(base64url.decode(payload))), sub: "00000000-0000-4000-8000-000000000013" }));
    expect(await verifier.verify(`${header}.${forgedPayload}.${signature}`)).toEqual({ ok: false, detail: "ERR_JWS_SIGNATURE_VERIFICATION_FAILED" });
    const flipped = signature.slice(0, -2) + (signature.at(-2) === "A" ? "B" : "A") + signature.at(-1);
    expect((await verifier.verify(`${header}.${payload}.${flipped}`)).ok).toBe(false);

    const foreign = await keySet(kid);
    expect(await verifier.verify(await sign(foreign.privateKey, kid))).toEqual({ ok: false, detail: "ERR_JWS_SIGNATURE_VERIFICATION_FAILED" });

    const secret = new TextEncoder().encode("synthetic-hs256-shared-secret-for-tests-only");
    const hs256 = await new SignJWT({ role: "authenticated" }).setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuer(issuer).setAudience(audience).setSubject(authUserId).setExpirationTime("1h").sign(secret);
    expect((await verifier.verify(hs256)).ok).toBe(false);

    const unsigned = `${base64url.encode(JSON.stringify({ alg: "none", typ: "JWT" }))}.${payload}.`;
    expect((await verifier.verify(unsigned)).ok).toBe(false);
    expect(await verifier.verify("a".repeat(maxAccessTokenLength + 1))).toEqual({ ok: false, detail: "TOKEN_LENGTH" });
    expect(await verifier.verify("not-a-jwt")).toEqual({ ok: false, detail: "ERR_JWS_INVALID" });
  });

  it("treats key-set outages as unavailable instead of an invalid token", async () => {
    const { privateKey, kid } = await keySet();
    const token = await sign(privateKey, kid);
    const timeout: JWTVerifyGetKey = async () => { throw new errors.JWKSTimeout(); };
    const network: JWTVerifyGetKey = async () => { throw new TypeError("fetch failed"); };
    await expect(createJwtAccessTokenVerifier({ keys: timeout, issuer, audience }).verify(token)).rejects.toBeInstanceOf(AccessTokenVerificationUnavailable);
    await expect(createJwtAccessTokenVerifier({ keys: network, issuer, audience }).verify(token)).rejects.toBeInstanceOf(AccessTokenVerificationUnavailable);
  });
});

describe("bearer header", () => {
  it.each([
    ["Bearer a.b.c", "a.b.c"],
    ["bearer a-b.c_d.e", "a-b.c_d.e"],
    ["Bearer   a.b.c  ", "a.b.c"],
  ])("reads %j", (header, token) => {
    expect(readBearerToken(header)).toBe(token);
  });

  it.each(["Basic abc", "Bearer", "Bearer a.b", "Bearer a.b.c d", "Token a.b.c", "Bearer a.b.c,Bearer x.y.z"])("rejects %j", (header) => {
    expect(readBearerToken(header)).toBeNull();
  });
});

const activeRecord: StaffRecord = {
  appUserId: "00000000-0000-4000-8000-000000000011",
  authUserId,
  organizationId: "00000000-0000-4000-8000-000000000001",
  organizationName: "OUTFOOT 합성 기관",
  organizationStatus: "ACTIVE",
  loginId: "practitioner.kim",
  displayName: "시술자 김",
  role: "PRACTITIONER",
  status: "ACTIVE",
  passwordChangeRequired: false,
};

function directoryWith(record: StaffRecord | null): StaffDirectory & { calls: string[] } {
  const calls: string[] = [];
  return { calls, findByAuthUserId: async (id) => { calls.push(id); return record; } };
}
const okVerifier = { verify: async () => ({ ok: true as const, authUserId }) };
const request = (authorization?: string) => new Request("http://localhost/api/v1/me", authorization === undefined ? {} : { headers: { authorization } });

describe("staff authenticator", () => {
  it("rejects missing, malformed and invalid tokens before touching the business DB", async () => {
    const directory = directoryWith(activeRecord);
    const auth = createStaffAuthenticator({ verifier: { verify: async () => ({ ok: false, detail: "ERR_JWT_EXPIRED" }) }, directory });
    expect(await auth.authenticate(request())).toEqual({ ok: false, code: "AUTH_INVALID", reason: "MISSING_TOKEN" });
    expect(await auth.authenticate(request("Basic abc"))).toEqual({ ok: false, code: "AUTH_INVALID", reason: "MALFORMED_HEADER" });
    expect(await auth.authenticate(request("Bearer a.b.c"))).toEqual({ ok: false, code: "AUTH_INVALID", reason: "INVALID_TOKEN", detail: "ERR_JWT_EXPIRED" });
    expect(directory.calls).toEqual([]);
  });

  it("rejects a valid token without a business user mapping", async () => {
    const auth = createStaffAuthenticator({ verifier: okVerifier, directory: directoryWith(null) });
    expect(await auth.authenticate(request("Bearer a.b.c"))).toEqual({ ok: false, code: "AUTH_INVALID", reason: "UNMAPPED" });
  });

  it("rejects inactive users and inactive organizations as disabled accounts", async () => {
    const inactiveUser = createStaffAuthenticator({ verifier: okVerifier, directory: directoryWith({ ...activeRecord, status: "INACTIVE" }) });
    expect(await inactiveUser.authenticate(request("Bearer a.b.c"))).toEqual({ ok: false, code: "ACCOUNT_DISABLED", reason: "USER_INACTIVE" });
    const inactiveOrg = createStaffAuthenticator({ verifier: okVerifier, directory: directoryWith({ ...activeRecord, organizationStatus: "INACTIVE" }) });
    expect(await inactiveOrg.authenticate(request("Bearer a.b.c"))).toEqual({ ok: false, code: "ACCOUNT_DISABLED", reason: "ORGANIZATION_INACTIVE" });
  });

  it("builds the principal from the business DB, looked up by the verified auth user id", async () => {
    const directory = directoryWith({ ...activeRecord, role: "ADMIN" });
    const result = await createStaffAuthenticator({ verifier: okVerifier, directory }).authenticate(request("Bearer a.b.c"));
    expect(directory.calls).toEqual([authUserId]);
    expect(result).toEqual({ ok: true, principal: {
      authUserId, appUserId: activeRecord.appUserId, organizationId: activeRecord.organizationId, organizationName: activeRecord.organizationName,
      role: "ADMIN", loginId: "practitioner.kim", displayName: "시술자 김", passwordChangeRequired: false,
    } });
  });

  it("fails closed when the directory returns a malformed or mismatched record", async () => {
    const malformed = createStaffAuthenticator({ verifier: okVerifier, directory: directoryWith({ ...activeRecord, role: "OWNER" as never }) });
    await expect(malformed.authenticate(request("Bearer a.b.c"))).rejects.toBeInstanceOf(StaffRecordInvalid);
    const mismatched = createStaffAuthenticator({ verifier: okVerifier, directory: directoryWith({ ...activeRecord, authUserId: "00000000-0000-4000-8000-0000000000ff" }) });
    await expect(mismatched.authenticate(request("Bearer a.b.c"))).rejects.toBeInstanceOf(StaffRecordInvalid);
  });
});

describe("me response", () => {
  it("contains only the staff member and organization, not the auth user id", () => {
    const me = toMeResponse({ ...activeRecord, authUserId, organizationName: activeRecord.organizationName });
    expect(me).toEqual({
      user: { id: activeRecord.appUserId, loginId: "practitioner.kim", displayName: "시술자 김", role: "PRACTITIONER", status: "ACTIVE", passwordChangeRequired: false },
      organization: { id: activeRecord.organizationId, name: "OUTFOOT 합성 기관" },
    });
    expect(JSON.stringify(me)).not.toContain(authUserId);
  });
});
