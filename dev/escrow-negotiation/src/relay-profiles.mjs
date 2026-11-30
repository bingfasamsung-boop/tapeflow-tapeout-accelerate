import {normalizeRelayProfile,relayProfileKey,verifyRelayProfile} from '../public/relay-protocol.mjs';

const check=(ok,status,message)=>{if(!ok)throw Object.assign(Error(message),{status})};
// A relay identity is an address book entry, never a new grant of order access.
// In particular, an arbiter must pass the existing confirmed dispute check AND
// have the original evidence-key envelope before any identity is exposed.
export function createRelayProfiles({store,E,authorizedRoom}){
  async function room(id,session){
    check(session?.scope==='communication'&&session.recordProof,403,'请先解锁当前订单的消息管理');
    check(session.chainId===196,409,'TapeRelay 仅在 X Layer 订单启用，BSC 保持原有通讯方式');
    const o=await authorizedRoom(id,session.wallet);
    check(o.chainId===session.chainId,403,'订单与钱包会话网络不匹配');
    check(Boolean(o.envelopes?.[session.wallet.toLowerCase()]),403,'请先取得本订单的加密证据授权');
    return o;
  }
  async function list(id,session){
    const o=await room(id,session),profiles=[];
    for(const [key,bound] of Object.entries(store.data.relayProfiles||{})){
      if(key!==relayProfileKey(o,bound.profile?.wallet))continue;
      try{
        const p=await verifyRelayProfile(E,o,bound);
        const peer=await authorizedRoom(id,p.wallet);
        if(peer.envelopes?.[p.wallet])profiles.push(structuredClone(bound));
      }catch(e){if(e.status&&e.status!==404)throw e} // expired/invalid entries grant no access
    }
    return {profiles};
  }
  async function put(id,session,body){
    const o=await room(id,session);check(!o.cancelled,409,'已取消订单不能启用新的中继身份');
    let profile,bound;
    try{
      profile=normalizeRelayProfile(body.profile,o,{fresh:true});
      check(profile.wallet===session.wallet.toLowerCase(),403,'通讯身份不属于当前钱包');
      bound={profile,signature:body.signature,proof:structuredClone(session.recordProof)};
      await verifyRelayProfile(E,o,bound);
    }catch(e){if(!e.status)e.status=400;throw e}
    await store.mutate(data=>{
      const current=data.orders[id];
      check(current&&!current.cancelled&&current.envelopes?.[profile.wallet],409,'订单或加密证据授权已变化');
      data.relayProfiles??={};data.relayProfiles[relayProfileKey(o,profile.wallet)]=bound;
    });
    return {profile:bound};
  }
  return {list,put};
}
