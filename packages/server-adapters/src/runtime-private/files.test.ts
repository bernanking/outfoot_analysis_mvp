import {beforeEach,afterEach,expect,it,vi} from 'vitest';
import * as fs from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {openPrivateReadScope} from './files.ts';
import {constants} from 'node:fs';
import {evaluatePrivateCleanup} from './cleanup.ts';
const io=vi.hoisted(()=>({open:vi.fn()}));
vi.mock('node:fs/promises',async original=>{const actual=await original<typeof import('node:fs/promises')>();io.open.mockImplementation(actual.open);return {...actual,open:io.open};});
const expected={generation:'run-one',service:'api' as const,deploymentId:'review-one',target:{host:'db.synthetic.invalid',port:5432,database:'outfoot_m02a',identityToken:'00000000-0000-4000-8000-000000000001',systemId:'123'}};
let parent:string,anchor:string,file:string;
const scopes:Awaited<ReturnType<typeof openPrivateReadScope>>[]=[];
const get=async()=>{const s=await openPrivateReadScope({parent,identity:expected});scopes.push(s);return s;};
beforeEach(async()=>{
 io.open.mockReset();io.open.mockImplementation((await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')).open);parent=await fs.mkdtemp(join(await fs.realpath(homedir()),'.outfoot-private-m2-test-'));
 anchor=join(parent,expected.generation);await fs.mkdir(anchor,{mode:0o700});file=join(anchor,'database.json');
 await fs.writeFile(join(anchor,'scope.json'),JSON.stringify(expected),{mode:0o600});
 await fs.writeFile(file,'{"synthetic":true}',{mode:0o600});
});
afterEach(async()=>{for(const s of scopes.splice(0))await s.close().catch(()=>{});vi.restoreAllMocks();await fs.rm(parent,{recursive:true,force:true});});
it('reads exact bytes with an identity/metadata receipt and closes idempotently',async()=>{
 const s=await get(),r=await s.read('database.json');expect(new TextDecoder().decode(r.bytes)).toBe('{"synthetic":true}');
 expect(r.receipt).toMatchObject({identity:expected,name:'database.json',stamp:{uid:process.getuid!(),mode:0o600,nlink:1}});
 expect(r.receipt).not.toHaveProperty('bytes');expect(r.receipt).not.toHaveProperty('created');
 await s.close();await s.close();await expect(s.read('database.json')).rejects.toThrow(/^PRIVATE_FILE_INVALID$/);
});
it.each([0o400,0o600])('allows owner read mode %i',async mode=>{
 await fs.chmod(file,mode);const s=await get();expect((await s.read('database.json')).bytes.length).toBe(18);
});
it.each([0o000,0o200,0o640,0o604,0o644,0o666,0o700])('rejects file mode %i',async mode=>{
 await fs.chmod(file,mode);const s=await get();await expect(s.read('database.json')).rejects.toThrow(/^PRIVATE_FILE_INVALID$/);
});
it.each(['parent','anchor'])('rejects insecure %s directory',async which=>{
 await fs.chmod(which==='parent'?parent:anchor,0o750);
 await expect(get()).rejects.toThrow(/^PRIVATE_SCOPE_INVALID$/);
});
it('rejects a final file symlink and hardlink',async()=>{
 const s=await get();await fs.rename(file,file+'.saved');await fs.symlink(file+'.saved',file);
 await expect(s.read('database.json')).rejects.toThrow(/^PRIVATE_FILE_INVALID$/);
 await fs.unlink(file);await fs.link(file+'.saved',file);
 await expect(s.read('database.json')).rejects.toThrow(/^PRIVATE_FILE_INVALID$/);
});
it('rejects symlink parent/anchor, dot components and relative roots',async()=>{
 const alias=join(parent,'alias');await fs.symlink(parent,alias);
 for(const p of [alias,parent+'/.',parent+'/x/..','relative',parent+'/'])await expect(openPrivateReadScope({parent:p,identity:expected})).rejects.toThrow(/^PRIVATE_SCOPE_INVALID$/);
 await fs.rename(anchor,anchor+'.saved');await fs.symlink(anchor+'.saved',anchor);await expect(get()).rejects.toThrow(/^PRIVATE_SCOPE_INVALID$/);
});
it('rejects the wrong caller UID without changing real ownership',async()=>{
 vi.spyOn(process,'getuid').mockReturnValue(process.getuid!()+1);await expect(get()).rejects.toThrow(/^PRIVATE_SCOPE_INVALID$/);
});
it('rejects arbitrary names and API-only files in a worker scope',async()=>{
 const s=await get();for(const name of ['../database.json','/etc/passwd','scope.json','unknown.json','database.json/','database.json\0'])await expect(s.read(name)).rejects.toThrow(/^PRIVATE_FILE_INVALID$/);
 const worker={...expected,service:'worker' as const};await fs.writeFile(join(anchor,'scope.json'),JSON.stringify(worker));const w=await openPrivateReadScope({parent,identity:worker});scopes.push(w);
 for(const name of ['auth.json','storage.json','phone-keys.json'])await expect(w.read(name)).rejects.toThrow(/^PRIVATE_FILE_INVALID$/);
});
it('rejects marker generation/target drift, malformed JSON and duplicate keys',async()=>{
 for(const content of [JSON.stringify({...expected,generation:'other'}),JSON.stringify({...expected,target:{...expected.target,systemId:'999'}}),'{}','{"generation":"run-one","generation":"other"}']){
  await fs.writeFile(join(anchor,'scope.json'),content);await expect(get()).rejects.toThrow(/^PRIVATE_SCOPE_INVALID$/);
 }
});
it('pins marker and anchor identity after open, even with identical marker content',async()=>{
 const s=await get();await fs.rename(join(anchor,'scope.json'),join(anchor,'saved-marker'));await fs.writeFile(join(anchor,'scope.json'),JSON.stringify(expected),{mode:0o600});await expect(s.read('database.json')).rejects.toThrow(/^PRIVATE_FILE_INVALID$/);
});
it('rejects replacing the anchor path after open',async()=>{
 const s=await get();await fs.rename(anchor,anchor+'.saved');await fs.mkdir(anchor,{mode:0o700});await fs.writeFile(join(anchor,'scope.json'),JSON.stringify(expected),{mode:0o600});await fs.writeFile(file,'foreign',{mode:0o600});
 await expect(s.read('database.json')).rejects.toThrow(/^PRIVATE_FILE_INVALID$/);
});
it('honors exact section and bundle byte limits',async()=>{
 const s=await get();await fs.writeFile(file,new Uint8Array(65536));expect((await s.read('database.json')).bytes.length).toBe(65536);
 await fs.writeFile(file,new Uint8Array(65537));await expect(s.read('database.json')).rejects.toThrow(/^PRIVATE_FILE_INVALID$/);
 await fs.writeFile(join(anchor,'bundle.json'),new Uint8Array(262144),{mode:0o600});expect((await s.read('bundle.json')).bytes.length).toBe(262144);
 await fs.writeFile(join(anchor,'bundle.json'),new Uint8Array(262145));await expect(s.read('bundle.json')).rejects.toThrow(/^PRIVATE_FILE_INVALID$/);
});
it('rejects directories and FIFO promptly using a bounded child process',async()=>{
 const s=await get();await fs.unlink(file);await fs.mkdir(file,{mode:0o700});await expect(s.read('database.json')).rejects.toThrow(/^PRIVATE_FILE_INVALID$/);
 await fs.rmdir(file);execFileSync('/usr/bin/mkfifo',[file]);await fs.chmod(file,0o600);
 const script=`import {openPrivateReadScope} from ${JSON.stringify(new URL('./files.ts',import.meta.url).href)}; const s=await openPrivateReadScope(${JSON.stringify({parent,identity:expected})});try{await s.read('database.json');process.exitCode=2}catch(e){if(e.message!=='PRIVATE_FILE_INVALID')process.exitCode=3}finally{await s.close()}`;
 execFileSync(process.execPath,['--input-type=module','-e',script],{timeout:2500,stdio:'pipe'});
});
it('reports fixed errors without file path or contents',async()=>{
 const s=await get();await fs.unlink(file);
 try{await s.read('database.json');throw Error('expected rejection');}catch(e){expect((e as Error).message).toBe('PRIVATE_FILE_INVALID');expect((e as Error).cause).toBeUndefined();expect(String(e)).not.toContain(parent);}
});

it.each(['grow','truncate','rewrite','replace','hardlink','marker'])('rejects %s during a bounded FD read',async change=>{
 const s=await get(),actual=await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
 let totalRead=0,triggered=false;
 io.open.mockImplementation(async(...args:Parameters<typeof fs.open>)=>{
  const handle=await actual.open(...args);
  if(String(args[0])===file){
   const original=handle.read;
   handle.read=(async(...readArgs:unknown[])=>{
    if(!triggered){
     triggered=true;
     if(change==='grow')await actual.appendFile(file,new Uint8Array(70000));
     if(change==='truncate')await actual.truncate(file,0);
     if(change==='rewrite'){await actual.writeFile(file,'{"synthetic":null}');await actual.utimes(file,new Date(1000),new Date(1000));}
     if(change==='replace'){await actual.rename(file,file+'.saved');await actual.writeFile(file,'foreign',{mode:0o600});}
     if(change==='hardlink')await actual.link(file,file+'.alias');
     if(change==='marker')await actual.writeFile(join(anchor,'scope.json'),JSON.stringify({...expected,generation:'other'}));
    }
    const result=await Reflect.apply(original,handle,readArgs);totalRead+=result.bytesRead;return result;
   }) as typeof handle.read;
  }
  return handle;
 });
 await expect(s.read('database.json')).rejects.toThrow(/^PRIVATE_FILE_INVALID$/);
 expect(triggered).toBe(true);expect(totalRead).toBeLessThanOrEqual(65537);
});
it('rejects an FD owner mismatch and closes every opened handle exactly once',async()=>{
 const actual=await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises'),closed:(()=>number)[]=[];
 io.open.mockImplementation(async(...args:Parameters<typeof fs.open>)=>{
  const handle=await actual.open(...args),close=vi.spyOn(handle,'close');closed.push(()=>close.mock.calls.length);
  if(String(args[0])===file){const stat=handle.stat;handle.stat=(async(...statArgs:unknown[])=>{const result=await Reflect.apply(stat,handle,statArgs);result.uid+=1n;return result;}) as typeof handle.stat;}
  return handle;
 });
 const s=await get();await expect(s.read('database.json')).rejects.toThrow(/^PRIVATE_FILE_INVALID$/);await s.close();
 expect(closed.length).toBeGreaterThan(3);for(const count of closed)expect(count()).toBe(1);
});
it('closes directory FDs after marker failure and does not conceal opened resources',async()=>{
 const actual=await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises'),closed:(()=>number)[]=[];
 io.open.mockImplementation(async(...args:Parameters<typeof fs.open>)=>{
  const handle=await actual.open(...args),close=vi.spyOn(handle,'close');closed.push(()=>close.mock.calls.length);return handle;
 });
 await fs.writeFile(join(anchor,'scope.json'),'{}');await expect(get()).rejects.toThrow(/^PRIVATE_SCOPE_INVALID$/);
 expect(closed.length).toBe(3);for(const count of closed)expect(count()).toBe(1);
});
it('rejects insecure ancestors even when the immediate private parent is0700',async()=>{
 const nested=join(parent,'nested');await fs.mkdir(nested,{mode:0o700});await fs.mkdir(join(nested,'run-one'),{mode:0o700});
 await fs.writeFile(join(nested,'run-one','scope.json'),JSON.stringify(expected),{mode:0o600});await fs.chmod(parent,0o777);
 await expect(openPrivateReadScope({parent:nested,identity:expected})).rejects.toThrow(/^PRIVATE_SCOPE_INVALID$/);
});
it('rejects directory mode drift after a scope opens',async()=>{
 const s=await get();await fs.chmod(anchor,0o750);await expect(s.read('database.json')).rejects.toThrow(/^PRIVATE_FILE_INVALID$/);
});
it('waits for an active read to close when closing the scope and never returns its bytes',async()=>{
 const s=await get(),actual=await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
 let signal!:()=>void,release!:()=>void;
 const started=new Promise<void>(resolve=>{signal=resolve}),gate=new Promise<void>(resolve=>{release=resolve});
 io.open.mockImplementation(async(...args:Parameters<typeof fs.open>)=>{
  const handle=await actual.open(...args);
  if(String(args[0])===file){const original=handle.read;handle.read=(async(...readArgs:unknown[])=>{signal();await gate;return Reflect.apply(original,handle,readArgs);}) as typeof handle.read;}
  return handle;
 });
 const reading=s.read('database.json');await started;const closing=s.close();release();
 await expect(reading).rejects.toThrow(/^PRIVATE_FILE_INVALID$/);await closing;
 await expect(s.read('database.json')).rejects.toThrow(/^PRIVATE_FILE_INVALID$/);
});

it('opens only read-only descriptors and cannot create or truncate files',async()=>{
 const s=await get();await s.read('database.json');await s.close();
 for(const [,flags] of io.open.mock.calls){
  expect(typeof flags).toBe('number');
  expect(Number(flags)&(constants.O_WRONLY|constants.O_RDWR|constants.O_CREAT|constants.O_TRUNC|constants.O_APPEND)).toBe(0);
 }
});
it('matches actual synthetic file metadata without deleting or modifying the file',async()=>{
 const s=await get(),{receipt}=await s.read('database.json');
 const result=evaluatePrivateCleanup({identity:expected,ownerUid:process.getuid!(),anchorUnchanged:true,
  creation:{...receipt,phase:'UNPUBLISHED',exclusive:true},observed:receipt});
 expect(result).toEqual({decision:'MATCHED_UNPUBLISHED_RECORD'});
 expect(await fs.readFile(file,'utf8')).toBe('{"synthetic":true}');
});
it('attempts all owned directory closes and returns a fixed error if one close fails',async()=>{
 const actual=await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises'),closed:(()=>number)[]=[];
 io.open.mockImplementation(async(...args:Parameters<typeof fs.open>)=>{
  const handle=await actual.open(...args),original=handle.close.bind(handle);
  const close=vi.spyOn(handle,'close').mockImplementation(async()=>{await original();if(String(args[0])===parent)throw Error('synthetic-private-canary');});
  closed.push(()=>close.mock.calls.length);return handle;
 });
 const s=await get();await expect(s.close()).rejects.toThrow(/^PRIVATE_SCOPE_CLOSE_FAILED$/);
 for(const count of closed)expect(count()).toBe(1);
});

it('rejects shutdown that arrives during the final marker FD close',async()=>{
 const s=await get(),actual=await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
 let markerCount=0,signal!:()=>void,release!:()=>void;
 const reached=new Promise<void>(resolve=>{signal=resolve}),gate=new Promise<void>(resolve=>{release=resolve});
 io.open.mockImplementation(async(...args:Parameters<typeof fs.open>)=>{
  const handle=await actual.open(...args);
  if(String(args[0])===join(anchor,'scope.json')&&++markerCount===2){
   const original=handle.close.bind(handle);handle.close=async()=>{await original();signal();await gate;};
  }
  return handle;
 });
 const reading=s.read('database.json');await reached;const closing=s.close();release();
 await expect(reading).rejects.toThrow(/^PRIVATE_FILE_INVALID$/);await closing;
});

it.each(['replace','mode'])('rejects upper ancestor %s after opening a nested scope',async change=>{
 const upper=join(parent,'upper'),nested=join(upper,'private'),generation=join(nested,'run-one');
 await fs.mkdir(generation,{recursive:true,mode:0o700});
 await fs.writeFile(join(generation,'scope.json'),JSON.stringify(expected),{mode:0o600});
 await fs.writeFile(join(generation,'database.json'),'{"synthetic":true}',{mode:0o600});
 const s=await openPrivateReadScope({parent:nested,identity:expected});scopes.push(s);
 if(change==='mode')await fs.chmod(upper,0o750);
 else {
  await fs.rename(upper,upper+'.saved');await fs.mkdir(upper,{mode:0o700});
  await fs.rename(join(upper+'.saved','private'),nested);
 }
 await expect(s.read('database.json')).rejects.toThrow(/^PRIVATE_FILE_INVALID$/);
});
it.each([1,7,4096])('assembles repeated short reads of at most %i bytes without dropping bytes',async cap=>{
 const content=new Uint8Array(9001).map((_,i)=>i%251);await fs.writeFile(file,content);
 const s=await get(),actual=await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
 io.open.mockImplementation(async(...args:Parameters<typeof fs.open>)=>{
  const handle=await actual.open(...args);
  if(String(args[0])===file){
   const original=handle.read;
   handle.read=(async(buffer:Uint8Array,offset:number,length:number,position:number)=>
    Reflect.apply(original,handle,[buffer,offset,Math.min(cap,length),position])) as typeof handle.read;
  }
  return handle;
 });
 const result=await s.read('database.json');
 expect(result.bytes).toEqual(content);expect(result.receipt.stamp.size).toBe('9001');
});
it('rejects an OS read error after partial bytes, closes the FD and keeps the scope reusable',async()=>{
 const s=await get(),actual=await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
 let calls=0,failedHandle:Awaited<ReturnType<typeof fs.open>>|undefined;
 io.open.mockImplementation(async(...args:Parameters<typeof fs.open>)=>{
  const handle=await actual.open(...args);
  if(String(args[0])===file){
   failedHandle=handle;const original=handle.read;
   handle.read=(async(buffer:Uint8Array,offset:number,length:number,position:number)=>{
    if(++calls===2)throw Object.assign(Error('synthetic-read-canary'),{code:'EIO'});
    return Reflect.apply(original,handle,[buffer,offset,Math.min(3,length),position]);
   }) as typeof handle.read;
  }
  return handle;
 });
 try {await s.read('database.json');throw Error('expected rejection');}
 catch(e){expect((e as Error).message).toBe('PRIVATE_FILE_INVALID');expect((e as Error).cause).toBeUndefined();}
 expect(calls).toBe(2);expect(failedHandle!.fd).toBe(-1);
 io.open.mockImplementation(actual.open);
 expect(new TextDecoder().decode((await s.read('database.json')).bytes)).toBe('{"synthetic":true}');
});
it('close waits for all concurrent reads and blocks results and new reads',async()=>{
 const s=await get(),actual=await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
 const releases:(()=>void)[]=[],started:Promise<void>[]=[],signals:(()=>void)[]=[];
 const opened:Awaited<ReturnType<typeof fs.open>>[]=[];
 for(let i=0;i<2;i++)started.push(new Promise<void>(resolve=>signals.push(resolve)));
 let index=0;
 io.open.mockImplementation(async(...args:Parameters<typeof fs.open>)=>{
  const handle=await actual.open(...args);opened.push(handle);
  if(String(args[0])===file){
   const n=index++,gate=new Promise<void>(resolve=>{releases[n]=resolve}),original=handle.read;
   handle.read=(async(...readArgs:unknown[])=>{signals[n]!();await gate;return Reflect.apply(original,handle,readArgs);}) as typeof handle.read;
  }
  return handle;
 });
 // Attach rejection handlers before triggering close to avoid unhandled rejections.
 const results=[s.read('database.json'),s.read('database.json')].map(p=>p.then(()=>({ok:true,message:''}),e=>({ok:false,message:(e as Error).message})));
 try{
  await Promise.all(started);let finished=false;
  const closing=s.close().then(()=>{finished=true});
  releases[0]!();expect(await Promise.race(results)).toEqual({ok:false,message:'PRIVATE_FILE_INVALID'});
  expect(finished).toBe(false);
  await expect(s.read('database.json')).rejects.toThrow(/^PRIVATE_FILE_INVALID$/);
  releases[1]!();expect(await Promise.all(results)).toEqual([{ok:false,message:'PRIVATE_FILE_INVALID'},{ok:false,message:'PRIVATE_FILE_INVALID'}]);
  await closing;expect(finished).toBe(true);
  for(const handle of opened)expect(handle.fd).toBe(-1);
 }finally{for(const release of releases)release();}
});
