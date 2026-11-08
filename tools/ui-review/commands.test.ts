import {it} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createCommandRunner,COMMAND_TIMEOUT_MS,type CommandOptions} from './commands.ts';
import {diagnostic} from './errors.ts';
const id='a'.repeat(64),stop=['container','stop','--time','-1',id],endpoint='unix:///tmp/ui23-synthetic.sock';
it('a verified graceful stop stays pending past 120 seconds without a CLI timeout signal',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});let selected=-1,settled=false;
 const runner=createCommandRunner('/synthetic',async(_bin,args,options)=>{
  if(args[0]==='context')return {stdout:endpoint};selected=options.timeout;
  return new Promise<{stdout:string}>((resolve,reject)=>{if(options.timeout)setTimeout(()=>reject(Object.assign(Error('synthetic CLI timeout'),{killed:true,signal:'SIGTERM'})),options.timeout);setTimeout(()=>resolve({stdout:id}),COMMAND_TIMEOUT_MS+1000);});
 });
 const result=runner.docker(stop).then(value=>{settled=true;return value;},error=>{settled=true;return error;});
 await Promise.resolve();await Promise.resolve();await Promise.resolve();
 t.mock.timers.tick(COMMAND_TIMEOUT_MS);await Promise.resolve();await Promise.resolve();await Promise.resolve();
 assert.equal(selected,0);assert.equal(settled,false);
 t.mock.timers.tick(1000);assert.equal(await result,id);
});
it('only the exact single-container graceful stop bypasses the timeout; context and other commands stay bounded',async()=>{
 const calls:{args:string[];options:CommandOptions}[]=[];const runner=createCommandRunner('/synthetic',async(_bin,args,options)=>{calls.push({args,options});return {stdout:args[0]==='context'?endpoint:'ok'};});
 await runner.docker(stop);assert.equal(calls[0].options.timeout,120000);assert.equal(calls[1].options.timeout,0);assert.deepEqual(calls[1].args,['--host',endpoint,...stop]);
 for(const args of [['ps','-aq'],['compose','stop','postgres'],['container','stop','--time','30',id],['container','stop','--time','-1','short'],[...stop,'b'.repeat(64)]]){await runner.docker(args);assert.equal(calls.at(-1)?.options.timeout,120000);}
 await runner.command('openssl',['version']);assert.equal(calls.at(-1)?.options.timeout,120000);
});
it('remote Docker endpoints remain blocked before any stop dispatch',async()=>{
 const calls:string[][]=[];const runner=createCommandRunner('/synthetic',async(_bin,args)=>{calls.push(args);return {stdout:'tcp://remote:2376'};});await assert.rejects(()=>runner.docker(stop),/UI23_DOCKER_ENDPOINT/);assert.equal(calls.length,1);
});
it('real synthetic Node children demonstrate bounded termination versus the selected unbounded wait at scaled duration',async()=>{
 const execute=promisify(execFile);const runner=createCommandRunner(process.cwd(),async(_bin,args,options)=>{
  if(args[0]==='context')return {stdout:endpoint};
  return execute(process.execPath,['-e',"setTimeout(()=>process.stdout.write('finished'),150)"],{...options,timeout:options.timeout===COMMAND_TIMEOUT_MS?50:options.timeout});
 });
 await assert.rejects(()=>runner.command('synthetic',[]),error=>{assert.equal(diagnostic(error).category,'COMMAND_TERMINATED');assert.equal(diagnostic(error).cause?.signal,'SIGTERM');return true;});
 assert.equal(await runner.docker(stop),'finished');
});
