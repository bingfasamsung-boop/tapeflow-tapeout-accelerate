import {openMainnetChatAccount,setupGrantFor,runTapeSendSetup} from './tapesend-mainnet-browser.mjs';
import {importTyped,importCall} from './container-import-protocol.mjs';
import {mainSetupGrantFor,mainSetupSteps} from './main-wallet-tapesend-protocol.mjs';
import {runMainWalletSetup} from './main-wallet-tapesend-browser.mjs';
import {boundedSetupRequests} from './setup-request.mjs';
export function initTapeSendSetup({s,E,$,api,node,toast,handle,render,signTyped,requestTimeoutMs=30000}) {
  api=boundedSetupRequests(api,{timeoutMs:requestTimeoutMs});
  let quote=null,busy=false,opened=null,statusIdentity=null,checkedAt=0,statusRequest=0,pendingStatus=null,identityEpoch=0;
  let account=null,operation=null,accountIdentity=null;
  let importQuote=null,importOperation=null,loadBusy=false,activeMainWallet=false,completion=null;
  const dialog=$('tapesend-setup-dialog'),accept=$('tapesend-setup-accept');
  const locatorLabel=node('label','容器编号（例如 3057.0）'),locatorInput=node('input');locatorInput.id='tapesend-main-locator';locatorInput.placeholder='电路号.处理器号，例如 3057.0';locatorInput.maxLength=90;locatorInput.autocomplete='off';locatorLabel.append(locatorInput);$('tapesend-main-circuits').closest('label').before(locatorLabel);
  let mainDiscoveryKey=null,mainDiscoveryOffset=0;
  const loadingNote=node('small',undefined,'setup-loading-note');loadingNote.hidden=true;$('tapesend-setup-state').after(loadingNote);let loadingTimer=null;
  function checking(active){
    clearInterval(loadingTimer);loadingTimer=null;$('tapesend-setup-state').setAttribute('aria-busy',String(active));loadingNote.hidden=!active;
    if(!active)return;const started=Date.now(),tick=()=>{const seconds=Math.floor((Date.now()-started)/1000);loadingNote.textContent=(seconds?'已等待 '+seconds+' 秒 · ':'')+'正在读取链上归属和费用；不会购买或扣款。'};tick();loadingTimer=setInterval(tick,1000);
  }
  const mainnet=()=>s.meta?.tapeSendSetup?.mode==='mainnet-isolated';
  const mainAvailable=()=>Boolean(s.meta?.tapeSendSetup?.chains?.[s.chainId]?.mainWalletPerMessageAvailable);
  const mainMode=()=>mainnet()&&$('tapesend-main-mode').checked;
  const amount=v=>E.formatEther(v||'0')+(mainnet()?' ':' 测试 ')+(s.chainId===56?'BNB':'OKB');
  async function chatAccount(){
    const key=identity();if(account&&accountIdentity===key)return account;
    account?.lock();account=await openMainnetChatAccount(E,{secretKey:s.identity.secretKey,wallet:s.wallet,chainId:s.chainId});
    if(identity()!==key){account.lock();account=null;throw Error('钱包已切换，请重新解锁')}
    accountIdentity=key;return account;
  }
  const identity=()=>s.wallet&&s.identity?`${s.chainId}:${s.wallet.toLowerCase()}:${identityEpoch}`:null;
  function update(){
    if(s.chainId===196){$('open-tapesend').hidden=true;$('chat-open-tapesend').hidden=true;return}
    const known=statusIdentity===identity()&&opened!==null,b=$('open-tapesend'),entry=$('chat-open-tapesend');
    b.hidden=!s.wallet||!s.identity;b.disabled=busy;b.textContent=known&&opened?'TapeSend 已开通':'一键开通 TapeSend';
    const party=s.wallet&&s.order&&[s.order.buyer,s.order.seller].some(w=>w&&w.toLowerCase()===s.wallet.toLowerCase());
    entry.hidden=!party||!known||opened;entry.disabled=busy;
    $('tapesend-main-mode').disabled=busy||loadBusy||!mainAvailable();$('tapesend-isolated-mode').disabled=busy||loadBusy;
  }
  function reset(){identityEpoch++;checking(false);account?.lock();account=null;operation=null;accountIdentity=null;quote=null;completion=null;locatorInput.value='';mainDiscoveryKey=null;mainDiscoveryOffset=0;$('tapesend-main-circuits').value='';$('tapesend-main-id').value='';importQuote=null;importOperation=null;activeMainWallet=false;opened=null;statusIdentity=null;checkedAt=0;statusRequest++;pendingStatus=null;$('tapesend-funding-hash').value='';$('tapesend-funding-recovery').hidden=true;$('tapesend-separate-account').checked=false;$('tapesend-separate-field').hidden=true;$('tapesend-import-fields').hidden=true;$('tapesend-import-hash').value='';$('tapesend-main-mode').checked=false;$('tapesend-isolated-mode').checked=true;update()}
  function readiness(value){statusRequest++;opened=value;statusIdentity=identity();checkedAt=Date.now();update()}
  function armCompletion(mode){completion={identity:s.identity,wallet:s.wallet,chainId:s.chainId,mode}}
  function completionCurrent(){return completion&&completion.identity===s.identity&&completion.wallet===s.wallet&&completion.chainId===s.chainId}
  function closeCompleted(){completion=null;quote=null;if(dialog.open)dialog.close()}
  async function refresh({force=false}={}){
    if(s.chainId===196){update();return}
    const key=identity();if(!key||loadBusy)return update();
    if(!force&&statusIdentity===key&&Date.now()-checkedAt<30000)return update();
    if(pendingStatus?.key===key)return pendingStatus.promise;
    const request=++statusRequest,promise=(async()=>{
      try{
        // Read only: never create a quote, scan marketplace listings or buy on detection.
        const address=mainnet()?(await chatAccount()).metadata().address:null;
        const [isolated,main]=await Promise.all([s.meta.tapeSendSetup?.enabled?api('/tapesend/setup/status'+(address?'?account='+address:'')):Promise.resolve({ready:false}),mainAvailable()?api('/tapesend/main/status'):Promise.resolve({selected:false,ready:false})]);
        const result=main.selected?main:isolated;
        if(identity()!==key||request!==statusRequest)return;
        activeMainWallet=main.selected===true;opened=result.ready===true;statusIdentity=key;checkedAt=Date.now();update();
        // A delayed receipt may finish after the original run stopped polling.
        // Only close a user-started setup of this same wallet/network/mode.
        if(opened&&completionCurrent()&&completion.mode===(activeMainWallet?'main':'isolated')&&mainMode()===(completion.mode==='main')){closeCompleted();toast('TapeSend 已开通，链上容器与加密公钥已核验')}
      }catch{
        if(identity()!==key||request!==statusRequest)return;
        // An RPC failure is unknown, not proof that the wallet needs a purchase.
        opened=null;statusIdentity=key;checkedAt=Date.now();update();
      }finally{if(pendingStatus?.request===request)pendingStatus=null}
    })();pendingStatus={key,request,promise};return promise;
  }
  function transactions(rows=[]){$('tapesend-setup-transactions').replaceChildren(...rows.map(row=>{const el=node('div',undefined,'setup-transaction');el.append(node('b',row.step+' · '+(row.status==='confirmed'?'链上已确认':'待核验')),node('code',row.hash));return el}))}
  function row(label,value){const el=node('div',undefined,'setup-cost');el.append(node('span',label),node('b',value));return el}
  function progress(op){operation=op;const names={resource:'获取最小资源',create:'生成单枚电路',buy:'购买电路',open:'开通容器',key:'启用加密信箱'},next=mainSetupSteps(op.quote).find(step=>op.transactions[step]?.status!=='confirmed');transactions(Object.values(op.transactions).filter(t=>t.hash||t.transactionHash).map(t=>({step:names[t.step],hash:t.hash||t.transactionHash,status:t.status})));$('tapesend-setup-state').textContent=op.status==='ready'?'TapeSend 已开通，链上归属与加密公钥已核验。':'正在核验'+(names[next]||'原开通记录')+'；已完成的步骤会复用，不会重复付款或购买。'}
  async function loadMainWallet(){
    if(!mainAvailable())throw Error('主钱包模式尚未配置；可选择独立聊天账户');
    const key=identity(),locator=locatorInput.value.trim(),circuits=$('tapesend-main-circuits').value.trim(),tokenId=$('tapesend-main-id').value.trim(),options=locator?{locator}:circuits||tokenId?{circuits,tokenId}:{},scanKey=key+':'+JSON.stringify(options);
    if(mainDiscoveryKey!==scanKey){mainDiscoveryKey=scanKey;mainDiscoveryOffset=0}let result;
    // Small read-only pages can progress beyond high NFT IDs without a single
    // long request. An incomplete lookup cannot enable a purchase or signing.
    for(let page=0;page<8;page++){
      if(identity()!==key||!mainMode()||!dialog.open)return;
      result=await api('/tapesend/main/quote',{...options,...(!locator&&!circuits&&!tokenId?{discoveryOffset:mainDiscoveryOffset}:{})});
      if(identity()!==key)throw Error('钱包或网络已切换');if(!mainMode()||!dialog.open)return;
      if(!result.pendingDiscovery)break;const d=result.discovery;
      if(!Number.isSafeInteger(d?.nextOffset)||d.nextOffset<=mainDiscoveryOffset)throw Error('查询进度尚未确认；请用容器编号定位，不会购买');
      mainDiscoveryOffset=d.nextOffset;$('tapesend-setup-state').textContent='已确认钱包持有容器，自动查找中（已核验 '+d.scannedIds+' 个编号）；不会重复购买。';
    }
    if(result.pendingDiscovery){operation=null;quote=null;$('tapesend-setup-state').textContent='已确认你有容器；已核验 '+result.discovery.scannedIds+' 个编号，可继续自动查找或输入容器编号直接定位。不会重复购买。';$('tapesend-main-container-fields').querySelector('details').open=true;accept.disabled=true;accept.textContent='查找完成后启用';return}
    if(result.prior?.grant?.expiresAt<=Math.floor(Date.now()/1000)&&Object.values(result.prior.transactions).every(t=>['confirmed','failed'].includes(t.status))){result=await api('/tapesend/main/quote',{...options,renew:true});if(identity()!==key)throw Error('钱包或网络已切换')}
    operation=result.prior||null;quote=operation?operation.quote:result;const q=quote,ready=q.kind==='ready';
    mainDiscoveryOffset=0;if(q.candidate.tokenId&&Number.isSafeInteger(q.candidate.cpuIndex))locatorInput.value=q.candidate.tokenId+'.'+q.candidate.cpuIndex;
    $('tapesend-setup-state').textContent=ready?'使用现有主钱包容器，不购买、不转移。':operation?'继续原主钱包开通，查询原交易，不会重复付款。':q.kind==='create'||q.kind==='buy'?'购买低价可用容器，容器直接属于你的主钱包。':q.kind==='key'?'现有容器已开通；仅配置加密公钥，不再购买或收取开通费。':'已有主钱包容器，只完成必要的信箱开通。';
    $('tapesend-setup-costs').replaceChildren(row('网络',s.chainId===56?'BSC':'X Layer'),row('容器归属',s.wallet),...(q.candidate.tokenId?[row('容器编号',q.candidate.tokenId+'.'+q.candidate.cpuIndex)]:[]),row('容器获取费',amount(q.purchaseWei)),row('信箱开通费',amount(q.openWei)),row('开通 Gas 预算上限',amount(q.setupGasBudget)),row('平台额外开通费',amount(0)),row('最多支出',amount(q.maxTotalWei)));
    $('tapesend-setup-detail').textContent='容器保留在主钱包，不创建聊天账户、不转移已有资产、不覆盖其他信箱公钥。\n此兼容模式每一步开通、每条上链消息仍由主钱包确认 Gas；一次消息签名授权不等于自动支付 Gas。需要不逐条弹钱包，可选择独立聊天账户。\n'+(q.pricing||'只完成当前容器所需步骤。')+'\nGas 预算是上限，不是额外收费。已购买的容器会复用；主网合约尚未完成独立安全审计，请先小额使用。';
    accept.textContent=ready?'使用主钱包现有容器':operation?'继续主钱包开通':'确认费用并开通';accept.disabled=!ready&&!s.meta.tapeSendSetup.realPurchasesEnabled;if(operation)progress(operation);
  }
  async function loadMainnet(){
    const key=identity(),a=await chatAccount();
    const [setupRecords,importRecords]=await Promise.all([api('/tapesend/setup/operations'),api('/tapesend/setup/import-operations')]);
    const ops=setupRecords.operations,imports=importRecords.operations;
    importOperation=imports.find(o=>o.account.toLowerCase()===a.metadata().address.toLowerCase()&&!['confirmed','failed'].includes(o.status))||null;
    if(identity()!==key)throw Error('钱包或网络已切换');
    if(importOperation){showImport(importOperation);return}
    operation=ops.find(o=>o.account.toLowerCase()===a.metadata().address.toLowerCase()&&!['ready','failed'].includes(o.status))||null;
    if(!operation){$('tapesend-funding-hash').value='';$('tapesend-funding-recovery').hidden=true}
    quote=operation?operation.quote:await api('/tapesend/setup/quote',{account:a.metadata().address,separateAccountConfirmed:$('tapesend-separate-account').checked});
    if(identity()!==key)throw Error('钱包或网络已切换');const q=quote,ready=q.kind==='ready';
    readiness(ready);$('tapesend-setup-state').textContent=ready?'已有可用容器，直接复用，无需再次购买。':operation?'检测到未完成的开通，将从原交易继续；不会再次买入。':q.lowCostAvailable?'没有可用容器，已选择复核通过的低成本兼容方案；允许次低价，无需创建处理器。':q.kind==='create'?'没有可用容器，已选择成本最低的兼容电路生成路径，无需创建处理器。':q.kind==='buy'?'没有可用容器，已选择成本最低的有效兼容挂单。':'已有电路，只完成必要的开通或公钥配置，不会再次购买。';
    $('tapesend-setup-costs').replaceChildren(row('网络',s.chainId===56?'BSC':'X Layer'),row('你的钱包',s.wallet),row('独立聊天账户',a.metadata().address),...(ready?[row('再次开通费用',amount(0)),row('已有聊天 Gas 余额',amount(q.balanceWei))]:[row('电路获取费',amount(q.purchaseWei)),row('信箱开通费',amount(q.openWei)),...(q.estimatedGasWei?[row('开通 Gas 估算',amount(q.estimatedGasWei))]:[]),row('开通 Gas 预算上限',amount(q.setupGasBudget)),row('后续聊天 Gas 分配',amount(q.chatGasBudget)),row('平台额外开通费',amount(0)),row('账户最多分配',amount(q.maxTotalWei))]));
    $('tapesend-setup-detail').textContent=`${ready?'直接复用此聊天账户的容器，不再次购买、开通或分配资金。':'首次由你的钱包确认费用，之后用本机控制的独立聊天账户发送并支付 Gas，不需要每条消息再弹主钱包。'}容器属于此聊天账户，密钥不传后台。\n${q.pricing||''}\n${ready?'发送消息仍需支付 Gas。':'Gas 预算不是实际扣费，未使用余额留在聊天账户；首次资金分配交易本身的 Gas 另由钱包显示。'}聊天授权不允许操作主钱包的放款、退款或规则。独立聊天账户并非链上受限账户；本机遭入侵时，其少量余额仍有损失风险。\n${q.warning||''}${operation?'\n继续会查询原交易。若之前钱包确认中断，恢复时只重用原资金分配序号，不会自动增加额度。':''}${s.meta?.canary?'\n当前为隔离主网验收，尚未开放商用入口。':'\n真实主网购买已开放，费用由你确认并支付；合约尚未完成独立安全审计，请先小额使用。'}`;
    if(q.verification==='two-correlated-endpoints')$('tapesend-setup-detail').textContent+='\nX Layer 当前使用两个相关官方端点复核，不是两个独立运营方，不保证商业 RPC 可用性。';
    accept.textContent=ready?'使用已有容器':operation?'继续开通':'确认费用并开通';accept.disabled=!ready&&!s.meta.tapeSendSetup.realPurchasesEnabled;
    if(operation)progress(operation);
  }
  async function load(){if(busy||loadBusy)return;loadBusy=true;checking(true);update();const key=identity();quote=null;importQuote=null;accept.disabled=true;accept.textContent='核验中';$('tapesend-setup-refresh').disabled=true;$('tapesend-import-fields').hidden=true;$('tapesend-main-container-fields').hidden=!mainMode();$('tapesend-separate-field').hidden=true;$('tapesend-setup-detail').textContent='';$('tapesend-setup-state').textContent='正在检测已有容器，并核验低价可用方案…';$('tapesend-setup-costs').replaceChildren();transactions();try{
      if(!s.wallet)throw new Error('请先连接钱包');if(!s.meta.tapeSendSetup?.enabled)throw new Error('当前未启用容器购买，普通消息仍可使用');
      if(mainMode())return await loadMainWallet();
      if(mainnet())return await loadMainnet();
      const q=await api('/tapesend/setup/quote');if(identity()!==key)throw new Error('钱包已切换，请重新检测');quote=q;readiness(q.kind==='ready');
      const a=q.candidate,ready=q.kind==='ready';$('tapesend-setup-state').textContent=ready?'已有可用容器，直接复用，无需再次购买。':q.kind==='buy'?'没有可用容器，已自动选择最低开通成本的有效兼容挂单。':'已持有容器，继续完成开通或加密身份配置，无需再次购买。';
      $('tapesend-setup-costs').replaceChildren(row('当前钱包',s.wallet),row('容器编号','#'+a.tokenId+'@0'),row('容器地址',a.container),row('购买价',amount(q.purchaseWei)),row('开通费',amount(q.openWei)),row('平台服务费',amount(q.platformFeeWei)),row('Gas 预算上限',amount(q.gasBudgetWei)),row('最多支出',amount(q.maxTotalWei)));
      $('tapesend-setup-detail').textContent=`本机 31337 测试链 · ${s.chainId===56?'BSC':'X Layer'}演示市场。按购买价 + 开通费选最低价，Gas 单列；不代表全网最低价。\n${ready?'不会扣除购买或开通费用。':`报价有效至 ${new Date(q.expiresAt).toLocaleTimeString()}。费用或最低价挂单变化时停止，重新核对后才继续。`}\n购买直接绑定当前钱包，不经平台托管。主网真实购买尚未启用。`;
      accept.textContent=ready?'使用已有容器':'确认费用并开通';accept.disabled=Boolean(s.signer)||BigInt(q.balanceWei)<BigInt(q.maxTotalWei);
      if(s.signer)$('tapesend-setup-state').textContent='真实钱包主网购买尚未启用；当前按钮只测试本机流程，不会扣除真实资产。';else if(accept.disabled)$('tapesend-setup-state').textContent='测试余额不足，尚未发送任何购买交易。';
    }catch(e){if(identity()!==key)return;$('tapesend-setup-state').textContent=e.message;accept.textContent='请重新检测';accept.disabled=true;if(mainnet()&&e.message.includes('原钱包已持有')){$('tapesend-separate-field').hidden=false;accept.textContent='请选择新购或转移'}if(mainMode())$('tapesend-main-container-fields').querySelector('details').open=true;throw e}finally{loadBusy=false;checking(false);$('tapesend-setup-refresh').disabled=false;$('tapesend-setup-refresh').textContent=mainMode()&&mainDiscoveryOffset?'继续自动查找':'重新检测可用方案';update()}}
  function showImport(opOrQuote){
    const q=opOrQuote;quote=null;importQuote=q.permit?q:null;$('tapesend-import-fields').hidden=false;$('tapesend-separate-field').hidden=false;
    $('tapesend-setup-state').textContent=q.hash?'原容器迁移待链上核验，不会再次转移。':'只转移所选容器；确认后再完成聊天信箱与 Gas 配置。';
    $('tapesend-setup-costs').replaceChildren(row('容器编号','#'+q.tokenId),row('处理器合约',q.circuits),row('原钱包',q.wallet),row('接收聊天账户',q.account),row('容器购买费',amount(0)),row('迁移 Gas 上限',amount(BigInt(q.proposal.gasPrice)*BigInt(q.proposal.gasLimit))));
    $('tapesend-setup-detail').textContent='注意：容器里的资产、网站及控制权会随该 NFT 一并转移，不只是聊天功能。原信箱公钥对新持有人失效；将为聊天账户配置新公钥。原订单内的消息和证据不删除。已开通过的容器不重复收取开通费；后续 Gas 和必要开通费用会另行列出并确认。聊天账户不是主钱包的链上子账户，取回需要解锁同一通信密钥并单独确认。';
    $('tapesend-import-hash-field').hidden=!importOperation;accept.disabled=false;accept.textContent=q.hash?'查询原迁移交易':importOperation?'继续原迁移':'确认所选容器转移';
  }
  async function discoverImport(){
    if(busy||loadBusy)return;loadBusy=true;quote=null;importQuote=null;accept.disabled=true;accept.textContent='核验容器';$('tapesend-import-fields').hidden=false;const key=identity();
    try{
      const a=await chatAccount(),info=await api('/tapesend/setup/import-info',{account:a.metadata().address});if(identity()!==key)throw Error('钱包已切换');
      importOperation=info.operations.find(o=>!['confirmed','failed'].includes(o.status))||null;
      if(importOperation){showImport(importOperation);return}
      const select=$('tapesend-import-token');select.replaceChildren(node('option','选择要转移的容器'));select.firstChild.value='';
      for(const t of info.tokens){const option=node('option','#'+t.tokenId+' · '+t.circuits.slice(0,10)+'…');option.value=t.circuits+':'+t.tokenId;select.append(option)}
      select.hidden=!info.tokens.length;$('tapesend-import-manual').hidden=info.discoveryComplete&&info.tokens.length>0;$('tapesend-import-hash-field').hidden=true;
      $('tapesend-setup-state').textContent=info.tokens.length?'请选择要转移的容器，再点击核对迁移费用。':'已持有容器，但自动查询尚未定位编号；可填写具体容器核验，或明确选择新购。不自动重复购买。';accept.textContent='先核对所选容器';
      $('tapesend-setup-costs').replaceChildren();$('tapesend-setup-detail').textContent='仅查询不会转移或扣费。转移会改变容器全部资产和网站的控制权，请勿选择仍有其他用途的容器。';
    }finally{loadBusy=false}
  }
  async function quoteImport(){
    if(busy||loadBusy)return;loadBusy=true;const key=identity();
    try{
      const selected=$('tapesend-import-token').value.split(':'),circuits=selected.length===2?selected[0]:$('tapesend-import-circuits').value.trim(),tokenId=selected.length===2?selected[1]:$('tapesend-import-id').value.trim();
      const a=await chatAccount(),q=await api('/tapesend/setup/import-quote',{account:a.metadata().address,circuits,tokenId});if(identity()!==key)throw Error('钱包已切换');
      importOperation=q.prior||null;showImport(q.prior||q);
    }finally{loadBusy=false}
  }
  async function executeImport(){
    if(busy||!importQuote)return;const identityValue=s.identity,wallet=s.wallet,chain=s.chainId,a=await chatAccount(),isCurrent=()=>s.identity===identityValue&&s.wallet===wallet&&s.chainId===chain;
    busy=true;accept.disabled=true;update();$('tapesend-setup-refresh').disabled=true;
    try{
      const q=importQuote;if(!importOperation){if(q.expiresAt<=Date.now())throw Error('迁移报价已过期，请重新核对');const signature=await signTyped(importTyped(q.permit));if(!isCurrent())throw Error('钱包已切换');importOperation=await api('/tapesend/setup/import-authorize',{quoteId:q.id,signature})}
      let op=importOperation;
      if(!op.hash){
        const p=importCall(E,op.permit);if(p.from.toLowerCase()!==wallet.toLowerCase()||op.account.toLowerCase()!==a.metadata().address.toLowerCase()||p.chainId!==chain)throw Error('迁移接收账户不是本机恢复的聊天账户');
        const hash=$('tapesend-import-hash').value.trim();
        if(hash)op=await api('/tapesend/setup/import-hash',{id:op.id,hash});
        else{
          if(op.permit.expiresAt<=Math.floor(Date.now()/1000))throw Error('原迁移授权已过期：若已在钱包提交，请填写原交易哈希查询；不会重新转移');
          op=await api('/tapesend/setup/import-context',{id:op.id});if(op.hash)throw Error('已有原迁移交易，请重新查询，不会重复请求钱包');if(!isCurrent())throw Error('钱包已切换');
          if(!s.signer)throw Error('请用主钱包确认容器转移');$('tapesend-import-hash-field').hidden=false;
          const tx=await s.signer.sendTransaction({...p,type:0,value:0n,gasPrice:BigInt(p.gasPrice)});$('tapesend-import-hash').value=tx.hash;
          if(!isCurrent())throw Error('钱包已切换，请用原钱包查询迁移交易 '+tx.hash);
          op=await api('/tapesend/setup/import-hash',{id:op.id,hash:tx.hash});
        }
      }else op=await api('/tapesend/setup/import-sync',{id:op.id});
      for(let i=0;op.status==='pending'&&i<20;i++){if(!isCurrent())throw Error('钱包已切换，请查询原迁移交易');$('tapesend-setup-state').textContent='容器迁移待链上确认；不会再次购买或转移。';await new Promise(r=>setTimeout(r,2000));op=await api('/tapesend/setup/import-sync',{id:op.id})}
      importOperation=op;if(op.status!=='confirmed'){showImport(op);throw Error(op.status==='failed'?'迁移链上失败，请核对原交易':'仍待链上确认，稍后查询原交易即可')}
      importQuote=null;importOperation=null;$('tapesend-import-hash').value='';toast('容器迁移已确认；接下来核对信箱开通和聊天 Gas，不再购买');
    }catch(e){$('tapesend-setup-state').textContent=e.message;toast(e.message)}
    finally{busy=false;accept.disabled=false;$('tapesend-setup-refresh').disabled=false;update()}
    if(!importOperation&&!importQuote)await load();
  }
  async function open(){
    if(s.chainId===196)throw Error('X Layer 新消息使用 TapeRelay，无需开通聊天容器；旧资产可从钱包菜单取回');
    if(busy||loadBusy)return;if(!s.wallet||!s.identity)throw new Error('请先连接钱包并解锁加密会话');
    // Show immediately. The quote itself rechecks ownership and prices; a
    // forced status scan before showing this modal duplicated the same reads.
    $('tapesend-main-mode').checked=activeMainWallet&&mainAvailable();$('tapesend-isolated-mode').checked=!$('tapesend-main-mode').checked;
    if(!dialog.open)dialog.showModal();await load();
  }
  async function execute(){if(busy)return;if(importQuote)return executeImport();if(!quote)return;
    if(mainMode())return executeMainWallet();
    if(mainnet())return executeMainnet();
    const identity=s.identity,q=quote;if(Date.now()>=q.expiresAt)throw new Error('报价已过期，请重新检测最低价');
    busy=true;accept.disabled=true;$('tapesend-setup-refresh').disabled=true;update();$('tapesend-setup-state').textContent=q.kind==='ready'?'正在重新核验已有容器，不会购买或扣款。':'正在购买／开通／启用加密信箱。等待链上回执，请勿重复操作。';
    try{const result=await api('/tapesend/setup/execute',{quoteId:q.id});if(s.identity!==identity)return;transactions(result.transactions);if(!result.ready)throw new Error('开通尚未确认');readiness(true);$('tapesend-setup-state').textContent='TapeSend 已开通 ✓ 容器归当前钱包所有，可以用于多个订单。';accept.textContent='已开通';closeCompleted();toast(q.kind==='ready'?'已复用现有 TapeSend 容器':'TapeSend 已开通，链上归属与加密身份已核验');if(s.order)await render()}
    catch(e){transactions(e.transactions);$('tapesend-setup-state').textContent=e.message+'；请重新检测，已买入的容器会复用，不会再次购买。';toast(e.message)}
    finally{busy=false;$('tapesend-setup-refresh').disabled=false;update()}
  }
  async function executeMainnet(){
    if(busy||!quote)return;if(quote.kind==='ready'){closeCompleted();if(mainAvailable())await api('/tapesend/main/select-isolated',{});activeMainWallet=false;readiness(true);if(s.order)await render();return}
    const currentIdentity=s.identity,wallet=s.wallet,chain=s.chainId,a=await chatAccount(),isCurrent=()=>s.identity===currentIdentity&&s.wallet===wallet&&s.chainId===chain;
    busy=true;armCompletion('isolated');accept.disabled=true;accept.textContent='正在开通…';update();$('tapesend-setup-refresh').disabled=true;
    try{
      if(!operation){const typed=setupGrantFor(E,quote),signature=await signTyped(typed);if(!isCurrent())throw Error('钱包已切换，未继续开通');operation=await api('/tapesend/setup/authorize',{quoteId:quote.id,grant:typed.value,signature})}
      let f=await api('/tapesend/setup/funding',{operationId:operation.id});
      if(!f.ready){
        if(String(f.to).toLowerCase()!==a.metadata().address.toLowerCase()||String(f.from).toLowerCase()!==wallet.toLowerCase()||Number(f.chainId)!==chain||BigInt(f.value)<0n||BigInt(f.value)>BigInt(operation.quote.maxTotalWei)||f.data!=='0x'||!Number.isSafeInteger(f.nonce)||f.nonce<0)throw Error('资金分配不是已确认的本地聊天账户，未调用钱包');
        if(f.status==='failed')throw Error('原资金分配交易失败，请先核对交易，不会自动重新付款');
        if(!f.transactionHash){
          const recovery=$('tapesend-funding-hash').value.trim();
          if(recovery)f=await api('/tapesend/setup/funding-hash',{operationId:operation.id,hash:recovery});
          else{
            if(!s.signer||!isCurrent())throw Error('请用真实钱包确认首次聊天资金分配');
            $('tapesend-funding-recovery').hidden=false;$('tapesend-setup-state').textContent=f.recoveryRequired?'请核对钱包中的原资金分配。将恢复相同序号和金额，不会新增另一笔分配。':'请在钱包确认首次聊天资金分配。';
            const tx=await s.signer.sendTransaction({chainId:chain,to:f.to,value:BigInt(f.value),data:'0x',nonce:f.nonce});
            if(!isCurrent())throw Error('钱包已切换，请稍后用原钱包查询交易 '+tx.hash);
            $('tapesend-funding-hash').value=tx.hash;f=await api('/tapesend/setup/funding-hash',{operationId:operation.id,hash:tx.hash});
          }
        }
        for(let i=0;!f.ready&&i<20;i++){if(!isCurrent())throw Error('钱包已切换，停止后续操作');$('tapesend-setup-state').textContent='首次资金分配待链上确认，确认前不会购买。';await new Promise(r=>setTimeout(r,2000));f=await api('/tapesend/setup/funding',{operationId:operation.id})}
        if(!f.ready)throw Error('资金分配仍待确认；稍后继续会恢复原交易，不会再次转账');
      }
      const completedOperation=await runTapeSendSetup({E,account:a,operation,api,cryptoApi:window.TapeFlowChatCrypto,isCurrent,onProgress:op=>{if(isCurrent())progress(op)}});
      if(!isCurrent())throw Error('钱包或网络已切换，原开通记录保留');operation=completedOperation;
      // Core setup is canonically ready. Do not keep its modal blocked by a
      // redundant mode-selection read or by a subsequent room refresh.
      closeCompleted();toast('TapeSend 已开通，链上容器与加密公钥已核验');
      if(mainAvailable())await api('/tapesend/main/select-isolated',{});activeMainWallet=false;readiness(true);if(s.order)await render();
    }catch(e){const completed=operation?.status==='ready';$('tapesend-setup-state').textContent=completed?'开通已完成；发送方式或界面刷新仍待确认。无需再次支付。':e.message;if(!completed)$('tapesend-funding-recovery').hidden=false;toast(completed?'TapeSend 已开通，界面刷新暂未完成；请刷新页面，不要再次付款':e.message)}
    finally{busy=false;accept.textContent=operation?.status==='ready'?'已开通':'继续原开通';accept.disabled=operation?.status==='ready';$('tapesend-setup-refresh').disabled=false;update()}
  }
  async function executeMainWallet(){
    const currentIdentity=s.identity,wallet=s.wallet,chain=s.chainId,isCurrent=()=>s.identity===currentIdentity&&s.wallet===wallet&&s.chainId===chain;
    busy=true;armCompletion('main');accept.disabled=true;accept.textContent='正在开通…';update();$('tapesend-setup-refresh').disabled=true;
    try{
      if(quote.kind==='ready'){await api('/tapesend/main/register',{quoteId:quote.id})}
      else{
        if(!operation){const typed=mainSetupGrantFor(E,quote,E.hexlify(s.identity.publicKey)),signature=await signTyped(typed);if(!isCurrent())throw Error('钱包已切换');operation=await api('/tapesend/main/authorize',{quoteId:quote.id,grant:typed.value,signature})}
        operation=await runMainWalletSetup({E,s,operation,api,isCurrent,onProgress:progress});
      }
      if(!isCurrent())throw Error('钱包已切换，请用原钱包查询');activeMainWallet=true;readiness(true);closeCompleted();toast('主钱包容器已启用；每条消息 Gas 仍由钱包确认');if(s.order)await render();
    }catch(e){$('tapesend-setup-state').textContent=e.message;toast(e.message)}
    finally{busy=false;accept.textContent='继续主钱包开通';accept.disabled=false;$('tapesend-setup-refresh').disabled=false;update()}
  }
  $('open-tapesend').onclick=handle(open);$('chat-open-tapesend').onclick=handle(open);$('tapesend-setup-refresh').onclick=handle(load);accept.onclick=handle(execute);
  $('tapesend-separate-account').onchange=handle(load);$('tapesend-isolated-mode').onchange=handle(load);$('tapesend-main-mode').onchange=handle(load);$('tapesend-import-open').onclick=handle(discoverImport);$('tapesend-import-check').onclick=handle(quoteImport);
  $('tapesend-main-container-check').onclick=handle(load);for(const id of ['tapesend-main-locator','tapesend-main-circuits','tapesend-main-id'])$(id).oninput=()=>{if(id!=='tapesend-main-locator')locatorInput.value='';mainDiscoveryKey=null;mainDiscoveryOffset=0;quote=null;accept.disabled=true;accept.textContent='先核验现有容器'};
  for(const id of ['tapesend-import-token','tapesend-import-circuits','tapesend-import-id'])$(id).onchange=()=>{if(importOperation)return;importQuote=null;accept.disabled=true;accept.textContent='先核对所选容器';$('tapesend-setup-costs').replaceChildren()};
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});dialog.querySelector('[data-close]').addEventListener('click',e=>{if(busy){e.stopImmediatePropagation();toast('正在核验链上操作，请稍候')}},true);
  return {open,update,reset,refresh,chatAccount,mainWalletSelected:()=>activeMainWallet};
}
