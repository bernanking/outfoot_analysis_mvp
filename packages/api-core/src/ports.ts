// 플랫폼 연동 경계(타입만 있음). 업무 규칙은 이 타입에만 의존하고 Supabase SDK·Deno·Node 전용 API를 직접 쓰지 않습니다.
// 구현체는 실행환경 진입점(현재 supabase/functions/*)에 두고, 해당 기능 작업 때 필요한 것만 만듭니다.
// AWS 이전 시 같은 타입으로 RDS·S3·Node 구현을 붙입니다(docs/19_PLATFORM_MIGRATION.md).
import type {
  AccountStatus, ConsultationSubmission, VisitPayload, VisitRecord, ConcernType, ConsultationProgressStage, ConsultationStatus, ConsultationStatusFilter, FinalDecision, PatientAddress, PatientSex, QuestionnaireLinkRevokeReason, StaffRole, WorkQueueKey,
} from "@outfoot/contracts";

/**
 * 요청한 직원. 인증 사용자 ID(authUserId, 예: Supabase auth.users.id)와 업무 사용자 ID(appUserId)를 분리합니다.
 * 역할·기관·활성 상태는 JWT 클레임이 아니라 요청마다 업무 DB의 현재 값으로 채웁니다(T03).
 */
export interface StaffPrincipal {
  authUserId: string;
  appUserId: string;
  organizationId: string;
  organizationName: string;
  role: StaffRole;
  loginId: string;
  displayName: string;
  passwordChangeRequired: boolean;
}

/** 직원 인증 실패. code는 응답 오류코드, reason은 로그용 내부 분류입니다(토큰 원문·사용자 정보 없음). */
export type StaffAuthFailure =
  | { ok: false; code: "AUTH_INVALID"; reason: "MISSING_TOKEN" | "MALFORMED_HEADER" | "INVALID_TOKEN" | "UNMAPPED"; detail?: string }
  | { ok: false; code: "ACCOUNT_DISABLED"; reason: "USER_INACTIVE" | "USER_PENDING" | "ORGANIZATION_INACTIVE" };

export type StaffAuthResult = { ok: true; principal: StaffPrincipal } | StaffAuthFailure;

/**
 * 직원 인증. 공개 질문지 토큰은 다루지 않습니다(별도 경로, T07).
 * 토큰 검증 키 조회·DB 조회 자체가 실패하면(인증 서버·DB 장애) 실패 결과가 아니라 예외를 던집니다. 이때 처리기는 500으로 답하고 로그아웃시키지 않습니다.
 */
export interface StaffAuthenticator {
  authenticate(request: Request): Promise<StaffAuthResult>;
}

/** 접근 토큰 서명·만료·발급자·대상 검증. 성공하면 인증 사용자 ID만 돌려주며 역할 클레임은 쓰지 않습니다. */
export type AccessTokenVerification = { ok: true; authUserId: string } | { ok: false; detail: string };

export interface AccessTokenVerifier {
  verify(token: string): Promise<AccessTokenVerification>;
}

/** 업무 DB의 직원·기관 현재 값. 진입점의 DB 구현이 채웁니다. */
export interface StaffRecord {
  appUserId: string;
  authUserId: string;
  organizationId: string;
  organizationName: string;
  organizationStatus: "ACTIVE" | "INACTIVE";
  loginId: string;
  displayName: string;
  role: StaffRole;
  /** PENDING은 생성이 끝나지 않은 예약입니다(로그인 불가, ACCOUNT_DISABLED). */
  status: AccountStatus;
  passwordChangeRequired: boolean;
}

/** 인증 사용자 ID로 업무 사용자를 찾습니다. 없으면 null입니다. */
export interface StaffDirectory {
  findByAuthUserId(authUserId: string): Promise<StaffRecord | null>;
}

/** 계정관리(T03 후속)에서 다루는 업무 사용자 현재 값. authUserId는 서버 안에서만 쓰고 응답에 담지 않습니다. */
export interface AccountRecord {
  id: string;
  organizationId: string;
  authUserId: string | null;
  loginId: string;
  displayName: string;
  role: StaffRole;
  status: AccountStatus;
  passwordChangeRequired: boolean;
  authSyncRequired: boolean;
  version: number;
  createdAt: string;
}

