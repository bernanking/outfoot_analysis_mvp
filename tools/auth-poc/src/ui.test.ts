import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createEpoch} from '../ui/epoch.ts';
test('logout or another tab invalidates both late success and failure in the PoC UI',()=>{
 const gate=createEpoch(),login=gate.next();assert.ok(gate.current(login));
 const lookup=gate.next();assert.equal(gate.current(login),false);
 const logout=gate.next();assert.equal(gate.current(lookup),false);assert.ok(gate.current(logout));
 gate.next();assert.equal(gate.current(logout),false);
});
