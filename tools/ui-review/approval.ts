import {createInterface} from 'node:readline/promises';
import type {RecoveryConfirmation} from './recovery.ts';
export type ConfirmationIO={isTTY:boolean;write:(message:string)=>void;ask:(message:string)=>Promise<string>};
export async function confirmRecovery(plan:RecoveryConfirmation,io?:ConfirmationIO,scope:'ui23'|'admin-access'='ui23'):Promise<boolean>{
 const write=io?.write??((message:string)=>process.stderr.write(message));
 write(JSON.stringify(plan.summary)+'\n');
 if(scope==='admin-access')write('A 전용 PG/S3만 정지·보관·재생성합니다. UI/API/Worker/launchd는 조작하지 않습니다. 감사는 UI recreate 전에 마쳐야 하며, 이후 재감사가 필요하면 중단하고 사용자 결정을 받습니다.\n');
 write(plan.action==='recreate'?'기존 디렉터리와 모든 Docker 자료를 보존하고 새 UUID·TLS·합성 계정의 검수 대상을 생성합니다. 기존 자원은 삭제하지 않으며 보존 공간이 누적됩니다. 실패 시 자동 재시도/되돌림은 하지 않습니다.\n':'확인된 소유 API와 PG/S3만 graceful 정지하고 자료를 보존합니다. Docker 정지는 시간 제한 없이 기다리며 그동안 대상 변경을 잠급니다. 중단·연결 실패 시 엔진 종료 결과는 불명으로 보고 후속 작업을 중단합니다.\n');
 if(!(io?.isTTY??(process.stdin.isTTY===true&&process.stderr.isTTY===true)))return false;
 if(io)return await io.ask(`확인하려면 ${plan.phrase} 입력: `)===plan.phrase;
 const rl=createInterface({input:process.stdin,output:process.stderr});const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),300000);
 try{return await rl.question(`확인하려면 ${plan.phrase} 입력: `,{signal:abort.signal})===plan.phrase;}catch{return false;}finally{clearTimeout(timer);rl.close();}
}
