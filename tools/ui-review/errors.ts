/** Diagnostics are allowlisted data, never raw messages, arguments, output, or stacks. */
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {checkDirectory,privateWrite} from './files.ts';
const codes=new Set(['UI23_SECOND_ORG_TARGET','UI23_SECOND_ORG_RUNTIME','UI23_SECOND_ORG_EXISTS','UI23_SECOND_ORG_FAILED','UI23_TARGET_SCOPE','UI23_RECOVERY_WARNINGS','ADMIN_ACCESS_GENERATION_RESERVATIONS','ADMIN_ACCESS_GENERATION_IDENTITY','ADMIN_ACCESS_GENERATION_COLLISION','ADMIN_ACCESS_RECOVERY_RESOURCES','ADMIN_ACCESS_NODE_OPTIONS','UI23_RECOVERY_STOP_UNCERTAIN','UI23_RECOVERY_PREPARE_FAILED','UI23_RECOVERY_ARCHIVE_FAILED','UI23_RECOVERY_FRESH_TARGET','UI23_RECOVERY_CONTAINER','UI23_RECOVERY_VOLUME','UI23_RECOVERY_NETWORK','UI23_RECOVERY_IMAGE','UI23_RECOVERY_RUNTIME','UI23_RECOVERY_LOCK','UI23_RECOVERY_BLOCKED','UI23_RECOVERY_NOT_STOPPED','UI23_RECOVERY_APPROVAL_REQUIRED','UI23_RECOVERY_CHANGED','UI23_RECOVERY_FILES','UI23_RECOVERY_INVENTORY','UI23_RECOVERY_ARCHIVE_EXISTS','UI23_RECOVERY_ARCHIVE_CHANGED','UI23_RECOVERY_NO_TARGET','UI23_RECOVERY_CERTIFICATES','UI23_RECOVERY_RESOURCE_MISSING',"UI23_ALREADY_EXISTS", "UI23_API_EXIT", "UI23_API_START", "UI23_API_STOP_TIMEOUT", "UI23_BOOTSTRAP_NOT_EMPTY", "UI23_BUILD_PATH", "UI23_BUSY", "UI23_COMMAND", "UI23_COMMAND_FAILED", "UI23_COMPOSE_DRIFT", "UI23_CONTAINER", "UI23_CONTAINER_EXISTS", "UI23_CONTROL", "UI23_CONTROL_EXISTS", "UI23_DATABASE_IDENTITY", "UI23_DATABASE_START", "UI23_DIRECTORY", "UI23_DOCKER_ENDPOINT", "UI23_FILE_DRIFT", "UI23_IMAGE_EXISTS", "UI23_INCOMPLETE", "UI23_NETWORK", "UI23_NETWORK_EXISTS", "UI23_NOT_EMPTY", "UI23_NOT_PREPARED", "UI23_PORT_COLLISION", "UI23_PREPARE_BOOTSTRAP_FAILED", "UI23_PREPARE_CERTIFICATES_FAILED", "UI23_PREPARE_CONFIGURATION_FAILED", "UI23_PREPARE_CONTAINERS_FAILED", "UI23_PREPARE_DATABASE_FAILED", "UI23_PREPARE_MIGRATIONS_FAILED", "UI23_PREPARE_PREFLIGHT_FAILED", "UI23_PREPARE_SECRETS_FAILED", "UI23_PREPARE_STORAGE_FAILED", "UI23_PREPARE_VOLUMES_FAILED", "UI23_PRIVATE_FILE", "UI23_ROLE", "UI23_RUNTIME", "UI23_RUNTIME_EXISTS", "UI23_RUNTIME_STOP_PENDING", "UI23_S3_START", "UI23_SECRET", "UI23_STATE", "UI23_TLS_EXPIRED", "UI23_TOOL_FAILED", "UI23_VOLUME", "UI23_VOLUME_EXISTS", "UI23_WEB_BUILD"]);