export type AuditAction =
  | "USER_CREATED" | "USER_DEACTIVATED" | "USER_REACTIVATED" | "USER_ROLE_CHANGED" | "USER_PASSWORD_RESET" | "USER_PROVISIONING_CANCELLED" | "USER_PASSWORD_CHANGED"
  | "PATIENT_CREATED" | "PATIENT_UPDATED"
  | "VISIT_SAVED" | "CONSULTATION_CREATED" | "CONSULTATION_REASSIGNED" | "QUESTIONNAIRE_LINK_ISSUED" | "QUESTIONNAIRE_LINK_REVOKED";

/**
 * 감사 기록 한 건. metadata는 바뀐 값의 요약(환자는 바뀐 항목 이름만, 상담·링크는 ID·회차·상태·사유)을 담고
 * 비밀번호·토큰·토큰 해시·링크 주소·키·이름·전화번호 값을 담지 않습니다.
 */
export interface AuditEntry {
  organizationId: string;
  actorUserId: string;
  action: AuditAction;
  entityType: "APP_USER" | "PATIENT" | "CONSULTATION" | "QUESTIONNAIRE_LINK";
  entityId: string;
  metadata: Record<string, string | boolean>;
  requestId: string;
}

/**
 * 계정관리 DB 트랜잭션 안에서 쓰는 연산. 구현(진입점의 Postgres 어댑터)은 모든 쿼리를 서버 전용 역할로 한 트랜잭션에서 실행합니다.
 * 판단(권한·자기 자신·마지막 관리자·버전)은 이 패키지가 하고, 구현은 쿼리만 합니다.
 */
export interface AccountTransaction {
  /**
   * 기관 안의 지정한 행(요청자·대상)을 ID 순서로 잠그고(select ... for update) 현재 값을 돌려줍니다. 다른 기관 행은 돌려주지 않습니다.
   * 한 문장에서 ID 순서로 잠그므로 서로를 대상으로 한 동시 요청(관리자 A↔B)도 차례로 처리됩니다.
   */
  lockAccounts(organizationId: string, ids: readonly string[]): Promise<AccountRecord[]>;
  organizationStatus(organizationId: string): Promise<"ACTIVE" | "INACTIVE" | null>;
  /** PENDING 예약 행을 추가합니다. 같은 로그인 아이디가 이미 있으면(다른 기관 포함) 추가하지 않고 null입니다. */
  insertPending(input: { organizationId: string; authUserId: string; loginId: string; displayName: string; role: StaffRole }): Promise<AccountRecord | null>;
  /** 로그인 아이디로 찾습니다(기관 무관, 중복 원인 판단용). */
  findByLoginId(loginId: string): Promise<AccountRecord | null>;
  /** 잠근 행을 바꿉니다. bumpVersion이면 version을 1 올립니다. */
  update(id: string, changes: Partial<Pick<AccountRecord, "role" | "status" | "passwordChangeRequired" | "authSyncRequired">>, options: { bumpVersion: boolean }): Promise<AccountRecord>;
  /** PENDING 예약 행만 지웁니다. 지웠으면 true입니다. */
  deletePending(id: string): Promise<boolean>;
  appendAudit(entry: AuditEntry): Promise<void>;
}

export interface AccountStore {
  listByOrganization(organizationId: string): Promise<AccountRecord[]>;
  /** work가 끝나면 커밋하고, 예외를 던지면 되돌립니다. 인증 서버 호출을 work 안에서 하면 그동안 잠금이 유지됩니다. */
  transaction<T>(work: (tx: AccountTransaction) => Promise<T>): Promise<T>;
}

/** 인증 서버(Supabase Auth Admin API 등)의 사용자 현재 값. 확인에 필요한 값만 담습니다. */
export interface AuthAdminUser {
  id: string;
  email: string | null;
  appMetadata: Record<string, unknown>;
}

/**
 * 인증 서버 관리 연산. 결과가 분명한 경우만 값으로 돌려주고, 그 밖의 실패(연결·시간 초과·5xx·예상 밖 응답)는
 * AuthAdminUnavailable을 던집니다(결과 불명: 반영됐을 수도 있음). 예외 메시지에 응답 본문·이메일·비밀번호를 넣지 않습니다.
 */
