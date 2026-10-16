import { z } from "zod";
import type { ApiRoute, RouteServices } from "../../app.ts";
import { RouteError } from "../../errors.ts";
const id = (raw: string | undefined) => { const p = z.uuid().safeParse(raw); if (!p.success) throw new RouteError(404,"NOT_FOUND"); return p.data.toLowerCase(); };
const service = (s: RouteServices) => { if (!s.finalReports) throw new RouteError(500,"CONFIG_INVALID"); return s.finalReports; };
export const finalReportRoutes: readonly ApiRoute[] = [
 { name:"finalReports.list",method:"GET",path:"/consultations/:consultationId/final-reports",access:"staff",handle:async ({services,principal,params}) => ({status:200,body:{data:await service(services).list(principal,id(params.consultationId))}}) },
 { name:"finalReports.save",maxBodyBytes:65536,method:"PUT",path:"/consultations/:consultationId/final-report-draft",access:"staff",handle:async ({services,principal,params,readJson}) => ({status:200,body:{data:await service(services).save(principal,id(params.consultationId),await readJson())}}) },
 { name:"finalReports.finalize",method:"POST",path:"/consultations/:consultationId/final-reports",access:"staff",handle:async ({services,principal,params,readJson,requestId}) => {
   const data=await service(services).finalize(principal,id(params.consultationId),await readJson(),requestId);return {status:data.replayed?200:201,body:{data}};
 } },
 { name:"finalReports.printIndex",method:"GET",path:"/consultations/:consultationId/print-view",access:"staff",handle:async ({services,principal,params}) => ({status:200,body:{data:await service(services).printIndex(principal,id(params.consultationId))}}) },
 { name:"finalReports.print",method:"GET",path:"/consultations/:consultationId/print-view/:revisionId",access:"staff",handle:async ({services,principal,params}) => ({status:200,body:{data:await service(services).print(principal,id(params.consultationId),id(params.revisionId))}}) },
];
