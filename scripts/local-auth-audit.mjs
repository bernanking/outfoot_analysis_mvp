// Real Auth hook verification without restarting or reconfiguring the user's Auth container.
// Only a temporary instance of the already installed image, on the same local DB/network.
import { spawnSync } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isLocalDbUrl } from './local-supabase.mjs';
const original='supabase_auth_outfoot_analysis_mvp',network='supabase_network_outfoot_analysis_mvp';
function command(prefix,args){
 const r=spawnSync('docker',[...prefix,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:20000,maxBuffer:2*1024*1024});
 if(r.status!==0||r.error)throw new Error('LOCAL_AUTH_DOCKER_OPERATION_FAILED');return r.stdout.trim();
}
export async function startLocalAuditAuth({rateLimit,faultHook=false}={}){
 const endpoint=JSON.parse(command([],['context','inspect','--format','{{json .Endpoints.docker.Host}}']));
 if(typeof endpoint!=='string'||!/^unix:\/\/\//.test(endpoint))throw new Error('LOCAL_DOCKER_REQUIRED');
 const prefix=['--host',endpoint],inspect=()=>JSON.parse(command(prefix,['inspect',original]))[0],before=inspect();
 if(!before.State.Running||before.Config.Labels?.['com.supabase.cli.project']!=='outfoot_analysis_mvp'||!/^public\.ecr\.aws\/supabase\/gotrue:v[\d.]+$/.test(before.Config.Image)||!before.NetworkSettings.Networks[network])throw new Error('LOCAL_AUTH_IDENTITY_MISMATCH');
 const fingerprint=()=>createHash('sha256').update(JSON.stringify(inspect().Config)).digest('hex'),expected=fingerprint();
 const name=`outfoot-t16-auth-${randomUUID()}`,dir=mkdtempSync(join(tmpdir(),'outfoot-auth-audit-'));let created=false;
 const stop=async()=>{if(created){command(prefix,['rm','--force',name]);created=false;}rmSync(dir,{recursive:true,force:true});if(fingerprint()!==expected||!inspect().State.Running)throw new Error('ORIGINAL_AUTH_CHANGED');};
 try{
  const changes={GOTRUE_HOOK_PASSWORD_VERIFICATION_ATTEMPT_ENABLED:'true',GOTRUE_HOOK_PASSWORD_VERIFICATION_ATTEMPT_URI:'pg-functions://postgres/public/hook_password_verification_attempt',GOTRUE_DB_CLEANUP_ENABLED:'false',GOTRUE_LOG_LEVEL:'error',PORT:'9999'};
  if(faultHook)changes.GOTRUE_HOOK_PASSWORD_VERIFICATION_ATTEMPT_URI='pg-functions://postgres/public/t16_auth_test_hook';
  if(rateLimit!==undefined){if(!Number.isInteger(rateLimit)||rateLimit<1||rateLimit>30)throw new Error('INVALID_TEST_RATE_LIMIT');changes.GOTRUE_RATE_LIMIT_TOKEN_REFRESH=String(rateLimit);changes.GOTRUE_RATE_LIMIT_HEADER='X-Outfoot-Test-IP';}
  const env=[...before.Config.Env.filter(line=>!(line.split('=',1)[0] in changes)),...Object.entries(changes).map(([k,v])=>`${k}=${v}`)];
  if(env.some(line=>/[\r\n]/.test(line)))throw new Error('UNSUPPORTED_MULTILINE_ENV');
  const file=join(dir,'auth.env');writeFileSync(file,env.join('\n')+'\n',{mode:0o600});
  command(prefix,['create','--name',name,'--pull=never','--network',network,'--publish','127.0.0.1::9999','--log-driver=none','--label','outfoot.t16-auth-fixture=true','--env-file',file,before.Config.Image]);created=true;
  rmSync(file);command(prefix,['start',name]);
  const current=JSON.parse(command(prefix,['inspect',name]))[0],port=current.NetworkSettings.Ports['9999/tcp']?.[0]?.HostPort;
  if(!/^\d+$/.test(port??''))throw new Error('LOCAL_AUTH_PORT_UNAVAILABLE');
  const baseUrl=`http://127.0.0.1:${port}`;
  const authDbUrl=(localDbUrl)=>{if(!isLocalDbUrl(localDbUrl))throw new Error('LOCAL_DB_REQUIRED');const value=before.Config.Env.find(v=>/^(?:GOTRUE_DB_DATABASE_URL|DATABASE_URL)=/.test(v));if(!value)throw new Error('AUTH_DB_CONFIG_UNAVAILABLE');const source=new URL(value.slice(value.indexOf('=')+1)),target=new URL(localDbUrl);if(source.username!=='supabase_auth_admin')throw new Error('AUTH_DB_ROLE_MISMATCH');target.username=source.username;target.password=source.password;return target.href;};
  for(let n=0;n<60;n++){try{const r=await fetch(`${baseUrl}/health`,{signal:AbortSignal.timeout(1000)});if(r.ok)return{baseUrl,image:before.Config.Image,authDbUrl,stop};}catch{/* bounded readiness poll */}await new Promise(r=>setTimeout(r,250));}
  throw new Error('LOCAL_AUTH_NOT_READY');
 }catch(e){await stop();throw e;}
}
