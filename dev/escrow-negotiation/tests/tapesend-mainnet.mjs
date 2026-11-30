import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {MAINNET_TAPESEND,setupABI,selectVerifiedOffer,selectVerifiedCreation,selectLowestSetupCost,MINIMAL_CIRCUIT,buildCircuitAcquisitionPlan,circuitFromCreationReceipt,classifyOwnedContainers,buildContainerSetupPlan,confirmTapeSendReady,readConfirmedChatTransaction,confirmTapeSendMessage,TapeSendMainnetCatalog} from '../src/tapesend-mainnet.mjs';
const require=createRequire(import.meta.url),E=require('../../../contracts/node_modules/ethers');
const holder='0x1111111111111111111111111111111111111111',circuits='0x2222222222222222222222222222222222222222',container='0x3333333333333333333333333333333333333333';
const offer=(id,price,open=0)=>({checked:true,listingId:String(id),valid:true,compatible:true,priceWei:String(price),openWei:String(open)});
const quote=(chainId=56)=>({checked:true,rpcChainId:chainId,chainId,holder,kind:'buy',expiresAt:2000,market:MAINNET_TAPESEND[chainId].market,marketCodehash:MAINNET_TAPESEND[chainId].marketCodehash,marketImplementation:MAINNET_TAPESEND[chainId].marketImplementation,marketImplementationCodehash:MAINNET_TAPESEND[chainId].marketImplementationCodehash,purchaseWei:'100',openWei:'10',candidate:{...offer(1,100,10),circuits,tokenId:'7',container,hub:MAINNET_TAPESEND[chainId].hub,opened:false,usable:false}});
const key='0x'+'ab'.repeat(32),options={publicKey:key,now:1000};
test('chooses verified purchase + activation cost, not the advertised purchase price alone',()=>{
  assert.equal(selectVerifiedOffer([offer(1,1,10),offer(2,5),{checked:true,listingId:'3',valid:false,compatible:false}],{expectedCount:3}).listingId,'2');
});
test('incomplete, duplicate, gapped and unchecked marketplace scans cannot produce a cheapest quote',()=>{
  for(const [rows,count]of [[[offer(1,1)],2],[[offer(1,1),offer(1,2)],2],[[offer(1,1),offer(3,2)],2],[[{...offer(1,1),checked:false}],1]])assert.throws(()=>selectVerifiedOffer(rows,{expectedCount:count}));
});
test('empty complete market returns no stock, not a synthetic container',()=>assert.equal(selectVerifiedOffer([],{expectedCount:0}),null));
test('lowest usable setup includes activation and gas estimates, rather than creating a whole processor',()=>{
  const create={kind:'create',purchaseWei:'10',openWei:'0',candidate:{needMint:true}},buy={kind:'buy',purchaseWei:'20',openWei:'0',candidate:{opened:true}};
  assert.equal(selectLowestSetupCost([create,buy],0n)[0].kind,'create');assert.equal(selectLowestSetupCost([create,buy],1n)[0].kind,'buy');
  assert.equal(selectVerifiedOffer([{...offer(1,1),opened:false},{...offer(2,2),opened:true}],{expectedCount:2,gasPriceWei:1n}).listingId,'2');
});
test('missing container is only concluded from complete zero ownership, not an RPC failure',()=>{
  assert.equal(classifyOwnedContainers({complete:true,balance:0,checkedTokens:[],holder}).state,'missing');
  assert.throws(()=>classifyOwnedContainers({complete:false,balance:0,checkedTokens:[],holder}));
});
test('unresolved existing ownership prevents a repeated purchase',()=>{
  assert.equal(classifyOwnedContainers({complete:true,balance:1,checkedTokens:[],holder}).state,'owned-unresolved');
  const t={circuits,tokenId:7,current:holder,opened:false,usable:true};
  assert.equal(classifyOwnedContainers({complete:true,balance:1,checkedTokens:[t],holder}).state,'needs-activation');
  assert.equal(classifyOwnedContainers({complete:true,balance:1,checkedTokens:[{...t,opened:true}],holder}).state,'ready');
  assert.throws(()=>classifyOwnedContainers({complete:true,balance:1,checkedTokens:[{...t,current:container}],holder}));
});
test('BSC buy proposals use the genuine market uint96 expectedPrice and exact quoted value',()=>{
  const plan=buildContainerSetupPlan(E,quote(),options);assert.equal(plan.length,3);assert.equal(plan[0].target,MAINNET_TAPESEND[56].market);
  const parsed=new E.Interface(setupABI.market).parseTransaction({data:plan[0].data});assert.equal(parsed.name,'buy');assert.deepEqual([...parsed.args],[1n,100n]);
  assert.deepEqual(plan.map(x=>x.value),['100','10','0']);assert.ok(plan.every(x=>x.from===holder&&x.chainId===56));
});
test('X Layer cannot reuse BSC market or turn a processor creation into a fake purchase',()=>assert.throws(()=>buildContainerSetupPlan(E,quote(196),options)));
test('X Layer can prepare activation of a genuine already owned container without buying it again',()=>{
  const q={...quote(196),kind:'open',purchaseWei:'0',openWei:'80000000000000000'};
  const plan=buildContainerSetupPlan(E,q,options);assert.equal(plan.length,2);assert.equal(plan[0].target,MAINNET_TAPESEND[196].opener);assert.equal(plan[0].value,'80000000000000000');
});
test('expired, unverified, wrong-chain and changed-price proposals are rejected',()=>{
  for(const q of [{...quote(),expiresAt:500},{...quote(),checked:false},{...quote(),rpcChainId:196},{...quote(),market:container},{...quote(),purchaseWei:'101'}])assert.throws(()=>buildContainerSetupPlan(E,q,options));
});
test('backend save, non-canonical receipt, unready key and wrong holder do not mean setup succeeded',()=>{
  const base={receipt:{status:1,hash:E.id('tx'),blockHash:E.id('block')},canonicalBlockHash:E.id('block'),holder,endpoint:{opened:true,usable:true,current:holder}};
  assert.equal(confirmTapeSendReady(base).ready,true);
  for(const bad of [{...base,receipt:null},{...base,canonicalBlockHash:E.id('reorg')},{...base,receipt:{...base.receipt,status:0}},{...base,endpoint:{...base.endpoint,usable:false}},{...base,endpoint:{...base.endpoint,current:container}}])assert.throws(()=>confirmTapeSendReady(bad));
});
test('batch reader pins code and block, makes read calls only, and rejects incomplete responses',async()=>{
  const multi=new E.Interface(setupABI.multi),circuit=new E.Interface(setupABI.circuit),methods=[],code='0x6000';let truncated=false;
  const provider={getCode:async()=>code,send:async(method,[tx,block])=>{methods.push(method);assert.equal(block,'0x7b');const [calls]=multi.decodeFunctionData('aggregate3',tx.data);return multi.encodeFunctionResult('aggregate3',[(truncated?[]:calls).map(()=>[true,circuit.encodeFunctionResult('balanceOf',[0])])])}};
  const reader=new TapeSendMainnetCatalog(E,{provider,chainId:56,batchSize:2,multicallCodehash:E.keccak256(code)});
  const rows=await reader.batch(Array.from({length:3},()=>({target:circuits,abi:'circuit',method:'balanceOf',args:[holder]})),123);
  assert.equal(rows.length,3);assert.deepEqual(methods,['eth_call','eth_call']);
  truncated=true;await assert.rejects(()=>reader.batch([{target:circuits,abi:'circuit',method:'balanceOf',args:[holder]}],123));
  reader.multicallCodehash=E.id('wrong');await assert.rejects(()=>reader.batch([],123));
});

