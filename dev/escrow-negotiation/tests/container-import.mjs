import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {ContainerImport} from '../src/container-import.mjs';
import {importCall,importTyped,verifyImport,transferABI} from '../public/container-import-protocol.mjs';
import {MAINNET_TAPESEND} from '../public/tapesend-mainnet-protocol.mjs';
const require=createRequire(import.meta.url),E=require('../../../contracts/node_modules/ethers');
const wallet=new E.Wallet(E.id('LOCAL import owner')),account=new E.Wallet(E.id('LOCAL import chat')).address,circuits='0x2222222222222222222222222222222222222222',blockHash=E.id('local block'),hash=E.id('local transfer'),now=1800000000000;
async function fixture(chainId=56){
  let data={orders:{}},currentOwner=wallet.address,nonce=3,pendingNonce=3,receipt=null,transaction=null,registered=true,queue=Promise.resolve(),enabled=true;
  const store={get data(){return data},mutate(fn){const job=queue.then(()=>{const next=structuredClone(data),result=fn(next);data=next;return result});queue=job.catch(()=>{});return job}};
  const c=MAINNET_TAPESEND[chainId],code='0x1234',provider=()=>({getCode:async()=>code,getTransactionCount:async(_,tag)=>tag==='pending'?pendingNonce:nonce,estimateGas:async()=>100000n,getTransaction:async()=>transaction,getTransactionReceipt:async()=>receipt,getBlockNumber:async()=>44,getBlock:async()=>({hash:blockHash}),send:async(method)=>method==='eth_chainId'?E.toQuantity(chainId):'0x4'});
  const cat=p=>({provider:p,snapshot:async()=>({block:42,blockHash}),discoverOwned:async()=>({state:'owned-unresolved',tokens:[{circuits,tokenId:'7'}],discoveryComplete:true}),call:async(_,abi,method)=>method==='isCPU'?[registered]:method==='ownerOf'?[currentOwner]:[{current:currentOwner,container:'0x3333333333333333333333333333333333333333',opened:true}]});
  const primary=provider(),witness=provider(),runtime={chainId,primary,witness,store,catalog:cat(primary),witnessCatalog:cat(witness),confirmations:3,get enabled(){return enabled},now:()=>now,binding:()=>null,status:async()=>({state:'missing'}),assertReaders:()=>{}};
  // Keep production code hash pinning intact; inject only this LOCAL fixture's
  // keccak for a single mock CPU bytecode, never patch mainnet configuration.
  const mockE={...E,keccak256:value=>value===code?c.circuitCodehash:E.keccak256(value)},imports=new ContainerImport(mockE,runtime),q=await imports.quote(wallet.address,account,{circuits,tokenId:'7'}),typed=importTyped(q.permit),signature=await wallet.signTypedData(typed.domain,typed.types,typed.value);
  const confirm=op=>{currentOwner=account;transaction={...op.proposal,hash,chainId:BigInt(chainId),value:0n,gasPrice:BigInt(op.proposal.gasPrice),gasLimit:BigInt(op.proposal.gasLimit),type:0};const event=new E.Interface(transferABI).encodeEventLog('Transfer',[wallet.address,account,7]);receipt={hash,status:1,blockNumber:42,blockHash,logs:[{address:circuits,...event}]}};
  return {imports,runtime,store,q,signature,authorize:()=>imports.authorize(wallet.address,{quoteId:q.id,signature}),confirm,setOwner:a=>currentOwner=a,setNonce:a=>nonce=a,setPending:a=>pendingNonce=a,setEnabled:a=>enabled=a,setReceipt:a=>receipt=a,setTransaction:a=>transaction=a};
}
for(const chainId of [56,196])test('explicit selected NFT import, canonical receipt and restart recovery on chain '+chainId,async()=>{
  const f=await fixture(chainId),op=await f.authorize();assert.equal(op.status,'authorized');assert.equal(op.proposal.value,'0');assert.equal(f.store.data.tapeSendOperations,undefined);f.confirm(op);
  const result=await f.imports.attach(wallet.address,op.id,hash);assert.equal(result.status,'confirmed');assert.equal(result.tokenId,'7');assert.equal(result.account,account);
  const restarted=new ContainerImport(E,f.runtime);assert.equal(restarted.operations(wallet.address)[0].hash,hash);assert.equal(restarted.operations(account).length,0);
});
test('chat signature cannot approve root NFT transfer; all permit fields are bound',async()=>{
  const f=await fixture(),t=importTyped(f.q.permit),sig=await new E.Wallet(E.id('LOCAL stranger')).signTypedData(t.domain,t.types,t.value),options={wallet:wallet.address,account,chainId:56,now:now/1000};
  assert.throws(()=>verifyImport(E,f.q.permit,sig,options));for(const changes of [{tokenId:'8'},{chatAccount:circuits},{nonce:4},{maxGasPrice:'99'},{chainId:196}])assert.throws(()=>verifyImport(E,{...f.q.permit,...changes},f.signature,options));
  assert.equal(importCall(E,f.q.permit).to,circuits);
});
test('existing pending import prevents new quotes and duplicate transfers',async()=>{const f=await fixture(),op=await f.authorize(),q=await f.imports.quote(wallet.address,account,{circuits,tokenId:'8'});assert.equal(q.prior.id,op.id);assert.equal(q.prior.tokenId,'7')});
test('wrong transaction is rejected before binding a hash',async()=>{const f=await fixture(),op=await f.authorize();f.setTransaction({...op.proposal,hash,from:account,value:0n,gasPrice:4n,gasLimit:100000n,type:0});await assert.rejects(()=>f.imports.attach(wallet.address,op.id,hash),/不是已确认/);assert.equal(f.imports.operation(wallet.address,op.id).hash,null)});
test('missing receipt remains pending and freezes original hash',async()=>{const f=await fixture(),op=await f.authorize(),result=await f.imports.attach(wallet.address,op.id,hash);assert.equal(result.status,'pending');await assert.rejects(()=>f.imports.attach(wallet.address,op.id,E.id('different hash')));assert.equal(f.store.data.tapeSendImports[op.id].hash,hash)});
test('ownership or nonce change stops pre-wallet execution',async()=>{const f=await fixture(),op=await f.authorize();f.setPending(4);await assert.rejects(()=>f.imports.context(wallet.address,op.id),/序号/);f.setPending(3);f.setOwner(account);await assert.rejects(()=>f.imports.context(wallet.address,op.id),/所选容器/)});
test('changed root nonce cannot authorize an earlier quote',async()=>{const f=await fixture();f.setNonce(4);f.setPending(4);await assert.rejects(()=>f.authorize(),/序号/);assert.equal(f.store.data.tapeSendImports,undefined)});
test('disabled rollout cannot authorize real transfers',async()=>{const f=await fixture();f.setEnabled(false);await assert.rejects(()=>f.authorize(),/未开放/)});
test('failed receipt is not container ownership',async()=>{const f=await fixture(),op=await f.authorize();f.confirm(op);f.setReceipt({hash,status:0,blockNumber:42,blockHash,logs:[]});assert.equal((await f.imports.attach(wallet.address,op.id,hash)).status,'failed')});
test('successful status without matching transfer event is not success',async()=>{const f=await fixture(),op=await f.authorize();f.confirm(op);f.setReceipt({hash,status:1,blockNumber:42,blockHash,logs:[]});await assert.rejects(()=>f.imports.attach(wallet.address,op.id,hash),/唯一/);assert.equal(f.store.data.tapeSendImports[op.id].status,'pending')});
test('canonical receipt loss demotes confirmed import to pending',async()=>{const f=await fixture(),op=await f.authorize();f.confirm(op);assert.equal((await f.imports.attach(wallet.address,op.id,hash)).status,'confirmed');f.setReceipt(null);assert.equal((await f.imports.sync(wallet.address,op.id)).status,'pending')});
