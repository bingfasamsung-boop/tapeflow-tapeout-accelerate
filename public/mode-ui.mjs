const M=window.TapeFlowMode;
export function text(zh,en,ko=zh){const l=M?.getLanguage()||'zh-CN';return l==='en'?en:l==='ko'?ko:zh}
export const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const listeners=new Set();
export function onLanguage(fn){listeners.add(fn);return()=>listeners.delete(fn)}
export function setModeLanguage(lang){try{localStorage.setItem('tapeflow-x-lang',lang)}catch{}refresh();listeners.forEach(fn=>fn());window.dispatchEvent(new CustomEvent('tapeflow:language',{detail:{language:lang}}))}
let group,banner,language;
function refresh(){
  if(!group)return;group.querySelector('#demo-mode-toggle').textContent=M.isDemoMode?text('演示模式 · 已开启','Demo Mode · On','데모 모드 · 켜짐'):text('演示模式','Demo Mode','데모 모드');
  group.querySelector('#exit-demo-mode').title=text('退出演示模式','Exit Demo Mode','데모 모드 종료');
  if(banner){banner.querySelector('span').textContent=M.isDemoMode?text('当前处于评委沙盒演示模式，所有交易与余额均为本地模拟，不消耗真实 OKB','Judge sandbox: all transactions and balances are local simulations. No real OKB is spent.','심사위원 데모: 모든 거래와 잔액은 로컬 시뮬레이션이며 실제 OKB를 사용하지 않습니다.'):text('只读观察：'+M.watchAddress+' · 未连接钱包，不能签名或交易','Watch-only: '+M.watchAddress+' · No wallet connected; signing and transactions are disabled.','읽기 전용: '+M.watchAddress+' · 서명과 거래가 비활성화되어 있습니다.');banner.querySelector('button').textContent=M.isDemoMode?text('退出','Exit','종료'):text('退出观察','Exit watch','관찰 종료')}
  if(language)language.value=M.getLanguage();
}
export function initModeUI(){
  if(!M||document.getElementById('demo-mode-toggle'))return;
  const wallet=document.getElementById('wallet-button')||document.getElementById('connect-real');if(!wallet)return;
  group=document.createElement('div');group.className='mode-toggle-wrap';group.setAttribute('data-i18n-skip','');
  const toggle=document.createElement('button');toggle.id='demo-mode-toggle';toggle.type='button';toggle.className='mode-toggle';toggle.setAttribute('aria-pressed',String(M.isDemoMode));toggle.onclick=()=>M.isDemoMode?M.exitDemo():M.enterDemo();
  const exit=document.createElement('button');exit.id='exit-demo-mode';exit.type='button';exit.className='mode-exit';exit.textContent='×';exit.hidden=!M.isDemoMode;exit.setAttribute('aria-label','Exit Demo Mode');exit.onclick=()=>M.exitDemo();group.append(toggle,exit);wallet.before(group);
  if(!document.getElementById('language-button')){language=document.createElement('select');language.id='mode-language';language.className='mode-language';language.setAttribute('aria-label','Language');language.setAttribute('data-i18n-skip','');for(const [value,label]of[['zh-CN','中文'],['en','English'],['ko','한국어']]){const o=document.createElement('option');o.value=value;o.textContent=label;language.append(o)}group.before(language);language.onchange=()=>setModeLanguage(language.value)}
  if(M.mode!=='live'){
    banner=document.createElement('div');banner.id='session-mode-banner';banner.className='mode-banner';banner.setAttribute('role','status');banner.setAttribute('data-i18n-skip','');const span=document.createElement('span'),button=document.createElement('button');button.type='button';button.onclick=()=>M.isDemoMode?M.exitDemo():M.exitWatch();banner.append(span,button);document.body.prepend(banner);
    new ResizeObserver(()=>document.documentElement.style.setProperty('--mode-banner-height',banner.getBoundingClientRect().height+'px')).observe(banner);
  }
  document.addEventListener('change',e=>{if(e.target.id==='language-button')queueMicrotask(()=>{refresh();listeners.forEach(fn=>fn())})});refresh();
  if(M.isWatchMode){
    const writes=new Set(['pay-form','packet-form','schedule-form','lock-form','cross-form','escrow-form','escrow-message-form','merchant-form','merchant-api-form','budget-save','budget-save-recipient','budget-save-frozen','oracle-authorize-signer','claim-packet','claim-packet-gasless','refund-packet','reveal-packet','shielded-deposit-form','shielded-withdraw-form','shielded-ragequit-form','escrow-inbox-enable','schedule-claim','schedule-cancel','lock-claim','lock-check-price','cross-refund','escrow-release','escrow-refund','escrow-dispute','escrow-delivered','escrow-finalize','escrow-grant-arbiter','escrow-intervene','escrow-fallback-approve']);
    for(const type of ['click','submit'])document.addEventListener(type,e=>{const target=type==='submit'?e.target:e.target.closest('button,input[type=submit]');if(target&&(writes.has(target.id)||writes.has(target.closest('form')?.id))){e.preventDefault();e.stopImmediatePropagation();showReadOnlyPrompt()}},true);
  }
}
export function showReadOnlyPrompt(){
  let dialog=document.getElementById('watch-write-dialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='watch-write-dialog';dialog.className='demo-confirm-dialog';dialog.setAttribute('data-i18n-skip','');dialog.innerHTML='<h2></h2><p class="demo-watch-note"></p><div class="demo-actions"><button type="button" class="demo-primary" data-watch-connect></button><button type="button" class="demo-secondary" data-watch-demo></button><button type="button" class="demo-secondary" data-watch-close></button></div>';dialog.querySelector('[data-watch-connect]').onclick=()=>M.exitWatch({connect:true});dialog.querySelector('[data-watch-demo]').onclick=()=>M.enterDemo();dialog.querySelector('[data-watch-close]').onclick=()=>dialog.close();document.body.append(dialog)}
  dialog.querySelector('h2').textContent=text('当前为只读观察','Watch-only address','읽기 전용 주소');dialog.querySelector('p').textContent=text('观察地址不代表你拥有该钱包，无法签名、付款、领取或修改链上规则。','Watching an address does not grant control of its wallet. Signing, payments, claims and rule changes are disabled.','주소 관찰은 지갑 제어 권한을 부여하지 않습니다. 서명, 결제, 수령, 규칙 변경이 비활성화됩니다.');dialog.querySelector('[data-watch-connect]').textContent=text('连接真实钱包','Connect a real wallet','실제 지갑 연결');dialog.querySelector('[data-watch-demo]').textContent=text('体验演示模式','Try Demo Mode','데모 체험');dialog.querySelector('[data-watch-close]').textContent=text('继续只读观察','Keep watching','계속 관찰');if(!dialog.open)dialog.showModal();
}
