import {createUniversalChatAccount} from './chat-account-protocol.mjs';
import {openBrowserIntentStore} from './chat-intent-store.mjs';
import {setupAccountTyped,setupQuoteHash} from './tapesend-account-setup.mjs';
const check=(ok,message)=>{if(!ok)throw Error(message)};
const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
export async function openMainnetChatAccount(E,{secretKey,wallet,chainId}){
  const transient=await createUniversalChatAccount(E,{secretKey,wallet,chainId}),address=transient.metadata().address;transient.lock();
  const intentStore=await openBrowserIntentStore({chainId,account:address});
  const account=await createUniversalChatAccount(E,{secretKey,wallet,chainId,intentStore});check(account.durableJournal,'浏览器未提供持久化恢复存储，不能自动发送');await account.loadJournal();return account;
}
export function setupGrantFor(E,quote,{now=Math.floor(Date.now()/1000)}={}){
  check(quote.expiresAt>Date.now(),'开通报价已过期，请重新检测');
  const value={wallet:quote.wallet,chatAccount:quote.account,chainId:quote.chainId,quoteHash:setupQuoteHash(E,quote),expiresAt:now+1800,maxGasPrice:quote.maxGasPrice,maxGasUnits:quote.maxGasUnits,setupGasBudget:quote.setupGasBudget,chatGasBudget:quote.chatGasBudget,salt:E.hexlify(crypto.getRandomValues(new Uint8Array(32)))};
  return setupAccountTyped(value);
}
// Dependency-injected for isolated browser/fork QA. The only main-wallet
// operation is the explicitly approved funding transfer outside this runner.
export async function runTapeSendSetup({E,account,operation,api,cryptoApi,isCurrent=()=>true,onProgress=()=>{},wait=ms=>new Promise(r=>setTimeout(r,ms)),maxPolls=20}){
  const id=operation.id,q=operation.quote;check(same(q.holder,account.metadata().address),'开通记录不是当前聊天账户');
  const call=(name,body={})=>{check(isCurrent(),'钱包或网络已切换，停止后续步骤');return api('/tapesend/setup/'+name,{operationId:id,...body})};
  const poll=async step=>{
    for(let i=0;i<maxPolls;i++){
      operation=await call('operation');onProgress(operation);
      if(operation.transactions[step]?.status==='confirmed')return;
      check(operation.transactions[step]?.status!=='failed','链上开通步骤失败，请核对原交易，不能重复购买');
      await wait(2000);
    }
    throw Error('交易仍在等待链上确认；可以稍后继续，已签名交易会恢复，不会再次购买');
  };
  const steps=q.kind==='create'?[...(q.candidate.needMint?['resource']:[]),'create',...(BigInt(q.openWei)>0n?['open']:[]),'key']:q.kind==='buy'?['buy',...(BigInt(q.openWei)>0n?['open']:[]),'key']:q.kind==='open'?['open','key']:q.kind==='key'?['key']:[];
  for(const step of steps){
    const ctx=await call('step-context',{step});operation=ctx.operation;onProgress(operation);
    if(ctx.prior){if(ctx.prior.status!=='confirmed'){await call('resume',{step});await poll(step)}continue}
    const local=(await account.loadJournal()).find(row=>row.purpose==='setup'&&row.scopeId===operation.id&&row.step===step);
    if(local){await call('step',{step,rawTransaction:local.rawTransaction,publicKey:local.publicKey});await poll(step);continue}
    let publicKey;
    if(step==='key'){
      const keys=await account.tapeSendKeys({endpoint:operation.endpoint,cpuIndex:q.candidate.cpuIndex,cryptoApi});publicKey=E.hexlify(keys.publicKey);keys.secretKey.fill(0);
    }
    const prepared=await account.prepareSetup({grant:operation.grant,signature:operation.signature,quote:q,step,tokenId:operation.tokenId,publicKey,nonce:ctx.nonce,gasPrice:ctx.gasPrice,gasLimit:ctx.gasLimit});
    check(isCurrent(),'钱包已切换，已签名记录保留但尚未广播');
    // prepareSetup returns only after the exact signed intent is committed to
    // IndexedDB. A backend timeout never creates another signed transaction.
    await call('step',{step,rawTransaction:prepared.rawTransaction,publicKey});await poll(step);
  }
  operation=await call('operation');check(operation.status==='ready'&&operation.endpoint,'信箱尚未通过链上核验，不能显示已开通');onProgress(operation);return operation;
}
