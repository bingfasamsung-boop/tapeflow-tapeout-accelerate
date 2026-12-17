(function () {
  'use strict';
  const FLAG='tapeflow-judge-demo-enabled-v1',WATCH='tapeflow-watch-address-v1',DATA='tapeflow-judge-sandbox-v1',INTENT='tapeflow-connect-intent-v1';
  const get=k=>{try{return sessionStorage.getItem(k)}catch{return null}},put=(k,v)=>{try{v===null?sessionStorage.removeItem(k):sessionStorage.setItem(k,v)}catch{}};
  const address=v=>/^0x[0-9a-f]{40}$/i.test(v||'')?v.toLowerCase():null;
  // Never persist a return URL, payment request, invitation or sign-in callback.
  // Only non-actionable page names, chain and public watch address can round trip.
  const RETURN='tapeflow-judge-return-v1';
  const pages=new Set(['home','pay','receive','packet','escrow','merchant','settings','schedule','lock','receipt','veil','cross']);
  const tabs=new Set(['agent','orders','developer','deweb']);
  function safeRoute(input={}){
    const network=input?.network==='bsc'?'bsc':'xlayer';
    const page=pages.has(input?.page)&&!(network==='bsc'&&input.page==='cross')?input.page:'home';
    return {network,page,watch:address(input?.watch),tab:page==='merchant'&&tabs.has(input?.tab)?input.tab:null};
  }
  function routeFrom(url,watch){
    const room=/^\/escrow(?:\/index\.html|\/)?$/.test(url.pathname);
    const hash=url.hash.slice(1),chain=document.getElementById('chain')?.value||new URLSearchParams(hash).get('chain')||url.searchParams.get('chain');
    const network=room&&chain?(chain==='56'?'bsc':'xlayer'):url.searchParams.get('network');
    const page=room?'escrow':hash.startsWith('request=')?'pay':hash.split('=')[0];
    return safeRoute({network,page,tab:url.searchParams.get('merchantTab'),watch});
  }
  function readReturn(){
    try{const value=JSON.parse(get(RETURN));return value&&typeof value==='object'?safeRoute(value):null}catch{return null}
  }
  function destination(route,sandbox=false){
    const room=route.page==='escrow',to=new URL(room?'/escrow/':'/',location.origin);
    const network=sandbox?'xlayer':route.network;
    to.searchParams.set('demo',sandbox?'1':'0');
    if(!room)to.searchParams.set('network',network);
    if(route.tab)to.searchParams.set('merchantTab',route.tab);
    if(!sandbox&&route.watch)to.searchParams.set('watch',route.watch);
    to.hash=room?'chain='+(network==='bsc'?56:196):route.page;
    return to;
  }
  function clearSandbox(){put(FLAG,null);put(DATA,null);put(RETURN,null);put(INTENT,null)}
  const url=new URL(location.href),explicit=url.searchParams.get('demo'),active=get(FLAG)==='1';
  const watchFromUrl=url.searchParams.get('watch');
  const priorWatch=watchFromUrl==='0'?null:address(watchFromUrl)||address(get(WATCH))||(active&&explicit==='0'?readReturn()?.watch:null);
  const staleDemo=explicit==='1'&&!active&&performance.getEntriesByType('navigation')[0]?.type==='back_forward';
  const demo=!staleDemo&&(explicit==='1'||explicit!=='0'&&active);
  const originRoute=demo&&active&&readReturn()||routeFrom(url,priorWatch);
  const watch=demo?null:staleDemo?address(get(WATCH)):priorWatch;
  if(demo){
    if(!active)put(DATA,null);
    put(RETURN,JSON.stringify(originRoute));put(FLAG,'1');put(WATCH,null);put(INTENT,null);
    const clean=destination(routeFrom(url,null),true),packet=url.searchParams.get('demoPacket');
    if(/^DEMO-PACKET-\d+$/.test(packet))clean.searchParams.set('demoPacket',packet);
    // A root #escrow link must still load the root controller before routing.
    if(url.pathname==='/'&&clean.pathname==='/escrow/'){clean.pathname='/';clean.hash='escrow';clean.searchParams.set('network','xlayer')}
    history.replaceState(null,'',clean);
  }else{
    if(active||staleDemo){
      clearSandbox();
      history.replaceState(null,'',destination(routeFrom(url,watch)));
    }else if(explicit==='0'){put(DATA,null);put(RETURN,null)}
    if(watchFromUrl==='0'||watch)put(WATCH,watch);
  }
  // A restored document must never rehydrate an old simulation or watch identity.
  window.addEventListener('pageshow',e=>{
    if(e.persisted&&(demo||get(FLAG)==='1'||watch!==address(get(WATCH)))){
      const sandbox=get(FLAG)==='1';
      location.replace(destination(routeFrom(new URL(location.href),address(get(WATCH))),sandbox));
    }
  });
  let epoch=0;
  const mode=demo?'demo':watch?'watch':'live';
  const readonlyMessage=()=>((getLanguage()==='en')?'Watch-only: connect a real wallet or enter Demo Mode to submit.':getLanguage()==='ko'?'읽기 전용입니다. 실제 지갑을 연결하거나 데모 모드로 전환하세요.':'当前为只读观察，请连接真实钱包或进入演示模式后操作。');
  function getLanguage(){try{return localStorage.getItem('tapeflow-x-lang')||'zh-CN'}catch{return 'zh-CN'}}
  function navigate(next,addr,{connect=false}={}){
    if(epoch)return;
    epoch++;
    const entering=next==='demo',restoring=demo&&next==='restore';
    const route=restoring?originRoute:routeFrom(new URL(location.href),entering?watch:next==='watch'?addr:null);
    clearSandbox();
    if(entering){put(RETURN,JSON.stringify(route));put(FLAG,'1')}
    put(WATCH,entering?null:route.watch);
    if(connect&&!demo&&!entering)put(INTENT,'1');
    document.dispatchEvent(new CustomEvent('tapeflow:mode-leaving',{detail:{next:entering?'demo':route.watch?'watch':'live'}}));
    location.replace(destination(route,entering).href);
  }
  const api={get mode(){return mode},get isDemoMode(){return demo},get isWatchMode(){return mode==='watch'},get watchAddress(){return watch},get epoch(){return epoch},getLanguage,
    enterDemo:()=>navigate('demo'),exitDemo:()=>navigate('restore'),enterWatch:addr=>{const a=address(addr);if(!a)throw Error(getLanguage()==='ko'?'올바른 0x 지갑 주소를 입력하세요.':getLanguage()==='en'?'Enter a valid 0x wallet address.':'请输入有效的 0x 钱包地址');navigate('watch',a)},exitWatch:({connect=false}={})=>navigate('live',null,{connect}),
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
