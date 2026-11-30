import {ZERO,CONTRACTS,CODE_HASHES,isAddress,same,decimal,units} from './firewall-core.mjs';
export const POLICY_ABI=['function HUB() view returns(address)','function PROCESSOR() view returns(address)','function CIRCUIT_ID() view returns(uint256)','function budgets(address,address) view returns(uint128 singleLimit,uint128 dailyLimit,uint128 spentToday,uint64 day,bool frozen)','function usesAllowlist(address,address) view returns(bool)','function recipientAllowed(address,address,address) view returns(bool)','function validate(address,address,address,uint256,bytes32,bytes) returns(bool)'];
export const LEGACY_ABI=['function budgets(address) view returns(uint128,uint128,uint128,uint64,bool)','function usesAllowlist(address) view returns(bool)'];
export function createChainReader(E,{rpcUrls=['https://rpc.xlayer.tech','https://xlayerrpc.okx.com'],contracts=CONTRACTS,fetcher=globalThis.fetch}={}){
  let id=0;const verified=new Set();
  async function rpc(method,params=[],signal){let last;for(const url of rpcUrls){try{const r=await fetcher(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:++id,method,params}),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(10000)]):AbortSignal.timeout(10000)});if(!r.ok)throw Error('RPC_HTTP_'+r.status);const q=await r.json();if(q.error){const e=Error(q.error.message||'RPC_ERROR');e.revert=/revert/i.test(q.error.message||'');e.data=q.error.data;throw e}if(q.result===undefined)throw Error('RPC_EMPTY');return q.result}catch(e){if(e.revert||signal?.aborted)throw e;last=e}}throw last||Error('RPC_UNAVAILABLE')}
  const pi=new E.Interface(POLICY_ABI),li=new E.Interface(LEGACY_ABI),oi=new E.Interface(['function readPrice(address) view returns(uint256,uint256)']);
  async function call(to,iface,name,args,block,signal,from){return iface.decodeFunctionResult(name,await rpc('eth_call',[{to,data:iface.encodeFunctionData(name,args),...(from?{from}:{})},block],signal))}
  async function snapshot({payer,token=ZERO,decimals=18,recipient='',amount='',signal}){
    if(!isAddress(payer)||same(payer,ZERO))throw Error('NO_PAYER');
    for(const key of ['hub','policy','legacy','oracle','processor'])if(!same(contracts[key],CONTRACTS[key]))throw Error('UNVERIFIED_CONTRACT_OVERRIDE');
    if(BigInt(await rpc('eth_chainId',[],signal))!==196n)throw Error('WRONG_CHAIN');
    const block=await rpc('eth_getBlockByNumber',['latest',false],signal);if(!block?.hash||!block?.timestamp)throw Error('INVALID_BLOCK');
    const tag=block.number,time=Number(BigInt(block.timestamp)),number=Number(BigInt(tag));
    if(Math.floor(Date.now()/1000)-time>120||time-Math.floor(Date.now()/1000)>30)throw Error('STALE_BLOCK');
    if(!verified.has(contracts.policy)){
      const hashes=await Promise.all(['hub','policy','legacy','oracle'].map(async key=>E.keccak256(await rpc('eth_getCode',[contracts[key],tag],signal))===CODE_HASHES[key]));
      const [hub,processor,circuit]=await Promise.all(['HUB','PROCESSOR','CIRCUIT_ID'].map(name=>call(contracts.policy,pi,name,[],tag,signal)));
      if(hashes.some(ok=>!ok)||!same(hub[0],contracts.hub)||!same(processor[0],contracts.processor)||circuit[0]!==1n)throw Error('CONTRACT_IDENTITY_MISMATCH');verified.add(contracts.policy);
    }
    const [b,a,legacy,legacyAllow,price,recipientOk]=await Promise.all([
      call(contracts.policy,pi,'budgets',[payer,token],tag,signal),call(contracts.policy,pi,'usesAllowlist',[payer,token],tag,signal),
      call(contracts.legacy,li,'budgets',[payer],tag,signal),call(contracts.legacy,li,'usesAllowlist',[payer],tag,signal),
      call(contracts.oracle,oi,'readPrice',[token],tag,signal).catch(()=>null),
      isAddress(recipient)?call(contracts.policy,pi,'recipientAllowed',[payer,token,recipient],tag,signal).then(v=>v[0]):null
    ]);
    const spent=Number(b[3])===Math.floor(time/86400)?b[2]:0n;
    const rule={singleLimit:decimal(b[0],decimals),dailyLimit:decimal(b[1],decimals),dailySpent:decimal(spent,decimals),whitelistOnly:a[0],recipientAllowed:recipientOk,frozen:b[4]};
    const quote=price&&price[0]>0n&&Number(price[1])<=time&&time-Number(price[1])<=3600?{usd:decimal(price[0],18),updatedAt:Number(price[1]),age:time-Number(price[1]),source:contracts.oracle}:null;
    let preflight={status:'WAIT',reason:'ENTER_AMOUNT'};
    try{const n=units(amount,decimals);if(n>0n&&isAddress(recipient)&&!same(recipient,ZERO)){try{const q=await call(contracts.policy,pi,'validate',[payer,token,recipient,n,'0x'+'0'.repeat(64),'0x'],tag,signal,contracts.hub);preflight={status:q[0]?'ALLOW':'REJECT',reason:q[0]?'ETH_CALL':'POLICY_FALSE'}}catch(e){if(signal?.aborted)throw e;preflight={status:e.revert?'REJECT':'WAIT',reason:e.revert?'POLICY_REVERT':'RPC_UNAVAILABLE'}}}}catch(e){if(signal?.aborted)throw e}
    const current=await rpc('eth_getBlockByNumber',[tag,false],signal);if(current?.hash!==block.hash)throw Error('BLOCK_CHANGED');
    return {source:'mainnet',block:number,blockHash:block.hash,timestamp:time,readAt:Date.now(),payer,token,recipient,amount,rule,quote,preflight,contracts:{...contracts},legacy:{address:contracts.legacy,singleLimit:decimal(legacy[0],18),dailyLimit:decimal(legacy[1],18),dailySpent:decimal(Number(legacy[3])===Math.floor(time/86400)?legacy[2]:0n,18),whitelistOnly:legacyAllow[0],frozen:legacy[4],scope:'legacy aggregate rule; not used by current Hub payments'}};
  }
  return {rpc,snapshot,call,policyInterface:pi};
}
