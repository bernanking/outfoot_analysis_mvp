import { prepareApi } from './api-local.ts';
import { prepareAuth } from './auth-local.ts';
import { checkMapping } from './mapping.ts';
import { up, loadTarget, connectTarget, docker, safeFailure } from './target.ts';
import { migrate } from './migrate.ts';

try {
  const command = process.argv[2];
  if (process.argv.length !== 3) throw new Error('MIGRATION_INVALID');
  if (command === 'mapping') console.log(JSON.stringify(await checkMapping()));
  else if (command === 'up') {
    const s = await up();
    console.log(JSON.stringify({ container:s.name, host:'127.0.0.1',port:s.port,phase:s.phase }));
  } else {
    const s = await loadTarget();
    if (command === 'prepare-auth') console.log(JSON.stringify(await prepareAuth(s)));
    else if (command === 'prepare-api') console.log(JSON.stringify(await prepareApi(s)));
    else if (command === 'migrate') console.log(JSON.stringify(await migrate(s)));
    else if (command === 'status' || command === 'stop') {
      const sql = await connectTarget(s);
      try {
        await sql.unsafe('set role outfoot_owner');
        const [r] = await sql.unsafe("select current_setting('server_version') as version,(select count(*)::int from outfoot_migrations.applied) as migrations");
        console.log(JSON.stringify({ container:s.name,port:s.port,...r }));
      } finally { await sql.end({timeout:2}); }
      if (command === 'stop') { await docker(['stop','--time','10',s.containerId]); console.log('M02A container stopped; volume and credentials retained'); }
    } else throw new Error('MIGRATION_INVALID');
  }
} catch (e) { console.error(safeFailure(e)); process.exitCode = 1; }
