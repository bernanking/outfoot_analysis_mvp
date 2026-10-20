import {describe,it,expect} from 'vitest';
import {createNodeStaffAuth} from './nodeAuth';
const session={authUserId:'00000000-0000-4000-8000-000000000001',sessionId:'00000000-0000-4000-8000-000000000002',expiresAt:'2030-01-01T00:00:00.000Z',lastLoginAt:null,authenticationCoverage:'CONFIRMED_PASSWORD_MISMATCH'};
describe('Node cookie session transport',()=>{
 it('uses a cookie without constructing a Bearer token or storing the credential',async()=>{
  const calls:string[]=[];
  const auth=createNodeStaffAuth({fetcher:async(input,init)=>{calls.push(String(input));expect(init?.credentials).toBe('same-origin');expect(new Headers(init?.headers).has('authorization')).toBe(false);return Response.json({data:String(input).endsWith('/session')?session:{ok:true}});},exclusive:work=>work()});
  expect((await auth.signIn('synthetic','password')).ok).toBe(true);expect(auth.peekStoredSession()?.transport).toBe('cookie');expect(auth.peekStoredSession()?.accessToken).toBe('');expect(calls).toEqual(['/api/v1/auth/login','/api/v1/auth/session']);
 });
 it('does not replace an unavailable server session with a valid cached value',async()=>{
  let fail=false;const auth=createNodeStaffAuth({fetcher:async()=>fail?new Response('',{status:503}):Response.json({data:session}),exclusive:work=>work()});
  await auth.getSessionUser();fail=true;await expect(auth.getSessionUser()).rejects.toThrow();
 });
 it('waits for an in-flight login cookie and revokes it before completing logout',async()=>{
  let release!:()=>void;const pending=new Promise<void>(r=>release=r),calls:string[]=[];
  const auth=createNodeStaffAuth({fetcher:async(input)=>{calls.push(String(input));if(String(input).endsWith('/login'))await pending;return Response.json({data:String(input).endsWith('/session')?session:{ok:true}});},exclusive:work=>work()});
  const login=auth.signIn('synthetic','password');await Promise.resolve();const logout=auth.signOut();release();await login;await logout;expect(auth.peekStoredSession()).toBe(null);expect(calls.at(-1)).toBe('/api/v1/auth/logout');
 });
});