export interface AuthAdmin {
  /**
   * 지정한 ID로 이메일 확인된 사용자를 만듭니다(메일 발송 없음). 같은 이메일의 사용자가 이미 있으면 EMAIL_EXISTS이며,
   * 그 사용자가 같은 지정 ID일 수도 있습니다(Supabase Auth는 이메일을 ID보다 먼저 검사). 호출자는 ID로 다시 조회해 판단합니다.
   */
  createUser(input: { id: string; email: string; password: string; appMetadata: Record<string, string> }): Promise<{ ok: true } | { ok: false; reason: "EMAIL_EXISTS" }>;
  getUser(id: string): Promise<AuthAdminUser | null>;
  /** 비밀번호 설정 또는 로그인 차단(banned=true: 장기 ban, false: 해제). */
  updateUser(id: string, changes: { password?: string; banned?: boolean }): Promise<"UPDATED" | "NOT_FOUND">;
  deleteUser(id: string): Promise<"DELETED" | "NOT_FOUND">;
}

/** 환자 행의 현재 값(T05). 전화번호는 암호문·조회 해시만 담고, 평문은 PatientPhoneProtector로 서버 안에서만 다룹니다. */
export interface PatientRecord {
  id: string;
  organizationId: string;
  name: string;
  phoneEncrypted: Uint8Array | null;
  phoneLookupHash: string | null;
  addressEncrypted?: Uint8Array | null;
  sex: PatientSex | null;
  birthYear: number | null;
  ageAtRegistration: number | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

/** 목록·후보 행. cursorKey는 등록 시각(마이크로초까지)의 문자열로, 다음 페이지 기준에만 씁니다. */
export interface PatientListRow extends PatientRecord {
  cursorKey: string;
  lastConsultationAt: string | null;
  consultationCount: number;
  lastPractitionerName: string | null;
}

/** 환자 검색 조건. 기관은 요청자의 업무 DB 기관이며 이름(부분 일치) 또는 전화번호 조회 해시(완전 일치) 중 하나만 씁니다. */
export interface PatientSearchFilter {
  organizationId: string;
  name?: string;
  phoneLookupHash?: string;
  /** 이 기준(등록 시각, ID)보다 뒤(오래된 쪽)의 행만. */
  after?: { createdAt: string; id: string };
  limit: number;
}

export interface PatientConsultationRecord {
  safetyFlagCount?: number | null;
  unreviewedSafetyFlagCount?: number | null;
  id: string;
  sequence: number;
  status: ConsultationStatus;
  finalDecision: FinalDecision | null;
  createdAt: string;
  practitionerId: string;
  practitionerName: string;
  patientSelected: ConcernType[];
  practitionerConfirmed: ConcernType[];
}

export type PatientChanges = Partial<Pick<PatientRecord, "name" | "phoneEncrypted" | "phoneLookupHash" | "addressEncrypted" | "sex" | "birthYear" | "ageAtRegistration">>;

/** 환자 쓰기 트랜잭션 안의 연산. 구현은 모든 쿼리를 서버 전용 역할로 한 트랜잭션에서 실행하고, 판단(권한·중복·버전)은 이 패키지가 합니다. */
export interface PatientTransaction {
  /** 요청자 행을 공유 잠금(select ... for share)으로 읽어 현재 상태와 기관 상태를 돌려줍니다. 다른 기관이면 null. 사용 중지와 쓰기가 엇갈리지 않게 합니다. */
  actorState(organizationId: string, appUserId: string): Promise<{ userStatus: AccountStatus; organizationStatus: "ACTIVE" | "INACTIVE" } | null>;
  /** 같은 기관·같은 전화번호(조회 해시)의 등록·변경을 차례로 처리하는 트랜잭션 잠금. */
  lockPhone(organizationId: string, phoneLookupHash: string): Promise<void>;
  /**
   * 같은 기관에서 같은 조회 해시를 가진 삭제되지 않은 환자(excludeId 제외). candidates는 최근 등록순 limit명까지, total은 후보 전체 수입니다.
   * 저장 허용 판정은 total로 하고(보여 준 후보 수가 아님), total이 limit 이하일 때만 candidates가 후보 전체입니다.
   */
  findByPhone(organizationId: string, phoneLookupHash: string, options: { excludeId?: string; limit: number }): Promise<{ candidates: PatientListRow[]; total: number }>;
  /** 삭제되지 않은 환자 행을 잠그고(select ... for update) 현재 값을 돌려줍니다. 다른 기관·없음·삭제면 null. */
  lockPatient(organizationId: string, id: string): Promise<PatientRecord | null>;
  insert(input: Omit<PatientRecord, "version" | "createdAt" | "updatedAt">): Promise<PatientRecord>;
  /** 잠근 행을 바꾸고 version을 1 올립니다. expectedVersion과 다르면 바꾸지 않고 null. */
  update(id: string, changes: PatientChanges, expectedVersion: number): Promise<PatientRecord | null>;
  appendAudit(entry: AuditEntry): Promise<void>;
}

export interface PatientStore {
  supportsAddress?: boolean;
  supportsAddressUpdate?: boolean;
  search(filter: PatientSearchFilter): Promise<PatientListRow[]>;
  /** 삭제되지 않은 환자. 다른 기관·없음·삭제면 null. */
  get(organizationId: string, id: string): Promise<PatientRecord | null>;
  /**
   * 환자의 삭제되지 않은 상담 회차(회차 내림차순)와 다음 회차 번호(삭제된 회차를 포함한 최대 회차 + 1, T06 P37).
   * 환자가 없으면(다른 기관·삭제 포함) null.
   */
  listConsultations(organizationId: string, patientId: string): Promise<{ rows: PatientConsultationRecord[]; nextSequence: number } | null>;
  transaction<T>(work: (tx: PatientTransaction) => Promise<T>): Promise<T>;
}

/** 상담 행의 현재 값(T06). */
export interface ConsultationRecord {
  id: string;
  organizationId: string;
  patientId: string;
  practitionerId: string;
  sequence: number;
  status: ConsultationStatus;
  finalDecision: FinalDecision | null;
  version: number;
  /** 접수 요청 키(같은 키 재전송은 새로 만들지 않음). 기존 seed·T06 전 상담은 null. */
  createRequestKey: string | null;
  /** 접수 때의 담당자(바뀌지 않음, 2026-10-06 T06 검토 보완). 같은 요청 키의 재전송인지 판정할 때 현재 담당자 대신 씁니다. 요청 키가 없으면 null. */
  initialPractitionerId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** 질문지 링크 행(토큰 해시 없음). expired는 DB 현재 시각 기준 expires_at이 지났는지입니다. */
export interface QuestionnaireLinkRecord {
  id: string;
  consultationId: string;
  issuedById: string;
  issuedByName: string;
  issuedAt: string;
  expiresAt: string;
  revokedAt: string | null;
  revokeReason: QuestionnaireLinkRevokeReason | null;
  submittedAt: string | null;
  expired: boolean;
}

/** 화면에 보여 줄 상담(환자·담당자·유형·최근 링크 포함). 환자 전화번호는 암호문만 담고 마스킹은 api-core가 합니다. */
export interface ConsultationView extends ConsultationRecord {
  safetyFlagCount?: number | null;
  unreviewedSafetyFlagCount?: number | null;
  patientName: string;
  patientPhoneEncrypted: Uint8Array | null;
  practitionerName: string;
  practitionerRole: StaffRole;
  practitionerStatus: AccountStatus;
  patientSelected: ConcernType[];
  practitionerConfirmed: ConcernType[];
  /** 가장 최근 링크(발급 시각 기준). 없으면 null. */
  latestLink: QuestionnaireLinkRecord | null;
}

/** 목록 행. cursorKey는 접수 시각(마이크로초까지)의 문자열로 다음 페이지 기준에만 씁니다. */
export interface ConsultationListRow extends ConsultationView {
  progressStage?: ConsultationProgressStage;
  cursorKey: string;
}

/** 상담 목록 조건. 기관은 요청자의 업무 DB 기관이며 환자 이름(부분 일치) 또는 전화번호 조회 해시(완전 일치) 중 하나만 씁니다. */
export interface ConsultationSearchFilter {
  queue?: WorkQueueKey;
  concernType?: ConcernType;
  safety?: "NONE" | "UNREVIEWED" | "REVIEWED" | "UNAVAILABLE";
  organizationId: string;
  patientName?: string;
  phoneLookupHash?: string;
  /** 표시 단계 또는 저장 상태. OPEN/CLOSED는 종결 여부로 조회합니다. */
  status?: Exclude<ConsultationStatusFilter, "ALL">;
  practitionerId?: string;
  after?: { createdAt: string; id: string };
  limit: number;
}

/** 담당자 후보·검증용 직원 현재 값. */
export interface StaffMemberRecord {
  id: string;
  displayName: string;
  role: StaffRole;
  status: AccountStatus;
}

/** 잠근 직원 행(소속 기관 상태 포함, 기관 행은 잠그지 않음). */
export interface LockedStaffRecord extends StaffMemberRecord {
  organizationStatus: "ACTIVE" | "INACTIVE";
}

/**
 * 상담 쓰기 트랜잭션 안의 연산(T06). 구현은 모든 쿼리를 서버 전용 역할로 한 트랜잭션에서 실행하고, 판단(권한·담당자·회차·상태·링크)은 이 패키지가 합니다.
 */
export interface ConsultationTransaction {
  /**
   * 요청자와 배정 대상 직원 행을 한 문장에서 ID 순서로 공유 잠금(select ... order by id for share)하고 현재 값을 돌려줍니다(다른 기관·없는 ID는 빠짐).
   * 계정관리(AccountTransaction.lockAccounts)도 직원 행을 같은 ID 순서로 잠그므로, 두 작업이 서로 반대 순서로 잠가 교착하지 않습니다
   * (2026-10-06 T06 검토 보완: 전에는 요청자와 대상을 따로 잠가 대상 ID가 더 작으면 계정관리와 교착 40P01).
   * 트랜잭션의 첫 잠금으로 부르며 직원 행을 더 잠그지 않습니다. 잠금 순서는 직원(ID 순) → 환자 → 상담 → 링크입니다.
   * 직원 사용 중지·역할 변경(행 수정)이 진행 중이면 그 커밋을 기다린 뒤 결과를 봅니다.
   */
  lockStaff(organizationId: string, ids: readonly string[]): Promise<LockedStaffRecord[]>;
  /** 삭제되지 않은 환자 행을 잠급니다(같은 환자의 접수를 차례로 처리해 회차가 겹치지 않게). 다른 기관·없음·삭제면 false. */
  lockPatient(organizationId: string, patientId: string): Promise<boolean>;
  /** 같은 기관에서 이 접수 요청 키로 만든 상담(삭제 포함). 없으면 null. */
  findByRequestKey(organizationId: string, requestKey: string): Promise<ConsultationRecord | null>;
  /** 환자의 다음 회차(삭제된 회차 포함 최대 회차 + 1). */
  nextSequence(organizationId: string, patientId: string): Promise<number>;
  /** 새 상담(접수 단계). 같은 기관에 같은 접수 요청 키가 이미 있으면(동시 요청) 저장하지 않고 null입니다. */
  insertConsultation(input: { id: string; organizationId: string; patientId: string; practitionerId: string; sequence: number; createRequestKey: string }): Promise<ConsultationRecord | null>;
  /** 삭제되지 않은 상담 행을 잠그고(select ... for update) 현재 값을 돌려줍니다. 다른 기관·없음·삭제면 null. */
  lockConsultation(organizationId: string, id: string): Promise<ConsultationRecord | null>;
  /** 잠근 행을 바꾸고 version을 1 올립니다. expectedVersion과 다르면 바꾸지 않고 null. */
  updateConsultation(id: string, changes: { practitionerId?: string; status?: ConsultationStatus }, expectedVersion: number): Promise<ConsultationRecord | null>;
  /** 상담의 열린 링크(폐기·제출 전, 만료 여부 무관)를 잠그고 돌려줍니다. 없으면 null(열린 링크는 상담마다 최대 하나, DB 부분 유일 인덱스). */
  lockOpenLink(organizationId: string, consultationId: string): Promise<QuestionnaireLinkRecord | null>;
  /** 아직 유효한 제출 링크가 있는지 확인합니다. */
  hasUnexpiredSubmittedLink(organizationId: string, consultationId: string): Promise<boolean>;
  /** 상담의 지정 링크를 잠그고 돌려줍니다. 다른 상담·기관이면 null. */
  lockLink(organizationId: string, consultationId: string, linkId: string): Promise<QuestionnaireLinkRecord | null>;
  matchesCurrentLinkToken(organizationId: string, consultationId: string, linkId: string, tokenHash: string): Promise<boolean>;
  /** 열린 링크를 폐기합니다(폐기 시각·폐기자·사유). */
  revokeLink(linkId: string, input: { revokedBy: string; reason: QuestionnaireLinkRevokeReason }): Promise<QuestionnaireLinkRecord>;
  /** 새 링크(토큰 해시만 저장). 만료 시각은 DB 현재 시각 + ttlMonths입니다. */
  insertLink(input: { id: string; organizationId: string; consultationId: string; tokenHash: string; issuedBy: string; ttlMonths: number }): Promise<QuestionnaireLinkRecord>;
  /** 이 트랜잭션에서 본 상담 화면 값(쓰기 직후 응답용). */
  view(organizationId: string, id: string): Promise<ConsultationView | null>;
  appendAudit(entry: AuditEntry): Promise<void>;
}

export interface ConsultationStore {
  /** 같은 기관의 종결 전·미삭제 상담. null 담당은 기관 전체, 없는 묶음은 0. */
  queueCounts(organizationId: string, practitionerId: string | null): Promise<Record<WorkQueueKey, number>>;
  search(filter: ConsultationSearchFilter): Promise<ConsultationListRow[]>;
  /** 삭제되지 않은 상담. 다른 기관·없음·삭제면 null. */
  get(organizationId: string, id: string): Promise<ConsultationView | null>;
  /** 기관 내 사용 중 시술자(이름순). */
  listAssignees(organizationId: string): Promise<StaffMemberRecord[]>;
  transaction<T>(work: (tx: ConsultationTransaction) => Promise<T>): Promise<T>;
}

/**
 * 공개 질문지(T07)가 보는 링크 상태. 토큰 해시로 찾으며 환자·상담 내용은 담지 않습니다(상태 판단에 필요한 값만).
 * expired는 DB 시각(트랜잭션 시각) 기준이고, consultationStatus·consultationDeleted·organizationActive는 제출 가능 여부 판단에 씁니다.
 */
export interface PublicQuestionnaireLink {
  linkId: string;
  organizationId: string;
  consultationId: string;
  expiresAt: string;
  expired: boolean;
  revokedAt: string | null;
  revokeReason: QuestionnaireLinkRevokeReason | null;
  submittedAt: string | null;
  consultationStatus: ConsultationStatus;
  consultationDeleted: boolean;
  organizationActive: boolean;
}

/** 현재 답변 또는 같은 요청의 제출 결과입니다. */
export interface QuestionnaireSubmissionRecord {
  id: string;
  linkId: string;
  submissionKey: string;
  definitionVersion: string;
  submittedAt: string;
  revision?: number;
  answers?: Record<string, unknown>;
  mediaIds?: readonly string[];
}

/**
 * 공개 질문지 제출 트랜잭션의 연산. 잠금 순서는 상담 → 링크입니다(T06의 직원 → 환자 → 상담 → 링크와 같은 방향, 직원·환자 행은 잠그지 않음).
 * 상담 행을 배타 잠금해 재발급·폐기·동시 제출을 직렬화합니다.
 */
export interface PublicQuestionnaireTransaction {
  /** 상담 행 배타 잠금. 없으면 null이며, 논리삭제 여부와 단계를 함께 돌려줍니다. */
  lockConsultation(organizationId: string, consultationId: string): Promise<{ patientId: string; sequence: number; status: ConsultationStatus; deleted: boolean } | null>;
  /** 링크의 현재 상태(만료는 DB 벽시계 기준). */
  readLink(linkId: string): Promise<PublicQuestionnaireLink | null>;
  /** 열린 링크(폐기·제출 전) 배타 잠금. 그사이 폐기·제출돼 열린 링크가 아니면 false(서버 역할 정책이 그런 행을 잠금 대상에서 뺌). */
  lockOpenLink(linkId: string): Promise<boolean>;
  findSubmission(consultationId: string, replay?: { linkId: string; submissionKey: string }): Promise<QuestionnaireSubmissionRecord | null>;
  /** 같은 기관·고객의 이전 미삭제 회차 중 제출이 있는 가장 최근 회차. 답변과 정의 버전만 읽습니다. */
  findLatestEarlierSubmission(organizationId: string, patientId: string, beforeSequence: number): Promise<{ definitionVersion: string; answers: Record<string, unknown> } | null>;
  insertSubmission(input: {
    id: string; organizationId: string; consultationId: string; linkId: string; definitionVersion: string; submissionKey: string; answers: Record<string, unknown>; expectedRevision?: number;
  }): Promise<QuestionnaireSubmissionRecord>;
  /** 현재 제출의 기존 사진과 잠근 링크의 새 READY 사진만 검증. 실패 시 전체 제출을 롤백합니다. */
  validateSubmissionMedia?(input: { organizationId: string; consultationId: string; linkId: string; submissionId?: string; mediaIds: readonly string[] }): Promise<boolean>;
  attachSubmissionMedia?(input: { organizationId: string; consultationId: string; linkId: string; submissionId: string; replace?: boolean; mediaIds: readonly string[] }): Promise<void>;
  /** 링크에 제출 시각을 기록하고 그 시각을 돌려줍니다(제출 행이 먼저 있어야 함, DB 트리거도 확인). */
  markLinkSubmitted(linkId: string): Promise<string>;
  /** 같은 기관·상담의 기존 환자 선택 유형만 읽습니다(시술자 확인 유형 제외). 열린 링크 잠금 뒤 호환 집합 판정에 씁니다. */
  readPatientConcernTypes(organizationId: string, consultationId: string): Promise<ConcernType[]>;
  /** 기존 환자 선택 유형이 비어 있을 때만 검증한 C01을 기록합니다. 기존 행은 수정·삭제하지 않습니다. */
  insertPatientConcernTypes(organizationId: string, consultationId: string, concernTypes: readonly ConcernType[]): Promise<void>;
  /** 환자 제출 감사(행위자: 질문지 링크). metadata에는 ID·버전·상담 유형 코드만 넣습니다(답변·토큰 없음). */
  appendSubmissionAudit(entry: { organizationId: string; submissionId: string; requestId: string; metadata: Record<string, string> }): Promise<void>;
}

export interface PublicQuestionnaireStore {
  findLinkByTokenHash(tokenHash: string): Promise<PublicQuestionnaireLink | null>;
  transaction<T>(work: (tx: PublicQuestionnaireTransaction) => Promise<T>): Promise<T>;
}

/**
 * 환자 전화번호 보호. 암호화는 환자 ID·기관에 묶고(다른 행으로 옮긴 암호문은 복호화 실패), 조회 해시는 기관 범위의 키 기반 해시입니다.
 * 키는 진입점이 함수 비밀값에서 읽어 넘기며, 이 경계 밖으로 평문 번호·키를 내보내지 않습니다(로그·감사·오류 메시지 포함).
 */
export interface PatientPhoneProtector {
  encrypt(input: { organizationId: string; patientId: string; phone: string }): Promise<Uint8Array>;
  /** 복호화한 정규화 번호. 실패(키 불일치·손상·형식 오류)면 PatientPhoneUnreadable을 던집니다. */
  decrypt(input: { organizationId: string; patientId: string; encrypted: Uint8Array }): Promise<string>;
  encryptAddress?(input: { organizationId: string; patientId: string; address: PatientAddress }): Promise<Uint8Array>;
  decryptAddress?(input: { organizationId: string; patientId: string; encrypted: Uint8Array }): Promise<PatientAddress>;
  lookupHash(input: { organizationId: string; phone: string }): Promise<string>;
}

/**
 * 저장 객체의 기준 데이터. 공개 URL이나 만료되는 서명 URL을 저장하지 않고 저장소·버킷·객체 경로를 저장합니다.
 * provider 값은 이전 시 기존 행을 구분하기 위한 것입니다.
 */
export interface StoredObjectRef {
  /** 신규 논리 참조. 물리 위치는 서버 registry에서 해석합니다. v1에는 추가하지 않습니다. */
  refVersion?: "media-ref-v2";
  provider: "SUPABASE_STORAGE" | "S3";
  bucket: string;
  objectPath: string;
}

/** 비공개 파일 접근. 호출 전에 업무 권한 검사를 끝내야 하며, 발급한 URL은 짧게 만료되고 DB에 저장하지 않습니다. 아직 구현 없음(T09). */
export interface ObjectStorage {
  createReadUrl(ref: StoredObjectRef, expiresInSeconds: number): Promise<{ url: string; expiresAt: string }>;
}

/** T08: 모든 조회·저장을 서버 역할의 한 트랜잭션 안에서 처리합니다. */
export interface VisitTransaction extends Pick<ConsultationTransaction, "lockStaff" | "lockConsultation" | "updateConsultation" | "view" | "appendAudit"> {
  readSubmission(organizationId: string, consultationId: string): Promise<ConsultationSubmission | null>;
  readVisit(organizationId: string, consultationId: string): Promise<VisitRecord | null>;
  insertVisit(input: { organizationId: string; consultationId: string; submissionId: string; definitionVersion: string; version: number; recordedBy: string; payload: VisitPayload }): Promise<VisitRecord>;
}
export interface VisitStore {
  transaction<T>(work: (tx: VisitTransaction) => Promise<T>): Promise<T>;
}
