import { vi } from "vitest";
import {
  consultationCreateRequestSchema, consultationUpdateRequestSchema, consultationWorkResponseSchema, formatPatientPhone, looksLikePhone, maskPatientPhone, normalizePatientPhone, normalizePatientPhoneTail,
  patientCreateRequestSchema, patientUpdateRequestSchema, questionnaireLinkIssueRequestSchema,
  type AccountStatus, type ApiErrorCode, type ConsultationDetail, type ConsultationListItem, type MeResponse, type PatientConsultation, type PatientDetail,
  type PatientSummary, type QuestionnaireLinkSummary, type StaffRole,
} from "@outfoot/contracts";
import { meResponse, syntheticMe } from "./session";

// 테스트 전용: 환자 API(/patients…)와 상담 API(/consultations…, T06)를 메모리에서 흉내 냅니다(합성 데이터). 실제 서버 규칙 전체가 아니라
// 화면이 다루는 응답 형식·상태 변화·실패 경로를 재현하는 용도입니다. 실제 규칙은 packages/api-core 테스트와 로컬 통합 검사
// (npm run patients:check-local · npm run consultations:check-local)에서 확인합니다.

export interface FakePatient {
  id: string;
  name: string;
  /** 정규화한 번호. null이면 저장된 번호 없음, "UNREADABLE"이면 복호화 실패 흉내. */
  phone: string | null | "UNREADABLE";
  address?: PatientDetail["address"];
  sex: PatientDetail["sex"];
  birthYear: number | null;
  ageAtRegistration: number | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  /** 회차 요약(수정 가능 여부는 응답 때 요청자로 계산). 상담 API의 상세 값(버전·링크 등)은 consultationExtras에 따로 둡니다. */
  consultations: FakeRound[];
}
export type FakeRound = Omit<PatientConsultation, "canEdit">;
/** 가짜 API 시계의 시작 시각. 화면 시각을 고정하는 테스트는 같은 값을 써서 서버 상태와 화면 판단의 기준을 맞춥니다(날짜 의존 방지). */
export const fakeApiEpoch = Date.parse("2026-10-05T00:00:00.000Z");

export interface FakeLink { id: string; issuedAt: string; expiresAt: string; revokedAt: string | null; revokeReason: QuestionnaireLinkSummary["revokeReason"]; submittedAt: string | null; issuedById: string }
export interface FakeStaff { id: string; displayName: string; role: StaffRole; status: AccountStatus }
export const fakeStaff = (): FakeStaff[] => [
  { id: "00000000-0000-4000-8000-000000000011", displayName: "시술자 김", role: "PRACTITIONER", status: "ACTIVE" },
  { id: "00000000-0000-4000-8000-000000000012", displayName: "시술자 이", role: "PRACTITIONER", status: "ACTIVE" },
  { id: "00000000-0000-4000-8000-000000000013", displayName: "관리자 박", role: "ADMIN", status: "ACTIVE" },
  { id: "00000000-0000-4000-8000-000000000014", displayName: "시술자 최", role: "PRACTITIONER", status: "INACTIVE" },
];

