import {mainSetupCall,mainSetupSteps} from './main-wallet-tapesend-protocol.mjs';
const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
const rejected=e=>e.code==='ACTION_REJECTED'||e.code===4001||e.info?.error?.code===4001;

// Only the connected wallet submits. A durable intent precedes every wallet
// prompt; interruptions recover the original hash, never another purchase.
export async function runMainWalletSetup({E,s,operation,api,isCurrent,onProgress=()=>{},root=window,wait=ms=>new Promise(r=>setTimeout(r,ms))}){
  let op=await api('/tapesend/main/sync',{operationId:operation.id});
  if(!same(op.wallet,s.wallet)||op.chainId!==s.chainId||!same(op.account,s.wallet))throw Error('开通记录不是当前主钱包');
  for(const step of mainSetupSteps(op.quote)){
    if(!isCurrent())throw Error('钱包已切换；原开通记录保留，不会重复付款');
    if(op.transactions[step]?.status==='confirmed')continue;
    if(op.transactions[step]?.status==='failed')throw Error('原开通交易链上失败，请核对原哈希后重新检测');
    const ctx=await api('/tapesend/main/intent',{operationId:op.id,step});op=ctx.operation;
    const storageKey='tapeflow.main-setup.v1:'+op.chainId+':'+op.wallet.toLowerCase()+':'+op.id+':'+step;
    if(ctx.prior?.hash)op=await api('/tapesend/main/sync',{operationId:op.id});
    else{
      const local=root.localStorage.getItem(storageKey);
      if(local)op=await api('/tapesend/main/hash',{operationId:op.id,step,hash:local});
      else if(ctx.prior){
        const hash=root.prompt('原主钱包开通交易的结果尚未确认。请从钱包活动记录复制原交易哈希；不会再次购买或开通。');
        if(!hash)throw Error('等待原交易哈希；不会重新请求付款');
        op=await api('/tapesend/main/hash',{operationId:op.id,step,hash:hash.trim()});
      }else{
        const p=ctx.proposal,call=mainSetupCall(E,op,step);
        if(!p||!isCurrent()||!s.signer||p.chainId!==op.chainId||!same(p.from,op.wallet)||!same(p.to,call.target)||!same(p.data,call.data)||BigInt(p.value)!==BigInt(call.value)||!Number.isSafeInteger(p.nonce)||p.nonce<0||!Number.isSafeInteger(p.gasLimit)||p.gasLimit<21000||p.gasLimit>op.grant.maxGasUnits||BigInt(p.gasPrice)<=0n||BigInt(p.gasPrice)>BigInt(op.grant.maxGasPrice)||BigInt(p.gasPrice)*BigInt(p.gasLimit)>BigInt(op.grant.setupGasBudget))throw Error('主钱包开通交易超出已确认的用途或费用；未调用钱包');
        let tx;
        try{tx=await s.signer.sendTransaction({...p,value:BigInt(p.value),gasLimit:BigInt(p.gasLimit),gasPrice:BigInt(p.gasPrice)})}
        catch(e){if(rejected(e)){await api('/tapesend/main/cancel-rejected',{operationId:op.id,step});throw Error('钱包已拒绝本步；已有容器和开通记录保留，可稍后继续')}throw e}
        root.localStorage.setItem(storageKey,tx.hash);
        if(!isCurrent())throw Error('钱包已切换；原交易哈希已在本机保留，请用原钱包查询');
        op=await api('/tapesend/main/hash',{operationId:op.id,step,hash:tx.hash});
      }
    }
    onProgress(op);
    for(let i=0;op.transactions[step]?.status==='pending'&&i<20;i++){
      if(!isCurrent())throw Error('钱包已切换；后续开通停止，原交易保留');
      await wait(2000);op=await api('/tapesend/main/sync',{operationId:op.id});onProgress(op);
    }
    if(op.transactions[step]?.status!=='confirmed')throw Error(op.transactions[step]?.status==='failed'?'原开通交易链上失败，请核对原哈希':'原开通仍待链上核验；稍后继续只查询原交易，不重复付款');
  }
  op=await api('/tapesend/main/sync',{operationId:op.id});onProgress(op);
  if(op.status!=='ready')throw Error('容器归属和加密公钥仍待核验，尚未启用');
  return op;
}
