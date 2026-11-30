// Main-wallet TapeSend: container stays in the primary wallet. Setup and
// per-message Gas are explicit wallet transactions, never an implied allowance.
import {MAINNET_TAPESEND} from './tapesend-mainnet-protocol.mjs';
import {setupQuoteHash,expectedSetupCall} from './tapesend-account-setup.mjs';
import {messageTypes} from './chat-protocol.mjs';
const check=(ok,message)=>{if(!ok)throw Error(message)};
export const mainSetupTypes={MainWalletTapeSendSetup:[['wallet','address'],['chainId','uint64'],['quoteHash','bytes32'],['publicKey','bytes32'],['expiresAt','uint64'],['maxGasPrice','uint128'],['maxGasUnits','uint32'],['setupGasBudget','uint128'],['salt','bytes32']].map(([name,type])=>({name,type}))};
export const mainPermissionTypes={MainWalletTapeSendPermission:[['orderKey','bytes32'],['chainId','uint64'],['wallet','address'],['peer','address'],['sessionKey','address'],['circuits','address'],['tokenId','uint256'],['endpoint','bytes32'],['expiresAt','uint64'],['maxMessages','uint32'],['salt','bytes32'],['sendMode','uint8']].map(([name,type])=>({name,type}))};
const domain=(chainId,name)=>{check(MAINNET_TAPESEND[chainId],'当前链未配置 TapeSend');return {name,version:'1',chainId,verifyingContract:MAINNET_TAPESEND[chainId].hub}};
export const mainSetupTyped=p=>({domain:domain(p.chainId,'TapeFlow Main Wallet Setup'),types:mainSetupTypes,value:p});
export const mainWalletPermissionTyped=p=>({domain:domain(p.chainId,'TapeFlow Main Wallet TapeSend'),types:mainPermissionTypes,value:p});
export const mainWalletMessageTyped=(p,permissionId,value)=>({domain:mainWalletPermissionTyped(p).domain,types:messageTypes,value:{permissionId,...value}});
export function mainSetupGrantFor(E,q,publicKey,{now=Math.floor(Date.now()/1000)}={}){
  check(q.expiresAt>Date.now()&&q.account.toLowerCase()===q.wallet.toLowerCase()&&E.isHexString(publicKey,32),'主钱包开通报价已过期或身份错误');
  return mainSetupTyped({wallet:q.wallet,chainId:q.chainId,quoteHash:setupQuoteHash(E,q),publicKey,expiresAt:now+1800,maxGasPrice:q.maxGasPrice,maxGasUnits:q.maxGasUnits,setupGasBudget:q.setupGasBudget,salt:E.hexlify(crypto.getRandomValues(new Uint8Array(32)))});
}
export const mainSetupCall=(E,op,step)=>expectedSetupCall(E,{quote:op.quote,step,tokenId:op.tokenId,publicKey:op.publicKey});
export function mainSetupSteps(q){return q.kind==='create'?[...(q.candidate.needMint?['resource']:[]),'create',...(BigInt(q.openWei)>0n?['open']:[]),'key']:q.kind==='buy'?['buy',...(BigInt(q.openWei)>0n?['open']:[]),'key']:q.kind==='open'?['open','key']:q.kind==='key'?['key']:[]}
