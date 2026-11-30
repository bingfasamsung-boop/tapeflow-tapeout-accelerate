// Shared read-only mainnet catalog and transaction proposals. This module has no
// private keys, signer, sendTransaction or broadcastTransaction operation.
// Purchasing is a separate explicit user-approved flow, NOT chat permission.
const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
const check=(ok,message)=>{if(!ok)throw Error(message)};
const SLOT='0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const HUB='0xe61a9c7213a6aa616c246a2b569e555b417b25ee';
const MULTI='0xca11bde05977b3631167028862be2a173976ca11';
const MULTI_HASH='0xd5c15df687b16f2ff992fc8d767b4216323184a2bbc6ee2f9c398c318e770891';
export const MAINNET_TAPESEND=Object.freeze({
  56:Object.freeze({chainId:56,symbol:'BNB',hub:HUB,multicall:MULTI,multicallCodehash:MULTI_HASH,
    implementation:'0x80afe7b77f2dfd08e9feab7675780bac34a7ee85',
    factory:'0x68224f668083c29e9800be2a646d42d18cedf7e2',
    factoryImplementation:'0xa68ccf4931d98ad0a4be15ee40542edc0dec6422',
    circuitBeacon:'0xf8d6d8eb894d6971c8976ad8b4971cbefe028156',circuitImplementation:'0x8e1d125def6d3826c278299273a0760d47626068',
    circuitCodehash:'0xd8c4b0216e0aadd615fbd134465b6af060a11769edc7c844d8f14d1b8a783992',
    opener:'0x021745de2f42a7839d96f2d3634d0294487d81f1',
    market:'0x6feebbebc07bcb90bd1ac8b0cf9baa4f0ff2b46f',
    marketImplementation:'0x725771c38361abef7b844729b978c775f7a83dfb',
    marketImplementationCodehash:'0xf248d94cd28f12edc19c9b15e8f1214d20e08059abf86a9ca8db2149f884382f',
    marketCodehash:'0xed6b710a769987f50494d713f278817992e3266e45898a990be878efc2fcbbce'}),
  196:Object.freeze({chainId:196,symbol:'OKB',hub:HUB,multicall:MULTI,multicallCodehash:MULTI_HASH,
    implementation:'0xdcc57797089ebd9f26e686379a4323f353a3f9c6',
    factory:'0x1f09daefa827f02cbb40967cc91b259763760761',
    factoryImplementation:'0x74956236ab64ed143933040b4137e8a352e4d17b',
    circuitBeacon:'0xf70d1ed4f62cf3780157b0b421b7e2f45bd0991c',circuitImplementation:'0x977f217887e085d298cb3819cdad5a0ee35f29b2',
    circuitCodehash:'0x57aa306fd0be97087da3534e03398f5ff4efd533b5be4e45a405ce86fa6717d5',
    opener:'0x536add8f30f03b69f6fbf29d425a816a0dc50106',market:null})
});
export const setupABI={
  hub:['function factory() view returns(address)','function circuitBeacon() view returns(address)',
    'function circuitImplementation() view returns(address)','function circuitCodehash() view returns(bytes32)',
    'function isSealed() view returns(bool)',
    'function keyFor(address,uint256) view returns(tuple(address container,bytes32 endpoint,bool opened,address current,uint8 suite,uint16 keyIndex,bytes32 key,bool usable,uint32 version,uint64 chains))',
    'function publishKey(address,uint256,uint8,uint16,bytes32,uint64)',
    'function send(address,uint256,bytes32,bytes32,bytes)',
    'event Sent(bytes32 indexed to,address indexed from,bytes32 indexed ref,uint256 inboxIndex,uint256 outboxIndex,bytes payload)'],
  factory:['function cpuCount() view returns(uint256)','function cpuAt(uint256) view returns(address)',
    'function isCPU(address) view returns(bool)','function isSealed() view returns(bool)'],
  circuit:['function balanceOf(address) view returns(uint256)','function ownerOf(uint256) view returns(address)',
    'function factory() view returns(address)','function transistors() view returns(address)',
    'function nextId() view returns(uint256)','function TAPEOUT_FEE() view returns(uint256)',
    'function tapeout(bytes,uint32,uint32) payable returns(uint256)',
    'event TapedOut(uint256 indexed circuitId,address indexed author,uint32 gateCount,uint32 nState)',
    'event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)'],
  resource:['function mintPrice() view returns(uint256)','function protocolFee() view returns(uint256)',
    'function supplyCap() view returns(uint256)','function minted() view returns(uint256)',
    'function circuits() view returns(address)','function balanceOf(address,uint256) view returns(uint256)',
    'function mint(uint256,uint256) payable'],
  opener:['function FEE() view returns(uint256)','function open(address,uint256) payable returns(address)'],
  market:['function nextListingId() view returns(uint256)',
    'function factory() view returns(address)','function isSealed() view returns(bool)',
    'function listingView(uint256) view returns(address seller,address circuits,uint256 tokenId,uint96 price,uint16 feeBps,bool valid)',
    'function buy(uint256,uint96) payable',
    'event Sold(uint256 indexed id,address indexed buyer,address indexed circuits,uint256 tokenId,uint256 paidToSeller,uint256 fee)'],
  multi:['function aggregate3(tuple(address target,bool allowFailure,bytes callData)[] calls) payable returns(tuple(bool success,bytes returnData)[])']
};
// Estimates are separate from caps and receipt costs. Remaining steps depend
// on a not-yet-minted NFT, so an exact multi-step mainnet estimate cannot be
// obtained from a single eth_estimateGas call before acquisition.
export function setupGasEstimate(q){const a=q.candidate;return q.kind==='create'?(a.needMint?160000n:0n)+500000n+250000n+160000n:q.kind==='buy'?220000n+(a.opened?0n:250000n)+160000n:q.kind==='open'?410000n:q.kind==='key'?160000n:0n}
export function selectLowestSetupCost(quotes,gasPriceWei){
  check(BigInt(gasPriceWei)>=0n&&quotes.length,'没有已核验的可用获取路径');
  return quotes.map(q=>({...q,estimatedGasUnits:String(setupGasEstimate(q)),estimatedGasWei:String(setupGasEstimate(q)*BigInt(gasPriceWei)),estimatedTotalWei:String(BigInt(q.purchaseWei)+BigInt(q.openWei)+setupGasEstimate(q)*BigInt(gasPriceWei))})).sort((a,b)=>BigInt(a.estimatedTotalWei)===BigInt(b.estimatedTotalWei)?0:BigInt(a.estimatedTotalWei)<BigInt(b.estimatedTotalWei)?-1:1);
}
export function selectVerifiedOffer(rows,{expectedCount,gasPriceWei=0n}){
  check(Number.isSafeInteger(expectedCount)&&expectedCount>=0&&rows.length===expectedCount,'市场扫描不完整，不能确定最低可用价格');
  const ids=new Set();for(const row of rows){
    check(row.checked===true&&/^\d+$/.test(String(row.listingId))&&!ids.has(String(row.listingId)),'挂单尚未核验或重复');ids.add(String(row.listingId));
    // Include invalid/deleted IDs as checked rows; do not silently discard RPC errors.
    if(row.compatible&&row.valid)check(BigInt(row.priceWei)>=0n&&BigInt(row.openWei)>=0n,'费用无效');
  }
  for(let id=1;id<=expectedCount;id++)check(ids.has(String(id)),'挂单编号范围不完整');
  return rows.filter(r=>r.valid&&r.compatible).sort((a,b)=>{
    const cost=r=>BigInt(r.priceWei)+BigInt(r.openWei)+setupGasEstimate({kind:'buy',candidate:r})*BigInt(gasPriceWei),x=cost(a),y=cost(b);
    return x===y?(BigInt(a.listingId)<BigInt(b.listingId)?-1:1):x<y?-1:1;
  })[0]||null;
}
export function classifyOwnedContainers({complete,balance,checkedTokens,holder}){
  check(complete===true,'容器归属尚未完整查询，不能提示没有容器');
  const count=BigInt(balance),ids=new Set();
  for(const token of checkedTokens){const id=token.circuits.toLowerCase()+':'+token.tokenId;check(!ids.has(id),'容器记录重复');ids.add(id);check(same(token.current,holder),'容器已不属于当前聊天账户')}
  check(BigInt(checkedTokens.length)<=count,'容器余额与记录不一致');
  const ready=checkedTokens.find(t=>t.opened&&t.usable);
  if(ready)return {state:'ready',ready:true,endpoint:ready};
  if(count===0n)return {state:'missing',ready:false,message:'没有可用容器，无法使用 TapeSend 消息；普通消息仍可发送。'};
  if(count!==BigInt(checkedTokens.length))return {state:'owned-unresolved',ready:false,message:'已持有容器，正在核对具体编号；不会重复购买。'};
  return {state:'needs-activation',ready:false,endpoint:checkedTokens[0],message:'已持有容器，完成开通后即可使用 TapeSend，无需再购买。'};
}
// Minimal genuine gate: one NAND of constant 0 with constant 0, producing 1.
// This consumes exactly one NAND resource, not a new processor deployment.
export const MINIMAL_CIRCUIT=Object.freeze({netlist:'0x00000000000000',nIn:0,nOut:1,nand:1});
export function selectVerifiedCreation(rows,{expectedCount,gasPriceWei=0n}){
  check(Number.isSafeInteger(expectedCount)&&expectedCount>0&&rows.length===expectedCount,'处理器资源价格未完整核验');
  const indexes=new Set();for(const row of rows){check(row.checked===true&&Number.isSafeInteger(row.cpuIndex)&&row.cpuIndex>=0&&row.cpuIndex<expectedCount&&!indexes.has(row.cpuIndex),'处理器报价不完整或重复');indexes.add(row.cpuIndex);if(row.valid)for(const name of ['mintWei','tapeoutWei','openWei'])check(BigInt(row[name])>=0n,'资源费用无效')}
  return rows.filter(r=>r.valid).sort((a,b)=>{
    const cost=r=>BigInt(r.mintWei)+BigInt(r.tapeoutWei)+BigInt(r.openWei)+setupGasEstimate({kind:'create',candidate:r})*BigInt(gasPriceWei),x=cost(a),y=cost(b);
    return x===y?a.cpuIndex-b.cpuIndex:x<y?-1:1;
  })[0]||null;
}
export function buildCircuitAcquisitionPlan(E,q,{now=Date.now()}={}){
  const c=MAINNET_TAPESEND[q.chainId],a=q.candidate;
  check(c&&q.checked===true&&q.kind==='create'&&q.rpcChainId===q.chainId&&q.expiresAt>now,'电路获取报价无效或已过期');
  check(E.isAddress(q.holder)&&E.isAddress(a?.circuits)&&E.isAddress(a?.transistors)&&same(a.hub,c.hub),'处理器、资源或持有人无效');
  check(a.genuine===true&&BigInt(q.purchaseWei)===BigInt(a.mintWei)+BigInt(a.tapeoutWei)&&String(q.openWei)===String(a.openWei),'电路获取费用不匹配');
  const calls=[];
  if(a.needMint)calls.push({step:'购买一个 NAND 资源',target:a.transistors,value:a.mintWei,data:new E.Interface(setupABI.resource).encodeFunctionData('mint',[0,1])});
  else check(BigInt(a.mintWei)===0n,'已有资源不能重复收费');
  calls.push({step:'生成单枚电路',target:a.circuits,value:a.tapeoutWei,data:new E.Interface(setupABI.circuit).encodeFunctionData('tapeout',[MINIMAL_CIRCUIT.netlist,MINIMAL_CIRCUIT.nIn,MINIMAL_CIRCUIT.nOut])});
  // No guessed nextId is used for opening. First obtain the actual minted NFT
  // from a successful canonical receipt, then build the activation proposal.
  return calls.map(v=>({...v,from:E.getAddress(q.holder),chainId:q.chainId}));
}
export function circuitFromCreationReceipt(E,{receipt,transaction,canonicalBlockHash,circuits,holder}){
  check(receipt?.status===1&&same(receipt.blockHash,canonicalBlockHash)&&E.isHexString(canonicalBlockHash,32)&&same(transaction?.to,circuits)&&same(transaction?.from,holder)&&same(transaction.hash,receipt.hash),'电路生成交易及区块未核验');
  const it=new E.Interface(setupABI.circuit),call=it.parseTransaction({data:transaction.data});
  check(call?.name==='tapeout'&&call.args[0]===MINIMAL_CIRCUIT.netlist&&call.args[1]===0n&&call.args[2]===1n,'不是已确认的单枚电路生成操作');
  const events=receipt.logs.filter(l=>same(l.address,circuits)).map(l=>{try{return it.parseLog(l)}catch{return null}});
  const created=events.filter(e=>e?.name==='TapedOut'&&same(e.args.author,holder)&&e.args.gateCount===1n&&e.args.nState===0n);check(created.length===1,'未找到唯一的单枚电路生成回执');
  const id=created[0].args.circuitId;check(id>0n&&events.some(e=>e?.name==='Transfer'&&e.args.from===E.ZeroAddress&&same(e.args.to,holder)&&e.args.tokenId===id),'回执未确认新电路归属');
  return {circuits:E.getAddress(circuits),tokenId:String(id)};
}
export function buildContainerSetupPlan(E,q,{publicKey,keyIndex=0,chains=7n,now=Date.now()}){
  const config=MAINNET_TAPESEND[q.chainId];check(config&&q.checked===true&&q.expiresAt>now,'开通报价未经核验或已过期');
  check(q.rpcChainId===q.chainId&&E.isAddress(q.holder)&&q.holder!==E.ZeroAddress,'网络或容器持有人无效');
  if(q.kind==='ready')return [];
  const a=q.candidate;check(a&&E.isAddress(a.circuits)&&BigInt(a.tokenId)>0n&&same(a.hub,config.hub),'容器报价无效');
  const calls=[];
  if(q.kind==='buy'){
    check(config.market&&same(q.market,config.market)&&same(q.marketCodehash,config.marketCodehash)&&same(q.marketImplementation,config.marketImplementation)&&same(q.marketImplementationCodehash,config.marketImplementationCodehash)&&String(q.purchaseWei)===String(a.priceWei),'真实容器市场、代理实现或购买价不匹配');
    check(BigInt(a.priceWei)<(1n<<96n),'容器购买价超出合约范围');
    calls.push({step:'购买容器',target:config.market,value:String(a.priceWei),data:new E.Interface(setupABI.market).encodeFunctionData('buy',[a.listingId,a.priceWei])});
  }else check(['open','key'].includes(q.kind),'尚无可购买的兼容容器');
  if(!a.opened)calls.push({step:'开通容器',target:config.opener,value:String(q.openWei),data:new E.Interface(setupABI.opener).encodeFunctionData('open',[a.circuits,a.tokenId])});
  if(!a.usable){
    check(E.isHexString(publicKey,32)&&publicKey!==E.ZeroHash&&Number.isInteger(keyIndex)&&keyIndex>=0&&keyIndex<=65535&&BigInt(chains)>0n&&BigInt(chains)<(1n<<64n),'加密信箱公钥无效');
    calls.push({step:'启用加密信箱',target:config.hub,value:'0',data:new E.Interface(setupABI.hub).encodeFunctionData('publishKey',[a.circuits,a.tokenId,1,keyIndex,publicKey,chains])});
  }
  const total=calls.reduce((v,c)=>v+BigInt(c.value),0n);check(total===BigInt(q.purchaseWei)+BigInt(q.openWei),'开通总费用不匹配');
  return calls.map(c=>({...c,chainId:q.chainId,from:E.getAddress(q.holder)}));
}
export function confirmTapeSendReady({receipt,canonicalBlockHash,endpoint,holder}){
  check(receipt?.status===1&&/^0x[0-9a-f]{64}$/i.test(canonicalBlockHash||'')&&/^0x[0-9a-f]{64}$/i.test(receipt.hash||'')&&same(receipt.blockHash,canonicalBlockHash),'交易未成功或区块尚未确认');
  check(endpoint?.opened&&endpoint?.usable&&same(endpoint.current,holder),'链上容器归属或加密信箱尚未就绪');
  return {ready:true,endpoint,transactionHash:receipt.hash};
}

