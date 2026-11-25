/** Read-only readiness probes; the caller first attests and starts its own container. */
export async function waitForPostgres(containerId:string,docker:(args:string[])=>Promise<string>,sleep:(ms:number)=>Promise<void>):Promise<void>{
 // The official image's temporary initialization server is socket-only.
 // Wait for TCP so bootstrap SQL cannot race that server's fast shutdown.
 for(let i=0;i<60;i++){
  try{await docker(['exec',containerId,'pg_isready','-h','127.0.0.1','-U','outfoot_bootstrap','-d','outfoot_m02a']);return;}
  catch{await sleep(500);}
 }
 throw Error('UI23_DATABASE_START');
}
