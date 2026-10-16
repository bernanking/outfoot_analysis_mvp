import type postgres from "postgres";
import { RouteError, type AdminRecordsStore } from "@outfoot/api-core";
import { withApiRole } from "./database.ts";
export function createPostgresAdminRecordsStore(sql:postgres.Sql):AdminRecordsStore {
 return { async execute(p,operation,input,targetId,requestId) {
  try { return await withApiRole(sql,async tx=>{
   const [r]=await tx`select public.admin_records(${p.appUserId}::uuid,${p.organizationId}::uuid,${operation},${tx.json(input as postgres.JSONValue)},${targetId??null}::uuid,${requestId??null}) as result`;
   return r.result;
  }); } catch(error) {
   const e=error as {code?:string;message?:string};
   const codes={VALIDATION_ERROR:400,FORBIDDEN:403,ACCOUNT_DISABLED:403,NOT_FOUND:404,INVALID_STATE:409,VERSION_CONFLICT:409,REQUEST_KEY_REUSED:409} as const;
   if(e.message&&e.message in codes){const code=e.message as keyof typeof codes;if(e.code===`PT${codes[code]}`)throw new RouteError(codes[code],code);}
   throw error;
  }
 } };
}