export class TapeSendMainnetCatalog{
  constructor(E,{provider,chainId,maxListings=25000,maxCPUs=2000,batchSize=100,batchConcurrency=2,multicallCodehash}){
    check(MAINNET_TAPESEND[chainId],'不支持的 TapeSend 网络');check(Number.isInteger(batchConcurrency)&&batchConcurrency>=1&&batchConcurrency<=4,'批量读取并发无效');Object.assign(this,{E,provider,config:MAINNET_TAPESEND[chainId],maxListings,maxCPUs,batchSize,batchConcurrency,multicallCodehash:multicallCodehash||MAINNET_TAPESEND[chainId].multicallCodehash});
    this.interfaces=Object.fromEntries(Object.entries(setupABI).map(([k,abi])=>[k,new E.Interface(abi)]));
  }
  async call(target,abi,method,args=[],blockTag){
    const it=this.interfaces[abi],data=await this.provider.send('eth_call',[{to:target,data:it.encodeFunctionData(method,args)},this.E.toQuantity(blockTag)]);
    return it.decodeFunctionResult(method,data);
  }
  async batch(items,block){
    const {E,config,provider,interfaces}=this;
    check(this.multicallCodehash&&E.keccak256(await provider.getCode(config.multicall,block))===this.multicallCodehash,'批量读取合约未经核验');
    const result=[];
    const chunk=async start=>{
      const part=items.slice(start,start+this.batchSize),optional=i=>i.allowMissing===true&&i.abi==='circuit'&&i.method==='ownerOf',calls=part.map(i=>[i.target,optional(i),interfaces[i.abi].encodeFunctionData(i.method,i.args||[])]);
      const raw=await provider.send('eth_call',[{to:config.multicall,data:interfaces.multi.encodeFunctionData('aggregate3',[calls])},E.toQuantity(block)]);
      const [rows]=interfaces.multi.decodeFunctionResult('aggregate3',raw);check(rows.length===part.length&&rows.every((r,i)=>r.success||optional(part[i])),'容器批量读取不完整');
      // Only ownerOf on a verified processor may represent a burned/nonexistent
      // ID. A transport failure or any other failed call remains an error.
      return rows.map((r,i)=>r.success?interfaces[part[i].abi].decodeFunctionResult(part[i].method,r.returnData):null);
    };
    for(let start=0;start<items.length;start+=this.batchSize*this.batchConcurrency){
      const chunks=await Promise.all(Array.from({length:Math.min(this.batchConcurrency,Math.ceil((items.length-start)/this.batchSize))},(_,i)=>chunk(start+i*this.batchSize)));
      for(const rows of chunks)result.push(...rows);
    }
    return result;
  }
  async snapshot(blockTag){
    const {E,provider,config:c}=this,[network,height]=await Promise.all([provider.send('eth_chainId',[]),provider.getBlockNumber()]);check(Number(BigInt(network))===c.chainId,'RPC 网络不匹配');
    const block=blockTag??Math.max(0,height-2);check(Number.isSafeInteger(block)&&block>=0&&block<=height-2,'报价区块尚未确认');
    // Independent reads at the same pinned confirmed block can run together.
    // Nothing is cached or skipped: upgrades, network and canonicality checks
    // still run before any ownership result or transaction proposal is used.
    const [header,slot,factorySlot]=await Promise.all([provider.getBlock(block),provider.getStorage(c.hub,SLOT,block),provider.getStorage(c.factory,SLOT,block)]);check(header?.hash,'区块尚未确认');
    check(same('0x'+slot.slice(-40),c.implementation),'TapeSend 中枢实现已变化');
    check(same('0x'+factorySlot.slice(-40),c.factoryImplementation),'TapeOut 工厂实现已变化');
    const [[factory],[impl],[codehash],[beacon],[sealed]] = await Promise.all([
      this.call(c.hub,'hub','factory',[],block),this.call(c.hub,'hub','circuitImplementation',[],block),
      this.call(c.hub,'hub','circuitCodehash',[],block),this.call(c.hub,'hub','circuitBeacon',[],block),this.call(c.hub,'hub','isSealed',[],block)
    ]);
    check(same(factory,c.factory)&&same(impl,c.circuitImplementation)&&same(codehash,c.circuitCodehash)&&same(beacon,c.circuitBeacon),'TapeSend 处理器环境不匹配');
    const beaconIt=new E.Interface(['function implementation() view returns(address)','function owner() view returns(address)']);
    const [raw,[factorySealed],ownerRaw]=await Promise.all([provider.send('eth_call',[{to:beacon,data:beaconIt.encodeFunctionData('implementation')},E.toQuantity(block)]),this.call(c.factory,'factory','isSealed',[],block),provider.send('eth_call',[{to:beacon,data:beaconIt.encodeFunctionData('owner')},E.toQuantity(block)])]);
    check(same(beaconIt.decodeFunctionResult('implementation',raw)[0],impl),'处理器实现已变化，暂停购买');
    const factorySealInEffect=factorySealed&&same(beaconIt.decodeFunctionResult('owner',ownerRaw)[0],c.factory);
    return {block,blockHash:header.hash,hubSealed:sealed,factorySealInEffect,warning:sealed&&factorySealInEffect?null:'TapeSend 中枢或处理器工厂尚可升级；订单证据需独立加密。'};
  }
  async ownedStatus(holder,knownTokens=[]){
    if(knownTokens.length)return this.knownOwnedStatus(holder,knownTokens);
    check(this.E.isAddress(holder),'聊天账户无效');const s=await this.snapshot(),c=this.config,[n]=await this.call(c.factory,'factory','cpuCount',[],s.block);
    check(n<=BigInt(this.maxCPUs),'处理器目录超出扫描上限，不能断言没有容器');
    const cpus=(await this.batch(Array.from({length:Number(n)},(_,i)=>({target:c.factory,abi:'factory',method:'cpuAt',args:[i]})),s.block)).map(r=>r[0]);
    const balances=await this.batch(cpus.map(target=>({target,abi:'circuit',method:'balanceOf',args:[holder]})),s.block),balance=balances.reduce((sum,r)=>sum+r[0],0n),tokens=[];
    const status=classifyOwnedContainers({complete:true,balance,checkedTokens:tokens,holder});await this.canonical(s);return {...status,...s,chainId:c.chainId,holder,ownedProcessors:cpus.flatMap((circuits,i)=>balances[i][0]>0n?[{circuits,cpuIndex:i,balance:String(balances[i][0])}]:[])};
  }
  async resolveLocator(value){
    const match=/^([1-9]\d{0,77})\.(0|[1-9]\d{0,9})$/.exec(String(value).trim());check(match&&BigInt(match[1])<(1n<<256n)&&BigInt(match[2])<=BigInt(this.maxCPUs),'容器编号格式应为 3057.0（电路号.处理器号）');
    const s=await this.snapshot(),cpuIndex=Number(match[2]),[count]=await this.call(this.config.factory,'factory','cpuCount',[],s.block);check(BigInt(cpuIndex)<count,'处理器编号不存在');
    const [circuits]=await this.call(this.config.factory,'factory','cpuAt',[cpuIndex],s.block);await this.canonical(s);return {circuits,tokenId:match[1],cpuIndex};
  }
  async knownOwnedStatus(holder,knownTokens){
    check(this.E.isAddress(holder)&&knownTokens.length>0&&knownTokens.length<=64,'指定容器范围无效');const s=await this.snapshot(),c=this.config,tokens=[],indexes=new Map();
    const unknown=knownTokens.some(t=>!Number.isSafeInteger(t.cpuIndex)||t.cpuIndex<0);
    if(unknown){const [n]=await this.call(c.factory,'factory','cpuCount',[],s.block);check(n<=BigInt(this.maxCPUs),'处理器目录超出上限');const rows=await this.batch(Array.from({length:Number(n)},(_,i)=>({target:c.factory,abi:'factory',method:'cpuAt',args:[i]})),s.block);rows.forEach((r,i)=>indexes.set(r[0].toLowerCase(),i))}
    for(const t of knownTokens){
      check(this.E.isAddress(t.circuits)&&/^\d{1,78}$/.test(String(t.tokenId))&&BigInt(t.tokenId)>0n&&BigInt(t.tokenId)<(1n<<256n),'容器地址或编号无效');const cpuIndex=Number.isSafeInteger(t.cpuIndex)&&t.cpuIndex>=0?t.cpuIndex:indexes.get(t.circuits.toLowerCase());check(Number.isSafeInteger(cpuIndex)&&cpuIndex>=0&&cpuIndex<this.maxCPUs,'容器不是当前工厂登记的处理器');
      const [[registered],[at],code,[owner],[v]]=await Promise.all([this.call(c.factory,'factory','isCPU',[t.circuits],s.block),this.call(c.factory,'factory','cpuAt',[cpuIndex],s.block),this.provider.getCode(t.circuits,s.block),this.call(t.circuits,'circuit','ownerOf',[t.tokenId],s.block),this.call(c.hub,'hub','keyFor',[t.circuits,t.tokenId],s.block)]);
      check(registered&&same(at,t.circuits)&&this.E.keccak256(code)===c.circuitCodehash,'指定容器的工厂或代码不匹配');check(same(owner,holder)&&same(v.current,holder),'容器已不属于当前钱包');
      tokens.push({...t,cpuIndex,current:v.current,opened:v.opened,usable:v.usable,container:v.container,endpoint:v.endpoint,hub:c.hub,key:v.key,keyIndex:Number(v.keyIndex),keyVersion:Number(v.version),suite:Number(v.suite),chains:String(v.chains)});
    }
    tokens.sort((a,b)=>Number(b.opened)-Number(a.opened));await this.canonical(s);
    return {...classifyOwnedContainers({complete:true,balance:tokens.length,checkedTokens:tokens,holder}),...s,chainId:c.chainId,holder,verifiedScope:'specified-owned-containers',checkedTokens:tokens};
  }
  // Bounded, resumable ownership pages. Find cheap ownerOf matches first;
  // only positive candidates need the larger encrypted-inbox keyFor reads.
  // A partial scan of existing ownership is never reported as "missing".
  async discoverOwned(holder,{maxIds=512,maxResults=8,startOffset=0,status:provided}={}){
    check(Number.isInteger(maxIds)&&maxIds>0&&maxIds<=512&&Number.isInteger(maxResults)&&maxResults>0&&maxResults<=64&&Number.isSafeInteger(startOffset)&&startOffset>=0,'容器查询范围无效');
    const status=provided||await this.ownedStatus(holder);check(same(status.holder,holder)&&status.chainId===this.config.chainId&&Array.isArray(status.ownedProcessors),'容器查询身份不一致');const tokens=[];let checkedIds=0,skipped=startOffset;
    const ends=await this.batch(status.ownedProcessors.map(p=>({target:p.circuits,abi:'circuit',method:'nextId'})),status.block),sizes=ends.map(([end])=>{check(end>=1n&&end<=BigInt(Number.MAX_SAFE_INTEGER),'容器目录过大，请用电路号.处理器号定位');return Number(end-1n)}),totalIds=sizes.reduce((sum,size)=>sum+BigInt(size),0n);
    for(let index=0;index<status.ownedProcessors.length;index++){
      const processor=status.ownedProcessors[index],size=sizes[index];
      const offset=Math.min(skipped,size);skipped-=offset;const limit=Math.min(size-offset,maxIds-checkedIds);
      if(limit<=0)continue;
      check(this.E.keccak256(await this.provider.getCode(processor.circuits,status.block))===this.config.circuitCodehash,'容器处理器代码不匹配');
      const owners=await this.batch(Array.from({length:limit},(_,i)=>({target:processor.circuits,abi:'circuit',method:'ownerOf',args:[offset+i+1],allowMissing:true})),status.block);
      checkedIds+=limit;
      for(let i=0;i<owners.length;i++){if(owners[i]&&same(owners[i][0],holder))tokens.push({circuits:processor.circuits,cpuIndex:processor.cpuIndex,tokenId:String(offset+i+1)})}
      if(tokens.length>=maxResults||checkedIds>=maxIds)break;
    }
    const candidates=tokens.slice(0,maxResults),resolved=candidates.length?(await this.knownOwnedStatus(holder,candidates)).checkedTokens:[];await this.canonical(status);
    const discoveryComplete=BigInt(resolved.length)===status.ownedProcessors.reduce((sum,p)=>sum+BigInt(p.balance),0n),nextOffset=startOffset+checkedIds,scanExhausted=BigInt(nextOffset)>=totalIds;check(Number.isSafeInteger(nextOffset),'容器目录过大，请用编号定位');
    return {...status,tokens:resolved,checkedIds,scannedIds:nextOffset,nextOffset:checkedIds&&!discoveryComplete&&!scanExhausted?nextOffset:null,scanExhausted,discoveryComplete};
  }
  async quoteMarket(holder){
    check(this.E.isAddress(holder),'聊天账户无效');const c=this.config;
    check(c.market,'当前链尚未核实容器购买渠道，不会创建虚构市场或扣款');
    check((await this.ownedStatus(holder)).state==='missing','当前账户已有电路，请先恢复原容器，不会再次购买');const s=await this.snapshot();
    check(this.E.keccak256(await this.provider.getCode(c.market,s.block))===c.marketCodehash,'容器市场代码已变化');
    check(same('0x'+(await this.provider.getStorage(c.market,SLOT,s.block)).slice(-40),c.marketImplementation)&&this.E.keccak256(await this.provider.getCode(c.marketImplementation,s.block))===c.marketImplementationCodehash,'容器市场代理实现已变化，暂停购买');
    const [[marketFactory],[marketSealed]]=await Promise.all([this.call(c.market,'market','factory',[],s.block),this.call(c.market,'market','isSealed',[],s.block)]);check(same(marketFactory,c.factory),'市场工厂不匹配');
    const [end]=await this.call(c.market,'market','nextListingId',[],s.block);check(end>0n&&end<=BigInt(this.maxListings)+1n,'市场目录超出扫描上限，不会用不完整报价购买');
    const listings=await this.batch(Array.from({length:Number(end)-1},(_,i)=>({target:c.market,abi:'market',method:'listingView',args:[i+1]})),s.block);
    const [fee]=await this.call(c.opener,'opener','FEE',[],s.block),rows=[],checkedCPUs=new Map();
    const addresses=[...new Set(listings.filter(l=>l.valid&&!same(l.seller,holder)).map(l=>l.circuits.toLowerCase()))];
    const registered=await this.batch(addresses.map(address=>({target:c.factory,abi:'factory',method:'isCPU',args:[address]})),s.block);
    for(let start=0;start<addresses.length;start+=4)await Promise.all(addresses.slice(start,start+4).map(async(address,offset)=>{
      checkedCPUs.set(address,registered[start+offset][0]&&this.E.keccak256(await this.provider.getCode(address,s.block))===c.circuitCodehash);
    }));
    const candidates=listings.map((l,i)=>({l,i})).filter(({l})=>l.valid&&!same(l.seller,holder)&&checkedCPUs.get(l.circuits.toLowerCase()));
    const keys=await this.batch(candidates.map(({l})=>({target:c.hub,abi:'hub',method:'keyFor',args:[l.circuits,l.tokenId]})),s.block),views=new Map(candidates.map(({i},j)=>[i,keys[j][0]]));
    for(let i=0;i<listings.length;i++){
      const l=listings[i],row={checked:true,listingId:String(i+1),valid:l.valid,compatible:false};
      const v=views.get(i);if(v)Object.assign(row,{seller:l.seller,circuits:l.circuits,tokenId:String(l.tokenId),priceWei:String(l.price),openWei:v.opened?'0':String(fee),compatible:same(v.current,l.seller),opened:v.opened,usable:false,container:v.container,endpoint:v.endpoint,hub:c.hub});
      rows.push(row);
    }
    const gasPriceWei=this.quoteGasPriceWei??BigInt(await this.provider.send('eth_gasPrice',[]));
    const candidate=selectVerifiedOffer(rows,{expectedCount:Number(end)-1,gasPriceWei});await this.canonical(s);if(!candidate)throw Object.assign(Error('当前没有有效兼容的容器挂单，未发送购买交易'),{code:'TAPESEND_NO_INVENTORY'});
    const [cpuCount]=await this.call(c.factory,'factory','cpuCount',[],s.block);check(cpuCount<=BigInt(this.maxCPUs),'处理器目录超出核验上限');
    const cpus=(await this.batch(Array.from({length:Number(cpuCount)},(_,i)=>({target:c.factory,abi:'factory',method:'cpuAt',args:[i]})),s.block)).map(r=>r[0]);
    candidate.cpuIndex=cpus.findIndex(a=>same(a,candidate.circuits));check(candidate.cpuIndex>=0,'购买处理器编号未核验');
    return {...s,checked:true,rpcChainId:c.chainId,chainId:c.chainId,symbol:c.symbol,holder,kind:'buy',market:c.market,marketCodehash:c.marketCodehash,marketImplementation:c.marketImplementation,marketImplementationCodehash:c.marketImplementationCodehash,marketSealed,candidate,purchaseWei:candidate.priceWei,openWei:candidate.openWei,expiresAt:Date.now()+60000,pricing:'当前已核验市场内最低购买价 + 开通费，Gas 另计；不是全网最低价'};
  }
  async quoteCreate(holder,{skipCPUs=[]}={}){
    // A complete ownership check prevents "not indexed yet" being turned
    // into another purchase. Recovery must resolve an owned NFT first.
    const status=await this.ownedStatus(holder);check(status.state==='missing','当前聊天账户已持有电路，请先恢复原容器；不会再次购买');
    const c=this.config,s=await this.snapshot(),[count]=await this.call(c.factory,'factory','cpuCount',[],s.block);check(count>0n&&count<=BigInt(this.maxCPUs),'处理器目录未完整读取');
    const cpus=(await this.batch(Array.from({length:Number(count)},(_,i)=>({target:c.factory,abi:'factory',method:'cpuAt',args:[i]})),s.block)).map(r=>r[0]);
    const info=await this.batch(cpus.flatMap(target=>['factory','transistors','TAPEOUT_FEE'].map(method=>({target,abi:'circuit',method}))),s.block);
    const resources=cpus.map((_,i)=>info[i*3+1][0]),values=await this.batch(resources.flatMap(target=>[
      ...['mintPrice','protocolFee','supplyCap','minted','circuits'].map(method=>({target,abi:'resource',method})),
      {target,abi:'resource',method:'balanceOf',args:[holder,0]}
    ]),s.block);
    const [openFee]=await this.call(c.opener,'opener','FEE',[],s.block),rows=cpus.map((circuits,i)=>{
      const [price,protocolFee,cap,minted,linked,balance]=values.slice(i*6,i*6+6).map(r=>r[0]),needMint=balance<1n;
      return {checked:true,cpuIndex:i,circuits,transistors:resources[i],hub:c.hub,needMint,mintWei:String(needMint?price+protocolFee:0n),tapeoutWei:String(info[i*3+2][0]),openWei:String(openFee),valid:!skipCPUs.includes(i)&&same(info[i*3][0],c.factory)&&same(linked,circuits)&&(!needMint||minted<cap)};
    });
    const gasPriceWei=this.quoteGasPriceWei??BigInt(await this.provider.send('eth_gasPrice',[]));
    const candidate=selectVerifiedCreation(rows,{expectedCount:Number(count),gasPriceWei});if(!candidate)throw Object.assign(Error('当前没有足够资源的兼容处理器，未发送购买交易'),{code:'TAPESEND_NO_CAPACITY'});
    check(this.E.keccak256(await this.provider.getCode(candidate.circuits,s.block))===c.circuitCodehash,'资源处理器代码不匹配');candidate.genuine=true;
    // Recheck ownership at this quote's pinned block as well, in case a
    // previous transaction became confirmed between the two snapshots.
    const balances=await this.batch(cpus.map(target=>({target,abi:'circuit',method:'balanceOf',args:[holder]})),s.block);check(balances.every(r=>r[0]===0n),'已有电路到账，停止重复获取；请恢复现有容器');await this.canonical(s);
    return {...s,checked:true,kind:'create',rpcChainId:c.chainId,chainId:c.chainId,symbol:c.symbol,holder,candidate,purchaseWei:String(BigInt(candidate.mintWei)+BigInt(candidate.tapeoutWei)),openWei:candidate.openWei,expiresAt:Date.now()+60000,pricing:'当前登记处理器中，生成一个 NAND 电路的最低资源费 + 生成费 + 开通费；Gas 另计，非二级市场购买'};
  }
  async quoteBestMissing(holder){
    const s=await this.snapshot(),c=this.config,reader=new TapeSendMainnetCatalog(this.E,{provider:this.provider,chainId:c.chainId,maxListings:this.maxListings,maxCPUs:this.maxCPUs,batchSize:this.batchSize,batchConcurrency:this.batchConcurrency,multicallCodehash:this.multicallCodehash});
    reader.snapshot=async()=>{await this.canonical(s);return s};
    reader.quoteGasPriceWei=BigInt(await this.provider.send('eth_gasPrice',[]));
    const routes=await Promise.all([()=>reader.quoteCreate(holder),...(c.market?[()=>reader.quoteMarket(holder)]:[])].map(async fn=>{
      try{return await fn()}catch(e){if(['TAPESEND_NO_INVENTORY','TAPESEND_NO_CAPACITY'].includes(e.code))return null;throw e}
    }));
    // Only confirmed absence of stock may eliminate a route. A failed read,
    // changed code or incomplete market scan must NOT silently choose a more
    // expensive creation route and call it the cheapest available option.
    const quotes=selectLowestSetupCost(routes.filter(Boolean),reader.quoteGasPriceWei);await this.canonical(s);
    return {...quotes[0],expiresAt:Date.now()+60000,comparedRoutes:quotes.map(q=>({kind:q.kind,purchaseWei:q.purchaseWei,openWei:q.openWei,estimatedGasWei:q.estimatedGasWei,estimatedTotalWei:q.estimatedTotalWei})),pricing:'已核验的官方处理器和已配置市场中，按获取费 + 开通费 + Gas 估算选择最低可用成本；Gas 实际以回执为准，不是全网最低价'};
  }
  async canonical(s){check(same((await this.provider.getBlock(s.block))?.hash,s.blockHash),'查询期间区块发生变化，请重新核验')}

