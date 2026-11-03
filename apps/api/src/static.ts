import { readFile,realpath,stat } from 'node:fs/promises';
import { resolve,relative,extname,sep } from 'node:path';
import { randomUUID } from 'node:crypto';
type Handler=(request:Request)=>Promise<Response>;
const csp="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'";
const baseHeaders={'x-content-type-options':'nosniff','content-security-policy':csp,'referrer-policy':'no-referrer'};
const mime:Record<string,string>={'.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.ico':'image/x-icon','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf'};
/** Check the raw HTTP target before WHATWG URL normalization can erase traversal segments. */
export function isSafeRequestPath(raw:string):boolean {
 try {
  const path=decodeURIComponent(raw.split('?')[0]!);
  // Control bytes are deliberately forbidden in an HTTP target.
  // eslint-disable-next-line no-control-regex
  return path.startsWith('/')&&!/[\\\x00-\x1f\x7f%]/.test(path)&&!path.split('/').some(s=>s.startsWith('.'));
 }catch{return false;}
}
const frontendPatterns=[/^\/$/,/^\/(?:home|login|logout|403|404|error|patients|patients\/new|consultations|consultations\/new|q)\/?$/,
 /^\/patients\/[A-Za-z0-9_-]+\/?$/,/^\/consultations\/[A-Za-z0-9_-]+\/(?:intake|questionnaire|visit|media|analysis|result|print)\/?$/,/^\/capture\/[A-Za-z0-9_-]+\/?$/,
 /^\/q\/[A-Za-z0-9_-]+(?:\/complete)?\/?$/,/^\/admin\/(?:users|records(?:\/(?:consultations|audit))?)\/?$/,
 /^\/preview\/admin\/records\/(?:consultations|audit)\/?$/];
function error(request:Request,status:404|405):Response {
 const requestId=randomUUID();
 const body=JSON.stringify({error:{code:status===404?'NOT_FOUND':'METHOD_NOT_ALLOWED',message:status===404?'요청한 대상을 찾을 수 없습니다.':'허용되지 않는 요청 방식입니다.',requestId}});
 return new Response(request.method==='HEAD'?null:body,{status,headers:{...baseHeaders,'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-request-id':requestId,...(status===405?{allow:'GET, HEAD'}:{})}});
}
export async function createStaticHandler(directory:string,api:Handler,connectOrigins:readonly string[]=[]):Promise<Handler> {
 const origins=connectOrigins.map(value=>{const u=new URL(value);if(u.origin!==value||!['https:','http:'].includes(u.protocol)||u.protocol==='http:'&&u.hostname!=='127.0.0.1')throw Error('STATIC_ORIGIN_INVALID');return u.origin;});
 const headers={...baseHeaders,'content-security-policy':csp.replace("connect-src 'self'", "connect-src 'self'"+(origins.length?' '+origins.join(' '):''))};
 let root:string;let index:Uint8Array<ArrayBuffer>;
 try {
  root=await realpath(resolve(directory));
  const marker=JSON.parse(await readFile(resolve(root,'outfoot-build.json'),'utf8'));
  if(marker.platform!=='node'||marker.version!==1)throw Error();
  const indexPath=await realpath(resolve(root,'index.html'));
  if(relative(root,indexPath)!=='index.html')throw Error();
  index=new Uint8Array(await readFile(indexPath));
 }catch{throw Error('STATIC_BUILD_INVALID');}
 return async request=>{
  const url=new URL(request.url);const path=url.pathname;
  // An API miss/error always remains the API's JSON response. No old gateway proxy.
  if(path==='/api'||path.startsWith('/api/'))return api(request);
  if(!isSafeRequestPath(path))return error(request,404);
  if(!['GET','HEAD'].includes(request.method))return error(request,405);
  if(frontendPatterns.some(p=>p.test(path)))return new Response(request.method==='HEAD'?null:index,{headers:{...headers,
   'content-type':'text/html; charset=utf-8','content-length':String(index.byteLength),'cache-control':'no-store'}});
  const decoded=decodeURIComponent(path),type=mime[extname(decoded)];
  if(!type)return error(request,404);
  try {
   const file=await realpath(resolve(root,'.'+decoded));
   const inside=relative(root,file);
   if(!inside||inside.startsWith('..'+sep)||inside==='..'||resolve(root,inside)!==file)return error(request,404);
   const info=await stat(file);if(!info.isFile())return error(request,404);
   const bytes=request.method==='HEAD'?null:new Uint8Array(await readFile(file));
   const immutable=/^\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.[a-z0-9]+$/.test(decoded);
   return new Response(bytes,{headers:{...headers,'content-type':type,'content-length':String(info.size),
    'cache-control':immutable?'public, max-age=31536000, immutable':'public, max-age=0, must-revalidate'}});
  }catch{return error(request,404);}
 };
}
