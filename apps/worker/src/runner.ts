export type JobKind='footprint'|'ai';
export type PollResult={processed:boolean;stored:boolean};
export type WorkerLog={event:'poll'|'poll_failed';kind:JobKind;processed?:boolean;stored?:boolean};
/** One serial lane per kind; a slow provider cannot monopolize the other queue. */
export function startPolling(run:Record<JobKind,()=>Promise<PollResult>>,log:(event:WorkerLog)=>void){
 let stopped=false;
 const wakes=new Set<()=>void>();
 const wait=(ms:number)=>new Promise<void>(resolve=>{
  if(stopped){resolve();return;}
  const wake=()=>{clearTimeout(timer);wakes.delete(wake);resolve();};
  const timer=setTimeout(wake,ms);wakes.add(wake);
 });
 async function lane(kind:JobKind){
  let idle=1000,errors=0;
  while(!stopped){
   let delay:number;
   try{
    const result=await run[kind]();errors=0;
    log({event:'poll',kind,...result});
    delay=result.processed?100:idle;idle=result.processed?1000:Math.min(5000,idle*2);
   }catch{errors=Math.min(errors+1,5);delay=Math.min(30000,1000*2**errors);log({event:'poll_failed',kind});}
   await wait(delay);
  }
 }
 return {done:Promise.all([lane('footprint'),lane('ai')]).then(()=>undefined),stop(){stopped=true;for(const wake of wakes)wake();}};
}
