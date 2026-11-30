(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory;else root.TapeFlowBscPlan=factory(root.ethers)})(globalThis,function(E){
  'use strict';
  const POSTMAN='0xfc84ade01695dae2ade01aa4226dc40bdceaf9d5dbd3bf8630b1dd5af195bbc5';
  const OWNER='0xb19546dff01e856fb3f010c267a7b1c60363cf8a4664e21cc89c26224620214e';
  const IMPLEMENTATION_SLOT='0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
  const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
  const hex=value=>value.startsWith('0x')?value:'0x'+value;
  function linked(code,references,addresses){
    let result=hex(code);
    for(const file of Object.values(references||{}))for(const [library,slots] of Object.entries(file)){
      const address=addresses[library];if(!E.isAddress(address||''))throw Error('缺少已核验的库 '+library);
      for(const slot of slots){if(slot.length!==20)throw Error('不支持的库槽位');const start=2+slot.start*2;result=result.slice(0,start)+address.slice(2).toLowerCase()+result.slice(start+40)}
    }
    return result;
  }
  function libraries(records){return{PoseidonT3:records.poseidonT3?.address,PoseidonT4:records.poseidonT4?.address}}
  function parameters(plan,key,records){
    switch(key){
      case 'budget':return[plan.hub];case 'lock':return[plan.oracle];
      case 'entrypoint':return[records.implementation?.address,new E.Interface(plan.artifacts.implementation.abi).encodeFunctionData('initialize',[plan.owner,plan.gasWallet])];
      case 'pool':return[records.entrypoint?.address,records.withdrawal?.address,records.ragequit?.address,plan.bem];
      default:return[];
    }
  }
  async function transaction(plan,key,records){
    if(key==='register')return{to:records.entrypoint?.address,data:new E.Interface(plan.artifacts.implementation.abi).encodeFunctionData('registerPool',[plan.bem,records.pool?.address,BigInt(plan.minimumDeposit),plan.depositFeeBps,plan.maxWithdrawFeeBps]),value:0n};
    const a=plan.artifacts[key];if(!a)throw Error('未知部署步骤');
    return new E.ContractFactory(a.abi,linked(a.bytecode,a.creationLinks,libraries(records))).getDeployTransaction(...parameters(plan,key,records));
  }
  function matchesRuntime(plan,key,records,actual){
    const a=plan.artifacts[key];let expected=linked(a.runtime,a.runtimeLinks,libraries(records)).toLowerCase(),code=actual.toLowerCase();
    // Solidity library constructors patch the leading PUSH20 with their own
    // deployment address. Check that exact address; do not mask the slot.
    if(['poseidonT3','poseidonT4'].includes(key)){
      if(!expected.startsWith('0x73'+'0'.repeat(40))||!E.isAddress(records[key]?.address||''))return false;
      expected=expected.slice(0,4)+records[key].address.slice(2).toLowerCase()+expected.slice(44);
    }
    if(code==='0x'||expected.length!==code.length)return false;
    for(const slots of Object.values(a.immutableReferences||{}))for(const slot of slots){const start=2+slot.start*2,end=start+slot.length*2;expected=expected.slice(0,start)+'0'.repeat(slot.length*2)+expected.slice(end);code=code.slice(0,start)+'0'.repeat(slot.length*2)+code.slice(end)}
    return expected===code;
  }
  async function verifyBindings(provider,plan,key,records){
    const address=records[key]?.address;
    if(key==='budget'){const c=new E.Contract(address,plan.artifacts.budget.abi,provider);if(!same(await c.HUB(),plan.hub))throw Error('预算策略绑定错误')}
    if(key==='lock'){const c=new E.Contract(address,plan.artifacts.lock.abi,provider);if(!same(await c.ORACLE(),plan.oracle))throw Error('锁仓预言机绑定错误')}
    if(key==='entrypoint'){
      const slot=await provider.getStorage(address,IMPLEMENTATION_SLOT);if(!same('0x'+slot.slice(-40),records.implementation.address))throw Error('EntryPoint 代理实现不匹配');
      const c=new E.Contract(address,plan.artifacts.implementation.abi,provider);
      if(!await c.hasRole(OWNER,plan.owner)||!await c.hasRole(POSTMAN,plan.gasWallet))throw Error('EntryPoint 管理角色不匹配');
    }
    if(key==='pool'){
      const c=new E.Contract(address,plan.artifacts.pool.abi,provider);
      const [entry,withdrawal,ragequit,asset,dead]=await Promise.all([c.ENTRYPOINT(),c.WITHDRAWAL_VERIFIER(),c.RAGEQUIT_VERIFIER(),c.ASSET(),c.dead()]);
      if(!same(entry,records.entrypoint.address)||!same(withdrawal,records.withdrawal.address)||!same(ragequit,records.ragequit.address)||!same(asset,plan.bem)||dead)throw Error('资金池资产或合约绑定错误');
    }
  }
  async function verifyRecord(provider,plan,key,records){
    if(Number((await provider.getNetwork()).chainId)!==plan.chainId)throw Error('部署核验网络错误');
    const record=records[key];if(!record?.hash)return false;
    const [tx,receipt]=await Promise.all([provider.getTransaction(record.hash),provider.getTransactionReceipt(record.hash)]);
    if(!receipt)throw Error('已有交易仍待确认，请勿重新部署：'+record.hash);
    if(receipt.status!==1)throw Error('已有交易已回滚，需核对后清除该步骤记录');
    const block=await provider.getBlock(receipt.blockNumber);if(!block||!same(block.hash,receipt.blockHash))throw Error('部署区块发生重组');
    if(!tx||!same(tx.from,plan.owner))throw Error('部署交易发送者错误');
    const expected=await transaction(plan,key,records);
    if((tx.to||null)!==(expected.to||null)&&!same(tx.to,expected.to))throw Error('部署交易目标错误');
    if(!same(tx.data,expected.data)||BigInt(tx.value)!==BigInt(expected.value||0))throw Error('部署交易内容不匹配');
    if(key==='register'){
      const c=new E.Contract(records.entrypoint.address,plan.artifacts.implementation.abi,provider),p=new E.Contract(records.pool.address,plan.artifacts.pool.abi,provider);
      const config=await c.assetConfig(plan.bem);
      if(!same(config.pool,records.pool.address)||config.minimumDepositAmount!==BigInt(plan.minimumDeposit)||config.vettingFeeBPS!==BigInt(plan.depositFeeBps)||config.maxRelayFeeBPS!==BigInt(plan.maxWithdrawFeeBps)||!same(await c.scopeToPool(await p.SCOPE()),records.pool.address))throw Error('池登记参数错误');
    }else{
      const address=E.getCreateAddress({from:tx.from,nonce:tx.nonce});
      if(!same(address,receipt.contractAddress))throw Error('部署地址不匹配');
      record.address=address;
      if(!matchesRuntime(plan,key,records,await provider.getCode(address)))throw Error('链上运行字节码与编译版本不匹配');
      await verifyBindings(provider,plan,key,records);
    }
    record.blockNumber=receipt.blockNumber;return true;
  }
  async function verifyDependencies(provider,plan){
    if(Number((await provider.getNetwork()).chainId)!==plan.chainId)throw Error('依赖核验网络错误');
    for(const name of ['bem','hub','oracle']){
      const dependency=plan.verifiedDependencies?.[name];
      if(!dependency||!same(dependency.address,plan[name])||!same(E.keccak256(await provider.getCode(plan[name])),dependency.runtimeHash))throw Error('主网依赖字节码不匹配：'+name);
    }
  }
  return Object.freeze({transaction,matchesRuntime,verifyRecord,verifyBindings,verifyDependencies,same});
});
