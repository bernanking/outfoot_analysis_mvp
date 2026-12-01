import type { z } from "zod";
import {
  consultationAssigneesResponseSchema, consultationCreateRequestSchema, consultationDetailSchema, consultationListItemSchema, consultationSearchRequestSchema,
  consultationUpdateRequestSchema, looksLikePhone, maskPatientPhone, normalizePatientPhone, normalizePatientPhoneTail, questionnaireLinkIssueRequestSchema,
  questionnaireLinkRevokeRequestSchema, questionnaireLinkTtlMonths, workQueueSummaryRequestSchema, workQueueSummarySchema,
  type ConsultationAssigneesResponse, type ConsultationCreateResponse, type ConsultationDetail, type ConsultationListItem, type ConsultationMutationResponse,
  type ConsultationResponse, type ConsultationSearchResponse, type PatientSummary, type QuestionnaireLinkIssueResponse, type QuestionnaireLinkRevokeResponse,
  type QuestionnaireLinkTokenResponse, type StaffRole, type WorkQueueSummary,
} from "@outfoot/contracts";
import { RouteError } from "../../errors.ts";
import type {
  AuditEntry, ConsultationListRow, ConsultationSearchFilter, ConsultationStore, ConsultationTransaction, ConsultationView, LockedStaffRecord, PatientPhoneProtector, StaffPrincipal,
} from "../../ports.ts";
import { PatientPhoneUnreadable } from "../patients/phoneProtection.ts";
import { decodeListCursor, encodeListCursor } from "../shared/listCursor.ts";
import { parseRequestBody } from "../shared/requestBody.ts";
import { canEditConsultation, canReassignConsultation, linkIssuableStatuses, questionnaireLinkState } from "./access.ts";
import { generateQuestionnaireToken, type createRecoverableQuestionnaireTokens, type IssuedQuestionnaireToken } from "./questionnaireToken.ts";

// 상담 접수·조회·담당자 변경·질문지 링크의 업무 규칙(T06, 구현 제안 P37~P39). DB 쿼리(ConsultationStore)는 진입점이 구현합니다.
//
// 권한: 경로 표가 인증된 직원만 들여보내고(담당자 변경은 ADMIN 경로), 모든 조회·쓰기는 요청자의 업무 DB 기관으로 한정합니다.
// 쓰기는 트랜잭션 안에서 요청자 행을 공유 잠금으로 다시 읽어 사용 중·기관 사용 중·현재 역할을 확인합니다(직원 사용 중지는 진행 중인 쓰기와 직렬화,
// 기관 비활성화는 T05와 같이 직렬화하지 않음 — 기관 상태 확인을 통과한 진행 중 요청은 비활성화 뒤에도 반영될 수 있음, T18B).
// 잠금 순서(2026-10-06 검토 보완): 트랜잭션의 첫 잠금으로 요청자와 배정 대상 직원 행을 한 번에 ID 순서로 잠근 뒤(계정관리와 같은 순서)
// 환자 → 상담 → 링크 순으로 잠급니다. 직원 행을 나중에 따로 잠그지 않습니다(전에는 대상 ID가 요청자보다 작으면 계정관리와 교착 40P01).
// 상담 입력 수정·링크 관리는 관리자 또는 담당 시술자(docs/03), 담당자 변경은 관리자만입니다. 화면 표시(permissions)는 같은 판단 함수를 씁니다.
// 회차(P37): 환자 행을 잠근 뒤 삭제된 회차를 포함한 최대 회차 + 1을 부여하고(번호 재사용 안 함), 화면이 본 다음 회차와 다르면 저장하지 않습니다.
// 같은 접수 요청 키를 다시 보내면(응답 유실 뒤 재전송·두 번 누름) 새 회차를 만들지 않고 처음 만든 상담을 돌려줍니다. 같은 요청인지는 바뀌지 않는
// 최초 접수 정보(환자·최초 담당자·회차)로 판정합니다(2026-10-06 검토 보완: 전에는 현재 담당자와 비교해 담당자 변경 뒤 재전송이 409).
// 상태(P38): 생성은 접수(INTAKE), 첫 링크 발급 때 사전질문(QUESTIONNAIRE)으로만 바뀝니다. 그 밖의 단계 변경 경로는 없습니다(T07·T08·T15, DB 트리거도 막음).
// 링크(P39): DB에는 해시만 둡니다. 원문은 발급과 권한을 확인한 전용 조회에만 반환합니다.
// 감사: 접수·담당자 변경·링크 발급·폐기를 업무 변경과 같은 트랜잭션으로 남기고, metadata에는 ID·회차·상태·사유만 넣습니다(이름·전화번호·토큰·해시·링크 주소 없음).

