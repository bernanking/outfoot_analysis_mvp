/** Read-only recovery assessment. Returned public reports never contain State or Docker raw data. */
import {createHash} from 'node:crypto';
import {validateState,validateContainer,validateNetwork,services,volumes,type State,type Inspection,type NetworkInspection,type Service} from './safety.ts';
import type {RuntimeStatus} from './control.ts';
export type RecoveryContainer=Inspection&{State:{Running:boolean;Paused?:boolean;Restarting?:boolean}};
export type RecoveryVolume={Name:string;Driver:string;Labels?:Record<string,string>;Options?:Record<string,unknown>;CreatedAt?:string};
export type RecoveryNetwork=NetworkInspection&{Id?:string;Containers?:Record<string,unknown>};
export type RecoveryInventory={stateHash:string;fileHash:string;containers:RecoveryContainer[];volumes:RecoveryVolume[];networks:RecoveryNetwork[];tags:Partial<Record<Service,string>>;runtime:RuntimeStatus|null;runtimeError?:boolean;locks:{command:boolean;serve:boolean;workspace:boolean};certificates:'valid'|'expired'|'incomplete';warnings:string[]};
export const hash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function assessRecovery(state:State,i:RecoveryInventory,strictWarnings=false){
 validateState(state);const issues:string[]=[];
 const containers:{service:Service;id:string;image:string;running:boolean}[]=[];
 for(const c of i.containers){
  const service=c.Config?.Labels?.['com.docker.compose.service'] as Service;
  try{if(!services.includes(service)||! /^[a-f0-9]{64}$/.test(c.Id)||containers.some(x=>x.service===service)||state.containers[service]&&state.containers[service]!==c.Id)throw Error();
   validateContainer({...state,containers:{...state.containers,[service]:c.Id}},service,c);
   if(typeof c.State?.Running!=='boolean'||c.State.Paused||c.State.Restarting)throw Error();
   containers.push({service,id:c.Id,image:c.Image,running:c.State.Running});
  }catch{issues.push('UI23_RECOVERY_CONTAINER');}
 }
 containers.sort((a,b)=>a.id.localeCompare(b.id));
 const preservedVolumes:string[]=[];
 for(const v of i.volumes){if(typeof v.CreatedAt!=='string'||!Number.isFinite(Date.parse(v.CreatedAt))||!volumes.some(n=>state.project+'_'+n===v.Name)||v.Driver!=='local'||v.Labels?.['outfoot.task']!=='UI23'||v.Labels?.['outfoot.token']!==state.token||Object.keys(v.Options??{}).length||preservedVolumes.includes(v.Name))issues.push('UI23_RECOVERY_VOLUME');else preservedVolumes.push(v.Name);}
 preservedVolumes.sort();
 if(i.networks.length>1)issues.push('UI23_RECOVERY_NETWORK');
 for(const n of i.networks){try{validateNetwork(state,n);if(typeof n.Id!=='string'||! /^[a-f0-9]{64}$/.test(n.Id))throw Error();if(Object.keys(n.Containers??{}).some(id=>!containers.some(c=>c.id===id)))throw Error();}catch{issues.push('UI23_RECOVERY_NETWORK');}}
 for(const c of containers){const prefix=c.service==='postgres'?'pg':'s3';if(![prefix+'data',prefix+'secrets'].every(name=>preservedVolumes.includes(state.project+'_'+name))||i.networks.length!==1)issues.push('UI23_RECOVERY_INVENTORY');}
 const tags=services.filter(service=>i.tags[service]!==undefined).map(service=>({service,image:i.tags[service]}));
 if(tags.some(t=>t.image!==state.images[t.service]))issues.push('UI23_RECOVERY_IMAGE');
 if(i.runtimeError)issues.push('UI23_RECOVERY_RUNTIME');
 if(i.locks.workspace||i.locks.command||i.locks.serve&&!i.runtime)issues.push('UI23_RECOVERY_LOCK');
 const warnings=[...new Set(i.warnings)].sort();
 if(strictWarnings&&warnings.length)issues.push('UI23_RECOVERY_WARNINGS');
 const uniqueIssues=[...new Set(issues)].sort(),dataFingerprint=hash([i.stateHash,i.fileHash]);
 const identity=hash({dataFingerprint,containers:containers.map(({service,id,image})=>({service,id,image})),volumes:i.volumes.map(v=>({name:v.Name,createdAt:v.CreatedAt})).sort((a,b)=>a.name.localeCompare(b.name)),network:i.networks.map(n=>({name:n.Name,id:n.Id})).sort((a,b)=>a.name.localeCompare(b.name)),tags});
 const fingerprint=hash({identity,containers,runtime:i.runtime,locks:i.locks,certificates:i.certificates,warnings,issues:uniqueIssues});
 const stopAllowed=uniqueIssues.length===0,recreateAllowed=stopAllowed&&!i.runtime&&!i.locks.serve&&containers.every(c=>!c.running);
 return {state,project:state.project,prepared:state.prepared,identity,dataFingerprint,fingerprint,containers,volumes:preservedVolumes,network:i.networks.length>0,images:tags.map(t=>t.service),runtime:i.runtime,certificates:i.certificates,warnings,issues:uniqueIssues,stopAllowed,recreateAllowed};
}
export type RecoverySnapshot=ReturnType<typeof assessRecovery>;
export function publicRecovery(s:RecoverySnapshot){
 return {project:s.project,prepared:s.prepared,fingerprint:s.fingerprint,containers:s.containers,volumes:s.volumes,network:s.network,images:s.images,runtime:s.runtime,certificates:s.certificates,warnings:s.warnings,issues:s.issues,stopAllowed:s.stopAllowed,recreateAllowed:s.recreateAllowed,databaseIdentityChecked:false,dataPreserved:true};
}
