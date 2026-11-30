import {MAINNET_TAPESEND,readConfirmedChatTransaction} from '../public/tapesend-mainnet-protocol.mjs';
import {recoveryCall,recoveryTyped,verifyRecovery,transferABI} from '../public/chat-recovery-protocol.mjs';
const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase(),copy=v=>JSON.parse(JSON.stringify(v,(_,x)=>typeof x==='bigint'?String(x):x));
const check=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{status:409})};
export const maintenanceRows=(data,chainId,account)=>Object.values(data.chatMaintenance||{}).filter(o=>o.chainId===chainId&&same(o.account,account));
export function chatAllocation(data,chainId,b){
  if(!b)return 0n;const rows=maintenanceRows(data,chainId,b.account),withdraws=rows.filter(o=>o.kind==='withdraw'&&o.status==='confirmed'),after=Math.max(0,...withdraws.map(o=>o.createdAt));
  return (after?0n:BigInt(b.setupGrant?.chatGasBudget||'0'))+rows.filter(o=>o.kind==='topup'&&o.status==='confirmed'&&o.createdAt>after).reduce((v,o)=>v+BigInt(o.proposal.value),0n);
}
export function nonceReserved(data,chainId,account,nonce){
  return Object.values(data.tapeSendOperations||{}).some(o=>o.chainId===chainId&&same(o.account,account)&&Object.values(o.transactions).some(t=>t.nonce===nonce))||Object.values(data.orders).filter(o=>o.chainId===chainId).some(o=>o.messages.some(m=>m.transport?.rawTransaction&&same(m.transport.permission.value.chatAccount,account)&&m.transport.nonce===nonce||m.transport?.rootIntent&&!m.transport.rootIntent.cancelled&&same(m.transport.rootIntent.proposal.from,account)&&m.transport.rootIntent.proposal.nonce===nonce))||maintenanceRows(data,chainId,account).some(o=>o.kind!=='topup'&&o.rawTransaction&&o.proposal.nonce===nonce)||Object.values(data.mainWalletTapeSendOperations||{}).some(o=>o.chainId===chainId&&same(o.wallet,account)&&Object.values(o.transactions).some(t=>t.proposal?.nonce===nonce));
}
// Only public permits and already-signed transactions are persisted. No server
// key, financial signing, auto top-up, generic transaction relay or escrow call.
export class ChatMaintenance {
  constructor(E,runtime){this.E=E;this.r=runtime;this.quotes=new Map();this.locks=new Map()}
  binding(wallet){const b=this.r.binding(wallet);check(b,'请先开通并绑定独立聊天账户');return b}
  row(wallet,id){const o=this.r.store.data.chatMaintenance?.[id];check(o&&o.chainId===this.r.chainId&&same(o.wallet,wallet),'资金维护记录不存在或不属于当前钱包');return o}
  async snapshot(){
    const r=this.r,[a,b]=await Promise.all([r.primary,r.witness].map(async p=>{check(Number(BigInt(await p.send('eth_chainId',[])))===r.chainId,'资金维护节点网络不匹配');return p.getBlockNumber()})),block=Math.max(0,Math.min(a,b)-2),[h,c]=await Promise.all([r.primary.getBlock(block),r.witness.getBlock(block)]);check(h?.hash&&same(h.hash,c?.hash),'余额区块尚未同步');r.assertReaders?.();return {block,blockHash:h.hash};
  }
  pending(wallet,kind){const b=this.binding(wallet);return maintenanceRows(this.r.store.data,this.r.chainId,b.account).find(o=>!['confirmed','failed'].includes(o.status)&&(kind==='topup'?o.kind==='topup':o.kind!=='topup'))}
  async info(wallet){
    const r=this.r,b=this.binding(wallet),snapshot=await this.snapshot();const [a,c]=await Promise.all([r.primary,r.witness].map(p=>p.getBalance(b.account,snapshot.block)));check(a===c,'余额未同步，请稍后核验');
    const price=BigInt(await r.primary.send('eth_gasPrice',[]))*2n;
    return {wallet,account:b.account,chainId:r.chainId,balanceWei:String(a),suggestedTopupWei:String(price*250000n*20n),enabled:r.enabled,operations:maintenanceRows(r.store.data,r.chainId,b.account).sort((a,b)=>b.createdAt-a.createdAt).slice(0,20)};
  }
  async quote(wallet,kind,valueWei){
    check(['topup','withdraw','container'].includes(kind),'资金维护类型无效');const r=this.r,E=this.E,b=this.binding(wallet),prior=this.pending(wallet,kind);if(prior)return {prior:await this.sync(wallet,prior.id)};
    // Native fund recovery must still work if TapeSend's upgradeable Hub or
    // factory has changed. It depends on chain state, not a pinned Hub snapshot.
    const snapshot=await this.snapshot();
    const [balance,witnessBalance]=await Promise.all([r.primary,r.witness].map(p=>p.getBalance(b.account,snapshot.block)));check(balance===witnessBalance,'余额未同步，请稍后核验');
    const from=kind==='topup'?wallet:b.account,[nonce,witnessNonce,latest,witnessLatest]=await Promise.all([r.primary.getTransactionCount(from,'pending'),r.witness.getTransactionCount(from,'pending'),r.primary.getTransactionCount(from,'latest'),r.witness.getTransactionCount(from,'latest')]);
    check(nonce===witnessNonce&&nonce===latest&&nonce===witnessLatest,'有未确认交易，请先等待或恢复原交易');
    let circuits=E.ZeroAddress,tokenId='0',target=kind==='topup'?b.account:wallet,data='0x',value=0n;
    const gasPrice=BigInt(await r.primary.send('eth_gasPrice',[]))*125n/100n;check(gasPrice>0n,'Gas 价格尚未核验');
    if(kind==='topup'){value=BigInt(valueWei);check(value>0n&&value<=E.parseEther('0.1'),'补充金额必须大于零，单次最多 0.1 本链币')}
    else{
      check(!b.maintenanceLock,'已有取回操作，请先恢复');
      check(!Object.values(r.store.data.tapeSendOperations||{}).filter(o=>o.chainId===r.chainId&&same(o.account,b.account)).some(o=>Object.values(o.transactions).some(t=>!['confirmed','failed'].includes(t.status))||o.funding&&!['confirmed','failed'].includes(o.funding.status)),'开通或首次分配仍待确认，不能同时取回');
      check(!Object.values(r.store.data.orders).filter(o=>o.chainId===r.chainId).some(o=>o.messages.some(m=>same(m.sender,wallet)&&m.transport?.rawTransaction&&['pending','queued'].includes(m.transport.status))),'聊天交易仍待确认，请先查询原交易');
      if(kind==='withdraw'){check(balance>0n,'聊天账户暂无余额');value=balance/2n}
      else{
        const known=b.endpoint||Object.values(r.store.data.tapeSendOperations||{}).filter(o=>o.chainId===r.chainId&&same(o.account,b.account)&&o.tokenId&&!o.recovered).sort((a,b)=>b.createdAt-a.createdAt)[0];
        check(known,'暂无可取回的容器记录');circuits=known.circuits||known.quote.candidate.circuits;tokenId=String(known.tokenId);target=circuits;
        const c=MAINNET_TAPESEND[r.chainId];await Promise.all([r.catalog,r.witnessCatalog].map(async cat=>{const [registered]=await cat.call(c.factory,'factory','isCPU',[circuits],snapshot.block),[owner]=await cat.call(circuits,'circuit','ownerOf',[tokenId],snapshot.block);check(registered&&same(owner,b.account)&&E.keccak256(await cat.provider.getCode(circuits,snapshot.block))===c.circuitCodehash,'容器代码或归属不匹配')}));
        data=recoveryCall(E,{purpose:3,wallet,chatAccount:b.account,target,circuits,tokenId,value:'0'}).data;
      }
    }
    const gasLimit=Number((await r.primary.estimateGas({from,to:target,value,data})*125n+99n)/100n);check(gasLimit>=21000&&gasLimit<=300000,'Gas 超出资金维护上限');
    if(kind==='withdraw'){value=balance-gasPrice*BigInt(gasLimit);check(value>0n,'余额不足以支付取回 Gas')}
    const proposal={chainId:r.chainId,from,to:target,value:String(value),data,nonce,gasPrice:String(gasPrice),gasLimit},permit=kind==='topup'?null:{wallet,chatAccount:b.account,chainId:r.chainId,purpose:kind==='withdraw'?2:3,circuits,tokenId,target,value:String(value),dataHash:E.keccak256(data),nonce,gasPrice:String(gasPrice),gasLimit,expiresAt:Math.floor(r.now()/1000)+1800,salt:E.hexlify(crypto.getRandomValues(new Uint8Array(32)))};
    const q={id:E.id('TapeFlow/maintenance/'+crypto.randomUUID()),wallet,account:b.account,chainId:r.chainId,kind,proposal,permit,...snapshot,balanceWei:String(balance),maxGasWei:String(gasPrice*BigInt(gasLimit)),createdAt:r.now(),expiresAt:r.now()+60000,status:'quoted'};
    for(const [id,o] of this.quotes)if(o.expiresAt<r.now())this.quotes.delete(id);check(this.quotes.size<500,'资金维护请求过多');this.quotes.set(q.id,copy(q));return copy(q);
  }
  async authorize(wallet,{quoteId,signature}){
    const r=this.r;check(r.enabled,'主网资金维护尚未开放');const q=this.quotes.get(quoteId);check(q&&same(q.wallet,wallet)&&q.expiresAt>r.now(),'维护报价已过期，请重新核验');
    if(q.kind!=='topup')verifyRecovery(this.E,{permit:q.permit,signature,wallet,account:q.account,now:Math.floor(r.now()/1000)});
    return r.store.mutate(data=>{
      data.chatMaintenance??={};
      if(q.renewOf){const old=data.chatMaintenance[q.renewOf];check(old&&same(old.wallet,wallet)&&!old.hash&&!old.rawTransaction&&old.kind!=='topup'&&JSON.stringify(old.proposal)===JSON.stringify(q.proposal),'原取回记录已变化，只能查询原交易');Object.assign(old,{permit:q.permit,signature,expiresAt:q.expiresAt,renewedAt:r.now()});return copy(old)}
      const prior=maintenanceRows(data,r.chainId,q.account).find(o=>!['confirmed','failed'].includes(o.status)&&(q.kind==='topup'?o.kind==='topup':o.kind!=='topup'));if(prior)return copy(prior);
      check(Object.keys(data.chatMaintenance).length<5000,'资金维护记录已满，请管理员核对');const b=data.chatAccounts[r.chainId+':'+wallet.toLowerCase()];check(b&&same(b.account,q.account),'账户绑定已变化');
      const op={...q,status:'prepared',signature:signature||null};data.chatMaintenance[q.id]=op;
      if(q.kind!=='topup'){
        check(!b.maintenanceLock&&!nonceReserved(data,r.chainId,q.account,q.proposal.nonce),'交易序号已有记录，请先恢复');b.maintenanceLock=q.id;
        for(const order of Object.values(data.orders).filter(o=>o.chainId===r.chainId)){const p=order.chatPermissions?.[wallet.toLowerCase()];if(p){p.revoked=true;for(const m of order.messages)if(same(m.sender,wallet)&&m.transport?.status==='queued'&&m.transport.permission.id===p.id){m.transport.status='failed';m.transport.error='已申请资金取回，未广播聊天授权已撤销'}}}
      }
      return copy(op);
    });
  }
  async renewQuote(wallet,id){
    const o=this.row(wallet,id),r=this.r;check(o.kind!=='topup'&&!o.hash&&!o.rawTransaction,'已提交交易只能查询，不能重新授权另一笔');
    const nonces=await Promise.all([r.primary,r.witness].map(p=>p.getTransactionCount(o.account,'pending')));check(nonces.every(n=>n===o.proposal.nonce),'原交易序号已变化，请先核对原操作');
    for(const [key,q] of this.quotes)if(q.expiresAt<r.now())this.quotes.delete(key);check(this.quotes.size<500,'资金维护请求过多');
    const q={...copy(o),id:this.E.id('TapeFlow/recovery-renew/'+crypto.randomUUID()),renewOf:id,permit:{...o.permit,expiresAt:Math.floor(r.now()/1000)+1800,salt:this.E.hexlify(crypto.getRandomValues(new Uint8Array(32)))},expiresAt:r.now()+60000,status:'quoted'};this.quotes.set(q.id,q);return copy(q);
  }
  async submit(wallet,{id,rawTransaction}){
    if(this.locks.has(id))return this.locks.get(id);const job=this._submit(wallet,{id,rawTransaction});this.locks.set(id,job);try{return await job}finally{this.locks.delete(id)}
  }
  async _submit(wallet,{id,rawTransaction}){
    const r=this.r,E=this.E,op=this.row(wallet,id);check(r.enabled&&op.kind!=='topup','只能由本人钱包直接补充 Gas');
    check(typeof rawTransaction==='string'&&rawTransaction.length<40000,'取回交易无效');const tx=E.Transaction.from(rawTransaction);if(op.rawTransaction){check(same(op.rawTransaction,rawTransaction),'已有取回交易，不能换序号或增加费用');return this.sync(wallet,id)}
    verifyRecovery(E,{permit:op.permit,signature:op.signature,wallet,account:op.account,now:Math.floor(r.now()/1000)});const p=op.proposal;
    check(tx.isSigned()&&tx.type===0&&Number(tx.chainId)===r.chainId&&same(tx.from,op.account)&&same(tx.to,p.to)&&tx.value===BigInt(p.value)&&same(tx.data,p.data)&&tx.nonce===p.nonce&&tx.gasPrice===BigInt(p.gasPrice)&&tx.gasLimit===BigInt(p.gasLimit),'取回必须完全匹配本人单独确认的操作');
    if(op.kind==='container'){
      const c=MAINNET_TAPESEND[r.chainId],snapshot=await this.snapshot();
      await Promise.all([r.catalog,r.witnessCatalog].map(async cat=>{const [registered]=await cat.call(c.factory,'factory','isCPU',[op.permit.circuits],snapshot.block),[owner]=await cat.call(op.permit.circuits,'circuit','ownerOf',[op.permit.tokenId],snapshot.block);check(registered&&same(owner,op.account)&&E.keccak256(await cat.provider.getCode(op.permit.circuits,snapshot.block))===c.circuitCodehash,'取回前容器代码或归属已变化')}));
    }
    await Promise.all([r.primary,r.witness].map(async reader=>{check(await reader.getTransactionCount(op.account,'pending')===p.nonce,'序号已变化，请先恢复原交易');check(await reader.getBalance(op.account)>=tx.value+tx.gasPrice*tx.gasLimit,'余额已变化，不能取回超过当前余额的资金');await reader.send('eth_call',[{from:tx.from,to:tx.to,data:tx.data,value:E.toQuantity(tx.value),gas:E.toQuantity(tx.gasLimit)},'latest'])}));
    await r.store.mutate(data=>{const o=data.chatMaintenance[id],b=data.chatAccounts[r.chainId+':'+wallet.toLowerCase()];check(!o.rawTransaction&&b.maintenanceLock===id&&!nonceReserved(data,r.chainId,op.account,tx.nonce),'取回记录或交易序号已变化');Object.assign(o,{rawTransaction,hash:tx.hash,status:'pending'})});
    try{check(same(await r.broadcast(rawTransaction),tx.hash),'广播返回哈希不一致')}catch{await r.store.mutate(data=>{data.chatMaintenance[id].error='提交结果未确认，请查询原交易，不会另签一笔'})}return copy(this.row(wallet,id));
  }
  async topupHash(wallet,id,hash){
    const r=this.r,E=this.E,op=this.row(wallet,id);check(op.kind==='topup'&&E.isHexString(hash,32)&&(!op.hash||same(op.hash,hash)),'已有补充记录，不能替换或重复付款');const tx=await r.primary.getTransaction(hash),p=op.proposal;
    check(tx&&Number(tx.chainId)===r.chainId&&same(tx.from,wallet)&&same(tx.to,op.account)&&tx.value===BigInt(p.value)&&tx.data==='0x'&&tx.nonce===p.nonce,'不是本人确认的聊天 Gas 补充交易');
    await r.store.mutate(data=>Object.assign(data.chatMaintenance[id],{hash,status:'pending'}));return this.sync(wallet,id);
  }
  async sync(wallet,id){
    const op=this.row(wallet,id),r=this.r,E=this.E;if(!op.hash)return copy(op);
    const proof=await readConfirmedChatTransaction(E,{primary:r.primary,witness:r.witness,chainId:r.chainId,transactionHash:op.hash,expected:op.proposal,confirmations:r.confirmations});
    if(proof.status!=='pending'){
      check(proof.transaction.nonce===op.proposal.nonce,'维护交易序号不一致');
      if(op.kind==='container'&&proof.status==='confirmed'){
        const parsed=new E.Interface(transferABI),matches=proof.receipt.logs.filter(log=>same(log.address,op.permit.circuits)).flatMap(log=>{try{const e=parsed.parseLog(log);return e?.name==='Transfer'&&same(e.args.from,op.account)&&same(e.args.to,wallet)&&String(e.args.tokenId)===String(op.permit.tokenId)?[e]:[]}catch{return []}});check(matches.length===1,'缺少唯一容器取回事件，不能显示成功');
      }
    }
    return r.store.mutate(data=>{
      const o=data.chatMaintenance[id],b=data.chatAccounts[r.chainId+':'+wallet.toLowerCase()];Object.assign(o,{status:proof.status,checkedAt:r.now(),...(proof.receipt?{blockNumber:proof.receipt.blockNumber,blockHash:proof.receipt.blockHash}:{})});
      if(op.kind!=='topup'){
        if(proof.status==='pending')b.maintenanceLock=id;else if(b.maintenanceLock===id)delete b.maintenanceLock;
        if(op.kind==='container'){
          for(const setup of Object.values(data.tapeSendOperations||{}).filter(x=>x.chainId===r.chainId&&same(x.account,op.account)&&same(x.quote.candidate.circuits,op.permit.circuits)&&String(x.tokenId)===String(op.permit.tokenId)))setup.recovered=proof.status==='confirmed';
          for(const imported of Object.values(data.tapeSendImports||{}).filter(x=>x.chainId===r.chainId&&same(x.account,op.account)&&same(x.circuits,op.permit.circuits)&&String(x.tokenId)===String(op.permit.tokenId)))imported.recovered=proof.status==='confirmed';
          if(proof.status==='confirmed'&&b.endpoint&&same(b.endpoint.circuits,op.permit.circuits)&&String(b.endpoint.tokenId)===String(op.permit.tokenId))delete b.endpoint;
        }
      }
      b.chatGasPriceCap=String(maintenanceRows(data,r.chainId,op.account).filter(x=>x.kind==='topup'&&x.status==='confirmed').reduce((v,x)=>{const p=BigInt(x.proposal.gasPrice)*2n;return p>v?p:v},BigInt(b.setupGrant?.maxGasPrice||'0')));
      return copy(o);
    });
  }
  async resume(wallet,id){const op=await this.sync(wallet,id),r=this.r;check(r.enabled&&op.rawTransaction,'先查询或提交原维护交易');if(['confirmed','failed'].includes(op.status))return op;await r.store.mutate(data=>{const o=data.chatMaintenance[id];check((o.resumes||0)<3,'恢复次数已达上限，请继续查询原交易');o.resumes=(o.resumes||0)+1});try{await r.broadcast(op.rawTransaction)}catch{}return this.sync(wallet,id)}
}
