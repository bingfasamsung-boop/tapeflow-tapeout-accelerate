// Backend reads only. Never retry a submitted wallet transaction through another RPC.
const READ_METHODS=new Set(['eth_chainId','eth_blockNumber','eth_getBalance','eth_getCode','eth_getStorageAt','eth_getBlockByNumber','eth_getBlockByHash','eth_getTransactionByHash','eth_getTransactionReceipt','eth_getTransactionCount','eth_call','eth_getLogs','eth_gasPrice','eth_maxPriorityFeePerGas','eth_feeHistory','eth_estimateGas']);
export function readRpcProvider(E,{chainId,urls,fetcher=fetch,now=Date.now,timeoutMs=8000,maxConcurrentReads=4,excludeEndpoint=()=>null}){
  if(![56,196].includes(chainId)||!Array.isArray(urls)||urls.length<2||urls.length>6||new Set(urls).size!==urls.length||urls.some(url=>!/^https:\/\//.test(url)))throw Error('主网需要至少两个独立 HTTPS 读取节点');
  if(!Number.isInteger(maxConcurrentReads)||maxConcurrentReads<1||maxConcurrentReads>8)throw Error('读取并发上限无效');
  if(typeof excludeEndpoint!=='function')throw Error('复核节点排除配置无效');
  const nodes=urls.map(url=>({url,verified:false,failures:0,cooldown:0,queue:Promise.resolve(),lastRequest:0,active:0,waiting:[]})),inflight=new Map();let preferred=0;
  async function query(node,payload){
    if(node.url.includes('gateway.tatum.io')){const wait=node.queue.then(async()=>{const delay=Math.max(0,350-(now()-node.lastRequest));if(delay)await new Promise(resolve=>setTimeout(resolve,delay));node.lastRequest=now();return doQuery(node,payload)});node.queue=wait.catch(()=>{});return wait}
    // Public readers have a bounded pool, not one serial request lane for
    // every catalog batch. A waiting request inherits the released slot.
    if(node.active>=maxConcurrentReads)await new Promise(resolve=>node.waiting.push(resolve));else node.active++;
    try{return await doQuery(node,payload)}finally{const next=node.waiting.shift();if(next)next();else node.active--}
  }
  async function doQuery(node,payload){
    const response=await fetcher(node.url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(timeoutMs)});
    if(!response.ok)throw Error('RPC HTTP '+response.status);
    const result=await response.json();
    if(!result||result.id!==payload.id||result.jsonrpc!=='2.0'||(!Object.hasOwn(result,'result')&&!result.error))throw Error('Invalid RPC response');
    return result;
  }
  async function send(payload){
    if(!READ_METHODS.has(payload.method))throw Error('该节点池仅允许读取；交易必须经用户钱包提交');
    const key=JSON.stringify([payload.method,payload.params]);
    if(inflight.has(key)){const value=await inflight.get(key);return {...value,id:payload.id}}
    const promise=(async()=>{
      // A witness must actively leave the primary's current endpoint after
      // failover. A sticky preferred endpoint must not keep both readers on
      // the same node indefinitely after other nodes recover.
      const order=nodes.map((_,i)=>(preferred+i)%nodes.length).filter(i=>nodes[i].url!==excludeEndpoint()),ready=order.filter(i=>nodes[i].cooldown<=now()),candidates=ready.length?ready:order.length?[order.reduce((a,b)=>nodes[a].cooldown<nodes[b].cooldown?a:b)]:[];
      let missingTransactionResult=null;
      for(const i of candidates){const node=nodes[i];if(node.url===excludeEndpoint())continue;try{
        if(!node.verified){const network=await query(node,{jsonrpc:'2.0',id:payload.id,method:'eth_chainId',params:[]});if(network.error||BigInt(network.result)!==BigInt(chainId))throw Error('RPC chain mismatch');node.verified=true}
        const result=await query(node,payload);
        if(node.url===excludeEndpoint())throw Error('RPC endpoint no longer independent');
        if(result.error){
          // Genuine contract reverts must not be hidden by failover or shown as successful.
          if(payload.method==='eth_call'&&(/revert/i.test(result.error.message||'')||result.error.code===3))return result;
          throw Error('RPC returned an error');
        }
        if(['eth_getTransactionByHash','eth_getTransactionReceipt'].includes(payload.method)&&result.result===null){
          // A pruned reader may omit an older mined transaction. Ask the other
          // verified readers before reporting it missing; never resend a write.
          missingTransactionResult=result;node.failures=0;node.cooldown=0;continue;
        }
        if(['eth_getTransactionByHash','eth_getTransactionReceipt'].includes(payload.method)&&result.result?.to==='')result.result.to=null;
        node.failures=0;node.cooldown=0;preferred=i;return result;
      }catch{node.verified=false;node.failures++;node.cooldown=now()+Math.min(120000,5000*2**Math.min(node.failures-1,5))}}
      if(missingTransactionResult)return missingTransactionResult;
      throw Error('读取节点暂时不可用，正在自动恢复；链上结果尚未确认，请勿重复提交交易');
    })();inflight.set(key,promise);try{return await promise}finally{inflight.delete(key)}
  }
  const provider=new class extends E.JsonRpcProvider{
    async _send(payload){return Promise.all((Array.isArray(payload)?payload:[payload]).map(send))}
  }(urls[0],chainId,{staticNetwork:true,cacheTimeout:500,batchMaxCount:1});
  provider.rpcHealth=()=>({chainId,activeIndex:preferred,nodes:nodes.map((n,i)=>({index:i,failures:n.failures,coolingDown:n.cooldown>now()}))});
  // Internal only, never exposed by the API. Detect when failover would make
  // the primary and witness the same endpoint rather than two confirmations.
  provider.rpcEndpointId=()=>nodes[preferred].url;
  return provider;
}
