/* eslint-disable @typescript-eslint/no-explicit-any -- isolated Chrome DevTools test protocol */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {X509Certificate,createHash} from 'node:crypto';
import {sleep,sourceTarget,type ContainerTarget} from './target.ts';
import {until} from './fixture.ts';
export async function chrome(target:ContainerTarget=sourceTarget){
 const state=await target.load();await target.attest(state);const dir=target.dir;
 const temp=await mkdtemp(join(tmpdir(),'outfoot-m06b-chrome-')),profile=join(temp,'profile');
 const cert=new X509Certificate(await readFile(join(dir,'certs/s3.crt'))),spki=createHash('sha256').update(cert.publicKey.export({type:'spki',format:'der'})).digest('base64');
 const child=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--no-first-run','--no-default-browser-check','--disable-sync','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'--ignore-certificate-errors-spki-list='+spki,'about:blank'],{stdio:'ignore'});
 let socket:WebSocket|undefined;
 try{
  let info:string[]=[];for(let i=0;i<150;i++){try{info=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).trim().split('\n');break;}catch{await sleep(50);}}assert.ok(info[0]);
  socket=new WebSocket('ws://127.0.0.1:'+info[0]+info[1]);await new Promise<void>((r,j)=>{socket!.onopen=()=>r();socket!.onerror=()=>j(Error('CHROME_CONNECT'));});
  const pending=new Map<number,{resolve:(v:any)=>void;reject:(e:Error)=>void;timer:ReturnType<typeof setTimeout>}>(),listeners=new Set<(v:any)=>void>();let seq=0;
  socket.onmessage=e=>{const v=JSON.parse(String(e.data)),p=pending.get(v.id);if(p){pending.delete(v.id);clearTimeout(p.timer);if(v.error)p.reject(Error('CHROME_PROTOCOL'));else p.resolve(v.result);}else for(const fn of listeners)fn(v);};
  const send=(method:string,params:Record<string,unknown>={},sessionId?:string):Promise<any>=>{const id=++seq;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(id);reject(Error('CHROME_TIMEOUT'));},30000);pending.set(id,{resolve,reject,timer});socket!.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});};
  return {send,on(fn:(v:any)=>void){listeners.add(fn);return()=>listeners.delete(fn);},async tab(origin:string){
   const target=await send('Target.createTarget',{url:origin+'/login'}),session=(await send('Target.attachToTarget',{targetId:target.targetId,flatten:true})).sessionId;
   const command=(method:string,params:Record<string,unknown>={})=>send(method,params,session);
   await command('Page.enable');await command('Network.enable');await command('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
   const evaluate=async(expression:string)=>{const r=await command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error('CHROME_EVAL');return r.result.value;};
   const wait=(expr:string)=>until(()=>evaluate(expr),Boolean,30000);
   const click=async(scope:string,label:string)=>{const expr=`[...document.querySelectorAll(${JSON.stringify(scope+' button')})].find(b=>b.textContent.trim()===${JSON.stringify(label)}&&!b.disabled)`;await wait('!!'+expr);await evaluate(expr+'.click()');};
   return {session,command,evaluate,wait,click,nav:(path:string)=>command('Page.navigate',{url:origin+path}),async field(selector:string,value:string){await wait(`!!document.querySelector(${JSON.stringify(selector)})`);await evaluate(`{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}`);},async login(id:string,password:string){await wait(`!!document.querySelector('#login-id')`);for(const [selector,value] of [['#login-id',id],['#password',password]])await this.field(selector!,value!);await click('body','로그인');await wait(`!location.pathname.includes('login')`);}};
  },async close(){await send('Browser.close').catch(()=>{});socket!.close();for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('CHROME_CLOSED'));}pending.clear();if(child.exitCode===null&&child.signalCode===null)child.kill('SIGTERM');await until(async()=>child.exitCode!==null||child.signalCode!==null,Boolean);await rm(temp,{recursive:true,force:true});}};
 }catch(e){socket?.close();child.kill('SIGTERM');await until(async()=>child.exitCode!==null||child.signalCode!==null,Boolean);await rm(temp,{recursive:true,force:true});throw e;}
}
