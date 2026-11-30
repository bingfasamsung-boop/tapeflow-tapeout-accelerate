(function(root){
  "use strict";
  function createPayment({baseUrl="https://tapeflow.world/",chainId=56,token="native",recipient,amount,orderId="",useHub=true}){
    const E=root.ethers,A=root.TapeFlowAdvanced,url=new URL(baseUrl);
    if(![56,196].includes(Number(chainId)))throw Error("仅支持 BSC / X Layer");
    if(url.protocol!=="https:"&&!(url.protocol==="http:"&&["localhost","127.0.0.1"].includes(url.hostname)))throw Error("付款入口必须使用 HTTPS");
    const payload={v:1,chainId:Number(chainId),token:token==="native"?E.ZeroAddress:E.getAddress(token),recipient:A.address(recipient),memo:String(orderId).slice(0,128),useHub:!!useHub};
    if(amount!==undefined&&String(amount).trim()){if(!/^\d+(?:\.\d+)?$/.test(String(amount))||!/[1-9]/.test(String(amount)))throw Error("金额不正确");payload.amount=String(amount)}
    url.searchParams.set("network",Number(chainId)===56?"bsc":"xlayer");
    const bytes=new TextEncoder().encode(JSON.stringify(payload));let s="";bytes.forEach(b=>s+=String.fromCharCode(b));
    url.hash="request="+btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");return url.href;
  }
  root.TapeFlowMerchant=Object.freeze({version:"1.0.0",createPayment,verifyPayment:(provider,order)=>root.TapeFlowAdvanced.verifyTransfer(provider,order)});
})(globalThis);