const kim = { id: "00000000-0000-4000-8000-000000000011", displayName: "시술자 김" };
const lee = { id: "00000000-0000-4000-8000-000000000012", displayName: "시술자 이" };
export const seedFakePatients = (): FakePatient[] => [
  {
    id: "00000000-0000-4000-8000-0000000000a1", name: "합성 환자 가", phone: "01000001201", sex: "FEMALE", birthYear: 1984, ageAtRegistration: null, version: 1,
    createdAt: "2026-09-01T01:00:00.000Z", updatedAt: "2026-09-01T01:00:00.000Z",
    consultations: [{ id: "00000000-0000-4000-8000-000000000101", sequence: 1, status: "INTAKE", finalDecision: null, createdAt: "2026-09-23T01:00:00.000Z", practitioner: kim, concernTypes: { patientSelected: [], practitionerConfirmed: [] } }],
  },
  {
    id: "00000000-0000-4000-8000-0000000000a2", name: "합성 환자 나", phone: null, sex: "MALE", birthYear: 1972, ageAtRegistration: null, version: 2,
    createdAt: "2026-08-20T01:00:00.000Z", updatedAt: "2026-08-21T01:00:00.000Z",
    consultations: [
      { id: "00000000-0000-4000-8000-000000000102", sequence: 2, status: "QUESTIONNAIRE", finalDecision: null, createdAt: "2026-09-22T01:00:00.000Z", practitioner: kim, concernTypes: { patientSelected: ["PAIN_INSOLE"], practitionerConfirmed: [] } },
      { id: "00000000-0000-4000-8000-000000000201", sequence: 1, status: "FINALIZED", finalDecision: "ON_HOLD", createdAt: "2026-08-25T01:00:00.000Z", practitioner: kim, concernTypes: { patientSelected: ["NAIL"], practitionerConfirmed: [] } },
    ],
  },
  {
    id: "00000000-0000-4000-8000-0000000000a4", name: "합성 환자 라", phone: "0212345678", sex: null, birthYear: null, ageAtRegistration: 57, version: 1,
    createdAt: "2026-07-17T01:00:00.000Z", updatedAt: "2026-07-17T01:00:00.000Z",
    consultations: [
      { id: "00000000-0000-4000-8000-000000000104", sequence: 3, status: "ANALYSIS_REVIEW", finalDecision: null, createdAt: "2026-09-17T01:00:00.000Z", practitioner: kim, concernTypes: { patientSelected: ["PAIN_INSOLE"], practitionerConfirmed: ["NAIL", "PAIN_INSOLE"] } },
      { id: "00000000-0000-4000-8000-000000000304", sequence: 2, status: "FINALIZED", finalDecision: "REFER_MEDICAL", createdAt: "2026-08-18T01:00:00.000Z", practitioner: lee, concernTypes: { patientSelected: ["PAIN_INSOLE"], practitionerConfirmed: [] } },
      { id: "00000000-0000-4000-8000-000000000404", sequence: 1, status: "FINALIZED", finalDecision: "ON_HOLD", createdAt: "2026-07-19T01:00:00.000Z", practitioner: lee, concernTypes: { patientSelected: ["NAIL"], practitionerConfirmed: [] } },
    ],
  },
];

type Override = { status: number; code?: ApiErrorCode; fieldErrors?: Record<string, string>; network?: boolean; data?: unknown; apply?: () => void };
export interface RecordedRequest { method: string; path: string; url: string; body: unknown; authorization: string | null }

const errorResponse = (status: number, code: ApiErrorCode, extra: Record<string, unknown> = {}) => new Response(JSON.stringify({
  error: { code, message: `합성 ${code}`, requestId: "req-test", ...extra },
}), { status, headers: { "content-type": "application/json" } });
const dataResponse = (status: number, data: unknown) => new Response(JSON.stringify({ data }), { status, headers: { "content-type": "application/json" } });

