import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {requiredMigrationsMatch} from '../packages/server-adapters/src/postgres/required-migrations.ts';
/** Build-time assertion only. No generation, SQL execution or environment access. */
export function checkRequiredMigrations(){
 const dir=new URL('../db/postgres/migrations/',import.meta.url);
 const actual=readdirSync(dir).filter(name=>name.endsWith('.sql')).sort().map(name=>({name,sha256:createHash('sha256').update(readFileSync(new URL(name,dir))).digest('hex')}));
 if(!requiredMigrationsMatch(actual))throw Error('BUILD_MIGRATION_CONTRACT_MISMATCH');
}
