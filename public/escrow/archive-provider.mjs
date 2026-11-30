// Some BSC archive gateways encode a creation transaction's `to` as an
// empty string, instead of JSON null. Normalize only that RPC representation;
// verification must still check the exact creation bytes, receipt and address.
export function archiveProvider(E,url){
  const request=new E.FetchRequest(url);request.timeout=15000;
  request.retryFunc=async()=>false;
  return new class extends E.JsonRpcProvider {
    async _send(payload){
      if(url.includes('gateway.tatum.io'))await new Promise(resolve=>setTimeout(resolve,350));
      const results=await super._send(payload),requests=Array.isArray(payload)?payload:[payload];
      for(const item of results){
        const request=requests.find(r=>r.id===item.id);
        if(['eth_getTransactionByHash','eth_getTransactionReceipt'].includes(request?.method)&&item.result?.to==='')item.result.to=null;
      }
      return results;
    }
  }(request,undefined,{staticNetwork:true,cacheTimeout:0,batchMaxCount:1});
}
