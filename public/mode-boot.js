(function () {
  'use strict';
  const FLAG='tapeflow-judge-demo-enabled-v1',WATCH='tapeflow-watch-address-v1',DATA='tapeflow-judge-sandbox-v1',INTENT='tapeflow-connect-intent-v1';
  const get=k=>{try{return sessionStorage.getItem(k)}catch{return null}},put=(k,v)=>{try{v===null?sessionStorage.removeItem(k):sessionStorage.setItem(k,v)}catch{}};
  const address=v=>/^0x[0-9a-f]{40}$/i.test(v||'')?v.toLowerCase():null;
  const url=new URL(location.href),explicit=url.searchParams.get('demo');
  let demo=explicit==='1'||explicit!=='0'&&get(FLAG)==='1';
  if(explicit==='0'){put(FLAG,null);put(DATA,null)}
  if(demo){put(FLAG,'1');if(!location.pathname.startsWith('/escrow')){url.searchParams.set('network','xlayer');history.replaceState(null,'',url)}}
  const watchFromUrl=url.searchParams.get('watch'),watch=demo?null:watchFromUrl==='0'?null:address(watchFromUrl)||address(get(WATCH));
  if(watchFromUrl==='0')put(WATCH,null);else if(watch)put(WATCH,watch);
  let epoch=0;
  const mode=demo?'demo':watch?'watch':'live';
  const readonlyMessage=()=>((getLanguage()==='en')?'Watch-only: connect a real wallet or enter Demo Mode to submit.':getLanguage()==='ko'?'읽기 전용입니다. 실제 지갑을 연결하거나 데모 모드로 전환하세요.':'当前为只读观察，请连接真实钱包或进入演示模式后操作。');
  function getLanguage(){try{return localStorage.getItem('tapeflow-x-lang')||'zh-CN'}catch{return 'zh-CN'}}
  function navigate(next,addr,{connect=false}={}){
    epoch++;const nextUrl=new URL(location.href);
    put(FLAG,next==='demo'?'1':null);put(WATCH,next==='watch'?address(addr):null);
    if(next!=='demo'){put(DATA,null);nextUrl.searchParams.set('demo','0')}else nextUrl.searchParams.set('demo','1');
    if(next==='watch')nextUrl.searchParams.set('watch',address(addr));else nextUrl.searchParams.delete('watch');
    if(connect)put(INTENT,'1');else put(INTENT,null);
    document.dispatchEvent(new CustomEvent('tapeflow:mode-leaving',{detail:{next}}));
    location.assign(nextUrl.href);
  }
  const api={get mode(){return mode},get isDemoMode(){return demo},get isWatchMode(){return mode==='watch'},get watchAddress(){return watch},get epoch(){return epoch},getLanguage,
    enterDemo:()=>navigate('demo'),exitDemo:()=>navigate('live'),enterWatch:addr=>{const a=address(addr);if(!a)throw Error('请输入有效的 0x 钱包地址');navigate('watch',a)},exitWatch:({connect=false}={})=>navigate('live',null,{connect}),
    consumeConnectIntent(){const v=get(INTENT)==='1';put(INTENT,null);return v},readonlyMessage,
    assertWalletWriteAllowed(){if(mode!=='live'||epoch)throw Object.assign(Error(mode==='demo'?'Demo Mode cannot request a real wallet signature or transaction':readonlyMessage()),{code:4100})},
    assertDemo(){if(!demo||epoch)throw Error('Demo session is no longer active')},
    storage:{get,put,key:DATA}
  };
  Object.defineProperty(window,'TapeFlowMode',{value:Object.freeze(api),writable:false,configurable:false});
  Object.defineProperty(window,'isDemoMode',{get:()=>demo,configurable:false});
  document.documentElement.dataset.sessionMode=mode;
  // Demo makes no application network requests. Static scripts/images are still
  // loaded by the browser normally; no real wallet object is consulted.
  const nativeFetch=window.fetch.bind(window),reads=new Set(['eth_chainId','eth_blockNumber','eth_call','eth_getBalance','eth_getCode','eth_getLogs','eth_getBlockByNumber','eth_getBlockByHash','eth_getTransactionReceipt','eth_getTransactionByHash','eth_getTransactionCount','eth_getStorageAt','net_version','web3_clientVersion']);
  if(mode!=='live')window.fetch=async function(input,init={}){
    if(mode==='demo')throw Error('Demo Mode blocks application network requests');
    const method=String(init.method||(input instanceof Request?input.method:'GET')).toUpperCase();
    if(!['GET','HEAD','OPTIONS'].includes(method)){
      let body;try{let raw=init.body;if(raw===undefined&&input instanceof Request)raw=await input.clone().text();if(ArrayBuffer.isView(raw))raw=new TextDecoder().decode(new Uint8Array(raw.buffer,raw.byteOffset,raw.byteLength));else if(raw instanceof ArrayBuffer)raw=new TextDecoder().decode(raw);if(typeof raw==='string'&&raw.length<=1048576)body=JSON.parse(raw)}catch{}
      if(method!=='POST'||!(Array.isArray(body)?body:[body]).every(p=>p&&reads.has(p.method)))throw Object.assign(Error(readonlyMessage()),{code:4100});
    }
    return nativeFetch(input,init);
  };
  if(mode!=='live'){
    const X=window.XMLHttpRequest;if(X){const open=X.prototype.open,send=X.prototype.send;X.prototype.open=function(method,...args){this.__tfReadMethod=String(method).toUpperCase();return open.call(this,method,...args)};X.prototype.send=function(...args){if(mode==='demo'||!['GET','HEAD','OPTIONS'].includes(this.__tfReadMethod))throw Error('Read-only session blocks application writes');return send.apply(this,args)}};
    window.WebSocket=class{constructor(){throw Error('Demo Mode cannot open a live wallet or network socket')}};
    if(navigator.sendBeacon)navigator.sendBeacon=()=>false;
  }
})();
