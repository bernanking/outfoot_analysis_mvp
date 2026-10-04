import {
  adminProvisioningCancelResponseSchema, adminUserCredentialResponseSchema, adminUserListResponseSchema, adminUserMutationResponseSchema, adminUserPaths,
  type AdminProvisioningCancelResponse, type AdminUserCreateRequest, type AdminUserCredentialResponse, type AdminUserListResponse,
  type AdminUserMutationResponse, type AdminUserUpdateRequest,
} from "@outfoot/contracts";
import { requestData } from "./http";

// 관리자 계정관리 API(T03 후속). 권한(기관·활성·ADMIN)은 서버가 요청마다 업무 DB로 판단하며, 이 모듈은 기관 ID·역할 근거를 보내지 않습니다.
// 임시 비밀번호가 담긴 응답은 호출한 화면의 전달 대화상자에서만 쓰고 저장·기록하지 않습니다(목록·로그·URL·브라우저 저장소 금지).

export function listAdminUsers(): Promise<AdminUserListResponse> {
  return requestData(adminUserPaths.list, adminUserListResponseSchema);
}

export function createAdminUser(body: AdminUserCreateRequest): Promise<AdminUserCredentialResponse> {
  return requestData(adminUserPaths.create, adminUserCredentialResponseSchema, { method: "POST", body });
}

/** 상태 또는 역할 하나만 바꿉니다. 이미 같은 값이면 서버가 변경 없이 돌려주므로(재시도 안전) 로그인 차단 동기화 재시도에도 씁니다. */
export function updateAdminUser(userId: string, body: AdminUserUpdateRequest): Promise<AdminUserMutationResponse> {
  return requestData(adminUserPaths.user(userId), adminUserMutationResponseSchema, { method: "PATCH", body });
}

export function resetAdminUserPassword(userId: string, version: number): Promise<AdminUserCredentialResponse> {
  return requestData(adminUserPaths.passwordReset(userId), adminUserCredentialResponseSchema, { method: "POST", body: { version } });
}

export function completeAdminUserProvisioning(userId: string): Promise<AdminUserCredentialResponse> {
  return requestData(adminUserPaths.provisioning(userId), adminUserCredentialResponseSchema, { method: "POST" });
}

export function cancelAdminUserProvisioning(userId: string): Promise<AdminProvisioningCancelResponse> {
  return requestData(adminUserPaths.provisioning(userId), adminProvisioningCancelResponseSchema, { method: "DELETE" });
}
