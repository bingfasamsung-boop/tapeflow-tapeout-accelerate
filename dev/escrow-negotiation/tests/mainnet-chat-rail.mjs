import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {MainnetChatRail} from '../src/mainnet-chat-rail.mjs';
import {MAINNET_TAPESEND,setupABI} from '../public/tapesend-mainnet-protocol.mjs';
import {accountScopeTyped} from '../public/chat-account-protocol.mjs';
const require=createRequire(import.meta.url),E=require('../../../contracts/node_modules/ethers');

async function fixture(){
  const owner=new E.Wallet(E.id('LOCAL rail owner')),peer=new E.Wallet(E.id('LOCAL rail peer')),aux=new E.Wallet(E.id('LOCAL rail aux'));
  const now=1800000000000,id='TF-1111111111111111',messageId='11111111-1111-1111-1111-111111111111',scope={chatAccount:aux.address,maxGasUnits:600000,maxGasPrice:'2',gasBudget:'1200000',expiresAt:now/1000+3600};
  const permission={id:E.id('LOCAL permission'),value:scope,kind:'mainnet-isolated',revoked:false,used:1};
  const call={target:MAINNET_TAPESEND[196].hub,value:'0',data:new E.Interface(setupABI.hub).encodeFunctionData('send',[peer.address,1,E.id('recipient'),E.id(messageId),'0x'+'54'.repeat(200)])};
  const raw=await aux.signTransaction({chainId:196,type:0,to:call.target,value:0,data:call.data,nonce:0,gasPrice:1,gasLimit:100000});
  let data={orders:{[id]:{id,chainId:196,buyer:owner.address,seller:peer.address,joined:true,chatPermissions:{[owner.address.toLowerCase()]:permission},messages:[{id:messageId,sender:owner.address,transport:{mode:'tapesend',status:'queued',permission,attempts:0}}]}},tapeSendOperations:{}},queue=Promise.resolve(),broadcasts=[];
  const store={get data(){return data},mutate(fn){const result=queue.then(()=>{const next=structuredClone(data),v=fn(next);data=next;return v});queue=result.catch(()=>{});return result}};
  const reader=()=>({send:async method=>{assert(['eth_chainId','eth_call'].includes(method));return method==='eth_chainId'?'0xc4':'0x'}});
  const rt={enabled:true,primary:reader(),witness:reader(),broadcast:async bytes=>{broadcasts.push(bytes);return E.keccak256(bytes)}};
  const rail=new MainnetChatRail(E,{runtimes:{196:rt},store,now:()=>now});
  rail.messageContext=async(o,w,m)=>{assert.equal(o.id,id);assert.equal(w,owner.address);assert.equal(m,messageId);return store.data.orders[id].messages[0].transport.rawTransaction?{prior:store.data.orders[id].messages[0].transport}:{call,nonce:0,scope}};
  rail.reconcile=async()=>({status:'pending'});
  return {owner,peer,aux,rail,store,rt,raw,id,messageId,broadcasts,order:()=>store.data.orders[id],transport:()=>store.data.orders[id].messages[0].transport};
}
test('exact auxiliary transaction is durably saved before broadcast; duplicate clicks share one result',async()=>{
  const f=await fixture(),old=f.rt.broadcast;f.rt.broadcast=async raw=>{assert.equal(f.transport().rawTransaction,raw);return old(raw)};
  await Promise.all([f.rail.submit(f.order(),f.owner.address,f.messageId,f.raw),f.rail.submit(f.order(),f.owner.address,f.messageId,f.raw)]);
  assert.equal(f.broadcasts.length,1);assert.equal(f.transport().status,'pending');assert.equal(f.transport().transactionHash,E.keccak256(f.raw));
  await f.rail.submit(f.order(),f.owner.address,f.messageId,f.raw);assert.equal(f.broadcasts.length,1);
});
test('foreign signer, changed calldata/value/nonce/Gas and another chain never broadcast',async()=>{
  for(const change of [{to:E.ZeroAddress},{data:'0x1234'},{value:1},{nonce:1},{chainId:56},{gasPrice:3},{gasLimit:600001}]){
    const f=await fixture(),tx=E.Transaction.from(f.raw),raw=await f.aux.signTransaction({chainId:196,type:0,to:tx.to,data:tx.data,value:0,nonce:0,gasPrice:1,gasLimit:100000,...change});
    await assert.rejects(()=>f.rail.submit(f.order(),f.owner.address,f.messageId,raw));assert.equal(f.broadcasts.length,0);
  }
  const f=await fixture(),tx=E.Transaction.from(f.raw),raw=await f.peer.signTransaction({chainId:196,type:0,to:tx.to,data:tx.data,value:0,nonce:0,gasPrice:1,gasLimit:100000});await assert.rejects(()=>f.rail.submit(f.order(),f.owner.address,f.messageId,raw));assert.equal(f.broadcasts.length,0);
});
test('witness preflight failure, revoked permission and exhausted budget send nothing',async()=>{
  for(const mutate of [f=>{f.rt.witness.send=async()=>{throw Error('RPC failed')}},f=>{f.order().chatPermissions[f.owner.address.toLowerCase()].revoked=true},f=>{f.order().chatPermissions[f.owner.address.toLowerCase()].value.gasBudget='1'}]){
    const f=await fixture();mutate(f);await assert.rejects(()=>f.rail.submit(f.order(),f.owner.address,f.messageId,f.raw));assert.equal(f.broadcasts.length,0);assert.equal(f.transport().rawTransaction,undefined);
  }
});
test('uncertain broadcast retains original bytes and hash, not a false success',async()=>{
  const f=await fixture();f.rt.broadcast=async()=>{throw Error('timeout AFTER submission')};await f.rail.submit(f.order(),f.owner.address,f.messageId,f.raw);assert.equal(f.transport().status,'pending');assert.equal(f.transport().rawTransaction,f.raw);assert(f.transport().error);
});
test('bounded recovery resends only identical bytes; never allocates a new transaction',async()=>{
  const f=await fixture();await f.rail.submit(f.order(),f.owner.address,f.messageId,f.raw);
  await Promise.all([f.rail.resume(f.order(),f.owner.address,f.messageId),f.rail.resume(f.order(),f.owner.address,f.messageId)]);assert.equal(f.transport().resumes,1);
  await f.rail.resume(f.order(),f.owner.address,f.messageId);await f.rail.resume(f.order(),f.owner.address,f.messageId);await assert.rejects(()=>f.rail.resume(f.order(),f.owner.address,f.messageId));assert.equal(f.broadcasts.length,4);assert(f.broadcasts.every(raw=>raw===f.raw));
});
test('confirmed and mined-failed messages are queryable but do not rebroadcast',async()=>{
  for(const status of ['confirmed','failed']){const f=await fixture();await f.rail.submit(f.order(),f.owner.address,f.messageId,f.raw);f.rail.reconcile=async()=>({status,blockHash:E.id('canonical'),blockNumber:1});const result=await f.rail.resume(f.order(),f.owner.address,f.messageId);assert.equal(result.status,status);assert.equal(f.broadcasts.length,1)}
});
test('revoked or expired grants permit receipt queries, not resumed broadcast',async()=>{
  for(const mutate of [p=>{p.revoked=true},p=>{p.value.expiresAt=1799999999}]){const f=await fixture();await f.rail.submit(f.order(),f.owner.address,f.messageId,f.raw);mutate(f.order().chatPermissions[f.owner.address.toLowerCase()]);assert.equal((await f.rail.syncMessage(f.order(),f.owner.address,f.messageId)).status,'pending');await assert.rejects(()=>f.rail.resume(f.order(),f.owner.address,f.messageId));assert.equal(f.broadcasts.length,1)}
});
test('another party cannot query or resume the sender intent',async()=>{
  const f=await fixture();await f.rail.submit(f.order(),f.owner.address,f.messageId,f.raw);await assert.rejects(()=>f.rail.syncMessage(f.order(),f.peer.address,f.messageId));await assert.rejects(()=>f.rail.resume(f.order(),f.peer.address,f.messageId));assert.equal(f.broadcasts.length,1);
});
test('canonicality loss or RPC uncertainty demotes confirmed status; DB save alone stays queued',async()=>{
  const f=await fixture();assert.equal((await f.rail.syncMessage(f.order(),f.owner.address,f.messageId)).status,'queued');await f.rail.submit(f.order(),f.owner.address,f.messageId,f.raw);
  f.rail.reconcile=async()=>({status:'confirmed',blockHash:E.id('canonical'),blockNumber:1});await f.rail.syncMessage(f.order(),f.owner.address,f.messageId);assert.equal(f.transport().status,'confirmed');
  f.rail.reconcile=async()=>{throw Error('witness unavailable')};await f.rail.syncMessage(f.order(),f.owner.address,f.messageId);assert.equal(f.transport().status,'pending');assert(f.transport().error);
});
test('stable confirmations back off up to ten minutes; manual queries and reorg checks remain available',async()=>{
  const f=await fixture();await f.rail.submit(f.order(),f.owner.address,f.messageId,f.raw);let reads=0;f.rail.reconcile=async()=>{reads++;return {status:'confirmed',blockHash:E.id('canonical'),blockNumber:1}};
  await f.rail.syncMessage(f.order(),f.owner.address,f.messageId);await f.rail.cycle();assert.equal(reads,1);
  for(let i=0;i<6;i++)await f.rail.syncMessage(f.order(),f.owner.address,f.messageId);assert.equal(f.transport().verificationIntervalMs,600000);
  await f.store.mutate(data=>{data.orders[f.id].messages[0].transport.nextVerificationAt=0});await Promise.all([f.rail.cycle(),f.rail.cycle()]);assert.equal(reads,8);
});
test('a price drop during the wallet prompt preserves the approved ceiling, not an arbitrary higher cap',async()=>{
  const f=await fixture(),sender={circuits:f.peer.address,tokenId:'1',endpoint:E.id('sender')},recipient={endpoint:E.id('recipient')};
  f.rt.binding=()=>({setupGrant:{maxGasPrice:'2'}});
  f.rail.context=async()=>({tapeSend:{sender,recipient},account:f.aux.address,gas:{maxGasPrice:'1',gasBudget:'1200000'}});
  const p={orderKey:E.id(f.id),wallet:f.owner.address,chatAccount:f.aux.address,peer:f.peer.address,chainId:196,expiresAt:Math.floor(Date.now()/1000)+3600,maxMessages:100,gasBudget:'1200000',maxGasPrice:'2',maxGasUnits:600000,encryptedChat:E.ZeroAddress,sendHub:MAINNET_TAPESEND[196].hub,circuits:sender.circuits,tokenId:'1',endpoint:recipient.endpoint};
  const typed=accountScopeTyped(p),signature=await f.owner.signTypedData(typed.domain,typed.types,typed.value);assert.equal((await f.rail.authorize(f.order(),f.owner.address,p,signature)).kind,'mainnet-isolated');
  const higher={...p,maxGasPrice:'3'},other=accountScopeTyped(higher),bad=await f.owner.signTypedData(other.domain,other.types,other.value);await assert.rejects(()=>f.rail.authorize(f.order(),f.owner.address,higher,bad));
});