export function installFakePatientApi(options: { patients?: FakePatient[]; me?: MeResponse; pageSize?: number; staff?: FakeStaff[] } = {}) {
  const state = {
    patients: options.patients ?? seedFakePatients(),
    me: options.me ?? syntheticMe("PRACTITIONER"),
    staff: options.staff ?? fakeStaff(),
    /** 상담 상세 값(회차 ID별). 처음 볼 때 버전 1·링크 없음으로 만듭니다. deletedSequences는 삭제된 회차 번호(다음 회차 계산용). */
    consultationExtras: new Map<string, { version: number; updatedAt: string; links: FakeLink[]; requestKey: string | null; initialPractitionerId: string | null }>(),
    deletedSequences: new Map<string, number[]>(),
    tokens: [] as string[],
    requests: [] as RecordedRequest[],
    overrides: [] as Array<{ method: string; pathPrefix: string; override: Override }>,
    /** holdNext로 지정한 요청들. 지정 뒤 처음 맞는 요청 하나를 release() 때까지 붙잡습니다. */
    holds: [] as Array<{ method: string; pathPrefix: string; consumed: boolean; resolve?: () => void }>,
    seq: 0,
    clock: fakeApiEpoch,
  };
  const pageSize = options.pageSize ?? 20;
  const find = (id: string) => state.patients.find((item) => item.id === id);
  const phoneDetail = (patient: FakePatient): PatientDetail["phone"] => patient.phone === null ? { status: "NOT_PROVIDED" }
    : patient.phone === "UNREADABLE" ? { status: "UNREADABLE" } : { status: "AVAILABLE", masked: maskPatientPhone(patient.phone), number: formatPatientPhone(patient.phone) };
  const detail = (patient: FakePatient): PatientDetail => ({
    id: patient.id, name: patient.name, phone: phoneDetail(patient), sex: patient.sex, birthYear: patient.birthYear, ageAtRegistration: patient.ageAtRegistration,
    version: patient.version, createdAt: patient.createdAt, updatedAt: patient.updatedAt,
    ...(patient.address ? { address: patient.address } : {}),
  });
  const summary = (patient: FakePatient): PatientSummary => {
    const phone = phoneDetail(patient);
    const latest = [...patient.consultations].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    return {
      id: patient.id, name: patient.name, phone: phone.status === "AVAILABLE" ? { status: "AVAILABLE", masked: phone.masked } : phone, sex: patient.sex,
      birthYear: patient.birthYear, ageAtRegistration: patient.ageAtRegistration, createdAt: patient.createdAt,
      lastConsultationAt: latest?.createdAt ?? null, consultationCount: patient.consultations.length, lastPractitionerName: latest?.practitioner.displayName ?? null,
    };
  };
  const validation = (issues: Array<{ path: PropertyKey[] }>) => {
    const fieldErrors: Record<string, string> = {};
    for (const issue of issues) fieldErrors[String(issue.path[0] ?? "_body")] = "합성 항목 안내";
    return errorResponse(400, "VALIDATION_ERROR", { fieldErrors });
  };
  // 서버와 같은 판정: 후보는 최대 50명만 보여 주고 전체 수를 함께 알리며, 전체가 50명을 넘거나 미확인 후보가 있으면 저장하지 않음
  const duplicates = (phone: string, acknowledged: string[], excludeId?: string) => {
    const candidates = state.patients.filter((item) => item.phone === phone && item.id !== excludeId);
    if (candidates.length === 0) return null;
    if (candidates.length <= 50 && candidates.every((item) => acknowledged.includes(item.id))) return null;
    return errorResponse(409, "PATIENT_DUPLICATE_CANDIDATES", { duplicateCandidates: candidates.slice(0, 50).map(summary), duplicateCandidateTotal: candidates.length });
  };
  const nextTime = () => new Date((state.clock += 60_000)).toISOString();

  // ---- 상담(T06) 흉내: 서버와 같은 판정(담당자·관리자만 수정, 관리자만 담당자 변경, 회차 = 삭제 포함 최대 + 1, 같은 요청 키는 처음 상담 반환,
  //      열린 링크가 화면이 본 것과 다르면 409, 접수 → 사전질문은 첫 링크 발급 때만). 기관 경계는 하나의 기관만 두어 흉내 내지 않습니다.
  const staffOf = (id: string) => state.staff.find((item) => item.id === id);
  const canEdit = (practitionerId: string) => state.me.user.role === "ADMIN" || state.me.user.id === practitionerId;
  const nextSequenceOf = (patient: FakePatient) => Math.max(0, ...patient.consultations.map((round) => round.sequence), ...(state.deletedSequences.get(patient.id) ?? [])) + 1;
  const locate = (consultationId: string) => {
    for (const patient of state.patients) {
      const round = patient.consultations.find((item) => item.id === consultationId);
      if (round) {
        if (!state.consultationExtras.has(round.id)) state.consultationExtras.set(round.id, { version: 1, updatedAt: round.createdAt, links: [], requestKey: null, initialPractitionerId: null });
        return { patient, round, extra: state.consultationExtras.get(round.id)! };
      }
    }
    return null;
  };
  const linkState = (link: FakeLink): QuestionnaireLinkSummary["state"] => link.submittedAt ? "SUBMITTED" : link.revokedAt ? "REVOKED" : Date.parse(link.expiresAt) <= state.clock ? "EXPIRED" : "ACTIVE";
  const linkSummary = (link: FakeLink): QuestionnaireLinkSummary => ({
    id: link.id, state: linkState(link), issuedAt: link.issuedAt, expiresAt: link.expiresAt, revokedAt: link.revokedAt, revokeReason: link.revokeReason,
    submittedAt: link.submittedAt, issuedBy: { id: link.issuedById, displayName: staffOf(link.issuedById)?.displayName ?? "합성 직원" },
  });
  const latestLink = (extra: { links: FakeLink[] }) => extra.links.at(-1) ?? null;
  const patientPhone = (patient: FakePatient): PatientSummary["phone"] => {
    const phone = phoneDetail(patient);
    return phone.status === "AVAILABLE" ? { status: "AVAILABLE", masked: phone.masked } : phone;
  };
  const practitionerOf = (id: string) => {
    const staff = staffOf(id);
    return { id, displayName: staff?.displayName ?? "합성 담당자", role: staff?.role ?? "PRACTITIONER", status: staff?.status ?? "ACTIVE" };
  };
  const consultationDetail = (found: NonNullable<ReturnType<typeof locate>>): ConsultationDetail => {
    const { patient, round, extra } = found;
    const link = latestLink(extra);
    const editable = canEdit(round.practitioner.id);
    return {
      id: round.id, sequence: round.sequence, status: round.status, finalDecision: round.finalDecision, version: extra.version, createdAt: round.createdAt, updatedAt: extra.updatedAt,
      patient: { id: patient.id, name: patient.name, phone: patientPhone(patient) }, practitioner: practitionerOf(round.practitioner.id), concernTypes: round.concernTypes,
      questionnaireLink: link ? linkSummary(link) : null,
      permissions: {
        canEdit: editable, canManageLink: editable && (round.status === "INTAKE" || round.status === "QUESTIONNAIRE") && (!link || linkState(link) !== "SUBMITTED"),
        canReassign: state.me.user.role === "ADMIN" && round.status !== "FINALIZED",
      },
    };
  };
  const listItem = (found: NonNullable<ReturnType<typeof locate>>): ConsultationListItem => {
    const detailValue = consultationDetail(found);
    return {
      id: detailValue.id, sequence: detailValue.sequence, status: detailValue.status, finalDecision: detailValue.finalDecision, createdAt: detailValue.createdAt,
      updatedAt: detailValue.updatedAt, patient: detailValue.patient, practitioner: detailValue.practitioner, concernTypes: detailValue.concernTypes,
      questionnaireLink: detailValue.questionnaireLink ? { state: detailValue.questionnaireLink.state, expiresAt: detailValue.questionnaireLink.expiresAt } : null,
      canEdit: detailValue.permissions.canEdit,
      safetyFlagCount: found.round.safetyFlagCount, unreviewedSafetyFlagCount: found.round.unreviewedSafetyFlagCount,
    };
  };
  const syntheticToken = () => {
    const token = `SyntheticToken${String((state.seq += 1)).padStart(29, "0")}`;
    state.tokens.push(token);
    return token;
  };
  const newId = (prefix: string) => `00000000-0000-4000-8000-${prefix}${String((state.seq += 1)).padStart(12 - prefix.length, "0")}`;

  function respondConsultation(method: string, path: string, body: Record<string, unknown> | null): Response | null {
    if (method === "GET" && path === "/consultation-assignees") {
      return dataResponse(200, { assignees: state.staff.filter((item) => item.role === "PRACTITIONER" && item.status === "ACTIVE").map(({ id, displayName }) => ({ id, displayName })) });
    }
    if (method === "POST" && path === "/consultations/search") {
      const query = String(body?.query ?? "").trim();
      const tail = body?.queryMode === "NAME" ? null : normalizePatientPhoneTail(query);
      let mode: "ALL" | "NAME" | "PHONE" = "ALL";
      let patients = state.patients;
      if (tail !== null) {
        mode = "PHONE";
        patients = patients.filter((item) => item.phone?.endsWith(tail));
      } else if (query !== "" && body?.queryMode !== "NAME" && looksLikePhone(query)) {
        const phone = normalizePatientPhone(query);
        if (phone === null) return errorResponse(400, "VALIDATION_ERROR", { fieldErrors: { query: "전화번호 전체 또는 뒤 네 자리를 입력해 주세요." } });
        mode = "PHONE";
        patients = patients.filter((item) => item.phone === phone);
      } else if (query !== "") {
        mode = "NAME";
        patients = patients.filter((item) => item.name.includes(query));
      }
      const status = typeof body?.status === "string" ? body.status : "ALL";
      const assignee = typeof body?.assignee === "string" ? body.assignee : "ALL";
      const concernType = body?.concernType ?? "ALL";
      const safety = body?.safety ?? "ALL";
      const all = patients.flatMap((patient) => patient.consultations.map((round) => locate(round.id)!))
        .filter(({ round }) => status === "ALL" || (status === "OPEN" ? round.status !== "FINALIZED"
          : status === "CLOSED" ? round.status === "FINALIZED"
          : status === "ANALYSIS" ? round.status === "ANALYSIS_REVIEW" || round.status === "FINALIZED"
          : round.status === status))
        .filter(({ round }) => assignee === "ALL" || round.practitioner.id === (assignee === "MINE" ? state.me.user.id : assignee))
        .filter(({ round }) => concernType === "ALL" || [...round.concernTypes.patientSelected, ...round.concernTypes.practitionerConfirmed].includes(concernType as "NAIL" | "PAIN_INSOLE"))
        .filter(({ round }) => {
          const count = round.safetyFlagCount, remaining = round.unreviewedSafetyFlagCount;
          return safety === "ALL" || (safety === "UNAVAILABLE" ? count == null : safety === "NONE" ? count === 0 : safety === "UNREVIEWED" ? remaining != null && remaining > 0 : count != null && count > 0 && remaining === 0);
        })
        .sort((a, b) => b.round.createdAt.localeCompare(a.round.createdAt));
      const start = typeof body?.cursor === "string" ? Number(body.cursor.replace("idx:", "")) : 0;
      const page = all.slice(start, start + pageSize);
      return dataResponse(200, { mode, consultations: page.map(listItem), nextCursor: start + pageSize < all.length ? `idx:${start + pageSize}` : null });
    }
    const create = /^\/patients\/([^/]+)\/consultations$/.exec(path);
    if (method === "POST" && create) {
      const patient = find(create[1]);
      if (!patient) return errorResponse(404, "NOT_FOUND");
      const parsed = consultationCreateRequestSchema.safeParse(body);
      if (!parsed.success) return validation(parsed.error.issues);
      const role = state.me.user.role;
      if (role === "PRACTITIONER" && parsed.data.practitionerId && parsed.data.practitionerId !== state.me.user.id) return errorResponse(403, "FORBIDDEN");
      if (role === "ADMIN" && !parsed.data.practitionerId) return errorResponse(400, "VALIDATION_ERROR", { fieldErrors: { practitionerId: "담당 시술자를 선택해 주세요(합성 안내)." } });
      const practitionerId = parsed.data.practitionerId ?? state.me.user.id;
      const existing = [...state.consultationExtras.entries()].find(([, extra]) => extra.requestKey === parsed.data.requestKey);
      if (existing) {
        // 실제 서버와 같이 최초 접수 정보(환자·최초 담당자·회차)로 같은 요청인지 봅니다(현재 담당자는 바뀔 수 있음). 지운 상담의 키도 거부합니다.
        const found = locate(existing[0]);
        if (!found || found.patient.id !== patient.id || existing[1].initialPractitionerId !== practitionerId || found.round.sequence !== parsed.data.expectedSequence) {
          return errorResponse(409, "REQUEST_KEY_REUSED");
        }
        return dataResponse(200, { consultation: consultationDetail(found), created: false });
      }
      const assignee = staffOf(practitionerId);
      if (!assignee || assignee.role !== "PRACTITIONER" || assignee.status !== "ACTIVE") {
        return errorResponse(400, "VALIDATION_ERROR", { fieldErrors: { practitionerId: "사용 중인 시술자만 지정할 수 있습니다(합성 안내)." } });
      }
      const sequence = nextSequenceOf(patient);
      if (parsed.data.expectedSequence !== sequence) return errorResponse(409, "SEQUENCE_CONFLICT");
      const at = nextTime();
      const round: FakeRound = {
        id: newId("c"), sequence, status: "INTAKE", finalDecision: null, createdAt: at, practitioner: { id: practitionerId, displayName: assignee.displayName },
        concernTypes: { patientSelected: [], practitionerConfirmed: [] },
      };
      patient.consultations = [round, ...patient.consultations];
      state.consultationExtras.set(round.id, { version: 1, updatedAt: at, links: [], requestKey: parsed.data.requestKey, initialPractitionerId: practitionerId });
      return dataResponse(201, { consultation: consultationDetail(locate(round.id)!), created: true });
    }
    // 작업 공간 공통 조회는 기존 접수·링크용 합성 자료를 쓰고 새 쓰기를 만들지 않습니다.
    const workspaceMatch = /^\/consultations\/([^/]+)\/(work|steps)$/.exec(path);
    if (workspaceMatch && method === "GET") {
      const found = locate(workspaceMatch[1]);
      if (!found) return errorResponse(404, "NOT_FOUND");
      if (workspaceMatch[2] === "steps") return dataResponse(200, { capture: null, footprint: null, ai: null, result: null });
      return dataResponse(200, consultationWorkResponseSchema.parse({ consultation: consultationDetail(found), submission: null, visit: null, permissions: { canSave: false }, safetyFlags: [] }));
    }
    const consultationMatch = /^\/consultations\/([^/]+)(?:\/questionnaire-links(?:\/([^/]+)\/revoke)?)?$/.exec(path);
    if (!consultationMatch || path === "/consultations/search") return null;
    const found = locate(consultationMatch[1]);
    if (!found) return errorResponse(404, "NOT_FOUND");
    const isLinks = path.includes("/questionnaire-links");
    if (method === "GET" && !isLinks) return dataResponse(200, { consultation: consultationDetail(found) });
    if (method === "PATCH" && !isLinks) {
      if (state.me.user.role !== "ADMIN") return errorResponse(403, "FORBIDDEN");
      const parsed = consultationUpdateRequestSchema.safeParse(body);
      if (!parsed.success) return validation(parsed.error.issues);
      if (found.round.practitioner.id === parsed.data.practitionerId) return dataResponse(200, { consultation: consultationDetail(found), changed: false });
      if (found.round.status === "FINALIZED") return errorResponse(409, "INVALID_STATE");
      if (parsed.data.version !== found.extra.version) return errorResponse(409, "VERSION_CONFLICT");
      const assignee = staffOf(parsed.data.practitionerId);
      if (!assignee || assignee.role !== "PRACTITIONER" || assignee.status !== "ACTIVE") {
        return errorResponse(400, "VALIDATION_ERROR", { fieldErrors: { practitionerId: "사용 중인 시술자만 지정할 수 있습니다(합성 안내)." } });
      }
      found.round.practitioner = { id: assignee.id, displayName: assignee.displayName };
      Object.assign(found.extra, { version: found.extra.version + 1, updatedAt: nextTime() });
      return dataResponse(200, { consultation: consultationDetail(found), changed: true });
    }
    if (method === "POST" && isLinks) {
      if (!canEdit(found.round.practitioner.id)) return errorResponse(403, "FORBIDDEN");
      const open = found.extra.links.find((link) => !link.revokedAt && !link.submittedAt) ?? null;
      const revokeId = consultationMatch[2];
      if (revokeId) {
        const link = found.extra.links.find((item) => item.id === revokeId);
        if (!link) return errorResponse(404, "NOT_FOUND");
        if (link.revokedAt) return dataResponse(200, { consultation: consultationDetail(found), changed: false });
        if (link.submittedAt) return errorResponse(409, "INVALID_STATE");
        Object.assign(link, { revokedAt: nextTime(), revokeReason: "REVOKED_BY_STAFF" });
        return dataResponse(200, { consultation: consultationDetail(found), changed: true });
      }
      const parsed = questionnaireLinkIssueRequestSchema.safeParse(body);
      if (!parsed.success) return validation(parsed.error.issues);
      if (!(found.round.status === "INTAKE" || found.round.status === "QUESTIONNAIRE") || found.extra.links.some((link) => link.submittedAt)) return errorResponse(409, "INVALID_STATE");
      if ((open?.id ?? null) !== parsed.data.expectedOpenLinkId) return errorResponse(409, "VERSION_CONFLICT");
      if (open) Object.assign(open, { revokedAt: nextTime(), revokeReason: "REISSUED" });
      const at = nextTime();
      found.extra.links.push({ id: newId("d"), issuedAt: at, expiresAt: new Date(Date.parse(at) + 72 * 3600_000).toISOString(), revokedAt: null, revokeReason: null, submittedAt: null, issuedById: state.me.user.id });
      if (found.round.status === "INTAKE") {
        found.round.status = "QUESTIONNAIRE";
        Object.assign(found.extra, { version: found.extra.version + 1, updatedAt: at });
      }
      return dataResponse(201, { consultation: consultationDetail(found), token: syntheticToken() });
    }
    return errorResponse(405, "METHOD_NOT_ALLOWED");
  }

  async function respond(method: string, path: string, body: Record<string, unknown> | null): Promise<Response> {
    if (path === "/me") return meResponse(state.me);
    const overrideIndex = state.overrides.findIndex((item) => item.method === method && path.startsWith(item.pathPrefix));
    if (overrideIndex !== -1) {
      const [{ override }] = state.overrides.splice(overrideIndex, 1);
      // apply가 있으면 서버 쪽 변경을 먼저 반영한 뒤 응답을 잃습니다(반영 후 응답 유실 흉내).
      override.apply?.();
      if (override.network) throw new TypeError("synthetic network failure");
      if (override.data !== undefined) return dataResponse(override.status, override.data);
      return errorResponse(override.status, override.code ?? "INTERNAL_ERROR", override.fieldErrors ? { fieldErrors: override.fieldErrors } : {});
    }
    const consultationResponse = respondConsultation(method, path, body);
    if (consultationResponse) return consultationResponse;
    if (method === "POST" && path === "/patients/search") {
      const query = String(body?.query ?? "").trim();
      let mode: "ALL" | "NAME" | "PHONE" = "ALL";
      let list = [...state.patients].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const tail = normalizePatientPhoneTail(query);
      if (tail !== null) {
        mode = "PHONE";
        list = list.filter((item) => item.phone?.endsWith(tail));
      } else if (query !== "" && looksLikePhone(query)) {
        const phone = normalizePatientPhone(query);
        if (phone === null) return errorResponse(400, "VALIDATION_ERROR", { fieldErrors: { query: "전화번호 전체 또는 뒤 네 자리를 입력해 주세요." } });
        mode = "PHONE";
        list = list.filter((item) => item.phone === phone);
      } else if (query !== "") {
        mode = "NAME";
        list = list.filter((item) => item.name.includes(query));
      }
      const start = typeof body?.cursor === "string" ? Number(body.cursor.replace("idx:", "")) : 0;
      const limit = typeof body?.limit === "number" ? body.limit : pageSize;
      const page = list.slice(start, start + limit);
      return dataResponse(200, { mode, patients: page.map(patient => ({ ...summary(patient), residence: patient.address?.residence })), nextCursor: start + limit < list.length ? `idx:${start + limit}` : null });
    }
    if (method === "POST" && path === "/patients") {
      const parsed = patientCreateRequestSchema.safeParse(body);
      if (!parsed.success) return validation(parsed.error.issues);
      const conflict = duplicates(parsed.data.phone, parsed.data.acknowledgedDuplicateIds);
      if (conflict) return conflict;
      const at = nextTime();
      const patient: FakePatient = {
        id: `00000000-0000-4000-8000-00000000f${String((state.seq += 1)).padStart(3, "0")}`, name: parsed.data.name, phone: parsed.data.phone, sex: parsed.data.sex,
        address: parsed.data.address, birthYear: parsed.data.birthYear, ageAtRegistration: parsed.data.ageAtRegistration, version: 1, createdAt: at, updatedAt: at, consultations: [],
      };
      state.patients = [patient, ...state.patients];
      return dataResponse(201, { patient: detail(patient) });
    }
    const match = /^\/patients\/([^/]+)(\/consultations)?$/.exec(path);
    const target = match ? find(match[1]) : undefined;
    if (!match || !target) return errorResponse(404, "NOT_FOUND");
    if (method === "GET" && match[2]) {
      return dataResponse(200, { consultations: target.consultations.map((round) => ({ ...round, canEdit: canEdit(round.practitioner.id) })), nextSequence: nextSequenceOf(target) });
    }
    if (method === "GET") return dataResponse(200, { patient: detail(target) });
    if (method === "PATCH") {
      const parsed = patientUpdateRequestSchema.safeParse(body);
      if (!parsed.success) return validation(parsed.error.issues);
      const input = parsed.data;
      const same = (input.address === undefined || JSON.stringify(input.address) === JSON.stringify(target.address ?? null))
        && input.name === target.name && input.phone === target.phone && input.sex === target.sex && input.birthYear === target.birthYear && input.ageAtRegistration === target.ageAtRegistration;
      if (same) return dataResponse(200, { patient: detail(target), changed: false });
      if (input.version !== target.version) return errorResponse(409, "VERSION_CONFLICT");
      if (input.phone !== target.phone) {
        const conflict = duplicates(input.phone, input.acknowledgedDuplicateIds, target.id);
        if (conflict) return conflict;
      }
      Object.assign(target, { name: input.name, phone: input.phone, sex: input.sex, birthYear: input.birthYear, ageAtRegistration: input.ageAtRegistration, version: target.version + 1, updatedAt: nextTime() });
      if (input.address !== undefined) target.address = input.address ?? undefined;
      return dataResponse(200, { patient: detail(target), changed: true });
    }
    return errorResponse(405, "METHOD_NOT_ALLOWED");
  }

  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const path = url.pathname.replace(/^.*\/api\/v1/, "");
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) as Record<string, unknown> : null;
    const headers = new Headers(init?.headers);
    state.requests.push({ method, path, url: url.toString(), body, authorization: headers.get("authorization") });
    // holdNext로 지정한 요청을 release() 때까지 붙잡습니다(늦게 도착한 응답 흉내). 여러 개를 따로 풀 수 있어 응답 순서를 정할 수 있습니다.
    const spec = state.holds.find((item) => !item.consumed && item.method === method && path.startsWith(item.pathPrefix));
    if (spec) {
      spec.consumed = true;
      await new Promise<void>((resolve) => { spec.resolve = resolve; });
    }
    return respond(method, path, body);
  });
  vi.stubGlobal("fetch", fetcher);
  return {
    state,
    fetcher,
    patientRequests: () => state.requests.filter((item) => item.path.startsWith("/patients") && !(item.method === "POST" && /\/consultations$/.test(item.path))),
    consultationRequests: () => state.requests.filter((item) => item.path.startsWith("/consultation") || (item.method === "POST" && /^\/patients\/[^/]+\/consultations$/.test(item.path))),
    /** 서버 시계를 앞으로 돌립니다(링크 만료 흉내). */
    advanceClock: (ms: number) => { state.clock += ms; },
    failNext: (method: string, pathPrefix: string, override: Override) => { state.overrides.push({ method, pathPrefix, override }); },
    holdNext: (method: string, pathPrefix: string) => { state.holds.push({ method, pathPrefix, consumed: false }); },
    /** 붙잡힌 요청을 풉니다. 방식·경로를 주면 그 요청만, 없으면 붙잡힌 요청 모두. */
    release: (method?: string, pathPrefix?: string) => {
      const matches = state.holds.filter((item) => item.consumed && item.resolve && (method === undefined || (item.method === method && item.pathPrefix === pathPrefix)));
      state.holds = state.holds.filter((item) => !matches.includes(item));
      matches.forEach((item) => item.resolve!());
    },
    /** 지정한 요청이 실제로 도착해 붙잡혔는지 */
    isHeld: (method: string, pathPrefix: string) => state.holds.some((item) => item.consumed && item.method === method && item.pathPrefix === pathPrefix),
    find,
  };
}
