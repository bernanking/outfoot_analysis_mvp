import { safeFailure } from './target.ts';
import { root } from './mapping.ts';
import { withQueueTarget } from './work-queue-target.ts';
import { parseQueueCommand, queueRecords, recoverQueueRecord } from './work-queue-state.ts';
import { workQueueScenarios } from './work-queue-scenarios.ts';

// Fixed M02A target only; file-only --status does not invoke Docker/DB.
try {
  const command = parseQueueCommand(process.argv.slice(2));
  const records = queueRecords(root);
  if (command.mode === 'files') console.log(JSON.stringify(await records.status()));
  else if (command.mode === 'run') {
    const checks = await withQueueTarget(undefined, async context => {
      let checks = 0;
      console.log('TARGET M02A verified: Docker/volume/loopback/cluster/identity, migration checksums and restricted API login');
      await workQueueScenarios(context.db.sql, context.owner, async (name, run) => {
        await run(); checks++; console.log('PASS ' + name);
      }, context.attest, records, context.target);
      return checks;
    });
    console.log('UI16 real PostgreSQL scenarios passed: ' + checks + '; synthetic SQL state fixtures, not Auth/API workflow evidence');
  } else {
    const record = await records.read(command.path); // Reject path/content before target/DB access.
    const result = await withQueueTarget(record.target, context => recoverQueueRecord(records, command.path, context, command.mode === 'cleanup'));
    console.log(JSON.stringify(result)); // Report overall success only after the lock's verified release.
  }
} catch (error) { console.error(safeFailure(error)); process.exitCode = 1; }
