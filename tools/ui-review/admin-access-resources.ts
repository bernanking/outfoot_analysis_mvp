/** Import-safe scoped observation. Transport is always supplied by the caller. */
export type Resource={id:string;name:string;state:string};
const categories=['containers','networks','volumes'] as const;
type Category=typeof categories[number];
export type ResourceScope={project:string;containers:Partial<Record<'postgres'|'s3',string>>};
export type ResourceGroup=Record<Category,Resource[]>&{presence:Record<Category,'present'|'absent'>};
export type ResourceSnapshot={target:ResourceGroup;protected:ResourceGroup;launchd:{id:string;name:string;state:'running'|'stopped'|'unloaded';exitStatus:number|null}};
const label='com.outfoot.ui23.local-user-test-20261110',protectedProject='outfoot-ui23-5991dbcf';
const sort=(rows:Resource[])=>[...rows].sort((a,b)=>JSON.stringify(a)<JSON.stringify(b)?-1:JSON.stringify(a)>JSON.stringify(b)?1:0);
function parseRows(raw:string,kind:Category,belongs:(row:Record<string,unknown>)=>boolean):Resource[]{
 try{
  const result:Resource[]=[];
  for(const line of raw.trim()?raw.trim().split('\n'):[]){
   const r=JSON.parse(line) as Record<string,unknown>;
   if(!r||typeof r!=='object'||Array.isArray(r))throw Error();
   // Defensive post-filtering: unrelated names/IDs never reach evidence or comparison.
   if(!belongs(r))continue;
   if(Object.keys(r).sort().join(',')!==(kind==='containers'?'id,name,project,state':'id,name,state')||![r.id,r.name,r.state].every(v=>typeof v==='string'&&v.length>0&&v.length<=300&&/^[A-Za-z0-9_./:<>-]+$/.test(v)))throw Error();
   if(kind==='containers'&&(typeof r.project!=='string'||!['created','running','paused','restarting','removing','exited','dead'].includes(r.state as string)))throw Error();
   if(kind!=='containers'&&r.state!=='present')throw Error();
   if(['containers','networks'].includes(kind)&&!/^[a-f0-9]{64}$/.test(r.id as string))throw Error();
   if(kind==='volumes'&&r.id!==r.name)throw Error();
   result.push({id:r.id as string,name:r.name as string,state:r.state as string});
  }
  if(new Set(result.map(r=>r.id)).size!==result.length)throw Error();
  return sort(result);
 }catch{throw Error('ADMIN_ACCESS_RESOURCE_INVALID');}
}
function parseLaunchd(raw:string):ResourceSnapshot['launchd']{
 const lines=raw.trim().split('\n');
 if(!/^PID\s+Status\s+Label$/.test(lines.shift()??''))throw Error('ADMIN_ACCESS_RESOURCE_INVALID');
 let found:ResourceSnapshot['launchd']|undefined;
 for(const line of lines){
  // Unrelated rows may have different formats; never store or validate their contents.
  if(!line.trim().split(/\s+/).includes(label))continue;
  const m=line.match(/^(\d+|-)\s+(-?\d+)\s+(\S+)$/);
  if(found||!m||m[3]!==label||!Number.isSafeInteger(Number(m[2])))throw Error('ADMIN_ACCESS_RESOURCE_INVALID');
  found={id:m[1]!,name:label,state:m[1]==='-'?'stopped':'running',exitStatus:Number(m[2])};
 }
 return found??{id:'none',name:label,state:'unloaded',exitStatus:null};
}
function merge(rows:Resource[]):Resource[]{
 const byId=new Map<string,Resource>();
 for(const row of rows){const prior=byId.get(row.id);if(prior&&JSON.stringify(prior)!==JSON.stringify(row))throw Error('ADMIN_ACCESS_RESOURCE_INCONSISTENT');byId.set(row.id,row);}
 return sort([...byId.values()]);
}
export async function captureResources(io:{docker:(args:string[])=>Promise<string>;launchd:()=>Promise<string>},checkpoint:()=>void=()=>{},scope?:ResourceScope):Promise<ResourceSnapshot>{
 if(!scope||!/^outfoot-ui23-[a-f0-9]{8}$/.test(scope.project)||scope.project===protectedProject||!scope.containers||Object.keys(scope.containers).some(k=>!['postgres','s3'].includes(k))||Object.values(scope.containers).some(id=>typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id)))throw Error('ADMIN_ACCESS_RESOURCE_SCOPE');
 const query=async(work:()=>Promise<string>)=>{checkpoint();try{return await work();}catch{throw Error('ADMIN_ACCESS_RESOURCE_QUERY_FAILED');}};
 const containerFormat='{"id":{{json .ID}},"name":{{json .Names}},"state":{{json .State}},"project":{{json (.Label "com.docker.compose.project")}}}';
 async function collect(project:string,ids:string[]):Promise<ResourceGroup>{
  const containerRows=await query(()=>io.docker(['container','ls','--all','--no-trunc','--filter','label=com.docker.compose.project='+project,'--format',containerFormat]));
  const containers=parseRows(containerRows,'containers',r=>r.project===project);
  // Include exact state IDs even if a container loses its label or is renamed.
  for(const id of ids){const raw=await query(()=>io.docker(['container','ls','--all','--no-trunc','--filter','id='+id,'--format',containerFormat]));containers.push(...parseRows(raw,'containers',r=>r.id===id));}
  const network=project+'_local';
  const networks=parseRows(await query(()=>io.docker(['network','ls','--no-trunc','--filter','name=^'+network+'$','--format','{"id":{{json .ID}},"name":{{json .Name}},"state":"present"}'])),'networks',r=>r.name===network);
  // Volumes are external to compose: use the exact project prefix with regex anchors.
  const volumes=parseRows(await query(()=>io.docker(['volume','ls','--filter','name=^'+project+'_[A-Za-z0-9_.-]+$','--format','{"id":{{json .Name}},"name":{{json .Name}},"state":"present"}'])),'volumes',r=>typeof r.name==='string'&&r.name.startsWith(project+'_'));
  return {containers:merge(containers),networks,volumes,presence:{containers:containers.length?'present':'absent',networks:networks.length?'present':'absent',volumes:volumes.length?'present':'absent'}};
 }
 const target=await collect(scope.project,[...new Set(Object.values(scope.containers))]);
 const protectedResources=await collect(protectedProject,[]);
 const launchd=parseLaunchd(await query(io.launchd));
 // Images are intentionally not queried: these audit tools do not change images.
 return {target,protected:protectedResources,launchd};
}
export function compareResources(before:ResourceSnapshot|undefined,after:ResourceSnapshot|undefined){
 if(!before||!after)return {ok:false,classification:'UNAVAILABLE',differences:['SNAPSHOT_UNAVAILABLE']};
 const differences:string[]=[];
 for(const group of ['target','protected'] as const)for(const category of categories)if(JSON.stringify(sort(before[group][category]))!==JSON.stringify(sort(after[group][category]))||before[group].presence[category]!==after[group].presence[category])differences.push(group+'.'+category);
 if(JSON.stringify(before.launchd)!==JSON.stringify(after.launchd))differences.push('launchd');
 return {ok:!differences.length,classification:differences.length?'CHANGED':'MATCH',differences};
}
