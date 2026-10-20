/** M06C owned synthetic backups only. No endpoint, input dump, or credentials CLI. */
import assert from 'node:assert/strict';
import {open,mkdir,readFile,writeFile,readdir,unlink,rename,realpath,appendFile,statfs,lstat} from 'node:fs/promises';
import {constants} from 'node:fs';
import {spawn} from 'node:child_process';
import {randomUUID,randomBytes,createHmac} from 'node:crypto';
import {join} from 'node:path';
import {GetObjectCommand,PutObjectCommand,ListObjectsV2Command} from '@aws-sdk/client-s3';
import {sourceTarget as source,type State} from './target.ts';
import {createContainerTarget,type ContainerTarget} from './target-factory.ts';
import {root,dbRoot} from '../../db/postgres/tools/mapping.ts';
import {migrationFiles} from '../../db/postgres/tools/migrate.ts';
import {artifact,readArtifact,seal,unseal,sha,type Artifact} from './restore-manifest.ts';
export type Control={batch:string;key:string;sourceToken:string;targetToken?:string;phase:string;startedAt:string};
export type Inventory={tables:{name:string;count:number;hash:string}[];catalog:string;roles:{name:string;sha256:string;applied_at:unknown}[]};
export type Manifest={batch:string;state:'COMPLETE';source:{token:string;systemId:string;images:Record<string,string>};cutoff:string;completedAt:string;artifacts:Artifact[];files:{path:string;bucket:string;key:string;checksum:string;bytes:number}[];inventory:Inventory;orgs:string[];migrations:{name:string;sha256:string}[];keyRequirements:string[];toolVersion:string};
export function createRestoreSuite(slot:'restore'|'history'){
const restored=createContainerTarget(slot),controlDir=join(root,slot==='restore'?'.local/restore-m06c-control':'.local/restore-m06c-history-control');
async function privateWrite(path:string,value:unknown){const temp=path+'.new';const f=await open(temp,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);try{await f.writeFile(JSON.stringify(value));await f.sync();}finally{await f.close();}await rename(temp,path);}
async function loadControl():Promise<Control>{return JSON.parse(await source.privateRead(join(controlDir,'control.json')));}
const bundle=(c:Control)=>{if(!/^[a-f0-9-]{36}$/.test(c.batch))throw Error('M06C_BATCH');return join(controlDir,c.batch);};
async function initialize(s:State){
 await source.attest(s);let previous:Control|undefined;
 try{await mkdir(controlDir,{mode:0o700});}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;previous=await loadControl();}
 const st=await lstat(controlDir);if(await realpath(controlDir)!==controlDir||!st.isDirectory()||st.uid!==process.getuid?.()||(st.mode&0o077))throw Error('M06C_PATH');
 if(previous){if(previous.sourceToken!==s.token||!['PREPARING','CLEANED'].includes(previous.phase)||(await readdir(bundle(previous))).length!==0)throw Error('M06C_EXISTING_RUN');if(previous.phase==='PREPARING')return previous;}
 const c:Control={batch:randomUUID(),key:randomBytes(32).toString('hex'),sourceToken:s.token,phase:'PREPARING',startedAt:new Date().toISOString()};await privateWrite(join(controlDir,'control.json'),c);await mkdir(bundle(c),{mode:0o700});return c;
}
async function phase(c:Control,value:string){c.phase=value;await privateWrite(join(controlDir,'control.json'),c);}
async function stopped(t:ContainerTarget,s:State,services=Object.keys(s.containers)){
 await t.attest(s);for(const service of services){const [d]=JSON.parse(await t.docker(['inspect',s.containers[service]!]));if(d.State.Running)throw Error('M06C_EXPECTED_STOPPED');}
}
async function inventory(t:ContainerTarget,s:State,catalogCapture?:(rows:{kind:string;value:string}[])=>void):Promise<Inventory>{
 const sql=await t.connect(s);try{
 const tables=await sql`select quote_ident(schemaname)||'.'||quote_ident(tablename) as name from pg_tables where schemaname in('public','staff_auth','staff_auth_audit','file_storage','outfoot_migrations') order by 1`;
 const rows=[];for(const table of tables){const [r]=await sql.unsafe(`select count(*)::int count,encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text)::text,'[]'),'UTF8')),'hex') hash from ${table.name} t`);rows.push({name:table.name,count:r!.count,hash:r!.hash});}
 const schema=await sql`select kind,value from (
 select 'table' kind,jsonb_build_array(n.nspname,c.relname,pg_get_userbyid(c.relowner),c.relrowsecurity,c.relforcerowsecurity,(select jsonb_agg(a::text order by a::text) from unnest(coalesce(c.relacl,acldefault(case when c.relkind='S' then 'S'::"char" else 'r'::"char" end,c.relowner))) a))::text value from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in('public','staff_auth','staff_auth_audit','file_storage','outfoot_migrations') and c.relkind in('r','S')
 union all select 'function',jsonb_build_array(n.nspname,p.proname,pg_get_functiondef(p.oid),pg_get_userbyid(p.proowner),p.proacl::text)::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','staff_auth','staff_auth_audit','file_storage')
 union all select 'trigger',jsonb_build_array(pg_get_triggerdef(t.oid),t.tgenabled)::text from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal and n.nspname in('public','staff_auth','staff_auth_audit','file_storage')
 union all select 'constraint',jsonb_build_array(n.nspname,c.conname,pg_get_constraintdef(c.oid,true))::text from pg_constraint c join pg_namespace n on n.oid=c.connamespace where n.nspname in('public','staff_auth','staff_auth_audit','file_storage')
 union all select 'index',jsonb_build_array(schemaname,indexname,indexdef)::text from pg_indexes where schemaname in('public','staff_auth','staff_auth_audit','file_storage','outfoot_migrations')
 union all select 'default',jsonb_build_array(pg_get_userbyid(d.defaclrole),coalesce(n.nspname,''),d.defaclobjtype,d.defaclacl::text)::text from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace
 ) v order by kind,value`;
 catalogCapture?.(Array.from(schema,r=>({kind:String(r.kind),value:String(r.value)})));
 const roles=Array.from(await sql`select name,sha256,applied_at from outfoot_control.role_migrations order by name`,r=>({name:String(r.name),sha256:String(r.sha256),applied_at:new Date(r.applied_at).toISOString()})) as Inventory['roles'];
 return {tables:rows,catalog:sha(JSON.stringify(schema)),roles};
 }finally{await sql.end({timeout:2});}
}
/** stdout/stdin is an owned private FD, never tool output. stderr is discarded safely. */
async function pgFile(s:State,args:string[],path:string,direction:'read'|'write'){
 const f=await open(path,direction==='write'?constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY|constants.O_NOFOLLOW:constants.O_RDONLY|constants.O_NOFOLLOW,0o600);
 try{await new Promise<void>((resolve,reject)=>{const child=spawn('docker',['exec',...(direction==='read'?['-i']:[]),s.containers.postgres!,...args],{stdio:direction==='write'?['ignore',f.fd,'ignore']:[f.fd,'ignore','ignore']});const timer=setTimeout(()=>{child.kill('SIGTERM');reject(Error('M06C_PG_TIMEOUT'));},120000);child.once('error',()=>{clearTimeout(timer);reject(Error('M06C_PG_IO'));});child.once('exit',code=>{clearTimeout(timer);if(code===0)resolve();else reject(Error('M06C_PG_OPERATION'));});});if(direction==='write')await f.sync();}finally{await f.close();}
}
async function makeBackup(c:Control,s:State,orgs:string[]){
 await source.attest(s);assert.equal(c.sourceToken,s.token);await stopped(source,s,['api','worker','worker2']);
 const sql=await source.connect(s);try{const actual=Array.from(await sql`select id::text from organizations order by id`,r=>r.id);assert.deepEqual(actual,[...orgs].sort());for(const org of orgs){const e=JSON.parse(await source.privateRead(join(source.dir,'fixture-'+org+'.json')));assert.equal(createHmac('sha256',s.authSecret).update(e.body).digest('hex'),e.signature);assert.deepEqual(JSON.parse(e.body),{target:s.token,org});}}finally{await sql.end({timeout:2});}
 await privateWrite(join(source.dir,'restore-fence.json'),{batch:c.batch,source:s.token});
 const cutoff=new Date().toISOString(),before=await inventory(source,s),path=bundle(c),files:Manifest['files']=[];
 await pgFile(s,['pg_dump','-U','outfoot_bootstrap','-d','outfoot_m02a','-Fc','--exclude-schema=outfoot_control'],join(path,'database.dump'),'write');
 await privateWrite(join(path,'synthetic-keys.json'),{batch:c.batch,phoneEncryption:s.phoneEncryption,phoneLookup:s.phoneLookup,authSecret:s.authSecret});
 const client=await source.s3Client(s);try{for(const bucket of Object.values(source.buckets)){
 let continuation:string|undefined;do{const list=await client.send(new ListObjectsV2Command({Bucket:bucket,ContinuationToken:continuation}));for(const item of list.Contents??[]){const key=item.Key!;if(!orgs.some(org=>key.startsWith(org+'/')))throw Error('M06C_UNOWNED_OBJECT');const r=await client.send(new GetObjectCommand({Bucket:bucket,Key:key}));if(!r.Body||Number(r.ContentLength)>11*1024*1024)throw Error('M06C_OBJECT_LIMIT');const bytes=await r.Body.transformToByteArray();if(bytes.length>11*1024*1024)throw Error('M06C_OBJECT_LIMIT');const name='object-'+files.length+'.bin';await writeFile(join(path,name),bytes,{flag:'wx',mode:0o600});files.push({path:name,bucket,key,checksum:sha(bytes),bytes:bytes.length});}continuation=list.NextContinuationToken;}while(continuation);
 }}finally{client.destroy();}
 // All history locations, including removed/deleted files, must have actual bytes.
 const db=await source.connect(s);try{const refs=await db`select bucket,object_key,checksum,size_bytes from file_storage.locations`;for(const ref of refs){const file=files.find(f=>f.bucket===ref.bucket&&f.key===ref.object_key);if(!file||file.checksum!==ref.checksum||file.bytes!==ref.size_bytes)throw Error('M06C_REFERENCED_FILE');}}finally{await db.end({timeout:2});}
 assert.deepEqual(await inventory(source,s),before);
 const artifacts=await Promise.all(['database.dump','synthetic-keys.json',...files.map(f=>f.path)].map(name=>artifact(path,name)));
 const m:Manifest={batch:c.batch,state:'COMPLETE',source:{token:s.token,systemId:s.systemId,images:s.images},cutoff,completedAt:new Date().toISOString(),artifacts,files,inventory:before,orgs,migrations:(await migrationFiles()).map(f=>({name:f.name,sha256:f.sha256})),keyRequirements:['phoneEncryption:AES-256-GCM','phoneLookup:HMAC-SHA256','authSecret:restore-then-revoke-sessions'],toolVersion:'M06C-2'};
 await privateWrite(join(path,'manifest.json'),seal(m,c.key));await phase(c,'BACKUP_COMPLETE');return m;
}
async function validateBackup(c:Control){
 const path=bundle(c),m=unseal<Manifest>(JSON.parse(await source.privateRead(join(path,'manifest.json'))),c.key);
 if(m.batch!==c.batch||m.source.token!==c.sourceToken||!['M06C-1','M06C-2'].includes(m.toolVersion))throw Error('M06C_BATCH');
 assert.deepEqual(m.migrations,(await migrationFiles()).map(f=>({name:f.name,sha256:f.sha256})));
 const names=new Set<string>();for(const a of m.artifacts){if(names.has(a.path))throw Error('M06C_DUPLICATE_ARTIFACT');names.add(a.path);await readArtifact(path,a);}if(!names.has('database.dump')||!names.has('synthetic-keys.json'))throw Error('M06C_MISSING_ARTIFACT');
 const keys=JSON.parse((await readArtifact(path,m.artifacts.find(a=>a.path==='synthetic-keys.json')!)).toString());if(keys.batch!==c.batch)throw Error('M06C_KEY_BATCH');
 for(const f of m.files){if(!Object.values(source.buckets).includes(f.bucket)||!m.orgs.some(org=>f.key.startsWith(org+'/'))||!names.has(f.path)||m.artifacts.find(a=>a.path===f.path)!.sha256!==f.checksum)throw Error('M06C_FILE_MANIFEST');}
 return m;
}
async function roles(){return Promise.all((await readdir(join(dbRoot,'role-migrations'))).filter(n=>n.endsWith('.sql')).sort().map(async name=>{const text=await readFile(join(dbRoot,'role-migrations',name),'utf8');return {name,sha256:sha(text),statements:text.replace(/--[^\n]*/g,'').split(';').map(s=>s.trim()).filter(Boolean)};}));}
async function applyRestore(c:Control,s:State,syntheticFailure?:'before-commit'){
 const m=await validateBackup(c),src=await source.load();await stopped(source,src);await restored.attest(s);await stopped(restored,s,['api','worker','worker2']);
 if(m.source.systemId!==src.systemId||m.source.images.postgres!==s.images.postgres)throw Error('M06C_VERSION_IDENTITY');
 const needed=m.artifacts.reduce((n,a)=>n+a.bytes,0)*5+16*1024*1024,space=await statfs(restored.dir);if(space.bavail*space.bsize<needed)throw Error('M06C_CAPACITY');
 const df=await restored.docker(['exec',s.containers.postgres!,'df','-Pk','/var/lib/postgresql/data']);const available=Number(df.trim().split('\n').at(-1)!.trim().split(/\s+/)[3])*1024;if(!Number.isFinite(available)||available<needed)throw Error('M06C_CAPACITY');
 if(s.token===src.token||s.systemId===src.systemId||s.project===src.project)throw Error('M06C_NOT_INDEPENDENT');
 if(c.targetToken&&c.targetToken!==s.token)throw Error('M06C_TARGET_CHANGED');c.targetToken=s.token;
 const sql=await restored.connect(s);try{
 const version=await sql`select current_setting('server_version_num') v`;if(version[0]!.v!=='170011')throw Error('M06C_POSTGRES_VERSION');
 const exists=await sql`select to_regclass('outfoot_control.restore_receipt') as value`;
 if(exists[0]!.value){const [r]=await sql`select batch,manifest_hash from outfoot_control.restore_receipt`;if(r?.batch!==c.batch||r.manifest_hash!==sha(JSON.stringify(m)))throw Error('M06C_RESTORE_CONFLICT');await sql`grant select,update,usage on sequence public.ai_job_events_sequence_seq,public.footprint_job_events_sequence_seq to outfoot_owner`;await phase(c,'DATABASE_RESTORED');return m;}
 const rows=await sql`select count(*)::int n from pg_tables where schemaname not in('pg_catalog','information_schema','outfoot_control')`;if(rows[0]!.n!==0)throw Error('M06C_TARGET_NOT_EMPTY');
 const fs=await roles();assert.deepEqual(fs.map(f=>({name:f.name,sha256:f.sha256})),m.inventory.roles.map(f=>({name:f.name,sha256:f.sha256})));
 for(const f of fs)for(const stmt of f.statements)if(/^create role /i.test(stmt)){const name=stmt.split(' ')[2]!;if(!(await sql`select 1 from pg_roles where rolname=${name}`).length)await sql.unsafe(stmt);}
 }finally{await sql.end({timeout:2});}
 await phase(c,'RESTORING_DATABASE');
 // One DB transaction; original ownership/ACL preserved. public exists in every new PG DB.
 const input=await open(join(bundle(c),'database.dump'),constants.O_RDONLY|constants.O_NOFOLLOW),scriptPath=join(restored.dir,'restore.sql');
 const output=await open(scriptPath,constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY|constants.O_NOFOLLOW,0o600);
 try{await new Promise<void>((resolve,reject)=>{const child=spawn('docker',['exec','-i',s.containers.postgres!,'pg_restore','--file=-'],{stdio:[input.fd,output.fd,'ignore']});child.once('error',()=>reject(Error('M06C_DUMP_CONVERSION')));child.once('exit',code=>code===0?resolve():reject(Error('M06C_DUMP_CONVERSION')));});await output.sync();}finally{await input.close();await output.close();}
 const quote=(v:unknown)=>"'"+String(v).replaceAll("'","''")+"'";
 const post=(await roles()).flatMap(f=>f.statements.filter(stmt=>!/^create (role|schema) /i.test(stmt)));
 post.push('grant select,update,usage on sequence public.ai_job_events_sequence_seq,public.footprint_job_events_sequence_seq to outfoot_owner');
 post.push('create table outfoot_control.role_migrations(name text primary key,sha256 text not null,applied_at timestamptz not null)');
 for(const r of m.inventory.roles)post.push(`insert into outfoot_control.role_migrations values(${quote(r.name)},${quote(r.sha256)},${quote(r.applied_at)})`);
 post.push('create table outfoot_control.restore_receipt(batch uuid primary key,manifest_hash text not null,restored_at timestamptz not null default now())',`insert into outfoot_control.restore_receipt(batch,manifest_hash) values(${quote(c.batch)},${quote(sha(JSON.stringify(m)))})`,'revoke all on all tables in schema outfoot_control from public');
 await appendFile(scriptPath,'\n'+post.join(';\n')+';\n'+(syntheticFailure==='before-commit'?'select 1/0;\n':''));
 try{await pgFile(s,['psql','-X','-U','outfoot_bootstrap','-d','outfoot_m02a','--single-transaction','--set=ON_ERROR_STOP=1','--file=-'],scriptPath,'read');}finally{await unlink(scriptPath);}
 await phase(c,'DATABASE_RESTORED');return m;
}
async function restoreObjects(c:Control,s:State,syntheticStopAfter?:number){
 const m=await validateBackup(c);await stopped(source,await source.load());await restored.attest(s);await stopped(restored,s,['api','worker','worker2']);
 // Bootstrap bucket preparation requires existing schema and receipt, never app start.
 const keys=JSON.parse((await readArtifact(bundle(c),m.artifacts.find(a=>a.path==='synthetic-keys.json')!)).toString());
 Object.assign(s,{phoneEncryption:keys.phoneEncryption,phoneLookup:keys.phoneLookup,authSecret:keys.authSecret});
 const definition=JSON.parse(await restored.privateRead(join(restored.dir,'compose.json')));Object.assign(definition.services.api.environment,{OUTFOOT_PHONE_ENCRYPTION_KEY:s.phoneEncryption,OUTFOOT_PHONE_LOOKUP_KEY:s.phoneLookup});const body=JSON.stringify(definition);s.composeHash=sha(body);await writeFile(join(restored.dir,'compose.json'),body,{mode:0o600});await restored.save(s);
 await restored.compose(s,['create','--force-recreate','api','worker','worker2']);await restored.recordContainers(s);await restored.prepare(s);
 let copied=0;const client=await restored.s3Client(s);try{for(const f of m.files){const bytes=await readArtifact(bundle(c),m.artifacts.find(a=>a.path===f.path)!);try{await client.send(new PutObjectCommand({Bucket:f.bucket,Key:f.key,Body:bytes,IfNoneMatch:'*',ContentType:'image/png'}));}catch(e){if((e as {$metadata?:{httpStatusCode?:number}}).$metadata?.httpStatusCode!==412)throw Error('M06C_OBJECT_WRITE',{cause:e});}const r=await client.send(new GetObjectCommand({Bucket:f.bucket,Key:f.key}));if(!r.Body||sha(await r.Body.transformToByteArray())!==f.checksum)throw Error('M06C_OBJECT_READBACK');if(++copied===syntheticStopAfter)throw Error('M06C_SYNTHETIC_COPY_STOP');}}finally{client.destroy();}
 await phase(c,'OBJECTS_RESTORED');
}
async function allowApi(c:Control,s:State){
 const m=await validateBackup(c);await stopped(source,await source.load());await compareInventory(c,s,m);await verifyKeys(s);await verifyObjects(c,s);
 const sql=await restored.connect(s);let sessions:number;try{sessions=await sql.begin(async tx=>{const rows=await tx`delete from staff_auth.session returning id`;return rows.length;});}finally{await sql.end({timeout:2});}
 await privateWrite(join(restored.dir,'execution.json'),{target:s.token,batch:c.batch,state:'VERIFIED',workerAllowed:false,revokedSessions:sessions});await phase(c,'VERIFIED');await restored.waitServices(s);await restored.compose(s,['start','api']);return sessions;
}
async function releaseFence(c:Control){const s=await source.load();await source.attest(s);const fence=JSON.parse(await source.privateRead(join(source.dir,'restore-fence.json')));if(fence.batch!==c.batch||fence.source!==s.token)throw Error('M06C_FENCE');const target=await restored.load();await stopped(restored,target);await unlink(join(source.dir,'restore-fence.json'));}
async function removeBundle(c:Control){await validateBackup(c);const path=bundle(c);const m=await validateBackup(c);for(const a of m.artifacts){await readArtifact(path,a);await unlink(join(path,a.path));}await unlink(join(path,'manifest.json'));await phase(c,'SENSITIVE_BACKUP_REMOVED');}

