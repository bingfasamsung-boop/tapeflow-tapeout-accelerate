// TapeRelay transports signed ciphertext; order authorization and arbitration remain authoritative.
export const RELAY_HOST='relay1.taperelay.com:4246';
export const RELAY_PROFILE_SCHEMA='tapeflow.relay-profile.v1';
export const RELAY_PACKET_SCHEMA='tapeflow.relay-packet.v1';
export const RELAY_PROFILE_LIFETIME=30*86400000;
export const RELAY_MAX_PARTS=128;
export const RELAY_MAX_FRAME=180000;
const hex32=/^0x[0-9a-f]{64}$/;
const orderId=/^TF-[A-F0-9]{16}$/;
const wallet=/^0x[0-9a-f]{40}$/;
const account=/^key:0x[0-9a-f]{40}@relay[1-5]\.taperelay\.com:4246$/;
const check=(ok,message)=>{if(!ok)throw Error(message)};
export function normalizeRelayProfile(value,order,{now=Date.now(),fresh=false}={}){
  check(value&&typeof value==='object'&&!Array.isArray(value),'通讯身份格式无效');
  const p={schema:RELAY_PROFILE_SCHEMA,orderId:String(value.orderId||''),chainId:Number(value.chainId),wallet:String(value.wallet||'').toLowerCase(),account:String(value.account||''),encryptionKey:String(value.encryptionKey||''),createdAt:value.createdAt,expiresAt:value.expiresAt};
  check(value.schema===p.schema&&orderId.test(p.orderId)&&p.orderId===order.id&&p.chainId===Number(order.chainId)&&p.chainId===196,'通讯身份不属于当前 X Layer 订单');
  check(wallet.test(p.wallet)&&account.test(p.account)&&hex32.test(p.encryptionKey),'通讯身份地址或公钥无效');
  check(Number.isSafeInteger(p.createdAt)&&Number.isSafeInteger(p.expiresAt)&&p.createdAt<=now+300000&&p.expiresAt>now&&p.expiresAt>p.createdAt&&p.expiresAt-p.createdAt<=RELAY_PROFILE_LIFETIME,'通讯身份已过期或有效期无效');
  check(!fresh||Math.abs(p.createdAt-now)<=300000,'通讯身份签发时间已失效');
  return p;
}
export function relayProfileText(order,p){
  return ['TapeFlow Relay Profile v1','Origin: https://tapeflow.world','Order: '+order.id,'Chain ID: '+order.chainId,'Wallet: '+p.wallet.toLowerCase(),'Relay account: '+p.account,'Encryption key: '+p.encryptionKey,'Created at: '+p.createdAt,'Expires at: '+p.expiresAt].join('\n');
}
export function relayProfileKey(order,wallet){return order.chainId+':'+order.id+':'+String(wallet).toLowerCase()}
export async function verifyRelayProfile(E,order,bound,{now=Date.now(),subtle=globalThis.crypto?.subtle}={}){
  const p=normalizeRelayProfile(bound.profile,order,{now}),proof=bound.proof;
  check(subtle&&proof&&hex32.test(proof.publicKey||'')&&typeof proof.challenge==='string'&&proof.challenge.length<4000&&proof.challenge.startsWith('TapeFlow local sign-in\n')&&proof.challenge.includes('Chain: '+p.chainId+'\n')&&proof.challenge.includes('Record signing key: '+proof.publicKey+'\n'),'通讯身份缺少钱包凭证');
  check(E.verifyMessage(proof.challenge,proof.signature).toLowerCase()===p.wallet,'通讯身份钱包签名不匹配');
  check(/^0x[0-9a-f]{128}$/.test(bound.signature||''),'通讯身份签名无效');
  const key=await subtle.importKey('raw',E.getBytes(proof.publicKey),'Ed25519',false,['verify']);
  check(await subtle.verify('Ed25519',key,E.getBytes(bound.signature),new TextEncoder().encode(relayProfileText(order,p))),'通讯身份签名被改动');
  return p;
}
export function relayRecordFrame(order,message,profile){
  check(message&&message.record&&message.id===message.record.id&&typeof message.cipher==='string','消息缺少签名记录');
  const text=JSON.stringify({schema:'tapeflow.relay-record.v1',orderId:order.id,chainId:order.chainId,messageId:message.id,cipher:message.cipher,record:message.record,profile});
  check(text.length<=RELAY_MAX_FRAME,'消息过大，无法通过中继传递；原加密记录仍可使用');return text;
}
export function splitRelayFrame(text,{order,messageId,digest,chunkSize=1500}){
  check(typeof text==='string'&&text.length<=RELAY_MAX_FRAME&&hex32.test(digest)&&Number.isInteger(chunkSize)&&chunkSize>=500&&chunkSize<=1800,'中继消息参数无效');
  const total=Math.ceil(text.length/chunkSize);check(total>0&&total<=RELAY_MAX_PARTS,'中继消息分段过多');
  return Array.from({length:total},(_,index)=>JSON.stringify({schema:RELAY_PACKET_SCHEMA,orderId:order.id,chainId:order.chainId,messageId,digest,index,total,data:text.slice(index*chunkSize,(index+1)*chunkSize)}));
}
export function parseRelayPacket(text,order){
  check(typeof text==='string'&&text.length<=2300,'中继分段过大');const p=JSON.parse(text);
  check(p.schema===RELAY_PACKET_SCHEMA&&p.orderId===order.id&&p.chainId===order.chainId&&/^[-a-f0-9]{36}$/i.test(p.messageId||'')&&hex32.test(p.digest||''),'中继分段不属于当前订单');
  check(Number.isInteger(p.total)&&p.total>0&&p.total<=RELAY_MAX_PARTS&&Number.isInteger(p.index)&&p.index>=0&&p.index<p.total&&typeof p.data==='string'&&p.data.length<=1800,'中继分段无效');return p;
}
export async function deriveRelaySecrets(secret,order,wallet,{subtle=globalThis.crypto.subtle}={}){
  check(secret instanceof Uint8Array&&secret.length===32&&order.chainId===196,'请解锁当前 X Layer 订单');
  const input=await subtle.importKey('raw',secret,'HKDF',false,['deriveBits']);
  const derive=async purpose=>new Uint8Array(await subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt:new TextEncoder().encode('TapeFlow Relay separate identities v1'),info:new TextEncoder().encode([purpose,order.chainId,order.id,wallet.toLowerCase(),RELAY_HOST].join('/'))},input,256));
  return {signing:await derive('secp256k1'),encryption:await derive('x25519')};
}
export class RelayAssembler{
  constructor(){this.frames=new Map()}
  clear(){this.frames.clear()}
  accept(from,text,noticeId,order,now=Date.now()){
    for(const [key,f] of this.frames)if(now-f.time>120000)this.frames.delete(key);
    const p=parseRelayPacket(text,order),key=from+':'+p.messageId+':'+p.digest;
    let f=this.frames.get(key);
    if(!f){if(this.frames.size>=8)this.frames.delete(this.frames.keys().next().value);f={time:now,total:p.total,parts:new Map(),ids:new Set(),size:0};this.frames.set(key,f)}
    check(f.total===p.total,'中继分段数量不一致');
    const prior=f.parts.get(p.index);check(prior===undefined||prior===p.data,'中继分段内容不一致');
    if(prior===undefined){f.parts.set(p.index,p.data);f.size+=p.data.length}
    if(f.size>RELAY_MAX_FRAME){this.frames.delete(key);throw Error('中继消息过大')}
    if(typeof noticeId==='string'&&f.ids.size<RELAY_MAX_PARTS*2)f.ids.add(noticeId);
    if(f.parts.size!==p.total)return null;
    this.frames.delete(key);return {text:Array.from({length:p.total},(_,i)=>f.parts.get(i)).join(''),digest:p.digest,messageId:p.messageId,ids:[...f.ids]};
  }
}
export async function verifyRelayFrame(E,order,text,from,verifyRecord,{now=Date.now()}={}){
  check(typeof text==='string'&&text.length<=RELAY_MAX_FRAME,'中继消息过大');
  const f=JSON.parse(text),r=f.record;
  check(f.schema==='tapeflow.relay-record.v1'&&f.orderId===order.id&&f.chainId===order.chainId&&r&&r.id===f.messageId&&/^[-a-f0-9]{36}$/i.test(r.id),'中继消息不属于当前订单');
  const p=await verifyRelayProfile(E,order,f.profile,{now});
  check(p.account===from&&p.wallet===String(r.sender).toLowerCase(),'中继发送者与订单签名不一致');
  check(Number.isSafeInteger(r.time)&&r.time<=now+300000&&typeof f.cipher==='string'&&f.cipher.length<=150000&&f.cipher.length%2===0&&/^0x[0-9a-f]+$/i.test(f.cipher),'中继消息记录无效');
  const message={id:r.id,sender:r.sender,time:r.time,cipher:f.cipher,record:r};
  check(await verifyRecord(order,message),'中继消息缺少可验证的订单签名');return message;
}
