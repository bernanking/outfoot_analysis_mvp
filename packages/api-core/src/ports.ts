// 플랫폼 연동 경계(타입만 있음). 업무 규칙은 이 타입에만 의존하고 Supabase SDK·Deno·Node 전용 API를 직접 쓰지 않습니다.
// 구현체는 실행환경 진입점(현재 supabase/functions/*)에 두고, 해당 기능 작업 때 필요한 것만 만듭니다.
// AWS 이전 시 같은 타입으로 RDS·S3·Node 구현을 붙입니다(docs/19_PLATFORM_MIGRATION.md).
import type { AccountStatus, ConcernType, ConsultationStatus, FinalDecision, PatientSex, StaffRole } from "@outfoot/contracts";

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
  | "USER_CREATED" | "USER_DEACTIVATED" | "USER_REACTIVATED" | "USER_ROLE_CHANGED" | "USER_PASSWORD_RESET" | "USER_PROVISIONING_CANCELLED"
  | "PATIENT_CREATED" | "PATIENT_UPDATED";

/** 감사 기록 한 건. metadata는 바뀐 값의 요약(환자는 바뀐 항목 이름만)을 담고 비밀번호·토큰·키·이름·전화번호 값을 담지 않습니다. */
export interface AuditEntry {
  organizationId: string;
  actorUserId: string;
  action: AuditAction;
  entityType: "APP_USER" | "PATIENT";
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

export type PatientChanges = Partial<Pick<PatientRecord, "name" | "phoneEncrypted" | "phoneLookupHash" | "sex" | "birthYear" | "ageAtRegistration">>;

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
  search(filter: PatientSearchFilter): Promise<PatientListRow[]>;
  /** 삭제되지 않은 환자. 다른 기관·없음·삭제면 null. */
  get(organizationId: string, id: string): Promise<PatientRecord | null>;
  /** 환자의 삭제되지 않은 상담 회차(회차 내림차순). 환자가 없으면(다른 기관·삭제 포함) null. */
  listConsultations(organizationId: string, patientId: string): Promise<PatientConsultationRecord[] | null>;
  transaction<T>(work: (tx: PatientTransaction) => Promise<T>): Promise<T>;
}

/**
 * 환자 전화번호 보호. 암호화는 환자 ID·기관에 묶고(다른 행으로 옮긴 암호문은 복호화 실패), 조회 해시는 기관 범위의 키 기반 해시입니다.
 * 키는 진입점이 함수 비밀값에서 읽어 넘기며, 이 경계 밖으로 평문 번호·키를 내보내지 않습니다(로그·감사·오류 메시지 포함).
 */
export interface PatientPhoneProtector {
  encrypt(input: { organizationId: string; patientId: string; phone: string }): Promise<Uint8Array>;
  /** 복호화한 정규화 번호. 실패(키 불일치·손상·형식 오류)면 PatientPhoneUnreadable을 던집니다. */
  decrypt(input: { organizationId: string; patientId: string; encrypted: Uint8Array }): Promise<string>;
  lookupHash(input: { organizationId: string; phone: string }): Promise<string>;
}

/**
 * 저장 객체의 기준 데이터. 공개 URL이나 만료되는 서명 URL을 저장하지 않고 저장소·버킷·객체 경로를 저장합니다.
 * provider 값은 이전 시 기존 행을 구분하기 위한 것입니다.
 */
export interface StoredObjectRef {
  provider: "SUPABASE_STORAGE" | "S3";
  bucket: string;
  objectPath: string;
}

/** 비공개 파일 접근. 호출 전에 업무 권한 검사를 끝내야 하며, 발급한 URL은 짧게 만료되고 DB에 저장하지 않습니다. 아직 구현 없음(T09). */
export interface ObjectStorage {
  createReadUrl(ref: StoredObjectRef, expiresInSeconds: number): Promise<{ url: string; expiresAt: string }>;
}
