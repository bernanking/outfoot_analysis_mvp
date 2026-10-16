import { expect, it } from "vitest";
import type { FinalDraftSave, FinalReportDraft, FinalReportMutation, FinalReportRevision, FinalizeReport } from "@outfoot/contracts";
import { createFinalReportService } from "./reports.ts";
import type { FinalContext, FinalReportTransaction } from "./ports.ts";
import type { StaffPrincipal } from "../../ports.ts";
import { createAiFixture } from "../ai/fixtures.ts";
const id = "00000000-0000-4000-8000-000000000015", time = "2026-10-15T00:00:00.000Z";
function setup() {
 const snapshot=createAiFixture(), principal:StaffPrincipal={appUserId:id,authUserId:id,organizationId:snapshot.organizationId,organizationName:"합성",role:"ADMIN",loginId:"synthetic",displayName:"합성",passwordChangeRequired:false};
 const c:FinalContext={actor:{id,displayName:"합성 시술자",role:"PRACTITIONER",status:"ACTIVE",organizationStatus:"ACTIVE"},
 consultation:{id:snapshot.consultationId,organizationId:snapshot.organizationId,patientId:id,practitionerId:id,sequence:1,status:"IN_VISIT",finalDecision:null,version:3,createRequestKey:null,initialPractitionerId:null,createdAt:time,updatedAt:time},snapshot,approved:true,
 identity:{organizationName:"합성",patientName:"합성",consultationAt:time,sequence:1,concernTypes:["NAIL"],finalizerName:"합성"}};
 let draft:FinalReportDraft|null=null; const revisions:FinalReportRevision[]=[], requests=new Map<string,{actorId:string;requestHash:string;response:FinalReportMutation}>();
 const tx:FinalReportTransaction={lockContext:async()=>c,draft:async()=>draft,revisions:async()=>revisions,source:async()=>null,
 request:async(_o,_i,key)=>requests.get(key)??null,remember:async(c,key,hash,response)=>{requests.set(key,{actorId:c.actor.id,requestHash:hash,response:structuredClone(response)});},
 saveDraft:async(_c,d)=>draft={...structuredClone(d),savedAt:time},finalize:async(c,d,hash)=>{
  const r:FinalReportRevision={id:crypto.randomUUID(),consultationId:c.consultation.id,revision:revisions.length+1,previousRevisionId:d.baseRevisionId,content:structuredClone(d.content),basis:structuredClone(d.basis),identity:c.identity,finalizedBy:id,finalizedAt:time,contentHash:hash};
  revisions.unshift(r);draft={...d,consumedBy:r.id};c.consultation.status="FINALIZED";c.consultation.version++;return r;
 }};
 const store={transaction:async<T>(work:(tx:FinalReportTransaction)=>Promise<T>)=>work(tx)}, service=createFinalReportService(store,{appEnv:"local",mockEnabled:true});
 const request:FinalDraftSave={idempotencyKey:crypto.randomUUID(),version:3,draftVersion:0,baseRevisionId:null,content:{decision:"ON_HOLD",internalConclusion:"내부",customer:{summary:"합성",direction:"",precautions:"확인 안내",followUpDate:null,followUpReason:"미정"},closureReason:"추가 확인",revisionReason:"",sourceRunId:null}};
 const final:FinalizeReport={idempotencyKey:crypto.randomUUID(),version:3,draftVersion:1,baseRevisionId:null,reviewed:true};
 return {c,tx,principal,service,request,final,revisions,requests,save:()=>service.save(principal,c.consultation.id,request),finish:()=>service.finalize(principal,c.consultation.id,final,"test")};
}
it("idempotent save and final response survive state changes; distinct content/key conflicts",async()=>{
 const s=setup();await s.save();await s.finish();expect((await s.finish()).replayed).toBe(true);expect(s.revisions).toHaveLength(1);
 expect((await s.save()).draft?.consumedBy).toBeNull(); // exact original save response, not a new save
 await expect(s.service.finalize(s.principal,s.c.consultation.id,{...s.final,version:4},"test")).rejects.toMatchObject({code:"REQUEST_KEY_REUSED"});
 await expect(s.service.finalize(s.principal,s.c.consultation.id,{...s.final,idempotencyKey:crypto.randomUUID()},"test")).rejects.toMatchObject({code:"VERSION_CONFLICT"});
});
it.each(["ADMIN","OTHER","INACTIVE","ORG_INACTIVE"])("current permission %s overrides token claims, including replay",async mode=>{
 const s=setup();await s.save();
 if(mode==="ADMIN")s.c.actor.role="ADMIN";if(mode==="OTHER")s.c.consultation.practitionerId=crypto.randomUUID();if(mode==="INACTIVE")s.c.actor.status="INACTIVE";if(mode==="ORG_INACTIVE")s.c.actor.organizationStatus="INACTIVE";
 await expect(s.save()).rejects.toMatchObject({code:mode.includes("INACTIVE")?"ACCOUNT_DISABLED":"FORBIDDEN"});
});
it("unsaved input change rejects finalization even if consultation version is unchanged",async()=>{
 const s=setup();await s.save();s.c.snapshot.configuration.knowledgeVersion="changed";
 await expect(s.finish()).rejects.toMatchObject({code:"INVALID_STATE"});expect(s.revisions).toHaveLength(0);
});
it.each(["ORIGINAL","VISIT","CONFIRMATION","SLOT","PROMPT","PROMPT_CONTENT","KNOWLEDGE_CONTENT"] as const)("%s change requires a new reviewed draft even without workflow version change",async mode=>{
 const s=setup();await s.save();const input=s.c.snapshot;
 if(mode==="ORIGINAL")input.submission!.answers.C02="다른 합성 원답";
 if(mode==="VISIT")input.visit!.version++;
 if(mode==="CONFIRMATION")input.visit!.fields.PV01="합성 변경";
 if(mode==="SLOT")input.footprint.feet.RIGHT={state:"CAPTURE_UNAVAILABLE",slotRevision:1,reason:"합성 촬영 불가",media:null};
 if(mode==="PROMPT")input.configuration.promptVersion="changed-v2";
 if(mode==="PROMPT_CONTENT")input.configuration.promptContentHash="b".repeat(64);
 if(mode==="KNOWLEDGE_CONTENT")input.configuration.knowledgeContentHash="c".repeat(64);
 await expect(s.finish()).rejects.toMatchObject({code:"INVALID_STATE"});expect(s.revisions).toHaveLength(0);
});
it("revision draft retains old final report, and a revision needs an explicit reason",async()=>{
 const s=setup();await s.save();const first=(await s.finish()).revision!;
 const request={...s.request,idempotencyKey:crypto.randomUUID(),version:4,draftVersion:1,baseRevisionId:first.id};
 await s.service.save(s.principal,s.c.consultation.id,request);expect(s.revisions[0]).toEqual(first);
 const final={...s.final,idempotencyKey:crypto.randomUUID(),version:4,draftVersion:2,baseRevisionId:first.id};
 await expect(s.service.finalize(s.principal,s.c.consultation.id,final,"test")).rejects.toMatchObject({code:"INVALID_STATE"});
});
it("cross-consultation source cannot be inserted and not-found context never prints",async()=>{
 const s=setup();s.request.content.sourceRunId=id;await expect(s.save()).rejects.toMatchObject({code:"VALIDATION_ERROR"});
 s.tx.lockContext=async()=>null;await expect(s.service.print(s.principal,id,id)).rejects.toMatchObject({code:"NOT_FOUND"});
});
