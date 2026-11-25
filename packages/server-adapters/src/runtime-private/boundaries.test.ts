import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {expect,it} from 'vitest';
import {validatePrivateBundle} from './input.ts';
import {evaluatePrivateStartPolicy} from './policy.ts';
import {encode,apiBundle,apiManifest} from './fixtures.test.data.ts';

it('keeps M1 production modules within an explicit pure import boundary',()=>{
 const imports=new Set(['zod','./json.ts','./input.ts','../../../api-core/src/modules/patients/phoneProtection.ts']);
 const forbidden=new Set(['process','Deno','fetch','console','globalThis','require','eval','Function','WebSocket']);
 for(const name of ['json.ts','input.ts','policy.ts']){
  const source=ts.createSourceFile(name,readFileSync(new URL(name,import.meta.url),'utf8'),ts.ScriptTarget.Latest,true);
  const visit=(node:ts.Node)=>{
   if(ts.isImportDeclaration(node))expect(imports.has((node.moduleSpecifier as ts.StringLiteral).text)).toBe(true);
   if(ts.isIdentifier(node))expect(forbidden.has(node.text)).toBe(false);
   if(ts.isCallExpression(node))expect(node.expression.kind).not.toBe(ts.SyntaxKind.ImportKeyword);
   ts.forEachChild(node,visit);
  };visit(source);
 }
});
it('keeps the private runtime out of public barrels and the pure policy out of entrypoints',()=>{
 for(const name of ['../../../../apps/api/src/index.ts','../../../../apps/worker/src/index.ts','../index.ts']){
  // Paths are relative to this test module, not a mutable working directory.
  const url=new URL(name,import.meta.url);
  expect(readFileSync(url,'utf8')).not.toMatch(/runtime-private|validatePrivateBundle|evaluatePrivateStartPolicy/);
 }
 for(const name of ['../../../../apps/api/src/composition.ts','../../../../apps/worker/src/composition.ts'])expect(readFileSync(new URL(name,import.meta.url),'utf8')).not.toContain('evaluatePrivateStartPolicy');
});
it('returns newly parsed values and does not mutate synthetic source objects or bytes',()=>{
 const b=apiBundle(),m=apiManifest(),raw=encode(b),manifest=encode(m),before=raw.slice(),manifestBefore=manifest.slice();
 const result=validatePrivateBundle(raw,manifest,'api');
 expect(result).not.toBe(b);expect(raw).toEqual(before);expect(manifest).toEqual(manifestBefore);
 expect(evaluatePrivateStartPolicy({bundleBytes:raw,manifestBytes:manifest,service:'api',generation:'run-one'},null)).toEqual({decision:'BLOCKED',code:'PRIVATE_START_BLOCKED'});
 expect(raw).toEqual(before);expect(manifest).toEqual(manifestBefore);
});
