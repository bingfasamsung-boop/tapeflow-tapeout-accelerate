import {MAINNET_TAPESEND} from './tapesend-mainnet-protocol.mjs';
const check=(ok,message)=>{if(!ok)throw Error(message)},same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
export const recoveryTypes={ChatRecovery:[['wallet','address'],['chatAccount','address'],['chainId','uint64'],['purpose','uint8'],['circuits','address'],['tokenId','uint256'],['target','address'],['value','uint256'],['dataHash','bytes32'],['nonce','uint64'],['gasPrice','uint128'],['gasLimit','uint32'],['expiresAt','uint64'],['salt','bytes32']].map(([name,type])=>({name,type}))};
export const recoveryTyped=p=>({domain:{name:'TapeFlow Chat Recovery',version:'1',chainId:p.chainId,verifyingContract:MAINNET_TAPESEND[p.chainId]?.hub},types:recoveryTypes,value:p});
export const transferABI=['function transferFrom(address from,address to,uint256 tokenId)','event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)'];
export function recoveryCall(E,p){
  check(E.isAddress(p.wallet)&&E.isAddress(p.chatAccount)&&!same(p.wallet,p.chatAccount)&&!same(p.wallet,E.ZeroAddress)&&!same(p.chatAccount,E.ZeroAddress),'取回账户无效');
  if(Number(p.purpose)===2){check(same(p.target,p.wallet)&&same(p.circuits,E.ZeroAddress)&&BigInt(p.tokenId)===0n&&BigInt(p.value)>0n,'余额只能取回原钱包');return {target:p.wallet,value:BigInt(p.value),data:'0x'}}
  check(Number(p.purpose)===3&&E.isAddress(p.circuits)&&!same(p.circuits,E.ZeroAddress)&&!same(p.circuits,p.wallet)&&!same(p.circuits,p.chatAccount)&&same(p.target,p.circuits)&&BigInt(p.tokenId)>0n&&BigInt(p.value)===0n,'仅允许把指定容器转回原钱包');
  return {target:p.circuits,value:0n,data:new E.Interface(transferABI).encodeFunctionData('transferFrom',[p.chatAccount,p.wallet,p.tokenId])};
}
export function verifyRecovery(E,{permit,signature,wallet,account,now=Math.floor(Date.now()/1000),historical=false}){
  const p=permit;check(MAINNET_TAPESEND[p.chainId]&&same(p.wallet,wallet)&&same(p.chatAccount,account),'取回授权不是当前钱包或网络');
  check(historical||Number(p.expiresAt)>now&&Number(p.expiresAt)<=now+1800,'取回授权已过期');
  check(Number.isSafeInteger(Number(p.nonce))&&Number(p.nonce)>=0&&BigInt(p.gasPrice)>0n&&Number(p.gasLimit)>=21000&&Number(p.gasLimit)<=300000&&E.isHexString(p.salt,32),'取回交易费用或序号无效');
  const call=recoveryCall(E,p);check(same(E.keccak256(call.data),p.dataHash),'取回数据被更改');
  const typed=recoveryTyped(p);check(same(E.verifyTypedData(typed.domain,typed.types,typed.value,signature),wallet),'取回需要原钱包独立确认，聊天授权无效');
  return {id:E.TypedDataEncoder.hash(typed.domain,typed.types,typed.value),call};
}
