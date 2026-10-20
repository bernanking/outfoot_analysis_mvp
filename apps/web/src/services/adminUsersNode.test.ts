import {beforeEach,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({session:{authUserId:'a',sessionId:'one'},requests:[] as {path:string;options:{body?:unknown;idempotencyKey?:string}}[],lose:false}));
vi.mock('./config',()=>({isNodeWeb:()=>true}));
vi.mock('./auth',()=>({staffAuth:()=>({peekStoredSession:()=>state.session}),sameSession:(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)}));
vi.mock('./http',async()=>{
 const actual=await vi.importActual<typeof import('./http')>('./http');
 return {...actual,requestData:vi.fn(async(path:string,_schema:unknown,options:{body?:unknown;idempotencyKey?:string})=>{
  state.requests.push({path,options});if(state.lose){state.lose=false;throw new actual.ApiError(0,'NETWORK_ERROR');}return {user:{id:'target'},temporaryPassword:null,credentialDelivery:'NOT_REDELIVERABLE'};
 })};
});
import {clearAccountRequests,resetAdminUserPassword,createAdminUser} from './adminUsers';
beforeEach(()=>{clearAccountRequests();state.requests=[];state.session={authUserId:'a',sessionId:'one'};state.lose=false;});
it('response loss preserves original reset version and key even after a refreshed list',async()=>{
 state.lose=true;await expect(resetAdminUserPassword('target',2)).rejects.toMatchObject({code:'NETWORK_ERROR'});
 await resetAdminUserPassword('target',3);
 expect(state.requests[1].options.body).toEqual({version:2});expect(state.requests[1].options.idempotencyKey).toBe(state.requests[0].options.idempotencyKey);
 await resetAdminUserPassword('target',3);expect(state.requests[2].options.idempotencyKey).not.toBe(state.requests[0].options.idempotencyKey);
});
it('different target and session cannot reuse an unresolved reset',async()=>{
 state.lose=true;await expect(resetAdminUserPassword('first',2)).rejects.toThrow();await resetAdminUserPassword('second',4);
 expect(state.requests[1].options.body).toEqual({version:4});expect(state.requests[1].options.idempotencyKey).not.toBe(state.requests[0].options.idempotencyKey);
 state.session={authUserId:'a',sessionId:'two'};await resetAdminUserPassword('first',5);expect(state.requests[2].options.body).toEqual({version:5});
});
it('ambiguous creation rejects edited contents until the original request is resolved',async()=>{
 state.lose=true;await expect(createAdminUser({loginId:'STAFF',displayName:'합성',role:'PRACTITIONER'})).rejects.toThrow();
 await expect(createAdminUser({loginId:'staff',displayName:'바뀐 입력',role:'ADMIN'})).rejects.toMatchObject({code:'REQUEST_KEY_REUSED'});
 await createAdminUser({loginId:'staff',displayName:'합성',role:'PRACTITIONER'});
 expect(state.requests[1].options.body).toEqual({loginId:'STAFF',displayName:'합성',role:'PRACTITIONER'});
});
