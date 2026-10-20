import {it} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {patch,patchedSource} from './patch-postgres.mjs';
it('verifies the pinned Node driver patch in both ESM and CJS',async()=>{await patch(true);});
it('rejects unknown driver bytes instead of silently editing them',async()=>{
 const [entry]=JSON.parse(await readFile(new URL('../patches/postgres-3.4.9.json',import.meta.url),'utf8'));
 assert.throws(()=>patchedSource('different source',entry),/DRIVER_PATCH_SOURCE_MISMATCH/);
});
