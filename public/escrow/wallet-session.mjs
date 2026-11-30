import {walletDiscovery,createWalletDiscovery,guardWalletProvider} from '../wallet-discovery.mjs';
import {chooseWalletConnection} from '../wallet-picker.mjs';
export const WALLET_HINT='tapeflow-connected-wallet-v1';
const DISCONNECTED='tapeflow-x-wallet-disconnected-v1',REMOTE='tapeflow-x-okx-remote-session-v1',CACHE='tf-escrow-key-session-v1';
export const SESSION_TTL_MS=30*60*1000;
// Official public network definitions only; no private RPC or payment calls.
export const WALLET_CHAINS=Object.freeze({
  56:{chainId:'0x38',chainName:'BNB Smart Chain',nativeCurrency:{name:'BNB',symbol:'BNB',decimals:18},rpcUrls:['https://bsc-dataseed.bnbchain.org'],blockExplorerUrls:['https://bscscan.com']},
  196:{chainId:'0xc4',chainName:'X Layer',nativeCurrency:{name:'OKB',symbol:'OKB',decimals:18},rpcUrls:['https://rpc.xlayer.tech'],blockExplorerUrls:['https://www.okx.com/web3/explorer/xlayer']}
});
const walletErrorCode=e=>Number(e?.code??e?.data?.originalError?.code??e?.cause?.code);
export async function ensureWalletChain(provider,chainId,{onProgress=()=>{}}={}){
  const config=WALLET_CHAINS[chainId];if(!config||!provider?.request)throw Error('当前钱包或网络不可用');
  const current=async()=>Number(BigInt(await provider.request({method:'eth_chainId'})));
  if(await current()===Number(chainId))return {chainId:Number(chainId),switched:false};
  onProgress('正在切换到 '+config.chainName+'…');
  try{
    try{await provider.request({method:'wallet_switchEthereumChain',params:[{chainId:config.chainId}]})}
    catch(e){if(walletErrorCode(e)!==4902)throw e;onProgress('请确认添加 '+config.chainName+' 网络…');await provider.request({method:'wallet_addEthereumChain',params:[config]});await provider.request({method:'wallet_switchEthereumChain',params:[{chainId:config.chainId}]})}
  }catch(e){const code=walletErrorCode(e);if(code===4001)throw Error('已取消网络切换，尚未登录或付款');if(code===-32002)throw Error('钱包已有待确认请求，请先在钱包完成网络切换');if(code===4200||code===-32601)throw Error('当前钱包不支持网站请求切换网络，请在钱包切换后重连');throw Error('钱包网络切换未完成，请核对钱包提示后重试')}
  // A resolved request is not evidence that a wallet actually switched.
  for(let i=0;i<8;i++){if(await current()===Number(chainId))return {chainId:Number(chainId),switched:true};if(i<7)await new Promise(r=>setTimeout(r,150))}
  throw Error('钱包仍未切换到 '+config.chainName+'，未继续签名或付款');
}
export function readKeySession(storage,{wallet,chainId,now=Date.now()}){
  try{const value=JSON.parse(storage.getItem(CACHE)||'null');if(!value||value.version!==1||value.wallet.toLowerCase()!==wallet.toLowerCase()||value.chainId!==chainId||value.expiresAt<=now||value.expiresAt>now+SESSION_TTL_MS||!/^0x[0-9a-f]{130}$/i.test(value.signature)){storage.removeItem(CACHE);return null}return value}catch{storage.removeItem(CACHE);return null}
}
export function saveKeySession(storage,{wallet,chainId,signature,keyContext,now=Date.now()}){storage.setItem(CACHE,JSON.stringify({version:1,wallet,chainId,signature,keyContext,createdAt:now,expiresAt:now+SESSION_TTL_MS}))}
export function clearKeySession(storage){storage.removeItem(CACHE)}
// A public hint is NOT authentication, a secret, or payment/Gas consent.
export function rememberWallet(storage,{wallet,chainId,kind,providerRdns,providerName}){storage.setItem(WALLET_HINT,JSON.stringify({wallet,chainId,kind,providerRdns,providerName,updatedAt:Date.now()}))}
export function createWalletSession({win=window,storage=localStorage,tabStorage=sessionStorage,chainId=()=>56}={}){
  let uiPromise,remoteProvider,current;
  const discovery=win===globalThis.window?walletDiscovery():createWalletDiscovery({win});
  async function bounded(promise,ms=10000){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('钱包恢复超时，请点击连接钱包重试')),ms))])}finally{clearTimeout(timer)}}
  const sessionAccounts=session=>(session?.namespaces?.eip155?.accounts||[]).filter(v=>v.startsWith('eip155:'+chainId()+':')).map(v=>v.split(':').at(-1));
  async function sdk(){if(win.OKXTonConnectUISdk?.OKXUniversalConnectUI)return win.OKXTonConnectUISdk;await new Promise((resolve,reject)=>{const script=win.document.createElement('script');script.src='/vendor/okxconnect_ui.min.js?release=2.9.1';script.onload=resolve;script.onerror=()=>reject(Error('钱包连接组件加载失败，请使用钱包内置浏览器或扩展'));win.document.head.append(script)});if(!win.OKXTonConnectUISdk?.OKXUniversalConnectUI)throw Error('钱包组件未就绪');return win.OKXTonConnectUISdk}
  async function ui(){if(uiPromise)return uiPromise;uiPromise=(async()=>{const S=await sdk();return S.OKXUniversalConnectUI.init({dappMetaData:{name:'TapeFlow',icon:new URL('/assets/tapeflow-connect.png',win.location.origin).href},actionsConfiguration:{modals:'all',returnStrategy:'none'},uiPreferences:{theme:S.THEME?.LIGHT||'LIGHT'},language:'zh_CN',restoreConnection:true})})();try{return await uiPromise}catch(e){uiPromise=null;throw e}}
  function bridge(u){
    const accountsAt=id=>(u.session?.namespaces?.eip155?.accounts||[]).filter(v=>v.startsWith('eip155:'+id+':')).map(v=>v.split(':').at(-1));let activeChain=accountsAt(chainId()).length?chainId():Number(u.session?.namespaces?.eip155?.accounts?.[0]?.split(':')[1]);
    const events=new Map(),emit=(name,value)=>(events.get(name)||[]).forEach(fn=>fn(value));const provider={isTapeFlowOkxConnect:true,emit,on(name,fn){if(!events.has(name))events.set(name,[]);events.get(name).push(fn);return provider},removeListener(name,fn){events.set(name,(events.get(name)||[]).filter(f=>f!==fn));return provider},async request({method,params=[]}){
      if(['eth_accounts','eth_requestAccounts'].includes(method))return accountsAt(activeChain);if(method==='eth_chainId')return '0x'+activeChain.toString(16);if(method==='net_version')return String(activeChain);
      if(method==='wallet_switchEthereumChain'){
        const target=Number(BigInt(params[0].chainId));if(!WALLET_CHAINS[target])throw Object.assign(Error('Unsupported network'),{code:4200});
        if(!accountsAt(target).length){await u.openModal({namespaces:{eip155:{chains:['eip155:'+target],defaultChain:String(target),rpcMap:{[String(target)]:WALLET_CHAINS[target].rpcUrls[0]}}}});if(!accountsAt(target).length)throw Object.assign(Error('尚未授权目标网络连接'),{code:4001})}
        if(typeof u.setDefaultChain!=='function')throw Object.assign(Error('Wallet network routing unavailable'),{code:4200});await u.setDefaultChain('eip155:'+target);activeChain=target;emit('chainChanged','0x'+target.toString(16));return null;
      }
      if(method==='wallet_addEthereumChain')throw Object.assign(Error('请通过钱包连接确认目标网络'),{code:4200});return u.request({method,params},'eip155:'+activeChain);
    }};
    const updated=session=>{const latest=session?.namespaces?session:u.session,accounts=(latest?.namespaces?.eip155?.accounts||[]).filter(v=>v.startsWith('eip155:'+activeChain+':')).map(v=>v.split(':').at(-1));emit('accountsChanged',accounts)};
    u.on?.('session_update',updated);u.on?.('accountChanged',updated);u.on?.('session_delete',()=>emit('accountsChanged',[]));return provider;
  }
  async function restore(){
    if(win.TapeFlowMode&&win.TapeFlowMode.mode!=='live')return null;
    if(storage.getItem(DISCONNECTED)==='1')return null;
    let hint;try{hint=JSON.parse(tabStorage.getItem(WALLET_HINT)||'null')}catch{}
    // Restore the same explicitly selected remote session first, not an
    // unrelated injected wallet when multiple wallets exist on the device.
    if(hint?.kind==='okx-session'||!hint&&storage.getItem(REMOTE)==='1'){const u=await bounded(ui());if(u.connected?.()&&u.session?.namespaces?.eip155?.accounts?.length){remoteProvider=guardWalletProvider(bridge(u));current=remoteProvider;return current}return null}
    const injected=await restoreInjected();if(injected)return injected;
    if(storage.getItem(REMOTE)==='1'){const u=await bounded(ui());if(u.connected?.()&&u.session?.namespaces?.eip155?.accounts?.length){remoteProvider=guardWalletProvider(bridge(u));current=remoteProvider;return current}}
    return null;
  }
  async function restoreInjected(){
    if(win.TapeFlowMode&&win.TapeFlowMode.mode!=='live'||storage.getItem(DISCONNECTED)==='1')return null;
    let hint;try{hint=JSON.parse(tabStorage.getItem(WALLET_HINT)||'null')}catch{}
    discovery.request();let rows=discovery.list();if(!rows.length){await new Promise(r=>setTimeout(r,100));rows=discovery.list()}
    let matches=hint?.providerRdns?rows.filter(r=>r.info.rdns===hint.providerRdns):hint?.providerName?rows.filter(r=>r.info.name===hint.providerName):rows.length===1?rows:[];
    if(matches.length!==1)return null;const selected=matches[0],accounts=await bounded(selected.provider.request({method:'eth_accounts'}));if(accounts?.length){current=selected.provider;return current}return null;
  }
  async function connect(){
    const choice=await chooseWalletConnection({discovery});
    if(choice.kind==='injected'){current=choice.provider;await current.request({method:'eth_requestAccounts'});await ensureWalletChain(current,chainId());storage.removeItem(DISCONNECTED);return current}
    win.TapeFlowMode?.assertWalletWriteAllowed();const u=await ui(),id=chainId(),rpc=id===56?'https://bsc-rpc.publicnode.com':'https://rpc.xlayer.tech';await u.openModal({namespaces:{eip155:{chains:['eip155:'+id],defaultChain:String(id),rpcMap:{[String(id)]:rpc}}}});if(!sessionAccounts(u.session).length)throw Error('尚未授权钱包连接');storage.removeItem(DISCONNECTED);storage.setItem(REMOTE,'1');remoteProvider=guardWalletProvider(bridge(u));current=remoteProvider;return current;
  }
  function remember(wallet){storage.removeItem(DISCONNECTED);if(current?.isTapeFlowOkxConnect)storage.setItem(REMOTE,'1');else storage.removeItem(REMOTE);const info=discovery.infoFor(current);rememberWallet(tabStorage,{wallet,chainId:chainId(),kind:current?.isTapeFlowOkxConnect?'okx-session':'injected',providerRdns:info?.rdns,providerName:info?.name})}
  function disconnect(){storage.setItem(DISCONNECTED,'1');storage.removeItem(REMOTE);tabStorage.removeItem(WALLET_HINT);clearKeySession(tabStorage);current=null}
  return {restore,restoreInjected,connect,remember,disconnect,discovery,guard:guardWalletProvider,providerInfo:provider=>discovery.infoFor(provider),selectProvider(id){const selected=discovery.find(id);if(!selected)throw Error('请选择仍可用的钱包');current=selected.provider;return current},currentProvider:()=>current,remoteProviderFor:u=>{remoteProvider=guardWalletProvider(bridge(u));current=remoteProvider;return current}};
}
