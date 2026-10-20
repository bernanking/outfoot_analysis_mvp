import type {Pool} from 'pg';
import {username,admin} from 'better-auth/plugins';
import type {BetterAuthOptions} from 'better-auth';
import {loginIdSchema,normalizeLoginId} from '@outfoot/contracts';

/** Experiment only. No production entrypoint imports this module. */
export function baseOptions(pool:Pool,secret:string,origin:string,cache=false){
 return {
  appName:'OUTFOOT M03A SYNTHETIC POC',baseURL:origin,basePath:'/poc/auth',secret,database:pool,
  trustedOrigins:[origin],telemetry:{enabled:false},
  logger:{disabled:true},onAPIError:{throw:true},
  emailAndPassword:{enabled:true,disableSignUp:true,minPasswordLength:10,maxPasswordLength:128},
  session:{expiresIn:3600,updateAge:60,cookieCache:{enabled:cache,maxAge:300},additionalFields:{pocEventId:{type:'string',required:false,input:false,returned:false},pocOccurredAt:{type:'date',required:false,input:false,returned:false}}},
  rateLimit:{enabled:false},
  advanced:{database:{generateId:'uuid'},useSecureCookies:origin.startsWith('https:'),cookiePrefix:'outfoot-m03a',ipAddress:{disableIpTracking:true},defaultCookieAttributes:{httpOnly:true,sameSite:'lax' as const,path:'/poc'}},
  databaseHooks:{session:{create:{before:async(session)=>({data:{...session,ipAddress:null,userAgent:null}})}}},
  plugins:[username({minUsernameLength:3,maxUsernameLength:32,usernameNormalization:normalizeLoginId,usernameValidator:value=>loginIdSchema.safeParse(normalizeLoginId(value)).success,validationOrder:{username:'pre-normalization'}}),admin()],
 } satisfies BetterAuthOptions;
}
