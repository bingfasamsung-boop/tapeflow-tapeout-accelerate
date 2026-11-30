import {CHAINS,builtInAssets} from './protocol.mjs';

// Display and account navigation only. Reuse the homepage's read-only balance
// component; never connect, authenticate, request a signature or send funds.
export function initWalletAccount({s,E,$,toast,onShow,onUpdate}){
  const button=$('connect-real'),dialog=$('wallet-account-dialog');let balances,chain,owner,provider;
  function update(){
    const selected=s.chainId;
    if(!balances||chain!==selected){
      balances?.reset();chain=selected;owner=undefined;provider=undefined;
      const network=CHAINS[selected],native=builtInAssets(selected).find(a=>a.kind==='native');
      balances=window.TapeFlowWalletBalances.create({config:{chainId:selected,chainName:network.name,nativeCurrency:{symbol:network.native,decimals:native.decimals},tokens:builtInAssets(selected)},ethers:E,getWallet:()=>s.chainId===selected?{account:s.wallet||'',provider:s.signer?.provider}:{account:'',provider:null}});
    }
    if(s.wallet)window.TapeFlowWalletLoading?.finish(true);
    $('wallet-label').textContent=s.wallet?`${s.wallet.slice(0,6)}…${s.wallet.slice(-4)}`:'连接钱包';button.classList.toggle('connected',Boolean(s.wallet));button.title=s.wallet||'连接钱包';button.setAttribute('aria-label',s.wallet?'查看钱包账户 '+s.wallet:'连接钱包');
    if(!s.wallet)window.TapeFlowWalletLoading?.render();
    $('wallet-account-address').textContent=s.wallet||'';$('wallet-header-balances').hidden=!s.wallet;
    if(owner!==s.wallet||provider!==s.signer?.provider){owner=s.wallet;provider=s.signer?.provider;balances.reset();if(owner&&provider)void balances.refresh()}onUpdate?.();
  }
  function show(){if(!s.wallet)return;update();button.setAttribute('aria-expanded','true');dialog.showModal();void onShow?.()}
  function reset(){dialog.close();button.setAttribute('aria-expanded','false');update()}
  dialog.addEventListener('close',()=>button.setAttribute('aria-expanded','false'));
  dialog.addEventListener('click',event=>{if(event.target===$('logout'))dialog.close()},true);
  $('copy-wallet-address').onclick=async()=>{if(!s.wallet)return;try{await navigator.clipboard.writeText(s.wallet);toast('钱包地址已复制')}catch{toast('复制失败，可在账户面板中选中地址复制')}};
  update();return {update,show,reset};
}