const creation=(index,mint,generate=2,open=10)=>({checked:true,cpuIndex:index,valid:true,needMint:true,mintWei:String(mint),tapeoutWei:String(generate),openWei:String(open),circuits,transistors:container,hub:MAINNET_TAPESEND[196].hub,genuine:true});
const createQuote=()=>({checked:true,kind:'create',rpcChainId:196,chainId:196,holder,expiresAt:2000,purchaseWei:'5',openWei:'10',candidate:creation(2,3)});
test('new circuit selection ignores sold-out resources and compares total acquisition plus activation',()=>{
  const rows=[{...creation(0,0),valid:false},creation(1,5,3,3),creation(2,3,1,10)];
  assert.equal(selectVerifiedCreation(rows,{expectedCount:3}).cpuIndex,1);
  assert.equal(selectVerifiedCreation([{...creation(0,1),valid:false}],{expectedCount:1}),null);
});
test('partial, duplicate and unchecked CPU scans cannot claim cheapest single-circuit creation',()=>{
  for(const [rows,count]of [[[creation(0,1)],2],[[creation(0,1),creation(0,2)],2],[[creation(0,1),creation(2,2)],2],[[{...creation(0,1),checked:false}],1]])assert.throws(()=>selectVerifiedCreation(rows,{expectedCount:count}));
});
test('single-circuit proposal mints one NAND then tapeouts, never deploys a new CPU or guesses the NFT id',()=>{
  const plan=buildCircuitAcquisitionPlan(E,createQuote(),{now:1000});assert.equal(plan.length,2);
  assert.deepEqual([...new E.Interface(setupABI.resource).parseTransaction({data:plan[0].data}).args],[0n,1n]);
  const parsed=new E.Interface(setupABI.circuit).parseTransaction({data:plan[1].data});assert.equal(parsed.name,'tapeout');assert.deepEqual([...parsed.args],[MINIMAL_CIRCUIT.netlist,0n,1n]);
  assert.deepEqual(plan.map(x=>x.value),['3','2']);assert.ok(plan.every(x=>x.from===holder&&x.chainId===196));
});
test('recovering a previously minted resource skips the paid resource mint',()=>{
  const q=createQuote();q.candidate={...q.candidate,needMint:false,mintWei:'0'};q.purchaseWei='2';
  assert.equal(buildCircuitAcquisitionPlan(E,q,{now:1000}).length,1);
  q.candidate.mintWei='3';q.purchaseWei='5';assert.throws(()=>buildCircuitAcquisitionPlan(E,q,{now:1000}));
});
test('creation cannot proceed with an expired quote, fake processor or mismatched costs',()=>{
  for(const q of [{...createQuote(),expiresAt:500},{...createQuote(),rpcChainId:56},{...createQuote(),purchaseWei:'6'},{...createQuote(),openWei:'11'},{...createQuote(),candidate:{...createQuote().candidate,genuine:false}}])assert.throws(()=>buildCircuitAcquisitionPlan(E,q,{now:1000}));
});
const creationReceipt=()=>{
  const it=new E.Interface(setupABI.circuit),hash=E.id('created tx'),blockHash=E.id('created block');
  const event=(name,args)=>({address:circuits,...it.encodeEventLog(it.getEvent(name),args)});
  return {receipt:{status:1,hash,blockHash,logs:[event('TapedOut',[17,holder,1,0]),event('Transfer',[E.ZeroAddress,holder,17])]},transaction:{hash,from:holder,to:circuits,data:it.encodeFunctionData('tapeout',[MINIMAL_CIRCUIT.netlist,0,1])},canonicalBlockHash:blockHash,circuits,holder};
};
test('activation uses the actual receipt NFT id, not a pre-purchase nextId assumption',()=>assert.deepEqual(circuitFromCreationReceipt(E,creationReceipt()),{circuits:E.getAddress(circuits),tokenId:'17'}));
test('failed, reorged, spoofed or incomplete creation events cannot identify a usable new circuit',()=>{
  const base=creationReceipt();for(const bad of [{...base,canonicalBlockHash:E.id('reorg')},{...base,receipt:{...base.receipt,status:0}},{...base,transaction:{...base.transaction,from:container}},{...base,transaction:{...base.transaction,hash:E.id('another tx')}},{...base,receipt:{...base.receipt,logs:base.receipt.logs.slice(0,1)}},{...base,receipt:{...base.receipt,logs:base.receipt.logs.map(x=>({...x,address:container}))}},{...base,receipt:{...base.receipt,logs:[...base.receipt.logs,base.receipt.logs[0]]}}])assert.throws(()=>circuitFromCreationReceipt(E,bad));
});