async function verifyKeys(s:State,keys={phoneEncryption:s.phoneEncryption,phoneLookup:s.phoneLookup}){
 const {createWebCryptoPhoneProtector,parsePhoneKey}=await import('../../packages/api-core/src/modules/patients/phoneProtection.ts');
 const encryptionKey=parsePhoneKey(keys.phoneEncryption),lookupKey=parsePhoneKey(keys.phoneLookup);if(!encryptionKey||!lookupKey)throw Error('M06C_KEY_MISSING');
 const protector=createWebCryptoPhoneProtector({encryptionKey,lookupKey}),db=await restored.connect(s);let count=0;
 try{const rows=await db`select id,organization_id,phone_encrypted,phone_lookup_hash from patients where phone_encrypted is not null`;if(!rows.length)throw Error('M06C_KEY_PROOF_EMPTY');for(const r of rows){const phone=await protector.decrypt({organizationId:r.organization_id,patientId:r.id,encrypted:r.phone_encrypted});if(await protector.lookupHash({organizationId:r.organization_id,phone})!==r.phone_lookup_hash)throw Error('M06C_LOOKUP_KEY_MISMATCH');count++;}return count;}finally{await db.end({timeout:2});}
}

async function verifyObjects(c:Control,s:State){const m=await validateBackup(c),client=await restored.s3Client(s);try{for(const f of m.files){const r=await client.send(new GetObjectCommand({Bucket:f.bucket,Key:f.key}));if(!r.Body||Number(r.ContentLength)!==f.bytes||sha(await r.Body.transformToByteArray())!==f.checksum)throw Error('M06C_RESTORED_OBJECT');}}finally{client.destroy();}}

async function compareInventory(c:Control,s:State,m:Manifest){const actual=await inventory(restored,s);assert.deepEqual(actual.tables,m.inventory.tables);assert.deepEqual(actual.roles,m.inventory.roles);let expected=m.inventory.catalog;if(m.toolVersion==='M06C-1'){const proof=unseal<{batch:string;manifestHash:string;catalog:string}>(JSON.parse(await source.privateRead(join(controlDir,'catalog-proof.json'))),c.key);if(proof.batch!==c.batch||proof.manifestHash!==sha(JSON.stringify(m)))throw Error('M06C_CATALOG_PROOF');expected=proof.catalog;}assert.equal(actual.catalog,expected);}

return {restored,controlDir,privateWrite,loadControl,bundle,initialize,phase,stopped,inventory,makeBackup,validateBackup,applyRestore,restoreObjects,allowApi,releaseFence,removeBundle,verifyKeys,verifyObjects,compareInventory};
}
