import { createSupabaseMediaStorage } from "./mediaStorage.ts";
import { MediaValidationError } from "@outfoot/api-core";
const assert = (value: unknown) => { if (!value) throw new Error("storage adapter assertion failed"); };
const png=Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGOQazoh13SCAUIBACTGBaFvvdS+AAAAAElFTkSuQmCC"),x=>x.charCodeAt(0));
const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",png)),x=>x.toString(16).padStart(2,"0")).join("");
const quarantine={provider:"SUPABASE_STORAGE" as const,bucket:"outfoot-quarantine",objectPath:"aaa/bbb/ccc"};
const object={...quarantine,bucket:"outfoot-media",objectPath:"aaa/bbb/ddd"};
const input={quarantine,object,size:png.length,mime:"image/png" as const,sha256:hash};
const adapter=(fetcher:typeof fetch)=>createSupabaseMediaStorage({supabaseUrl:"http://internal",publicStorageUrl:"https://storage.invalid/storage/v1",serviceRoleKey:"synthetic-private-key",fetch:fetcher});
Deno.test("signed grants use fixed public host, fixed object and no upsert",async()=>{
 const calls:RequestInit[]=[];
 const storage=adapter(async(url,init)=>{calls.push(init!);const p=new URL(String(url)).pathname.replace("/storage/v1","");return Response.json(p.includes("upload")?{url:`${p}?token=synthetic`}:{signedURL:`${p}?token=synthetic`});});
 const uploaded=await storage.createUploadUrl(quarantine);const read=await storage.createReadUrl(object,60);
 assert(uploaded.url.startsWith("https://storage.invalid/storage/v1/object/upload/sign/outfoot-quarantine/"));assert(read.url.startsWith("https://storage.invalid/storage/v1/object/sign/outfoot-media/"));assert(new Headers(calls[0].headers).get("x-upsert")==="false");
});
Deno.test("verified content is written once to immutable final storage and replay reads existing object",async()=>{
 let final=false,writes=0;
 const storage=adapter(async(url,init)=>{
  if(init?.method==="POST"){writes++;assert(new Headers(init.headers).get("x-upsert")==="false");final=true;return Response.json({ok:true});}
  if(String(url).includes("outfoot-media")&&!final)return Response.json({code:"NoSuchKey"},{status:400});
  return new Response(png.slice());
 });
 const first=await storage.inspectAndPromote(input);await storage.inspectAndPromote(input);assert(first.width===2&&first.height===2&&writes===1);
});
Deno.test("invalid content or excessive declared size never reaches final write",async()=>{
 for(const excessive of [false,true]){
  let writes=0;
  const storage=adapter(async(url,init)=>{if(init?.method==="POST")writes++;if(String(url).includes("outfoot-media"))return new Response(null,{status:404});return new Response(excessive?new Uint8Array():new Uint8Array([1,2,3]),{headers:excessive?{"content-length":"10485761"}:{}});});
  let rejected=false;try{await storage.inspectAndPromote(input);}catch(e){rejected=e instanceof MediaValidationError;}
  assert(rejected&&writes===0);
 }
});
Deno.test("provider response and thrown request details never escape the adapter",async()=>{
 for(const fetcher of [async()=>Response.json({message:"private signed url or query"},{status:503}),async()=>{throw new Error("private signed url or query")}]){
  let message="";try{await adapter(fetcher).createReadUrl(object,60);}catch(e){message=e instanceof Error?e.message:"";}
  assert(message==="media:storage_unavailable");
 }
});
