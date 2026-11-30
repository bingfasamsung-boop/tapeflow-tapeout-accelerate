const wrapped=new WeakMap(),wrappers=new WeakSet();
const READ_METHODS=new Set(['eth_accounts','eth_chainId','net_version','web3_clientVersion','eth_call','eth_blockNumber','eth_getBalance','eth_getCode','eth_getLogs','eth_getStorageAt','eth_getBlockByNumber','eth_getBlockByHash','eth_getTransactionReceipt','eth_getTransactionByHash','eth_getTransactionCount']);
export function guardWalletProvider(provider,{mode=globalThis.TapeFlowMode}={}){
  if(wrappers.has(provider))return provider;if(wrapped.has(provider))return wrapped.get(provider);
  if(!provider||typeof provider.request!=='function')throw Error('Wallet provider is unavailable');
  const safe={async request(payload){if(mode?.isDemoMode)throw Object.assign(Error('Demo Mode cannot access a real wallet'),{code:4100});if(!READ_METHODS.has(payload?.method))mode?.assertWalletWriteAllowed();return provider.request.call(provider,payload)}};
  for(const name of ['on','removeListener','removeAllListeners','off'])if(typeof provider[name]==='function')safe[name]=(...args)=>{provider[name](...args);return safe};
  for(const name of ['isMetaMask','isRabby','isOkxWallet','isOKExWallet','isTapeFlowOkxConnect'])try{safe[name]=Boolean(provider[name])}catch{}
  wrapped.set(provider,safe);wrappers.add(safe);return safe;
}
export function createWalletDiscovery({win=globalThis.window}={}){
  const records=new Map(),byProvider=new WeakMap(),listeners=new Set();let legacySequence=0;
  function snapshot(){return [...records.values()].map(r=>({id:r.id,info:r.info,provider:r.safe}))}
  const notify=()=>{for(const fn of listeners)fn(snapshot())};
  function insert(raw,info,id,announced=false){
    try{
      if(!raw||typeof raw.request!=='function')return;
      const collision=records.get(id);if(collision&&collision.raw!==raw)return;
      const prior=byProvider.get(raw);if(prior){if(announced&&!prior.announced){records.delete(prior.id);prior.id=id;prior.info=info;prior.announced=true;records.set(id,prior);notify()}return}
      const r={id,raw,safe:guardWalletProvider(raw),info:Object.freeze(info),announced};records.set(id,r);byProvider.set(raw,r);notify();
    }catch{}
  }
  const announce=e=>{
    try{const d=e.detail,i=d?.info;if(!i||typeof i.uuid!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(i.uuid)||typeof i.name!=='string'||!i.name.trim())return;
      const icon=typeof i.icon==='string'&&i.icon.length<=65536&&/^data:image\/(?:png|webp|svg\+xml)[;,]/i.test(i.icon)?i.icon:null;
      insert(d.provider,{uuid:i.uuid,name:i.name.replace(/[\x00-\x1f]/g,'').slice(0,60),rdns:typeof i.rdns==='string'?i.rdns.slice(0,128):'',icon},i.uuid,true);
    }catch{}
  };
  // Kept for the lifetime of the page, including late extension announcements.
  win.addEventListener('eip6963:announceProvider',announce);
  function fallback(){
    const values=[];try{const providers=Array.isArray(win.ethereum?.providers)?win.ethereum.providers:[];values.push(win.okxwallet?.ethereum,win.okxwallet,...providers,...(providers.length?[]:[win.ethereum]))}catch{}
    for(const p of values){try{if(!p||typeof p.request!=='function'||byProvider.has(p))continue;const name=p.isRabby?'Rabby':p.isOkxWallet||p.isOKExWallet||p===win.okxwallet||p===win.okxwallet?.ethereum?'OKX Wallet':p.isMetaMask?'MetaMask':'Browser wallet';insert(p,{name,rdns:'',icon:null},'legacy-'+(++legacySequence))}catch{}}
  }
  function request(){win.dispatchEvent(new Event('eip6963:requestProvider'));fallback()}
  request();
  return {list:snapshot,request,subscribe(fn){listeners.add(fn);fn(snapshot());return()=>listeners.delete(fn)},find:id=>snapshot().find(r=>r.id===id),infoFor:p=>[...records.values()].find(r=>r.safe===p||r.raw===p)?.info||null};
}
let shared;
export function walletDiscovery(){return shared??=createWalletDiscovery()}
