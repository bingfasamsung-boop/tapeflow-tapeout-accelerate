import {recoveryTyped} from './chat-recovery-protocol.mjs';
export function initChatMaintenance({s,E,$,api,node,toast,handle,confirmation,signTyped,chatAccount}){
  let busy=false,op=null,info=null;
  const dialog=$('chat-maintenance-dialog'),symbol=()=>s.chainId===56?'BNB':'OKB',amount=value=>E.formatEther(value||'0')+' '+symbol();
  const renew=node('button','重新确认原取回授权');renew.type='button';renew.id='chat-maintenance-renew';renew.hidden=true;dialog.querySelector('.share-actions:last-child').append(renew);
  const request=(name,body)=>api('/tapesend/setup/maintenance-'+name,body);
  function update(){const b=$('manage-chat-gas');b.hidden=!s.wallet||!s.identity||s.meta?.tapeSendSetup?.mode!=='mainnet-isolated';b.disabled=busy}
  function reset(){op=null;info=null;if(dialog.open)dialog.close();update()}
  function show(op){$('chat-maintenance-state').textContent=op.status==='confirmed'?'链上已确认':op.status==='failed'?'链上执行失败，请核对原交易':'等待本人确认或链上核验；不会另建交易。';$('chat-maintenance-hash').textContent=op.hash||'';$('chat-maintenance-recovery-field').hidden=op.kind!=='topup'||Boolean(op.hash);$('chat-maintenance-query').hidden=!op.hash;$('chat-maintenance-resume').hidden=!op.rawTransaction||['confirmed','failed'].includes(op.status);$('chat-maintenance-continue').hidden=Boolean(op.hash)||['confirmed','failed'].includes(op.status);$('chat-maintenance-renew').hidden=op.kind==='topup'||Boolean(op.hash)}
  async function load(){info=await request('info');if(info.account.toLowerCase()!==(await chatAccount()).metadata().address.toLowerCase())throw Error('维护账户不是本机恢复的聊天账户');$('chat-maintenance-detail').textContent=`独立聊天账户：${info.account}\n当前余额：${amount(info.balanceWei)}\nGas 由你自己支付，不会动用担保资金。取回仅转到原钱包。若也要取回容器，请先取回容器，再取回余额；取回后相关订单需重新授权聊天。`;$('chat-maintenance-amount').value=E.formatEther(info.suggestedTopupWei);$('chat-maintenance-symbol').textContent=symbol();op=info.operations.find(o=>!['confirmed','failed'].includes(o.status))||null;if(op)show(op);else{$('chat-maintenance-state').textContent='请选择补充或取回。';$('chat-maintenance-hash').textContent='';for(const id of ['chat-maintenance-query','chat-maintenance-resume','chat-maintenance-continue','chat-maintenance-renew','chat-maintenance-recovery-field'])$(id).hidden=true}}
  async function open(){if(!s.wallet)throw Error('请先连接原钱包');if(!dialog.open)dialog.showModal();await load()}
  async function guarded(fn){if(busy)return;busy=true;update();for(const b of dialog.querySelectorAll('button'))b.disabled=true;try{await fn()}finally{busy=false;update();for(const b of dialog.querySelectorAll('button'))b.disabled=false}}
  async function execute(current){await guarded(async()=>{
    const identity=s.identity,wallet=s.wallet,chain=s.chainId,isCurrent=()=>s.identity===identity&&s.wallet===wallet&&s.chainId===chain;
    op=current;if(!isCurrent())throw Error('钱包已切换');
    if(op.kind==='topup'&&!op.hash){
      const account=await chatAccount(),p=op.proposal;if(op.account.toLowerCase()!==account.metadata().address.toLowerCase()||p.to.toLowerCase()!==op.account.toLowerCase()||p.from.toLowerCase()!==wallet.toLowerCase()||Number(p.chainId)!==chain||p.data!=='0x'||BigInt(p.value)<=0n||BigInt(p.value)>E.parseEther('0.1')||!Number.isSafeInteger(p.nonce))throw Error('补充操作不是已确认的本地聊天账户，未调用钱包');
      const recovery=$('chat-maintenance-recovery-input').value.trim();
      if(recovery)op=await request('hash',{id:op.id,hash:recovery});
      else{if(!s.signer)throw Error('需要原钱包确认 Gas 转账');$('chat-maintenance-state').textContent='请确认聊天 Gas 补充；中断后只恢复此序号和金额。';const p=op.proposal,tx=await s.signer.sendTransaction({chainId:chain,to:p.to,value:BigInt(p.value),data:'0x',nonce:p.nonce,gasLimit:p.gasLimit,gasPrice:BigInt(p.gasPrice)});if(!isCurrent())throw Error('钱包已切换，请用原钱包查询 '+tx.hash);$('chat-maintenance-recovery-input').value=tx.hash;op=await request('hash',{id:op.id,hash:tx.hash})}
    }else if(op.kind!=='topup'&&!op.rawTransaction){
      const account=await chatAccount(),entry=await account.prepareRecovery({permit:op.permit,signature:op.signature});if(!isCurrent())throw Error('钱包已切换，签名记录已保留但未继续');op=await request('submit',{id:op.id,rawTransaction:entry.rawTransaction});
    }
    show(op);
    for(let i=0;op.hash&&op.status==='pending'&&i<20;i++){await new Promise(r=>setTimeout(r,2000));if(!isCurrent())throw Error('钱包已切换，请稍后查询原操作');op=await request('sync',{id:op.id});show(op)}
    if(op.status==='confirmed'){toast(op.kind==='topup'?'聊天 Gas 已到账':op.kind==='container'?'容器已取回原钱包':'未使用 Gas 余额已取回原钱包');dialog.close()}else if(op.status==='failed')toast('链上执行失败，Gas 已消耗，请核对原交易');else toast('仍待链上确认，稍后查询原操作，不要重复付款');
  })}
  async function choose(kind){
    if(busy)return;const valueWei=kind==='topup'?String(E.parseEther($('chat-maintenance-amount').value.trim())):undefined;
    const q=await request('quote',{kind,...(valueWei?{valueWei}:{})});
    if(q.prior){op=q.prior;show(op);toast('检测到原维护操作，请查询或继续，不会新增一笔');return}
    const title=kind==='topup'?'补充聊天 Gas':kind==='container'?'取回容器到原钱包':'取回未使用 Gas 余额';
    const p=q.proposal,description=`网络：${s.chainId===56?'BSC':'X Layer'}\n接收地址：${p.to}\n${kind==='container'?'容器编号：'+q.permit.tokenId+'，原钱包：'+s.wallet:'金额：'+amount(p.value)}\nGas 上限：${amount(q.maxGasWei)}。${kind==='withdraw'?'可能留有少量未使用的 Gas 预留；可再次取回。':''}\n\n${kind==='topup'?'只补充独立聊天账户的原生币，不购买容器、不动用订单资金。':'这是单独的取回操作，不是聊天权限；会停止你在本链尚未广播的订单聊天，已签名交易不能保证撤回。'}\n中断后查询原交易，不会自动增加额度。`;
    confirmation(title,description,async()=>{const identity=s.identity,signature=q.permit?await signTyped(recoveryTyped(q.permit)):null;if(s.identity!==identity)throw Error('钱包已切换');op=await request('authorize',{quoteId:q.id,signature});show(op);await execute(op)});
  }
  $('manage-chat-gas').onclick=handle(open);for(const kind of ['topup','withdraw','container'])$('chat-maintenance-'+kind).onclick=handle(()=>choose(kind));
  $('chat-maintenance-query').onclick=handle(()=>guarded(async()=>{op=await request('sync',{id:op.id});show(op);if(op.status==='confirmed')await load()}));
  $('chat-maintenance-resume').onclick=handle(()=>guarded(async()=>{op=await request('resume',{id:op.id});show(op)}));
  $('chat-maintenance-continue').onclick=handle(()=>execute(op));
  $('chat-maintenance-renew').onclick=handle(async()=>{const q=await request('renew',{id:op.id});confirmation('重新确认原取回授权','只更新原授权有效期；金额、接收钱包、费用上限和交易序号不变，不会另建取回交易。',async()=>{const identity=s.identity,signature=await signTyped(recoveryTyped(q.permit));if(s.identity!==identity)throw Error('钱包已切换');op=await request('authorize',{quoteId:q.id,signature});show(op);await execute(op)})});
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});dialog.querySelector('[data-close]').addEventListener('click',e=>{if(busy){e.stopImmediatePropagation();toast('正在核验，请稍候')}},true);
  return {open,update,reset};
}
