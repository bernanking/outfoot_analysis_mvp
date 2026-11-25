import {beforeEach,expect,it,vi} from 'vitest';
import type {AuthConfig} from './config.ts';
import {openAuthPool} from './pool.ts';
const fx=vi.hoisted(()=>({options:[] as string[]}));
vi.mock('pg',()=>({Pool:class{
 constructor(readonly config:{options:string;user:string}){fx.options.push(config.options);}
 on(){} async end(){}
 async connect(){return {release(){},query:async(sql:string)=>{
  if(sql.includes('target_identity'))return {rows:[{token:'synthetic',system_id:'123',database:'synthetic',login:this.config.user}]};
  if(sql.includes('pg_roles where'))return {rows:[{elevated:false}]};
  if(sql.includes('pg_auth_members'))return {rowCount:1,rows:[{rolname:this.config.user.replace(/_connection$/,''),admin_option:false,inherit_option:false}]};
  return {rows:[{allowed:true}]};
 }}};
}}));
beforeEach(()=>{fx.options=[];});
it.each([false,true])('pins every physical authentication/collector connection to RC (%s)',async collector=>{
 const pool=await openAuthPool({identityToken:'synthetic',systemId:'123',database:'synthetic'} as AuthConfig,collector);
 expect(fx.options[0]).toContain('-c default_transaction_isolation=read\\ committed');
 await pool.end();
});
it.each([false,true])('readonly verification fixes read-only mode before identity queries (%s)',async collector=>{
 const pool=await openAuthPool({identityToken:'synthetic',systemId:'123',database:'synthetic'} as AuthConfig,collector,true);
 expect(fx.options[0]).toContain('-c default_transaction_read_only=on');
 await pool.end();
});
