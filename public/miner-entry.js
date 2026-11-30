'use strict';
// Browser entry on the TapeFlow portal. The main app resolves the selected chain.
function showMinerEntry(win,doc) {
  const chain=Number(win.TAPEFLOW_X_CONFIG?.chainId);
  if (![56,196].includes(chain)) return;
  const isX=chain===196;
  const links=doc.querySelectorAll('a.pinhaokuang-bsc-entry');
  for (const link of links) {
    link.href=isX?'https://mineweave.store/xlayer/':'https://mineweave.store/?chain=56#market';
    link.setAttribute('aria-label',isX?'拼好矿 · X Layer':'拼好矿 · BSC');
    const caption=link.querySelector('small');
    if (link.classList.contains('miner-site-entry') && caption) caption.textContent=isX?'X Layer':'BSC';
    if (link.classList.contains('miner-home-entry') && caption) {
      caption.textContent=isX?'查看矿机凭证与链上资产':'交易份额 · 发起拼单 · 收取实际到账 BEM';
    }
  }
  doc.documentElement.dataset.pinhaokuangChain=String(chain);
}
if (typeof document!=='undefined') {
  const render=()=>showMinerEntry(window,document);
  document.addEventListener('DOMContentLoaded',render,{once:true});
  render();
}
if (typeof module!=='undefined') module.exports=showMinerEntry;
