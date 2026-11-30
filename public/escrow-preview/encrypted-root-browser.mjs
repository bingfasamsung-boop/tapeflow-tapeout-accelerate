import {ORDER_CHAT_ABI} from './order-chat-protocol.mjs';
import {MAINNET_TAPESEND,setupABI} from './tapesend-mainnet-protocol.mjs';
// Each root-wallet transaction remains explicit in the user's wallet. No
// alternate sender, Gas funding, NFT purchase or signing key is inferred.
export async function sendEncryptedRoot({E,o,messageId,s,api,isCurrent,root=window,toast}){
  const base='/orders/'+o.id+'/chat/',ctx=await api(base+'message-context',{messageId}),storageKey='tapeflow.root-chat.v1:'+o.chainId+':'+s.wallet.toLowerCase()+':'+messageId;
  const prior=ctx.prior;if(prior?.rootIntent?.candidateHash){await api(base+'sync-message',{messageId});return}
  const local=root.localStorage.getItem(storageKey);if(local){await api(base+'root-hash',{messageId,hash:local});return}
  if(prior?.rootIntent){const hash=root.prompt('原钱包交易结果尚未确认。请从钱包活动记录复制交易哈希；不会重新请求付款。');if(hash)await api(base+'root-hash',{messageId,hash:hash.trim()});return}
  const record=await api(base+'root-intent',{messageId}),proposal=record.rootIntent?.proposal;if(!proposal||!isCurrent())throw Error('钱包或订单已切换；原交易意图已保留，未重复请求付款');
  const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase(),p=record.permission?.value;
  if(!p||!same(p.wallet,s.wallet)||!same(p.orderKey,E.id(o.id))||!same(record.value.messageKey,E.id(messageId)))throw Error('消息签名不属于当前订单或本人');
  let target,data;if(record.mode==='encrypted'){target=s.meta.chat?.[o.chainId]?.contract;data=new E.Interface(ORDER_CHAT_ABI).encodeFunctionData('post',[p,record.permission.signature,record.value,record.sessionSignature,record.payload])}
  else if(record.mode==='tapesend'&&record.permission.kind==='mainnet-main-wallet'){target=MAINNET_TAPESEND[o.chainId].hub;const t=record.tapeSend;data=new E.Interface(setupABI.hub).encodeFunctionData('send',[t.sender.circuits,t.sender.tokenId,t.recipient.endpoint,record.value.messageKey,record.payload]);if(!same(p.circuits,t.sender.circuits)||String(p.tokenId)!==String(t.sender.tokenId)||!same(p.endpoint,t.recipient.endpoint))throw Error('TapeSend 容器不属于原消息授权')}
  else throw Error('不是已确认的主钱包消息用途');
  if(proposal.chainId!==o.chainId||!same(proposal.from,s.wallet)||!E.isAddress(target)||!same(proposal.to,target)||!same(proposal.data,data)||BigInt(proposal.value)!==0n||!Number.isSafeInteger(proposal.nonce)||proposal.nonce<0||BigInt(proposal.gasLimit)<21000n||BigInt(proposal.gasLimit)>600000n||BigInt(proposal.gasPrice)<=0n||BigInt(proposal.gasPrice)>3000000000n)throw Error('主钱包消息交易与当前订单不匹配');
  try{toast('请在钱包核对本条消息 Gas；本金为 0，附件不上链');const tx=await s.signer.sendTransaction({...proposal,value:0n,gasLimit:BigInt(proposal.gasLimit),gasPrice:BigInt(proposal.gasPrice)});root.localStorage.setItem(storageKey,tx.hash);if(!isCurrent())return;await api(base+'root-hash',{messageId,hash:tx.hash})}catch(e){if(e.code==='ACTION_REJECTED'||e.code===4001||e.info?.error?.code===4001){await api(base+'root-cancel',{messageId});throw Error('钱包已拒绝；消息已加密保存，未确认上链。可以稍后继续。')}throw e}
}
