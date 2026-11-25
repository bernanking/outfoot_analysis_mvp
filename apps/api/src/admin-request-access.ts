import type {StaffPrincipal} from '@outfoot/api-core';
import type {AdminNetworkPolicy} from './admin-network.ts';

/**
 * Dormant capabilities for a future trusted ingress. Only the ingress assembly
 * receives bind; authentication receives access. bind is NOT a source verifier:
 * its caller must prove the private connector boundary before supplying an IP.
 * Bind the final normalized Request once. Headers/clones do not carry authority.
 * This is not a sandbox against code execution within this Node process.
 */
export function createAdminRequestAccess(readPolicy:()=>AdminNetworkPolicy){
 const addresses=new WeakMap<Request,string|undefined>();
 return Object.freeze({
  bind(request:Request,address:unknown):void{
   // A second binding invalidates rather than replacing request identity.
   addresses.set(request,addresses.has(request)?undefined:typeof address==='string'?address:undefined);
  },
  access(principal:Pick<StaffPrincipal,'role'>,request:Request|undefined):boolean{
   if(principal.role==='PRACTITIONER')return true;
   if(principal.role!=='ADMIN'||request===undefined)return false;
   try{
    const policy=readPolicy();
    return policy.valid&&policy.evaluate(addresses.get(request)).outcome==='ALLOWED';
   }catch{return false;}
  },
 });
}
