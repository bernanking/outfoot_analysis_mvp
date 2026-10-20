import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {getMigrations} from 'better-auth/db/migration';
import {baseOptions} from './options.ts';
import {makePool} from './pools.ts';
import {loadTarget,readPrivate,dir,safeError,connect} from './target.ts';
// Read-only introspection + generated local artifact. Does NOT run migrations.
try{
 const s=await loadTarget(),proof=await connect(s);await proof.end();
 const pool=await makePool(s,'poc_auth');
 try{
  const plan=await getMigrations(baseOptions(pool,await readPrivate('auth.secret'),'http://127.0.0.1:5183'));
  const sql=await plan.compileMigrations();
  await writeFile(join(dir,'schema-review.sql'),sql+'\n',{mode:0o600});
  console.log(JSON.stringify({missingTables:plan.toBeCreated.length,missingFields:plan.toBeAdded.length,missingIndexes:plan.toBeAddedIndexes.length,unsafeChanges:plan.unsafeChanges.length,schemaProblems:plan.schemaProblems.length,applied:false}));
  if(plan.toBeCreated.length||plan.toBeAdded.length||plan.toBeAddedIndexes.length||plan.unsafeChanges.length||plan.schemaProblems.length)throw Error('SCHEMA_DRIFT');
 }finally{await pool.end();}
}catch(e){console.error(safeError(e));process.exitCode=1;}
