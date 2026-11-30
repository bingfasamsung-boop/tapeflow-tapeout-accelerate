import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {MAINNET_TAPESEND,setupABI} from '../public/tapesend-mainnet-protocol.mjs';
import {setupQuoteHash,setupAccountTyped,verifySetupAccountGrant,expectedSetupCall} from '../public/tapesend-account-setup.mjs';
import {createUniversalChatAccount,accountScopeTyped} from '../public/chat-account-protocol.mjs';
import {memoryIntentStore} from '../public/chat-intent-store.mjs';
import {TapeSendMainnetRuntime} from '../src/tapesend-mainnet-runtime.mjs';
const require=createRequire(import.meta.url),E=require('../../../contracts/node_modules/ethers');
const circuits='0x2222222222222222222222222222222222222222',resources='0x3333333333333333333333333333333333333333',container='0x4444444444444444444444444444444444444444',now=1800000000;
async function fixture(chainId=196,intentStore=memoryIntentStore()){
  const owner=new E.Wallet(E.id('LOCAL setup approval owner')),account=await createUniversalChatAccount(E,{secretKey:'0x'+'13'.repeat(32),wallet:owner.address,chainId,intentStore});
  const q={checked:true,kind:'create',rpcChainId:chainId,chainId,holder:account.metadata().address,wallet:owner.address,block:42,blockHash:E.id('block-42'),expiresAt:now*1000+60000,purchaseWei:'5',openWei:'10',candidate:{genuine:true,cpuIndex:2,circuits,transistors:resources,hub:MAINNET_TAPESEND[chainId].hub,needMint:true,mintWei:'3',tapeoutWei:'2',openWei:'10'}};
  const grant={wallet:owner.address,chatAccount:account.metadata().address,chainId,quoteHash:setupQuoteHash(E,q),expiresAt:now+1000,maxGasPrice:10,maxGasUnits:600000,setupGasBudget:24000000,chatGasBudget:1000000,salt:E.id('setup approval')},typed=setupAccountTyped(grant),signature=await owner.signTypedData(typed.domain,typed.types,typed.value);
  return {owner,account,q,grant,signature,intentStore};
}
const options=f=>({grant:f.grant,signature:f.signature,quote:f.q,wallet:f.owner.address,account:f.account.metadata().address,now});
test('first-use setup has separate explicit signed costs; main wallet stays unchanged',async()=>{
  const f=await fixture();assert.ok(verifySetupAccountGrant(E,options(f)));
  const tx=f.account.setupAllocation(options(f));assert.equal(tx.from,f.owner.address);assert.equal(tx.to,f.account.metadata().address);assert.equal(tx.value,25000015n);assert.equal(tx.data,'0x');
  const e=await f.account.prepareSetup({...options(f),step:'resource',nonce:0,gasPrice:1,gasLimit:100000});const parsed=E.Transaction.from(e.rawTransaction);
  assert.equal(parsed.from,tx.to);assert.notEqual(parsed.from,tx.from);assert.equal(parsed.to,resources);assert.equal(parsed.value,3n);assert.equal(parsed.chainId,196n);
});
test('changed quoted costs, CPU index, target, holder and expired approval are rejected',async()=>{
  const f=await fixture();for(const mutate of [o=>{o.quote.purchaseWei='6'},o=>{o.quote.candidate.cpuIndex=3},o=>{o.quote.candidate.circuits=container},o=>{o.quote.holder=container},o=>{o.now=now+1001},o=>{o.grant.chatAccount=container}]){const o=structuredClone(options(f));mutate(o);assert.throws(()=>verifySetupAccountGrant(E,o))}
  const bad=structuredClone(f.q);bad.candidate.needMint=false;assert.throws(()=>setupQuoteHash(E,bad));
});
test('creation/open/key proposals never guess the minted NFT id or call arbitrary escrow methods',async()=>{
  const f=await fixture();assert.throws(()=>expectedSetupCall(E,{quote:f.q,step:'open'}));assert.throws(()=>expectedSetupCall(E,{quote:f.q,step:'refund',tokenId:1}));
  const call=expectedSetupCall(E,{quote:f.q,step:'create'}),parsed=new E.Interface(setupABI.circuit).parseTransaction({data:call.data});assert.deepEqual([...parsed.args],['0x00000000000000',0n,1n]);
  const key=expectedSetupCall(E,{quote:f.q,step:'key',tokenId:17,publicKey:E.id('key')});assert.equal(key.target,MAINNET_TAPESEND[196].hub);assert.equal(key.value,0n);
});
test('durable setup journal restores same transaction; nonce reuse, changed retries and budget excess stop',async()=>{
  const f=await fixture(),base={...options(f),step:'resource',nonce:0,gasPrice:1,gasLimit:100000},entry=await f.account.prepareSetup(base),again=await fixture(196,f.intentStore);
  assert.equal((await again.account.loadJournal()).length,1);assert.equal((await again.account.prepareSetup(base)).rawTransaction,entry.rawTransaction);
  await assert.rejects(()=>again.account.prepareSetup({...base,gasPrice:2}));await assert.rejects(()=>again.account.prepareSetup({...base,step:'create'}));
  await assert.rejects(()=>again.account.prepareSetup({...base,nonce:1,gasPrice:11}));
});
test('corrupted persisted setup record fails closed; lock prevents new signatures',async()=>{
  const f=await fixture();await f.account.prepareSetup({...options(f),step:'resource',nonce:0,gasPrice:1,gasLimit:100000});
  await f.intentStore.mutate(rows=>({rows:rows.map(x=>({...x,publicKey:E.id('different'),step:'key'})),result:true}));await assert.rejects(()=>f.account.loadJournal());
  f.account.lock();await assert.rejects(()=>f.account.prepareSetup({...options(f),step:'create',nonce:1,gasPrice:1,gasLimit:100000}));
});
test('TapeSend-only grant binds the verified hub; no dummy encrypted-chat contract is needed',async()=>{
  const f=await fixture(),scope={orderKey:E.id('order'),wallet:f.owner.address,chatAccount:f.account.metadata().address,peer:container,chainId:196,expiresAt:now+1000,maxMessages:10,gasBudget:1000000,maxGasPrice:1,maxGasUnits:100000,encryptedChat:E.ZeroAddress,sendHub:MAINNET_TAPESEND[196].hub,circuits,tokenId:1,endpoint:E.id('peer')},typed=accountScopeTyped(scope),ownerSignature=await f.owner.signTypedData(typed.domain,typed.types,typed.value);
  assert.equal(typed.domain.verifyingContract,MAINNET_TAPESEND[196].hub);assert.equal(f.account.allocation(scope,ownerSignature,{now}).value,1000000n);
  const zero={...scope,sendHub:E.ZeroAddress},z=accountScopeTyped(zero);assert.throws(()=>f.account.allocation(zero,ownerSignature,{now}));
});