const reasons=new Set(['ENOENT','EACCES','EPERM','EEXIST','EADDRINUSE','ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOSPC','EPIPE','CERT_HAS_EXPIRED','CERT_NOT_YET_VALID','DEPTH_ZERO_SELF_SIGNED_CERT','UNABLE_TO_VERIFY_LEAF_SIGNATURE','ERR_TLS_CERT_ALTNAME_INVALID','ERR_CHILD_PROCESS_STDIO_MAXBUFFER','23505','23503','28P01','42501','42P01','42710','53300','57P01']);
const signals=new Set(['SIGTERM','SIGKILL','SIGINT','SIGABRT']);
export type Diagnostic={code:string;reason?:string;exitCode?:number;signal?:string;program?:'docker'|'openssl'|'other';category?:string;archive?:string;cause?:Diagnostic};
class ReviewFailure extends Error{
 readonly report:Diagnostic;
 constructor(report:Diagnostic){super(report.code,{cause:report.cause?new ReviewFailure(report.cause):undefined});this.report=Object.freeze(report);}
}
function trim(report:Diagnostic,depth:number):Diagnostic{if(depth>=5)return {code:'UI23_TOOL_FAILED'};return {...report,...(report.cause?{cause:trim(report.cause,depth+1)}:{})};}
export function diagnostic(error:unknown,depth=0):Diagnostic{
 if(depth>=5)return {code:'UI23_TOOL_FAILED'};
 if(error instanceof ReviewFailure)return trim(error.report,depth);
 const e=(error&&typeof error==='object'?error:{}) as {message?:unknown;code?:unknown;signal?:unknown;cause?:unknown};
 const result:Diagnostic={code:typeof e.message==='string'&&codes.has(e.message)?e.message:'UI23_TOOL_FAILED'};
 if(typeof e.code==='string'&&reasons.has(e.code))result.reason=e.code;
 if(typeof e.code==='number'&&Number.isInteger(e.code)&&e.code>=0&&e.code<=255)result.exitCode=e.code;
 if(typeof e.signal==='string'&&signals.has(e.signal))result.signal=e.signal;
 if(e.cause!==undefined)result.cause=diagnostic(e.cause,depth+1);
 return result;
}
export function failure(code:string,cause:unknown):Error{return new ReviewFailure({code:codes.has(code)?code:'UI23_TOOL_FAILED',cause:diagnostic(cause)});}
export function commandFailure(bin:string,error:unknown):Error{
 const report:Diagnostic={code:'UI23_COMMAND_FAILED',program:bin==='docker'||bin==='openssl'?bin:'other',cause:diagnostic(error)};
 const e=(error&&typeof error==='object'?error:{}) as {stderr?:unknown;killed?:unknown};
 // Recognize a few useful command failures, but never retain matching text.
 const stderr=typeof e.stderr==='string'?e.stderr.slice(0,8*1024*1024).toLowerCase():'';
 if(e.killed===true)report.category='COMMAND_TERMINATED';
 else if(stderr.includes('cannot connect to the docker daemon')||stderr.includes('is the docker daemon running'))report.category='DOCKER_UNAVAILABLE';
 else if(stderr.includes('no such image'))report.category='DOCKER_IMAGE_MISSING';
 else if(stderr.includes('port is already allocated')||stderr.includes('address already in use'))report.category='PORT_IN_USE';
 else if(stderr.includes('permission denied'))report.category='PERMISSION_DENIED';
 return new ReviewFailure(report);
}
export async function recordFailure(base:string,action:string,error:unknown):Promise<string>{
 await checkDirectory(base);const dir=join(base,'ui-review-errors');
 try{await mkdir(dir,{mode:0o700});}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;}
 await checkDirectory(dir);
 const id=randomUUID(),safeAction=['prepare','up','serve','status','stop','recover-stop','recreate','prepare-second-org'].includes(action)?action:'invalid';
 await privateWrite(join(dir,id+'.json'),JSON.stringify({version:1,id,at:new Date().toISOString(),action:safeAction,error:diagnostic(error)})+'\n');return id;
}

export function recoveryFailure(code:'UI23_RECOVERY_PREPARE_FAILED'|'UI23_RECOVERY_ARCHIVE_FAILED',archive:string,error:unknown):Error{
 const report:Diagnostic={code,cause:diagnostic(error)};
 if(/^(?:ui23-review-history|admin-access-integration-history)\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\/target$/.test(archive))report.archive=archive;
 return new ReviewFailure(report);
}
