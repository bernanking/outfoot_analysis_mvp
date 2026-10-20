import {afterEach,expect,it,vi} from 'vitest';
import {startPolling} from './runner.ts';
afterEach(()=>vi.useRealTimers());
it('keeps the other queue progressing while one provider waits, without overlap',async()=>{
 vi.useFakeTimers();let release!:()=>void;const wait=new Promise<void>(r=>{release=r;});
 const footprint=vi.fn(async()=>{await wait;return {processed:true,stored:true};});
 const ai=vi.fn(async()=>({processed:false,stored:false}));
 const worker=startPolling({footprint,ai},()=>undefined);
 await vi.advanceTimersByTimeAsync(12000);
 expect(footprint).toHaveBeenCalledTimes(1);expect(ai.mock.calls.length).toBeGreaterThan(2);
 worker.stop();release();await worker.done;
 const calls=ai.mock.calls.length;await vi.advanceTimersByTimeAsync(60000);expect(ai).toHaveBeenCalledTimes(calls);
});
it('backs off database errors without exposing error details and resumes',async()=>{
 vi.useFakeTimers();const logs:unknown[]=[];
 const footprint=vi.fn().mockRejectedValueOnce(Error('password=secret')).mockResolvedValue({processed:false,stored:false});
 const worker=startPolling({footprint,ai:async()=>({processed:false,stored:false})},e=>logs.push(e));
 await vi.advanceTimersByTimeAsync(1);expect(footprint).toHaveBeenCalledTimes(1);
 await vi.advanceTimersByTimeAsync(999);expect(footprint).toHaveBeenCalledTimes(1);
 await vi.advanceTimersByTimeAsync(5000);expect(footprint.mock.calls.length).toBeGreaterThan(1);
 worker.stop();await worker.done;expect(JSON.stringify(logs)).not.toContain('secret');
 expect(logs).toContainEqual(expect.objectContaining({event:'poll_failed',kind:'footprint'}));
});
