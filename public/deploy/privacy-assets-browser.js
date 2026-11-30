(async()=>{
  'use strict';const E=window.ethers,C=window.TapeFlowPrivacyAssetPlan,B=window.TAPEFLOW_PRIVACY_ASSET_PLANS,H=window.TAPEFLOW_PRIVACY_ASSET_PLAN_HASH,$=id=>document.getElementById(id);
  const key='tapeflow-privacy-assets-'+H,done=new Set();let progress={},provider,signer,busy=false;
  try{progress=JSON.parse(localStorage.getItem(key)||'{}')}catch{}
  $('network').value=localStorage.getItem(key+'-network')==='196'?'196':'56';$('plan-hash').textContent=H;
  const chainPlans=()=>B.plans.filter(p=>p.chainId===Number($('network').value));
  const recordFor=p=>({...Object.fromEntries(['poseidonT3','poseidonT4'].map(n=>[n,{address:p[n]}])),...(progress[p.id]||{})});
  const save=()=>localStorage.setItem(key,JSON.stringify(progress));
  const log=s=>{$('log').textContent+='\n'+new Date().toLocaleTimeString()+' '+s};
  const task=()=>{for(const p of chainPlans())for(const step of p.steps)if(!done.has(p.id+':'+step))return{p,step};return null};
  const label=(p,s)=>p.symbol+' · '+(s==='pool'?'部署资金池':'登记资金池与费率');
  function render(){
    const p=chainPlans()[0];$('parameters').replaceChildren();
    for(const [name,value] of [['当前网络',p.chainName+' · '+p.chainId],['管理钱包',p.owner],['现有 EntryPoint',p.entrypoint],...chainPlans().map(a=>[a.symbol+' 资产',a.nativePool?'原生币':a.asset+' · '+a.decimals+' 位精度'])]){const d=document.createElement('div');d.textContent=name+'：'+value;$('parameters').append(d)}
    $('steps').replaceChildren();for(const plan of B.plans)for(const step of plan.steps){const r=progress[plan.id]?.[step],row=document.createElement('div');row.className='row';row.textContent=(done.has(plan.id+':'+step)?'✓ ':'')+plan.chainName+' · '+label(plan,step)+(r?.address?' · '+r.address:'');if(r?.hash){const a=document.createElement('a');a.href=plan.explorer+'/tx/'+r.hash;a.target='_blank';a.rel='noopener noreferrer';a.textContent=' 查看交易';row.append(a)}$('steps').append(row)}
    $('next').disabled=busy||!signer||!$('ack').checked||!task();$('network').disabled=busy;
    for(const id of ['connect','export'])$(id).disabled=busy;
    for(const id of ['refresh','recover','retry-reverted'])$(id).disabled=busy||!provider;
  }
  function makeProvider(p){const req=new E.FetchRequest(p.rpcUrls[0]);req.timeout=20000;return new E.JsonRpcProvider(req,p.chainId,{batchMaxCount:1,cacheTimeout:-1})}
  async function guard(){const p=chainPlans()[0];if(!signer||!C.same(await signer.getAddress(),p.owner))throw Error('请连接指定管理钱包');const [accounts,chain]=await Promise.all([window.ethereum.request({method:'eth_accounts'}),window.ethereum.request({method:'eth_chainId'})]);if(!C.same(accounts[0],p.owner)||Number(BigInt(chain))!==p.chainId)throw Error('钱包账户或网络已经变化，请重新连接');for(const plan of chainPlans())await C.verifyDependencies(provider,plan)}
  async function refresh(){
    for(const p of chainPlans()){
      for(const s of p.steps)done.delete(p.id+':'+s);
      const r=recordFor(p);for(const s of p.steps){if(!r[s]?.hash)break;await C.verifyRecord(provider,p,s,r);done.add(p.id+':'+s);progress[p.id]={pool:r.pool,register:r.register};save()}
    }
    render();await estimate();
  }
  async function estimate(){
    const t=task();if(!t){$('estimate').textContent='当前链 4 笔交易已核验。请完成另一条链，然后下载结果。';$('state').textContent='资金池登记完成；网站存款入口仍待服务配置及验收。';return}
    const {p,step}=t,r=recordFor(p);if(r[step]?.hash)throw Error('已有交易需先核对，不可重复提交');if(r[step]?.attempt)throw Error('上次提交结果不明确。请提供钱包交易哈希恢复记录；nonce '+r[step].attempt.nonce);
    const entry=new E.Contract(p.entrypoint,p.entrypointAbi,provider),cfg=await entry.assetConfig(p.asset);if(!C.same(cfg.pool,E.ZeroAddress))throw Error('该资产已有登记资金池，停止重复部署，请交回记录核查');
    const tx=await C.transaction(p,step,r),gas=await provider.estimateGas({...tx,from:p.owner}),fee=await provider.getFeeData(),price=fee.gasPrice;if(!price)throw Error('无法读取 Gas 报价');
    const gasLimit=gas*125n/100n,balance=await provider.getBalance(p.owner);
    $('estimate').textContent='下一步：'+label(p,step)+'；当前报价预计约 '+E.formatEther(gasLimit*price)+' '+p.nativeSymbol+'（含 25% gasLimit 余量）；钱包余额 '+E.formatEther(balance)+' '+p.nativeSymbol;
    if(balance<gasLimit*price)throw Error('管理钱包原生 Gas 余额不足');return{tx,gasLimit,gasPrice:price};
  }
  async function connect(){
    if(!window.ethereum)throw Error('请用钱包 DApp 浏览器或已安装钱包扩展的浏览器打开');
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(B)));if(Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('')!==H)throw Error('部署计划哈希不匹配');
    const p=chainPlans()[0];await window.ethereum.request({method:'eth_requestAccounts'});if(Number(BigInt(await window.ethereum.request({method:'eth_chainId'})))!==p.chainId)await window.ethereum.request({method:'wallet_switchEthereumChain',params:[{chainId:p.chainHex}]});
    const wallet=new E.BrowserProvider(window.ethereum,'any',{cacheTimeout:-1});signer=await wallet.getSigner();provider?.destroy();provider=makeProvider(p);await guard();$('wallet').textContent='已连接：'+await signer.getAddress();await refresh();log('钱包、合约依赖、资产精度及部署计划核验通过');
  }
  async function next(){
    if(busy||!signer||!$('ack').checked)return;busy=true;render();try{
      await guard();await refresh();const t=task();if(!t)return;const {p,step}=t,prepared=await estimate();await guard();
      const nonce=await provider.getTransactionCount(p.owner,'pending');progress[p.id]||={};progress[p.id][step]={attempt:{nonce,startedAt:new Date().toISOString()}};save();log('等待你确认：'+label(p,step));
      let sent;try{sent=await signer.sendTransaction({...prepared.tx,nonce,gasLimit:prepared.gasLimit,gasPrice:prepared.gasPrice})}catch(e){if(e.code==='ACTION_REJECTED'||e.code===4001||e.info?.error?.code===4001){delete progress[p.id][step];save()}throw e}
      progress[p.id][step]={hash:sent.hash};save();render();log('已提交 '+sent.hash);await provider.waitForTransaction(sent.hash,2,180000);const r=recordFor(p);await C.verifyRecord(provider,p,step,r);progress[p.id]={pool:r.pool,register:r.register};save();await refresh();log(label(p,step)+' 核验通过');
    }finally{busy=false;render()}
  }
  async function reconcile(){const t=task();if(!t||!provider)throw Error('请先连接钱包');const {p,step}=t,hash=$('recover-hash').value.trim(),r=recordFor(p);if(!r[step]?.attempt||r[step]?.hash)throw Error('没有需要补充哈希的未确定交易');if(!/^0x[0-9a-f]{64}$/i.test(hash))throw Error('需要完整交易哈希');await guard();const candidate={...r,[step]:{hash}};await C.verifyRecord(provider,p,step,candidate);progress[p.id]={pool:candidate.pool,register:candidate.register};save();await refresh();log('交易内容核验通过，记录已恢复')}
  async function retryReverted(){const t=task();if(!t||!provider)throw Error('请先连接钱包');const r=recordFor(t.p)[t.step];if(!r?.hash)throw Error('没有待核对交易');await guard();const receipt=await provider.getTransactionReceipt(r.hash);if(!receipt||receipt.status!==0)throw Error('只能清除链上明确回滚的交易');const block=await provider.getBlock(receipt.blockNumber);if(!block||!C.same(block.hash,receipt.blockHash))throw Error('区块发生重组');if(!confirm('交易已回滚且已消耗 Gas。清除该步骤记录后可重新确认，继续？'))return;delete progress[t.p.id][t.step];save();await refresh()}
  async function exportResult(){
    const verified={};let complete=true;
    for(const p of B.plans){const read=makeProvider(p);try{await C.verifyDependencies(read,p);const r=recordFor(p);verified[p.id]={chainId:p.chainId,asset:p.asset,symbol:p.symbol,decimals:p.decimals,entrypoint:p.entrypoint,minimumDeposit:p.minimumDeposit,depositFeeBps:p.depositFeeBps,withdrawFeeBps:p.withdrawFeeBps,maxWithdrawFeeBps:p.maxWithdrawFeeBps,records:{}};for(const s of p.steps){if(!r[s]?.hash){complete=false;break}await C.verifyRecord(read,p,s,r);verified[p.id].records[s]=r[s];done.add(p.id+':'+s)}}finally{read.destroy()}}
    const result={schema:B.schema,planHash:H,owner:B.plans[0].owner,complete,assets:verified},url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='tapeflow-privacy-assets-deployment.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);$('state').textContent=complete?'全部 8 笔交易已核验。请把 JSON 发回聊天配置并验收服务。':'已下载部分进度；请继续完成其余交易。';log('下载部署结果；完整：'+complete);
  }
  const fail=e=>{const m=e.shortMessage||e.message;$('state').textContent=m;$('state').className='bad';log(m);render()};
  const run=f=>async()=>{if(busy)return;busy=true;render();try{await f()}catch(e){fail(e)}finally{busy=false;render()}};
  $('connect').onclick=run(connect);$('refresh').onclick=run(refresh);$('next').onclick=()=>next().catch(fail);$('recover').onclick=run(reconcile);$('retry-reverted').onclick=run(retryReverted);$('export').onclick=run(exportResult);$('ack').onchange=render;
  $('network').onchange=()=>{localStorage.setItem(key+'-network',$('network').value);signer=undefined;provider?.destroy();provider=undefined;$('ack').checked=false;$('wallet').textContent='请连接当前链管理钱包';$('estimate').textContent='连接后读取部署 Gas 报价。';render()};
  for(const event of ['accountsChanged','chainChanged'])window.ethereum?.on?.(event,()=>{signer=undefined;$('wallet').textContent='钱包已变化，请重新连接核验';render()});render();
})();