  async verifyCreationQuote(q,{now=Date.now()}={}){
    // This is an independent-reader witness of the selected route and cost,
    // not a second complete cheapest-price scan. Re-read current state too;
    // the user must approve a new quote if a fee/capacity/owner has changed.
    const {E,config:c}=this;buildCircuitAcquisitionPlan(E,q,{now});check(q.chainId===c.chainId,'复核节点网络不匹配');
    // The quote header proves which canonical block the primary scanned. All
    // implementation, ownership and fee checks below use a NEW witness
    // snapshot, so a slow scan does not require an archive storage endpoint.
    check(same((await this.provider.getBlock(q.block))?.hash,q.blockHash),'报价区块不一致，尚未提交交易');
    const fresh=await this.snapshot(),a=q.candidate;
    check(E.keccak256(await this.provider.getCode(a.circuits,fresh.block))===c.circuitCodehash,'复核处理器代码不匹配');
    const [[factory],[resources],[generate],[owned]]=await this.batch(['factory','transistors','TAPEOUT_FEE','balanceOf'].map(method=>({target:a.circuits,abi:'circuit',method,args:method==='balanceOf'?[q.holder]:[]})),fresh.block);
    check(same(factory,c.factory)&&same(resources,a.transistors)&&owned===0n,'已有电路或处理器归属变化，停止重复获取');
    const [[registered],[cpu]]=await this.batch([{target:c.factory,abi:'factory',method:'isCPU',args:[a.circuits]},{target:c.factory,abi:'factory',method:'cpuAt',args:[a.cpuIndex]}],fresh.block);
    check(registered&&same(cpu,a.circuits),'复核处理器登记不一致');
    const [[price],[fee],[cap],[minted],[linked],[balance]]=await this.batch([
      ...['mintPrice','protocolFee','supplyCap','minted','circuits'].map(method=>({target:resources,abi:'resource',method})),{target:resources,abi:'resource',method:'balanceOf',args:[q.holder,0]}
    ],fresh.block);
    check(same(linked,a.circuits)&&a.needMint===(balance<1n)&&(!a.needMint||minted<cap),'资源余量或已有资源变化，请重新报价');
    const [open]=await this.call(c.opener,'opener','FEE',[],fresh.block);
    check(String(generate)===a.tapeoutWei&&String(open)===a.openWei&&String(a.needMint?price+fee:0n)===a.mintWei,'费用变化，尚未提交交易；请重新报价');
    // Include ALL registered CPU balances at the fresh witness block, so an
    // NFT received elsewhere during a slow catalog read cannot cause a rebuy.
    const [count]=await this.call(c.factory,'factory','cpuCount',[],fresh.block);check(count<=BigInt(this.maxCPUs),'归属复核目录超出上限');
    const cpus=(await this.batch(Array.from({length:Number(count)},(_,i)=>({target:c.factory,abi:'factory',method:'cpuAt',args:[i]})),fresh.block)).map(r=>r[0]);
    check((await this.batch(cpus.map(target=>({target,abi:'circuit',method:'balanceOf',args:[q.holder]})),fresh.block)).every(r=>r[0]===0n),'已有电路到账，请恢复原容器，不会再购买');
    await this.canonical(fresh);check(q.expiresAt>Date.now(),'报价已过期，尚未提交交易');
    return {verified:true,selectedRouteOnly:true,block:fresh.block,blockHash:fresh.blockHash};
  }
  async verifyMarketQuote(q,{now=Date.now()}={}){
    const {E,config:c}=this;buildContainerSetupPlan(E,q,{now,publicKey:E.id('quote-shape-only')});check(q.kind==='buy'&&q.chainId===c.chainId,'购买复核网络或类型不匹配');
    check(same((await this.provider.getBlock(q.block))?.hash,q.blockHash),'购买报价区块不一致');const fresh=await this.snapshot(),a=q.candidate;
    check(E.keccak256(await this.provider.getCode(c.market,fresh.block))===c.marketCodehash&&same('0x'+(await this.provider.getStorage(c.market,SLOT,fresh.block)).slice(-40),c.marketImplementation)&&E.keccak256(await this.provider.getCode(c.marketImplementation,fresh.block))===c.marketImplementationCodehash,'购买市场实现已变化');
    const listing=await this.call(c.market,'market','listingView',[a.listingId],fresh.block),[registered]=await this.call(c.factory,'factory','isCPU',[a.circuits],fresh.block);
    check(listing.valid&&same(listing.seller,a.seller)&&same(listing.circuits,a.circuits)&&String(listing.tokenId)===String(a.tokenId)&&String(listing.price)===q.purchaseWei&&registered&&E.keccak256(await this.provider.getCode(a.circuits,fresh.block))===c.circuitCodehash,'挂单、价格或处理器已变化；不会自动换单');
    const [view]=await this.call(c.hub,'hub','keyFor',[a.circuits,a.tokenId],fresh.block),[fee]=await this.call(c.opener,'opener','FEE',[],fresh.block);
    check(same(view.current,a.seller)&&String(view.opened?0n:fee)===q.openWei,'容器归属或开通费变化，请重新报价');
    const [count]=await this.call(c.factory,'factory','cpuCount',[],fresh.block);check(count<=BigInt(this.maxCPUs),'归属复核目录超出上限');
    const cpus=(await this.batch(Array.from({length:Number(count)},(_,i)=>({target:c.factory,abi:'factory',method:'cpuAt',args:[i]})),fresh.block)).map(r=>r[0]);
    check((await this.batch(cpus.map(target=>({target,abi:'circuit',method:'balanceOf',args:[q.holder]})),fresh.block)).every(r=>r[0]===0n),'已有电路到账，请恢复原容器，不会再购买');
    await this.canonical(fresh);check(q.expiresAt>Date.now(),'报价已过期，尚未提交交易');return {verified:true,selectedRouteOnly:true,block:fresh.block,blockHash:fresh.blockHash};
  }
}

