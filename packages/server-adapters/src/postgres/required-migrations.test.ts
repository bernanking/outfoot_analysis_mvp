import {expect,it} from 'vitest';
import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {requiredMigrations} from './required-migrations.ts';
import {parseDatabaseConfig} from './pool.ts';
import {parseWorkerDatabaseConfig} from './worker.ts';
it('the embedded build contract exactly matches every versioned business migration',async()=>{
 const dir=new URL('../../../../db/postgres/migrations/',import.meta.url);
 const files=(await readdir(dir)).filter(n=>n.endsWith('.sql')).sort();
 const actual=await Promise.all(files.map(async name=>({name,sha256:createHash('sha256').update(await readFile(new URL(name,dir))).digest('hex')})));
 expect(requiredMigrations).toEqual(actual);expect(actual.at(-1)?.name).toBe("0019_practitioner_consultation_deletion.sql");
});
it.each(['api','worker'])('production %s rejects omitted, altered, reordered or extra migration entries',service=>{
 const config={host:'db.synthetic.invalid',port:5432,database:'outfoot_m02a',username:service==='api'?'outfoot_api_connection':'outfoot_worker_connection',password:'synthetic',tls:'verify-full',identityToken:'11111111-1111-4111-8111-111111111111',systemId:'123',expectedMigrations:requiredMigrations};
 const parse=service==='api'?parseDatabaseConfig:parseWorkerDatabaseConfig;
 expect(()=>parse(config,'production')).not.toThrow();
 for(const expectedMigrations of [requiredMigrations.slice(0,-3),requiredMigrations.map((m,i)=>i?m:{...m,sha256:'0'.repeat(64)}),[...requiredMigrations].reverse(),[...requiredMigrations,{name:'0015_extra.sql',sha256:'a'.repeat(64)}]])expect(()=>parse({...config,expectedMigrations},'production')).toThrow();
 expect(()=>parse({...config,expectedMigrations:requiredMigrations.slice(0,2)},'local')).not.toThrow();
});
