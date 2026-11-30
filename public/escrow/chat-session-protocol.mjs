// Wallet-controlled restricted execution, not blanket signing permission.
// No RPC broadcast, wallet authorization or purchase occurs in this module.
export const chatWalletTypes={
  Call:[{name:'target',type:'address'},{name:'value',type:'uint256'},{name:'data',type:'bytes'}],
  BatchedCall:[{name:'calls',type:'Call[]'},{name:'nonce',type:'uint256'},{name:'validUntil',type:'uint48'},{name:'walletImpl',type:'address'}]
};
const callTuple='tuple(address target,uint256 value,bytes data)';
export const chatWalletABI=[
  'function execute('+callTuple+'[] calls)',
  'function executeWithRelayer(tuple('+callTuple+'[] calls,uint256 nonce) batch,bytes validatorData)',
  'function getNonce(uint192 key) view returns(uint64)',
  'function getOwnerSettings(bytes32 keyHash) view returns(address validator,address hook,uint40 expiration,bool admin,bool expired)',
  'function IMPLEMENTATION() view returns(address)',
  'function addOwner(bytes32 keyHash,address validator,uint256 settings)',
  'function removeOwner(bytes32 keyHash)'
];
const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
const check=(ok,message)=>{if(!ok)throw Error(message)};
export function chatSessionKeyHash(E,address){check(E.isAddress(address)&&address!==E.ZeroAddress,'聊天会话地址无效');return E.keccak256(E.getBytes(address))}
export function chatSessionOwnerSettings(E,{expiresAt,guard}){
  check(E.isAddress(guard)&&guard!==E.ZeroAddress,'受限聊天模块未部署');
  const expiry=BigInt(expiresAt);check(expiry>0n&&expiry<(1n<<40n),'聊天期限无效');
  // Admin flag remains ZERO. The key cannot change wallet owners or settings.
  return (expiry<<160n)|BigInt(guard);
}
export function chatWalletTyped({wallet,chainId,implementation},batch,validUntil){
  check([56,196,31337].includes(Number(chainId)),'当前网络不支持聊天委托');
  check(batch.calls?.length===1&&BigInt(batch.calls[0].value)===0n,'聊天仅允许一个零金额调用');
  const nonce=BigInt(batch.nonce);check(nonce>>96n!==196n&&nonce>>64n!==196n,'聊天不使用跨链或管理操作队列');
  return {domain:{name:'SmartWallet',version:'2.0.0',chainId:Number(chainId),verifyingContract:wallet},types:chatWalletTypes,value:{...batch,validUntil,walletImpl:implementation}};
}
export async function chatWalletValidationData(E,config,batch,validUntil,session){
  const typed=chatWalletTyped(config,batch,validUntil),signature=await session.signTypedData(typed.domain,typed.types,typed.value);
  const proof=E.AbiCoder.defaultAbiCoder().encode(['tuple('+callTuple+'[] calls,uint256 nonce)','uint48','bytes'],[batch,validUntil,signature]);
  return E.concat([chatSessionKeyHash(E,session.address),E.toBeHex(validUntil,6),proof]);
}
export function boundedChatTransaction(E,{wallet,chainId,implementation,guard,sessionKey},permission,call,gasPrice){
  check([56,196,31337].includes(Number(chainId))&&E.isAddress(implementation)&&E.isAddress(guard),'聊天主网模块尚未核验');
  check(same(sessionKey,permission.sessionKey)&&E.isAddress(wallet)&&!same(wallet,sessionKey),'聊天发送身份不匹配');
  const price=BigInt(gasPrice),units=BigInt(permission.maxGasUnits),budget=BigInt(permission.gasBudget);
  check(price>0n&&price<=BigInt(permission.maxGasPrice)&&units>=100000n&&units<=2000000n&&units*price<=budget,'消息 Gas 超出授权额度');
  check(BigInt(call.value)===0n&&E.isAddress(call.target)&&!same(call.target,wallet)&&!same(call.target,guard),'聊天不能发送资金或修改钱包权限');
  const data=new E.Interface(chatWalletABI).encodeFunctionData('execute',[[call]]);
  return {type:0,chainId:Number(chainId),to:wallet,value:0n,data,gasLimit:units,gasPrice:price};
}
// Unknown or unsupported wallet capability NEVER triggers a raw 7702 signature.
// Enabling the wallet's standard smart-account feature stays in the wallet UI.
export function delegatedChatWallet(E,code,expectedImplementation){
  check(E.isAddress(expectedImplementation),'钱包实现地址无效');
  return typeof code==='string'&&/^0xef0100[0-9a-f]{40}$/i.test(code)&&same('0x'+code.slice(8),expectedImplementation);
}
