import fs from 'node:fs/promises';
import path from 'node:path';
import {readRpcProvider} from './read-rpc.mjs';
import {TapeSendMainnetRuntime} from './tapesend-mainnet-runtime.mjs';
import {EncryptedMainnetChatRail} from './encrypted-mainnet-chat.mjs';
import {loadEncryptedChatConfig} from './chat-mainnet-config.mjs';
import {MainWalletTapeSend} from './main-wallet-tapesend.mjs';
const check=(ok,message)=>{if(!ok)throw Error(message)};

// Explicit operator configuration. A non-empty validation allowlist remains
// enforceable by the server; public launch deliberately supplies no allowlist.
// This file contains RPC URLs and switches, never a wallet key.
export async function openMainnetTapeSend(E,{directory,store,enabled=false,publicOrigin,canaryWallets,demo=false}){
  canaryWallets=canaryWallets?.length?canaryWallets:null;
  let cfg;try{cfg=JSON.parse(await fs.readFile(path.join(directory,'tapesend-mainnet.json'),'utf8'))}catch(e){if(e.code==='ENOENT')return null;throw e}
  check(!demo&&cfg&&Object.keys(cfg).every(k=>['chains','schema'].includes(k))&&cfg.schema==='tapeflow.tapesend.mainnet.v1','TapeSend 主网配置无效，不能混用演示钱包');
  check(!enabled||publicOrigin&&(!canaryWallets||canaryWallets.length>=2),'TapeSend 真实交易需要明确配置的 HTTPS 网站');
  const runtimes={};
  for(const [id,c] of Object.entries(cfg.chains||{})){
    const chainId=Number(id);check([56,196].includes(chainId)&&Object.keys(c).every(k=>['readUrls','witnessUrl','broadcastUrl','confirmations','purchasePolicy','allowCorrelatedWitness'].includes(k)),'TapeSend 网络配置无效');
    const correlated=c.allowCorrelatedWitness===true;check(!correlated||publicOrigin,'相关端点配置需要明确的正式网站；不得声称独立运营方复核');
    check(Array.isArray(c.readUrls)&&c.readUrls.length>=2&&/^https:\/\//.test(c.witnessUrl)&&/^https:\/\//.test(c.broadcastUrl)&&(!c.readUrls.includes(c.witnessUrl)||correlated),'TapeSend 需要单独复核端点，不能将同一个端点当作两个');
    const primary=readRpcProvider(E,{chainId,urls:c.readUrls,excludeEndpoint:()=>c.witnessUrl}),request=new E.FetchRequest(c.witnessUrl);request.timeout=10000;const witness=new E.JsonRpcProvider(request,chainId,{staticNetwork:true,batchMaxCount:1,cacheTimeout:0});
    witness.rpcEndpointId=()=>c.witnessUrl;
    const broadcast=async raw=>{
      // An isolated write path. It is never exposed as an arbitrary RPC API;
      // only a runtime-validated, already persisted raw transaction reaches it.
      const id=crypto.randomUUID(),response=await fetch(c.broadcastUrl,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id,method:'eth_sendRawTransaction',params:[raw]}),signal:AbortSignal.timeout(15000),redirect:'error'});
      check(response.ok,'提交结果尚未确认');const data=await response.json();check(data.id===id&&data.jsonrpc==='2.0'&&!data.error&&E.isHexString(data.result,32),'提交结果尚未确认');return data.result;
    };
    runtimes[chainId]=new TapeSendMainnetRuntime(E,{chainId,primary,witness,store,broadcast,enabled,confirmations:c.confirmations||3,purchasePolicy:c.purchasePolicy||'strict-lowest',correlatedWitness:correlated});
    runtimes[chainId].mainWallet=new MainWalletTapeSend(E,runtimes[chainId]);
  }
  check(Object.keys(runtimes).length,'TapeSend 未配置网络');
  const setup={mode:'mainnet-isolated',runtimes,public:()=>({enabled:true,mode:'mainnet-isolated',realPurchasesEnabled:enabled,chains:Object.fromEntries(Object.entries(runtimes).map(([id,r])=>[id,r.public()]))})};
  let encryptedConfig={};try{encryptedConfig=await loadEncryptedChatConfig(E,{directory,runtimes})}catch{console.warn('Encrypted chat configuration failed verification; that optional mode remains disabled, escrow/TapeSend unchanged')}
  return {setup,rail:new EncryptedMainnetChatRail(E,{runtimes,store,encryptedConfig})};
}
