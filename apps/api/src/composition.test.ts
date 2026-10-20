import {afterEach,describe,expect,it} from 'vitest';
import {mkdtemp,writeFile,rm,chmod,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {composeNodeApplication,readDatabaseFile} from './composition.ts';
const dirs:string[]=[];
afterEach(async()=>{await Promise.all(dirs.splice(0).map(d=>rm(d,{recursive:true,force:true})));});
const env=(extra:Record<string,string>={})=>(name:string)=>({APP_ENV:'local',AI_MODE:'disabled',ALLOWED_ORIGINS:'http://127.0.0.1:5181',...extra})[name];
describe('Node assembly without Auth',()=>{
 it('does not infer a DB or Auth from legacy settings and distinguishes liveness/readiness',async()=>{
  const app=await composeNodeApplication(env({SUPABASE_DB_URL:'SECRET',SUPABASE_URL:'https://example.invalid',PGHOST:'localhost'}),()=>{});
  try {
   const health=await app.handler(new Request('http://localhost/api/v1/health'));
   expect(health.status).toBe(200);
   expect((await health.json()).data.runtimeChecks).toMatchObject({database:{state:'NOT_CONFIGURED',checkedAt:null},auth:'NOT_CONNECTED',businessReady:false});
   expect((await app.handler(new Request('http://localhost/api/v1/ready'))).status).toBe(503);
   for(const path of ['/me','/patients','/internal/footprint-jobs/run','/internal/ai-jobs/run']) {
    expect((await app.handler(new Request('http://localhost/api/v1'+path,{headers:{authorization:'Bearer fake'}}))).status).toBeGreaterThanOrEqual(400);
   }
  }finally{await app.close();}
 });
 it('keeps an invalid configuration observable without logging the file or its values',async()=>{
  const logs:unknown[]=[];
  const app=await composeNodeApplication(env({OUTFOOT_DATABASE_CONFIG:'/missing/SECRET-config'}),e=>logs.push(e));
  try{const data=(await (await app.handler(new Request('http://localhost/api/v1/health'))).json()).data;
   expect(data.runtimeChecks.database.state).toBe('CONFIG_INVALID');expect(JSON.stringify(logs)).not.toContain('SECRET');
  }finally{await app.close();}
 });
 it('rejects readable-by-others, symlink and oversized private config files',async()=>{
  const d=await mkdtemp(join(tmpdir(),'outfoot-m02b-config-'));dirs.push(d);const file=join(d,'config.json');
  await writeFile(file,'{}',{mode:0o644});await expect(readDatabaseFile(file,'local')).rejects.toThrow('DATABASE_CONFIG_INVALID');
  await chmod(file,0o600);const link=join(d,'link');await symlink(file,link);await expect(readDatabaseFile(link,'local')).rejects.toThrow('DATABASE_CONFIG_INVALID');
  await writeFile(file,'x'.repeat(65537));await expect(readDatabaseFile(file,'local')).rejects.toThrow('DATABASE_CONFIG_INVALID');
 });
});
