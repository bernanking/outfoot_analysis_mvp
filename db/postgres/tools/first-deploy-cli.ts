import { parsePrivateJson } from '../../../packages/server-adapters/src/runtime-private/json.ts';
import { parseBootstrapInput } from './first-deploy-input.ts';
import { firstDeploy } from './first-deploy.ts';

async function main() {
  const [mode, ...extra] = process.argv.slice(2);
  if ((mode !== 'plan' && mode !== 'apply') || extra.length || process.stdin.isTTY) throw Error('BOOTSTRAP_INPUT');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 65536) throw Error('BOOTSTRAP_INPUT');
    chunks.push(Buffer.from(chunk));
  }
  let input;
  try { input = parseBootstrapInput(parsePrivateJson(Buffer.concat(chunks))); }
  catch { throw Error('BOOTSTRAP_INPUT'); }
  const result = await firstDeploy(mode, input, stage => console.log(JSON.stringify({stage})));
  console.log(JSON.stringify(result));
}
main().catch(error => {
  const safe = ['BOOTSTRAP_INPUT','BOOTSTRAP_SOURCE','BOOTSTRAP_TARGET','BOOTSTRAP_NOT_EMPTY','BOOTSTRAP_FOREIGN',
    'BOOTSTRAP_BUSY','BOOTSTRAP_DRIFT','BOOTSTRAP_LOGIN_PROBE'];
  console.error(safe.includes(error?.message) ? error.message : 'BOOTSTRAP_UNCONFIRMED');
  process.exitCode = 1;
});
