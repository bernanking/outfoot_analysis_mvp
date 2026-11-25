import type { z } from "zod";
import {
  formatPatientPhone, looksLikePhone, maskPatientPhone, normalizePatientPhone, normalizePatientPhoneTail, patientCreateRequestSchema, patientDetailSchema, patientDuplicateCandidateLimit,
  patientSearchLimitDefault,
  patientSearchRequestSchema, patientSummarySchema, patientUpdateRequestSchema, patientConsultationSchema,
  type PatientConsultationsResponse, type PatientDetail, type PatientMutationResponse, type PatientResponse, type PatientSearchResponse, type PatientSummary,
} from "@outfoot/contracts";
import { RouteError } from "../../errors.ts";
import { canEditConsultation } from "../consultations/access.ts";
import { decodeListCursor, encodeListCursor } from "../shared/listCursor.ts";
import { parseRequestBody } from "../shared/requestBody.ts";
import type { AuditEntry, PatientChanges, PatientListRow, PatientPhoneProtector, PatientRecord, PatientSearchFilter, PatientStore, PatientTransaction, StaffPrincipal } from "../../ports.ts";
import { PatientAddressUnreadable, PatientPhoneUnreadable } from "./phoneProtection.ts";

// 환자 검색·등록·수정과 회차 조회의 업무 규칙(T05). DB 쿼리(PatientStore)와 전화번호 암호화(PatientPhoneProtector)는 진입점이 구현합니다.
//
// 권한: 경로 표가 인증된 직원(시술자·관리자, 업무 DB 현재 상태 기준)만 들여보내고, 모든 조회·쓰기는 요청자의 업무 DB 기관으로 한정합니다.
// 다른 기관 환자는 조회 결과에 나오지 않아 NOT_FOUND입니다. 쓰기는 트랜잭션 안에서 요청자 행을 공유 잠금으로 다시 읽어 사용 중인지 확인하므로
// 사용 중지와 엇갈린 쓰기는 사용 중지 커밋 전(허용) 또는 후(거부) 중 하나로 정해집니다.
// 중복 후보(AT-02): 등록과 전화번호 변경은 같은 기관의 같은 번호(조회 해시) 환자를 찾아, 후보 전체 중 사용자가 확인한 후보(acknowledgedDuplicateIds)에 없는
// 후보가 있으면 저장하지 않고 409 PATIENT_DUPLICATE_CANDIDATES로 후보를 돌려줍니다. 기존 환자를 합치거나 덮어쓰지 않습니다.
// 보여 주는 후보는 최대 patientDuplicateCandidateLimit명이며, 저장 판정은 후보 전체 수로 합니다. 전체가 상한보다 많으면 모두 확인할 수 없으므로
// 확인 목록과 관계없이 저장하지 않습니다(2026-10-05 검토 보완: 전에는 DB 조회 상한 50건만 확인해도 저장됨).
// 같은 번호의 동시 등록·변경은 번호별 트랜잭션 잠금으로 차례로 처리해 뒤 요청이 앞 요청의 결과를 후보로 보게 합니다.
// 수정 충돌(AT-19): 화면에서 본 version과 현재 version이 다르면(값이 모두 같은 재전송 제외) 409 VERSION_CONFLICT이며 최신 값을 덮어쓰지 않습니다.
// 감사: 등록·수정마다 바뀐 항목 이름(이름·전화번호 값 없음)과 중복 확인 여부만 audit_logs에 남깁니다(조회 화면·다른 대상은 T16).

export interface PatientServiceDeps {
  store: PatientStore;
  phone: PatientPhoneProtector;
  newPatientId?: () => string;
}

export interface PatientService {
  search(principal: StaffPrincipal, body: unknown): Promise<{ data: PatientSearchResponse; logDetail?: string }>;
  create(principal: StaffPrincipal, body: unknown, requestId: string): Promise<PatientResponse>;
  get(principal: StaffPrincipal, patientId: string): Promise<{ data: PatientResponse; logDetail?: string }>;
  update(principal: StaffPrincipal, patientId: string, body: unknown, requestId: string): Promise<PatientMutationResponse>;
  listConsultations(principal: StaffPrincipal, patientId: string): Promise<PatientConsultationsResponse>;
}

