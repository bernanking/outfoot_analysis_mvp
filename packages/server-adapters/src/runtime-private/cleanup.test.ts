import {expect,it} from 'vitest';
import {evaluatePrivateCleanup} from './cleanup.ts';
const identity={generation:'run-one',service:'api',deploymentId:'review-one',target:{host:'db.synthetic.invalid',port:5432,database:'outfoot_m02a',identityToken:'00000000-0000-4000-8000-000000000001',systemId:'123'}};
const stamp={dev:'1',ino:'2',uid:501,mode:0o600,nlink:1,size:'18',mtimeNs:'100',ctimeNs:'101'};
const receipt=()=>({identity:structuredClone(identity),name:'database.json',stamp:{...stamp}});
const input=()=>({identity:structuredClone(identity),ownerUid:501,anchorUnchanged:true,creation:{...receipt(),phase:'UNPUBLISHED',exclusive:true},observed:receipt()});
const preserve={decision:'PRESERVE'};
it('matches only complete same-generation exclusive unpublished metadata, not deletion authority',()=>{
 const value=input(),before=structuredClone(value);
 expect(evaluatePrivateCleanup(value)).toEqual({decision:'MATCHED_UNPUBLISHED_RECORD'});expect(value).toEqual(before);
 expect(evaluatePrivateCleanup(value)).not.toHaveProperty('path');expect(evaluatePrivateCleanup(value)).not.toHaveProperty('delete');
});
it.each(['PUBLISHED','UNKNOWN','',undefined])('preserves lifecycle %s',phase=>expect(evaluatePrivateCleanup({...input(),creation:{...input().creation,phase}})).toEqual(preserve));
it.each(['dev','ino','uid','mode','nlink','size','mtimeNs','ctimeNs'])('preserves changed %s metadata',field=>{
 const v=input();const changed=field==='uid'?502:field==='mode'?0o400:field==='nlink'?2:'999';
 expect(evaluatePrivateCleanup({...v,observed:{...v.observed,stamp:{...v.observed.stamp,[field]:changed}}})).toEqual(preserve);
});
it.each(['generation','service','deploymentId'])('preserves a different expected %s',field=>{
 const v=input();expect(evaluatePrivateCleanup({...v,identity:{...v.identity,[field]:field==='service'?'worker':'other'}})).toEqual(preserve);
});
it.each(['host','port','database','identityToken','systemId'])('preserves a different target %s',field=>{
 const v=input();expect(evaluatePrivateCleanup({...v,identity:{...v.identity,target:{...v.identity.target,[field]:field==='port'?5433:field==='identityToken'?'00000000-0000-4000-8000-000000000002':field==='systemId'?'999':'other'}}})).toEqual(preserve);
});
it('preserves unknown creation, changed anchor, wrong owner, extra PID claims and malformed records',()=>{
 const v=input();
 for(const patch of [{creation:undefined},{anchorUnchanged:false},{anchorUnchanged:undefined},{ownerUid:502},{pid:123},{creation:{...v.creation,exclusive:false}},{creation:{...v.creation,phase:'UNPUBLISHED',pid:123}}])expect(evaluatePrivateCleanup({...v,...patch})).toEqual(preserve);
 for(const raw of [null,undefined,{},true,[]])expect(evaluatePrivateCleanup(raw)).toEqual(preserve);
});
it('preserves mismatched or forbidden names and oversized sections',()=>{
 const v=input();expect(evaluatePrivateCleanup({...v,observed:{...v.observed,name:'auth.json'}})).toEqual(preserve);
 for(const name of ['../database.json','scope.json','unknown'])expect(evaluatePrivateCleanup({...v,creation:{...v.creation,name},observed:{...v.observed,name}})).toEqual(preserve);
 const big={...stamp,size:'65537'};expect(evaluatePrivateCleanup({...v,creation:{...v.creation,stamp:big},observed:{...v.observed,stamp:big}})).toEqual(preserve);
 const worker={...identity,service:'worker'};expect(evaluatePrivateCleanup({...v,identity:worker,creation:{...v.creation,identity:worker,name:'auth.json'},observed:{...v.observed,identity:worker,name:'auth.json'}})).toEqual(preserve);
});
it('uses fixed outcomes without raw causes or values',()=>{
 const v={...input(),cause:'synthetic-private-canary'};
 expect(evaluatePrivateCleanup(v)).toEqual(preserve);expect(JSON.stringify(evaluatePrivateCleanup(v))).not.toContain('canary');
});

it.each(['dev','ino','size','mtimeNs','ctimeNs'])('preserves overlong decimal metadata %s without unbounded integer parsing',field=>{
 const v=input(),large={...stamp,[field]:'9'.repeat(1000)};
 expect(evaluatePrivateCleanup({...v,creation:{...v.creation,stamp:large},observed:{...v.observed,stamp:large}})).toEqual(preserve);
});
