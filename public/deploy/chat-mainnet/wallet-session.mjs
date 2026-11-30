export const WALLET_HINT='tapeflow-connected-wallet-v1';
const DISCONNECTED='tapeflow-x-wallet-disconnected-v1',REMOTE='tapeflow-x-okx-remote-session-v1',CACHE='tf-escrow-key-session-v1';
export const SESSION_TTL_MS=30*60*1000;
export function readKeySession(storage,{wallet,chainId,now=Date.now()}){
  try{const value=JSON.parse(storage.getItem(CACHE)||'null');if(!value||value.version!==1||value.wallet.toLowerCase()!==wallet.toLowerCase()||value.chainId!==chainId||value.expiresAt<=now||value.expiresAt>now+SESSION_TTL_MS||!/^0x[0-9a-f]{130}$/i.test(value.signature)){storage.removeItem(CACHE);return null}return value}catch{storage.removeItem(CACHE);return null}
}
export function saveKeySession(storage,{wallet,chainId,signature,keyContext,now=Date.now()}){storage.setItem(CACHE,JSON.stringify({version:1,wallet,chainId,signature,keyContext,createdAt:now,expiresAt:now+SESSION_TTL_MS}))}
export function clearKeySession(storage){storage.removeItem(CACHE)}
// A public hint is NOT authentication, a secret, or payment/Gas consent.
export function rememberWallet(storage,{wallet,chainId,kind}){storage.setItem(WALLET_HINT,JSON.stringify({wallet,chainId,kind,updatedAt:Date.now()}))}
export function createWalletSession({win=window,storage=localStorage,tabStorage=sessionStorage,chainId=()=>56}={}){
  let uiPromise,remoteProvider,current;
  async function bounded(promise,ms=10000){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('钱包恢复超时，请点击连接钱包重试')),ms))])}finally{clearTimeout(timer)}}
  const sessionAccounts=session=>(session?.namespaces?.eip155?.accounts||[]).filter(v=>v.startsWith('eip155:'+chainId()+':')).map(v=>v.split(':').at(-1));
  async function sdk(){if(win.OKXTonConnectUISdk?.OKXUniversalConnectUI)return win.OKXTonConnectUISdk;await new Promise((resolve,reject)=>{const script=win.document.createElement('script');script.src='/vendor/okxconnect_ui.min.js?release=2.9.1';script.onload=resolve;script.onerror=()=>reject(Error('钱包连接组件加载失败，请使用钱包内置浏览器或扩展'));win.document.head.append(script)});if(!win.OKXTonConnectUISdk?.OKXUniversalConnectUI)throw Error('钱包组件未就绪');return win.OKXTonConnectUISdk}
  async function ui(){if(uiPromise)return uiPromise;uiPromise=(async()=>{const S=await sdk();return S.OKXUniversalConnectUI.init({dappMetaData:{name:'TapeFlow',icon:new URL('/assets/tapeflow-connect.png',win.location.origin).href},actionsConfiguration:{modals:'all',returnStrategy:'none'},uiPreferences:{theme:S.THEME?.LIGHT||'LIGHT'},language:'zh_CN',restoreConnection:true})})();try{return await uiPromise}catch(e){uiPromise=null;throw e}}
  function bridge(u){const events=new Map(),emit=(name,value)=>(events.get(name)||[]).forEach(fn=>fn(value));const provider={isTapeFlowOkxConnect:true,on(name,fn){if(!events.has(name))events.set(name,[]);events.get(name).push(fn)},removeListener(name,fn){events.set(name,(events.get(name)||[]).filter(f=>f!==fn))},async request({method,params=[]}){if(['eth_accounts','eth_requestAccounts'].includes(method))return sessionAccounts(u.session);if(method==='eth_chainId')return '0x'+chainId().toString(16);if(method==='net_version')return String(chainId());if(method==='wallet_switchEthereumChain'){if(Number(BigInt(params[0].chainId))!==chainId())throw Error('请在钱包切换到当前担保网络');u.setDefaultChain?.('eip155:'+chainId());return null}if(method==='wallet_addEthereumChain')return null;return u.request({method,params},'eip155:'+chainId())}};
    u.on?.('session_update',session=>emit('accountsChanged',sessionAccounts(session)));u.on?.('accountChanged',session=>emit('accountsChanged',sessionAccounts(session)));u.on?.('session_delete',()=>emit('accountsChanged',[]));return provider;
  }
  async function restore(){
    if(storage.getItem(DISCONNECTED)==='1')return null;
    let hint;try{hint=JSON.parse(tabStorage.getItem(WALLET_HINT)||'null')}catch{}
    // Restore the same explicitly selected remote session first, not an
    // unrelated injected wallet when multiple wallets exist on the device.
    if(hint?.kind==='okx-session'||!win.ethereum&&storage.getItem(REMOTE)==='1'){const u=await bounded(ui());if(u.connected?.()&&sessionAccounts(u.session).length){remoteProvider=bridge(u);current=remoteProvider;return current}return null}
    if(win.ethereum){const accounts=await bounded(win.ethereum.request({method:'eth_accounts'}));if(accounts?.length){current=win.ethereum;return current}}
    if(storage.getItem(REMOTE)==='1'){const u=await bounded(ui());if(u.connected?.()&&sessionAccounts(u.session).length){remoteProvider=bridge(u);current=remoteProvider;return current}}
    return null;
  }
  async function connect(){let provider=await restore();if(provider)return provider;if(win.ethereum){await win.ethereum.request({method:'eth_requestAccounts'});storage.removeItem(DISCONNECTED);current=win.ethereum;return current}
    const u=await ui(),id=chainId(),rpc=id===56?'https://bsc-rpc.publicnode.com':'https://rpc.xlayer.tech';await u.openModal({namespaces:{eip155:{chains:['eip155:'+id],defaultChain:String(id),rpcMap:{[String(id)]:rpc}}}});if(!sessionAccounts(u.session).length)throw Error('尚未授权钱包连接');storage.removeItem(DISCONNECTED);storage.setItem(REMOTE,'1');remoteProvider=bridge(u);current=remoteProvider;return current;
  }
  function remember(wallet){storage.removeItem(DISCONNECTED);rememberWallet(tabStorage,{wallet,chainId:chainId(),kind:current?.isTapeFlowOkxConnect?'okx-session':'injected'})}
  function disconnect(){storage.setItem(DISCONNECTED,'1');tabStorage.removeItem(WALLET_HINT);clearKeySession(tabStorage);current=null}
  return {restore,connect,remember,disconnect};
}
