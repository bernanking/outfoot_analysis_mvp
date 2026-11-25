// Static wiring check for the public review-banner build input (UI redesign Task 5, review P3).
// Reads files only: no Docker build, container, server or browser. The rendered banner itself is checked in Task 23.
import {it} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const NAME='OUTFOOT_SYNTHETIC_ENVIRONMENT';
const read=(path:string)=>readFile(new URL('../../'+path,import.meta.url),'utf8');
it('build stage declares the input with default false after npm ci and passes it to the Node web build only there',async()=>{
 const stages=(await read('deploy/docker/Dockerfile')).split(/^(?=FROM )/m).filter(stage=>stage.startsWith('FROM '));
 const build=stages.find(stage=>/ AS build$/m.test(stage.split('\n')[0]!));assert.ok(build);
 const lines=build.split('\n');
 const ci=lines.findIndex(line=>line.startsWith('RUN npm ci '));
 const arg=lines.indexOf(`ARG ${NAME}=false`);
 const web=lines.findIndex(line=>line.startsWith(`RUN ${NAME}="$${NAME}" npm run web:build-node `));
 assert.ok(ci>=0&&arg>ci&&web>arg,'ARG default false must sit after npm ci and before the web build');
 for(const stage of stages.filter(stage=>stage!==build))assert.ok(!stage.includes(NAME),'final images must not declare the input');
});
it('local review image builds pass an explicit true to both targets so they share the build stage',async()=>{
 const builds=(JSON.parse(await read('package.json')) as {scripts:Record<string,string>}).scripts['container:build']!.split('&&').map(part=>part.trim());
 assert.equal(builds.length,2);
 for(const target of ['api','worker'])assert.ok(builds.some(build=>build.startsWith('docker build ')&&build.includes(`--target ${target} `)&&build.includes(`--build-arg ${NAME}=true `)),target);
});
it('Node web build accepts only this input and maps anything but "true" to false',async()=>{
 const config=await read('apps/web/vite.node.config.ts');
 assert.ok(config.includes('envDir:false,envPrefix:[]'));
 assert.ok(config.includes(`'import.meta.env.VITE_SYNTHETIC_ENVIRONMENT':JSON.stringify(process.env.${NAME}==='true'?'true':'false')`));
});
it('Docker context includes the build-time migration checker and versioned SQL, but no local target data',async()=>{
 const rules=(await read('.dockerignore')).split('\n');
 for(const path of ['scripts/check-required-migrations.ts','db/','db/postgres/','db/postgres/migrations/','db/postgres/migrations/*.sql'])assert.ok(rules.includes('!'+path),'missing Docker input: '+path);
 assert.ok(rules.includes('**/.local'));assert.ok(rules.includes('**/dist'));
 for(const path of ['apps/api/vite.config.ts','apps/worker/vite.config.ts'])assert.match(await read(path),/checkRequiredMigrations\(\)/);
});
