import {test} from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
import {ChatMaintenance,chatAllocation} from '../src/chat-maintenance.mjs';
import {createUniversalChatAccount} from '../public/chat-account-protocol.mjs';
import {recoveryTyped,verifyRecovery,recoveryCall} from '../public/chat-recovery-protocol.mjs';
import {memoryIntentStore} from '../public/chat-intent-store.mjs';
const E=createRequire(import.meta.url)('../../../contracts/node_modules/ethers');
async function fixture(){
  const owner=new E.Wallet(E.id('LOCAL maintenance owner')),account=await createUniversalChatAccount(E,{wallet:owner.address,chainId:196,secretKey:'0x'+'21'.repeat(32)}),address=account.metadata().address,now=1800000000000,blockHash=E.id('LOCAL canonical block');
  let data={orders:{order:{chainId:196,messages:[],chatPermissions:{[owner.address.toLowerCase()]:{id:E.id('LOCAL chat grant'),revoked:false}}}},chatAccounts:{['196:'+owner.address.toLowerCase()]:{wallet:owner.address,account:address,setupGrant:{maxGasPrice:'2',chatGasBudget:'100000'}}},tapeSendOperations:{}},queue=Promise.resolve(),broadcasts=[],receipts=new Map(),transactions=new Map();
  const store={get data(){return data},mutate(fn){const p=queue.then(()=>{const next=structuredClone(data),result=fn(next);data=next;return result});queue=p.catch(()=>{});return p}};
  const reader=()=>({getBalance:async()=>1000000n,getTransactionCount:async()=>0,estimateGas:async()=>21000n,send:async method=>method==='eth_chainId'?'0xc4':method==='eth_gasPrice'?'0x1':'0x',getTransaction:async hash=>transactions.get(hash)||null,getTransactionReceipt:async hash=>receipts.get(hash)||null,getBlockNumber:async()=>45,getBlock:async()=>({hash:blockHash})});
  const catalog=()=>({snapshot:async()=>({block:42,blockHash})});
  const rt={chainId:196,store,now:()=>now,enabled:true,confirmations:3,primary:reader(),witness:reader(),catalog:catalog(),witnessCatalog:catalog(),binding:w=>store.data.chatAccounts['196:'+w.toLowerCase()],broadcast:async raw=>{assert(maintenance.row(owner.address,Object.keys(store.data.chatMaintenance)[0]).rawTransaction);broadcasts.push(raw);return E.keccak256(raw)}};
  const maintenance=new ChatMaintenance(E,rt);
  async function authorized(kind='withdraw',value='100000'){const q=await maintenance.quote(owner.address,kind,value),typed=q.permit?recoveryTyped(q.permit):null,signature=typed?await owner.signTypedData(typed.domain,typed.types,typed.value):null,op=await maintenance.authorize(owner.address,{quoteId:q.id,signature});return {q,signature,op}}
  function confirm(hash,tx,status=1){transactions.set(hash,tx);receipts.set(hash,{hash,status,blockNumber:42,blockHash,logs:[]})}
  return {owner,account,address,rt,store,maintenance,broadcasts,receipts,transactions,authorized,confirm,binding:()=>rt.binding(owner.address)};
}
test('withdraw scope is separate from chat, only returns native funds to the original owner and journals before broadcast',async()=>{
  const f=await fixture(),{q,signature,op}=await f.authorized();assert.equal(q.proposal.to,f.owner.address);assert.equal(BigInt(q.proposal.value)+BigInt(q.maxGasWei),1000000n);assert(f.store.data.orders.order.chatPermissions[f.owner.address.toLowerCase()].revoked);
  const entry=await f.account.prepareRecovery({permit:q.permit,signature,now:f.rt.now()/1000}),result=await f.maintenance.submit(f.owner.address,{id:op.id,rawTransaction:entry.rawTransaction});assert.equal(result.status,'pending');assert.equal(f.broadcasts.length,1);
  await f.maintenance.submit(f.owner.address,{id:op.id,rawTransaction:entry.rawTransaction});assert.equal(f.broadcasts.length,1);assert.equal((await f.account.loadJournal())[0].purpose,'recovery');
});
test('no third-party receiver, altered chain/value/nonce/Gas, expired permission or ordinary chat signature can authorize recovery',async()=>{
  const f=await fixture(),{q,signature}=await f.authorized();
  for(const change of [{wallet:E.ZeroAddress},{target:E.ZeroAddress},{chatAccount:f.owner.address},{chainId:56},{value:'1'},{nonce:1},{gasPrice:'2'},{gasLimit:21001},{expiresAt:1799999999}]){await assert.rejects(()=>f.account.prepareRecovery({permit:{...q.permit,...change},signature,now:f.rt.now()/1000}))}
  assert.throws(()=>verifyRecovery(E,{permit:q.permit,signature:awaitSignaturePlaceholder(),wallet:f.owner.address,account:f.address,now:f.rt.now()/1000}));assert.equal(f.broadcasts.length,0);
});
function awaitSignaturePlaceholder(){return '0x'+'00'.repeat(65)}
test('container proposal is the exact NFT transfer to the original wallet, never approve or an escrow action',async()=>{
  const f=await fixture(),circuits='0x2222222222222222222222222222222222222222',p={wallet:f.owner.address,chatAccount:f.address,chainId:196,purpose:3,circuits,tokenId:'17',target:circuits,value:'0',nonce:0,gasPrice:'1',gasLimit:100000,expiresAt:f.rt.now()/1000+1000,salt:E.id('LOCAL NFT recovery')};p.dataHash=E.keccak256(recoveryCall(E,p).data);
  const typed=recoveryTyped(p),signature=await f.owner.signTypedData(typed.domain,typed.types,typed.value),entry=await f.account.prepareRecovery({permit:p,signature,now:f.rt.now()/1000}),tx=E.Transaction.from(entry.rawTransaction);assert.equal(tx.to,E.getAddress(circuits));assert.equal(tx.value,0n);assert(tx.data.includes(f.owner.address.toLowerCase().slice(2)));assert.throws(()=>recoveryCall(E,{...p,purpose:1}));
});
test('a second tab cannot use the same nonce for recovery and chat/setup, and corrupted journal fails closed',async()=>{
  const f=await fixture(),{q,signature}=await f.authorized(),store=memoryIntentStore(),a=await createUniversalChatAccount(E,{wallet:f.owner.address,chainId:196,secretKey:'0x'+'21'.repeat(32),intentStore:store}),entry=await a.prepareRecovery({permit:q.permit,signature,now:f.rt.now()/1000});
  const b=await createUniversalChatAccount(E,{wallet:f.owner.address,chainId:196,secretKey:'0x'+'21'.repeat(32),intentStore:store});assert.equal((await b.loadJournal())[0].rawTransaction,entry.rawTransaction);
  await store.mutate(rows=>({rows:rows.map(x=>({...x,recovery:{...x.recovery,permit:{...x.recovery.permit,target:E.ZeroAddress}}})),result:true}));await assert.rejects(()=>b.loadJournal());
});
test('foreign raw transactions, changed calldata/value and a preflight failure never broadcast recovery',async()=>{
  for(const mutation of ['foreign','value','data','preflight']){const f=await fixture(),{q,signature,op}=await f.authorized(),entry=await f.account.prepareRecovery({permit:q.permit,signature,now:f.rt.now()/1000});let raw=entry.rawTransaction;
    if(mutation==='preflight')f.rt.witness.send=async()=>{throw Error('reverted')};else{const p=q.proposal;raw=await f.owner.signTransaction({type:0,chainId:196,to:p.to,value:mutation==='value'?1:p.value,data:mutation==='data'?'0x1234':'0x',nonce:0,gasPrice:1,gasLimit:p.gasLimit})}
    await assert.rejects(()=>f.maintenance.submit(f.owner.address,{id:op.id,rawTransaction:raw}));assert.equal(f.broadcasts.length,0);
  }
});
test('Gas topup is a root-wallet transfer; it does not credit allowance before dual confirmed receipt or twice on polling',async()=>{
  const f=await fixture(),{q,op}=await f.authorized('topup');assert.equal(q.permit,null);assert.equal(q.proposal.from,f.owner.address);assert.equal(q.proposal.to,f.address);assert.equal(chatAllocation(f.store.data,196,f.binding()),100000n);
  const raw=await f.owner.signTransaction({...q.proposal,type:0}),tx=E.Transaction.from(raw);f.transactions.set(tx.hash,tx);assert.equal((await f.maintenance.topupHash(f.owner.address,op.id,tx.hash)).status,'pending');assert.equal(chatAllocation(f.store.data,196,f.binding()),100000n);
  f.confirm(tx.hash,tx);assert.equal((await f.maintenance.sync(f.owner.address,op.id)).status,'confirmed');assert.equal(chatAllocation(f.store.data,196,f.binding()),200000n);await f.maintenance.sync(f.owner.address,op.id);assert.equal(chatAllocation(f.store.data,196,f.binding()),200000n);assert.equal(f.broadcasts.length,0);
});
test('unknown topup confirmation retains a frozen root nonce/amount, rejects another hash and does not auto-charge',async()=>{
  const f=await fixture(),{q,op}=await f.authorized('topup'),again=await f.maintenance.quote(f.owner.address,'topup','200000');assert.equal(again.prior.id,op.id);assert.equal(again.prior.proposal.value,q.proposal.value);await assert.rejects(()=>f.maintenance.topupHash(f.owner.address,op.id,E.id('fake hash')));assert.equal(f.broadcasts.length,0);
});
test('confirmed withdrawal resets allocation, and a lost canonical receipt relocks sending',async()=>{
  const f=await fixture(),{q,signature,op}=await f.authorized(),entry=await f.account.prepareRecovery({permit:q.permit,signature,now:f.rt.now()/1000}),tx=E.Transaction.from(entry.rawTransaction);await f.maintenance.submit(f.owner.address,{id:op.id,rawTransaction:entry.rawTransaction});f.confirm(tx.hash,tx);await f.maintenance.sync(f.owner.address,op.id);assert.equal(chatAllocation(f.store.data,196,f.binding()),0n);assert.equal(f.binding().maintenanceLock,undefined);
  f.receipts.delete(tx.hash);await f.maintenance.sync(f.owner.address,op.id);assert.equal(f.binding().maintenanceLock,op.id);assert.equal(f.maintenance.row(f.owner.address,op.id).status,'pending');
});
test('broadcast uncertainty only resumes the same bytes, and another wallet cannot read the maintenance record',async()=>{
  const f=await fixture(),{q,signature,op}=await f.authorized(),entry=await f.account.prepareRecovery({permit:q.permit,signature,now:f.rt.now()/1000});f.rt.broadcast=async()=>{throw Error('timeout after submission')};await f.maintenance.submit(f.owner.address,{id:op.id,rawTransaction:entry.rawTransaction});assert.equal(f.maintenance.row(f.owner.address,op.id).hash,entry.transactionHash);
  f.rt.broadcast=async raw=>{assert.equal(raw,entry.rawTransaction);return E.keccak256(raw)};await f.maintenance.resume(f.owner.address,op.id);assert.throws(()=>f.maintenance.row(E.ZeroAddress,op.id));
});
test('disabled runtime, pending nonce and unsettled setup/funding prevent new financial actions',async()=>{
  const f=await fixture(),q=await f.maintenance.quote(f.owner.address,'topup','1000');f.rt.enabled=false;await assert.rejects(()=>f.maintenance.authorize(f.owner.address,{quoteId:q.id}));assert.equal(f.broadcasts.length,0);
  f.rt.enabled=true;f.rt.witness.getTransactionCount=async()=>1;await assert.rejects(()=>f.maintenance.quote(f.owner.address,'withdraw'));f.rt.witness.getTransactionCount=async()=>0;f.store.data.tapeSendOperations.x={chainId:196,account:f.address,transactions:{},funding:{status:'prepared'}};await assert.rejects(()=>f.maintenance.quote(f.owner.address,'withdraw'));
});
test('native recovery is independent of TapeSend upgrades, and renewed authorization preserves exact original bytes',async()=>{
  const f=await fixture();f.rt.catalog.snapshot=f.rt.witnessCatalog.snapshot=async()=>{throw Error('Hub was upgraded')};const {q,signature,op}=await f.authorized(),first=await f.account.prepareRecovery({permit:q.permit,signature,now:f.rt.now()/1000});
  const next=await f.maintenance.renewQuote(f.owner.address,op.id),typed=recoveryTyped(next.permit),newSignature=await f.owner.signTypedData(typed.domain,typed.types,typed.value),renewed=await f.maintenance.authorize(f.owner.address,{quoteId:next.id,signature:newSignature});
  assert.equal(renewed.id,op.id);assert.deepEqual(renewed.proposal,q.proposal);const again=await f.account.prepareRecovery({permit:renewed.permit,signature:renewed.signature,now:f.rt.now()/1000});assert.equal(again.rawTransaction,first.rawTransaction);assert.equal((await f.account.loadJournal()).length,1);
  await f.maintenance.submit(f.owner.address,{id:op.id,rawTransaction:again.rawTransaction});assert.equal(f.broadcasts.length,1);await assert.rejects(()=>f.maintenance.renewQuote(f.owner.address,op.id));
});
