import { z } from "zod";
import type { ApiRoute,RouteServices } from "../../app.ts";
import { RouteError } from "../../errors.ts";
const service=(s:RouteServices)=>{if(!s.adminRecords)throw new RouteError(500,"CONFIG_INVALID",{detail:"기록관리 설정 없음"});return s.adminRecords;};
const id=(value:string|undefined)=>{const r=z.uuid().safeParse(value);if(!r.success)throw new RouteError(404,"NOT_FOUND");return r.data.toLowerCase();};
export const adminRecordRoutes:readonly ApiRoute[]=[
 {name:"adminRecords.search",method:"POST",path:"/admin/records/consultations/search",access:"staff",roles:["ADMIN"],handle:async c=>({status:200,body:{data:await service(c.services).search(c.principal,await c.readJson())}})},
 {name:"adminRecords.audit",method:"POST",path:"/admin/records/audit/search",access:"staff",roles:["ADMIN"],handle:async c=>({status:200,body:{data:await service(c.services).audit(c.principal,await c.readJson())}})},
 {name:"adminRecords.history",method:"POST",path:"/admin/records/consultations/:id/history",access:"staff",roles:["ADMIN"],handle:async c=>({status:200,body:{data:await service(c.services).history(c.principal,id(c.params.id),await c.readJson())}})},
 {name:"adminRecords.delete",method:"DELETE",path:"/consultations/:id",access:"staff",roles:["ADMIN"],handle:async c=>({status:200,body:{data:await service(c.services).remove(c.principal,id(c.params.id),await c.readJson(),c.requestId)}})},
 {name:"adminRecords.logins",method:"GET",path:"/admin/recent-logins",access:"staff",roles:["ADMIN"],handle:async c=>({status:200,body:{data:await service(c.services).logins(c.principal)}})},
];
