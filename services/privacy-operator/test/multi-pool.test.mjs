import test from 'node:test';
import assert from 'node:assert/strict';
import {poolConfigs,migratePoolState,selectedPool,associationDeposits} from '../src/multi-pool.mjs';
import {proofFor} from '../src/lib.mjs';
const old={pool:'0x0000000000000000000000000000000000000001',asset:'0x0000000000000000000000000000000000000011',deploymentBlock:'1'};
const next={pool:'0x0000000000000000000000000000000000000002',asset:'0x0000000000000000000000000000000000000022',deploymentBlock:'2'};
const pools=poolConfigs([old,next],old);
test('legacy snapshot migration preserves labels, lease, history and recovery leaves',()=>{
 const prior={snapshotVersion:1,deposits:[{label:'11'}],withdrawals:[{newCommitment:'33'}],ragequits:[],stateLeaves:['111','33'],safeBlock:'25',lastScannedBlock:'25',publishedLabels:['11'],publishedRoot:'991',rootLeaseUntil:123456};
 const state=migratePoolState(prior,pools,old);
 assert.equal(state.snapshotVersion,2);assert.deepEqual(state.pools[old.pool].stateLeaves,prior.stateLeaves);assert.equal(state.pools[old.pool].lastScannedBlock,'25');assert.equal(state.rootLeaseUntil,123456);assert.deepEqual(state.publishedLabels,['11']);
 state.pools[next.pool]={deposits:[{label:'22'}],stateLeaves:['222']};
 assert.deepEqual(associationDeposits(state,pools).map(d=>d.label),['11','22']);
 const labels=associationDeposits(state,pools).map(d=>BigInt(d.label));assert.equal(proofFor(labels,11n).tree.root,proofFor(labels,22n).tree.root);
 assert.throws(()=>proofFor(state.pools[old.pool].stateLeaves.map(BigInt),222n));
 assert.equal(migratePoolState(state,pools,old),state);
 assert.throws(()=>migratePoolState(state,[old],old),/removed/);
});
test('configuration cannot remove legacy pool, duplicate assets or accept foreign scope',()=>{
 assert.throws(()=>poolConfigs([next],old),/legacy/);assert.throws(()=>poolConfigs([old,{...next,asset:old.asset}],old),/duplicate/);
 assert.equal(selectedPool(pools,undefined,old).pool,old.pool);assert.equal(selectedPool(pools,next.pool,old).asset,next.asset);
 assert.throws(()=>selectedPool(pools,'0x0000000000000000000000000000000000000003',old),/mismatch/);
 assert.throws(()=>associationDeposits({pools:{[old.pool]:{deposits:[{label:'11'}]},[next.pool]:{deposits:[{label:'11'}]}}},pools),/collision/);
});
