import {z} from 'zod';
import {loginIdInputSchema} from './index.ts';
export const nodeLoginSchema=z.strictObject({loginId:z.lazy(()=>loginIdInputSchema),password:z.string().min(1).max(128)});
/** Public comparison identifiers; neither ID authenticates a request. Cookie stays HttpOnly. */
export const nodeSessionSchema=z.strictObject({authUserId:z.uuid(),sessionId:z.uuid(),expiresAt:z.iso.datetime(),lastLoginAt:z.iso.datetime().nullable(),authenticationCoverage:z.literal('CONFIRMED_PASSWORD_MISMATCH')});
export type NodeSession=z.infer<typeof nodeSessionSchema>;
export const nodeLogoutSchema=z.strictObject({sessionId:z.uuid().optional()});
