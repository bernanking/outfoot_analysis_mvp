export {
  apiRoutes, createApiHandler, matchRoutePath, type ApiDeps, type ApiLogEntry, type ApiRoute, type RouteContext, type RouteResult, type RouteServices,
} from "./app.ts";
export { ConfigError, loadServerConfig, serverEnvNames, type EnvReader, type ServerConfig } from "./config.ts";
export { RouteError } from "./errors.ts";
export {
  AuthAdminUnavailable, authAppMetadataKey, createAccountAdmin, toAdminUser, type AccountAdmin, type AccountAdminDeps,
} from "./modules/admin/accounts.ts";
export { generateTemporaryPassword } from "./modules/admin/temporaryPassword.ts";
export {
  AccessTokenVerificationUnavailable, accessTokenAlgorithms, createJwtAccessTokenVerifier, readBearerToken, remoteJwks,
  type JwtAccessTokenVerifierOptions,
} from "./modules/auth/accessToken.ts";
export { StaffRecordInvalid, authenticateStaffRecord, createStaffAuthenticator, toMeResponse } from "./modules/auth/staffAuthenticator.ts";
export { createPatientService, type PatientService, type PatientServiceDeps } from "./modules/patients/patients.ts";
export { createConsultationService, type ConsultationService, type ConsultationServiceDeps } from "./modules/consultations/consultations.ts";
export { canEditConsultation, linkIssuableStatuses, questionnaireLinkState } from "./modules/consultations/access.ts";
export { createRecoverableQuestionnaireTokens, generateQuestionnaireToken, hashQuestionnaireToken, type IssuedQuestionnaireToken } from "./modules/consultations/questionnaireToken.ts";
export { PatientPhoneUnreadable, createWebCryptoPhoneProtector, parsePhoneKey, phoneCipherFormatVersion } from "./modules/patients/phoneProtection.ts";
export type {
  AccessTokenVerification, AccessTokenVerifier, AccountRecord, AccountStore, AccountTransaction, AuditAction, AuditEntry, AuthAdmin,
  AuthAdminUser, ConsultationListRow, ConsultationRecord, ConsultationSearchFilter, ConsultationStore, ConsultationTransaction, ConsultationView,
  LockedStaffRecord, ObjectStorage, QuestionnaireLinkRecord, StaffMemberRecord, PatientChanges, PatientConsultationRecord, PatientListRow, PatientPhoneProtector, PatientRecord, PatientSearchFilter,
  PatientStore, PatientTransaction, PublicQuestionnaireLink, PublicQuestionnaireStore, PublicQuestionnaireTransaction, QuestionnaireSubmissionRecord,
  StaffAuthenticator, StaffAuthFailure, StaffAuthResult, StaffDirectory, StaffPrincipal, StaffRecord, StoredObjectRef,
} from "./ports.ts";
export {
  createPublicQuestionnaireService, publicQuestionnaireStateOf, type PublicQuestionnaireService, type PublicQuestionnaireServiceDeps,
} from "./modules/questionnaires/publicQuestionnaire.ts";

export type { VisitStore, VisitTransaction } from "./ports.ts";

export { createVisitService, type VisitService, type VisitServiceDeps } from "./modules/visits/visits.ts";

export * from "./mediaPorts.ts";
export { createMediaService, type MediaService } from "./modules/media/media.ts";
export * from "./modules/footprints/index.ts";

export * from "./modules/ai/input.ts";
export * from "./modules/ai/providers.ts";
export * from "./modules/ai/fixtures.ts";
export * from "./modules/ai/jobPorts.ts";
export * from "./modules/ai/jobs.ts";
export * from "./modules/ai/worker.ts";

export * from "./modules/finalReports/reports.ts";
export * from "./modules/finalReports/ports.ts";

export { createAdminRecordsService } from "./modules/adminRecords/records.ts";
export type { AdminRecordsStore, AdminRecordsService, AdminOperation } from "./modules/adminRecords/records.ts";

export { mediaTransferRoutes } from "./modules/media/routes.ts";
export * from "./modules/careAnalysis/service.ts";
