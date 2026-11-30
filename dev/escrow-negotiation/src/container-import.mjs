import {MAINNET_TAPESEND,readConfirmedChatTransaction} from '../public/tapesend-mainnet-protocol.mjs';
import {importCall,verifyImport,transferABI} from '../public/container-import-protocol.mjs';
const check=(ok,message)=>{if(!ok)throw Error(message)};
const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
const copy=v=>JSON.parse(JSON.stringify(v,(_,x)=>typeof x==='bigint'?String(x):x));
const done=s=>['confirmed','failed'].includes(s);
export class ContainerImport {
  constructor(E,runtime){this.E=E;this.r=runtime;this.quotes=new Map()}
  operations(wallet){return Object.values(this.r.store.data.tapeSendImports||{}).filter(o=>o.chainId===this.r.chainId&&same(o.wallet,wallet)).sort((a,b)=>b.createdAt-a.createdAt)}
  async info(wallet,account){
    const r=this.r;check(this.E.isAddress(account)&&!same(wallet,account),'聊天账户身份无效');
    const b=r.binding(wallet);check(!b||same(b.account,account),'请解锁原聊天账户');
    const [a,z]=await Promise.all([r.catalog.discoverOwned(wallet),r.witnessCatalog.discoverOwned(wallet)]);
    const identity=v=>v.tokens.map(t=>t.circuits.toLowerCase()+':'+t.tokenId).sort().join('|');
    check(a.state===z.state&&identity(a)===identity(z),'主钱包容器归属未同步，请稍后核验');r.assertReaders();
    return {wallet,account,chainId:r.chainId,state:a.state,tokens:a.tokens,discoveryComplete:a.discoveryComplete,operations:copy(this.operations(wallet).slice(0,20)),checkedIds:a.checkedIds};
  }
  assertIdle(wallet,account){
    const r=this.r;check(r.enabled&&!r.binding(wallet)?.maintenanceLock,'主网迁移未开放或取回操作待确认');
    check(!this.operations(wallet).some(o=>!done(o.status)),'已有迁移等待确认，请先恢复原交易');
    check(!Object.values(r.store.data.tapeSendOperations||{}).some(o=>o.chainId===r.chainId&&same(o.account,account)&&(Object.values(o.transactions||{}).some(t=>!done(t.status))||o.funding&&!done(o.funding.status))),'开通或资金分配待确认，不能同时迁移');
  }
  async checkToken(wallet,circuits,tokenId){
    const r=this.r,E=this.E,c=MAINNET_TAPESEND[r.chainId];
    check(E.isAddress(circuits)&&/^\d{1,78}$/.test(String(tokenId))&&BigInt(tokenId)>0n&&BigInt(tokenId)<(1n<<256n),'容器编号无效');
    const snap=await r.catalog.snapshot(),second=await r.witnessCatalog.snapshot(snap.block);check(same(snap.blockHash,second.blockHash),'迁移预检区块不一致');
    const rows=await Promise.all([r.catalog,r.witnessCatalog].map(async cat=>{
      const [[registered],[owner],[view]]=await Promise.all([cat.call(c.factory,'factory','isCPU',[circuits],snap.block),cat.call(circuits,'circuit','ownerOf',[tokenId],snap.block),cat.call(c.hub,'hub','keyFor',[circuits,tokenId],snap.block)]);
      check(registered&&same(owner,wallet)&&same(view.current,wallet)&&E.keccak256(await cat.provider.getCode(circuits,snap.block))===c.circuitCodehash,'所选容器不是主钱包持有的兼容电路');return {container:view.container,opened:view.opened};
    }));check(same(rows[0].container,rows[1].container)&&rows[0].opened===rows[1].opened,'容器状态不一致');r.assertReaders();return {...snap,...rows[0]};
  }
  async quote(wallet,account,{circuits,tokenId}){
    const r=this.r,E=this.E;check(E.isAddress(account)&&!same(wallet,account),'聊天账户身份无效');const b=r.binding(wallet);check(!b||same(b.account,account),'请使用原聊天账户');
    const prior=this.operations(wallet).find(o=>!done(o.status));if(prior)return {prior:copy(prior)};
    this.assertIdle(wallet,account);const existing=await r.status(wallet,account);check(existing.state==='missing','聊天账户已有容器，请直接复用，不替换或再迁入');
    const token=await this.checkToken(wallet,circuits,tokenId);
    const counts=await Promise.all([r.primary,r.witness].flatMap(p=>['latest','pending'].map(t=>p.getTransactionCount(wallet,t))));check(counts.every(n=>n===counts[0]),'主钱包有未确认交易，请先查询原交易');
    const price=BigInt(await r.primary.send('eth_gasPrice',[]))*125n/100n;check(price>0n,'Gas 未核验');
    const value={wallet,chatAccount:account,chainId:r.chainId,circuits,tokenId:String(tokenId),nonce:counts[0],maxGasPrice:String(price),gasLimit:300000,expiresAt:Math.floor(r.now()/1000)+1800,salt:E.hexlify(crypto.getRandomValues(new Uint8Array(32)))};
    const draft=importCall(E,value),estimates=await Promise.all([r.primary,r.witness].map(p=>p.estimateGas(draft)));value.gasLimit=Number((estimates.reduce((a,b)=>a>b?a:b)*125n+99n)/100n);check(value.gasLimit<=300000&&value.gasLimit>=21000,'迁移 Gas 超出上限');
    const q={id:E.id('TapeFlow/container-import/'+crypto.randomUUID()),wallet,account,chainId:r.chainId,circuits,tokenId:String(tokenId),permit:value,proposal:importCall(E,value),...token,expiresAt:r.now()+60000,createdAt:r.now()};
    for(const [id,x] of this.quotes)if(x.expiresAt<r.now())this.quotes.delete(id);check(this.quotes.size<500,'迁移请求过多');r.assertReaders();this.quotes.set(q.id,copy(q));return copy(q);
  }
  async authorize(wallet,{quoteId,signature}){
    const r=this.r,q=this.quotes.get(quoteId);check(q&&same(q.wallet,wallet)&&q.expiresAt>r.now(),'迁移报价已过期，请重新核验');this.assertIdle(wallet,q.account);
    const id=verifyImport(this.E,q.permit,signature,{wallet,account:q.account,chainId:r.chainId,now:Math.floor(r.now()/1000)});await this.checkToken(wallet,q.circuits,q.tokenId);await this.checkNonce(wallet,q.proposal.nonce);
    return r.store.mutate(data=>{this.assertIdle(wallet,q.account);data.tapeSendImports??={};check(Object.keys(data.tapeSendImports).length<5000,'迁移记录已满');const op={...copy(q),id,signature,status:'authorized',hash:null};data.tapeSendImports[id]=op;return copy(op)});
  }
  operation(wallet,id){const op=this.r.store.data.tapeSendImports?.[id];check(op&&op.chainId===this.r.chainId&&same(op.wallet,wallet),'迁移记录不存在');return op}
  async checkNonce(wallet,nonce){const r=this.r,counts=await Promise.all([r.primary,r.witness].flatMap(p=>['latest','pending'].map(tag=>p.getTransactionCount(wallet,tag))));check(counts.every(n=>n===nonce),'迁移序号已变化或有未确认交易，请先查询原操作，不会替换其他交易');r.assertReaders()}
  async context(wallet,id){const op=this.operation(wallet,id);if(op.hash)return copy(op);check(this.r.enabled&&op.permit.expiresAt>Math.floor(this.r.now()/1000),'原迁移授权已过期，请恢复原交易哈希');await this.checkToken(wallet,op.circuits,op.tokenId);await this.checkNonce(wallet,op.proposal.nonce);return copy(op)}
  async attach(wallet,id,hash){
    const r=this.r,E=this.E,op=this.operation(wallet,id);check(E.isHexString(hash,32)&&(!op.hash||same(op.hash,hash)),'已有原交易，不能替换哈希或再转移');
    // A wallet can broadcast before this request arrives. Keep the submitted
    // hash durably even when RPC has not seen it yet; receipt verification is
    // separate. Malformed/mismatching transactions never produce ownership.
    const tx=await r.primary.getTransaction(hash);
    if(tx)check(Number(tx.chainId)===r.chainId&&same(tx.from,wallet)&&same(tx.to,op.proposal.to)&&tx.value===0n&&same(tx.data,op.proposal.data)&&tx.nonce===op.proposal.nonce&&tx.type===0&&tx.gasPrice>0n&&tx.gasPrice<=BigInt(op.permit.maxGasPrice)&&tx.gasLimit<=BigInt(op.proposal.gasLimit),'不是已确认的原容器迁移交易');
    if(!op.hash)await r.store.mutate(data=>{const current=data.tapeSendImports[id];check(!current.hash||same(current.hash,hash),'原迁移交易不能替换');current.hash=hash;current.status='pending'});
    return this.sync(wallet,id);
  }
  async sync(wallet,id){
    const r=this.r,E=this.E,op=this.operation(wallet,id);if(!op.hash)return copy(op);
    const result=await readConfirmedChatTransaction(E,{primary:r.primary,witness:r.witness,chainId:r.chainId,transactionHash:op.hash,expected:op.proposal,confirmations:r.confirmations});
    if(result.status==='pending'){if(op.status==='confirmed')await r.store.mutate(data=>{data.tapeSendImports[id].status='pending'});return copy(this.operation(wallet,id))}
    const tx=result.transaction;check(tx.type===0&&tx.nonce===op.proposal.nonce&&tx.gasLimit<=BigInt(op.proposal.gasLimit)&&tx.gasPrice>0n&&tx.gasPrice<=BigInt(op.permit.maxGasPrice),'迁移交易序号或 Gas 超出原确认');
    if(result.status==='confirmed'){
      const it=new E.Interface(transferABI),matches=result.receipt.logs.filter(l=>same(l.address,op.circuits)).flatMap(l=>{try{const e=it.parseLog(l);return e?.name==='Transfer'&&same(e.args.from,wallet)&&same(e.args.to,op.account)&&String(e.args.tokenId)===op.tokenId?[e]:[]}catch{return []}});check(matches.length===1,'未找到唯一的主钱包到聊天账户迁移回执');
      await this.checkToken(op.account,op.circuits,op.tokenId);
    }
    r.assertReaders();return r.store.mutate(data=>{const current=data.tapeSendImports[id];current.status=result.status;current.blockNumber=result.receipt.blockNumber;current.blockHash=result.receipt.blockHash;return copy(current)});
  }
}
