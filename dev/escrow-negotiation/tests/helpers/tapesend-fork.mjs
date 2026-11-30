import {MAINNET_TAPESEND,setupABI,TapeSendMainnetCatalog,classifyOwnedContainers,setupGasEstimate} from '../../public/tapesend-mainnet-protocol.mjs';
const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
const check=(ok,message)=>{if(!ok)throw Error(message)};
// Small LOCAL fork fixture, not the full production catalog. Mainnet-state
// reads are downloaded by Hardhat; every write goes to loopback only.
export async function selectedForkCatalog(E,provider,chainId){
  const c=MAINNET_TAPESEND[chainId],cpuIndex=chainId===196?2:24,factory=new E.Contract(c.factory,setupABI.factory,provider),circuits=await factory.cpuAt(cpuIndex),cpu=new E.Contract(circuits,setupABI.circuit,provider),transistors=await cpu.transistors(),resource=new E.Contract(transistors,setupABI.resource,provider),hub=new E.Contract(c.hub,setupABI.hub,provider),opener=new E.Contract(c.opener,setupABI.opener,provider),catalog=new TapeSendMainnetCatalog(E,{provider,chainId});
  check(E.keccak256(await provider.getCode(circuits))===c.circuitCodehash,'fixture CPU code mismatch');
  return {provider,snapshot:(...args)=>catalog.snapshot(...args),call:(...args)=>catalog.call(...args),ownedStatus:async(holder,known=[])=>{
    const snap=await catalog.snapshot(),balance=await cpu.balanceOf(holder),tokens=[];
    for(const t of known){const v=await hub.keyFor(t.circuits,t.tokenId);tokens.push({...t,cpuIndex,hub:c.hub,current:v.current,container:v.container,endpoint:v.endpoint,opened:v.opened,usable:v.usable,key:v.key,keyIndex:Number(v.keyIndex),keyVersion:Number(v.version),suite:Number(v.suite),chains:String(v.chains)})}
    return {...classifyOwnedContainers({complete:true,balance,checkedTokens:tokens,holder}),...snap,holder,chainId};
  },quoteBestMissing:async holder=>{
    const snap=await catalog.snapshot(),needMint=await resource.balanceOf(holder,0)<1n,mintWei=String(needMint?await resource.mintPrice()+await resource.protocolFee():0n),tapeoutWei=String(await cpu.TAPEOUT_FEE()),openWei=String(await opener.FEE()),candidate={checked:true,genuine:true,cpuIndex,circuits,transistors,hub:c.hub,needMint,mintWei,tapeoutWei,openWei},q={...snap,holder,chainId,rpcChainId:chainId,checked:true,kind:'create',candidate,purchaseWei:String(BigInt(mintWei)+BigInt(tapeoutWei)),openWei,expiresAt:Date.now()+60000,pricing:'LOCAL fork selected CPU fixture only, NOT a mainnet cheapest-price claim'};
    q.estimatedGasWei=String(setupGasEstimate(q)*BigInt(await provider.send('eth_gasPrice',[])));return q;
  },verifyCreationQuote:async q=>{
    const a=q.candidate;check(same(a.circuits,circuits)&&a.cpuIndex===cpuIndex&&same(a.transistors,transistors)&&same(await cpu.factory(),c.factory)&&same(await resource.circuits(),circuits),'fixture quote environment mismatch');
    check(String(await cpu.TAPEOUT_FEE())===a.tapeoutWei&&String(await opener.FEE())===a.openWei&&(!a.needMint||await resource.minted()<await resource.supplyCap()),'fixture costs/capacity changed');return {verified:true,sampleOnly:true};
  }};
}