async function runtimeFixture(){
  const f=await fixture();let data={profiles:{},orders:{}},queue=Promise.resolve(),sends=0;const store={get data(){return data},mutate(fn){const p=queue.then(()=>{const next=structuredClone(data),result=fn(next);data=next;return result});queue=p.catch(()=>{});return p}};
  const provider=()=>({getBalance:async()=>0n,getTransactionCount:async()=>0,send:async(method)=>method==='eth_chainId'?'0xc4':method==='eth_gasPrice'?'0x1':'0x',getTransactionReceipt:async()=>null,getTransaction:async()=>null,getBlockNumber:async()=>44});
  const reader=()=>({ownedStatus:async()=>({state:'missing',ready:false,block:42,blockHash:f.q.blockHash}),quoteBestMissing:async()=>structuredClone(f.q),verifyCreationQuote:async()=>({verified:true}),snapshot:async()=>({block:42,blockHash:f.q.blockHash})});
  const primary=provider(),witness=provider(),catalog=reader(),witnessCatalog=reader(),broadcast=async raw=>{sends++;return E.keccak256(raw)};
  const rt=new TapeSendMainnetRuntime(E,{chainId:196,primary,witness,store,broadcast,enabled:true,catalog,witnessCatalog,now:()=>now*1000});
  const q=await rt.quote(f.owner.address,f.account.metadata().address),grant={...f.grant,quoteHash:q.quoteHash,maxGasPrice:q.maxGasPrice,maxGasUnits:q.maxGasUnits,setupGasBudget:q.setupGasBudget,chatGasBudget:q.chatGasBudget},typed=setupAccountTyped(grant),signature=await f.owner.signTypedData(typed.domain,typed.types,typed.value),op=await rt.authorize(f.owner.address,{quoteId:q.id,grant,signature});
  return {...f,rt,q,grant,signature,op,primary,witness,catalog,witnessCatalog,store,broadcast,sends:()=>sends};
}
test('relay is disabled by default, never accepts an unsigned/foreign/arbitrary raw transaction',async()=>{
  const f=await runtimeFixture();const rt=new TapeSendMainnetRuntime(E,{chainId:196,primary:f.primary,witness:f.witness,store:f.store});
  await assert.rejects(()=>rt.submitStep(f.owner.address,f.op.id,{step:'resource',rawTransaction:'0x'}));assert.equal(f.sends(),0);
  const other=new E.Wallet(E.id('LOCAL foreign setup signer')),call=expectedSetupCall(E,{quote:f.q,step:'resource'}),raw=await other.signTransaction({chainId:196,to:call.target,data:call.data,value:call.value,nonce:0,gasPrice:1,gasLimit:100000,type:0});
  await assert.rejects(()=>f.rt.submitStep(f.owner.address,f.op.id,{step:'resource',rawTransaction:raw}));assert.equal(f.sends(),0);
});
test('relay persists exact intent before broadcasting; repeated clicks do not purchase again',async()=>{
  const f=await runtimeFixture(),entry=await f.account.prepareSetup({...options(f),quote:f.q,grant:f.grant,signature:f.signature,step:'resource',nonce:0,gasPrice:1,gasLimit:100000});
  f.rt.broadcast=async raw=>{assert.equal(f.store.data.tapeSendOperations[f.op.id].transactions.resource.rawTransaction,raw);return f.broadcast(raw)};
  await Promise.all([f.rt.submitStep(f.owner.address,f.op.id,{step:'resource',rawTransaction:entry.rawTransaction}),f.rt.submitStep(f.owner.address,f.op.id,{step:'resource',rawTransaction:entry.rawTransaction})]);assert.equal(f.sends(),1);
  await f.rt.submitStep(f.owner.address,f.op.id,{step:'resource',rawTransaction:entry.rawTransaction});assert.equal(f.sends(),1);
  await assert.rejects(()=>f.rt.stepContext(f.owner.address,f.op.id,'create'));assert.equal(f.sends(),1);
});
test('uncertain broadcast keeps signed hash; recovery can only resend identical bytes',async()=>{
  const f=await runtimeFixture(),entry=await f.account.prepareSetup({...options(f),quote:f.q,grant:f.grant,signature:f.signature,step:'resource',nonce:0,gasPrice:1,gasLimit:100000});f.rt.broadcast=async()=>{throw Error('RPC timeout after send')};
  const result=await f.rt.submitStep(f.owner.address,f.op.id,{step:'resource',rawTransaction:entry.rawTransaction});assert.equal(result.transaction.status,'unknown');assert.equal(result.transaction.transactionHash,entry.transactionHash);
  f.rt.broadcast=async raw=>{assert.equal(raw,entry.rawTransaction);return E.keccak256(raw)};await f.rt.resumeStep(f.owner.address,f.op.id,'resource');assert.equal(f.rt.operation(f.owner.address,f.op.id).transactions.resource.status,'pending');
  await assert.rejects(()=>f.rt.quote(f.owner.address,f.account.metadata().address));
});
test('preflight reverts, witness divergence and out-of-order steps send no transactions',async()=>{
  const f=await runtimeFixture(),entry=await f.account.prepareSetup({...options(f),quote:f.q,grant:f.grant,signature:f.signature,step:'resource',nonce:0,gasPrice:1,gasLimit:100000});
  f.witnessCatalog.snapshot=async()=>({block:42,blockHash:E.id('wrong')});await assert.rejects(()=>f.rt.submitStep(f.owner.address,f.op.id,{step:'resource',rawTransaction:entry.rawTransaction}));assert.equal(f.sends(),0);
  f.witnessCatalog.snapshot=async()=>({block:42,blockHash:f.q.blockHash});f.witness.send=async()=>{throw Error('reverted')};await assert.rejects(()=>f.rt.submitStep(f.owner.address,f.op.id,{step:'resource',rawTransaction:entry.rawTransaction}));assert.equal(f.sends(),0);
});
test('existing main-wallet circuits require a clear separate-account choice; funding deducts existing balance',async()=>{
  const f=await runtimeFixture();f.catalog.ownedStatus=async address=>({state:address===f.owner.address?'owned-unresolved':'missing',ready:false,block:42,blockHash:f.q.blockHash});
  await assert.rejects(()=>f.rt.quote(f.owner.address,f.account.metadata().address));const q=await f.rt.quote(f.owner.address,f.account.metadata().address,{separateAccountConfirmed:true});assert.equal(q.kind,'create');
  f.primary.getBalance=f.witness.getBalance=async()=>25000000n;const funding=await f.rt.funding(f.owner.address,f.op.id);assert.equal(BigInt(funding.value),0n);
});
test('a ready bound container is reused with zero new setup or Gas allocation',async()=>{
  const f=await runtimeFixture(),endpoint={cpuIndex:2,circuits,tokenId:'1',hub:MAINNET_TAPESEND[196].hub,container,endpoint:E.id('endpoint'),opened:true,usable:true,key:E.id('public key'),keyVersion:1};
  f.store.data.chatAccounts['196:'+f.owner.address.toLowerCase()].endpoint=endpoint;
  const status=async()=>({state:'ready',ready:true,endpoint,block:42,blockHash:f.q.blockHash});f.catalog.ownedStatus=f.witnessCatalog.ownedStatus=status;f.catalog.call=async()=>[10n];
  const q=await f.rt.quote(f.owner.address,f.account.metadata().address);assert.equal(q.kind,'ready');assert.equal(q.purchaseWei,'0');assert.equal(q.openWei,'0');assert.equal(q.setupGasBudget,'0');assert.equal(q.chatGasBudget,'0');assert.equal(q.maxTotalWei,'0');assert.equal(f.sends(),0);
});
test('explicit available-price policy may choose the next verified candidate before authorization, never after payment',async()=>{
  const f=await runtimeFixture();f.rt.purchasePolicy='low-cost-available';const calls=[];
  f.catalog.quoteCreate=async(account,{skipCPUs})=>{calls.push([...skipCPUs]);return {...structuredClone(f.q),candidate:{...f.q.candidate,cpuIndex:skipCPUs.length?3:2},expiresAt:f.rt.now()+60000}};
  f.witnessCatalog.verifyCreationQuote=async q=>{if(q.candidate.cpuIndex===2)throw Error('lowest price changed');return {verified:true}};
  const q=await f.rt.quote(f.owner.address,f.account.metadata().address);assert.equal(q.candidate.cpuIndex,3);assert.equal(q.lowCostAvailable,true);assert.equal(q.skippedCandidates,1);assert.equal(f.sends(),0);assert.deepEqual(calls,[[],[2]]);
});
test('a primary fallback to the witness endpoint cannot authorize a new purchase as two confirmations',async()=>{
  const f=await runtimeFixture();f.primary.rpcEndpointId=()=> 'https://same.example';f.witness.rpcEndpointId=()=> 'https://same.example';await assert.rejects(()=>f.rt.quote(f.owner.address,f.account.metadata().address));assert.equal(f.sends(),0);
});

