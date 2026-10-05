import { vi } from "vitest";
import {
  formatPatientPhone, looksLikePhone, maskPatientPhone, normalizePatientPhone, patientCreateRequestSchema, patientUpdateRequestSchema,
  type ApiErrorCode, type MeResponse, type PatientConsultation, type PatientDetail, type PatientSummary,
} from "@outfoot/contracts";
import { meResponse, syntheticMe } from "./session";

// 테스트 전용: 환자 API(/patients…)를 메모리에서 흉내 냅니다(합성 데이터). 실제 서버 규칙 전체가 아니라 화면이 다루는 응답 형식·상태 변화·
// 실패 경로를 재현하는 용도입니다. 실제 규칙은 packages/api-core 테스트와 로컬 통합 검사(npm run patients:check-local)에서 확인합니다.

export interface FakePatient {
  id: string;
  name: string;
  /** 정규화한 번호. null이면 저장된 번호 없음, "UNREADABLE"이면 복호화 실패 흉내. */
  phone: string | null | "UNREADABLE";
  sex: PatientDetail["sex"];
  birthYear: number | null;
  ageAtRegistration: number | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  consultations: PatientConsultation[];
}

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

export function installFakePatientApi(options: { patients?: FakePatient[]; me?: MeResponse; pageSize?: number } = {}) {
  const state = {
    patients: options.patients ?? seedFakePatients(),
    me: options.me ?? syntheticMe("PRACTITIONER"),
    requests: [] as RecordedRequest[],
    overrides: [] as Array<{ method: string; pathPrefix: string; override: Override }>,
    /** holdNext로 지정한 요청들. 지정 뒤 처음 맞는 요청 하나를 release() 때까지 붙잡습니다. */
    holds: [] as Array<{ method: string; pathPrefix: string; consumed: boolean; resolve?: () => void }>,
    seq: 0,
    clock: Date.parse("2026-10-05T00:00:00.000Z"),
  };
  const pageSize = options.pageSize ?? 20;
  const find = (id: string) => state.patients.find((item) => item.id === id);
  const phoneDetail = (patient: FakePatient): PatientDetail["phone"] => patient.phone === null ? { status: "NOT_PROVIDED" }
    : patient.phone === "UNREADABLE" ? { status: "UNREADABLE" } : { status: "AVAILABLE", masked: maskPatientPhone(patient.phone), number: formatPatientPhone(patient.phone) };
  const detail = (patient: FakePatient): PatientDetail => ({
    id: patient.id, name: patient.name, phone: phoneDetail(patient), sex: patient.sex, birthYear: patient.birthYear, ageAtRegistration: patient.ageAtRegistration,
    version: patient.version, createdAt: patient.createdAt, updatedAt: patient.updatedAt,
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
    if (method === "POST" && path === "/patients/search") {
      const query = String(body?.query ?? "").trim();
      let mode: "ALL" | "NAME" | "PHONE" = "ALL";
      let list = [...state.patients].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      if (query !== "" && looksLikePhone(query)) {
        const phone = normalizePatientPhone(query);
        if (phone === null) return errorResponse(400, "VALIDATION_ERROR", { fieldErrors: { query: "전화번호는 전체 번호로 검색해 주세요(합성 안내)." } });
        mode = "PHONE";
        list = list.filter((item) => item.phone === phone);
      } else if (query !== "") {
        mode = "NAME";
        list = list.filter((item) => item.name.includes(query));
      }
      const start = typeof body?.cursor === "string" ? Number(body.cursor.replace("idx:", "")) : 0;
      const page = list.slice(start, start + pageSize);
      return dataResponse(200, { mode, patients: page.map(summary), nextCursor: start + pageSize < list.length ? `idx:${start + pageSize}` : null });
    }
    if (method === "POST" && path === "/patients") {
      const parsed = patientCreateRequestSchema.safeParse(body);
      if (!parsed.success) return validation(parsed.error.issues);
      const conflict = duplicates(parsed.data.phone, parsed.data.acknowledgedDuplicateIds);
      if (conflict) return conflict;
      const at = nextTime();
      const patient: FakePatient = {
        id: `00000000-0000-4000-8000-00000000f${String((state.seq += 1)).padStart(3, "0")}`, name: parsed.data.name, phone: parsed.data.phone, sex: parsed.data.sex,
        birthYear: parsed.data.birthYear, ageAtRegistration: parsed.data.ageAtRegistration, version: 1, createdAt: at, updatedAt: at, consultations: [],
      };
      state.patients = [patient, ...state.patients];
      return dataResponse(201, { patient: detail(patient) });
    }
    const match = /^\/patients\/([^/]+)(\/consultations)?$/.exec(path);
    const target = match ? find(match[1]) : undefined;
    if (!match || !target) return errorResponse(404, "NOT_FOUND");
    if (method === "GET" && match[2]) return dataResponse(200, { consultations: target.consultations });
    if (method === "GET") return dataResponse(200, { patient: detail(target) });
    if (method === "PATCH") {
      const parsed = patientUpdateRequestSchema.safeParse(body);
      if (!parsed.success) return validation(parsed.error.issues);
      const input = parsed.data;
      const same = input.name === target.name && input.phone === target.phone && input.sex === target.sex && input.birthYear === target.birthYear && input.ageAtRegistration === target.ageAtRegistration;
      if (same) return dataResponse(200, { patient: detail(target), changed: false });
      if (input.version !== target.version) return errorResponse(409, "VERSION_CONFLICT");
      if (input.phone !== target.phone) {
        const conflict = duplicates(input.phone, input.acknowledgedDuplicateIds, target.id);
        if (conflict) return conflict;
      }
      Object.assign(target, { name: input.name, phone: input.phone, sex: input.sex, birthYear: input.birthYear, ageAtRegistration: input.ageAtRegistration, version: target.version + 1, updatedAt: nextTime() });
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
    patientRequests: () => state.requests.filter((item) => item.path.startsWith("/patients")),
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
