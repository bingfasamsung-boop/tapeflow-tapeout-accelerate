(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory;else root.TapeFlowPrivacyAssetPlan=factory(root.ethers)})(globalThis,function(E){
  'use strict';
  const OWNER='0xb19546dff01e856fb3f010c267a7b1c60363cf8a4664e21cc89c26224620214e';
  const SLOT='0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
  const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
  function linked(code,references,records){
    let result=code.startsWith('0x')?code:'0x'+code;
    const addresses={PoseidonT3:records.poseidonT3.address,PoseidonT4:records.poseidonT4.address};
    for(const file of Object.values(references||{}))for(const [name,slots] of Object.entries(file))for(const slot of slots){
      if(!E.isAddress(addresses[name]||'')||slot.length!==20)throw Error('库地址或槽位错误');
      const start=2+slot.start*2;result=result.slice(0,start)+addresses[name].slice(2).toLowerCase()+result.slice(start+40);
    }
    return result;
  }
  async function transaction(plan,key,records){
    if(key==='register')return{to:plan.entrypoint,data:new E.Interface(plan.entrypointAbi).encodeFunctionData('registerPool',[plan.asset,records.pool.address,BigInt(plan.minimumDeposit),plan.depositFeeBps,plan.maxWithdrawFeeBps]),value:0n};
    if(key!=='pool')throw Error('未知部署步骤');
    const args=[plan.entrypoint,plan.withdrawal,plan.ragequit];if(!plan.nativePool)args.push(plan.asset);
    return new E.ContractFactory(plan.poolArtifact.abi,linked(plan.poolArtifact.bytecode,plan.poolArtifact.creationLinks,records)).getDeployTransaction(...args);
  }
  function matchesRuntime(plan,records,actual){
    const a=plan.poolArtifact;let expected=linked(a.runtime,a.runtimeLinks,records).toLowerCase(),code=actual.toLowerCase();
    if(code==='0x'||code.length!==expected.length)return false;
    for(const slots of Object.values(a.immutableReferences||{}))for(const slot of slots){
      const start=2+slot.start*2,end=start+slot.length*2;
      expected=expected.slice(0,start)+'0'.repeat(slot.length*2)+expected.slice(end);code=code.slice(0,start)+'0'.repeat(slot.length*2)+code.slice(end);
    }
    return expected===code;
  }
  async function verifyDependencies(provider,plan){
    if(Number((await provider.getNetwork()).chainId)!==plan.chainId)throw Error('当前网络与部署计划不匹配');
    for(const [name,dep] of Object.entries(plan.verifiedDependencies)){
      if(!same(dep.address,plan[name])||!same(E.keccak256(await provider.getCode(dep.address)),dep.runtimeHash))throw Error('主网依赖字节码不匹配：'+name);
    }
    if(!same('0x'+(await provider.getStorage(plan.entrypoint,SLOT)).slice(-40),plan.implementation))throw Error('EntryPoint 代理实现已变化');
    const entry=new E.Contract(plan.entrypoint,plan.entrypointAbi,provider);
    if(!await entry.hasRole(OWNER,plan.owner))throw Error('钱包没有资金池登记权限');
    if(!plan.nativePool){const token=new E.Contract(plan.asset,['function symbol() view returns(string)','function decimals() view returns(uint8)'],provider);if(await token.symbol()!==plan.symbol||Number(await token.decimals())!==plan.decimals)throw Error('代币名称或精度不匹配')}
  }
  async function verifyRecord(provider,plan,key,records){
    if(Number((await provider.getNetwork()).chainId)!==plan.chainId)throw Error('交易核验网络错误');
    const record=records[key];if(!record?.hash)return false;
    const [tx,receipt]=await Promise.all([provider.getTransaction(record.hash),provider.getTransactionReceipt(record.hash)]);
    if(!receipt)throw Error('交易仍待确认，不可重复提交：'+record.hash);
    if(receipt.status!==1)throw Error('交易已回滚，请先核对');
    const block=await provider.getBlock(receipt.blockNumber);if(!block||!same(block.hash,receipt.blockHash))throw Error('交易区块发生重组');
    if(!tx||!same(tx.from,plan.owner))throw Error('交易发送者错误');
    const expected=await transaction(plan,key,records);
    if(!same(tx.to||'',expected.to||'')||!same(tx.data,expected.data)||BigInt(tx.value)!==BigInt(expected.value||0))throw Error('交易目标、内容或金额不匹配');
    if(key==='pool'){
      const address=E.getCreateAddress({from:tx.from,nonce:tx.nonce});if(!same(address,receipt.contractAddress))throw Error('池地址不匹配');
      record.address=address;if(!matchesRuntime(plan,records,await provider.getCode(address)))throw Error('资金池运行字节码不匹配');
      const c=new E.Contract(address,plan.poolArtifact.abi,provider);
      const [entry,w,r,a,dead]=await Promise.all([c.ENTRYPOINT(),c.WITHDRAWAL_VERIFIER(),c.RAGEQUIT_VERIFIER(),c.ASSET(),c.dead()]);
      if(!same(entry,plan.entrypoint)||!same(w,plan.withdrawal)||!same(r,plan.ragequit)||!same(a,plan.asset)||dead)throw Error('资金池不可修改参数不匹配');
    }else{
      const entry=new E.Contract(plan.entrypoint,plan.entrypointAbi,provider),pool=new E.Contract(records.pool.address,plan.poolArtifact.abi,provider),cfg=await entry.assetConfig(plan.asset);
      if(!same(cfg.pool,records.pool.address)||cfg.minimumDepositAmount!==BigInt(plan.minimumDeposit)||cfg.vettingFeeBPS!==BigInt(plan.depositFeeBps)||cfg.maxRelayFeeBPS!==BigInt(plan.maxWithdrawFeeBps)||!same(await entry.scopeToPool(await pool.SCOPE()),records.pool.address))throw Error('资金池登记或费率不匹配');
    }
    record.blockNumber=receipt.blockNumber;return true;
  }
  return Object.freeze({transaction,matchesRuntime,verifyDependencies,verifyRecord,same});
});
