import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {keyDerivationText,deriveKeyPair} from '../../../vendor/TapeKit/send/module/src/keys.js';
const base=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),require=createRequire(import.meta.url),E=require(path.resolve(base,'../../contracts/node_modules/ethers'));
const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
const check=(ok,message)=>{if(!ok)throw new Error(message)};
const artifact=async name=>JSON.parse(await fs.readFile(path.resolve(base,'../../contracts/artifacts',name),'utf8'));

// All marketplace entries must be read successfully. Missing RPC results do NOT
// mean no stock, and an incomplete scan must never be advertised as the cheapest.
export function cheapestAvailable(rows) {
  check(rows.every(r=>r.checked),'容器挂单未完整核验，不能确定最低价，请重试');
  return rows.filter(r=>r.valid&&r.compatible).sort((a,b)=>{
    const aa=BigInt(a.priceWei)+BigInt(a.openWei),bb=BigInt(b.priceWei)+BigInt(b.openWei);
    return aa===bb?Number(BigInt(a.listingId)-BigInt(b.listingId)):aa<bb?-1:1;
  })[0]||null;
}

export class TapeSendSetup {
  static async open({rail,directory,wallets}) {
    if(!rail)return null;
    const setup=new TapeSendSetup(rail,directory,wallets),file=path.join(directory,'tapesend-setup.json');
    try{setup.config=JSON.parse(await fs.readFile(file,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e;setup.config={}}
    const ca=await artifact('src/NegotiationTapeSendSetupLocal.sol/NegotiationSetupCircuit.json'),ea=await artifact('src/NegotiationTapeSendSetupLocal.sol/NegotiationSetupEnvironment.json'),ma=await artifact('src/NegotiationTapeSendSetupLocal.sol/NegotiationSetupMarket.json'),pa=await artifact('tapekit-send-local/src/DeWebProxy.sol/DeWebProxy.json');
    setup.artifacts={circuit:ca,environment:ea,market:ma};
    for(const logical of [56,196]){
      await rail.checked(logical);const p=rail.chain.provider(logical),deployer=await p.getSigner(0);
      if(!setup.config[logical]){
        const deploy=async(a,args=[])=>{const ct=await new E.ContractFactory(a.abi,a.bytecode,deployer).deploy(...args);await ct.waitForDeployment();return ct};
        const circuit=await deploy(ca),circuits=await circuit.getAddress(),env=await deploy(ea,[circuits]),environment=await env.getAddress(),market=await deploy(ma);
        const implementation=await deploy(rail.hubArtifact,[31337,environment,environment,environment,environment,environment,circuits,E.keccak256(await p.getCode(circuits))]);
        const proxy=await deploy(pa,[await implementation.getAddress(),implementation.interface.encodeFunctionData('initialize',[await deployer.getAddress()])]);
        const hub=new E.Contract(await proxy.getAddress(),rail.hubArtifact.abi,deployer);await(await hub.seal()).wait();
        const seller=await deployer.getAddress();
        for(let id=1;id<=3;id++){await(await circuit.mint(seller)).wait();if(id===2)await(await env.open(circuits,id,{value:await env.FEE()})).wait();await(await circuit.approve(await market.getAddress(),id)).wait();await(await market.list(circuits,id,E.parseEther(id===1?'0.001':id===2?'0.005':'0.0001'))).wait()}
        await(await market.delist(3)).wait();
        const receipt=await market.deploymentTransaction().wait(),addresses={circuits,environment,market:await market.getAddress(),hub:await hub.getAddress(),implementation:await implementation.getAddress()};
        setup.config[logical]={...addresses,codeHashes:Object.fromEntries(await Promise.all(Object.entries(addresses).map(async([k,v])=>[k,E.keccak256(await p.getCode(v))]))),deploymentBlock:receipt.blockNumber,endpoints:{}};
        await setup.save();
      }
      await setup.checked(logical);
      // Only newly generated demo identities receive synthetic test gas. This
      // never reads a real key or funds a real network/account.
      for(const w of wallets.slice(4))if(await p.getBalance(w.address)<E.parseEther('1'))await p.send('hardhat_setBalance',[w.address,E.toBeHex(E.parseEther('100'))]);
    }
    rail.setup=setup;return setup;
  }
  constructor(rail,directory,wallets){this.rail=rail;this.directory=directory;this.wallets=wallets;this.quotes=new Map();this.locks=new Set();this.saveQueue=Promise.resolve()}
  save(){const result=this.saveQueue.then(async()=>{const file=path.join(this.directory,'tapesend-setup.json'),pending=file+'.pending';await fs.writeFile(pending,JSON.stringify(this.config,null,2));await fs.rename(pending,file)});this.saveQueue=result.catch(()=>{});return result}
  async checkPrevious(logical,wallet){const c=this.config[logical],op=c.operations?.[wallet.toLowerCase()];if(!op||!['broadcasting','pending','unknown'].includes(op.status))return;check(!this.locks.has(logical+':'+wallet.toLowerCase()),'容器正在开通，请勿重复购买');check(op.transactions.some(t=>t.step===op.step),'上次交易提交结果未确定，请核验后再继续；不会自动重买');const p=this.rail.chain.provider(logical);for(const tx of op.transactions){const receipt=await p.getTransactionReceipt(tx.hash);check(receipt,'上次开通交易仍待确认，不会再次购买');tx.status=receipt.status===1?'confirmed':'failed'}op.status='interrupted';await this.save()}
  public(){return {enabled:true,mode:'local',rpcChainId:31337,localOnly:true,realPurchasesEnabled:false,pricing:'有效兼容挂单的购买价 + 开通费（Gas 单列）'}}
  async checked(logical){await this.rail.checked(logical);const c=this.config[logical],p=this.rail.chain.provider(logical);check(c,'当前网络未配置容器开通');for(const [k,hash] of Object.entries(c.codeHashes))check(E.keccak256(await p.getCode(c[k]))===hash,'容器开通合约不匹配');const hub=new E.Contract(c.hub,this.rail.hubArtifact.abi,p),slot=await p.getStorage(c.hub,'0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc');check(same('0x'+slot.slice(-40),c.implementation)&&await hub.isSealed(),'TapeSend 容器中枢不匹配');return c}
  async endpoint(logical,wallet){const c=await this.checked(logical),p=this.rail.chain.provider(logical),circuit=new E.Contract(c.circuits,this.artifacts.circuit.abi,p),hub=new E.Contract(c.hub,this.rail.hubArtifact.abi,p),preferred=c.endpoints[wallet.toLowerCase()];
    const ids=await circuit.tokensOf(wallet);for(const id of [...new Set([...(preferred?[preferred.tokenId]:[]),...ids.map(String)])]){const v=await hub.keyFor(c.circuits,id);if(v.opened&&v.usable&&same(v.current,wallet))return {circuits:c.circuits,tokenId:String(id),container:v.container,endpoint:v.endpoint,hub:c.hub}}return null;
  }
  async quote(logical,wallet){for(const [id,q]of this.quotes)if(q.expiresAt<Date.now())this.quotes.delete(id);check(this.quotes.size<1000,'开通请求过多，请稍后再试');const c=await this.checked(logical);await this.checkPrevious(logical,wallet);const p=this.rail.chain.provider(logical),block=await p.getBlockNumber(),opts={blockTag:block},env=new E.Contract(c.environment,this.artifacts.environment.abi,p),market=new E.Contract(c.market,this.artifacts.market.abi,p),circuit=new E.Contract(c.circuits,this.artifacts.circuit.abi,p),hub=new E.Contract(c.hub,this.rail.hubArtifact.abi,p);let existing=await this.rail.endpoint(logical,wallet),candidate,kind;
    const legacy=this.rail.config[logical],known=legacy.endpoints[wallet.toLowerCase()],legacyKey=known?await new E.Contract(legacy.hub,this.rail.hubArtifact.abi,p).keyFor(known.circuits,known.tokenId,opts):null;
    if(existing){kind='ready';candidate={...existing,priceWei:'0',openWei:'0'}}
    else if(legacyKey?.opened&&same(legacyKey.current,wallet)){kind='key';candidate={...known,hub:legacy.hub,priceWei:'0',openWei:'0'}}
    else{const ids=await circuit.tokensOf(wallet,opts);if(ids.length){const candidates=await Promise.all(ids.map(async id=>{const v=await hub.keyFor(c.circuits,id,opts);return {circuits:c.circuits,tokenId:String(id),container:v.container,endpoint:v.endpoint,hub:c.hub,priceWei:'0',openWei:v.opened?'0':String(await env.FEE(opts))}}));candidate=candidates.sort((a,b)=>BigInt(a.openWei)<BigInt(b.openWei)?-1:1)[0];kind=BigInt(candidate.openWei)?'open':'key'}
      else{const end=Number(await market.nextListingId(opts));check(Number.isSafeInteger(end)&&end<=5001,'挂单数量超过本地扫描上限，拒绝使用不完整报价');const rows=[];for(let id=1;id<end;id++){const l=await market.listingView(id,opts),compatible=same(l.circuits,c.circuits)&&!same(l.seller,wallet);let v;if(compatible)v=await hub.keyFor(l.circuits,l.tokenId,opts);rows.push({checked:true,listingId:String(id),seller:l.seller,circuits:l.circuits,tokenId:String(l.tokenId),priceWei:String(l.price),openWei:v?.opened?'0':String(await env.FEE(opts)),valid:l.valid&&(!v||same(v.current,l.seller)),compatible,container:v?.container,endpoint:v?.endpoint,hub:c.hub})}candidate=cheapestAvailable(rows);check(candidate,'当前没有可购买的兼容容器，不会买入无效挂单或仿冒容器');kind='buy';await market.buy.staticCall(candidate.listingId,candidate.priceWei,{from:wallet,value:candidate.priceWei})}}
    const fd=await p.getFeeData(),gasPrice=fd.gasPrice||0n,gasUnits=kind==='ready'?0n:kind==='buy'?BigInt(candidate.openWei)>0n?420000n:300000n:BigInt(candidate.openWei)>0n?240000n:140000n,gasBudget=gasPrice*gasUnits*2n;
    const q={id:crypto.randomUUID(),wallet,chainId:logical,rpcChainId:31337,kind,candidate,quotedBlock:block,expiresAt:Date.now()+60000,purchaseWei:candidate.priceWei,openWei:candidate.openWei,gasBudgetWei:String(gasBudget),gasPriceCapWei:String(gasPrice*2n),maxTotalWei:String(BigInt(candidate.priceWei)+BigInt(candidate.openWei)+gasBudget),platformFeeWei:'0',balanceWei:String(await p.getBalance(wallet)),...this.public()};this.quotes.set(q.id,q);return q;
  }
  async execute(logical,wallet,quoteId){const q=this.quotes.get(quoteId);check(q&&q.chainId===logical&&same(q.wallet,wallet),'开通报价不存在或不属于当前钱包');check(Date.now()<q.expiresAt,'报价已过期，请重新核对最低价');const lock=logical+':'+wallet.toLowerCase();check(!this.locks.has(lock),'容器正在开通，请勿重复点击');check(!q.started,'此报价已提交，请重新检测开通状态');const w=this.wallets.find(v=>same(v.address,wallet));check(w,'当前只开放演示钱包的本机购买；真实钱包主网购买尚未启用，不会扣款');
    await this.checkPrevious(logical,wallet);check(!this.locks.has(lock)&&!q.started,'容器正在开通或报价已提交，请勿重复点击');this.locks.add(lock);q.started=true;const txs=[];let operation;
    try{const c=await this.checked(logical),p=this.rail.chain.provider(logical),signer=w.connect(p),env=new E.Contract(c.environment,this.artifacts.environment.abi,signer),market=new E.Contract(c.market,this.artifacts.market.abi,signer),hub=new E.Contract(q.candidate.hub,this.rail.hubArtifact.abi,signer),fresh=await this.rail.endpoint(logical,wallet);if(fresh)return {ready:true,endpoint:fresh,transactions:[],reused:true,...this.public()};check(q.kind!=='ready','原容器已不可用，请重新检测；未发送购买交易');
      check(await p.getBalance(wallet)>=BigInt(q.maxTotalWei),'余额不足：需要购买价、开通费及 Gas 预算；未发送购买交易');const fee=await p.getFeeData();check((fee.gasPrice||0n)<=BigInt(q.gasPriceCapWei),'Gas 价格超出已确认预算，请重新报价');const send=async(label,fn)=>{operation??={quoteId:q.id,candidate:q.candidate,transactions:txs};c.operations??={};c.operations[wallet.toLowerCase()]=operation;operation.status='broadcasting';operation.step=label;await this.save();const tx=await fn();txs.push({step:label,hash:tx.hash,status:'pending'});operation.status='pending';await this.save();const receipt=await tx.wait();check(receipt?.status===1,'交易未确认成功，停止后续开通');txs.at(-1).status='confirmed';operation.status='between-steps';await this.save()};const a=q.candidate;
      if(q.kind==='buy'){const current=await this.quote(logical,wallet);check(current.kind==='buy'&&current.candidate.listingId===a.listingId&&current.purchaseWei===q.purchaseWei&&current.openWei===q.openWei,'最低价挂单或费用已变化，请重新核对；不会自动换单或加价');await market.buy.staticCall(a.listingId,a.priceWei,{value:a.priceWei});await send('购买容器',()=>market.buy(a.listingId,a.priceWei,{value:a.priceWei,gasLimit:160000,gasPrice:BigInt(q.gasPriceCapWei)}))}
      let v=await hub.keyFor(a.circuits,a.tokenId);check(same(v.current,wallet),'购买回执未确认容器归属，停止后续开通');
      if(!v.opened){check(String(await env.FEE())===q.openWei,'开通费变化，容器已归你所有；请重新报价继续开通');await send('开通容器',()=>env.open(a.circuits,a.tokenId,{value:q.openWei,gasLimit:100000,gasPrice:BigInt(q.gasPriceCapWei)}))}
      v=await hub.keyFor(a.circuits,a.tokenId);if(!v.usable){const params={tokenId:a.tokenId,cpuIndex:0,container:v.container,holder:wallet,hub:a.hub,chainId:31337,keyIndex:0},signature=await w.signMessage(keyDerivationText(params)),keys=deriveKeyPair({...params,signature});await send('启用加密信箱',()=>hub.publishKey(a.circuits,a.tokenId,1,0,E.hexlify(keys.publicKey),7,{gasLimit:140000,gasPrice:BigInt(q.gasPriceCapWei)}))}
      v=await hub.keyFor(a.circuits,a.tokenId);check(v.opened&&v.usable&&same(v.current,wallet),'链上开通或加密身份未验证，不能显示已开通');const endpoint={circuits:a.circuits,tokenId:a.tokenId,container:v.container,endpoint:v.endpoint,hub:a.hub};if(a.hub===c.hub)c.endpoints[wallet.toLowerCase()]=endpoint;if(operation)operation.status='confirmed';await this.save();return {ready:true,endpoint,transactions:txs,reused:q.kind!=='buy',...this.public()};
    }catch(e){if(operation){operation.status=['broadcasting','pending'].includes(operation.status)&&!e.receipt&&!['CALL_EXCEPTION','INSUFFICIENT_FUNDS','ACTION_REJECTED'].includes(e.code)?'unknown':'failed';operation.error=e.message;await this.save()}e.setupTransactions=txs;throw e}finally{this.locks.delete(lock)}
  }
}
