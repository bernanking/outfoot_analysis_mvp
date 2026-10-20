// Narrow, hash-checked backport for postgres 3.4.9. No dependency download or
// runtime mutation. See patches/postgres-3.4.9.md for upstream provenance/removal.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
export const hash=text=>createHash('sha256').update(text).digest('hex');
export function transform(source,kind) {
 const replace=(before,after)=>{if(source.split(before).length!==2)throw Error('DRIVER_PATCH_SOURCE_MISMATCH');source=source.replace(before,after);};
 if(kind==='connection') {
  replace('  function nextWrite(fn) {\n',`  function nextWrite(fn) {
    if (!socket) {
      nextWriteTimer !== null && clearImmediate(nextWriteTimer)
      chunk = nextWriteTimer = null
      error(Errors.connection('CONNECTION_CLOSED', options, socket))
      return false
    }
`);
  replace('    incomings = null\n    clearImmediate(nextWriteTimer)\n','    incomings = null\n    clearImmediate(nextWriteTimer)\n    chunk = nextWriteTimer = null\n');
  replace("    !hadError && (query || sent.length) && error(Errors.connection('CONNECTION_CLOSED', options, socket))\n", "    !hadError && (query || sent.length) && error(Errors.connection('CONNECTION_CLOSED', options, socket))\n    query = results = errorResponse = null\n    result = new Result()\n    rows = 0\n");
 } else if(kind==='index') {
  replace('    let savepoints = 0\n      , connection\n','    let savepoints = 0\n      , connection\n      , closedError\n');
  replace('        new Promise((_, reject) => connection.onclose = reject)',`        new Promise((_, reject) => connection.onclose = error => {
          closedError = error
          while (queries.length)
            queries.shift().reject(error)
          reject(error)
        })`);
  replace('        q.catch(e => uncaughtError || (uncaughtError = e))\n', '        q.catch(e => uncaughtError || (uncaughtError = e))\n        if (closedError)\n          return q.reject(closedError)\n');
 }else throw Error('DRIVER_PATCH_SOURCE_MISMATCH');
 return source;
}
export function patchedSource(source,entry) {
 const current=hash(source);
 if(current===entry.after)return source;
 if(current!==entry.before)throw Error('DRIVER_PATCH_SOURCE_MISMATCH');
 const result=transform(source,entry.kind);
 if(hash(result)!==entry.after)throw Error('DRIVER_PATCH_SOURCE_MISMATCH');
 return result;
}
export async function patch(checkOnly=false) {
 const root=fileURLToPath(new URL('../',import.meta.url));
 const directory=dirname(dirname(fileURLToPath(import.meta.resolve('postgres'))));
 const pkg=JSON.parse(await readFile(resolve(directory,'package.json'),'utf8'));
 if(pkg.version!=='3.4.9'||pkg.license!=='Unlicense')throw Error('DRIVER_PATCH_VERSION_MISMATCH');
 const manifest=JSON.parse(await readFile(resolve(root,'patches/postgres-3.4.9.json'),'utf8'));
 // Validate EVERY file before changing any. An interrupted partial apply is replayable.
 const files=await Promise.all(manifest.map(async entry=>{
  if(!/^(src|cjs\/src)\/(index|connection)\.js$/.test(entry.path))throw Error('DRIVER_PATCH_SOURCE_MISMATCH');
  const file=resolve(directory,entry.path),source=await readFile(file,'utf8');
  return {file,source,next:patchedSource(source,entry)};
 }));
 if(checkOnly&&files.some(f=>f.source!==f.next))throw Error('DRIVER_PATCH_REQUIRED');
 if(!checkOnly)for(const f of files)if(f.source!==f.next)await writeFile(f.file,f.next);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
 try{await patch(process.argv.includes('--check'));console.log('postgres 3.4.9 Node disconnect backport verified');}
 catch{console.error('POSTGRES_DRIVER_PATCH_NOT_VERIFIED');process.exitCode=1;}
}
