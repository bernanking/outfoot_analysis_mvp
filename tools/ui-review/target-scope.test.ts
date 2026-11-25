import {it} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {createReviewTarget,root,dir} from './target.ts';
it('preserves the existing UI23 target while isolating a new admin-access target',()=>{
 assert.equal(createReviewTarget('ui23').dir,dir);
 assert.equal(createReviewTarget('admin-access').dir,join(root,'.local/admin-access-integration'));
 assert.notEqual(createReviewTarget('admin-access').dir,dir);
});
it('never accepts arbitrary target kinds or paths',()=>{
 for(const input of ['',undefined,'../ui23-review','restore','/tmp/other'])assert.throws(()=>createReviewTarget(input as never),/UI23_TARGET_KIND/);
});

import {validateAdminAccessMarker} from './target-scope.ts';
const expected={directory:'/synthetic/.local/admin-access-integration',token:'11111111-1111-4111-8111-111111111111',project:'outfoot-ui23-11111111'};
const marker={schema:'OUTFOOT_ADMIN_ACCESS_FIXTURE_V1',...expected};
it('requires the separately created purpose receipt to match the current target',()=>{
 assert.doesNotThrow(()=>validateAdminAccessMarker(marker,expected));
 for(const invalid of [undefined,null,{}, {...marker,token:'22222222-2222-4222-8222-222222222222'},{...marker,project:'outfoot-ui23-22222222'},{...marker,directory:'/synthetic/.local/ui23-review'},{...marker,schema:'UI23'},{...marker,extra:true}])assert.throws(()=>validateAdminAccessMarker(invalid,expected),/UI23_TARGET_SCOPE/);
});
