import {permissionTypes,messageTypes,chatDomain,assertSealedTapeSend} from './chat-protocol.mjs';
import {memoryIntentStore} from './chat-intent-store.mjs';
import {setupFundingProposal,verifySetupAccountGrant,expectedSetupCall} from './tapesend-account-setup.mjs';
import {verifyRecovery} from './chat-recovery-protocol.mjs';

// Universal-wallet preparation. The primary wallet signs a narrow order scope
// and explicitly funds a small, isolated chat account. No main-wallet private
// key, account upgrade or blanket spending permission is requested here.
// This module signs locally but performs NO RPC calls, purchases or broadcasts.
const check=(ok,message)=>{if(!ok)throw Error(message)};
const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
const callABI=[
  'function send(address circuits,uint256 tokenId,bytes32 to,bytes32 ref,bytes payload)',
  'function post(tuple(bytes32 orderKey,uint64 logicalChainId,address wallet,address peer,address sessionKey,uint64 expiresAt,uint32 maxMessages,bytes32 salt) p,bytes ownerSignature,tuple(bytes32 messageKey,bytes32 savedHash,bytes32 payloadHash,uint32 nonce,uint8 mode) m,bytes sessionSignature,bytes ciphertext)'
];
export const accountScopeTypes={ChatAccountScope:[
  ['orderKey','bytes32'],['wallet','address'],['chatAccount','address'],['peer','address'],
  ['chainId','uint64'],['expiresAt','uint64'],['maxMessages','uint32'],
  ['gasBudget','uint128'],['maxGasPrice','uint128'],['maxGasUnits','uint32'],
  ['encryptedChat','address'],['sendHub','address'],['circuits','address'],
  ['tokenId','uint256'],['endpoint','bytes32']
].map(([name,type])=>({name,type}))};
export const accountScopeTyped=(scope)=>({
  domain:{name:'TapeFlow Chat Account',version:'1',chainId:scope.chainId,verifyingContract:scope.encryptedChat=== '0x0000000000000000000000000000000000000000'?scope.sendHub:scope.encryptedChat},
  types:accountScopeTypes,value:scope
});
export const accountMessageTyped=(scope,permissionId,value)=>({domain:accountScopeTyped(scope).domain,types:messageTypes,value:{permissionId,...value}});

