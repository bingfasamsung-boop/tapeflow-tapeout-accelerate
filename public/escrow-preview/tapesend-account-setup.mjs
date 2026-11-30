import {MAINNET_TAPESEND,setupABI,MINIMAL_CIRCUIT} from './tapesend-mainnet-protocol.mjs';
const check=(ok,message)=>{if(!ok)throw Error(message)};
const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
export const setupAccountTypes={TapeSendSetup:[
  ['wallet','address'],['chatAccount','address'],['chainId','uint64'],['quoteHash','bytes32'],
  ['expiresAt','uint64'],['maxGasPrice','uint128'],['maxGasUnits','uint32'],
  ['setupGasBudget','uint128'],['chatGasBudget','uint128'],['salt','bytes32']
].map(([name,type])=>({name,type}))};
export function setupQuoteHash(E,q){
  const c=MAINNET_TAPESEND[q.chainId],a=q.candidate;check(c&&q.checked===true&&q.rpcChainId===q.chainId&&E.isAddress(q.holder)&&a&&same(a.hub,c.hub),'开通报价未核验');
  check(['create','buy','open','key'].includes(q.kind)&&E.isAddress(a.circuits)&&E.isHexString(q.blockHash,32)&&Number.isSafeInteger(a.cpuIndex)&&a.cpuIndex>=0,'开通报价类型、处理器编号或区块无效');
  const create=q.kind==='create';if(create)check(a.genuine===true&&E.isAddress(a.transistors)&&typeof a.needMint==='boolean'&&(a.needMint||BigInt(a.mintWei)===0n)&&BigInt(q.purchaseWei)===BigInt(a.mintWei)+BigInt(a.tapeoutWei),'单枚电路费用无效');
  if(q.kind==='buy')check(same(q.market,c.market)&&same(q.marketCodehash,c.marketCodehash)&&same(q.marketImplementation,c.marketImplementation)&&same(q.marketImplementationCodehash,c.marketImplementationCodehash)&&String(a.priceWei)===String(q.purchaseWei),'购买市场或价格不匹配');
  if(['open','key'].includes(q.kind))check(BigInt(q.purchaseWei)===0n,'已有电路无需再次购买');
  check(BigInt(q.purchaseWei)>=0n&&BigInt(q.openWei)>=0n&&String(q.openWei)===String(a.openWei),'开通费用无效');
  if(!create)check(BigInt(a.tokenId)>0n,'已有电路编号无效');
  if(q.kind==='key')check(BigInt(q.openWei)===0n,'已开通容器无需重复开通费');
  const values=[q.chainId,q.holder,c.factory,c.hub,c.opener,c.market||E.ZeroAddress,a.circuits,create?a.transistors:E.ZeroAddress,['create','buy','open','key'].indexOf(q.kind),a.cpuIndex,a.listingId||0,create?0:a.tokenId,q.purchaseWei,q.openWei,create?a.mintWei:0,create?a.tapeoutWei:0,create&&a.needMint,q.blockHash];
  return E.keccak256(E.AbiCoder.defaultAbiCoder().encode(['uint64','address','address','address','address','address','address','address','uint8','uint256','uint256','uint256','uint256','uint256','uint256','uint256','bool','bytes32'],values));
}
export function setupAccountTyped(grant){const c=MAINNET_TAPESEND[grant.chainId];check(c,'不支持的开通网络');return {domain:{name:'TapeFlow TapeSend Setup',version:'1',chainId:grant.chainId,verifyingContract:c.hub},types:setupAccountTypes,value:grant}}
export function verifySetupAccountGrant(E,{grant,signature,quote,wallet,account,now=Math.floor(Date.now()/1000),historical=false}){
  check(E.isAddress(wallet)&&E.isAddress(account)&&!same(wallet,account)&&same(grant.wallet,wallet)&&same(grant.chatAccount,account)&&same(quote.holder,account)&&Number(grant.chainId)===Number(quote.chainId),'开通授权与钱包或聊天账户不匹配');
  check(grant.quoteHash===setupQuoteHash(E,quote)&&E.isHexString(grant.salt,32)&&grant.salt!==E.ZeroHash,'开通报价或授权编号不匹配');
  check(historical||(Number(grant.expiresAt)>now&&Number(grant.expiresAt)<=now+1800),'开通授权已过期');
  const price=BigInt(grant.maxGasPrice),units=BigInt(grant.maxGasUnits);check(price>0n&&units>=100000n&&units<=2000000n&&BigInt(grant.setupGasBudget)>=price*units&&BigInt(grant.chatGasBudget)>=0n,'开通 Gas 预算无效');
  const typed=setupAccountTyped(grant);check(same(E.verifyTypedData(typed.domain,typed.types,typed.value,signature),wallet),'尚未确认开通费用和独立聊天账户');
  return E.TypedDataEncoder.hash(typed.domain,typed.types,typed.value);
}
export function setupFundingProposal(E,options){verifySetupAccountGrant(E,options);const {grant,quote,wallet,account}=options;return {chainId:Number(grant.chainId),from:E.getAddress(wallet),to:E.getAddress(account),value:BigInt(quote.purchaseWei)+BigInt(quote.openWei)+BigInt(grant.setupGasBudget)+BigInt(grant.chatGasBudget),data:'0x'}}
export function expectedSetupCall(E,{quote,step,tokenId,publicKey}){
  setupQuoteHash(E,quote);const a=quote.candidate,c=MAINNET_TAPESEND[quote.chainId];
  if(step==='resource'){check(quote.kind==='create'&&a.needMint,'此报价无需购买资源');return {target:a.transistors,value:BigInt(a.mintWei),data:new E.Interface(setupABI.resource).encodeFunctionData('mint',[0,1])}}
  if(step==='create'){check(quote.kind==='create','不是单枚电路生成报价');return {target:a.circuits,value:BigInt(a.tapeoutWei),data:new E.Interface(setupABI.circuit).encodeFunctionData('tapeout',[MINIMAL_CIRCUIT.netlist,0,1])}}
  if(step==='buy'){check(quote.kind==='buy','不是已有电路购买报价');return {target:c.market,value:BigInt(quote.purchaseWei),data:new E.Interface(setupABI.market).encodeFunctionData('buy',[a.listingId,a.priceWei])}}
  const id=BigInt(quote.kind==='create'?tokenId:a.tokenId);check(id>0n,'必须先确认实际电路编号，不能猜测 nextId');
  if(step==='open'){check(BigInt(quote.openWei)>0n,'容器已经开通，无需重复支付');return {target:c.opener,value:BigInt(quote.openWei),data:new E.Interface(setupABI.opener).encodeFunctionData('open',[a.circuits,id])}}
  check(step==='key'&&E.isHexString(publicKey,32)&&publicKey!==E.ZeroHash,'加密信箱公钥无效');
  return {target:c.hub,value:0n,data:new E.Interface(setupABI.hub).encodeFunctionData('publishKey',[a.circuits,id,1,0,publicKey,quote.chainId===196?4:1])};
}