export interface ConsultationServiceDeps {
  store: ConsultationStore;
  phone: PatientPhoneProtector;
  newId?: () => string;
  newToken?: () => Promise<IssuedQuestionnaireToken>;
  deriveToken?: ReturnType<typeof createRecoverableQuestionnaireTokens>;
}

export interface ConsultationService {
  queueSummary(principal: StaffPrincipal, body: unknown): Promise<WorkQueueSummary>;
  search(principal: StaffPrincipal, body: unknown): Promise<{ data: ConsultationSearchResponse; logDetail?: string }>;
  get(principal: StaffPrincipal, consultationId: string): Promise<{ data: ConsultationResponse; logDetail?: string }>;
  create(principal: StaffPrincipal, patientId: string, body: unknown, requestId: string): Promise<{ status: 200 | 201; data: ConsultationCreateResponse }>;
  update(principal: StaffPrincipal, consultationId: string, body: unknown, requestId: string): Promise<ConsultationMutationResponse>;
  issueLink(principal: StaffPrincipal, consultationId: string, body: unknown, requestId: string): Promise<QuestionnaireLinkIssueResponse>;
  recoverLink(principal: StaffPrincipal, consultationId: string, linkId: string): Promise<QuestionnaireLinkTokenResponse>;
  revokeLink(principal: StaffPrincipal, consultationId: string, linkId: string, body: unknown, requestId: string): Promise<QuestionnaireLinkRevokeResponse>;
  listAssignees(principal: StaffPrincipal): Promise<ConsultationAssigneesResponse>;
}

const fieldMessages: Record<string, string> = {
  scope: "작업함 조회 범위를 선택해 주세요.",
  queue: "작업함 묶음을 확인해 주세요.",
  practitionerId: "담당 시술자를 선택해 주세요. 사용 중인 같은 기관 시술자만 지정할 수 있습니다.",
  expectedSequence: "회차 정보가 없습니다. 고객을 다시 선택해 주세요.",
  requestKey: "접수 요청 정보가 올바르지 않습니다. 화면을 새로 고친 뒤 다시 시도해 주세요.",
  version: "화면의 버전 정보가 없습니다. 상담을 새로 고친 뒤 다시 시도해 주세요.",
  expectedOpenLinkId: "링크 상태 정보가 올바르지 않습니다. 상담을 새로 고친 뒤 다시 시도해 주세요.",
  query: "검색어는 60자 이하로 입력해 주세요.",
  status: "진행 상태 값을 확인해 주세요.",
  assignee: "담당자 조건을 확인해 주세요.",
  concernType: "상담 유형 조건을 확인해 주세요.",
  safety: "주의 확인 상태 조건을 확인해 주세요.",
  cursor: "목록 위치 정보가 올바르지 않습니다. 처음부터 다시 검색해 주세요.",
  limit: "한 번에 볼 개수를 확인해 주세요.",
};
const consultationSearchLimitDefault = 20;
const phoneTailScanSize = 128;

function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.output<T> {
  return parseRequestBody(schema, body, fieldMessages);
}

const notFound = (detail = "consultation:not_found") => new RouteError(404, "NOT_FOUND", { detail });
const forbidden = (detail: string) => new RouteError(403, "FORBIDDEN", { detail });

