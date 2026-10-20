import {
  adminUserCreateRequestSchema, adminProvisioningCancelResponseSchema, adminUserCredentialResponseSchema, adminUserListResponseSchema, adminUserMutationResponseSchema, adminUserPaths,
  type AdminProvisioningCancelResponse, type AdminUserCreateRequest, type AdminUserCredentialResponse, type AdminUserListResponse,
  type AdminUserMutationResponse, type AdminUserUpdateRequest,
} from "@outfoot/contracts";
import { requestData, ApiError, type RequestOptions } from "./http";
import {isNodeWeb} from './config';
import {staffAuth,sameSession} from './auth';
import {z} from 'zod';
// Memory only, scoped to the exact authenticated session. No credential response
// is cached. Ambiguous requests retain their original body/key across page entry.
const pending=new Map<string,{key:string;body:unknown}>();
export function clearAccountRequests(){pending.clear();}
async function mutate<T extends z.ZodType>(path:string,schema:T,options:RequestOptions,scope=''):Promise<z.infer<T>>{
 if(!isNodeWeb())return requestData(path,schema,options);
 const before=staffAuth().peekStoredSession();
 const identity=JSON.stringify([before?.authUserId,before?.sessionId,options.method,path,scope]);
 const previous=pending.get(identity);
 if(previous&&path===adminUserPaths.create&&JSON.stringify(adminUserCreateRequestSchema.parse(previous.body))!==JSON.stringify(adminUserCreateRequestSchema.parse(options.body)))throw new ApiError(409,'REQUEST_KEY_REUSED',undefined,'결과를 확인하지 못한 원래 등록 내용으로 먼저 재확인해 주세요.');
 const old=previous??{key:crypto.randomUUID(),body:options.body===undefined?undefined:structuredClone(options.body)};
 pending.set(identity,old);
 try{
  const result=await requestData(path,schema,{...options,body:old.body,idempotencyKey:old.key});
  if(!sameSession(before,staffAuth().peekStoredSession()))throw new ApiError(401,'AUTH_INVALID');
  pending.delete(identity);return result;
 }catch(e){
  if(e instanceof ApiError&&e.status>=400&&e.status<500&&e.code!=='INVALID_RESPONSE'&&e.code!=='ACCOUNT_PROVISIONING_INCOMPLETE')pending.delete(identity);
  throw e;
 }
}

// 관리자 계정관리 API(T03 후속). 권한(기관·활성·ADMIN)은 서버가 요청마다 업무 DB로 판단하며, 이 모듈은 기관 ID·역할 근거를 보내지 않습니다.
// 임시 비밀번호가 담긴 응답은 호출한 화면의 전달 대화상자에서만 쓰고 저장·기록하지 않습니다(목록·로그·URL·브라우저 저장소 금지).

export function listAdminUsers(): Promise<AdminUserListResponse> {
  return requestData(adminUserPaths.list, adminUserListResponseSchema);
}

export function createAdminUser(body: AdminUserCreateRequest): Promise<AdminUserCredentialResponse> {
  return mutate(adminUserPaths.create, adminUserCredentialResponseSchema, { method: "POST", body }, body.loginId.normalize("NFKC").trim().toLowerCase());
}

/** 상태 또는 역할 하나만 바꿉니다. 이미 같은 값이면 서버가 변경 없이 돌려주므로(재시도 안전) 로그인 차단 동기화 재시도에도 씁니다. */
export function updateAdminUser(userId: string, body: AdminUserUpdateRequest): Promise<AdminUserMutationResponse> {
  return mutate(adminUserPaths.user(userId), adminUserMutationResponseSchema, { method: "PATCH", body }, JSON.stringify([body.status,body.role]));
}

export function resetAdminUserPassword(userId: string, version: number): Promise<AdminUserCredentialResponse> {
  return mutate(adminUserPaths.passwordReset(userId), adminUserCredentialResponseSchema, { method: "POST", body: { version } });
}

export function completeAdminUserProvisioning(userId: string): Promise<AdminUserCredentialResponse> {
  return mutate(adminUserPaths.provisioning(userId), adminUserCredentialResponseSchema, { method: "POST" });
}

export function cancelAdminUserProvisioning(userId: string): Promise<AdminProvisioningCancelResponse> {
  return mutate(adminUserPaths.provisioning(userId), adminProvisioningCancelResponseSchema, { method: "DELETE" });
}
