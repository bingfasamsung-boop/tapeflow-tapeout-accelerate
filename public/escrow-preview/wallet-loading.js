// First-paint presentation only. A remembered address is never an account,
// authenticated session, signing provider, or permission to read private data.
(function(){
  if(window.TAPEFLOW_CANONICAL_REDIRECT)return;
  let hint,active=false;
  try{
    hint=JSON.parse(sessionStorage.getItem('tapeflow-connected-wallet-v1')||'null');
    if(!/^0x[0-9a-f]{40}$/i.test(hint?.wallet)||![56,196].includes(hint?.chainId))hint=null;
    active=localStorage.getItem('tapeflow-x-wallet-disconnected-v1')!=='1'&&Boolean(hint||window.ethereum||localStorage.getItem('tapeflow-x-okx-remote-session-v1')==='1');
  }catch{}
  let observer,timer;
  const button=()=>document.getElementById('connect-real')||document.getElementById('wallet-button');
  function render(){
    if(!active)return;
    const b=button(),label=document.getElementById('wallet-label'),identity=document.getElementById('identity');
    const text=hint?hint.wallet.slice(0,6)+'…'+hint.wallet.slice(-4):'正在恢复连接…';
    if(label&&label.textContent!==text)label.textContent=text;
    if(b){b.disabled=true;b.dataset.walletRestoring='true';b.setAttribute('aria-busy','true');b.setAttribute('aria-label','正在核对已有钱包连接');b.title='正在核对已有钱包连接，无需重新授权'}
    if(identity)identity.hidden=true;
    const orders=document.querySelector('#orders > p');if(orders&&orders.textContent!=='正在恢复钱包连接…')orders.textContent='正在恢复钱包连接…';
  }
  function finish(connected=false){
    active=false;observer?.disconnect();clearTimeout(timer);document.documentElement.removeAttribute('data-wallet-restoring');
    const b=button();if(b?.dataset.walletRestoring){b.disabled=false;b.removeAttribute('aria-busy');delete b.dataset.walletRestoring}
    if(!connected){const label=document.getElementById('wallet-label');if(label)label.textContent='连接钱包';if(b){b.title='连接钱包';b.setAttribute('aria-label','连接钱包')}const identity=document.getElementById('identity');if(identity)identity.hidden=false;const orders=document.querySelector('#orders > p');if(orders)orders.textContent='连接后显示与你的钱包相关的订单。'}
  }
  window.TapeFlowWalletLoading={get active(){return active},render,finish};
  if(active){const style=document.createElement('style');style.textContent='button[data-wallet-restoring="true"]{opacity:1!important;cursor:progress!important}';document.head.append(style);document.documentElement.setAttribute('data-wallet-restoring','true');observer=new MutationObserver(render);observer.observe(document.documentElement,{childList:true,subtree:true});render();timer=setTimeout(()=>finish(),15000)}
})();