export async function createUniversalChatAccount(E,{secretKey,wallet,chainId,intentStore=memoryIntentStore()}){
  check(E.isAddress(wallet)&&wallet!==E.ZeroAddress&&[56,196,31337].includes(Number(chainId)),'聊天账户身份或网络无效');
  const secret=E.getBytes(secretKey);check(secret.length===32,'请先解锁本地聊天密钥');
  const material=E.concat([new TextEncoder().encode('TapeFlow/isolated-chat-account/v1/'+Number(chainId)+'/'+wallet.toLowerCase()),secret]);
  const seed=new Uint8Array(await crypto.subtle.digest('SHA-256',E.getBytes(material)));
  const account=new E.Wallet(E.hexlify(seed));seed.fill(0);
  check(!same(wallet,account.address),'聊天账户不能与担保钱包相同');
  check(typeof intentStore.read==='function'&&typeof intentStore.mutate==='function','消息恢复存储未配置');
  let cached=[],active=true;
  const metadata=()=>({kind:'isolated-chat-account',version:1,chainId:Number(chainId),wallet:E.getAddress(wallet),address:account.address});
  function scopeCheck(scope,ownerSignature,now){
    check(active,'聊天会话已锁定，请重新连接');
    check(same(scope.wallet,wallet)&&same(scope.chatAccount,account.address)&&Number(scope.chainId)===Number(chainId),'聊天授权与当前账户不匹配');
    check(E.isAddress(scope.peer)&&!same(scope.peer,wallet)&&scope.peer!==E.ZeroAddress&&scope.orderKey!==E.ZeroHash,'本订单的对方或订单编号无效');
    check(Number(scope.expiresAt)>now&&Number(scope.expiresAt)<=now+86400&&Number(scope.maxMessages)>0&&Number(scope.maxMessages)<=100,'聊天授权已过期或范围无效');
    check(E.isAddress(scope.encryptedChat)&&E.isAddress(scope.sendHub)&&(!same(scope.encryptedChat,E.ZeroAddress)||!same(scope.sendHub,E.ZeroAddress)),'主网聊天合约尚未配置');
    check(E.isHexString(scope.orderKey,32),'订单授权编号无效');
    check(BigInt(scope.maxGasPrice)>0n&&BigInt(scope.maxGasUnits)>=100000n&&BigInt(scope.maxGasUnits)<=2000000n&&BigInt(scope.gasBudget)>=BigInt(scope.maxGasPrice)*BigInt(scope.maxGasUnits),'聊天 Gas 预算无效');
    const typed=accountScopeTyped(scope);
    check(same(E.verifyTypedData(typed.domain,typed.types,typed.value,ownerSignature),wallet),'聊天用途及 Gas 预算尚未由本人签名');
    return E.TypedDataEncoder.hash(typed.domain,typed.types,typed.value);
  }
  function allocation(scope,ownerSignature,{now=Math.floor(Date.now()/1000)}={}){
    scopeCheck(scope,ownerSignature,now);
    // This is a proposal for the user's existing wallet to confirm, NOT a
    // transaction signed by the chat account. It is never sent automatically.
    return {chainId:Number(chainId),from:E.getAddress(wallet),to:account.address,value:BigInt(scope.gasBudget),data:'0x'};
  }
  async function prepare({scope,ownerSignature,messageKey,call,nonce,gasPrice,gasLimit,now=Math.floor(Date.now()/1000)}){
    const id=scopeCheck(scope,ownerSignature,now),price=BigInt(gasPrice),units=BigInt(gasLimit),cap=price*units;
    check(price>0n&&price<=BigInt(scope.maxGasPrice)&&units>=21000n&&units<=BigInt(scope.maxGasUnits),'消息 Gas 超出已确认的上限');
    check(BigInt(call.value)===0n&&E.isAddress(call.target)&&!same(call.target,wallet)&&!same(call.target,account.address),'聊天不能转账或操作担保钱包');
    const parsed=new E.Interface(callABI).parseTransaction({data:call.data,value:0});
    if(parsed?.name==='send'){
      const [circuits,tokenId,to,ref,payload]=parsed.args;
      check(scope.sendHub!==E.ZeroAddress&&same(call.target,scope.sendHub)&&scope.circuits!==E.ZeroAddress&&same(circuits,scope.circuits)&&BigInt(tokenId)===BigInt(scope.tokenId)&&same(to,scope.endpoint)&&same(ref,messageKey),'TapeSend 容器、对方或消息编号不匹配');
      assertSealedTapeSend(E,payload);
    }else if(parsed?.name==='post'){
      const [p,signature,m,sessionSignature,ciphertext]=parsed.args;
      check(!same(scope.encryptedChat,E.ZeroAddress)&&same(call.target,scope.encryptedChat)&&same(p.wallet,wallet)&&same(p.peer,scope.peer)&&same(p.sessionKey,account.address)&&same(p.orderKey,scope.orderKey)&&Number(p.logicalChainId)===Number(chainId)&&Number(p.expiresAt)<=Number(scope.expiresAt)&&Number(p.expiresAt)>now&&Number(p.maxMessages)<=Number(scope.maxMessages),'加密消息不属于已授权订单');
      check(Number(m.mode)===1&&Number(m.nonce)<Number(p.maxMessages)&&same(m.messageKey,messageKey)&&same(E.keccak256(ciphertext),m.payloadHash),'加密消息签名数据无效');
      const cipher=E.getBytes(ciphertext);check(cipher.length>=42&&cipher.length<=16384&&cipher[0]===1,'正文必须先加密，附件不上链');
      const domain=chatDomain({rpcChainId:Number(chainId),contract:scope.encryptedChat});
      const pv=Object.fromEntries(permissionTypes.ChatPermission.map(({name})=>[name,p[name]]));
      check(same(E.verifyTypedData(domain,permissionTypes,pv,signature),wallet),'缺少本人签署的本订单聊天权限');
      const permissionId=E.TypedDataEncoder.hash(domain,permissionTypes,pv),mv=Object.fromEntries(messageTypes.ChatMessage.map(({name})=>[name,name==='permissionId'?permissionId:m[name]]));
      check(same(E.verifyTypedData(domain,messageTypes,mv,sessionSignature),account.address),'消息会话签名不匹配');
    }else throw Error('聊天账户不支持购买、代币授权、放款、退款或修改规则');
    const tx={type:0,chainId:Number(chainId),to:call.target,value:0n,data:call.data,nonce:Number(nonce),gasPrice:price,gasLimit:units};
    check(Number.isSafeInteger(tx.nonce)&&tx.nonce>=0,'消息交易序号无效');
    const intent=E.keccak256(E.Transaction.from(tx).unsignedSerialized);
    const rawTransaction=await account.signTransaction(tx),transactionHash=E.keccak256(rawTransaction);
    const entry={scopeId:id,messageKey,nonce:tx.nonce,intent,transactionHash,rawTransaction,maxCost:cap.toString(),status:'prepared'};
    // The synchronous commit callback rechecks budgets/nonces against the
    // latest rows atomically. Two tabs may sign simultaneously, but only one
    // conflicting intent can be committed and returned for broadcasting.
    const result=await intentStore.mutate(rows=>{
      check(active,'聊天会话已锁定，不会提交交易');
      validateJournal(rows);
      const prior=rows.find(x=>same(x.scopeId,id)&&same(x.messageKey,messageKey));
      if(prior){check(prior.intent===intent,'消息已有交易记录，请先查询，不能盲目重发');return {rows,result:prior}}
      check(!rows.some(x=>x.nonce===tx.nonce),'此交易序号正在使用，请先核对链上状态');
      const scoped=rows.filter(x=>same(x.scopeId,id)),reserved=scoped.reduce((sum,x)=>sum+BigInt(x.maxCost),0n);
      check(scoped.length<Number(scope.maxMessages)&&reserved+cap<=BigInt(scope.gasBudget),'本订单聊天条数或 Gas 预算已用完');
      check(rows.length<1000,'消息恢复记录已满，请先核对历史交易，尚未提交新交易');
      return {rows:[...rows,entry],result:entry};
    });
    cached=await intentStore.read();validateJournal(cached);check(active,'聊天会话已锁定，发送记录已保存但尚未提交');return {...result};
  }
  function validateJournal(rows){
    check(Array.isArray(rows)&&rows.length<=1000,'消息恢复记录不完整，不能继续自动发送');const nonces=new Set(),keys=new Set();
    for(const entry of rows){
      check(E.isHexString(entry.scopeId,32)&&E.isHexString(entry.messageKey,32)&&typeof entry.rawTransaction==='string'&&entry.rawTransaction.length<=40000,'消息恢复记录内容无效');
      const tx=E.Transaction.from(entry.rawTransaction),key=entry.scopeId.toLowerCase()+':'+entry.messageKey.toLowerCase();
      check(tx.isSigned()&&same(tx.from,account.address)&&tx.chainId===BigInt(chainId)&&tx.nonce===entry.nonce&&tx.gasPrice>0n&&tx.gasLimit>0n&&same(tx.hash,entry.transactionHash)&&same(E.keccak256(tx.unsignedSerialized),entry.intent)&&String(tx.gasPrice*tx.gasLimit)===entry.maxCost,'消息恢复记录与已签名交易不匹配');
      if(entry.purpose==='setup'){
        const id=verifySetupAccountGrant(E,{...entry.setup,wallet,account:account.address,historical:true});check(same(id,entry.scopeId),'开通恢复记录授权不匹配');
        const expected=expectedSetupCall(E,{quote:entry.setup.quote,step:entry.step,tokenId:entry.tokenId,publicKey:entry.publicKey});
        check(same(expected.target,tx.to)&&tx.value===expected.value&&same(expected.data,tx.data),'开通恢复记录操作不匹配');
      }else if(entry.purpose==='recovery'){
        check(Number(entry.recovery.permit.chainId)===Number(chainId),'取回恢复记录网络不匹配');
        const {id,call}=verifyRecovery(E,{...entry.recovery,wallet,account:account.address,historical:true});
        check(same(id,entry.scopeId)&&same(tx.to,call.target)&&tx.value===call.value&&same(tx.data,call.data)&&tx.nonce===Number(entry.recovery.permit.nonce)&&tx.gasPrice===BigInt(entry.recovery.permit.gasPrice)&&tx.gasLimit===BigInt(entry.recovery.permit.gasLimit),'取回恢复记录不匹配');
      }else check(tx.value===0n,'聊天记录不能包含资金转出');
      check(!nonces.has(entry.nonce)&&!keys.has(key),'消息恢复记录存在序号冲突');nonces.add(entry.nonce);keys.add(key);
    }
  }
  async function loadJournal(){check(active,'聊天会话已锁定');const rows=await intentStore.read();validateJournal(rows);cached=rows;return rows.map(x=>({...x}))}
  function setupAllocation({grant,signature,quote,now}){
    check(active,'聊天账户已锁定');return setupFundingProposal(E,{grant,signature,quote,wallet,account:account.address,now});
  }
  async function prepareSetup({grant,signature,quote,step,tokenId,publicKey,nonce,gasPrice,gasLimit,now=Math.floor(Date.now()/1000)}){
    check(active,'聊天账户已锁定');const scopeId=verifySetupAccountGrant(E,{grant,signature,quote,wallet,account:account.address,now});
    const call=expectedSetupCall(E,{quote,step,tokenId,publicKey}),price=BigInt(gasPrice),units=BigInt(gasLimit);
    check(price>0n&&price<=BigInt(grant.maxGasPrice)&&units>=21000n&&units<=BigInt(grant.maxGasUnits)&&Number.isSafeInteger(nonce)&&nonce>=0,'开通交易序号或 Gas 超出已确认上限');
    const tx={type:0,chainId:Number(chainId),to:call.target,value:call.value,data:call.data,nonce,gasPrice:price,gasLimit:units},intent=E.keccak256(E.Transaction.from(tx).unsignedSerialized);
    const rawTransaction=await account.signTransaction(tx),transactionHash=E.keccak256(rawTransaction),maxCost=String(price*units),messageKey=E.id('TapeFlow/setup-step/'+step);
    const publicOnly=v=>JSON.parse(JSON.stringify(v,(_,value)=>typeof value==='bigint'?String(value):value));
    const entry={purpose:'setup',scopeId,messageKey,step,tokenId:tokenId===undefined?null:String(tokenId),publicKey:publicKey||null,setup:publicOnly({grant,signature,quote}),nonce,intent,transactionHash,rawTransaction,maxCost,status:'prepared'};
    const result=await intentStore.mutate(rows=>{
      check(active,'聊天账户已锁定');validateJournal(rows);
      const prior=rows.find(x=>same(x.scopeId,scopeId)&&same(x.messageKey,messageKey));if(prior){check(prior.intent===intent,'此开通步骤已经有发送记录，请先查询，不能重复购买');return {rows,result:prior}}
      check(!rows.some(x=>x.nonce===nonce),'交易序号已经使用，请先恢复待确认步骤');
      const scoped=rows.filter(x=>same(x.scopeId,scopeId));check(scoped.length<4&&scoped.reduce((sum,x)=>sum+BigInt(x.maxCost),0n)+price*units<=BigInt(grant.setupGasBudget),'开通 Gas 预算已用完，不会自动追加资金');
      check(rows.length<1000,'恢复记录已满，尚未提交新交易');return {rows:[...rows,entry],result:entry};
    });
    cached=await intentStore.read();validateJournal(cached);check(active,'账户已锁定，开通记录已保存但尚未提交');return {...result};
  }
  async function signMessage(permission,message){
    check(active&&same(permission.wallet,wallet)&&same(permission.sessionKey,account.address)&&Number(permission.logicalChainId)===Number(chainId),'会话或消息身份不匹配');
    const domain=chatDomain({rpcChainId:Number(chainId),contract:message.contract});
    const permissionId=E.TypedDataEncoder.hash(domain,permissionTypes,permission);
    return account.signTypedData(domain,messageTypes,{permissionId,...message.value});
  }
  async function signAccountMessage({scope,ownerSignature,value,now=Math.floor(Date.now()/1000)}){
    const id=scopeCheck(scope,ownerSignature,now);check(Number(value.mode)===2&&Number.isSafeInteger(value.nonce)&&value.nonce>=0&&value.nonce<Number(scope.maxMessages)&&['messageKey','savedHash','payloadHash'].every(k=>E.isHexString(value[k],32)),'本订单消息签名数据无效');
    const typed=accountMessageTyped(scope,id,value);return account.signTypedData(typed.domain,typed.types,typed.value);
  }
  async function tapeSendKeys({endpoint,cpuIndex,cryptoApi}){
    check(active&&same(endpoint.current,account.address)&&E.isAddress(endpoint.container)&&Number.isSafeInteger(cpuIndex)&&cpuIndex>=0&&E.isAddress(endpoint.hub)&&BigInt(endpoint.tokenId)>0n,'信箱密钥不属于当前聊天账户');
    check(typeof cryptoApi?.keyDerivationText==='function'&&typeof cryptoApi?.deriveKeyPair==='function','TapeSend 加密组件未加载');
    const params={tokenId:String(endpoint.tokenId),cpuIndex,container:endpoint.container,holder:account.address,hub:endpoint.hub,chainId:Number(chainId),keyIndex:0};
    // The protocol key-derivation signature is produced by the auxiliary
    // account locally, never requested from the user's main wallet or sent
    // to the backend. The returned private encryption key stays in the page.
    const keys=cryptoApi.deriveKeyPair({...params,signature:await account.signMessage(cryptoApi.keyDerivationText(params))});
    check(active,'聊天账户已锁定');return keys;
  }
  async function prepareRecovery({permit,signature,now=Math.floor(Date.now()/1000)}){
    check(active&&Number(permit.chainId)===Number(chainId),'聊天账户已锁定或取回网络不匹配');const {id,call}=verifyRecovery(E,{permit,signature,wallet,account:account.address,now});
    const tx={type:0,chainId:Number(chainId),to:call.target,value:call.value,data:call.data,nonce:Number(permit.nonce),gasPrice:BigInt(permit.gasPrice),gasLimit:BigInt(permit.gasLimit)};
    const rawTransaction=await account.signTransaction(tx),entry={purpose:'recovery',scopeId:id,messageKey:E.id('TapeFlow/recovery'),nonce:tx.nonce,intent:E.keccak256(E.Transaction.from(tx).unsignedSerialized),transactionHash:E.keccak256(rawTransaction),rawTransaction,maxCost:String(tx.gasPrice*tx.gasLimit),status:'prepared',recovery:JSON.parse(JSON.stringify({permit,signature}))};
    const result=await intentStore.mutate(rows=>{check(active,'账户已锁定');validateJournal(rows);const prior=rows.find(x=>same(x.scopeId,id));if(prior){check(prior.intent===entry.intent,'已有不同的取回记录，请先查询');return {rows,result:prior}}
      const previous=rows.find(x=>x.nonce===entry.nonce);if(previous){check(previous.purpose==='recovery'&&previous.intent===entry.intent&&previous.transactionHash===entry.transactionHash,'交易序号已有不同记录，请先恢复原交易');return {rows:rows.map(x=>x===previous?entry:x),result:entry}}
      check(rows.length<1000,'恢复记录已满');return {rows:[...rows,entry],result:entry}});
    cached=await intentStore.read();validateJournal(cached);check(active,'取回记录已保存但账户已锁定，尚未广播');return {...result};
  }
  // Public-only journal, safe for local recovery. It contains ciphertext and
  // already-signed transactions but NEVER the account or inbox private key.
  return Object.freeze({metadata,allocation,prepare,setupAllocation,prepareSetup,prepareRecovery,tapeSendKeys,signMessage,signAccountMessage,loadJournal,durableJournal:intentStore.durable===true,journal:()=>cached.map(x=>({...x})),lock:()=>{active=false}});
}
