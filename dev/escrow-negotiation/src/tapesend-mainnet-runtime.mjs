import {MAINNET_TAPESEND,setupABI,TapeSendMainnetCatalog,circuitFromCreationReceipt,readConfirmedChatTransaction} from '../public/tapesend-mainnet-protocol.mjs';
import {setupQuoteHash,verifySetupAccountGrant,expectedSetupCall,setupFundingProposal} from '../public/tapesend-account-setup.mjs';
import {ChatMaintenance,nonceReserved} from './chat-maintenance.mjs';
import {ContainerImport} from './container-import.mjs';

const check=(ok,message)=>{if(!ok)throw Error(message)};
const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
const plain=v=>JSON.parse(JSON.stringify(v,(_,x)=>typeof x==='bigint'?String(x):x));
const key=(chain,wallet)=>chain+':'+wallet.toLowerCase();
const finished=s=>['confirmed','failed'].includes(s);

// No signing keys, subsidies or arbitrary RPC proxy. The page signs an exact
// allowed transaction, persists it locally, and this relay independently
// validates/persists the same intent BEFORE any broadcast. Disabled by default.
export class TapeSendMainnetRuntime {
  constructor(E,{chainId,primary,witness,store,broadcast,enabled=false,confirmations=3,catalog,witnessCatalog,now=Date.now,purchasePolicy='strict-lowest',correlatedWitness=false}){
    check(MAINNET_TAPESEND[chainId]&&primary&&witness&&primary!==witness&&store?.mutate,'TapeSend 主网独立读取或持久化未配置');
    check(Number.isInteger(confirmations)&&confirmations>=3,'主网至少等待三个确认');
    check(['strict-lowest','low-cost-available'].includes(purchasePolicy),'购买策略无效');Object.assign(this,{E,chainId,primary,witness,store,broadcast,enabled,confirmations,now,purchasePolicy,correlatedWitness});
    this.catalog=catalog||new TapeSendMainnetCatalog(E,{provider:primary,chainId});
    this.witnessCatalog=witnessCatalog||new TapeSendMainnetCatalog(E,{provider:witness,chainId});
    this.quotes=new Map();this.inflight=new Map();this.maintenance=new ChatMaintenance(E,this);this.containerImport=new ContainerImport(E,this);
  }
  public(){return {enabled:true,mode:'mainnet-isolated',chainId:this.chainId,realPurchasesEnabled:this.enabled,userPaysGas:true,requiresExplicitSetup:true,attachmentsOnchain:false,recoveryAvailable:true,containerImportAvailable:this.enabled,mainWalletPerMessageAvailable:Boolean(this.enabled&&this.mainWallet),mainWalletAutomaticAvailable:false,platformFeeWei:'0',purchasePolicy:this.purchasePolicy,verification:this.correlatedWitness?'two-correlated-endpoints':'two-endpoints'}}
  binding(wallet){return this.store.data.chatAccounts?.[key(this.chainId,wallet)]||null}
  assertReaders(){const a=this.primary.rpcEndpointId?.(),b=this.witness.rpcEndpointId?.();check(!a||!b||a!==b,'当前只剩一个读取端点，等待复核；不会开始新的购买')}
  operation(wallet,id){const op=this.store.data.tapeSendOperations?.[id];check(op&&op.chainId===this.chainId&&same(op.wallet,wallet),'开通记录不存在或不属于当前钱包');return op}
  async status(wallet,account){
    const E=this.E;check(E.isAddress(wallet)&&E.isAddress(account)&&!same(wallet,account),'聊天账户身份无效');
    const b=this.binding(wallet);check(!b||same(b.account,account),'请使用原钱包解锁已有聊天账户，不会重新购买');
    const known=b?.endpoint?[b.endpoint]:[];
    // A previous receipt may identify an NFT before key publication. Recover
    // it before declaring "missing"; never buy on an index/RPC failure.
    for(const op of Object.values(this.store.data.tapeSendOperations||{}).filter(o=>o.chainId===this.chainId&&same(o.wallet,wallet)&&same(o.account,account)&&!o.recovered))if(op.tokenId&&!known.some(t=>same(t.circuits,op.quote.candidate.circuits)&&String(t.tokenId)===String(op.tokenId)))known.push({circuits:op.quote.candidate.circuits,tokenId:op.tokenId});
    for(const op of Object.values(this.store.data.tapeSendImports||{}).filter(o=>o.chainId===this.chainId&&same(o.wallet,wallet)&&same(o.account,account)&&o.status==='confirmed'&&!o.recovered))if(!known.some(t=>same(t.circuits,op.circuits)&&String(t.tokenId)===op.tokenId))known.push({circuits:op.circuits,tokenId:op.tokenId});
    const [a,bw]=await Promise.all([this.catalog.ownedStatus(account,known),this.witnessCatalog.ownedStatus(account,known)]);
    check(a.state===bw.state&&(!a.endpoint||same(a.endpoint.endpoint,bw.endpoint?.endpoint)&&same(a.endpoint.key,bw.endpoint?.key)&&a.endpoint.opened===bw.endpoint?.opened),'独立节点的容器状态不一致，请稍后再试');
    const bound=b?.endpoint&&a.endpoint&&same(b.endpoint.circuits,a.endpoint.circuits)&&String(b.endpoint.tokenId)===String(a.endpoint.tokenId)&&same(b.endpoint.key,a.endpoint.key);
    this.assertReaders();return {...a,...this.public(),account,ready:a.ready&&Boolean(bound),registered:Boolean(bound)};
  }
  async quote(wallet,account,{separateAccountConfirmed=false}={}){
    for(const [id,q] of this.quotes)if(q.expiresAt<this.now())this.quotes.delete(id);
    check(this.quotes.size<500,'开通请求过多，请稍后再试');
    check(!this.binding(wallet)?.maintenanceLock,'资金取回待确认，请先恢复原操作');const status=await this.status(wallet,account);let q;
    check(!this.containerImport.operations(wallet).some(o=>!finished(o.status)),'容器迁移仍待确认，请先恢复原迁移交易，不会再次购买');
    if(status.state==='owned-unresolved')throw Error(status.message);
    const existing=Object.values(this.store.data.tapeSendOperations||{}).filter(o=>o.chainId===this.chainId&&same(o.account,account));
    check(!existing.some(o=>Object.values(o.transactions||{}).some(t=>!finished(t.status))||o.funding&&!finished(o.funding.status)),'上次开通交易尚未核验，请先恢复，不能再次购买');
    if(status.state==='missing'){
      const root=await this.catalog.ownedStatus(wallet);
      check(root.state==='missing'||separateAccountConfirmed===true,'原钱包已持有电路；请明确选择独立聊天账户，不能暗中再买一枚');
      if(this.purchasePolicy==='low-cost-available'){
        const skipped=[];let verified=false;
        for(let attempt=0;attempt<3;attempt++){
          q=await this.catalog.quoteCreate(account,{skipCPUs:skipped});
          try{await this.witnessCatalog.verifyCreationQuote(q);verified=true;break}catch(e){skipped.push(q.candidate.cpuIndex);if(attempt===2)throw e}
        }
        check(verified,'没有核验通过的低价可用方案');Object.assign(q,{lowCostAvailable:true,skippedCandidates:skipped.length,pricing:'已完整核验生成资源目录，优先低价兼容方案；最低报价不稳定时允许次低价。二级市场未完整比较，不承诺绝对最低价。'});
      }else{q=await this.catalog.quoteBestMissing(account);const verify=q.kind==='create'?'verifyCreationQuote':'verifyMarketQuote';await this.witnessCatalog[verify](q)}
    }else{
      const a=status.endpoint,kind=status.ready?'ready':a.opened?'key':'open';
      const [fee]=await this.catalog.call(MAINNET_TAPESEND[this.chainId].opener,'opener','FEE',[],status.block);
      q={...status,checked:true,rpcChainId:this.chainId,holder:account,kind,candidate:{...a,openWei:String(a.opened?0n:fee)},purchaseWei:'0',openWei:String(a.opened?0n:fee),expiresAt:this.now()+60000};
    }
    const gasPrice=await this.primary.send('eth_gasPrice',[]),maxGasPrice=BigInt(gasPrice)*2n;
    check(maxGasPrice>0n,'当前 Gas 价格未核验');
    // Conservative caps are disclosed, not automatic charges. Unused native
    // balance remains in the user's recoverable auxiliary account.
    const steps=q.kind==='create'?(q.candidate.needMint?4:3):q.kind==='buy'?(BigInt(q.openWei)>0n?3:2):q.kind==='open'?2:q.kind==='key'?1:0;
    const setupGasBudget=maxGasPrice*600000n*BigInt(steps),chatGasBudget=q.kind==='ready'?0n:maxGasPrice*250000n*20n;
    const [balance,rootBalance]=await Promise.all([this.primary.getBalance(account),this.primary.getBalance(wallet)]);
    const id=this.E.id('TapeFlow/setup-quote/'+crypto.randomUUID()),quote={...q,id,wallet,account,expiresAt:this.now()+60000,maxGasPrice:String(maxGasPrice),maxGasUnits:600000,setupGasBudget:String(setupGasBudget),chatGasBudget:String(chatGasBudget),maxTotalWei:String(BigInt(q.purchaseWei)+BigInt(q.openWei)+setupGasBudget+chatGasBudget),balanceWei:String(balance),walletBalanceWei:String(rootBalance),platformFeeWei:'0',...this.public()};
    if(q.kind!=='ready')quote.quoteHash=setupQuoteHash(this.E,quote);
    this.assertReaders();this.quotes.set(id,plain(quote));return quote;
  }
  async authorize(wallet,{quoteId,grant,signature}){
    check(this.enabled,'主网开通仍未开放；不会扣除真实资金');const q=this.quotes.get(quoteId);
    check(q&&same(q.wallet,wallet)&&q.expiresAt>this.now(),'报价不存在或已过期，请重新核对');
    const scopeId=verifySetupAccountGrant(this.E,{grant,signature,quote:q,wallet,account:q.account,now:Math.floor(this.now()/1000)});
    const verify=q.kind==='create'?'verifyCreationQuote':q.kind==='buy'?'verifyMarketQuote':null;
    if(verify)await this.witnessCatalog[verify](q);this.assertReaders();
    return this.store.mutate(data=>{
      data.chatAccounts??={};data.tapeSendOperations??={};const k=key(this.chainId,wallet),binding=data.chatAccounts[k],prior=data.tapeSendOperations[scopeId];
      check(!binding||same(binding.account,q.account)&&!binding.maintenanceLock,'已绑定其他账户或取回待确认，不会替换');
      check(!Object.values(data.tapeSendOperations).some(o=>o.chainId===this.chainId&&same(o.account,q.account)&&o.id!==scopeId&&Object.values(o.transactions).some(t=>!finished(t.status))),'有尚未核验的开通交易，请先恢复');
      if(prior)return plain(prior);
      check(Object.keys(data.tapeSendOperations).length<5000,'开通记录已满，请管理员核对归档，不会继续购买');
      data.chatAccounts[k]??={wallet,account:q.account,chainId:this.chainId,setupGrant:plain(grant),setupSignature:signature};
      Object.assign(data.chatAccounts[k],{setupScopeId:scopeId,setupGrant:plain(grant),setupSignature:signature});
      const op={id:scopeId,wallet,account:q.account,chainId:this.chainId,grant:plain(grant),signature,quote:plain(q),transactions:{},tokenId:q.kind==='create'?null:q.candidate.tokenId,createdAt:this.now(),status:'authorized'};
      data.tapeSendOperations[scopeId]=op;return plain(op);
    });
  }
  async operationStatus(wallet,id){
    let op=this.operation(wallet,id);
    if(op.recovered)return {...op,status:'recovered'};
    for(const [step,t] of Object.entries(op.transactions)){
      const parsed=this.E.Transaction.from(t.rawTransaction);
      const result=await readConfirmedChatTransaction(this.E,{primary:this.primary,witness:this.witness,chainId:this.chainId,transactionHash:t.transactionHash,expected:{from:op.account,to:parsed.to,value:parsed.value,data:parsed.data},confirmations:this.confirmations});
      if(result.status==='pending'){
        if(t.status==='confirmed')op=await this.store.mutate(data=>{const current=data.tapeSendOperations[id];current.transactions[step].status='pending';current.status='in-progress';if(step==='create')current.tokenId=null;delete current.endpoint;const binding=data.chatAccounts[key(this.chainId,wallet)];if(binding?.endpoint&&same(binding.endpoint.circuits,op.quote.candidate.circuits)&&String(binding.endpoint.tokenId)===String(op.tokenId))delete binding.endpoint;return plain(current)});
        continue;
      }
      let tokenId=op.tokenId;
      if(step==='create'&&result.status==='confirmed')tokenId=circuitFromCreationReceipt(this.E,{...result,circuits:op.quote.candidate.circuits,holder:op.account}).tokenId;
      op=await this.store.mutate(data=>{const current=data.tapeSendOperations[id],entry=current.transactions[step];check(same(entry.transactionHash,t.transactionHash),'开通记录已变化');entry.status=result.status;entry.blockNumber=result.receipt.blockNumber;entry.blockHash=result.receipt.blockHash;if(tokenId)current.tokenId=tokenId;current.status=result.status==='failed'?'failed':'in-progress';return plain(current)});
    }
    if(op.tokenId){
      const [state,second]=await Promise.all([this.catalog.ownedStatus(op.account,[{circuits:op.quote.candidate.circuits,tokenId:op.tokenId}]),this.witnessCatalog.ownedStatus(op.account,[{circuits:op.quote.candidate.circuits,tokenId:op.tokenId}])]);
      // Published key must match the locally signed key step, not just any
      // pre-existing/seller key that happens to be "usable".
      const pub=op.transactions.key?.publicKey;
      if(state.ready&&second.ready&&same(state.endpoint.key,pub)&&same(second.endpoint.key,pub)&&op.transactions.key?.status==='confirmed'&&Object.values(op.transactions).every(t=>t.status==='confirmed')){
        op=await this.store.mutate(data=>{const current=data.tapeSendOperations[id];current.status='ready';current.endpoint=plain(state.endpoint);data.chatAccounts[key(this.chainId,wallet)].endpoint=plain(state.endpoint);return plain(current)});
      }
    }
    return op;
  }
  async stepContext(wallet,id,step){
    let op=await this.operationStatus(wallet,id);check(op.status!=='failed','已有开通步骤失败，请核对后重新恢复，不会盲目重发');
    const prior=op.transactions[step];if(prior)return {operation:op,prior};
    const binding=this.binding(wallet);check(this.enabled&&!binding?.maintenanceLock&&(!binding?.setupScopeId||binding.setupScopeId===id),'主网开通未开放、取回待确认或旧开通授权已替换');
    verifySetupAccountGrant(this.E,{grant:op.grant,signature:op.signature,quote:op.quote,wallet,account:op.account,now:Math.floor(this.now()/1000)});
    const steps=op.quote.kind==='create'?[...(op.quote.candidate.needMint?['resource']:[]),'create',...(BigInt(op.quote.openWei)>0n?['open']:[]),'key']:op.quote.kind==='buy'?['buy',...(BigInt(op.quote.openWei)>0n?['open']:[]),'key']:op.quote.kind==='open'?['open','key']:['key'];
    const index=steps.indexOf(step);check(index>=0&&steps.slice(0,index).every(s=>op.transactions[s]?.status==='confirmed'),'请先等待前一步链上确认，不会跳过购买、生成或开通');
    const c=MAINNET_TAPESEND[this.chainId],snap=await this.catalog.snapshot(),second=await this.witnessCatalog.snapshot(snap.block);check(same(second.blockHash,snap.blockHash),'开通预检区块不一致');
    if(op.tokenId){
      const [state]=await this.catalog.call(c.hub,'hub','keyFor',[op.quote.candidate.circuits,op.tokenId],snap.block);
      check(same(state.current,op.account),'容器已不属于此聊天账户');
      if(step==='key')check(state.opened,'容器尚未开通');
      op={...op,endpoint:{circuits:op.quote.candidate.circuits,tokenId:op.tokenId,cpuIndex:op.quote.candidate.cpuIndex,hub:c.hub,current:state.current,container:state.container,endpoint:state.endpoint,opened:state.opened,key:state.key,usable:state.usable}};
    }
    const nonce=await this.primary.getTransactionCount(op.account,'pending'),gasPrice=BigInt(await this.primary.send('eth_gasPrice',[]));
    check(gasPrice>0n&&gasPrice<=BigInt(op.grant.maxGasPrice),'Gas 超出已确认上限，请等待或重新核对，不会自动追加');
    this.assertReaders();return {operation:op,nonce,gasPrice:String(gasPrice),gasLimit:op.grant.maxGasUnits};
  }
  async submitStep(wallet,id,{step,rawTransaction,publicKey}){
    const lock=id+':'+step;if(this.inflight.has(lock))return this.inflight.get(lock);
    const job=this._submitStep(wallet,id,{step,rawTransaction,publicKey});this.inflight.set(lock,job);
    try{return await job}finally{if(this.inflight.get(lock)===job)this.inflight.delete(lock)}
  }
  async _submitStep(wallet,id,{step,rawTransaction,publicKey}){
    check(this.enabled&&typeof this.broadcast==='function','主网交易转发未开放');
    const E=this.E,{operation:op,prior,nonce}=await this.stepContext(wallet,id,step);
    check(typeof rawTransaction==='string'&&rawTransaction.length<40000,'交易格式无效');const tx=E.Transaction.from(rawTransaction);
    if(prior){check(same(prior.transactionHash,tx.hash)&&same(prior.rawTransaction,rawTransaction),'该步骤已有交易，请先查询，不会换序号重买');return {operation:op,transaction:prior}}
    const expected=expectedSetupCall(E,{quote:op.quote,step,tokenId:op.tokenId,publicKey});
    check(tx.isSigned()&&same(tx.from,op.account)&&Number(tx.chainId)===this.chainId&&same(tx.to,expected.target)&&tx.value===expected.value&&same(tx.data,expected.data)&&tx.type===0&&tx.nonce===nonce,'不是已确认的开通交易');
    check(tx.gasPrice>0n&&tx.gasPrice<=BigInt(op.grant.maxGasPrice)&&tx.gasLimit>=21000n&&tx.gasLimit<=BigInt(op.grant.maxGasUnits),'开通 Gas 超出已确认上限');
    // Both readers simulate the EXACT auxiliary-account operation. Simulation
    // is a preflight only; a receipt still determines success/failure later.
    await Promise.all([this.primary,this.witness].map(async p=>{check(Number(BigInt(await p.send('eth_chainId',[])))===this.chainId,'预检节点网络不匹配');await p.send('eth_call',[{from:tx.from,to:tx.to,value:E.toQuantity(tx.value),data:tx.data,gas:E.toQuantity(tx.gasLimit)},'latest'])}));
    this.assertReaders();
    const cost=tx.gasPrice*tx.gasLimit;
    await this.store.mutate(data=>{
      const current=data.tapeSendOperations[id];check(!current.transactions[step],'开通步骤已提交，请先查询');
      const all=Object.values(data.tapeSendOperations).filter(o=>o.chainId===this.chainId&&same(o.account,op.account));
      check(!this.binding(wallet)?.maintenanceLock&&!nonceReserved(data,this.chainId,op.account,tx.nonce),'此序号已经使用或取回待确认，不会重复支出');
      check(Object.values(current.transactions).reduce((sum,t)=>sum+BigInt(t.maxCost),0n)+cost<=BigInt(current.grant.setupGasBudget),'开通 Gas 预算已用完');
      current.transactions[step]={step,nonce:tx.nonce,rawTransaction,transactionHash:tx.hash,maxCost:String(cost),status:'prepared',...(step==='key'?{publicKey}:{})};current.status='in-progress';
    });
    // Failure/timeout after this point is UNKNOWN, not a reason to create a
    // new transaction. The signed hash is durable before the first attempt.
    try{const hash=await this.broadcast(rawTransaction);check(same(typeof hash==='string'?hash:hash.hash,tx.hash),'广播返回哈希与已签名交易不匹配');await this.store.mutate(data=>{data.tapeSendOperations[id].transactions[step].status='pending'})}
    catch(e){await this.store.mutate(data=>{const t=data.tapeSendOperations[id].transactions[step];t.status='unknown';t.error='提交结果尚未确认，请先查询交易，不能重复购买'})}
    return {operation:plain(this.operation(wallet,id)),transaction:plain(this.operation(wallet,id).transactions[step])};
  }
  async funding(wallet,id){
    const op=this.operation(wallet,id);
    if(Object.keys(op.transactions).length)return {value:'0',ready:true,noFurtherFunding:true};
    if(op.funding?.hash){
      const result=await readConfirmedChatTransaction(this.E,{primary:this.primary,witness:this.witness,chainId:this.chainId,transactionHash:op.funding.hash,expected:op.funding.proposal,confirmations:this.confirmations});
      if(result.status!=='pending'){
        check(result.transaction.nonce===op.funding.proposal.nonce,'资金分配交易序号不一致');
        await this.store.mutate(data=>{data.tapeSendOperations[id].funding.status=result.status});
      }
      return {...op.funding.proposal,ready:result.status==='confirmed',status:result.status,transactionHash:op.funding.hash,recoveryRequired:result.status!=='confirmed'};
    }
    const binding=this.binding(wallet);check(this.enabled&&!binding?.maintenanceLock&&(!binding?.setupScopeId||binding.setupScopeId===id),'取回待确认或旧开通授权已替换，未请求新的资金分配');
    const proposal=setupFundingProposal(this.E,{grant:op.grant,signature:op.signature,quote:op.quote,wallet,account:op.account,now:Math.floor(this.now()/1000)});
    const [a,b]=await Promise.all([this.primary.getBalance(op.account),this.witness.getBalance(op.account)]);check(a===b,'聊天账户余额尚未同步，不能重复补充资金');
    if(a>=proposal.value)return {value:'0',ready:true,currentBalanceWei:String(a),maximumAllocationWei:String(proposal.value)};
    if(op.funding)return {...op.funding.proposal,ready:false,recoveryRequired:true,status:op.funding.status};
    const [nonce,secondNonce]=await Promise.all([this.primary.getTransactionCount(wallet,'pending'),this.witness.getTransactionCount(wallet,'pending')]);check(nonce===secondNonce,'主钱包交易序号尚未同步，请稍后核验');
    const p=plain({...proposal,nonce,value:proposal.value-a,currentBalanceWei:String(a),maximumAllocationWei:String(proposal.value)});
    return this.store.mutate(data=>{const current=data.tapeSendOperations[id],b=data.chatAccounts?.[key(this.chainId,wallet)];check(!b?.maintenanceLock&&(!b?.setupScopeId||b.setupScopeId===id),'取回待确认或授权已替换，未请求新的资金分配');if(current.funding)return {...current.funding.proposal,ready:false,recoveryRequired:true,status:current.funding.status};current.funding={proposal:p,status:'prepared',hash:null};return {...p,ready:false,canConfirm:true,status:'prepared'}});
  }
  async fundingHash(wallet,id,hash){
    const E=this.E,op=this.operation(wallet,id);check(op.funding&&E.isHexString(hash,32),'先核对聊天资金分配，再填写钱包交易哈希');
    check(!op.funding.hash||same(op.funding.hash,hash),'已有资金分配哈希，请先查询，不能替换');
    const tx=await this.primary.getTransaction(hash),p=op.funding.proposal;check(tx&&same(tx.from,wallet)&&same(tx.to,op.account)&&String(tx.value)===String(p.value)&&tx.data==='0x'&&tx.nonce===p.nonce&&Number(tx.chainId)===this.chainId,'不是已确认的聊天资金分配交易；不会重新转账');
    await this.store.mutate(data=>{data.tapeSendOperations[id].funding.hash=hash;data.tapeSendOperations[id].funding.status='pending'});return this.funding(wallet,id);
  }
  async resumeStep(wallet,id,step){
    check(this.enabled&&typeof this.broadcast==='function','主网交易转发未开放');const op=await this.operationStatus(wallet,id),entry=op.transactions[step];check(entry,'没有已签名的步骤可恢复');
    if(finished(entry.status))return {operation:op,transaction:entry};
    // Re-broadcast only the identical durable bytes. Even if the first RPC
    // succeeded, the same hash/nonce cannot execute a second purchase.
    check((entry.resumeAttempts||0)<3,'已重查三次，请继续查询原交易，不会创建新交易');
    await this.store.mutate(data=>{const t=data.tapeSendOperations[id].transactions[step];check((t.resumeAttempts||0)<3,'请继续查询原交易');t.resumeAttempts=(t.resumeAttempts||0)+1});
    try{const hash=await this.broadcast(entry.rawTransaction);check(same(typeof hash==='string'?hash:hash.hash,entry.transactionHash),'恢复广播哈希不匹配');await this.store.mutate(data=>{data.tapeSendOperations[id].transactions[step].status='pending'})}catch{}
    return {operation:plain(this.operation(wallet,id)),transaction:plain(this.operation(wallet,id).transactions[step])};
  }
}
