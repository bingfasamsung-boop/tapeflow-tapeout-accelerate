export const ORDER_CHAT_ABI=[
  'function post(tuple(bytes32 orderKey,uint64 logicalChainId,address wallet,address peer,address sessionKey,uint64 expiresAt,uint32 maxMessages,bytes32 salt),bytes,tuple(bytes32 messageKey,bytes32 savedHash,bytes32 payloadHash,uint32 nonce,uint8 mode),bytes,bytes)',
  'event EncryptedChatPosted(bytes32 indexed orderKey,bytes32 indexed permissionId,bytes32 indexed messageKey,uint64 logicalChainId,address sender,address peer,uint32 nonce,bytes32 savedHash,bytes ciphertext)'
];
export function confirmOrderChat(E,{receipt,config,permission,value,payload}){const iface=new E.Interface(ORDER_CHAT_ABI),events=receipt.logs.filter(l=>l.address.toLowerCase()===config.contract.toLowerCase()).map(l=>{try{return iface.parseLog(l)}catch{return null}}).filter(l=>l?.name==='EncryptedChatPosted');
  const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase(),p=permission.value,found=events.filter(e=>same(e.args.orderKey,p.orderKey)&&same(e.args.permissionId,permission.id)&&same(e.args.messageKey,value.messageKey)&&Number(e.args.logicalChainId)===config.rpcChainId&&same(e.args.sender,p.wallet)&&same(e.args.peer,p.peer)&&Number(e.args.nonce)===value.nonce&&same(e.args.savedHash,value.savedHash)&&same(e.args.ciphertext,payload));if(found.length!==1)throw Error('回执未包含本订单的精确加密消息事件');return true;
}
