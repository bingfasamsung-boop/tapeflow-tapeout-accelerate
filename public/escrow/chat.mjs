import {permissionTyped,chatMessageTyped,chatStatusLabel} from './chat-protocol.mjs';
import {accountScopeTyped} from './chat-account-protocol.mjs';
import {sendEncryptedRoot} from './encrypted-root-browser.mjs';
import {mainWalletPermissionTyped,mainWalletMessageTyped} from './main-wallet-tapesend-protocol.mjs';
import {initRelayChat,relayEnabled} from './relay-chat.mjs';
export function sentMessageNotice(mode,transport){
  if(mode==='ordinary')return '消息已加密保存';
  const matches=transport?.mode===mode;
  if(matches&&transport.status==='confirmed'&&/^0x[0-9a-f]{64}$/i.test(transport.transactionHash||'')&&Number.isSafeInteger(transport.blockNumber)&&transport.blockNumber>=0)return (mode==='tapesend'?'TapeSend':'加密消息')+'已上链；附件仅加密保存在订单中';
  if(matches&&transport.status==='failed')return '消息已加密保存；上链失败，请核对原交易，不要重复付款';
  return '消息已加密保存，链上结果待确认；附件不上链';
}
export function initChat({s,E,C,$,api,encrypt,verifyRecord,signTyped,postCipher,node,toast,confirmation,render,handle,openTapeSend,chatAccount,mainWalletSelected=()=>false}) {
  let mode=s.chainId===196?'relay':'ordinary',lastChain=s.chainId,sending=false;
  const relay=initRelayChat({s,E,api,verifyRecord,refreshOrder:async id=>{const identity=s.identity,wallet=s.wallet;const o=await api('/orders/'+id);if(s.identity!==identity||s.wallet!==wallet||s.order?.id!==id)return;s.order=o;await render()},onChange:renderRelayStatus});
  const disclosures=[...document.querySelectorAll('#escrow-disclosures p')],disclosureText=disclosures.map(p=>p.textContent);
  const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
  const label=()=>mode==='relay'?'TapeRelay':mode==='tapesend'?'TapeSend':mode==='encrypted'?'加密上链消息':'普通加密消息';
  function reset(){relay.reset();mode=s.chainId===196?'relay':'ordinary';lastChain=s.chainId;update()}
  function ordinary(){relay.reset();mode='ordinary';update()}
  function relayStatus(id,mine){const status=relay.state()?.status.get(id);return status==='received'?'中继消息已核验 · 已加密存档':status==='submitted'?'已加密存档 · 已提交中继，送达待确认':status==='partial'?'已加密存档 · 部分提交中继，可重试':mine?'已加密存档 · 中继待同步':'已加密存档 · TapeRelay'}
  function renderRelayStatus(){
    if(mode==='relay'){
      const state=relay.state(),phase=state?.phase;
      $('chat-mode-hint').hidden=false;$('chat-mode-hint').textContent='TapeRelay（测试期）：消息加密传递，无需逐条支付 Gas；仲裁记录继续加密保存。'+(phase==='ready'?(state.peerCount?'':' 对方解锁后可同步中继消息。'):phase==='unavailable'?' 中继暂不可用，加密订单记录仍可使用。':s.communicationAuthorized?' 正在连接中继…':' 解锁消息后启用。');
    }
    for(const row of document.querySelectorAll('.message-relay'))row.querySelector('span').textContent=relayStatus(row.dataset.messageId,row.dataset.mine==='true');
  }
  function update(){
    if(lastChain!==s.chainId){relay.reset();mode=s.chainId===196?'relay':'ordinary';lastChain=s.chainId}
    $('chat-mode-label').textContent=label()+' ▾';$('chat-mode-menu').classList.toggle('selected',mode!=='ordinary');$('ordinary-message').hidden=mode==='ordinary';
    const mainnet=s.meta?.chat?.[s.chainId]?.mode==='mainnet-isolated';
    $('choose-encrypted').disabled=mainnet&&!s.meta.chat[s.chainId].encryptedAvailable;
    $('chat-mode-hint').hidden=mode==='ordinary';$('chat-mode-hint').textContent=mode==='tapesend'?(mainnet?(mainWalletSelected()?'TapeSend 主钱包容器：容器保留主钱包，每条消息由钱包确认 Gas；正文加密，附件不上链。':'TapeSend 独立聊天账户：首次授权本订单后自动发送，使用你分配的聊天 Gas；正文加密，附件不上链，状态以链上回执为准。'):'TapeSend：浏览器加密后发到容器信箱；附件不上链。当前仅本机测试通道，真实钱包需独立容器和发送交易。'):mode==='encrypted'?'正文加密后上链，附件只加密保存在后台；状态以交易回执为准。':'';
    $('chat-permission-revoke').hidden=!s.order?.chatPermissions?.[s.wallet?.toLowerCase()]||s.order.chatPermissions[s.wallet?.toLowerCase()].revoked;
    const xlayer=s.chainId===196;$('choose-tapesend').hidden=xlayer;$('choose-encrypted').hidden=xlayer;
    disclosures.forEach((p,i)=>{p.textContent=xlayer?['X Layer 消息可选 TapeRelay 与普通加密消息，无需购买聊天容器。资金操作仍须本人钱包确认。','合约尚未完成独立安全审计，请先小额使用。TapeRelay 处于测试期，节点临时消息不作为担保证据存档。'][i]||disclosureText[i]:disclosureText[i]});
    if($('choose-relay'))$('choose-relay').hidden=!xlayer;
    if(mode==='relay'){renderRelayStatus();if(relayEnabled(s))relay.update()}
  }
  async function sendRelay(o,body,file){
    if(sending)return;sending=true;$('send-message').disabled=true;
    const identity=s.identity,wallet=s.wallet,id=crypto.randomUUID(),current=()=>s.identity===identity&&same(s.wallet,wallet)&&s.order?.id===o.id&&s.chainId===196;
    try{
      if(!current()||!relayEnabled(s))throw Error('当前订单尚未启用 TapeRelay；可选择普通加密消息');
      const cipher=await encrypt(o,{body,file,relay:{schema:'tapeflow.relay-delivery.v1'}});if(!current())throw Error('钱包或订单已切换');
      let saved;
      try{saved=await postCipher(o,cipher,{id})}catch(e){
        // A lost HTTP response must not create a second signed order message.
        try{const found=await api('/orders/'+o.id),m=found.messages?.find(m=>m.id===id);if(m?.cipher===cipher&&await verifyRecord(o,m))saved=found}catch{}
        if(!saved)throw e;
      }
      if(!current())return;
      s.order=saved;s.pendingFile=null;$('pending-file').hidden=true;$('message').required=true;$('message').value='';await render();
      const message=saved.messages.find(m=>m.id===id);if(!message)throw Error('已保存，请刷新订单核对消息');
      try{const result=await relay.transmit(message);if(current())toast(result==='partial'?'消息已加密存档；部分中继待同步，可稍后重试':'消息已加密存档并提交中继；送达待确认')}
      catch{if(current())toast('消息已加密存档；中继待同步，可稍后重试')}
    }catch(e){if(current())toast(e.message)}finally{sending=false;$('send-message').disabled=false}
  }
  async function sessionSigner(o){const seed=E.hexlify(new Uint8Array(await crypto.subtle.digest('SHA-256',E.getBytes(E.concat([new TextEncoder().encode('TapeFlow/chat-session/v1/'+o.id+'/'+o.chainId),s.identity.secretKey])))));return new E.Wallet(seed)}
  async function context(o){if(!s.meta.chat?.[o.chainId])throw new Error('当前未配置聊天上链通道。普通消息仍可使用；不会伪装成已上链');return api('/orders/'+o.id+'/chat/context')}
  async function submit(o,body,file,session,permission,info){
    if(sending)return;sending=true;$('send-message').disabled=true;const identity=s.identity,selectedMode=mode;
    try{
      if(s.order?.id!==o.id||s.identity!==identity)throw new Error('钱包或订单已切换，请重新发送');
      const messageId=crypto.randomUUID(),savedCipher=await encrypt(o,{body,file}),bodyCipher=selectedMode==='ordinary'?null:await encrypt(o,{body,file:null});let payload=bodyCipher,transport;
      if(selectedMode==='tapesend'){
        if(!info.tapeSend)throw new Error('TapeSend 需要双方已开通且属于各自钱包的容器；当前不能使用，请选择普通消息或加密上链消息');
        const t=info.tapeSend,cryptoApi=window.TapeFlowChatCrypto;
        // A standard sealed TapeSend content carrying a separately encrypted order
        // record. This lets an authorized arbitrator later read the order history
        // without handing it either party's permanent TapeSend inbox private key.
        payload=C.bytesToHex(cryptoApi.seal({content:cryptoApi.encodeContent({subject:'TapeFlow '+o.id,body:JSON.stringify({schema:'tapeflow.encrypted-order-message.v1',orderId:o.id,cipher:bodyCipher}),ts:Date.now()}),recipients:[E.getBytes(t.recipientPublicKey),E.getBytes(t.senderPublicKey)],to:t.recipient.endpoint,from:t.sender.endpoint,hub:info.config.hub,ref:E.id(messageId),chainId:info.config.rpcChainId}));
      }
      // Save a signed, encrypted local record first. A chain failure never loses
      // it, but saving it is explicitly NOT a successful chain transaction.
      if(selectedMode!=='ordinary'){
        const value={messageKey:E.id(messageId),savedHash:E.keccak256(savedCipher),payloadHash:E.keccak256(payload),nonce:permission.used,mode:selectedMode==='encrypted'?1:2};
        const typed=permission.kind==='mainnet-main-wallet'?mainWalletMessageTyped(permission.value,permission.id,value):info.config.mode==='mainnet-isolated'&&permission.kind!=='encrypted-root'?null:chatMessageTyped(info.config,permission.id,value),signature=typed?await session.signTypedData(typed.domain,typed.types,typed.value):await session.signAccountMessage({scope:permission.value,ownerSignature:permission.signature,value});
        transport={mode:selectedMode,payload,signature,tapeSend:info.tapeSend};
      }
      await postCipher(o,savedCipher,{id:messageId,transport});
      if(s.identity===identity&&s.order?.id===o.id){s.pendingFile=null;$('pending-file').hidden=true;$('message').required=true;$('message').value=''}
      if(selectedMode==='tapesend'&&info.config.mode==='mainnet-isolated'){if(info.mainWalletMode)await continueEncryptedRoot(o,messageId,identity);else await continueMainnetMessage(o,messageId,session,identity)}
      if(selectedMode==='encrypted'&&info.config.mode==='mainnet-isolated')await continueEncryptedRoot(o,messageId,identity);
      if(s.identity!==identity||s.order?.id!==o.id)return;s.pendingFile=null;$('pending-file').hidden=true;$('message').required=true;$('message').value='';s.order=await api('/orders/'+o.id);await render();toast(sentMessageNotice(selectedMode,s.order.messages?.find(m=>m.id===messageId)?.transport));
    }catch(e){toast(e.message);if(s.identity===identity&&s.order?.id===o.id){s.order=await api('/orders/'+o.id);await render()}}
    finally{sending=false;$('send-message').disabled=false}
  }
  async function continueMainnetMessage(o,messageId,account,identity=s.identity){
    if(s.identity!==identity||s.order?.id!==o.id)throw Error('钱包或订单已切换，停止后续发送');
    const base='/orders/'+o.id+'/chat/',ctx=await api(base+'message-context',{messageId});
    if(ctx.prior){await api(base+'sync-message',{messageId});return} // Query, never re-sign.
    const permissionId=E.TypedDataEncoder.hash(accountScopeTyped(ctx.scope).domain,accountScopeTyped(ctx.scope).types,ctx.scope),prior=(await account.loadJournal()).find(row=>!row.purpose&&row.scopeId===permissionId&&same(row.messageKey,ctx.messageKey));
    const entry=prior||await account.prepare(ctx);
    if(s.identity!==identity||s.order?.id!==o.id)throw Error('钱包已切换，恢复记录保留但尚未广播');
    await api(base+'submit',{messageId,rawTransaction:entry.rawTransaction});
  }
  async function sendMainnet(o,body,file,info){
    if(mode==='encrypted')return sendEncryptedMainnet(o,body,file,info);
    if(mode!=='tapesend')throw Error('独立加密上链通道尚未部署，请选择 TapeSend 或普通消息');
    if(!info.senderReady){toast('没有容器无法使用 TapeSend 消息；普通消息仍可用');await openTapeSend();return}
    if(!info.recipientReady)throw Error('对方还没有可用的 TapeSend 容器；期间可发送普通消息');
    if(info.mainWalletMode)return sendMainWalletTapeSend(o,body,file,info);
    const account=await chatAccount(),p=info.permission,address=account.metadata().address;
    if(!same(address,info.account))throw Error('请用原钱包解锁聊天账户，不会暗中换用另一只钱包');
    if(p?.kind==='mainnet-isolated'&&!p.revoked&&p.value.expiresAt>Math.floor(Date.now()/1000)&&same(p.value.chatAccount,address)&&p.used<p.value.maxMessages)return submit(o,body,file,account,p,info);
    const g=info.gas;if(BigInt(g.gasBudget)<BigInt(g.maxGasPrice)*BigInt(g.maxGasUnits))throw Error('聊天 Gas 余额不足，请先补充独立聊天账户的 Gas；不会动用担保资金');
    confirmation('授权本订单的 TapeSend 聊天',`订单：${o.id}\n网络：${o.chainId===56?'BSC':'X Layer'}\n仅允许向本订单对方的容器发送加密文字，最多 100 条，有效期 24 小时。\n聊天账户：${address}\n本订单最多使用已分配 Gas：${E.formatEther(g.gasBudget)} ${o.chainId===56?'BNB':'OKB'}。无需每条再弹主钱包；Gas 由这个账户中的你的资金支付，平台不代付。\n\n不允许转账、代币授权、放款、退款、改规则或更换仲裁人；附件不上链。可停止本服务尚未广播的消息，已签名／已广播交易不能保证撤回。`,async()=>{
      const identity=s.identity;if(s.order?.id!==o.id)throw Error('订单已切换');const t=info.tapeSend,scope={orderKey:E.id(o.id),wallet:s.wallet,chatAccount:address,peer:same(s.wallet,o.buyer)?o.seller:o.buyer,chainId:o.chainId,expiresAt:Math.floor(Date.now()/1000)+86400,maxMessages:100,gasBudget:g.gasBudget,maxGasPrice:g.maxGasPrice,maxGasUnits:g.maxGasUnits,encryptedChat:E.ZeroAddress,sendHub:info.config.hub,circuits:t.sender.circuits,tokenId:t.sender.tokenId,endpoint:t.recipient.endpoint};
      const typed=accountScopeTyped(scope),signature=await signTyped(typed);if(s.identity!==identity||s.order?.id!==o.id)throw Error('钱包或订单已切换');const next=await api('/orders/'+o.id+'/chat/authorize',{permission:scope,signature});await submit(o,body,file,account,next.permission,info);
    });
  }
  async function sendMainWalletTapeSend(o,body,file,info){
    const session=await sessionSigner(o),p=info.permission,t=info.tapeSend;
    if(p?.kind==='mainnet-main-wallet'&&!p.revoked&&p.value.expiresAt>Math.floor(Date.now()/1000)&&same(p.value.sessionKey,session.address)&&same(p.value.circuits,t.sender.circuits)&&String(p.value.tokenId)===String(t.sender.tokenId)&&same(p.value.endpoint,t.recipient.endpoint)&&p.used<p.value.maxMessages)return submit(o,body,file,session,p,info);
    confirmation('授权本订单的主钱包 TapeSend',`容器仍属于你的主钱包，仅授权订单 ${o.id} 的加密消息签名，最多 100 条、24 小时。每条上链仍由当前钱包确认 Gas。\n不购买或转移容器，不授权放款、退款、改规则或自动扣费；附件不上链。`,async()=>{
      const identity=s.identity;if(s.order?.id!==o.id)throw Error('订单已切换');const value={orderKey:E.id(o.id),chainId:o.chainId,wallet:s.wallet,peer:same(s.wallet,o.buyer)?o.seller:o.buyer,sessionKey:session.address,circuits:t.sender.circuits,tokenId:t.sender.tokenId,endpoint:t.recipient.endpoint,expiresAt:Math.floor(Date.now()/1000)+86400,maxMessages:100,salt:E.hexlify(crypto.getRandomValues(new Uint8Array(32))),sendMode:1},typed=mainWalletPermissionTyped(value),signature=await signTyped(typed);if(s.identity!==identity||s.order?.id!==o.id)throw Error('钱包或订单已切换');const next=await api('/orders/'+o.id+'/chat/authorize',{permission:value,signature});await submit(o,body,file,session,next.permission,info);
    });
  }
  async function continueEncryptedRoot(o,messageId,identity=s.identity){return sendEncryptedRoot({E,o,messageId,s,api,isCurrent:()=>s.identity===identity&&s.order?.id===o.id,toast})}
  async function sendEncryptedMainnet(o,body,file,info){
    if(!info.config.encryptedAvailable)throw Error('独立加密上链通道尚未完成部署，普通消息与 TapeSend 不受影响');const session=await sessionSigner(o),p=info.permission;
    if(p?.kind==='encrypted-root'&&!p.revoked&&p.value.expiresAt>Math.floor(Date.now()/1000)&&same(p.value.sessionKey,session.address)&&p.used<p.value.maxMessages)return submit(o,body,file,session,p,info);
    confirmation('启用本订单加密上链消息',`仅授权订单 ${o.id} 的加密正文签名，最多 100 条、24 小时。附件只加密保存在后台。\n不需要容器，不转移资产，不授权放款、退款或改规则。每条上链由当前钱包另外确认 Gas；普通消息仍可免费使用。`,async()=>{const identity=s.identity;if(s.order?.id!==o.id)throw Error('订单已切换');const value={orderKey:E.id(o.id),logicalChainId:o.chainId,wallet:s.wallet,peer:same(s.wallet,o.buyer)?o.seller:o.buyer,sessionKey:session.address,expiresAt:Math.floor(Date.now()/1000)+86400,maxMessages:100,salt:E.hexlify(crypto.getRandomValues(new Uint8Array(32)))},typed=permissionTyped(info.config,value),signature=await signTyped(typed);if(s.identity!==identity||s.order?.id!==o.id)throw Error('钱包或订单已切换');const next=await api('/orders/'+o.id+'/chat/authorize',{permission:value,signature});await submit(o,body,file,session,next.permission,info)});
  }
  async function send(body,file){const o=s.order;if(mode==='relay')return sendRelay(o,body,file);if(mode==='ordinary')return submit(o,body,file);if(!body)throw new Error('链上模式需要文字正文；仅附件请使用普通消息');const info=await context(o);if(info.config.mode==='mainnet-isolated')return sendMainnet(o,body,file,info);const session=await sessionSigner(o);if(mode==='tapesend'&&!info.tapeSend)throw new Error('当前钱包没有可用的 TapeSend 容器，请选择加密上链消息；不会降级为明文发送');const permission=info.permission;
    if(permission&&!permission.revoked&&permission.value.expiresAt>Math.floor(Date.now()/1000)&&same(permission.value.sessionKey,session.address)&&permission.used<permission.value.maxMessages)return submit(o,body,file,session,permission,info);
    confirmation('授权本订单的聊天权限',`订单：${o.id}\n网络：${o.chainId===56?'BSC':'X Layer'}（当前为本机 31337 测试链）\n仅允许本订单的加密聊天，两种上链通道共最多 100 条，有效期 24 小时。\n\n不包含转账、代币授权、放款、退款、修改规则或更换仲裁人。附件不上传链。你可随时撤销后台待发送权限。\n加密上链消息采用受限会话签名与本机测试 Gas 代付；原生 TapeSend 仍要求容器持有人直接提交交易，本机演示钱包可测试，真实钱包无感发送尚未接入。`,async()=>{
      if(s.order?.id!==o.id)throw new Error('订单已切换');const value={orderKey:E.id(o.id),logicalChainId:o.chainId,wallet:s.wallet,peer:same(s.wallet,o.buyer)?o.seller:o.buyer,sessionKey:session.address,expiresAt:Math.floor(Date.now()/1000)+86400,maxMessages:100,salt:E.hexlify(crypto.getRandomValues(new Uint8Array(32)))},typed=permissionTyped(info.config,value);
      const next=await api('/orders/'+o.id+'/chat/authorize',{permission:value,signature:await signTyped(typed)});await submit(o,body,file,session,next.permission,info);
    });
  }
  function decorate(o,m,bubble,message){
    if(o.chainId===196&&message?.relay?.schema==='tapeflow.relay-delivery.v1'){
      const mine=same(m.sender,s.wallet),status=node('div',undefined,'message-chain message-relay');status.dataset.messageId=m.id;status.dataset.mine=String(mine);status.append(node('span',relayStatus(m.id,mine)));
      if(mine){const retry=node('button','同步中继','small');retry.type='button';retry.onclick=handle(async()=>{retry.disabled=true;try{await relay.transmit(m);toast('原消息已提交中继；不会重复创建订单记录')}catch{toast('中继暂不可用，原加密记录仍已保存')}finally{retry.disabled=false}});status.append(retry)}
      bubble.append(status);
    }
    const t=m.transport;if(!t)return;const status=node('div',undefined,'message-chain '+t.status);
    status.append(node('span',(t.mode==='tapesend'?'TapeSend':'加密上链消息')+' · '+chatStatusLabel(t)));
    if(t.status==='confirmed')status.append(node('small','交易 '+t.transactionHash.slice(0,12)+'… · 区块 '+t.blockNumber));if(t.error)status.append(node('small',t.error));
    if(same(m.sender,s.wallet)){
      const mainnet=s.meta?.chat?.[o.chainId]?.mode==='mainnet-isolated',p=o.chatPermissions?.[s.wallet.toLowerCase()],active=p&&!p.revoked&&p.id===t.permission.id&&p.value.expiresAt>Math.floor(Date.now()/1000);
      const action=(label,run)=>{const b=node('button',label,'small');b.onclick=handle(async()=>{b.disabled=true;try{await run();s.order=await api('/orders/'+o.id);await render()}finally{b.disabled=false}});status.append(b)};
      if(mainnet){
        if(t.transactionHash){
          action('查询上链状态',()=>api('/orders/'+o.id+'/chat/sync-message',{messageId:m.id}));
          if(t.kind!=='root-transaction'&&t.status==='pending'&&active&&(t.resumes||0)<3)action('恢复原交易',()=>api('/orders/'+o.id+'/chat/resume-message',{messageId:m.id}));
          // A known failed mined transaction has spent Gas. It cannot be
          // retried as if it never broadcast, and gets no blind retry button.
        }else if(active&&['queued','pending'].includes(t.status))action('继续上链',async()=>{if(t.kind==='root-transaction')await continueEncryptedRoot(o,m.id);else await continueMainnetMessage(o,m.id,await chatAccount());toast('原消息已提交核验，成功前仍显示待上链')});
      }else if(t.status==='failed')action('重试上链',async()=>{await api('/orders/'+o.id+'/chat/retry',{messageId:m.id});toast('已请求重试，成功前仍显示待上链')});
    }
    bubble.append(status);
  }
  for(const choice of ['tapesend','encrypted'])$('choose-'+choice).onclick=handle(async()=>{if(s.chainId===196)throw Error('X Layer 新消息请使用 TapeRelay 或普通加密消息');mode=choice;$('chat-mode-menu').open=false;update();if(choice==='tapesend'&&s.order?.joined){const info=await context(s.order);if(!info.senderReady)await openTapeSend();else if(!info.recipientReady)toast('你的容器已就绪；对方也需开通 TapeSend，期间可用普通消息')}});$('ordinary-message').onclick=ordinary;
  const ordinaryOption=node('button','普通加密消息');ordinaryOption.id='choose-ordinary';ordinaryOption.type='button';ordinaryOption.onclick=()=>{ordinary();$('chat-mode-menu').open=false};$('chat-mode-menu').querySelector('.chat-mode-options').prepend(ordinaryOption);
  const relayOption=node('button','TapeRelay · 免 Gas');relayOption.id='choose-relay';relayOption.type='button';relayOption.hidden=s.chainId!==196;relayOption.onclick=()=>{if(s.chainId!==196)return;mode='relay';$('chat-mode-menu').open=false;update()};ordinaryOption.before(relayOption);
  $('chat-permission-revoke').onclick=handle(()=>{const o=s.order;confirmation('撤销本订单聊天授权','停止后台发送本次授权下尚未广播的链上消息；已广播和已上链消息不能撤回。普通消息不受影响。',async()=>{await api('/orders/'+o.id+'/chat/revoke',{});s.order=await api('/orders/'+o.id);reset();await render();toast('待发送聊天权限已撤销')})});
  update();return {send,decorate,update,reset};
}