/** 접수·작업 화면이 같은 마스킹·권한·링크 표시를 사용합니다. 원문 전화번호는 응답에 담지 않습니다. */
export async function consultationDetailOf(view: ConsultationView, actor: { appUserId: string; role: StaffRole }, phone: PatientPhoneProtector): Promise<ConsultationDetail> {
  const link = view.latestLink;
  const canEdit = canEditConsultation(actor, view.practitionerId, view.status);
  const linkState = link ? questionnaireLinkState(link) : null;
  return consultationDetailSchema.parse({
    id: view.id, sequence: view.sequence, status: view.status, finalDecision: view.finalDecision, version: view.version,
    createdAt: view.createdAt, updatedAt: view.updatedAt,
    patient: { id: view.patientId, name: view.patientName, phone: await maskedPhone(view, phone) },
    practitioner: practitionerOf(view),
    concernTypes: { patientSelected: view.patientSelected, practitionerConfirmed: view.practitionerConfirmed },
    questionnaireLink: link && linkState ? {
      id: link.id, state: linkState, issuedAt: link.issuedAt, expiresAt: link.expiresAt, revokedAt: link.revokedAt, revokeReason: link.revokeReason,
      submittedAt: link.submittedAt, issuedBy: { id: link.issuedById, displayName: link.issuedByName },
    } : null,
    permissions: {
      canEdit,
      canManageLink: canEdit && linkIssuableStatuses.includes(view.status) && linkState !== "SUBMITTED",
      canReassign: canReassignConsultation(actor, view.status),
    },
  });
}

const practitionerOf = (view: ConsultationView) => ({ id: view.practitionerId, displayName: view.practitionerName, role: view.practitionerRole, status: view.practitionerStatus });

async function maskedPhone(view: ConsultationView, protector: PatientPhoneProtector): Promise<PatientSummary["phone"]> {
  if (!view.patientPhoneEncrypted) return { status: "NOT_PROVIDED" };
  try {
    const phone = await protector.decrypt({ organizationId: view.organizationId, patientId: view.patientId, encrypted: view.patientPhoneEncrypted });
    return { status: "AVAILABLE", masked: maskPatientPhone(phone) };
  } catch (error) {
    if (error instanceof PatientPhoneUnreadable) return { status: "UNREADABLE" };
    throw error;
  }
}

