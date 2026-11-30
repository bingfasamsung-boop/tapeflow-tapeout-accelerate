import {initModeUI} from './mode-ui.mjs';
initModeUI();
if(window.TapeFlowMode.isDemoMode)await import('./demo-root.mjs');
else {
  await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='./app.js?release=20261129-wallet';script.onload=resolve;script.onerror=reject;document.body.append(script)});
  const until=Date.now()+15000;while(!window.TapeFlowX&&Date.now()<until)await new Promise(r=>setTimeout(r,30));
  if(window.TapeFlowX)await Promise.all(['./usability-20261127.mjs?v=1','./presentation-refinements.mjs?v=20261127-r1','./packet-token-picker.mjs?release=20261015-token-logos','./network-logo-picker.mjs?release=20261015-chain-logos','./asset-token-picker.mjs?v=20261021'].map(path=>import(path)));
}
if(window.TAPEFLOW_X_CONFIG.chainId===196){await import('./firewall-ui.mjs');await import('./deweb-builder.mjs');}