const confirmedTxFixture=()=>{
  const transactionHash=E.id('real message tx'),blockHash=E.id('canonical tx block'),expected={from:holder,to:circuits,value:0n,data:'0x1234'};
  const receipt={hash:transactionHash,blockHash,blockNumber:50,status:1},transaction={hash:transactionHash,chainId:196n,...expected};
  const provider=()=>({send:async()=>E.toQuantity(196),getTransactionReceipt:async()=>({...receipt}),getTransaction:async()=>({...transaction}),getBlockNumber:async()=>52,getBlock:async()=>({hash:blockHash})});
  return {transactionHash,expected,receipt,transaction,primary:provider(),witness:provider(),chainId:196};
};
test('a real message stays pending until both readers have enough confirmations; failed receipts stay failed',async()=>{
  const f=confirmedTxFixture();assert.equal((await readConfirmedChatTransaction(E,f)).status,'confirmed');
  f.witness.getBlockNumber=async()=>51;assert.equal((await readConfirmedChatTransaction(E,f)).status,'pending');
  f.witness.getBlockNumber=async()=>52;f.receipt.status=0;assert.equal((await readConfirmedChatTransaction(E,f)).status,'failed');
  f.witness.getTransactionReceipt=async()=>null;assert.equal((await readConfirmedChatTransaction(E,f)).status,'pending');
});
test('wrong chain, divergent block, reorg and changed actual transaction cannot produce confirmed status',async()=>{
  for(const tamper of [
    f=>{f.witness.send=async()=>E.toQuantity(56)},
    f=>{f.witness.getBlock=async()=>({hash:E.id('reorg')})},
    f=>{f.witness.getTransactionReceipt=async()=>({...f.receipt,status:0})},
    f=>{f.witness.getTransaction=async()=>({...f.transaction,from:container})},
    f=>{f.witness.getTransaction=async()=>({...f.transaction,data:'0xabcd'})},
    f=>{f.witness.getTransaction=async()=>({...f.transaction,value:1n})},
    f=>{f.witness=f.primary}
  ]){const f=confirmedTxFixture();tamper(f);await assert.rejects(()=>readConfirmedChatTransaction(E,f))}
});
const sentFixture=()=>{
  const it=new E.Interface(setupABI.hub),f=confirmedTxFixture(),hub=MAINNET_TAPESEND[196].hub,sender=container,recipient=E.id('peer endpoint'),reference=E.id('message ref'),payload='0x54530201'+'ab'.repeat(200);
  const event=it.encodeEventLog(it.getEvent('Sent'),[recipient,sender,reference,1,2,payload]);
  return {receipt:{...f.receipt,logs:[{address:hub,...event}]},transaction:{...f.transaction,to:hub,data:it.encodeFunctionData('send',[circuits,17,recipient,reference,payload])},canonicalBlockHash:f.receipt.blockHash,hub,sender,recipient,reference,payload};
};
test('confirmed TapeSend status requires exactly one matching actual Hub event and matching transaction',()=>{
  const f=sentFixture();assert.equal(confirmTapeSendMessage(E,f).status,'confirmed');
  for(const bad of [{...f,receipt:{...f.receipt,logs:[]}},{...f,receipt:{...f.receipt,status:0}},{...f,receipt:{...f.receipt,logs:[...f.receipt.logs,...f.receipt.logs]}},{...f,sender:holder},{...f,recipient:E.id('wrong peer')},{...f,reference:E.id('wrong ref')},{...f,payload:'0x12'},{...f,transaction:{...f.transaction,value:1n}}])assert.throws(()=>confirmTapeSendMessage(E,bad));
});
test('independent creation quote witness rechecks current resources, fees, registration and all owned balances',async()=>{
  const q={...createQuote(),block:42,blockHash:E.id('block-42'),expiresAt:Date.now()+60000,candidate:{...createQuote().candidate,cpuIndex:0}};
  const code='0x6000',provider={getCode:async()=>code,getBlock:async n=>({hash:E.id('block-'+n)})},reader=new TapeSendMainnetCatalog(E,{provider,chainId:196});
  reader.config={...reader.config,circuitCodehash:E.keccak256(code)};reader.snapshot=async n=>({block:n??44,blockHash:E.id('block-'+(n??44))});
  let state='valid';reader.call=async(_,__,method)=>[method==='FEE'?(state==='fee'?11n:10n):1n];
  reader.batch=async items=>items.map(i=>[({factory:reader.config.factory,transistors:container,TAPEOUT_FEE:2n,balanceOf:state==='already-owned'&&i.abi==='circuit'?1n:0n,isCPU:true,cpuAt:circuits,mintPrice:1n,protocolFee:2n,supplyCap:10n,minted:state==='sold-out'?10n:1n,circuits})[i.method]]);
  assert.equal((await reader.verifyCreationQuote(q)).verified,true);
  for(const changed of ['fee','sold-out','already-owned']){state=changed;await assert.rejects(()=>reader.verifyCreationQuote(q))}
  state='valid';await assert.rejects(()=>reader.verifyCreationQuote({...q,blockHash:E.id('other block')}));
});
