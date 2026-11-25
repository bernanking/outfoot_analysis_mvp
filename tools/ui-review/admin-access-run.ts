/** Explicitly invoked by scripts only; importing this module performs no I/O. */
import {readFile,readdir,realpath} from 'node:fs/promises';
import {writeSync} from 'node:fs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash,randomUUID} from 'node:crypto';
import {join,resolve} from 'node:path';
import {createReviewTarget,type ReviewTarget} from './target.ts';
import {privateRead,privateWrite} from './files.ts';
import {assertNodeOptionsAbsent,assertProtectedTarget,classifySqlFailure,evidenceSourcePaths,sameSourceEvidence,finishEvidence,safeEvidenceCommand,summarizeEvidence,type CleanupStep,type EvidenceData,type EvidenceStart,type ExecutionStage} from './admin-access-support.ts';
import {createRunLifecycle,withAdminRunLock,bounded} from './admin-access-lifecycle.ts';
import {captureResources,compareResources,type ResourceSnapshot,type ResourceScope} from './admin-access-resources.ts';
import type {State} from './safety.ts';
import type {AuthConfig} from '../../packages/server-adapters/src/auth/config.ts';
import {openAuthPool} from '../../packages/server-adapters/src/auth/pool.ts';
import {withAdminPreflight,type PreflightEvidence} from './admin-access-preflight.ts';
import {parseProtectedManifest} from './admin-access-protected.ts';
import {withWorkspaceLock} from './workspace.ts';
const exec=promisify(execFile);
export type ToolName='check'|'races'|'isolation'|'ledger';
export type ReviewRun=EvidenceData&{runId:string;cleanup:CleanupStep[];check:(ok:unknown,name:string)=>void;checkpoint:()=>void;step:<T>(work:()=>Promise<T>)=>Promise<T>};
export async function recordIsolation(run:ReviewRun,config:AuthConfig,readOnly=false){
 const pools=[];
 for(const collector of [false,true]){
  const name=collector?'collector':'auth',pool=await run.step(()=>openAuthPool(config,collector,readOnly));
  run.cleanup.push({name:name+'_isolation_pool_close',run:()=>pool.end()});pools.push(pool);
  const {rows}=await run.step(()=>pool.query("select current_setting('transaction_isolation') as actual,current_setting('default_transaction_isolation') as default_value,current_setting('transaction_read_only') as readonly,current_setting('server_version') as version"));
  (run.postgresVersions??={})[name]=rows[0]?.version;
  run.isolation[name]=rows[0]?.actual;run.isolation[name+'_default']=rows[0]?.default_value;
  run.check(rows[0]?.actual==='read committed'&&rows[0]?.default_value==='read committed',name+'_read_committed');
  if(readOnly)run.check(rows[0]?.readonly==='on',name+'_read_only');
 }
 return {auth:pools[0]!,collector:pools[1]!};
}
async function metadata(root:string,tool:ToolName):Promise<EvidenceStart>{
 // Check lexical containment before realpath, then reject symlink escapes too.
 safeEvidenceCommand(root,process.argv[1]!,process.execArgv);
 const command=safeEvidenceCommand(await realpath(root),await realpath(resolve(root,process.argv[1]!)),process.execArgv);
 if(command.at(-1)!=='tools/ui-review/admin-access-'+tool+'.ts')throw Error('ADMIN_ACCESS_EVIDENCE_TOOL');
 const migrations=(await readdir(join(root,'db/postgres/migrations'))).filter(p=>p.endsWith('.sql'));
 const roles=(await readdir(join(root,'db/postgres/role-migrations'))).filter(p=>p.endsWith('.sql'));
 const paths=evidenceSourcePaths(migrations,roles);
 if(!paths.includes('tools/ui-review/admin-access-'+tool+'.ts'))throw Error('ADMIN_ACCESS_EVIDENCE_TOOL');
 const hashes:Record<string,string>={};for(const path of paths)hashes[path]=createHash('sha256').update(await readFile(join(root,path))).digest('hex');
 const status=(await exec('git',['--no-optional-locks','status','--porcelain=v1'],{cwd:root})).stdout;
 return {head:(await exec('git',['--no-optional-locks','rev-parse','HEAD'],{cwd:root})).stdout.trim(),dirty:!!status.trim(),statusSha256:createHash('sha256').update(status).digest('hex'),hashes,command,startedAt:new Date().toISOString(),nodeVersion:process.version,executorRole:'DEVELOPMENT_OPERATIONS'};
}
/** Injectable orchestration; tests supply synthetic state/transports, never CLI entrypoints. */
export async function executeAdminAccessSession(options:{tool:ToolName;start:EvidenceStart;target:ReviewTarget;life:ReturnType<typeof createRunLifecycle>;work:(run:ReviewRun,target:ReviewTarget,state:State)=>Promise<void>;readProtected:()=>Promise<string>;observe:(scope:ResourceScope,checkpoint?:()=>void)=>Promise<ResourceSnapshot>;verifySource:()=>Promise<boolean>}){
 const {tool,start,target,life,work}=options;
 let stage:ExecutionStage='METADATA',observed=false,before:ResourceSnapshot|undefined,after:ResourceSnapshot|undefined,scope:ResourceScope|undefined;
 const run:ReviewRun={runId:randomUUID(),passed:[],isolation:{},details:{},cleanup:[],checkpoint:life.checkpoint,step:life.step,stage,stages:['LOCK','METADATA'],...(tool==='ledger'?{assessment:{decision:'STOP' as const,missing:{migrations:[],roleMigrations:[]},reasons:['LEDGER_NOT_COMPLETED']}}:{}),check(ok,name){life.checkpoint();if(!ok){run.details!.failedCheck=name;throw Error('ADMIN_ACCESS_CHECK_FAILED');}run.passed.push(name);}};
 const enter=(next:ExecutionStage)=>{stage=next;run.stage=next;run.stages=[...run.stages!,next];};
 const outcome=await life.execute(async()=>{
  try{
   enter('LOAD_STATE');
   const state=await run.step(()=>target.load());
   // Supplied and reviewed separately. Never open the protected UI target's state.
   enter('PROTECTED_TARGET');
   const manifest=await run.step(options.readProtected);
   run.protectedManifestSha256=createHash('sha256').update(manifest).digest('hex');
   // Extractor and reader share the fixed project/port/prefix checks; no raw JSON errors.
   assertProtectedTarget(state,parseProtectedManifest(manifest));
   scope={project:state.project,containers:state.containers};
   enter('RESOURCE_BEFORE');observed=true;
   before=await run.step(()=>options.observe(scope!,life.checkpoint));
   enter('PREFLIGHT');
   const preflight:PreflightEvidence={services:[],certificates:{}};run.details!.preflight=preflight;
   await run.step(()=>withAdminPreflight(state.containers,{
    inspect:async id=>{
     life.checkpoint();
     const text=await target.docker(['inspect','--type','container','--format','{"Id":{{json .Id}},"State":{"Status":{{json .State.Status}},"Running":{{json .State.Running}},"Paused":{{json .State.Paused}},"Restarting":{{json .State.Restarting}}}}',id]);
     try{return JSON.parse(text) as unknown;}catch{throw Error('ADMIN_ACCESS_TARGET_INSPECTION_INVALID');}
    },certificates:()=>run.step(()=>target.certificates(false)),
   },preflight,async()=>{
    enter('ATTEST');await run.step(()=>target.attest(state));
    enter('WORK');await run.step(()=>work(run,target,state));
   }));
  }catch(error){run.failureStage=stage;throw error;}
 },()=>{enter('CLEANUP');return run.cleanup;});
 if(outcome.failure&&!run.failureStage)run.failureStage='CLEANUP';
 const cleanup=outcome.cleanup;
 // Only unsettled work or failed resource cleanup makes reuse unsafe. Read-only
 // observations/source checks still stop the run, but do not strand its lock.
 const reasons=cleanup.filter(c=>!c.ok).map(c=>(c.failure?.identifier==='ADMIN_ACCESS_CLEANUP_TIMEOUT'?'CLEANUP_TIMEOUT_':'CLEANUP_FAILED_')+c.name);
 if(outcome.retainLock)reasons.unshift(outcome.failure?.identifier==='ADMIN_ACCESS_DRAIN_TIMEOUT'?'WORK_DRAIN_TIMEOUT':'CLEANUP_UNSETTLED');
 const retainLock=outcome.retainLock||reasons.length>0;let terminate=outcome.retainLock;
 if(observed&&scope){
  enter('RESOURCE_AFTER');const observedAfter=await bounded(()=>options.observe(scope!),20000);
  if(observedAfter.status==='settled')after=observedAfter.value;
  else if(observedAfter.status==='timeout')terminate=true;
  run.details!.resources={before:before??null,after:after??null};
  const comparison=compareResources(before,after);run.details!.resourceComparison=comparison;
  cleanup.push({name:'resources_unchanged',ok:comparison.ok,...(observedAfter.status==='failed'?{failure:observedAfter.failure}:{})});
 }
 const source=await bounded(options.verifySource,15000);
 cleanup.push({name:'source_hashes_unchanged',ok:source.status==='settled'&&source.value===true});
 if(source.status==='timeout')terminate=true;
 run.details!.interruption=life.snapshot()??null;run.details!.lockRetained=retainLock;
 run.details!.lock={retained:retainLock,reasons,releaseReason:retainLock?null:'WORK_AND_CLEANUP_SETTLED'};
 run.details!.limitsMs={signalDrain:20000,cleanupTotal:15000,resourceAfter:20000,sourceAfter:15000,evidence:10000};
 enter('EVIDENCE');
 const failure=outcome.failure??(life.snapshot()?classifySqlFailure(Error('ADMIN_ACCESS_INTERRUPTED')):undefined);
 const report={...finishEvidence(start,run,cleanup,failure,new Date().toISOString()),evidenceFile:tool+'-evidence-'+run.runId+'.json'};
 return {report,retainLock,terminate};
}
/** A failed/unfinished evidence write makes the run unsafe to reuse, even after DB cleanup. */
export async function persistAdminEvidence(save:()=>Promise<void>,limitMs=10000){
 const saved=await bounded(save,limitMs);
 return {ok:saved.status==='settled',retainLock:saved.status!=='settled',terminate:saved.status==='timeout',reason:saved.status==='settled'?null:saved.status==='timeout'?'EVIDENCE_WRITE_TIMEOUT':'EVIDENCE_WRITE_FAILED'};
}
type OutputLine={fd:1|2;text:string};
/** Forced exit cannot depend on asynchronous pipe flushing. All text is pre-sanitized. */
export function flushAdminOutput(terminate:boolean,lines:readonly OutputLine[],io:{writeSync:(fd:1|2,bytes:Buffer)=>number;write:(fd:1|2,text:string)=>void;exit:(code:number)=>void}){
 if(!terminate){for(const line of lines)io.write(line.fd,line.text);return;}
 const write=(fd:1|2,text:string)=>{
  const bytes=Buffer.from(text+'\n');let offset=0;
  while(offset<bytes.length){const count=io.writeSync(fd,bytes.subarray(offset));if(!Number.isInteger(count)||count<1||count>bytes.length-offset)throw Error('ADMIN_ACCESS_OUTPUT_FAILED');offset+=count;}
 };
 try{for(const line of lines)write(line.fd,line.text);}catch{try{write(2,'{"event":"ADMIN_ACCESS_OUTPUT_FAILED"}');}catch{/* Closed pipes cannot be repaired; never expose the original error. */}}
 finally{io.exit(1);}
}
export async function runAdminAccess(tool:ToolName,work:(run:ReviewRun,target:ReviewTarget,state:State)=>Promise<void>):Promise<void>{
 let stage:ExecutionStage='ENVIRONMENT',retainLock=false,terminate=false,life:ReturnType<typeof createRunLifecycle>|undefined;
 const output:OutputLine[]=[],lockReasons:string[]=[];
 try{
  assertNodeOptionsAbsent(process.env);
  process.umask(0o077);if(process.argv.length!==2)throw Error('ADMIN_ACCESS_USAGE');
  life=createRunLifecycle(process);const activeLife=life,target=createReviewTarget('admin-access');stage='LOCK';
  await withWorkspaceLock(target.root,()=>withAdminRunLock(target.dir,async()=>{
   stage='METADATA';const start=await activeLife.step(()=>metadata(target.root,tool));
   const result=await executeAdminAccessSession({tool,start,target,life:activeLife,work,
    readProtected:()=>privateRead(join(target.dir,'protected-target.json')),
    observe:(scope,checkpoint)=>captureResources({docker:target.docker,launchd:()=>target.command('launchctl',['list'])},checkpoint,scope),
    verifySource:async()=>sameSourceEvidence(start,await metadata(target.root,tool)),
   });
   retainLock=result.retainLock;terminate=result.terminate;stage='EVIDENCE';
   lockReasons.push(...(result.report.details.lock as {reasons:string[]}).reasons);
   const saved=await persistAdminEvidence(()=>privateWrite(join(target.dir,result.report.evidenceFile),JSON.stringify(result.report)));
   if(!saved.ok){retainLock=true;terminate||=saved.terminate;lockReasons.push(saved.reason!);throw Error('ADMIN_ACCESS_'+saved.reason);}
   output.push({fd:1,text:JSON.stringify(summarizeEvidence(result.report))});process.exitCode=result.report.exitCode;
   // A late signal cannot turn a successful report into a successful process exit.
   if(activeLife.snapshot()&&result.report.exitCode===0)throw Error('ADMIN_ACCESS_LATE_SIGNAL');
   stage='UNLOCK';
  },()=>retainLock),()=>retainLock);
 }catch(error){output.push({fd:2,text:JSON.stringify({event:'ADMIN_ACCESS_TOOL_FAILED',tool,stage,failure:classifySqlFailure(error),decision:'STOP',lockRetained:retainLock,lockReasons})});process.exitCode=1;}
 finally{if(life?.snapshot())process.exitCode=1;life?.dispose();}
 // Flush before a forced exit, including read-only observation timeouts with a released lock.
 flushAdminOutput(terminate,output,{writeSync:(fd,bytes)=>writeSync(fd,bytes),write:(fd,text)=>{if(fd===1)console.log(text);else console.error(text);},exit:code=>process.exit(code)});
}
