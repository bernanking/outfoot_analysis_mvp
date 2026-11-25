import {describe,expect,it} from 'vitest';
import {createAdminNetworkPolicy} from './admin-network.ts';
import {createAdminRequestAccess} from './admin-request-access.ts';
const approved='115.91.92.252';
const admin={role:'ADMIN' as const},practitioner={role:'PRACTITIONER' as const};
const request=()=>new Request('https://synthetic.invalid/api/v1/me');
const make=()=>createAdminRequestAccess(()=>createAdminNetworkPolicy([approved]));
describe('request identity and current ADMIN network policy',()=>{
 it('does not authenticate any forwarding header as a client address',()=>{
  const b=make();
  const r=new Request('https://synthetic.invalid/api/v1/me',{headers:{'x-forwarded-for':approved,'x-real-ip':approved,'cf-connecting-ip':approved,'x-outfoot-client-ip':approved,'x-outfoot-role':'PRACTITIONER'}});
  expect(b.access(admin,r)).toBe(false);
  expect(b.access(admin,undefined)).toBe(false);
 });
 it.each([approved,'::ffff:115.91.92.252'])('permits the ADMIN only after ingress binds an approved address: %s',address=>{
  const b=make(),r=request();b.bind(r,address);expect(b.access(admin,r)).toBe(true);
 });
 it.each(['115.91.92.251','127.0.0.1','::1','2001:db8::1','115.91.92.252, 10.0.0.1','115.91.92.252:443',' 115.91.92.252','fe80::1%en0','',undefined,null,{}])('fails closed for an unapproved or unknown address: %j',address=>{
  const b=make(),r=request();b.bind(r,address);expect(b.access(admin,r)).toBe(false);
 });
 it('does not copy identity into cloned or normalized requests',()=>{
  const b=make(),r=request();b.bind(r,approved);
  expect(b.access(admin,r.clone())).toBe(false);
  expect(b.access(admin,new Request(r))).toBe(false);
 });
 it.each([[approved,approved],[approved,'115.91.92.251'],['115.91.92.251',approved],[undefined,approved]])('invalidates duplicate binding permanently: %j then %j',(first,second)=>{
  const b=make(),r=request();b.bind(r,first);b.bind(r,second);b.bind(r,approved);expect(b.access(admin,r)).toBe(false);
 });
 it('does not reuse authorization from a prior request',()=>{
  const b=make();b.bind(request(),approved);expect(b.access(admin,request())).toBe(false);
 });
 it('reads the latest policy rather than caching an earlier allowed result',()=>{
  let p=createAdminNetworkPolicy([approved]);const b=createAdminRequestAccess(()=>p),r=request();b.bind(r,approved);
  expect(b.access(admin,r)).toBe(true);p=createAdminNetworkPolicy(['192.0.2.1']);expect(b.access(admin,r)).toBe(false);
 });
 it('denies ADMIN if policy is invalid or unavailable',()=>{
  for(const read of [()=>createAdminNetworkPolicy([]),()=>{throw Error('private policy failure');}]){
   const b=createAdminRequestAccess(read),r=request();b.bind(r,approved);expect(b.access(admin,r)).toBe(false);
  }
 });
 it('leaves PRACTITIONER access independent of IP and policy availability',()=>{
  const b=createAdminRequestAccess(()=>{throw Error('policy unavailable');});
  expect(b.access(practitioner,undefined)).toBe(true);const r=request();b.bind(r,'192.0.2.1');expect(b.access(practitioner,r)).toBe(true);
 });
 it('denies unknown roles instead of treating all non-admin roles as practitioners',()=>{
  const b=make(),r=request();b.bind(r,approved);expect(b.access({role:'OWNER'} as never,r)).toBe(false);
 });
});
