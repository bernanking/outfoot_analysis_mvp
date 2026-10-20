// Copy the resolved production dependency closure from the already verified npm-ci
// tree. Never resolve/download a new version or copy workspace source/fixtures.
import {readFile,cp,mkdir,realpath} from 'node:fs/promises';
import {dirname,join,relative,resolve} from 'node:path';
import process from 'node:process';
import console from 'node:console';
const root=process.cwd(),out=resolve(process.argv[2]);
const seen=new Set();
async function locate(name,from){
 let base=from;
 while(true){const path=join(base,'node_modules',name);try{await readFile(join(path,'package.json'));return realpath(path);}catch(e){if(e.code!=='ENOENT')throw e;}
 const next=dirname(base);if(next===base)throw Error('RUNTIME_DEPENDENCY_MISSING');base=next;}
}
async function collect(name,from){
 const source=await locate(name,from);if(seen.has(source))return;seen.add(source);
 const rel=relative(join(root,'node_modules'),source);if(rel.startsWith('..')||!rel)throw Error('RUNTIME_WORKSPACE_NOT_BUNDLED');
 const pkg=JSON.parse(await readFile(join(source,'package.json'),'utf8'));
 const dest=join(out,'node_modules',rel);await mkdir(dirname(dest),{recursive:true});
 await cp(source,dest,{recursive:true,filter:p=>!p.endsWith('.map')&&!relative(source,p).split('/').includes('node_modules')});
 for(const dep of Object.keys(pkg.dependencies??{}))await collect(dep,source);
 for(const dep of Object.keys(pkg.optionalDependencies??{})){try{await locate(dep,source);}catch{continue;}await collect(dep,source);}
 for(const dep of Object.keys(pkg.peerDependencies??{})){if(pkg.peerDependenciesMeta?.[dep]?.optional)continue;await collect(dep,source);}
}
for(const name of process.argv.slice(3))await collect(name,root);
console.log('runtime dependency closure copied:',seen.size);