export function createConsultationService(deps: ConsultationServiceDeps): ConsultationService {
  const newId = deps.newId ?? (() => crypto.randomUUID());
  const newToken = deps.newToken ?? generateQuestionnaireToken;
  const audit = (principal: StaffPrincipal, requestId: string, entry: Pick<AuditEntry, "action" | "entityType" | "entityId" | "metadata">): AuditEntry => ({
    organizationId: principal.organizationId, actorUserId: principal.appUserId, requestId, ...entry,
  });

  const toDetail = (view: ConsultationView, actor: { appUserId: string; role: StaffRole }) => consultationDetailOf(view, actor, deps.phone);

  async function toListItem(view: ConsultationListRow, principal: StaffPrincipal): Promise<ConsultationListItem> {
    const link = view.latestLink;
    return consultationListItemSchema.parse({
      id: view.id, sequence: view.sequence, status: view.status, finalDecision: view.finalDecision, createdAt: view.createdAt, updatedAt: view.updatedAt,
      progressStage: view.progressStage,
      patient: { id: view.patientId, name: view.patientName, phone: await maskedPhone(view, deps.phone) },
      practitioner: practitionerOf(view),
      concernTypes: { patientSelected: view.patientSelected, practitionerConfirmed: view.practitionerConfirmed },
      questionnaireLink: link ? { state: questionnaireLinkState(link), expiresAt: link.expiresAt } : null,
      canEdit: canEditConsultation(principal, view.practitionerId, view.status),
      safetyFlagCount: view.safetyFlagCount ?? null,
      unreviewedSafetyFlagCount: view.unreviewedSafetyFlagCount ?? null,
    });
  }

  async function searchByPhoneTail(filter: ConsultationSearchFilter, tail: string): Promise<ConsultationListRow[]> {
    const matches: ConsultationListRow[] = [];
    let after = filter.after;
    for (;;) {
      // 기관과 상담 조건을 먼저 적용하고, 기존 마스킹과 같은 번호 끝자리만 비교합니다.
      const batch = await deps.store.search({ ...filter, after, limit: phoneTailScanSize });
      for (const row of batch) {
        const phone = await maskedPhone(row, deps.phone);
        if (phone.status === "AVAILABLE" && phone.masked.endsWith(tail)) {
          matches.push(row);
          if (matches.length === filter.limit) return matches;
        }
      }
      if (batch.length < phoneTailScanSize) return matches;
      const last = batch[batch.length - 1];
      after = { createdAt: last.cursorKey, id: last.id };
    }
  }

  /**
   * 트랜잭션의 첫 잠금: 요청자와(있으면) 배정 대상 직원 행을 한 문장에서 ID 순서로 공유 잠금합니다(계정관리 lockAccounts와 같은 순서라 교착 없음).
   * 요청자가 사용 중지·기관 비활성이면 거부하고, 판단에는 이 시점의 역할을 씁니다(인증 뒤 역할이 바뀐 경우 포함). 대상은 판정 없이 현재 값만 돌려줍니다.
   */
  async function lockParticipants(tx: ConsultationTransaction, principal: StaffPrincipal, assigneeId?: string): Promise<{ actor: { appUserId: string; role: StaffRole }; assignee: LockedStaffRecord | null }> {
    const ids = assigneeId && assigneeId !== principal.appUserId ? [principal.appUserId, assigneeId] : [principal.appUserId];
    const rows = await tx.lockStaff(principal.organizationId, ids);
    const actor = rows.find((row) => row.id === principal.appUserId);
    if (!actor || actor.status !== "ACTIVE" || actor.organizationStatus !== "ACTIVE") {
      throw new RouteError(403, "ACCOUNT_DISABLED", { detail: "tx:actor_or_organization_inactive" });
    }
    return { actor: { appUserId: principal.appUserId, role: actor.role }, assignee: assigneeId ? rows.find((row) => row.id === assigneeId) ?? null : null };
  }

  /** 담당자로 지정할 수 있는지: 같은 기관의 사용 중 시술자(관리자 담당은 O11 전이라 받지 않음). 존재 여부를 드러내지 않도록 같은 안내로 거부합니다. */
  function requireAssignee(member: LockedStaffRecord | null): void {
    if (!member || member.status !== "ACTIVE" || member.role !== "PRACTITIONER") {
      throw new RouteError(400, "VALIDATION_ERROR", { fieldErrors: { practitionerId: fieldMessages.practitionerId }, detail: `assignee:${member ? `${member.role}:${member.status}` : "not_found"}` });
    }
  }

  async function viewIn(tx: ConsultationTransaction, organizationId: string, id: string): Promise<ConsultationView> {
    const view = await tx.view(organizationId, id);
    if (!view) throw new Error("방금 다룬 상담을 다시 읽지 못했습니다.");
    return view;
  }

  /** 담당자 또는 관리자만 상담 입력(링크 포함)을 바꿀 수 있습니다. */
  async function lockEditable(tx: ConsultationTransaction, principal: StaffPrincipal, consultationId: string) {
    const { actor } = await lockParticipants(tx, principal);
    const current = await tx.lockConsultation(principal.organizationId, consultationId);
    if (!current) throw notFound();
    if (!canEditConsultation(actor, current.practitionerId)) throw forbidden("consultation:not_assignee");
    return { actor, current };
  }

  return {
    async queueSummary(principal, body) {
      const input = parseBody(workQueueSummaryRequestSchema, body);
      const counts = await deps.store.queueCounts(principal.organizationId, input.scope === "MINE" ? principal.appUserId : null);
      return workQueueSummarySchema.parse({ scope: input.scope, counts, total: Object.values(counts).reduce((sum, value) => sum + value, 0) });
    },
    async search(principal, body) {
      const input = parseBody(consultationSearchRequestSchema, body ?? {});
      const raw = (input.query ?? "").trim();
      const limit = input.limit ?? consultationSearchLimitDefault;
      const after = input.cursor ? decodeListCursor(input.cursor, fieldMessages.cursor) : undefined;
      const tail = input.queryMode === "NAME" ? null : normalizePatientPhoneTail(raw);
      let mode: ConsultationSearchResponse["mode"] = "ALL";
      const filter: ConsultationSearchFilter = { organizationId: principal.organizationId, after, limit: limit + 1 };
      if (tail !== null) {
        mode = "PHONE";
      } else if (raw !== "" && input.queryMode !== "NAME" && looksLikePhone(raw)) {
        const phone = normalizePatientPhone(raw);
        if (phone === null) {
          throw new RouteError(400, "VALIDATION_ERROR", {
            fieldErrors: { query: "전화번호 전체 또는 뒤 네 자리를 입력해 주세요." }, detail: "validation:query_phone",
          });
        }
        mode = "PHONE";
        filter.phoneLookupHash = await deps.phone.lookupHash({ organizationId: principal.organizationId, phone });
      } else if (raw !== "") {
        mode = "NAME";
        filter.patientName = raw.normalize("NFC");
      }
      if (input.status && input.status !== "ALL") filter.status = input.status;
      if (input.assignee === "MINE") filter.practitionerId = principal.appUserId;
      else if (input.assignee && input.assignee !== "ALL") filter.practitionerId = input.assignee.toLowerCase();
      if (input.concernType && input.concernType !== "ALL") filter.concernType = input.concernType;
      if (input.safety && input.safety !== "ALL") filter.safety = input.safety;
      if (input.queue) filter.queue = input.queue;
      const rows = tail === null ? await deps.store.search(filter) : await searchByPhoneTail(filter, tail);
      const page = rows.slice(0, limit);
      const consultations: ConsultationListItem[] = [];
      for (const row of page) consultations.push(await toListItem(row, principal));
      const unreadable = consultations.filter((item) => item.patient.phone.status === "UNREADABLE").length;
      const nextCursor = rows.length > limit && page.length > 0 ? encodeListCursor(page[page.length - 1]) : null;
      return { data: { mode, consultations, nextCursor }, logDetail: unreadable > 0 ? `phone:unreadable=${unreadable}` : undefined };
    },

    async get(principal, consultationId) {
      const view = await deps.store.get(principal.organizationId, consultationId);
      if (!view) throw notFound();
      const consultation = await toDetail(view, principal);
      return { data: { consultation }, logDetail: consultation.patient.phone.status === "UNREADABLE" ? "phone:unreadable=1" : undefined };
    },

    async create(principal, patientId, body, requestId) {
      const input = parseBody(consultationCreateRequestSchema, body);
      const organizationId = principal.organizationId;
      const requested = input.practitionerId?.toLowerCase();
      const requestKey = input.requestKey.toLowerCase();
      const id = newId().toLowerCase();
      return deps.store.transaction(async (tx): Promise<{ status: 200 | 201; data: ConsultationCreateResponse }> => {
        // 현재 역할과 고객 접근 권한을 요청 키 조회 전에 확인합니다. 이때 거부돼도 이전 요청의 저장 여부는 달라지지 않습니다.
        const { actor } = await lockParticipants(tx, principal);
        if (actor.role !== "PRACTITIONER") throw forbidden("consultation:create_requires_practitioner");
        if (requested !== undefined && requested !== actor.appUserId) throw forbidden("consultation:assign_other");
        const practitionerId = actor.appUserId;
        if (!(await tx.lockPatient(organizationId, patientId))) throw notFound("patient:not_found");
        // 같은 요청 키: 응답을 못 받은 뒤 재전송·두 번 누름. 최초 접수와 같은 요청(같은 환자·최초 담당자·회차)이면 새 회차 없이 그 상담의 현재 값을
        // 돌려주고(그사이 관리자가 담당자를 바꿨어도), 다른 내용이면 저장하지 않습니다. 현재 담당자는 바뀔 수 있어 비교에 쓰지 않습니다.
        const existing = await tx.findByRequestKey(organizationId, requestKey);
        if (existing) {
          const sameRequest = existing.patientId === patientId && existing.initialPractitionerId === practitionerId && existing.sequence === input.expectedSequence;
          if (!sameRequest) throw new RouteError(409, "REQUEST_KEY_REUSED", { detail: "consultation:request_key_other" });
          const view = await tx.view(organizationId, existing.id);
          if (!view) throw new RouteError(409, "REQUEST_KEY_REUSED", { detail: "consultation:request_key_deleted" });
          return { status: 200, data: { consultation: await toDetail(view, actor), created: false } };
        }
        const sequence = await tx.nextSequence(organizationId, patientId);
        if (input.expectedSequence !== sequence) {
          throw new RouteError(409, "SEQUENCE_CONFLICT", { detail: `consultation:sequence expected=${input.expectedSequence} next=${sequence}` });
        }
        const created = await tx.insertConsultation({ id, organizationId, patientId, practitionerId, sequence, createRequestKey: requestKey });
        // 같은 요청 키를 다른 환자로 동시에 보낸 경우(환자 잠금이 달라 위 확인을 함께 통과) DB 유일 제약이 하나만 남기고 나머지는 저장하지 않습니다.
        if (!created) throw new RouteError(409, "REQUEST_KEY_REUSED", { detail: "consultation:request_key_race" });
        await tx.appendAudit(audit(principal, requestId, {
          action: "CONSULTATION_CREATED", entityType: "CONSULTATION", entityId: created.id,
          metadata: { patientId, sequence: String(sequence), practitionerId, assignment: "SELF" },
        }));
        return { status: 201, data: { consultation: await toDetail(await viewIn(tx, organizationId, created.id), actor), created: true } };
      });
    },

    async update(principal, consultationId, body, requestId) {
      const input = parseBody(consultationUpdateRequestSchema, body);
      const organizationId = principal.organizationId;
      const practitionerId = input.practitionerId.toLowerCase();
      return deps.store.transaction(async (tx) => {
        // 직원 행(요청자·새 담당자)을 먼저 한 번에 잠근 뒤 상담 행을 잠급니다.
        const { actor, assignee } = await lockParticipants(tx, principal, practitionerId);
        // 경로 표가 ADMIN만 들여보내지만, 인증 뒤 강등됐을 수 있어 트랜잭션 안의 현재 역할로 다시 확인합니다.
        if (actor.role !== "ADMIN") throw forbidden("consultation:reassign_role");
        const current = await tx.lockConsultation(organizationId, consultationId);
        if (!current) throw notFound();
        // 이미 같은 담당자면(재전송 등) 버전과 관계없이 변경 없이 현재 값을 돌려줍니다.
        if (current.practitionerId === practitionerId) return { consultation: await toDetail(await viewIn(tx, organizationId, current.id), actor), changed: false };
        if (!canReassignConsultation(actor, current.status)) throw new RouteError(409, "INVALID_STATE", { detail: `consultation:reassign_status=${current.status}` });
        if (input.version !== current.version) throw new RouteError(409, "VERSION_CONFLICT", { detail: "consultation:version" });
        requireAssignee(assignee);
        const fromPractitionerId = current.practitionerId;
        const updated = await tx.updateConsultation(current.id, { practitionerId }, current.version);
        if (!updated) throw new RouteError(409, "VERSION_CONFLICT", { detail: "consultation:version_after_lock" });
        await tx.appendAudit(audit(principal, requestId, {
          action: "CONSULTATION_REASSIGNED", entityType: "CONSULTATION", entityId: current.id,
          metadata: { fromPractitionerId, toPractitionerId: practitionerId },
        }));
        return { consultation: await toDetail(await viewIn(tx, organizationId, current.id), actor), changed: true };
      });
    },

    async issueLink(principal, consultationId, body, requestId) {
      const input = parseBody(questionnaireLinkIssueRequestSchema, body);
      const organizationId = principal.organizationId;
      const expected = input.expectedOpenLinkId?.toLowerCase() ?? null;
      const linkId = newId().toLowerCase();
      return deps.store.transaction(async (tx) => {
        const { actor, current } = await lockEditable(tx, principal, consultationId);
        if (!linkIssuableStatuses.includes(current.status)) throw new RouteError(409, "INVALID_STATE", { detail: `link:status=${current.status}` });
        // 제출된 링크가 있으면 다시 발급하지 않습니다(제출본을 덮어쓰지 않음, 재제출 정책은 T07).
        if (await tx.hasUnexpiredSubmittedLink(organizationId, current.id)) throw new RouteError(409, "INVALID_STATE", { detail: "link:submitted" });
        const open = await tx.lockOpenLink(organizationId, current.id);
        // 화면이 본 열린 링크와 다르면(다른 직원이 먼저 발급·폐기, 또는 이전 발급 요청이 응답을 잃고 저장됨) 아무것도 바꾸지 않습니다.
        if ((open?.id ?? null) !== expected) throw new RouteError(409, "VERSION_CONFLICT", { detail: `link:open_changed ${open ? "open" : "none"}` });
        if (open) await tx.revokeLink(open.id, { revokedBy: actor.appUserId, reason: "REISSUED" });
        const issued = await (deps.deriveToken?.(organizationId, current.id, linkId) ?? newToken());
        const link = await tx.insertLink({
          id: linkId, organizationId, consultationId: current.id, tokenHash: issued.tokenHash, issuedBy: actor.appUserId, ttlMonths: questionnaireLinkTtlMonths,
        });
        let statusChanged = false;
        if (current.status === "INTAKE") {
          const updated = await tx.updateConsultation(current.id, { status: "QUESTIONNAIRE" }, current.version);
          if (!updated) throw new Error("잠근 상담의 단계를 바꾸지 못했습니다.");
          statusChanged = true;
        }
        await tx.appendAudit(audit(principal, requestId, {
          action: "QUESTIONNAIRE_LINK_ISSUED", entityType: "QUESTIONNAIRE_LINK", entityId: link.id,
          metadata: {
            consultationId: current.id, ttlMonths: String(questionnaireLinkTtlMonths),
            ...(open ? { replacedLinkId: open.id } : {}), ...(statusChanged ? { statusChange: "INTAKE>QUESTIONNAIRE" } : {}),
          },
        }));
        return { consultation: await toDetail(await viewIn(tx, organizationId, current.id), actor), token: issued.token };
      });
    },

    async recoverLink(principal, consultationId, linkId) {
      const deriveToken = deps.deriveToken;
      if (!deriveToken) return { token: null };
      const organizationId = principal.organizationId;
      return deps.store.transaction(async (tx) => {
        const { current } = await lockEditable(tx, principal, consultationId);
        if (current.status === "INTAKE") return { token: null };
        if (current.status !== "QUESTIONNAIRE") {
          const link = await tx.lockLink(organizationId, current.id, linkId);
          if (!link?.submittedAt) return { token: null };
        }
        const { token, tokenHash } = await deriveToken(organizationId, current.id, linkId);
        const matches = await tx.matchesCurrentLinkToken(organizationId, current.id, linkId, tokenHash);
        return { token: matches ? token : null };
      });
    },

    async revokeLink(principal, consultationId, linkId, body, requestId) {
      parseBody(questionnaireLinkRevokeRequestSchema, body ?? {});
      const organizationId = principal.organizationId;
      return deps.store.transaction(async (tx) => {
        const { actor, current } = await lockEditable(tx, principal, consultationId);
        const link = await tx.lockLink(organizationId, current.id, linkId);
        if (!link) throw notFound("link:not_found");
        // 이미 폐기된 링크(재전송·다른 직원이 먼저 폐기·재발급)는 변경 없이 현재 상태를 돌려줍니다.
        if (link.revokedAt) return { consultation: await toDetail(await viewIn(tx, organizationId, current.id), actor), changed: false };
        if (link.submittedAt) throw new RouteError(409, "INVALID_STATE", { detail: "link:submitted" });
        await tx.revokeLink(link.id, { revokedBy: actor.appUserId, reason: "REVOKED_BY_STAFF" });
        await tx.appendAudit(audit(principal, requestId, {
          action: "QUESTIONNAIRE_LINK_REVOKED", entityType: "QUESTIONNAIRE_LINK", entityId: link.id,
          metadata: { consultationId: current.id, reason: "REVOKED_BY_STAFF" },
        }));
        return { consultation: await toDetail(await viewIn(tx, organizationId, current.id), actor), changed: true };
      });
    },

    async listAssignees(principal) {
      const members = await deps.store.listAssignees(principal.organizationId);
      return consultationAssigneesResponseSchema.parse({ assignees: members.map((member) => ({ id: member.id, displayName: member.displayName })) });
    },
  };
}