const fieldMessages: Record<string, string> = {
  name: "이름을 1~50자로 입력해 주세요.",
  phone: "전체 전화번호를 입력해 주세요. 해외 번호는 +와 국가번호를 포함해 주세요.",
  address: "주소 입력을 확인해 주세요.",
  sex: "성별 값을 확인해 주세요.",
  birthYear: "출생연도는 1900년부터 올해까지 숫자로 입력해 주세요.",
  ageAtRegistration: "나이는 0~150 사이 숫자로 입력하고, 출생연도와 함께 입력하지 않습니다.",
  acknowledgedDuplicateIds: "중복 확인 정보가 올바르지 않습니다. 다시 등록해 주세요.",
  version: "화면의 버전 정보가 없습니다. 고객 정보를 새로 고친 뒤 다시 시도해 주세요.",
  query: "검색어는 60자 이하로 입력해 주세요.",
  cursor: "목록 위치 정보가 올바르지 않습니다. 처음부터 다시 검색해 주세요.",
  limit: "한 번에 볼 개수를 확인해 주세요.",
};

/** 본문 검사(공통 규칙, 환자 항목 안내). 입력값 원문은 담지 않고 정의하지 않은 항목(기관 ID 등)은 받지 않습니다. */
function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.output<T> {
  return parseRequestBody(schema, body, fieldMessages);
}

const notFound = () => new RouteError(404, "NOT_FOUND", { detail: "patient:not_found" });

