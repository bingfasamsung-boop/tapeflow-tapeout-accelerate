const check=(ok,message)=>{if(!ok)throw Error(message)};
export const transferABI=['function safeTransferFrom(address,address,uint256)','event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)'];
export function importTyped(value){return {domain:{name:'TapeFlow Container Import',version:'1',chainId:Number(value.chainId),verifyingContract:value.circuits},types:{ContainerImport:[{name:'wallet',type:'address'},{name:'chatAccount',type:'address'},{name:'chainId',type:'uint256'},{name:'circuits',type:'address'},{name:'tokenId',type:'uint256'},{name:'nonce',type:'uint256'},{name:'maxGasPrice',type:'uint256'},{name:'gasLimit',type:'uint256'},{name:'expiresAt',type:'uint256'},{name:'salt',type:'bytes32'}]},value}}
export function importCall(E,value){
  check(E.isAddress(value.wallet)&&E.isAddress(value.chatAccount)&&value.wallet.toLowerCase()!==value.chatAccount.toLowerCase()&&E.isAddress(value.circuits)&&BigInt(value.tokenId)>0n,'容器迁移身份无效');
  return {chainId:Number(value.chainId),from:E.getAddress(value.wallet),to:E.getAddress(value.circuits),value:'0',data:new E.Interface(transferABI).encodeFunctionData('safeTransferFrom',[value.wallet,value.chatAccount,value.tokenId]),nonce:Number(value.nonce),gasPrice:String(value.maxGasPrice),gasLimit:Number(value.gasLimit)};
}
export function verifyImport(E,value,signature,{wallet,account,chainId,now}){
  const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
  check(same(value.wallet,wallet)&&same(value.chatAccount,account)&&Number(value.chainId)===chainId&&Number.isSafeInteger(Number(value.nonce))&&Number(value.nonce)>=0&&BigInt(value.maxGasPrice)>0n&&Number(value.gasLimit)>=21000&&Number(value.gasLimit)<=300000&&Number(value.expiresAt)>now&&Number(value.expiresAt)<=now+1800&&E.isHexString(value.salt,32),'迁移授权无效或过期');
  importCall(E,value);const t=importTyped(value);check(same(E.verifyTypedData(t.domain,t.types,t.value,signature),wallet),'容器迁移须由主钱包单独确认');return E.TypedDataEncoder.hash(t.domain,t.types,t.value);
}
