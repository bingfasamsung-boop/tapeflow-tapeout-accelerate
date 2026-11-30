import * as SDK from './vendor/relay/client.mjs';
import {RELAY_HOST,RELAY_PROFILE_SCHEMA,RELAY_PROFILE_LIFETIME,deriveRelaySecrets,relayProfileText,verifyRelayProfile,relayRecordFrame,splitRelayFrame,RelayAssembler,verifyRelayFrame} from './relay-protocol.mjs';

const enc=new TextEncoder(),same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
export const relayEnabled=s=>s.chainId===196&&s.meta?.relay?.enabled&&s.meta.relay.chains?.includes(196);
export function initRelayChat({s,E,api,verifyRecord,refreshOrder,onChange=()=>{},http=globalThis.fetch,clock=()=>Date.now()}){
  let active=null;
  const valid=c=>active===c&&!c.abort.signal.aborted&&s.communicationAuthorized&&s.identity===c.identity&&same(s.wallet,c.wallet)&&s.chainId===196&&s.order?.id===c.order.id&&Boolean(s.order.myEnvelope);
  function notify(c){if(valid(c))onChange()}
  function reset(){const c=active;active=null;if(!c)return;c.abort.abort();clearTimeout(c.timer);c.secrets?.signing.fill(0);c.secrets?.encryption.fill(0);c.assembler.clear();c.outgoing.clear();c.status.clear();c.peers=[];c.bound=null}
  function context(){
    if(!relayEnabled(s)||!s.communicationAuthorized||!s.identity||!s.recordKey||!s.order?.myEnvelope){reset();return null}
    if(active&&valid(active))return active;
    reset();active={identity:s.identity,wallet:s.wallet,order:{id:s.order.id,chainId:s.order.chainId},abort:new AbortController(),assembler:new RelayAssembler(),outgoing:new Map(),status:new Map(),peers:[],phase:'idle',lastAttempt:0,peersAt:0,polling:false};return active;
  }
  const current=c=>{if(!valid(c))throw Error('钱包或订单已切换，已停止中继操作')};
  function network(c){return async(input,init={})=>{
    current(c);const u=new URL(input);
    if(u.protocol!=='https:'||!/^relay[1-5]\.taperelay\.com$/.test(u.hostname)||!['','443','4246'].includes(u.port)||u.username||u.password||!u.pathname.startsWith('/v1/'))throw Error('中继节点地址不受信任');
    const signals=[c.abort.signal,AbortSignal.timeout(12000),...(init.signal?[init.signal]:[])];
    return http(input,{...init,signal:AbortSignal.any(signals),credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store'});
  }}
  async function identity(c){
    if(c.identityPromise)return c.identityPromise;
    c.identityPromise=(async()=>{
      const secrets=await deriveRelaySecrets(c.identity.secretKey,c.order,c.wallet);
      if(!valid(c)){secrets.signing.fill(0);secrets.encryption.fill(0);current(c)}
      c.secrets=secrets;c.me=SDK.newSelfIdentity({host:RELAY_HOST,privateKey:secrets.signing});c.auth=SDK.selfAuth(secrets.signing,RELAY_HOST);c.keys={secretKey:secrets.encryption,publicKey:SDK.publicKeyOf(secrets.encryption)};
      c.http=network(c);c.client=SDK.createClient({fetch:c.http,timeoutMs:12000});
    })();return c.identityPromise;
  }
  async function profile(){
    const c=context();if(!c)throw Error('请先解锁当前 X Layer 订单');
    if(c.profilePromise)return c.profilePromise;
    c.profilePromise=(async()=>{
      await identity(c);current(c);
      if(c.bound&&c.bound.profile.expiresAt-clock()>3600000)return c.bound;
      const createdAt=clock(),p={schema:RELAY_PROFILE_SCHEMA,orderId:c.order.id,chainId:196,wallet:c.wallet.toLowerCase(),account:c.me.account,encryptionKey:'0x'+SDK.hex(c.keys.publicKey),createdAt,expiresAt:createdAt+RELAY_PROFILE_LIFETIME};
      const signature=E.hexlify(new Uint8Array(await crypto.subtle.sign('Ed25519',s.recordKey.privateKey,enc.encode(relayProfileText(c.order,p)))));current(c);
      const result=await api('/orders/'+c.order.id+'/relay-profile',{profile:p,signature},{signal:c.abort.signal});current(c);
      await verifyRelayProfile(E,c.order,result.profile);current(c);c.bound=result.profile;return c.bound;
    })();try{return await c.profilePromise}finally{c.profilePromise=null}
  }
  async function peers(c,{force=false}={}){
    if(!force&&clock()-c.peersAt<10000)return c.peers;
    const result=await api('/orders/'+c.order.id+'/relay-profiles',undefined,{signal:c.abort.signal});current(c);
    const accepted=[];
    for(const bound of (result.profiles||[]).slice(0,6)){
      try{const p=await verifyRelayProfile(E,c.order,bound);if(!same(p.wallet,c.wallet))accepted.push(bound)}catch{}
    }
    current(c);c.peers=accepted;c.peersAt=clock();
    const accounts=accepted.map(b=>b.profile.account),changed=JSON.stringify(accounts)!==JSON.stringify(c.allowed||[]);
    if(changed){const blocked=(c.allowed||[]).filter(a=>!accounts.includes(a));await SDK.updateSenders(c.http,c.auth,{allow:accounts,block:blocked,now:Math.floor(clock()/1000)});current(c);c.allowed=accounts}
    return accepted;
  }
  function schedule(c){if(!valid(c)||c.timer)return;c.timer=setTimeout(()=>{c.timer=null;void poll(c)},globalThis.document?.hidden?30000:5000)}
  async function activate({force=false}={}){
    const c=context();if(!c)return null;
    if(c.activation)return c.activation;
    if(!force&&c.phase==='unavailable'&&clock()-c.lastAttempt<30000)return null;
    if(!force&&c.phase==='ready'&&clock()-c.lastAttempt<30000){schedule(c);return c}
    c.lastAttempt=clock();c.phase='connecting';notify(c);
    c.activation=(async()=>{
      await profile();current(c);
      if(!c.keyPublished){
        let published;
        try{published=await SDK.fetchSelfKey(c.http,c.me.account)}catch(e){if(e.code!=='no-encryption-key')throw e}
        current(c);
        if(published){if(SDK.hex(published.key)!==SDK.hex(c.keys.publicKey))throw Error('中继公钥与当前解密身份不一致')}
        else await SDK.publishSelfKey(c.http,c.auth,c.keys.publicKey,{now:Math.floor(clock()/1000)});
        current(c);c.keyPublished=true;
      }
      await peers(c,{force:true});current(c);c.phase='ready';schedule(c);notify(c);return c;
    })();
    try{return await c.activation}catch(e){if(valid(c)){c.phase='unavailable';c.error=e.message;notify(c);schedule(c)}return null}finally{c.activation=null}
  }
  async function canonical(c,message){
    current(c);let saved=s.order.messages?.find(m=>m.id===message.id);
    if(!saved){await refreshOrder(c.order.id);current(c);saved=s.order.messages?.find(m=>m.id===message.id)}
    return saved&&saved.cipher===message.cipher&&saved.record?.signature===message.record.signature&&same(saved.sender,message.sender)&&saved.time===message.time;
  }
  async function poll(c){
    if(!valid(c)||c.polling)return;c.polling=true;
    try{
      if(c.phase!=='ready'){await activate();return}
      await peers(c);current(c);let cursor;
      for(let pageNumber=0;pageNumber<3;pageNumber++){
        const page=await c.client.inbox(RELAY_HOST,c.auth,{cursor,limit:100});current(c);const ids=[];
        for(const item of (page.items||[]).slice(0,100)){
          if(item.read)continue;
          const opened=SDK.openSelfNotice(item,c.keys,{me:c.me.account});
          if(!opened.ok||!c.peers.some(b=>b.profile.account===opened.from))continue;
          try{
            const complete=c.assembler.accept(opened.from,opened.text,opened.id,c.order,clock());if(!complete)continue;
            const hash=E.hexlify(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(complete.text))));
            if(hash!==complete.digest)throw Error('中继消息摘要不一致');
            const message=await verifyRelayFrame(E,c.order,complete.text,opened.from,verifyRecord,{now:clock()});current(c);
            if(message.id!==complete.messageId||!await canonical(c,message))continue;
            current(c);ids.push(...complete.ids);c.status.set(message.id,'received');notify(c);
          }catch{ids.push(opened.id)} // unusable packets never become evidence or order actions
        }
        const unique=[...new Set(ids)];for(let i=0;i<unique.length;i+=100){current(c);await c.client.markRead(RELAY_HOST,c.auth,unique.slice(i,i+100))}
        cursor=page.next;if(!cursor)break;
      }
    }catch(e){if(valid(c)){c.phase='unavailable';c.error=e.message;notify(c)}}finally{c.polling=false;schedule(c)}
  }
  async function transmit(message){
    const c=context();if(!c)throw Error('请解锁当前 X Layer 订单');
    if(c.sending)throw Error('中继正在发送，请稍后重试');c.sending=true;c.status.set(message.id,'pending');notify(c);
    try{
      if(!await activate({force:true}))throw Error('中继暂不可用');current(c);
      const targets=await peers(c,{force:true});if(!targets.length)throw Error('对方尚未解锁中继聊天');
      let packet=c.outgoing.get(message.id);
      if(!packet){const text=relayRecordFrame(c.order,message,c.bound),digest=E.hexlify(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(text))));packet={text,digest,peers:new Map()};if(c.outgoing.size>=16)c.outgoing.delete(c.outgoing.keys().next().value);c.outgoing.set(message.id,packet)}
      let submitted=0;
      for(const target of targets){
        current(c);const p=target.profile;
        try{
          let notices=packet.peers.get(p.account);
          if(!notices){
            const {key}=await SDK.fetchSelfKey(c.http,p.account);current(c);if('0x'+SDK.hex(key)!==p.encryptionKey)throw Error('对方中继公钥与钱包凭证不一致');
            const fragments=splitRelayFrame(packet.text,{order:c.order,messageId:message.id,digest:packet.digest});notices=[];
            for(const part of fragments){current(c);const notice=SDK.makeSelfNotice({from:c.me.account,to:p.account,message:part,recipientKey:key,ownKey:c.keys,createdAt:Math.floor(clock()/1000)});notices.push({part,key,signed:await SDK.signSelfNotice(c.auth,notice),accepted:false})}
            packet.peers.set(p.account,notices);
          }
          // A retry reuses each signed notice id and the original canonical record.
          for(const n of notices){
            current(c);
            if(n.accepted){
              let delivered;
              try{delivered=await SDK.deliveryStatus(c.client,RELAY_HOST,n.signed.id)}catch(e){if(e.status!==404)throw e}
              current(c);
              if(!delivered||delivered.status==='failed'){
                n.signed=await SDK.signSelfNotice(c.auth,SDK.makeSelfNotice({from:c.me.account,to:p.account,message:n.part,recipientKey:n.key,ownKey:c.keys,createdAt:Math.floor(clock()/1000)}));n.accepted=false;
              }
            }
            if(!n.accepted){await SDK.submitSelfNotice(c.http,c.auth,n.signed,{now:Math.floor(clock()/1000)});current(c);n.accepted=true}
          }
          submitted++;
        }catch(e){current(c);c.error=e.message}
      }
      current(c);if(!submitted)throw Error('中继未收下完整消息');
      c.status.set(message.id,submitted===targets.length?'submitted':'partial');notify(c);return submitted===targets.length?'submitted':'partial';
    }catch(e){if(valid(c)){c.status.set(message.id,'pending');notify(c)}throw e}finally{c.sending=false}
  }
  function state(){const c=active;return c&&valid(c)?{phase:c.phase,peerCount:c.peers.length,status:c.status}:null}
  return {profile,activate,transmit,state,reset,update:()=>void activate()};
}
