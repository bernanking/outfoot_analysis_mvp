import {z} from 'zod';
import {loginIdInputSchema} from './index.ts';
export const nodeLoginSchema=z.strictObject({loginId:z.lazy(()=>loginIdInputSchema),password:z.string().min(1).max(128)});
/** Public comparison identifiers; neither ID authenticates a request. Cookie stays HttpOnly. */
export const nodeSessionSchema=z.strictObject({authUserId:z.uuid(),sessionId:z.uuid(),expiresAt:z.iso.datetime(),lastLoginAt:z.iso.datetime().nullable(),authenticationCoverage:z.literal('CONFIRMED_PASSWORD_MISMATCH')});
export type NodeSession=z.infer<typeof nodeSessionSchema>;
export const nodeLogoutSchema=z.strictObject({sessionId:z.uuid().optional()});

export const nodeChangePasswordSchema=z.strictObject({
 currentPassword:z.string().min(1).max(128),
 newPassword:z.string().min(10).max(128),
}).refine(({currentPassword,newPassword})=>currentPassword.normalize('NFKC')!==newPassword.normalize('NFKC'),
 {path:['newPassword'],message:'현재 비밀번호와 다른 비밀번호를 입력해 주세요.'});
export type NodeChangePassword=z.infer<typeof nodeChangePasswordSchema>;
export const nodeChangePasswordResponseSchema=z.strictObject({ok:z.literal(true)});
