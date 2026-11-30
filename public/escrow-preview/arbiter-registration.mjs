export async function registerMainnetPair({s,E,C,api,toast}){
  const identity=s.identity,wallet=s.wallet,chainId=s.chainId,key=C.bytesToHex(identity.publicKey),same=(a,b)=>a.toLowerCase()===b.toLowerCase();
  if(!s.signer)throw new Error('主网公钥登记需真实钱包确认');
  const targets=[s.meta.funding?.[chainId],s.meta.doubleFunding?.[chainId]].filter(Boolean);
  for(const c of targets){
    if(identity!==s.identity||wallet!==s.wallet||chainId!==s.chainId||!same(await s.signer.getAddress(),wallet)||Number((await s.signer.provider.getNetwork()).chainId)!==c.rpcChainId)throw new Error('钱包或网络已改变，停止登记');
    const {abi}=await api('/funding/abi'+(c.supportsDoubleEscrow?'?mode=double':'')),ct=new E.Contract(c.contract,abi,s.signer),storage='tf-arbiter-registration:'+chainId+':'+wallet.toLowerCase()+':'+c.contract.toLowerCase();
    if(c.mode!=='mainnet'||E.keccak256(await s.signer.provider.getCode(c.contract))!==c.codeHash||!same(await ct.defaultArbiter(),c.defaultArbiter)||!same(await ct.FEE_RECIPIENT(),c.feeRecipient))throw new Error('登记目标合约或参数不匹配');
    const old=await ct.inboxPublicKey(wallet);
    if(old!==E.ZeroHash){if(!same(old,key))throw new Error('已登记公钥与当前解密身份不同，不能覆盖；请用原钱包签名身份');const confirmed=await api('/funding/arbiter-key?wallet='+wallet+(c.supportsDoubleEscrow?'&mode=double':''));if(!confirmed.registered||!same(confirmed.publicKey,key))throw new Error('公钥登记尚待充分确认，请稍后查询；不会重复发送');localStorage.removeItem(storage);continue}
    const pending=JSON.parse(localStorage.getItem(storage)||'null');
    if(pending){
      if(!pending.hash)throw new Error('上一笔登记结果不确定；请先在钱包活动记录核对，不会重复发送。合约：'+c.contract);
      const r=await s.signer.provider.getTransactionReceipt(pending.hash);
      if(!r||await r.confirmations()<c.confirmations)throw new Error('登记交易尚待确认，请稍后重试查询：'+pending.hash);
      if(r.status!==1){localStorage.removeItem(storage);throw new Error('上一笔登记交易未成功，请核对原因后再申请')}
      throw new Error('登记交易已确认，但节点未同步公钥，请稍后查询；不会重复发送');
    }
    const nonce=await s.signer.provider.getTransactionCount(wallet,'pending');
    if(nonce!==await s.signer.provider.getTransactionCount(wallet,'latest'))throw new Error('钱包还有待确认交易，请先处理，避免重复 nonce');
    await ct.registerInboxKey.staticCall(key);
    const intent={chainId,wallet,contract:c.contract,publicKey:key,nonce,status:'unknown'};localStorage.setItem(storage,JSON.stringify(intent));
    let tx;try{tx=await ct.registerInboxKey(key,{nonce})}catch(e){if(e.code==='ACTION_REJECTED'||e.code===4001)localStorage.removeItem(storage);throw e}
    intent.hash=tx.hash;intent.status='pending';localStorage.setItem(storage,JSON.stringify(intent));toast((c.supportsDoubleEscrow?'双压':'单压')+'公钥登记已提交，等待链上确认：'+tx.hash);
    await tx.wait(c.confirmations);
    const status=await api('/funding/arbiter-key?wallet='+wallet+(c.supportsDoubleEscrow?'&mode=double':''));
    if(!status.registered||!same(status.publicKey,key))throw new Error('交易已确认，后台公钥核验尚未完成；请稍后查询，不要重复发送');
    localStorage.removeItem(storage);
  }
  toast('本链单压、双压仲裁公钥已登记；争议证据仍需交易方授权');
}

// Public contract data only. A registered key is not a private API login,
// message-signing delegation, evidence grant or permission to adjudicate.
export const registrationABI=[
  'function defaultArbiter() view returns (address)',
  'function FEE_RECIPIENT() view returns (address)',
  'function inboxPublicKey(address) view returns (bytes32)',
  'function registerInboxKey(bytes32)'
];
export async function readRegistrationKey({E,provider,wallet,chainId,config:c}){
  if(!E.isAddress(wallet)||c.mode!=='mainnet'||Number(c.rpcChainId)!==chainId||Number((await provider.getNetwork()).chainId)!==chainId||!Number.isInteger(c.confirmations)||c.confirmations<3)throw Error('仲裁登记网络或确认规则不匹配');
  const head=await provider.getBlockNumber(),checkedBlock=Math.max(0,head-c.confirmations+1);
  if(E.keccak256(await provider.getCode(c.contract,checkedBlock))!==c.codeHash)throw Error('仲裁登记合约代码未通过核验');
  const ct=new E.Contract(c.contract,registrationABI,provider),publicKey=await ct.inboxPublicKey(wallet,{blockTag:checkedBlock});
  if(!/^0x[0-9a-f]{64}$/i.test(publicKey))throw Error('仲裁登记公钥读取无效');
  return {wallet,contract:c.contract,registered:publicKey!==E.ZeroHash,publicKey:publicKey===E.ZeroHash?null:publicKey,checkedBlock,confirmed:true};
}
