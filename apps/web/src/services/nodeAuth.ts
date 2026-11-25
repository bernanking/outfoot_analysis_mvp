import {apiErrorResponseSchema,nodeChangePasswordResponseSchema,nodeLoginSchema,nodeSessionSchema,type NodeChangePassword} from '@outfoot/contracts';
import {StaffAuthUnavailableError,sameSession,type StaffAuthService,type SessionRef,type SessionChangeListener} from './auth';

type Options={fetcher?:typeof fetch;exclusive?:<T>(work:()=>Promise<T>)=>Promise<T>;channel?:BroadcastChannel;storage?:Storage};
/** Only comparison identifiers are in memory. The authentication cookie is never read by JS. */
export function createNodeStaffAuth(options:Options={}):StaffAuthService {
 const fetcher=options.fetcher??fetch, listeners=new Set<SessionChangeListener>();
 const exclusive=options.exclusive??(<T>(work:()=>Promise<T>)=>navigator.locks.request('outfoot-node-auth',work));
 let stored:SessionRef|null=null,generation=0,queue:Promise<unknown>=Promise.resolve();
 const emit=(external=false)=>listeners.forEach(fn=>fn({external,stored}));
 const blocked=()=>options.storage?.getItem('outfoot-node-logout-pending')==='1';
 const markBlocked=(value:boolean)=>{if(value)options.storage?.setItem('outfoot-node-logout-pending','1');else options.storage?.removeItem('outfoot-node-logout-pending');};
 const serial=<T>(work:()=>Promise<T>):Promise<T>=>{const next=queue.catch(()=>{}).then(()=>exclusive(work));queue=next.catch(()=>{});return next;};
 const announce=()=>options.channel?.postMessage({type:'changed'});
 if(options.channel)options.channel.onmessage=()=>{generation++;stored=null;emit(true);};
 async function call(path:string,body?:unknown){
  const r=await fetcher('/api/v1/auth/'+path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:body===undefined?{accept:'application/json'}:{'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const payload=await r.json().catch(()=>null);return {r,payload};
 }
 async function current():Promise<SessionRef|null>{
  const {r,payload}=await call('session');
  if(r.status===401||r.status===403)return null;
  if(!r.ok||!payload||!('data'in payload))throw new StaffAuthUnavailableError();
  if(payload.data===null)return null;
  const s=nodeSessionSchema.safeParse(payload.data);if(!s.success)throw new StaffAuthUnavailableError();
  return {transport:'cookie',accessToken:'',authUserId:s.data.authUserId,sessionId:s.data.sessionId};
 }
 return {
  async signIn(loginId,password){
   const gen=++generation;stored=null;markBlocked(true);emit();announce();
   return serial(async()=>{
    if(gen!==generation)return {ok:false,reason:'CANCELLED'};
    const parsed=nodeLoginSchema.safeParse({loginId,password});if(!parsed.success)return {ok:false,reason:'INVALID_CREDENTIALS'};
    try{
     const {r}=await call('login',parsed.data);
     if(!r.ok)return {ok:false,reason:r.status===401?'INVALID_CREDENTIALS':r.status===429?'RATE_LIMITED':'UNAVAILABLE'};
     const session=await current();
     if(gen!==generation){await call('logout',session?.sessionId?{sessionId:session.sessionId}:{});return {ok:false,reason:'CANCELLED'};}
     if(!session)return {ok:false,reason:'UNAVAILABLE'};
     markBlocked(false);stored=session;emit();announce();return {ok:true,session};
    }catch{return {ok:false,reason:'NETWORK'};}
   });
  },
  cancelPendingSignIn(){generation++;},
  async signOut(options){
   const only=options?.only;
   if(only&&!sameSession(only,stored))return;
   generation++;stored=null;markBlocked(true);emit();announce();
   await serial(async()=>{const {r}=await call('logout',only?.sessionId?{sessionId:only.sessionId}:{});if(!r.ok)throw new StaffAuthUnavailableError();});
   // Keep a non-secret local logout marker. A later explicit login clears it;
   // failed/late network responses cannot silently restore a logged-out view.
  },
  async getSessionUser(){
   if(blocked())return null;
   const gen=generation;return serial(async()=>{const value=await current();if(gen!==generation)return null;stored=value;return value;});
  },
  async getAccessToken(){return null;},
  peekStoredSession(){return stored;},
  onSessionChange(fn){listeners.add(fn);return()=>listeners.delete(fn);},
 };
}


export type ChangePasswordOutcome = 'CHANGED'|'INCORRECT_PASSWORD'|'AUTH_INVALID'|'ACCOUNT_DISABLED'|'INVALID_STATE'|'UNAVAILABLE';

export async function changeNodeTemporaryPassword(sessionId:string,input:NodeChangePassword):Promise<ChangePasswordOutcome>{
 try {
  const response=await fetch('/api/v1/auth/change-password',{
   method:'POST',credentials:'same-origin',cache:'no-store',
   headers:{'content-type':'application/json','x-outfoot-session':sessionId},
   body:JSON.stringify(input),
  });
  const payload=await response.json();
  if(response.ok)return nodeChangePasswordResponseSchema.safeParse(payload?.data).success?'CHANGED':'UNAVAILABLE';
  const code=apiErrorResponseSchema.safeParse(payload).data?.error.code;
  if((response.status===400&&code==='INCORRECT_PASSWORD')||(response.status===401&&code==='AUTH_INVALID')||
     (response.status===403&&code==='ACCOUNT_DISABLED')||(response.status===409&&code==='INVALID_STATE'))return code;
 }catch{ /* A lost response does not establish whether the database committed. */ }
 return 'UNAVAILABLE';
}
