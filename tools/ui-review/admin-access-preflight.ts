/** Import-safe preflight; all environment access is supplied by the execution caller. */
type Service='postgres'|'s3';
type Certificate={validFrom:string;validTo:string;valid:boolean};
export type PreflightEvidence={services:{service:Service;id:string;status:string;running:boolean}[];certificates:Partial<Record<'ca'|Service,Certificate>>};
export type PreflightReads={inspect:(id:string)=>Promise<unknown>;certificates:()=>Promise<unknown>};
function collectCertificates(raw:unknown,evidence:PreflightEvidence['certificates'],now:number):void{
 for(const name of ['ca','postgres','s3'] as const){
  const value=(raw as Record<string,Certificate>|null)?.[name];
  if(!value||typeof value.validFrom!=='string'||typeof value.validTo!=='string'||typeof value.valid!=='boolean')throw Error('ADMIN_ACCESS_CERTIFICATE_INVALID');
  const from=Date.parse(value.validFrom),to=Date.parse(value.validTo);
  if(!Number.isFinite(from)||!Number.isFinite(to)||from>=to)throw Error('ADMIN_ACCESS_CERTIFICATE_INVALID');
  evidence[name]={validFrom:new Date(from).toISOString(),validTo:new Date(to).toISOString(),valid:value.valid&&from<=now&&now<to};
 }
}
function requireAdminCertificates(certificates:PreflightEvidence['certificates']):void{
 if(!certificates.ca?.valid||!certificates.postgres?.valid)throw Error('ADMIN_ACCESS_CERTIFICATE_INVALID');
}
/** The owner connector must not silently reintroduce the S3 validity requirement. */
export async function checkConnectionCertificates(kind:'ui23'|'admin-access',read:(requireValid:boolean)=>Promise<unknown>,now=Date.now()):Promise<void>{
 const raw=await read(kind==='ui23');
 if(kind==='admin-access'){
  const certificates:PreflightEvidence['certificates']={};collectCertificates(raw,certificates,now);requireAdminCertificates(certificates);
 }
}
export async function withAdminPreflight<T>(containers:Partial<Record<Service,string>>,reads:PreflightReads,evidence:PreflightEvidence,next:()=>Promise<T>,now=Date.now()):Promise<T>{
 for(const service of ['postgres','s3'] as const){
  const id=containers[service];if(!id||!/^[a-f0-9]{64}$/.test(id))throw Error('ADMIN_ACCESS_TARGET_CONTAINER_INVALID');
  const raw=await reads.inspect(id);
  const c=raw as {Id?:unknown;State?:{Status?:unknown;Running?:unknown;Paused?:unknown;Restarting?:unknown}}|null;
  if(!c||c.Id!==id||!c.State||typeof c.State.Running!=='boolean'||typeof c.State.Paused!=='boolean'||typeof c.State.Restarting!=='boolean'||typeof c.State.Status!=='string'||!['created','running','paused','restarting','removing','exited','dead'].includes(c.State.Status))throw Error('ADMIN_ACCESS_TARGET_INSPECTION_INVALID');
  evidence.services.push({service,id,status:c.State.Status,running:c.State.Running&&c.State.Status==='running'&&!c.State.Paused&&!c.State.Restarting});
 }
 collectCertificates(await reads.certificates(),evidence.certificates,now);
 if(!evidence.services.find(s=>s.service==='postgres')?.running)throw Error('ADMIN_ACCESS_TARGET_NOT_RUNNING');
 requireAdminCertificates(evidence.certificates);
 return next();
}