test('expired setup authorization can verify an existing funded transaction but cannot request another allocation',async()=>{
  const f=await runtimeFixture(),p=await f.rt.funding(f.owner.address,f.op.id),hash=E.id('LOCAL already funded setup'),blockHash=E.id('LOCAL funded block');
  const transaction={hash,from:f.owner.address,to:f.op.account,value:BigInt(p.value),data:'0x',nonce:p.nonce,chainId:196};
  for(const provider of [f.primary,f.witness])Object.assign(provider,{getTransaction:async()=>transaction,getTransactionReceipt:async()=>({hash,status:1,blockNumber:50,blockHash,logs:[]}),getBlockNumber:async()=>52,getBlock:async()=>({hash:blockHash})});
  f.rt.now=()=> (now+1900)*1000;
  await assert.rejects(()=>f.rt.funding(f.owner.address,f.op.id),/过期/);
  const recovered=await f.rt.fundingHash(f.owner.address,f.op.id,hash);assert.equal(recovered.ready,true);assert.equal(recovered.transactionHash,hash);assert.equal(f.sends(),0);
});

test('a pending recovery prevents new setup funding without hiding an existing transaction',async()=>{
  const f=await runtimeFixture();f.rt.binding(f.owner.address).maintenanceLock=E.id('LOCAL pending recovery');
  await assert.rejects(()=>f.rt.funding(f.owner.address,f.op.id),/取回待确认/);assert.equal(f.sends(),0);
});
