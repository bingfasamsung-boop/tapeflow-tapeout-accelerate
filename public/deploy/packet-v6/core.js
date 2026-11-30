(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory;else root.TapeFlowPacketV6Deployment=factory(root.ethers)})(globalThis,function(E){
 'use strict';const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
 async function transaction(bundle,plan){return new E.ContractFactory(bundle.artifact.abi,bundle.artifact.bytecode).getDeployTransaction(plan.authorizer,plan.feeRecipient)}
 function matchesRuntime(bundle,actual){
  let expected=bundle.artifact.runtime.toLowerCase(),code=actual.toLowerCase();if(code==='0x'||expected.length!==code.length)return false;
  for(const slots of Object.values(bundle.artifact.immutableReferences))for(const slot of slots){const start=2+slot.start*2,end=start+slot.length*2,zero='0'.repeat(slot.length*2);expected=expected.slice(0,start)+zero+expected.slice(end);code=code.slice(0,start)+zero+code.slice(end)}return expected===code;
 }
 async function dependencies(provider,plan){
  if(Number((await provider.getNetwork()).chainId)!==plan.chainId)throw Error('部署网络不匹配');
  if(!same(E.keccak256(await provider.getCode(plan.previousHub)),plan.previousRuntimeHash))throw Error('现有 V5 合约代码已变化');
  const old=new E.Contract(plan.previousHub,['function CLAIM_AUTHORIZER() view returns(address)','function FEE_RECIPIENT() view returns(address)','function CLAIM_POLICY_VERSION() view returns(uint256)'],provider);
  const [a,f,v]=await Promise.all([old.CLAIM_AUTHORIZER(),old.FEE_RECIPIENT(),old.CLAIM_POLICY_VERSION()]);if(!same(a,plan.authorizer)||!same(f,plan.feeRecipient)||v!==5n)throw Error('签发地址或费用地址不匹配');
 }
 async function verify(provider,bundle,plan,record,{confirmations=2}={}){
  if(!/^0x[0-9a-f]{64}$/i.test(record?.hash||''))throw Error('需要完整部署交易哈希');await dependencies(provider,plan);
  const [tx,r]=await Promise.all([provider.getTransaction(record.hash),provider.getTransactionReceipt(record.hash)]);if(!r)throw Error('交易仍待确认，不可重复部署');if(r.status!==1)throw Error('部署交易已回滚');
  const b=await provider.getBlock(r.blockNumber);if(!b||!same(b.hash,r.blockHash))throw Error('部署区块发生重组');if((await provider.getBlockNumber())-r.blockNumber+1<confirmations)throw Error('部署交易确认数不足，请稍后核验');
  const expected=await transaction(bundle,plan);if(!tx||!same(tx.from,plan.owner)||tx.to!==null||!same(tx.data,expected.data)||tx.value!==0n)throw Error('部署交易发送者、内容或金额不匹配');
  const address=E.getCreateAddress({from:tx.from,nonce:tx.nonce});if(!same(address,r.contractAddress)||!matchesRuntime(bundle,await provider.getCode(address)))throw Error('新合约地址或运行代码不匹配');
  const c=new E.Contract(address,bundle.artifact.abi,provider),[a,f,policy,multi,maximum]=await Promise.all([c.CLAIM_AUTHORIZER(),c.FEE_RECIPIENT(),c.CLAIM_POLICY_VERSION(),c.MULTI_DIRECTED_VERSION(),c.MAX_DIRECTED_RECIPIENTS()]);
  if(!same(a,plan.authorizer)||!same(f,plan.feeRecipient)||policy!==5n||multi!==1n||maximum!==100n)throw Error('新合约不可修改参数不匹配');
  return {hash:record.hash,address,blockNumber:r.blockNumber,chainId:plan.chainId,authorizer:a,feeRecipient:f};
 }
 return Object.freeze({transaction,matchesRuntime,dependencies,verify,same});
});
