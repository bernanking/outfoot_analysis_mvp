import {beforeEach,expect,it,vi} from 'vitest';
import {workerBundle,workerManifest} from '../../../packages/server-adapters/src/runtime-private/fixtures.test.data.ts';
import {composeWorker} from './composition.ts';
const external=vi.hoisted(()=>({probe:vi.fn(),close:vi.fn(),poll:vi.fn()}));
vi.mock('../../../packages/server-adapters/src/postgres/worker.ts',async importOriginal=>({
 ...await importOriginal<typeof import('../../../packages/server-adapters/src/postgres/worker.ts')>(),
 createWorkerDatabase:()=>({sql:()=>{throw Error('unexpected SQL');},probe:external.probe,close:external.close}),
}));
vi.mock('./runner.ts',()=>({startPolling:external.poll}));
const settings=()=>({APP_ENV:'production',FOOTPRINT_MOCK_ENABLED:'false',AI_MOCK_ENABLED:'false',
 OUTFOOT_RUNTIME_BUNDLE_JSON:JSON.stringify({...workerBundle(),environment:'production'}),
 OUTFOOT_RUNTIME_MANIFEST_JSON:JSON.stringify({...workerManifest(),environment:'production'}),OUTFOOT_RUNTIME_DEPLOYMENT_ID:workerBundle().deploymentId});
beforeEach(()=>{vi.resetAllMocks();external.probe.mockResolvedValue(true);external.poll.mockReturnValue({stop:()=>{},done:Promise.resolve()});});
it('starts the worker from the validated worker-only runtime input and closes its resources',async()=>{
 const env=settings(),worker=await composeWorker(n=>env[n as keyof typeof env],()=>{});
 expect(worker.runner).toBeDefined();await worker.close();expect(external.close).toHaveBeenCalledTimes(1);
});
it('does not start polling when the database probe fails',async()=>{
 external.probe.mockResolvedValue(false);const env=settings();
 await expect(composeWorker(n=>env[n as keyof typeof env],()=>{})).rejects.toThrow('DATABASE_NOT_READY');
 expect(external.poll).not.toHaveBeenCalled();expect(external.close).toHaveBeenCalledTimes(1);
});
it.each(['FOOTPRINT_MOCK_ENABLED','AI_MOCK_ENABLED'])('blocks production with enabled mock provider %s',async key=>{
 const env:Record<string,string>={...settings(),[key]:'true'};
 await expect(composeWorker(n=>env[n],()=>{})).rejects.toThrow('PRODUCTION_CONFIG_INVALID');expect(external.poll).not.toHaveBeenCalled();
});
