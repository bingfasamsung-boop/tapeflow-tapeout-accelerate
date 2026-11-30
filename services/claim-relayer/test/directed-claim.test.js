import {test} from 'node:test';
import assert from 'node:assert/strict';
import {directedClaimPolicy} from '../src/directed-claim.js';
const a='0x'+'11'.repeat(20),b='0x'+'22'.repeat(20),zero='0x'+'00'.repeat(20);
const packet=(to,count=1)=>[a,zero,to,3000n,1000n,2000000000n,1n,BigInt(count)];
test('V6 uses allowlist read and multi voucher method',async()=>{
 let calls=0;const result=await directedClaimPolicy({version:'6',packetId:7n,packet:packet(zero,3),recipient:a,hub:b,abi:[],readContract:async req=>{calls++;assert.equal(req.functionName,'directedRecipientAllowed');assert.deepEqual(req.args,[7n,a]);return true}});
 assert.equal(result,'claimDirectedManyTo');assert.equal(calls,1);
});
test('unlisted V6 recipient denied even when client supplies address',async()=>{
 await assert.rejects(directedClaimPolicy({version:'6',packetId:1n,packet:packet(zero,3),recipient:b,readContract:async()=>false}),{code:'directed_recipient_mismatch'});
});
test('single-recipient V4/V5/V6 paths remain unchanged; no allowlist call',async()=>{
 for(const [version,name] of [['4','claimDirected'],['5','claimDirectedTo'],['6','claimDirectedTo']]){
  const request={version,packetId:1n,packet:packet(a),recipient:a,readContract:async()=>{throw Error('Unexpected read')}};
  assert.equal(await directedClaimPolicy(request),name);await assert.rejects(directedClaimPolicy({...request,recipient:b}),{code:'directed_recipient_mismatch'});
 }
});
