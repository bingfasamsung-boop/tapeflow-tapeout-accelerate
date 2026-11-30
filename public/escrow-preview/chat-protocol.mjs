export const chatDomain=c=>({name:'TapeFlow Order Chat',version:'1',chainId:c.rpcChainId,verifyingContract:c.contract});
export const permissionTypes={ChatPermission:[['orderKey','bytes32'],['logicalChainId','uint64'],['wallet','address'],['peer','address'],['sessionKey','address'],['expiresAt','uint64'],['maxMessages','uint32'],['salt','bytes32']].map(([name,type])=>({name,type}))};
export const messageTypes={ChatMessage:[['permissionId','bytes32'],['messageKey','bytes32'],['savedHash','bytes32'],['payloadHash','bytes32'],['nonce','uint32'],['mode','uint8']].map(([name,type])=>({name,type}))};
export const permissionTyped=(config,value)=>({domain:chatDomain(config),types:permissionTypes,value});
export const chatMessageTyped=(config,permissionId,value)=>({domain:chatDomain(config),types:messageTypes,value:{permissionId,...value}});
export function chatStatusLabel(t){return t?.status==='confirmed'?'已上链':t?.status==='failed'?'上链失败':'待上链'}
// TAP-10 v2 sealed wire format: "TS" | 02 | 01 | E32 | nonce24 |
// commitment32 | slotCount1 | slots(56 each) | ciphertext + AEAD tag16.
// This is structural validation, not proof that an arbitrary sender encrypted.
// Actual encryption/decryption must use the official TapeKit seal/open helpers.
export function assertSealedTapeSend(E,payload){
  const b=E.getBytes(payload),n=b[92];
  if(b.length>16000||b.length<165||b[0]!==0x54||b[1]!==0x53||b[2]!==2||b[3]!==1||n<1||n>16||b.length<93+56*n+16)throw Error('TapeSend 仅支持正式 v2 加密报文；不能发送明文或截断载荷');
  return b;
}
