import {MAINNET_TAPESEND,setupABI,circuitFromCreationReceipt,readConfirmedChatTransaction} from '../public/tapesend-mainnet-protocol.mjs';
import {setupQuoteHash} from '../public/tapesend-account-setup.mjs';
import {mainSetupTyped,mainSetupSteps,mainSetupCall} from '../public/main-wallet-tapesend-protocol.mjs';
import {nonceReserved} from './chat-maintenance.mjs';
const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase(),copy=v=>JSON.parse(JSON.stringify(v,(_,x)=>typeof x==='bigint'?String(x):x));
const check=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{status:409})};
const key=(chain,wallet)=>chain+':'+wallet.toLowerCase(),finished=s=>['confirmed','failed'].includes(s);

// No signer or broadcast method. A root wallet must confirm each exact setup
// transaction. Never touches auxiliary bindings, rules, or existing inbox keys.
export class MainWalletTapeSend {
  constructor(E,runtime){this.E=E;this.r=runtime;this.quotes=new Map()}
  binding(wallet){return this.r.store.data.mainWalletMailboxes?.[key(this.r.chainId,wallet)]||null}
  selected(wallet){return this.r.store.data.tapeSendModes?.[key(this.r.chainId,wallet)]==='main-wallet'}
  profileKey(wallet){const p=this.r.store.data.profiles[key(this.r.chainId,wallet)]?.publicKey;check(this.E.isHexString(p,32),'请先解锁主钱包加密身份');return p}
  operations(wallet){return Object.values(this.r.store.data.mainWalletTapeSendOperations||{}).filter(o=>o.chainId===this.r.chainId&&same(o.wallet,wallet)).sort((a,b)=>b.createdAt-a.createdAt)}
  operation(wallet,id){const o=this.r.store.data.mainWalletTapeSendOperations?.[id];check(o&&o.chainId===this.r.chainId&&same(o.wallet,wallet),'主钱包开通记录不属于当前钱包');return o}
  async status(wallet,{circuits,tokenId,locator,discover=false,discoveryOffset=0}={}){
    const r=this.r,E=this.E,b=this.binding(wallet),known=[];
    check(Number.isSafeInteger(discoveryOffset)&&discoveryOffset>=0,'容器查询进度无效');
    if(locator){known.push(await r.catalog.resolveLocator(locator))}
    else if(circuits||tokenId){check(E.isAddress(circuits)&&/^\d+$/.test(String(tokenId))&&BigInt(tokenId)>0n,'填写有效的容器合约与编号');known.push({circuits,tokenId:String(tokenId)})}
    else if(b?.endpoint)known.push(b.endpoint);
    if(!locator&&!circuits&&!tokenId)for(const op of this.operations(wallet))if(op.tokenId&&!known.some(t=>same(t.circuits,op.quote.candidate.circuits)&&String(t.tokenId)===String(op.tokenId)))known.push({circuits:op.quote.candidate.circuits,cpuIndex:op.quote.candidate.cpuIndex,tokenId:op.tokenId});
    let [a,c]=await Promise.all([r.catalog,r.witnessCatalog].map(cat=>cat.ownedStatus(wallet,known)));
    check(a.state===c.state,'主钱包容器的两个读取结果尚未一致');r.assertReaders();let discovery=null;
    if(discover&&a.state==='owned-unresolved'&&!known.length){
      const scan=await r.catalog.discoverOwned(wallet,{maxIds:512,maxResults:8,startOffset:discoveryOffset,status:a});
      discovery={scannedIds:scan.scannedIds,nextOffset:scan.nextOffset,scanExhausted:scan.scanExhausted===true};
      if(scan.tokens?.length){const tokens=scan.tokens.map(t=>({circuits:t.circuits,cpuIndex:t.cpuIndex,tokenId:t.tokenId}));[a,c]=await Promise.all([r.catalog,r.witnessCatalog].map(cat=>cat.ownedStatus(wallet,tokens)))}
    }
    check(a.state===c.state&&(!a.endpoint||same(a.endpoint.endpoint,c.endpoint?.endpoint)&&same(a.endpoint.key,c.endpoint?.key)&&a.endpoint.opened===c.endpoint?.opened),'主钱包容器的两个读取结果尚未一致');r.assertReaders();
    const publicKey=this.profileKey(wallet),matches=a.ready&&same(a.endpoint.key,publicKey),source=b?.operationId&&this.r.store.data.mainWalletTapeSendOperations?.[b.operationId],registered=a.ready&&b?.endpoint&&same(b.endpoint.endpoint,a.endpoint.endpoint)&&same(b.endpoint.key,a.endpoint.key)&&(!b.operationId||source?.status==='ready');
    return {...a,chainId:r.chainId,wallet,account:wallet,mainWallet:true,ready:Boolean(registered),chainReady:a.ready,keyMatches:Boolean(matches),publicKey,selected:this.selected(wallet),gasMode:'wallet-confirm-per-message',automaticAvailable:false,discovery};
  }
  async quote(wallet,options={}){
    const r=this.r,E=this.E,prior=this.operations(wallet).find(o=>!['ready','failed','cancelled'].includes(o.status));if(prior){
      const current=await this.sync(wallet,prior.id);if(!options.renew)return {prior:current};
      check(Object.values(current.transactions).every(t=>finished(t.status)),'原交易仍待确认或结果不明，只能恢复原哈希，不会重新报价付款');
      await r.store.mutate(data=>{const o=data.mainWalletTapeSendOperations[prior.id];check(Object.values(o.transactions).every(t=>finished(t.status)),'原交易状态已变化');o.cancelled=true;o.status='cancelled'});
    }
    const state=await this.status(wallet,{...options,discover:true});
    if(state.state==='owned-unresolved'&&Number.isSafeInteger(state.discovery?.nextOffset))return {pendingDiscovery:true,chainId:r.chainId,wallet,discovery:state.discovery};
    check(state.state!=='owned-unresolved','已持有容器，但还未找到具体编号；可输入 3057.0 这样的编号定位，不会重复购买');
    // Existing TapeSend inbox keys are independent of the order's encryption
    // identity. Reuse a usable inbox without replacing its key. Order history
    // remains encrypted separately under the case key and signed record proof.
    let q;
    if(state.state==='missing'){
      const skipped=[];for(let attempt=0;attempt<3;attempt++){
        q=await (r.catalog.quoteCreate?r.catalog.quoteCreate(wallet,{skipCPUs:skipped}):r.catalog.quoteBestMissing(wallet));
        try{await r.witnessCatalog.verifyCreationQuote(q);break}catch(e){skipped.push(q.candidate.cpuIndex);if(attempt===2)throw e}
      }
      q={...q,lowCostAvailable:true,pricing:'使用已核验的低成本兼容生成方案；最低报价不稳定时允许次低价，不承诺全网绝对最低。'};
    }else{
      const a=state.endpoint,kind=state.chainReady?'ready':a.opened?'key':'open';
      const [fee]=a.opened?[0n]:await r.catalog.call(MAINNET_TAPESEND[r.chainId].opener,'opener','FEE',[],state.block);
      q={...state,kind,candidate:{...a,openWei:String(a.opened?0n:fee)},checked:true,rpcChainId:r.chainId,holder:wallet,purchaseWei:'0',openWei:String(a.opened?0n:fee),expiresAt:r.now()+60000};
    }
    const maxGasPrice=BigInt(await r.primary.send('eth_gasPrice',[]))*2n;check(maxGasPrice>0n&&maxGasPrice<=3000000000n,'当前 Gas 超过开通上限');
    q={...q,id:E.id('TapeFlow/main-wallet-quote/'+crypto.randomUUID()),wallet,account:wallet,publicKey:state.publicKey,existingInboxKeyPreserved:Boolean(state.chainReady&&!state.keyMatches),maxGasPrice:String(maxGasPrice),maxGasUnits:600000,setupGasBudget:String(maxGasPrice*600000n*BigInt(mainSetupSteps(q).length)),chatGasBudget:'0',platformFeeWei:'0',mainWallet:true,gasMode:'wallet-confirm-per-message'};
    q.maxTotalWei=String(BigInt(q.purchaseWei)+BigInt(q.openWei)+BigInt(q.setupGasBudget));
    for(const [id,old] of this.quotes)if(old.expiresAt<r.now())this.quotes.delete(id);check(this.quotes.size<500,'开通报价过多');r.assertReaders();this.quotes.set(q.id,copy(q));return copy(q);
  }
  async register(wallet,quoteId){
    const q=this.quotes.get(quoteId);check(this.r.enabled&&q?.kind==='ready'&&same(q.wallet,wallet)&&q.expiresAt>this.r.now(),'先核验已有主钱包容器');
    const s=await this.status(wallet,{circuits:q.candidate.circuits,tokenId:q.candidate.tokenId});check(s.chainReady&&same(s.endpoint.key,q.candidate.key)&&same(s.endpoint.endpoint,q.candidate.endpoint),'容器或公钥发生变化，未启用');return this.bind(wallet,s.endpoint);
  }
  async bind(wallet,endpoint,operationId=null){return this.r.store.mutate(data=>{data.mainWalletMailboxes??={};data.tapeSendModes??={};data.mainWalletMailboxes[key(this.r.chainId,wallet)]={wallet,chainId:this.r.chainId,endpoint:copy(endpoint),operationId};data.tapeSendModes[key(this.r.chainId,wallet)]='main-wallet';return {ready:true,endpoint:copy(endpoint),mainWallet:true,gasMode:'wallet-confirm-per-message'}})}
  async selectIsolated(wallet){const b=this.r.binding(wallet);check(b&&(await this.r.status(wallet,b.account)).ready,'独立聊天账户尚未开通');return this.r.store.mutate(data=>{data.tapeSendModes??={};data.tapeSendModes[key(this.r.chainId,wallet)]='isolated';return {selected:'isolated'}})}
  async authorize(wallet,{quoteId,grant,signature}){
    const r=this.r,E=this.E,q=this.quotes.get(quoteId),now=Math.floor(r.now()/1000);check(r.enabled&&q&&same(q.wallet,wallet)&&q.kind!=='ready'&&q.expiresAt>r.now(),'报价过期或主网开通未开放');
    check(same(grant.wallet,wallet)&&grant.chainId===r.chainId&&grant.quoteHash===setupQuoteHash(E,q)&&same(grant.publicKey,this.profileKey(wallet))&&grant.expiresAt>now&&grant.expiresAt<=now+1800&&String(grant.maxGasPrice)===q.maxGasPrice&&grant.maxGasUnits===q.maxGasUnits&&String(grant.setupGasBudget)===q.setupGasBudget&&E.isHexString(grant.salt,32),'主钱包开通用途或费用不匹配');
    const t=mainSetupTyped(grant);check(same(E.verifyTypedData(t.domain,t.types,t.value,signature),wallet),'本人尚未签署本次开通费用');const id=E.TypedDataEncoder.hash(t.domain,t.types,t.value);
    if(q.kind==='create')await r.witnessCatalog.verifyCreationQuote(q);
    return r.store.mutate(data=>{data.mainWalletTapeSendOperations??={};const rows=Object.values(data.mainWalletTapeSendOperations);check(!rows.some(o=>o.chainId===r.chainId&&same(o.wallet,wallet)&&o.id!==id&&!['ready','failed','cancelled'].includes(o.status)),'原开通仍待确认，请继续原操作');check(rows.length<5000,'开通记录已满');data.mainWalletTapeSendOperations[id]??={id,chainId:r.chainId,wallet,account:wallet,publicKey:grant.publicKey,grant:copy(grant),signature,quote:copy(q),tokenId:q.kind==='create'?null:q.candidate.tokenId,transactions:{},status:'authorized',createdAt:r.now()};return copy(data.mainWalletTapeSendOperations[id])});
  }
  async sync(wallet,id){
    const r=this.r,E=this.E;let op=this.operation(wallet,id);if(op.cancelled)return copy(op);
    for(const [step,t] of Object.entries(op.transactions)){
      if(!t.hash)continue;const result=await readConfirmedChatTransaction(E,{primary:r.primary,witness:r.witness,chainId:r.chainId,transactionHash:t.hash,expected:t.proposal,confirmations:r.confirmations});
      if(result.status!=='pending')check(result.transaction.nonce===t.proposal.nonce,'开通交易不是原钱包序号');
      let tokenId=op.tokenId;if(step==='create'&&result.status==='confirmed')tokenId=circuitFromCreationReceipt(E,{...result,circuits:op.quote.candidate.circuits,holder:wallet}).tokenId;
      op=await r.store.mutate(data=>{const o=data.mainWalletTapeSendOperations[id];o.transactions[step].status=result.status;o.status=result.status==='failed'?'failed':'in-progress';if(tokenId)o.tokenId=tokenId;if(step==='create'&&result.status==='pending'&&t.status==='confirmed')o.tokenId=null;return copy(o)});
    }
    if(op.tokenId&&mainSetupSteps(op.quote).every(step=>op.transactions[step]?.status==='confirmed')){
      const s=await this.status(wallet,{circuits:op.quote.candidate.circuits,tokenId:op.tokenId});
      if(s.chainReady&&s.keyMatches){await this.bind(wallet,s.endpoint,id);op=await r.store.mutate(data=>{const o=data.mainWalletTapeSendOperations[id];o.status='ready';o.endpoint=copy(s.endpoint);return copy(o)})}
    }
    if(Object.values(op.transactions).some(t=>t.status==='failed'))op=await r.store.mutate(data=>{data.mainWalletTapeSendOperations[id].status='failed';return copy(data.mainWalletTapeSendOperations[id])});
    return op;
  }
  async intent(wallet,id,step){
    const r=this.r,E=this.E,op=await this.sync(wallet,id),prior=op.transactions[step];if(prior)return {operation:op,prior};
    check(r.enabled&&!op.cancelled&&op.status!=='failed'&&op.grant.expiresAt>Math.floor(r.now()/1000),'开通授权已过期或原步骤失败，请核对原交易');
    const steps=mainSetupSteps(op.quote),index=steps.indexOf(step);check(index>=0&&steps.slice(0,index).every(s=>op.transactions[s]?.status==='confirmed'),'先等待前一步确认，不会跳过购买或开通');
    const a=op.quote.candidate,c=MAINNET_TAPESEND[r.chainId],snapshot=await r.catalog.snapshot(),second=await r.witnessCatalog.snapshot(snapshot.block);check(same(snapshot.blockHash,second.blockHash),'开通预检区块尚未一致');
    if(op.tokenId){const s=await this.status(wallet,{circuits:a.circuits,tokenId:op.tokenId});check(!s.chainReady||s.keyMatches,'已有信箱公钥不是本次身份，不会覆盖');if(step==='key')check(s.endpoint?.opened,'先完成容器开通');if(step==='open'){check(!s.endpoint?.opened,'此容器已开通，请重新报价，不会重复开通');const [fee]=await r.catalog.call(c.opener,'opener','FEE',[],snapshot.block);check(String(fee)===op.quote.openWei,'开通费用已变化，请重新报价')}}
    else if(['resource','create'].includes(step)){const s=await this.status(wallet);check(s.state==='missing','主钱包已有容器到账，请恢复原容器，不会重复获取');const [balance]=await r.catalog.call(a.transistors,'resource','balanceOf',[wallet,0],snapshot.block);if(step==='resource'){const [price]=await r.catalog.call(a.transistors,'resource','mintPrice',[],snapshot.block),[fee]=await r.catalog.call(a.transistors,'resource','protocolFee',[],snapshot.block);check(balance<1n&&String(price+fee)===a.mintWei,'已有资源到账或费用已变化，请重新报价，不会重复获取')}else{const [fee]=await r.catalog.call(a.circuits,'circuit','TAPEOUT_FEE',[],snapshot.block);check(balance>=1n&&String(fee)===a.tapeoutWei,'资源或生成费用变化，请重新报价')}}
    const call=mainSetupCall(E,op,step),readers=[r.primary,r.witness],counts=await Promise.all(readers.flatMap(p=>['latest','pending'].map(tag=>p.getTransactionCount(wallet,tag))));check(counts.every(v=>v===counts[0]),'主钱包有未确认交易，请查询原交易');
    const prices=await Promise.all(readers.map(p=>p.send('eth_gasPrice',[]))),price=prices.map(BigInt).reduce((a,b)=>a>b?a:b);check(price>0n&&price<=BigInt(op.grant.maxGasPrice),'Gas 超过已确认的费用上限');
    const gas=await Promise.all(readers.map(p=>p.estimateGas({from:wallet,to:call.target,value:call.value,data:call.data}))),gasLimit=(gas.reduce((a,b)=>a>b?a:b)*125n+99n)/100n;check(gasLimit<=BigInt(op.grant.maxGasUnits),'开通 Gas 超过单笔上限');r.assertReaders();
    const proposal={chainId:r.chainId,type:0,from:wallet,to:call.target,value:String(call.value),data:call.data,nonce:counts[0],gasPrice:String(price),gasLimit:Number(gasLimit)};
    return r.store.mutate(data=>{const o=data.mainWalletTapeSendOperations[id];if(o.transactions[step])return {operation:copy(o),prior:copy(o.transactions[step])};check(!nonceReserved(data,r.chainId,wallet,proposal.nonce),'主钱包序号已被原操作占用');check(Object.values(o.transactions).reduce((s,t)=>s+BigInt(t.maxCost),0n)+gasLimit*price<=BigInt(o.grant.setupGasBudget),'开通 Gas 预算已用完');o.transactions[step]={step,proposal,maxCost:String(gasLimit*price),hash:null,status:'intent'};return {operation:copy(o),proposal:copy(proposal)}});
  }
  async attach(wallet,id,step,hash){
    const r=this.r,E=this.E,op=this.operation(wallet,id),t=op.transactions[step];check(t&&E.isHexString(hash,32)&&(!t.hash||same(t.hash,hash)),'缺少原交易意图或原哈希已经登记');const p=t.proposal;
    const rows=await Promise.all([r.primary,r.witness].map(p=>p.getTransaction(hash)));check(rows.every(tx=>!tx||same(tx.from,wallet)&&same(tx.to,p.to)&&String(tx.value)===p.value&&same(tx.data,p.data)&&tx.nonce===p.nonce&&Number(tx.chainId)===r.chainId),'交易哈希不是已确认的主钱包开通交易');r.assertReaders();
    await r.store.mutate(data=>{const row=data.mainWalletTapeSendOperations[id].transactions[step];check(!row.hash||same(row.hash,hash),'原哈希已变化');row.hash=hash;row.status='pending'});return this.sync(wallet,id);
  }
  async cancelRejected(wallet,id,step){
    const r=this.r,op=this.operation(wallet,id),t=op.transactions[step];check(t&&!t.hash,'已有哈希不能取消或重新购买');const counts=await Promise.all([r.primary,r.witness].flatMap(p=>['latest','pending'].map(tag=>p.getTransactionCount(wallet,tag))));check(counts.every(v=>v===t.proposal.nonce),'主钱包序号已变化，只能恢复查询原哈希');return r.store.mutate(data=>{const o=data.mainWalletTapeSendOperations[id];check(!o.transactions[step].hash,'原交易已登记');delete o.transactions[step];return copy(o)});
  }
}