export function createPatientService(deps: PatientServiceDeps): PatientService {
  const newPatientId = deps.newPatientId ?? (() => crypto.randomUUID());
  const audit = (principal: StaffPrincipal, requestId: string, entry: Pick<AuditEntry, "action" | "entityId" | "metadata">): AuditEntry => ({
    organizationId: principal.organizationId, actorUserId: principal.appUserId, entityType: "PATIENT", requestId, ...entry,
  });

  /** 저장된 번호를 복호화합니다. 실패하면 UNREADABLE로 표시하고(값 없음) 호출자가 로그 분류를 남깁니다. */
  async function readPhone(record: PatientRecord): Promise<{ status: "NOT_PROVIDED" } | { status: "AVAILABLE"; phone: string } | { status: "UNREADABLE" }> {
    if (!record.phoneEncrypted) return { status: "NOT_PROVIDED" };
    try {
      return { status: "AVAILABLE", phone: await deps.phone.decrypt({ organizationId: record.organizationId, patientId: record.id, encrypted: record.phoneEncrypted }) };
    } catch (error) {
      if (error instanceof PatientPhoneUnreadable) return { status: "UNREADABLE" };
      throw error;
    }
  }

  /** 목록·후보 요약. 전화번호는 마스킹 표시만 담습니다. */
  function toSummary(row: PatientListRow, phone: PatientSummary["phone"]): PatientSummary {
    return patientSummarySchema.parse({
      id: row.id, name: row.name, phone, sex: row.sex, birthYear: row.birthYear, ageAtRegistration: row.ageAtRegistration, createdAt: row.createdAt,
      lastConsultationAt: row.lastConsultationAt, consultationCount: row.consultationCount, lastPractitionerName: row.lastPractitionerName,
    });
  }

  async function readAddress(record: PatientRecord) {
    if (!record.addressEncrypted) return undefined;
    return deps.phone.decryptAddress?.({ organizationId: record.organizationId, patientId: record.id, encrypted: record.addressEncrypted });
  }

  async function toSearchSummary(row: PatientListRow, phone: PatientSummary["phone"]): Promise<PatientSummary> {
    const summary = toSummary(row, phone);
    try {
      const address = await readAddress(row);
      return address ? { ...summary, residence: address.residence } : summary;
    } catch (error) {
      if (error instanceof PatientAddressUnreadable) return summary;
      throw error;
    }
  }

  /** 기존 암호문을 기관 범위로 나눠 읽고 마스킹한 일치 결과만 돌려줍니다. */
  async function searchPhoneTail(
    organizationId: string,
    tail: string,
    limit: number,
    after: PatientSearchFilter["after"],
  ): Promise<{ data: PatientSearchResponse; logDetail?: string }> {
    const batchSize = 128;
    const matches: Array<{ row: PatientListRow; masked: string }> = [];
    let unreadable = 0;
    let cursor = after;

    while (matches.length <= limit) {
      const rows = await deps.store.search({ organizationId, after: cursor, limit: batchSize });
      for (const row of rows) {
        const phone = await readPhone(row);
        if (phone.status === "UNREADABLE") unreadable += 1;
        if (phone.status === "AVAILABLE" && phone.phone.endsWith(tail)) {
          matches.push({ row, masked: maskPatientPhone(phone.phone) });
          if (matches.length > limit) break;
        }
      }
      const lastRow = rows.at(-1);
      if (rows.length < batchSize || !lastRow) break;
      cursor = { createdAt: lastRow.cursorKey, id: lastRow.id };
    }

    const page = matches.slice(0, limit);
    return {
      data: {
        mode: "PHONE",
        patients: await Promise.all(page.map(({ row, masked }) => toSearchSummary(row, { status: "AVAILABLE", masked }))),
        nextCursor: matches.length > limit ? encodeListCursor(page[limit - 1].row) : null,
      },
      logDetail: unreadable > 0 ? `phone:unreadable=${unreadable}` : undefined,
    };
  }

  async function toDetail(record: PatientRecord, phone: { status: "NOT_PROVIDED" } | { status: "AVAILABLE"; phone: string } | { status: "UNREADABLE" }): Promise<PatientDetail> {
    const address = await readAddress(record);
    return patientDetailSchema.parse({
      id: record.id, name: record.name,
      phone: phone.status === "AVAILABLE" ? { status: "AVAILABLE", masked: maskPatientPhone(phone.phone), number: formatPatientPhone(phone.phone) } : { status: phone.status },
      ...(address ? { address } : {}),
      sex: record.sex, birthYear: record.birthYear, ageAtRegistration: record.ageAtRegistration, version: record.version,
      createdAt: record.createdAt, updatedAt: record.updatedAt,
    });
  }

  /** 트랜잭션 안의 요청자 재확인(공유 잠금). 사용 중지·기관 비활성이면 쓰기를 거부합니다. */
  async function ensureActorActive(tx: PatientTransaction, principal: StaffPrincipal): Promise<void> {
    const actor = await tx.actorState(principal.organizationId, principal.appUserId);
    if (!actor || actor.userStatus !== "ACTIVE" || actor.organizationStatus !== "ACTIVE") {
      throw new RouteError(403, "ACCOUNT_DISABLED", { detail: "tx:actor_or_organization_inactive" });
    }
  }

  /**
   * 같은 번호 후보를 찾아 저장해도 되는지 판정합니다(번호별 잠금을 잡은 뒤 호출). 후보 전체가 상한 이하이고 모두 확인됐을 때만 통과하며 후보 수를 돌려줍니다.
   * 상한을 넘으면 보여 준 후보만으로는 전체를 확인할 수 없으므로 항상 막습니다. 후보 번호는 입력 번호와 같아 복호화하지 않고 입력 번호로 마스킹합니다.
   */
  async function requireAcknowledged(tx: PatientTransaction, organizationId: string, phoneLookupHash: string, input: { phone: string; acknowledgedDuplicateIds: readonly string[] }, excludeId?: string): Promise<number> {
    const { candidates, total } = await tx.findByPhone(organizationId, phoneLookupHash, { excludeId, limit: patientDuplicateCandidateLimit });
    if (total === 0) return 0;
    const seen = new Set(input.acknowledgedDuplicateIds.map((id) => id.toLowerCase()));
    const complete = total <= patientDuplicateCandidateLimit && candidates.length === total;
    if (complete && candidates.every((candidate) => seen.has(candidate.id))) return total;
    throw new RouteError(409, "PATIENT_DUPLICATE_CANDIDATES", {
      detail: complete ? `duplicate:candidates=${total}` : `duplicate:over_limit=${total}`,
      duplicateCandidates: candidates.map((candidate) => toSummary(candidate, { status: "AVAILABLE", masked: maskPatientPhone(input.phone) })),
      duplicateCandidateTotal: total,
    });
  }

  return {
    async search(principal, body) {
      const input = parseBody(patientSearchRequestSchema, body ?? {});
      const raw = (input.query ?? "").trim();
      const limit = input.limit ?? patientSearchLimitDefault;
      const after = input.cursor ? decodeListCursor(input.cursor, fieldMessages.cursor) : undefined;
      const tail = normalizePatientPhoneTail(raw);
      if (tail !== null) return searchPhoneTail(principal.organizationId, tail, limit, after);
      let mode: PatientSearchResponse["mode"] = "ALL";
      let filter: { name?: string; phoneLookupHash?: string } = {};
      if (raw !== "" && looksLikePhone(raw)) {
        const phone = normalizePatientPhone(raw);
        if (phone === null) {
          throw new RouteError(400, "VALIDATION_ERROR", {
            fieldErrors: { query: "전화번호 전체 또는 뒤 네 자리를 입력해 주세요." }, detail: "validation:query_phone",
          });
        }
        mode = "PHONE";
        filter = { phoneLookupHash: await deps.phone.lookupHash({ organizationId: principal.organizationId, phone }) };
      } else if (raw !== "") {
        mode = "NAME";
        filter = { name: raw.normalize("NFC") };
      }
      const rows = await deps.store.search({ organizationId: principal.organizationId, ...filter, after, limit: limit + 1 });
      const page = rows.slice(0, limit);
      let unreadable = 0;
      const patients: PatientSummary[] = [];
      for (const row of page) {
        const phone = await readPhone(row);
        if (phone.status === "UNREADABLE") unreadable += 1;
        patients.push(await toSearchSummary(row, phone.status === "AVAILABLE" ? { status: "AVAILABLE", masked: maskPatientPhone(phone.phone) } : { status: phone.status }));
      }
      const nextCursor = rows.length > limit && page.length > 0 ? encodeListCursor(page[page.length - 1]) : null;
      return { data: { mode, patients, nextCursor }, logDetail: unreadable > 0 ? `phone:unreadable=${unreadable}` : undefined };
    },

    async create(principal, body, requestId) {
      const input = parseBody(patientCreateRequestSchema, body);
      const organizationId = principal.organizationId;
      const id = newPatientId().toLowerCase();
      const phoneLookupHash = await deps.phone.lookupHash({ organizationId, phone: input.phone });
      const phoneEncrypted = await deps.phone.encrypt({ organizationId, patientId: id, phone: input.phone });
      let addressEncrypted: Uint8Array | undefined;
      if (input.address) {
        if (!deps.store.supportsAddress || !deps.phone.encryptAddress || !deps.phone.decryptAddress) {
          throw new RouteError(503, "CONFIG_INVALID", { detail: "patient:address_unavailable" });
        }
        addressEncrypted = await deps.phone.encryptAddress({ organizationId, patientId: id, address: input.address });
      }
      const record = await deps.store.transaction(async (tx) => {
        await ensureActorActive(tx, principal);
        await tx.lockPhone(organizationId, phoneLookupHash);
        const duplicateCount = await requireAcknowledged(tx, organizationId, phoneLookupHash, input);
        const created = await tx.insert({
          id, organizationId, name: input.name, phoneEncrypted, phoneLookupHash, ...(addressEncrypted ? { addressEncrypted } : {}), sex: input.sex, birthYear: input.birthYear, ageAtRegistration: input.ageAtRegistration,
        });
        await tx.appendAudit(audit(principal, requestId, {
          action: "PATIENT_CREATED", entityId: created.id,
          metadata: duplicateCount > 0 ? { duplicateAcknowledged: true, duplicateCandidateCount: String(duplicateCount) } : { duplicateAcknowledged: false },
        }));
        return created;
      });
      return { patient: await toDetail(record, { status: "AVAILABLE", phone: input.phone }) };
    },

    async get(principal, patientId) {
      const record = await deps.store.get(principal.organizationId, patientId);
      if (!record) throw notFound();
      const phone = await readPhone(record);
      return { data: { patient: await toDetail(record, phone) }, logDetail: phone.status === "UNREADABLE" ? "phone:unreadable=1" : undefined };
    },

    async update(principal, patientId, body, requestId) {
      const input = parseBody(patientUpdateRequestSchema, body);
      const organizationId = principal.organizationId;
      const phoneLookupHash = await deps.phone.lookupHash({ organizationId, phone: input.phone });
      return deps.store.transaction(async (tx) => {
        await ensureActorActive(tx, principal);
        const current = await tx.lockPatient(organizationId, patientId);
        if (!current) throw notFound();
        const changed: string[] = [];
        const changes: PatientChanges = {};
        if (input.name !== current.name) { changed.push("name"); changes.name = input.name; }
        if (input.sex !== current.sex) { changed.push("sex"); changes.sex = input.sex; }
        if (input.birthYear !== current.birthYear) { changed.push("birthYear"); changes.birthYear = input.birthYear; }
        if (input.ageAtRegistration !== current.ageAtRegistration) { changed.push("ageAtRegistration"); changes.ageAtRegistration = input.ageAtRegistration; }
        if (input.address !== undefined) {
          if (!deps.store.supportsAddressUpdate || !deps.phone.encryptAddress || !deps.phone.decryptAddress) {
            throw new RouteError(503, "CONFIG_INVALID", { detail: "patient:address_update_unavailable" });
          }
          const storedAddress = await readAddress(current).catch(error => {
            if (error instanceof PatientAddressUnreadable) return undefined;
            throw error;
          });
          if (JSON.stringify(storedAddress ?? null) !== JSON.stringify(input.address) || (current.addressEncrypted && !storedAddress)) {
            changed.push("address");
          }
        }
        const phoneChanged = phoneLookupHash !== current.phoneLookupHash;
        // 조회 해시가 같아도 저장된 암호문을 읽을 수 있는지는 따로 확인합니다(2026-10-05 검토 보완). 읽을 수 없으면(손상·다른 암호화 키) 같은 번호
        // 재입력은 "변경 없음"이 아니라 암호문 복구이며, 다른 변경과 같이 버전 확인·재암호화·감사 기록을 거칩니다. 번호 자체는 같아 중복 확인은 하지 않습니다.
        const stored = phoneChanged ? null : await readPhone(current);
        const phoneRepair = stored !== null && !(stored.status === "AVAILABLE" && stored.phone === input.phone);
        // 값이 모두 같고 저장 번호도 읽을 수 있으면(응답을 못 받은 뒤 재전송 등) 버전과 관계없이 변경 없이 현재 값을 돌려줍니다.
        if (changed.length === 0 && !phoneChanged && !phoneRepair) return { patient: await toDetail(current, { status: "AVAILABLE", phone: input.phone }), changed: false };
        if (input.version !== current.version) throw new RouteError(409, "VERSION_CONFLICT", { detail: "patient:version" });
        let duplicateCount = 0;
        if (phoneChanged) {
          changed.push("phone");
          await tx.lockPhone(organizationId, phoneLookupHash);
          duplicateCount = await requireAcknowledged(tx, organizationId, phoneLookupHash, input, current.id);
          changes.phoneLookupHash = phoneLookupHash;
          changes.phoneEncrypted = await deps.phone.encrypt({ organizationId, patientId: current.id, phone: input.phone });
        } else if (phoneRepair) {
          changed.push("phone");
          changes.phoneEncrypted = await deps.phone.encrypt({ organizationId, patientId: current.id, phone: input.phone });
        }
        if (changed.includes("address")) {
          changes.addressEncrypted = input.address
            ? await deps.phone.encryptAddress!({ organizationId, patientId: current.id, address: input.address })
            : null;
        }
        const updated = await tx.update(current.id, changes, current.version);
        if (!updated) throw new RouteError(409, "VERSION_CONFLICT", { detail: "patient:version_after_lock" });
        await tx.appendAudit(audit(principal, requestId, {
          action: "PATIENT_UPDATED", entityId: current.id,
          metadata: {
            fields: changed.join(","),
            ...(phoneRepair ? { phoneCiphertextRepaired: true } : {}),
            ...(duplicateCount > 0 ? { duplicateAcknowledged: true, duplicateCandidateCount: String(duplicateCount) } : {}),
          },
        }));
        return { patient: await toDetail(updated, { status: "AVAILABLE", phone: input.phone }), changed: true };
      });
    },

    async listConsultations(principal, patientId) {
      const result = await deps.store.listConsultations(principal.organizationId, patientId);
      if (result === null) throw notFound();
      return {
        // canEdit(T06): 요청자의 업무 DB 현재 역할·ID로 서버가 판단한 표시값입니다(관리자 또는 담당 시술자). 쓰기는 상담 경로가 다시 확인합니다.
        consultations: result.rows.map((row) => patientConsultationSchema.parse({
          id: row.id, sequence: row.sequence, status: row.status, finalDecision: row.finalDecision, createdAt: row.createdAt,
          practitioner: { id: row.practitionerId, displayName: row.practitionerName },
          concernTypes: { patientSelected: row.patientSelected, practitionerConfirmed: row.practitionerConfirmed },
          canEdit: canEditConsultation(principal, row.practitionerId, row.status),
          safetyFlagCount: row.safetyFlagCount ?? null,
          unreviewedSafetyFlagCount: row.unreviewedSafetyFlagCount ?? null,
        })),
        nextSequence: result.nextSequence,
      };
    },
  };
}
