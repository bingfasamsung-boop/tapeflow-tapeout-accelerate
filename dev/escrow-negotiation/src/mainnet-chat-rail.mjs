import {MAINNET_TAPESEND,setupABI,readConfirmedChatTransaction,confirmTapeSendMessage} from '../public/tapesend-mainnet-protocol.mjs';
import {accountScopeTyped,accountMessageTyped} from '../public/chat-account-protocol.mjs';
import {assertSealedTapeSend} from '../public/chat-protocol.mjs';
import {parsePayload} from '../../../vendor/TapeKit/send/module/src/payload.js';
import {fingerprint} from '../../../vendor/TapeKit/send/module/src/keys.js';
import {chatAllocation,nonceReserved} from './chat-maintenance.mjs';
import {mainWalletPermissionTyped,mainWalletMessageTyped} from '../public/main-wallet-tapesend-protocol.mjs';
const check=(ok,message)=>{if(!ok)throw Error(message)};
const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
const participant=(o,w)=>[o.buyer,o.seller].some(a=>same(a,w));
const copy=v=>JSON.parse(JSON.stringify(v,(_,x)=>typeof x==='bigint'?String(x):x));

// Mainnet TapeSend only. Nothing is sent/signed by the server, and no fake
// standalone encrypted-chat contract is configured as a substitute.
export class MainnetChatRail {
  constructor(E,{runtimes,store,now=Date.now}){Object.assign(this,{E,runtimes,store,now});this.running=false;this.locks=new Map();this.cycleJob=null}
  runtime(chainId){const r=this.runtimes[chainId];check(r,'当前网络尚未配置 TapeSend 主网');return r}
  public(chainId){const r=this.runtimes[chainId],c=MAINNET_TAPESEND[chainId];return r?{mode:'mainnet-isolated',rpcChainId:chainId,hub:c.hub,contract:this.E.ZeroAddress,encryptedAvailable:false,tapeSendAvailable:r.enabled,userPaysGas:true,confirmations:r.confirmations,localOnly:false}:null}
  async endpoint(chainId,wallet){const r=this.runtime(chainId);if(r.mainWallet?.selected(wallet)){const s=await r.mainWallet.status(wallet);return s.ready?s.endpoint:null}const b=r.binding(wallet);if(!b?.endpoint||b.maintenanceLock)return null;const status=await r.status(wallet,b.account);return status.ready?status.endpoint:null}
  async context(o,w){
    const E=this.E,r=this.runtime(o.chainId),peer=same(w,o.buyer)?o.seller:o.buyer;check(o.joined&&participant(o,w)&&!same(peer,E.ZeroAddress),'请先绑定买卖双方');
    const [sender,recipient]=await Promise.all([this.endpoint(o.chainId,w),this.endpoint(o.chainId,peer)]);
    const livePrice=BigInt(await r.primary.send('eth_gasPrice',[]))*2n,b=r.binding(w),setupPrice=BigInt(b?.chatGasPriceCap||b?.setupGrant?.maxGasPrice||'0'),price=setupPrice>0n&&setupPrice<livePrice?setupPrice:livePrice,balance=b?await r.primary.getBalance(b.account):0n;
    const budget=chatAllocation(this.store.data,o.chainId,b),available=balance<budget?balance:budget;
    const tapeSend=sender&&recipient?{sender,recipient,senderPublicKey:sender.key,recipientPublicKey:recipient.key,senderKeyVersion:sender.keyVersion,recipientKeyVersion:recipient.keyVersion}:null;
    const mainWalletMode=Boolean(r.mainWallet?.selected(w));return {config:this.public(o.chainId),tapeSend,senderReady:Boolean(sender),recipientReady:Boolean(recipient),account:mainWalletMode?w:b?.account||null,mainWalletMode,permission:o.chatPermissions?.[w.toLowerCase()]||null,gas:{mode:mainWalletMode?'wallet-confirm-per-message':'isolated-automatic',maxGasPrice:String(price),maxGasUnits:600000,gasBudget:String(available),balanceWei:String(balance)}};
  }
  async authorize(o,w,p,signature){
    const E=this.E,r=this.runtime(o.chainId),ctx=await this.context(o,w),t=ctx.tapeSend,now=Math.floor(Date.now()/1000),peer=same(w,o.buyer)?o.seller:o.buyer;
    check(r.enabled&&t,'没有容器无法使用 TapeSend 消息；双方需先开通，普通消息仍可使用');
    if(p.sendMode===1){
      check(ctx.mainWalletMode&&p.orderKey===E.id(o.id)&&p.chainId===o.chainId&&same(p.wallet,w)&&same(p.peer,peer)&&E.isAddress(p.sessionKey)&&!same(p.sessionKey,E.ZeroAddress)&&same(p.circuits,t.sender.circuits)&&String(p.tokenId)===String(t.sender.tokenId)&&same(p.endpoint,t.recipient.endpoint),'主钱包消息授权不是当前订单、本人或对方容器');
      check(p.expiresAt>now&&p.expiresAt<=now+86400&&Number.isInteger(p.maxMessages)&&p.maxMessages>0&&p.maxMessages<=100&&E.isHexString(p.salt,32),'主钱包消息授权条数或期限无效');
      const typed=mainWalletPermissionTyped(p);check(same(E.verifyTypedData(typed.domain,typed.types,typed.value,signature),w),'本人未签署本订单主钱包消息用途');return {id:E.TypedDataEncoder.hash(typed.domain,typed.types,typed.value),value:copy(p),signature,used:0,revoked:false,time:this.now(),kind:'mainnet-main-wallet'};
    }
    check(!ctx.mainWalletMode,'主钱包模式不能使用独立账户 Gas 授权');
    check(p.orderKey===E.id(o.id)&&same(p.wallet,w)&&same(p.chatAccount,ctx.account)&&same(p.peer,peer)&&Number(p.chainId)===o.chainId&&same(p.encryptedChat,E.ZeroAddress)&&same(p.sendHub,MAINNET_TAPESEND[o.chainId].hub)&&same(p.circuits,t.sender.circuits)&&String(p.tokenId)===String(t.sender.tokenId)&&same(p.endpoint,t.recipient.endpoint),'聊天授权不是本订单或双方当前容器');
    check(Number(p.expiresAt)>now&&Number(p.expiresAt)<=now+86400&&Number.isInteger(p.maxMessages)&&p.maxMessages>0&&p.maxMessages<=100,'聊天条数或有效期无效');
    // A price drop during the wallet prompt must not invalidate the displayed,
    // bounded ceiling. Use the stable first-use cap and allocated balance.
    const setupCap=r.binding(w)?.chatGasPriceCap||r.binding(w)?.setupGrant?.maxGasPrice;
    check(setupCap&&BigInt(p.maxGasPrice)>0n&&BigInt(p.maxGasPrice)<=BigInt(setupCap)&&Number(p.maxGasUnits)>=100000&&Number(p.maxGasUnits)<=600000&&BigInt(p.gasBudget)>=BigInt(p.maxGasPrice)*BigInt(p.maxGasUnits)&&BigInt(p.gasBudget)<=BigInt(ctx.gas.gasBudget),'聊天 Gas 超出已分配余额，请明确补充聊天 Gas 后再授权');
    const typed=accountScopeTyped(p);check(same(E.verifyTypedData(typed.domain,typed.types,typed.value,signature),w),'聊天用途及 Gas 上限尚未由本人确认');
    return {id:E.TypedDataEncoder.hash(typed.domain,typed.types,typed.value),value:copy(p),signature,used:0,revoked:false,time:Date.now(),kind:'mainnet-isolated'};
  }
  validateRequest(o,w,m,b,ctx){
    const E=this.E,p=o.chatPermissions?.[w.toLowerCase()],t=ctx?.tapeSend,root=p?.kind==='mainnet-main-wallet';check(p&&(root||p.kind==='mainnet-isolated')&&!p.revoked&&p.value.expiresAt>Math.floor(Date.now()/1000)&&p.used<p.value.maxMessages,'本订单聊天授权已过期、撤销或用完');check(root===Boolean(ctx.mainWalletMode),'发送方式已变化，请重新核对授权');
    check(b.mode==='tapesend'&&t,'当前仅配置 TapeSend 主网通道；普通消息仍可使用');
    const bytes=assertSealedTapeSend(E,b.payload);check(b.tapeSend?.senderKeyVersion===t.senderKeyVersion&&b.tapeSend?.recipientKeyVersion===t.recipientKeyVersion&&same(p.value.circuits,t.sender.circuits)&&String(p.value.tokenId)===String(t.sender.tokenId)&&same(p.value.endpoint,t.recipient.endpoint),'TapeSend 公钥或容器变化，请重新核对授权');
    const parsed=parsePayload(bytes),actual=parsed.slots.map(v=>E.hexlify(v.fingerprint)).sort(),expected=[...new Set([t.senderPublicKey,t.recipientPublicKey].map(v=>E.hexlify(fingerprint(E.getBytes(v)))))].sort();check(JSON.stringify(actual)===JSON.stringify(expected),'TapeSend 只允许本订单双方的加密公钥');
    const value={messageKey:E.id(m.id),savedHash:E.keccak256(m.cipher),payloadHash:E.keccak256(b.payload),nonce:p.used,mode:2},typed=root?mainWalletMessageTyped(p.value,p.id,value):accountMessageTyped(p.value,p.id,value);
    check(same(E.verifyTypedData(typed.domain,typed.types,typed.value,b.signature),root?p.value.sessionKey:p.value.chatAccount),'聊天消息签名不匹配');
    return {mode:'tapesend',...(root?{kind:'root-transaction',source:'main-wallet-tapesend'}:{}),payload:b.payload,value,sessionSignature:b.signature,permission:structuredClone(p),tapeSend:copy(t),status:'queued',createdAt:Date.now(),attempts:0};
  }
  async messageContext(o,w,id){
    const r=this.runtime(o.chainId),m=o.messages.find(m=>m.id===id&&same(m.sender,w));check(m?.transport?.mode==='tapesend','链上消息不存在');
    const t=m.transport,p=o.chatPermissions?.[w.toLowerCase()];check(!p?.revoked&&p?.id===t.permission.id&&p.value.expiresAt>Math.floor(Date.now()/1000),'原聊天授权已撤销或过期，尚未广播的消息不能继续提交');
    if(t.kind==='root-transaction'&&t.rootIntent)return {prior:copy(t)};
    if(t.rawTransaction)return {prior:copy(t)};
    const ctx=await this.context(o,w),live=ctx.tapeSend;check(r.enabled&&live&&same(live.sender.endpoint,t.tapeSend.sender.endpoint)&&same(live.recipient.endpoint,t.tapeSend.recipient.endpoint)&&live.senderKeyVersion===t.tapeSend.senderKeyVersion&&live.recipientKeyVersion===t.tapeSend.recipientKeyVersion,'容器或公钥已变化，不能继续发送旧密文');
    const data=new this.E.Interface(setupABI.hub).encodeFunctionData('send',[live.sender.circuits,live.sender.tokenId,live.recipient.endpoint,t.value.messageKey,t.payload]);
    if(t.kind==='root-transaction'){
      check(ctx.mainWalletMode,'主钱包发送方式已变化，未请求钱包');const readers=[r.primary,r.witness],counts=await Promise.all(readers.flatMap(p=>['latest','pending'].map(tag=>p.getTransactionCount(w,tag))));check(counts.every(n=>n===counts[0]),'主钱包有未确认交易，请先查询原交易');
      const target=MAINNET_TAPESEND[o.chainId].hub,[prices,estimates]=await Promise.all([Promise.all(readers.map(p=>p.send('eth_gasPrice',[]))),Promise.all(readers.map(p=>p.estimateGas({from:w,to:target,data,value:0n})))]),price=prices.map(BigInt).reduce((a,b)=>a>b?a:b),units=(estimates.reduce((a,b)=>a>b?a:b)*125n+99n)/100n;
      check(price>0n&&price<=3000000000n&&units<=600000n,'消息 Gas 超过上限；请缩短正文或使用普通消息');r.assertReaders();return {kind:'root-transaction',proposal:{chainId:o.chainId,type:0,from:w,to:target,value:'0',data,nonce:counts[0],gasPrice:String(price),gasLimit:Number(units)},messageKey:t.value.messageKey};
    }
    const target=MAINNET_TAPESEND[o.chainId].hub,estimate=await r.primary.estimateGas({from:p.value.chatAccount,to:target,data,value:0n}),gasLimit=Number((estimate*125n+99n)/100n);check(gasLimit<=Number(p.value.maxGasUnits),'正文较长，Gas 超出本次授权上限；请缩短文字或使用普通消息');
    return {call:{target,value:'0',data},nonce:await r.primary.getTransactionCount(p.value.chatAccount,'pending'),gasPrice:String(BigInt(await r.primary.send('eth_gasPrice',[]))),gasLimit,messageKey:t.value.messageKey,scope:p.value,ownerSignature:p.signature};
  }
  async submit(o,w,id,rawTransaction){
    const lock=o.id+':'+id;if(this.locks.has(lock))return this.locks.get(lock);const job=this._submit(o,w,id,rawTransaction);this.locks.set(lock,job);try{return await job}finally{this.locks.delete(lock)}
  }
  async _submit(o,w,id,rawTransaction){
    const E=this.E,r=this.runtime(o.chainId);check(r.enabled&&typeof r.broadcast==='function','TapeSend 主网发送未开放');const c=await this.messageContext(o,w,id);
    check(typeof rawTransaction==='string'&&rawTransaction.length<40000,'消息交易格式无效');const tx=E.Transaction.from(rawTransaction);
    if(c.prior){check(same(c.prior.rawTransaction,rawTransaction)&&same(c.prior.transactionHash,tx.hash),'消息已有交易，不能换序号重复发送');return c.prior}
    check(tx.isSigned()&&same(tx.from,c.scope.chatAccount)&&Number(tx.chainId)===o.chainId&&same(tx.to,c.call.target)&&tx.value===0n&&same(tx.data,c.call.data)&&tx.nonce===c.nonce&&tx.type===0,'消息交易不属于本订单授权');
    check(tx.gasPrice>0n&&tx.gasPrice<=BigInt(c.scope.maxGasPrice)&&tx.gasLimit>=21000n&&tx.gasLimit<=BigInt(c.scope.maxGasUnits),'消息 Gas 超出本人确认上限');
    await Promise.all([r.primary,r.witness].map(async p=>{check(Number(BigInt(await p.send('eth_chainId',[])))===o.chainId,'消息节点网络不匹配');await p.send('eth_call',[{from:tx.from,to:tx.to,value:'0x0',data:tx.data,gas:E.toQuantity(tx.gasLimit)},'latest'])}));
    const cap=tx.gasLimit*tx.gasPrice;
    await this.store.mutate(data=>{
    const current=data.orders[o.id],m=current.messages.find(m=>m.id===id),p=current.chatPermissions[w.toLowerCase()];check(!r.binding?.(w)?.maintenanceLock&&!p.revoked&&p.id===m.transport.permission.id&&p.value.expiresAt>Math.floor(this.now()/1000)&&!m.transport.rawTransaction,'聊天权限或发送记录已变化');
      const all=Object.values(data.orders).filter(x=>x.chainId===o.chainId).flatMap(x=>x.messages).filter(m=>m.transport?.rawTransaction);
      check(!nonceReserved(data,o.chainId,tx.from,tx.nonce),'聊天交易序号已使用，请先恢复原交易');
      const reserved=all.filter(m=>m.transport.permission.id===p.id).reduce((sum,m)=>sum+BigInt(m.transport.maxCost),0n);check(reserved+cap<=BigInt(p.value.gasBudget),'本订单聊天 Gas 预算已用完，不会自动追加资金');
      Object.assign(m.transport,{rawTransaction,transactionHash:tx.hash,nonce:tx.nonce,maxCost:String(cap),status:'pending'});
    });
    try{const hash=await r.broadcast(rawTransaction);check(same(typeof hash==='string'?hash:hash.hash,tx.hash),'发送返回哈希不一致')}catch{await this.store.mutate(data=>{data.orders[o.id].messages.find(m=>m.id===id).transport.error='交易提交结果尚未确认，请查询原交易；不会重复扣 Gas'})}
    return copy(this.store.data.orders[o.id].messages.find(m=>m.id===id).transport);
  }
  async reconcile(o,m){
    const t=m.transport;if(!t?.rawTransaction)return null;const E=this.E,r=this.runtime(o.chainId),tx=E.Transaction.from(t.rawTransaction),result=await readConfirmedChatTransaction(E,{primary:r.primary,witness:r.witness,chainId:o.chainId,transactionHash:tx.hash,expected:{from:tx.from,to:tx.to,value:tx.value,data:tx.data},confirmations:r.confirmations});
    if(result.status==='pending')return {status:'pending'};if(result.status==='failed')return {status:'failed',error:'链上交易执行失败，Gas 已由聊天账户支付；请核对原交易'};
    confirmTapeSendMessage(E,{...result,hub:MAINNET_TAPESEND[o.chainId].hub,sender:t.tapeSend.sender.container,recipient:t.tapeSend.recipient.endpoint,reference:t.value.messageKey,payload:t.payload});return {status:'confirmed',transactionHash:tx.hash,blockNumber:result.receipt.blockNumber,blockHash:result.receipt.blockHash,error:null};
  }
  message(o,w,id){const m=o.messages.find(m=>m.id===id&&same(m.sender,w));check(m?.transport?.mode==='tapesend','链上消息不存在或不属于当前钱包');return m}
  async syncMessage(o,w,id){
    const m=this.message(o,w,id);if(!m.transport.rawTransaction)return copy(m.transport);
    let proof;try{proof=await this.reconcile(o,m)}catch{proof={status:'pending',error:'链上回执仍在核验，普通消息不受影响'}}
    return this.store.mutate(data=>{
      const t=data.orders[o.id].messages.find(x=>x.id===id).transport,stable=proof.status==='confirmed'&&t.status==='confirmed'&&same(proof.blockHash,t.blockHash),interval=proof.status==='confirmed'?(stable?Math.min((t.verificationIntervalMs||60000)*2,600000):60000):10000;
      Object.assign(t,proof,{checkedAt:this.now(),verificationIntervalMs:interval,nextVerificationAt:this.now()+interval});return copy(t);
    });
  }
  async resume(o,w,id){
    const lock=o.id+':'+id;if(this.locks.has(lock))return this.locks.get(lock);
    const job=this._resume(o,w,id);this.locks.set(lock,job);try{return await job}finally{this.locks.delete(lock)}
  }
  async _resume(o,w,id){
    const r=this.runtime(o.chainId);check(r.enabled&&typeof r.broadcast==='function','TapeSend 主网发送未开放');
    const current=await this.syncMessage(o,w,id);check(current.rawTransaction,'消息尚未签名，请先继续上链');if(['confirmed','failed'].includes(current.status))return current;
    const latest=this.store.data.orders[o.id],p=latest.chatPermissions?.[w.toLowerCase()];
    check(p&&!p.revoked&&p.id===current.permission.id&&p.value.expiresAt>Math.floor(this.now()/1000),'聊天授权已撤销或过期，只能查询原交易，不会恢复广播');
    await this.store.mutate(data=>{const t=data.orders[o.id].messages.find(m=>m.id===id).transport;check((t.resumes||0)<3,'恢复次数已达上限，请查询原交易，不会新建消息交易');t.resumes=(t.resumes||0)+1});
    // Recovery uses the original signed bytes and nonce. Never re-sign, raise
    // a fee, allocate new Gas, or replace an uncertain submitted transaction.
    try{const result=await r.broadcast(current.rawTransaction);check(same(typeof result==='string'?result:result.hash,current.transactionHash),'恢复返回哈希不一致')}catch{}
    return this.syncMessage(this.store.data.orders[o.id],w,id);
  }
  cycle(){
    if(this.cycleJob)return this.cycleJob;
    this.running=true;this.cycleJob=Promise.resolve().then(async()=>{for(const o of Object.values(this.store.data.orders))for(const m of o.messages){
      if(!this.runtimes[o.chainId]||!m.transport?.rawTransaction||!['pending','confirmed','failed'].includes(m.transport.status)||(m.transport.nextVerificationAt||0)>this.now())continue;
      // Recheck canonicality, with bounded backoff for stable receipts rather
      // than querying every historic confirmed message every ten seconds.
      await this.syncMessage(o,m.sender,m.id);
    }}).finally(()=>{this.running=false;this.cycleJob=null});return this.cycleJob;
  }
  async revokeDemo(){return null}
}
