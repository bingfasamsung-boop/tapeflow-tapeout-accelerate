(function(root,factory){
  if(typeof module==="object"&&module.exports)module.exports=factory;
  else root.TapeFlowAdvanced=factory(root.ethers);
})(typeof globalThis!=="undefined"?globalThis:this,function(E){
  "use strict";
  const ZERO=E.ZeroAddress, transfer=new E.Interface(["event Transfer(address indexed from,address indexed to,uint256 value)"]);
  const payment=new E.Interface(["event Payment(address indexed payer,address indexed recipient,address indexed token,uint256 amount,bytes32 referenceId,address policy)"]);
  const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
  function address(value){const a=E.getAddress(String(value).trim());if(a===ZERO)throw Error("地址不能为零");return a}
  function amount(text,decimals,maxBits=128){
    const value=String(text??"").trim();
    if(!/^\d+(?:\.\d+)?$/.test(value)||!Number.isInteger(decimals)||decimals<0||decimals>36)throw Error("金额格式不正确");
    if((value.split(".")[1]||"").length>decimals)throw Error(`代币仅支持 ${decimals} 位小数`);
    const units=E.parseUnits(value,decimals);
    if(units<=0n||units>=(1n<<BigInt(maxBits)))throw Error("金额必须大于零，且不能超过合约上限");
    return units;
  }
  function deadline(value,now,minSeconds=120,maxSeconds=365*86400){
    const time=typeof value==="number"?value:Math.floor(new Date(value).getTime()/1000);
    if(!Number.isSafeInteger(time)||time<now+minSeconds||time>now+maxSeconds)throw Error(`时间需在链上当前时间 ${minSeconds} 秒后，且不超过 ${Math.floor(maxSeconds/86400)} 天`);
    return time;
  }
  async function token(provider,asset){
    if(same(asset,ZERO))return{address:ZERO,decimals:18,symbol:"Native"};
    const a=address(asset);if(await provider.getCode(a)==="0x")throw Error("目标链没有此代币合约");
    const c=new E.Contract(a,["function decimals() view returns(uint8)","function symbol() view returns(string)"],provider);
    const decimals=Number(await c.decimals());if(decimals>36)throw Error("不支持此代币精度");
    let symbol="ERC-20";try{symbol=String(await c.symbol()).slice(0,24)}catch{}
    return{address:a,decimals,symbol};
  }
  // Independent RPC receipt validation, not wallet/UI success text. Cross-chain
  // settlement remains payer-authorized, not a cryptographic bridge proof.
  async function verifyTransfer(provider,{chainId,txHash,recipient,token:asset=ZERO,minimumAmount,sender,confirmations=12,hub,referenceId,notBefore,notAfter}){
    if(!/^0x[0-9a-fA-F]{64}$/.test(txHash||""))throw Error("交易哈希格式不正确");
    if(Number((await provider.getNetwork()).chainId)!==Number(chainId))throw Error("RPC 网络与目标链不一致");
    const receipt=await provider.getTransactionReceipt(txHash);
    if(!receipt||Number(receipt.status)!==1)throw Error("交易不存在、未确认或执行失败");
    const latest=await provider.getBlockNumber(),count=latest-receipt.blockNumber+1;
    if(count<confirmations)throw Error(`目标链确认不足：${count}/${confirmations}`);
    const block=await provider.getBlock(receipt.blockNumber);
    if(!block||!same(block.hash,receipt.blockHash))throw Error("交易已发生重组，请重新核验");
    if(notBefore&&block.timestamp<notBefore)throw Error("交易早于此订单/意图");
    if(notAfter&&block.timestamp>notAfter)throw Error("交易超过订单截止时间");
    const tx=await provider.getTransaction(txHash);if(!tx)throw Error("无法读取交易");
    const payee=address(recipient),payer=sender?address(sender):tx.from;
    let received=0n,matchedReference=!referenceId;
    if(hub){
      if(!same(tx.to,hub))throw Error("交易不是发给指定 TapeFlow Hub");
      for(const log of receipt.logs){if(!same(log.address,hub))continue;try{const p=payment.parseLog(log);if(p&&same(p.args.recipient,payee)&&same(p.args.payer,payer)&&same(p.args.token,asset)&&(!referenceId||same(p.args.referenceId,referenceId))){received+=p.args.amount;matchedReference=true}}catch{}}
    }else if(same(asset,ZERO)){
      if(same(tx.to,payee)&&same(tx.from,payer))received=tx.value;
    }else{
      for(const log of receipt.logs){if(!same(log.address,asset))continue;try{const p=transfer.parseLog(log);if(p&&same(p.args.from,payer)&&same(p.args.to,payee))received+=p.args.value}catch{}}
    }
    if(!matchedReference||received<BigInt(minimumAmount)||received===0n)throw Error("收款地址、币种、付款人、订单号或到账金额不匹配");
    return{chainId:Number(chainId),txHash:receipt.hash||txHash,blockNumber:receipt.blockNumber,blockHash:receipt.blockHash,timestamp:block.timestamp,confirmations:count,sender:E.getAddress(payer),recipient:payee,token:E.getAddress(asset),amount:received.toString()};
  }
  function privacyQuote(input,{entrypoint,asset,recipient,amount:units,fixedFeeBPS,now=Date.now()}){
    const commitment=input?.feeCommitment,w=input?.withdrawal,fee=Number(input?.relayFeeBPS);
    if(!w||!commitment||!same(w.processooor,entrypoint)||!same(w.data,commitment.withdrawalData)||!/^0x[0-9a-fA-F]{192}$/.test(w.data||""))throw Error("隐私报价执行地址或数据不匹配");
    if(!same(commitment.asset,asset)||String(commitment.amount)!==String(units)||BigInt(commitment.extraGas||0)!==0n)throw Error("隐私报价资产、金额或附加 Gas 不匹配");
    if(!Number.isSafeInteger(fee)||fee<0||fee>500||(fixedFeeBPS!==undefined&&fee!==fixedFeeBPS))throw Error("隐私报价服务费不符合设定");
    const [payee,feeRecipient,encodedFee]=E.AbiCoder.defaultAbiCoder().decode(["address","address","uint256"],w.data);
    if(!same(payee,address(recipient))||encodedFee!==BigInt(fee))throw Error("隐私报价中的真实收款地址或费用与页面不一致");
    address(feeRecipient);
    const expiration=Number(commitment.expiration);
    if(!Number.isSafeInteger(expiration)||expiration<=now)throw Error("隐私签名报价已经过期");
    return{feeBPS:fee,feeRecipient:E.getAddress(feeRecipient)};
  }
  return Object.freeze({address,amount,deadline,token,verifyTransfer,privacyQuote,same});
});