export async function readConfirmedChatTransaction(E,{primary,witness,chainId,transactionHash,expected,confirmations=3}){
  check(primary&&witness&&primary!==witness&&[56,196].includes(chainId)&&E.isHexString(transactionHash,32)&&Number.isInteger(confirmations)&&confirmations>=3,'独立回执复核尚未配置');
  const source=primary.rpcEndpointId?.();check(!source||!witness.rpcEndpointId||source!==witness.rpcEndpointId(),'当前只剩一个读取端点，结果仍待复核');
  const results=await Promise.all([primary,witness].map(async p=>{
    check(Number(BigInt(await p.send('eth_chainId',[])))===chainId,'回执节点网络不匹配');
    const [receipt,transaction,height]=await Promise.all([p.getTransactionReceipt(transactionHash),p.getTransaction(transactionHash),p.getBlockNumber()]);
    if(!receipt||!transaction||height-receipt.blockNumber+1<confirmations)return {pending:true};
    check([0,1].includes(receipt.status),'回执状态无效，不能显示上链成功');const block=await p.getBlock(receipt.blockNumber);check(block?.hash&&same(block.hash,receipt.blockHash),'交易区块发生变化，请重新核验');
    return {receipt,transaction};
  }));
  if(results.some(r=>r.pending))return {status:'pending'};
  check(!source||source===primary.rpcEndpointId()&&source!==witness.rpcEndpointId?.(),'复核期间端点切换，结果仍待复核');
  const [a,b]=results;check(same(a.receipt.blockHash,b.receipt.blockHash)&&a.receipt.blockNumber===b.receipt.blockNumber&&a.receipt.status===b.receipt.status&&same(a.transaction.hash,b.transaction.hash),'独立节点回执不一致，不能显示已上链');
  for(const {receipt,transaction}of results){
    check(same(receipt.hash,transactionHash)&&same(transaction.hash,transactionHash)&&Number(transaction.chainId)===chainId&&same(transaction.from,expected.from)&&same(transaction.to,expected.to)&&same(transaction.data,expected.data)&&BigInt(transaction.value)===BigInt(expected.value),'回执不是已确认的操作');
  }
  return {status:a.receipt.status===1?'confirmed':'failed',receipt:a.receipt,transaction:a.transaction,canonicalBlockHash:a.receipt.blockHash};
}
export function confirmTapeSendMessage(E,{receipt,canonicalBlockHash,transaction,hub,sender,recipient,reference,payload}){
  check(receipt?.status===1&&same(receipt.blockHash,canonicalBlockHash)&&E.isHexString(canonicalBlockHash,32)&&same(receipt.hash,transaction?.hash)&&same(transaction?.to,hub)&&transaction.value===0n,'发送交易尚未确认成功');
  const it=new E.Interface(setupABI.hub),call=it.parseTransaction({data:transaction.data}),events=receipt.logs.filter(l=>same(l.address,hub)).map(l=>{try{return it.parseLog(l)}catch{return null}});
  check(call?.name==='send'&&same(call.args[2],recipient)&&same(call.args[3],reference)&&same(call.args[4],payload),'发送交易内容不匹配');
  const sent=events.filter(e=>e?.name==='Sent'&&same(e.args.to,recipient)&&same(e.args.from,sender)&&same(e.args.ref,reference)&&same(e.args.payload,payload));
  check(sent.length===1,'没有唯一匹配的链上发送事件，不能显示已上链');return {status:'confirmed',transactionHash:receipt.hash};
}
