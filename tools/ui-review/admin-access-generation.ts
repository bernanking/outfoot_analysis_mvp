import {protectedManifest,type ProtectedManifest} from './admin-access-protected.ts';
export type GenerationIdentity=ProtectedManifest;
/** Called before the first target write, and again after PostgreSQL assigns its identity. */
export function assertGenerationReservations(candidate:GenerationIdentity,reserved:readonly GenerationIdentity[]|undefined,requireSystemId=false):void{
 if(!reserved||reserved.length<1||reserved.length>2)throw Error('ADMIN_ACCESS_GENERATION_RESERVATIONS');
 protectedManifest(reserved[0]);
 if(requireSystemId&&!/^\d+$/.test(candidate.systemId))throw Error('ADMIN_ACCESS_GENERATION_IDENTITY');
 for(const prior of reserved){
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(prior.token)||prior.project!=='outfoot-ui23-'+prior.token.slice(0,8)||!/^\d+$/.test(prior.systemId)||Object.keys(prior.ports).sort().join(',')!=='api,pg,s3'||Object.values(prior.ports).some(p=>!Number.isInteger(p)||p<1024||p>65535))throw Error('ADMIN_ACCESS_GENERATION_RESERVATIONS');
  if(candidate.token===prior.token||candidate.project===prior.project||candidate.systemId!==''&&candidate.systemId===prior.systemId||Object.values(candidate.ports).some(p=>Object.values(prior.ports).includes(p)))throw Error('ADMIN_ACCESS_GENERATION_COLLISION');
 }
}
