/** Command transport; no environment work occurs when importing this module. */
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {commandFailure} from './errors.ts';
import {localDockerEndpoint} from './safety.ts';
export const COMMAND_TIMEOUT_MS=120000;
export type CommandOptions={cwd:string;timeout:number;maxBuffer:number;env:NodeJS.ProcessEnv};
export type ExecuteCommand=(bin:string,args:string[],options:CommandOptions)=>Promise<{stdout:string}>;
const exec=promisify(execFile);
export function createCommandRunner(root:string,execute:ExecuteCommand=(bin,args,options)=>exec(bin,args,options)){
 const run=async(bin:string,args:string[],timeout:number):Promise<string>=>{
  try{return (await execute(bin,args,{cwd:root,timeout,maxBuffer:8*1024*1024,env:{PATH:process.env.PATH,HOME:process.env.HOME}})).stdout.trim();}catch(error){throw commandFailure(bin,error);}
 };
 const command=(bin:string,args:string[])=>run(bin,args,COMMAND_TIMEOUT_MS);
 const docker=async(args:string[]):Promise<string>=>{
  const copy=[...args],endpoint=localDockerEndpoint(await command('docker',['context','inspect','--format','{{.Endpoints.docker.Host}}']));
  // Only recovery's exact owned-ID graceful stop may wait without a CLI timer.
  // Killing the client cannot establish whether the engine completed or cancelled its stop.
  const graceful=copy.length===5&&copy[0]==='container'&&copy[1]==='stop'&&copy[2]==='--time'&&copy[3]==='-1'&&/^[a-f0-9]{64}$/.test(copy[4]);
  return run('docker',['--host',endpoint,...copy],graceful?0:COMMAND_TIMEOUT_MS);
 };
 return {command,docker};
}
