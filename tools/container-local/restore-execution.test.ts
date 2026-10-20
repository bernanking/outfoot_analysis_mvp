import {it} from 'node:test';
import assert from 'node:assert/strict';
import {requestedApplications} from './restore-execution.ts';
it('implicit Compose starts include both Workers while infrastructure-only starts do not',()=>{
 for(const verb of ['start','up','restart']){
  assert.deepEqual(requestedApplications([verb]),['api','worker','worker2']);
  assert.deepEqual(requestedApplications([verb,'-d','postgres','s3']),[]);
  assert.deepEqual(requestedApplications([verb,'api']),['api']);
  assert.deepEqual(requestedApplications([verb,'api','worker2']),['api','worker2']);
 }
 assert.deepEqual(requestedApplications(['create']),[]);
 assert.deepEqual(requestedApplications(['stop']),[]);
});
