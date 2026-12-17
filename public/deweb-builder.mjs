import {DEFAULT_CHECKOUT,KOREAN_DEFAULTS,generateCheckout,auditCheckout} from './deweb-generator.mjs';
import {DW,address} from './deweb-protocol.mjs';import {AddressOrContainerInput} from './address-container-input.mjs';import {text as t,onLanguage} from './mode-ui.mjs';
const $=id=>document.getElementById(id),M=window.TapeFlowMode,merchant=document.querySelector('[data-page="merchant"]');
let config={...DEFAULT_CHECKOUT,recipient:M.isDemoMode?DEFAULT_CHECKOUT.recipient:''},html='',previewHtml='',inputController,resolveTimer,abort,revision=0,mountTimer,selected=new URL(location.href).searchParams.get('merchantTab')||'agent';if(!['orders','developer','agent','deweb'].includes(selected))selected='agent';
const style=document.createElement('link');style.rel='stylesheet';style.href='./deweb-builder.css';document.head.append(style);
const label=t;
function bindTabs(){let nav=$('merchant-top-tabs');if(!nav){nav=document.createElement('nav');nav.id='merchant-top-tabs';nav.className='dw-tabs';nav.setAttribute('aria-label',label('商户工具','Merchant tools','판매자 도구'));nav.setAttribute('role','tablist');nav.setAttribute('data-i18n-skip','');const heading=merchant.querySelector('.heading,.demo-intro');heading?heading.after(nav):merchant.prepend(nav);for(const [id,zh,en,ko]of [['orders','订单收款','Order collection','주문 결제'],['developer','开发者接入','Developer access','개발자 연동'],['agent','AI Agent 防火墙','AI Agent Firewall','AI 에이전트 방화벽'],['deweb','DeWEB 永存收银台','DeWEB Checkout','DeWEB 영구 결제 페이지']]){const button=document.createElement('button');button.id='merchant-tab-'+id;button.type='button';button.role='tab';button.dataset.merchantTab=id;button.setAttribute('aria-controls','merchant-panel-'+id);button.textContent=label(zh,en,ko);button.onclick=()=>switchTab(id);button.onkeydown=e=>{const keys=['orders','developer','agent','deweb'],i=keys.indexOf(id);let next;if(e.key==='ArrowRight')next=keys[(i+1)%4];if(e.key==='ArrowLeft')next=keys[(i+3)%4];if(e.key==='Home')next=keys[0];if(e.key==='End')next=keys[3];if(next){e.preventDefault();switchTab(next);$('merchant-tab-'+next).focus()}};nav.append(button)}
  for(const id of ['orders','developer','agent','deweb']){const e=document.createElement('div');e.id='merchant-panel-'+id;e.className='dw-tab-panel';e.role='tabpanel';e.setAttribute('aria-labelledby','merchant-tab-'+id);merchant.append(e)}}
  const targets={'merchant-form':'orders','merchant-technical':'developer','cf-console':'agent','budget-guard':'agent'};for(const [id,target]of Object.entries(targets)){const e=$(id),panel=$('merchant-panel-'+target);if(e&&panel&&e.parentElement!==panel)panel.append(e)}
  if(M.isDemoMode&&!$('dw-demo-orders')){const e=document.createElement('div');e.id='dw-demo-orders';e.className='dw-demo-orders card';e.setAttribute('data-i18n-skip','');e.innerHTML=`<span class="dw-kicker">DEMO · ORDER COLLECTION</span><h2>${label('先体验一笔模拟收款','Try a simulated payment','모의 결제를 체험해 보세요')}</h2><p>${label('付款、红包、预算与担保继续使用原来的演示流程。真实商户订单请退出 Demo 后创建。','Pay, packets, budgets and escrow retain their demo flows. Exit Demo to create real merchant orders.','결제, 선물, 예산, 에스크로는 데모에서 체험할 수 있습니다. 실제 주문을 만들려면 데모를 종료하세요.')}</p><button type="button">${label('前往模拟付款','Try Demo Pay','모의 결제하기')}</button>`;e.querySelector('button').onclick=()=>location.hash='pay';$('merchant-panel-orders').append(e)}
  if(!merchant.querySelector('#merchant-panel-developer>*')){const p=document.createElement('p');p.id='dw-demo-dev-note';p.setAttribute('data-i18n-skip','');p.textContent=label('MCP 与 x402 配置位于 AI Agent 防火墙；DeWEB 单文件可在右侧标签中生成。','MCP and x402 configuration is in AI Agent Firewall; generate a DeWEB file in the next tab.','MCP와 x402 설정은 AI 에이전트 방화벽에 있습니다. DeWEB 탭에서는 단일 파일을 만들 수 있습니다.');$('merchant-panel-developer').append(p)}
  applyTab();
}
function applyTab(){const intro=merchant.querySelector(':scope>.demo-intro');if(intro)intro.hidden=selected==='deweb';for(const id of ['orders','developer','agent','deweb']){const active=id===selected,p=$('merchant-panel-'+id),b=$('merchant-tab-'+id);if(p)p.hidden=!active;if(b){b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;b.classList.toggle('active',active)}}if(selected==='developer'&&$('merchant-technical'))$('merchant-technical').open=true;}
function switchTab(id){selected=id;const u=new URL(location.href);u.searchParams.set('merchantTab',id);u.hash='merchant';history.replaceState(null,'',u);window.dispatchEvent(new HashChangeEvent('hashchange'));applyTab();if(id==='deweb')update(true)}
// Track intent separately: a custom zero token is invalid, never a request to use native OKB.
let assetKind='native';
function draftKey(){return JSON.stringify([assetKind,config])}
function read(){const form=$('dw-form');if(!form)return;assetKind=form.elements.asset.value;config={...config,title:form.elements.title.value,description:form.elements.description.value,mode:form.elements.mode.value,recipient:form.elements.recipient.value.trim(),amount:form.elements.amount.value.trim(),token:form.elements.asset.value==='native'?DW.zero:form.elements.token.value.trim(),symbol:form.elements.asset.value==='native'?'OKB':form.elements.symbol.value.trim()||'TOKEN',flexible:form.elements.flexible.checked,hub:form.elements.hub.checked,paywall:form.elements.paywall.checked,content:form.elements.content.value,tapeSend:form.elements.tapeSend.checked,theme:form.elements.theme.value,lang:M.getLanguage(),demoOnly:M.isDemoMode};}
function build(){const descriptionEn='Pay on X Layer, keep your on-chain order receipt, and follow the merchant instructions to receive your digital pass.',contentEn='After payment, contact the merchant through an encrypted channel to receive your digital pass.';for(const [field,english] of [['description',descriptionEn],['content',contentEn]]){
    const defaults=[DEFAULT_CHECKOUT[field],english,KOREAN_DEFAULTS[field]];
    if(defaults.includes(config[field]))config[field]=t(...defaults);
  }
  const e=document.createElement('section');e.id='dw-builder';e.className='dw-builder';e.setAttribute('data-i18n-skip','');e.innerHTML=`<div class="dw-heading"><div><span class="dw-kicker">DEWEB · PERMANENT CHECKOUT</span><h2>${label('把收银台，装进一个容器。','A checkout that belongs to your container.','컨테이너에 담는 결제 페이지')}</h2><p>${label('配置、预览、导出。一个自包含 HTML 文件，带走页面与收款入口。','Configure, preview, export. One self-contained HTML file for your checkout.','설정하고 미리 본 뒤, 결제 기능이 포함된 HTML 파일 하나로 내보내세요.')}</p></div><span class="dw-badge">X Layer · 196</span></div><div class="dw-grid"><form id="dw-form" class="dw-config"><p id="dw-import-note" class="dw-notice" hidden></p><label>${label('商户 / 商品名称','Merchant / product name','판매자 또는 상품명')}<input name="title" id="dw-title" maxlength="100" required></label><label>${label('商品描述 / 交付说明','Description / delivery instructions','상품 설명 또는 전달 안내')}<textarea name="description" id="dw-description" rows="3" maxlength="260"></textarea></label><fieldset><legend>${label('收款模式','Receiving mode','수취 방식')}</legend><label class="dw-radio"><input type="radio" name="mode" value="container"><span><b>${label('容器动态绑定','Bind a container','컨테이너에 동적 연결')}</b><small>${label('推荐 · 转让电路，容器与后续收款控制权随之转让','Recommended · Circuit transfer carries container control','권장 · 회로를 양도하면 컨테이너와 이후 수취금의 관리 권한도 이전됩니다.')}</small></span></label><label class="dw-radio"><input type="radio" name="mode" value="fixed"><span><b>${label('固定钱包地址','Fixed wallet address','고정 지갑 주소')}</b><small>${label('后续收款始终发往该地址','Payments always go to this address','이후 모든 결제는 이 주소로 전송됩니다.')}</small></span></label></fieldset><label><span id="dw-recipient-label"></span><div class="dw-input-action"><input name="recipient" id="dw-recipient" autocomplete="off" required><button id="dw-resolve" type="button">${label('核验','Verify','확인')}</button></div></label><p id="dw-resolve-result" class="dw-small" role="status"></p><div class="dw-form-row"><label>${label('收款币种','Asset','결제 통화')}<select name="asset" id="dw-asset"><option value="native">OKB</option><option value="erc20">${label('自定义 ERC-20','Custom ERC-20','사용자 지정 ERC-20')}</option></select></label><label><span id="dw-amount-label">${label('金额','Amount','금액')}</span><input name="amount" id="dw-amount" inputmode="decimal" required></label></div><div id="dw-token-fields"><label>${label('X Layer 代币合约地址','X Layer token contract','X Layer 토큰 계약 주소')}<input name="token" id="dw-token" placeholder="0x…" autocomplete="off"></label><label>${label('代币显示名称','Token display label','토큰 표시 이름')}<input name="symbol" id="dw-symbol" maxlength="16"></label><small>${label('真实付款会从代币合约重新读取精度；非标准或带税代币可能无法核验。','Live payment reads decimals from the token. Nonstandard or taxed tokens may not verify.','실제 결제 시 계약에서 소수 자릿수를 다시 조회합니다. 비표준 토큰이나 전송 수수료가 있는 토큰은 검증에 실패할 수 있습니다.')}</small></div><label class="dw-check"><input name="flexible" type="checkbox"><span>${label('允许买家自由输入金额（赞助模式）','Let buyers enter an amount (sponsorship)','구매자가 금액을 직접 입력하도록 허용 (후원 모드)')}</span></label><details class="dw-advanced" open><summary>${label('生态与交付选项','Ecosystem & delivery','결제 및 전달 옵션')}</summary><label class="dw-check"><input name="hub" type="checkbox"><span>${label('通过 TapeFlow Hub 结算，记录标准订单事件','Settle via TapeFlow Hub with standard order events','TapeFlow Hub를 통해 정산하고 표준 주문 이벤트 기록')}<small>${label('遵循付款人的 BudgetGuard 限额、冻结与白名单','Payer BudgetGuard caps, freeze and allowlist apply','결제자의 BudgetGuard 한도, 동결 및 허용 목록을 적용합니다.')}</small></span></label><label class="dw-check"><input name="paywall" id="dw-paywall" type="checkbox"><span>${label('付款成功后展示解锁文案 / 资源链接','Show content / resource link after payment','결제 후 안내 문구 또는 자료 링크 표시')}</span></label><label id="dw-content-row">${label('付费后展示内容','Content shown after payment','결제 후 표시할 내용')}<textarea name="content" id="dw-content" rows="3" maxlength="1200"></textarea><small class="dw-public-note">${label('单文件内容公开可读；此开关只控制展示。私密资料请通过加密渠道交付，不要写入此文件。','Single-file content is public. This switch controls display only. Deliver private material through an encrypted channel.','단일 파일의 내용은 소스에서 누구나 읽을 수 있습니다. 비공개 자료는 파일에 넣지 말고 암호화된 채널로 전달하세요.')}</small></label><label class="dw-check"><input name="tapeSend" type="checkbox"><span>${label('附带 TapeSend 加密回执指引','Include TapeSend encrypted-delivery guidance','TapeSend 암호화 영수증 안내 포함')}</span></label></details><label>${label('视觉主题','Theme','테마')}<select name="theme" id="dw-theme"><option value="dark">Deep Space · ${label('暗黑','Dark','어두운 색')}</option><option value="light">Minimal Light · ${label('极简白','Light','밝은 색')}</option></select></label><p id="dw-validation" class="dw-small" role="status"></p></form><div class="dw-preview-side"><div class="dw-preview-head"><div><span class="dw-kicker">DEWEB</span><b>${label('实时沙盒预览','Live sandbox preview','실시간 샌드박스 미리보기')}</b></div><small>${label('仅本地模拟 · 不接触钱包','Local simulation · No wallet access','로컬 시뮬레이션 전용 · 지갑 접근 없음')}</small></div><iframe id="dw-preview" title="${label('DeWEB 收银台实时预览','DeWEB checkout preview','DeWEB 결제 페이지 실시간 미리보기')}" sandbox="allow-scripts" referrerpolicy="no-referrer"></iframe><div class="dw-audit"><div class="dw-size"><b id="dw-file-size">—</b><span>${label('零 CDN · UTF-8 单文件','No CDN · UTF-8 single file','외부 CDN 없음 · UTF-8 단일 파일')}</span></div><ul id="dw-checks"></ul><p id="dw-hash" class="dw-small"></p><p id="dw-export-mode" class="dw-small"></p>
    <section class="dw-review" id="dw-review" hidden>
      <b id="dw-review-title"></b>
      <dl id="dw-terms"></dl>
      <p class="dw-small" id="dw-review-note"></p>
      <label class="dw-check"><input id="dw-confirm" type="checkbox" autocomplete="off" disabled><span id="dw-confirm-label"></span></label>
    </section><div class="dw-export-actions"><button id="dw-download" disabled type="button" class="dw-primary">${label('下载 DeWEB 单文件','Download DeWEB file','DeWEB 단일 파일 다운로드')}<small>index.html</small></button><button id="dw-copy" disabled type="button">${label('复制完整 HTML 源码','Copy complete HTML','HTML 전체 복사')}</button></div><p id="dw-export-status" class="dw-small" role="status"></p><details class="dw-explain"><summary>${label('容器转让 = 后续收款控制权转让','Container transfer = control of future receipts','컨테이너 양도 시 이후 수취금의 관리 권한도 이전됩니다.')}</summary><ol><li><b>01 · ${label('绑定容器 #ID','Bind container #ID','컨테이너 ID 연결')}</b><span>${label('网页配置电路容器身份，资金进入该容器账户。','Bind a circuit identity. Funds enter its container account.','회로 컨테이너를 지정하면 결제 대금이 해당 컨테이너 계정에 입금됩니다.')}</span></li><li><b>02 · ${label('付款时读取链上身份','Read identity at payment','결제 시 온체인 정보 조회')}</b><span>${label('实时核对容器是否开通、当前持有人与收款目标。','Check the opened container, holder and recipient again.','컨테이너 활성화 상태, 현재 소유자, 수취 계정을 다시 확인합니다.')}</span></li><li><b>03 · ${label('转让电路 NFT','Transfer the circuit NFT','회로 NFT 양도')}</b><span>${label('容器地址保持不变，新持有人控制后续入账及容器内资产。站点控制权也随容器身份转移。','The container address stays the same. The new holder controls future receipts, container assets and the attached site.','컨테이너 주소는 유지됩니다. 새 소유자가 이후 입금액, 기존 컨테이너 자산 및 연결된 사이트를 관리합니다.')}</span></li></ol></details><details class="dw-explain"><summary>${label('如何上传到 DeWEB / TapeCode','Deploy with DeWEB / TapeCode','DeWEB 또는 TapeCode에 업로드하는 방법')}</summary><p>${label('下载 index.html 后，在 TapeCode 或 DeWEB 上传工具中选择目标容器，上传该原文件并设置为首页。开通、上传和 NFT 转让均由你的钱包确认。本生成器不会替你上链部署。','Download index.html, choose a target container in TapeCode or a DeWEB uploader, upload the original file and set it as the home page. Activation, upload and NFT transfer require your wallet approval. This builder exports the file; it does not deploy it.','index.html을 다운로드한 후 TapeCode 또는 DeWEB 업로드 도구에서 해당 컨테이너를 선택하고 원본을 홈페이지로 설정하세요. 활성화, 업로드, NFT 양도는 지갑 확인이 필요합니다. 이 도구는 대신 배포하지 않습니다.')}</p><p>${label('TapeKit 可核对上链文件的 SHA-256 字节指纹。上传后的真实可达性与钱包支持由所用 DeWEB 浏览器决定。','TapeKit can verify the uploaded file SHA-256. Reachability and wallet access depend on the chosen DeWEB browser.','TapeKit에서 온체인 파일의 SHA-256 해시를 확인할 수 있습니다. 접속과 지갑 지원은 사용하는 DeWEB 브라우저에 따라 달라집니다.')}</p></details><details class="dw-source" hidden><summary>${label('查看生成的 HTML','View generated HTML','생성된 HTML 보기')}</summary><pre><code id="dw-source-code"></code></pre></details></div></div></div>`;
 $('merchant-panel-deweb').append(e);const f=$('dw-form');f.elements.title.value=config.title;f.elements.description.value=config.description;f.elements.mode.value=config.mode;f.elements.recipient.value=config.recipient;f.elements.asset.value=assetKind;f.elements.token.value=assetKind==='native'?'':config.token;f.elements.symbol.value=config.symbol;f.elements.amount.value=config.amount;f.elements.theme.value=config.theme;f.elements.content.value=config.content;for(const k of ['hub','flexible','paywall','tapeSend'])f.elements[k].checked=config[k];inputController=new AddressOrContainerInput($('dw-recipient'),{mode:config.mode});const previewFrame=$('dw-preview');previewFrame.onload=()=>{if(previewFrame.isConnected){previewFrame.style.pointerEvents='auto';previewFrame.dataset.ready='1'}};
  f.onsubmit=event=>event.preventDefault();
  function edit(event){
    if(event.target.name==='mode'&&f.elements.mode.value!==config.mode){
      f.elements.recipient.value=M.isDemoMode&&f.elements.mode.value==='container'?DEFAULT_CHECKOUT.recipient:'';
    }
    if(event.target.name==='asset'&&f.elements.asset.value==='erc20'&&f.elements.symbol.value==='OKB')f.elements.symbol.value='TOKEN';
    $('dw-import-note').hidden=true;
    update();
  }
  f.oninput=edit;
  f.onchange=edit;
  $('dw-resolve').onclick=verify;
  $('dw-confirm').onchange=()=>{
    if(!currentDraft())return;
    confirmed=$('dw-confirm').checked&&identityReady()?revision:0;
    exposeExport();
  };
  $('dw-download').onclick=()=>{
    if(!canExport())return;
    const a=document.createElement('a'),url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
    a.href=url;a.download='index.html';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    $('dw-export-status').textContent=t('已下载 index.html。','Downloaded index.html.','index.html을 다운로드했습니다.');
  };
  $('dw-copy').onclick=copy;
  update(selected==='deweb');
}

// Only publish live source for this exact draft and its recently checked recipient.
// The preview is always a separate, simulation-only document.
let proof=null,expiry,confirmed=0,draft='',recipientKey='';
function identityKey(){return JSON.stringify([config.mode,config.recipient,config.demoOnly])}
function identityReady(){
  return Boolean(proof&&proof.key===identityKey()&&proof.expires>Date.now());
}
function clearProof(){
  clearTimeout(resolveTimer);clearTimeout(expiry);abort?.abort();abort=null;proof=null;
}
function currentDraft(){
  read();
  if(draft!==draftKey()){update();return false}
  if(proof&&!identityReady()){verify();return false}
  return true;
}
function unlocked(){return Boolean(html&&(M.isDemoMode||(confirmed===revision&&identityReady()&&$('dw-confirm').checked)))}
function canExport(){return currentDraft()&&unlocked()}
function exposeExport(){
  const ok=unlocked(),source=$('dw-source-code'),panel=source.closest('details');
  if(!ok)panel.open=false;
  panel.hidden=!ok;
  source.textContent=ok?html:'';
  $('dw-download').disabled=$('dw-copy').disabled=!ok;
}
function term(key,value){
  const dt=document.createElement('dt'),dd=document.createElement('dd');
  dt.textContent=key;dd.textContent=value;
  $('dw-terms').append(dt,dd);
}
function review(){
  confirmed=0;
  const check=$('dw-confirm'),ready=identityReady();
  check.checked=false;check.disabled=!ready||!html;
  $('dw-export-status').textContent='';
  $('dw-review').hidden=M.isDemoMode||!html;
  $('dw-terms').replaceChildren();
  if(!M.isDemoMode&&html){
    $('dw-review-title').textContent=t('导出前核对收款信息','Review before exporting','내보내기 전 수취 정보 확인');
    if(config.mode==='container'){
      term(t('容器','Container','컨테이너'),config.recipient);
      if(ready)term(t('当前持有人','Current holder','현재 소유자'),proof.holder);
    }
    term(t('最终收款地址','Recipient address','최종 수취 주소'),ready?proof.destination:t('等待核验','Awaiting verification','확인 대기 중'));
    term(config.flexible?t('赞助 · 买家可改建议金额','Contribution · buyer can edit','후원 · 구매자 변경 가능'):t('固定金额','Fixed amount','고정 금액'),config.amount+' '+config.symbol);
    if(config.token!==DW.zero)term(t('代币合约','Token contract','토큰 계약'),config.token);
    term(t('结算方式','Settlement','정산 방식'),config.hub?'TapeFlow Hub':t('直接转账','Direct transfer','직접 전송'));
    $('dw-review-note').textContent=!ready?t('请先核验收款目标，再确认导出。','Verify the recipient before confirming.','수취 대상을 먼저 확인하세요.'):config.mode==='container'
      ?t('收款权随容器转移。请上传到同一个容器。','Control follows the container. Upload to this same container.','수취 권한은 컨테이너를 따라 이전됩니다. 동일한 컨테이너에 업로드하세요.')
      :t('固定地址仅核对格式，请自行核对归属。','Only the address format is checked. Verify ownership separately.','고정 주소의 형식만 확인했습니다. 소유자를 직접 확인하세요.');
    $('dw-confirm-label').textContent=t('我已核对主网收款地址、币种和金额','I confirm the mainnet recipient, asset and amount','메인넷 수취 주소, 통화 및 금액을 확인했습니다.');
  }
  exposeExport();
}
function showFrame(src){
  if($('dw-preview').srcdoc===src)return;
  $('dw-preview').style.pointerEvents='none';
  $('dw-preview').dataset.ready='0';
  $('dw-preview').srcdoc=src;
}
function update(immediate=false){
  if(!$('dw-builder'))return;
  read();
  const key=identityKey(),rev=++revision;
  draft=draftKey();
  const needsCheck=key!==recipientKey||immediate||(!proof&&!abort&&config.recipient);
  if(needsCheck){clearProof();recipientKey=key;$('dw-resolve-result').textContent=''}
  inputController.setMode(config.mode);
  $('dw-recipient-label').textContent=config.mode==='container'?t('TapeOut 容器号 / 容器地址','TapeOut container name / address','TapeOut 컨테이너 번호 또는 주소'):t('固定收款钱包','Fixed recipient wallet','고정 수취 지갑');
  $('dw-amount-label').textContent=config.flexible?t('建议金额（买家可改）','Suggested amount (editable)','권장 금액 (변경 가능)'):t('金额','Amount','금액');
  $('dw-token-fields').hidden=$('dw-asset').value==='native';
  $('dw-content-row').hidden=!config.paywall;
  $('dw-hash').textContent='';
  $('dw-export-mode').textContent=(M.isDemoMode?t('演示版仅支持模拟付款。退出演示模式后可导出主网版。','Demo exports only simulate payments. Exit Demo to export for mainnet.','데모 파일은 모의 결제 전용입니다. 메인넷 파일을 만들려면 데모를 종료하세요.'):t('主网版 · 预览仅模拟。真实付款需要联网、注入钱包及 Gas。','Mainnet export · Preview only simulates. Live payments require connectivity, a wallet and gas.','메인넷 버전 · 미리보기는 모의 결제 전용입니다. 실제 결제에는 인터넷, 지갑 및 가스가 필요합니다.'));
  try{
    if($('dw-asset').value==='erc20'&&!address(config.token))throw Error('INVALID_TOKEN');
    html=generateCheckout(config);
    previewHtml=generateCheckout(config,{preview:true});
    const audit=auditCheckout(html);
    showFrame(previewHtml);
    $('dw-file-size').textContent=(audit.bytes/1024).toFixed(1)+' KiB';
    $('dw-validation').textContent=audit.bytes<20480?'':t('文件超过 20 KiB，可缩短交付文案。','File exceeds 20 KiB. Shorten the delivery text.','파일이 20 KiB를 초과합니다. 안내 문구를 줄여 보세요.');
    $('dw-checks').innerHTML=[
      [audit.noExternalAssets,t('无外链 CDN / 字体','No external CDN / fonts','외부 CDN 또는 글꼴 없음')],
      [audit.selfContained,t('自包含 HTML，可离线展示','Self-contained HTML, renders offline','오프라인으로 표시되는 단일 HTML 파일')],
      [audit.chain196,t('支持 X Layer（196）','X Layer (196) support','X Layer (196) 지원')]
    ].map(([ok,text])=>'<li class="'+(ok?'ok':'error')+'">'+(ok?'✓ ':'! ')+text+'</li>').join('');
    crypto.subtle?.digest('SHA-256',new TextEncoder().encode(html)).then(bytes=>{
      if(rev===revision&&$('dw-hash'))$('dw-hash').textContent='SHA-256 · '+Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
    }).catch(()=>{});
  }catch{
    html='';
    const note=!config.recipient?t('请输入你的收款目标。','Enter your recipient.','수취 대상을 입력하세요.'):t('请检查名称、收款目标、代币合约与正数金额。','Check the name, recipient, token contract and positive amount.','이름, 수취 대상, 토큰 계약 및 양수 금액을 확인하세요.');
    showFrame('<!doctype html><html><body style="font:14px system-ui;padding:30px;color:#536780">'+note+'</body></html>');
    $('dw-validation').textContent=note;
    $('dw-checks').replaceChildren();
    $('dw-file-size').textContent='—';
  }
  review();
  if(needsCheck&&config.recipient){
    if(immediate||M.isDemoMode||config.mode==='fixed')verify();
    else resolveTimer=setTimeout(verify,500);
  }
}
async function verify(){
  if(!$('dw-builder'))return;
  read();
  if(draft!==draftKey()){update(true);return}
  clearProof();review();
  const status=$('dw-resolve-result'),key=identityKey(),controller=abort=new AbortController();
  try{
    inputController.validate();
    if(M.isDemoMode){
      status.textContent=t('演示模式仅校验格式，不读取主网归属。','Demo checks format only, without a mainnet lookup.','데모에서는 메인넷 소유자를 조회하지 않고 형식만 확인합니다.');
      return;
    }
    status.textContent=t('正在只读核验主网…','Reading mainnet identity…','메인넷 정보 확인 중…');
    const result=await inputController.resolve({signal:controller.signal});
    if(controller.signal.aborted||!status.isConnected||key!==identityKey())return;
    const isContainer=config.mode==='container';
    if(isContainer&&(!address(result.container)||!address(result.holder)))throw Error('INVALID_DESTINATION');
    proof={key,destination:result.container||config.recipient,holder:result.holder,expires:isContainer?Date.now()+180000:Infinity};
    if(isContainer)expiry=setTimeout(()=>{
      if(!status.isConnected||controller.signal.aborted)return;
      clearProof();review();
      status.textContent=t('核验已过期，请重新核验容器。','Check expired. Verify the container again.','확인 시간이 만료되었습니다. 컨테이너를 다시 확인하세요.');
    },180000);
    status.textContent=isContainer
      ?t('已核验 · 款项进入容器 ','Verified · Funds go to container ','확인됨 · 수취 컨테이너 ')+result.container+' · '+t('当前持有人 ','Current holder ','현재 소유자 ')+result.holder
      :t('固定地址格式有效，不绑定容器。','Valid fixed address. No container binding.','고정 주소 형식이 유효합니다. 컨테이너 연결은 없습니다.');
    review();
  }catch{
    if(controller.signal.aborted||!status.isConnected)return;
    status.textContent=M.isDemoMode||config.mode==='fixed'
      ?t('请检查收款目标格式。','Check the recipient format.','수취 대상 형식을 확인하세요.')
      :t('容器尚未核验。请检查名称和开通状态，或稍后重试。核验通过后才能导出。','Container not verified. Check the name and activation or retry later. Verification is required for export.','컨테이너를 확인하지 못했습니다. 이름과 활성화 상태를 확인하거나 나중에 다시 시도하세요. 확인 후 내보낼 수 있습니다.');
  }finally{
    if(abort===controller)abort=null;
  }
}
async function copy(){
  if(!canExport())return;
  const rev=revision;
  let ok=true;
  try{await navigator.clipboard.writeText(html)}
  catch{
    if(rev!==revision||!canExport())return;
    const a=document.createElement('textarea');a.value=html;a.style.position='fixed';a.style.opacity='0';document.body.append(a);a.select();
    try{ok=document.execCommand('copy')}catch{ok=false}finally{a.remove()}
  }
  if(rev===revision&&canExport())$('dw-export-status').textContent=ok?t('已复制完整 HTML。','Complete HTML copied.','HTML 전체를 복사했습니다.'):t('可在“查看生成的 HTML”中手动复制。','Copy manually from View generated HTML.','생성된 HTML 보기에서 직접 복사하세요.');
}
function useReceiveDraft(){
  if(M.isDemoMode||!$('receive-form')||!$('dw-form'))return;
  const f=$('dw-form').elements,select=$('receive-token');
  const recipient=$('receive-recipient').value.trim(),amount=$('receive-amount').value.trim();
  const native=select.value.toLowerCase()===DW.zero;
  // A plain 0x address from the QR form is an explicit destination, not a claim about its NFT identity.
  f.mode.value=/^(tape:\/\/)?\d+\./i.test(recipient)?'container':'fixed';
  f.recipient.value=recipient;
  f.asset.value=native?'native':'erc20';
  f.token.value=native?'':select.value;
  f.symbol.value=native?'OKB':(select.selectedOptions[0]?.textContent.trim()||'TOKEN').slice(0,16);
  f.flexible.checked=!amount;
  f.amount.value=amount||DEFAULT_CHECKOUT.amount;
  const note=$('dw-import-note');
  note.hidden=false;
  note.textContent=t('已带入当前收款设置，不公开订单备注。请核对后导出。','Current payment settings imported. Order notes stay private. Review before export.','현재 수취 설정을 가져왔습니다. 주문 메모는 포함되지 않습니다. 내보내기 전 확인하세요.')+
    (amount?'':t(' 金额留空，已开启赞助模式，建议金额可改。',' Blank amount enables contributions with an editable suggestion.',' 금액이 비어 있어 권장 금액을 변경할 수 있는 후원 모드로 설정했습니다.'));
}
function receiveLink(){
  const receive=document.querySelector('[data-page="receive"]');
  if(!receive||$('dw-receive-link'))return;
  const e=document.createElement('button');
  e.type='button';e.id='dw-receive-link';e.className='dw-receive-link';e.setAttribute('data-i18n-skip','');
  e.innerHTML='<span aria-hidden="true">◇</span><span><b>'+t('想把收款页长期存放在链上？','Want your checkout to live on chain?','결제 페이지를 온체인에 보관하고 싶으신가요?')+'</b><small>'+
    t('生成 DeWEB 单文件收银台 →','Build a DeWEB checkout →','DeWEB 단일 파일 결제 페이지 만들기 →')+'</small></span>';
  e.onclick=()=>{useReceiveDraft();switchTab('deweb');$('merchant-tab-deweb')?.focus()};
  receive.append(e);
}
function mount(){bindTabs();if(!$('dw-builder'))build();receiveLink()}
const observer=new MutationObserver(()=>{clearTimeout(mountTimer);mountTimer=setTimeout(mount,40)});observer.observe(merchant,{childList:true,subtree:true});
merchant.addEventListener('click',event=>{if(event.target.closest('#merchant-technical .api-card:nth-child(3) button'))switchTab('agent')},true);
window.addEventListener('hashchange',()=>{mount();const q=new URL(location.href).searchParams.get('merchantTab');if(q&&['orders','developer','agent','deweb'].includes(q)){selected=q;applyTab()}});
onLanguage(()=>setTimeout(()=>{clearProof();$('dw-builder')?.remove();$('merchant-top-tabs')?.remove();for(const id of ['orders','developer','agent','deweb']){const p=$('merchant-panel-'+id);if(p){for(const node of [...p.children])merchant.append(node);p.remove()}}$('dw-receive-link')?.remove();$('dw-demo-orders')?.remove();$('dw-demo-dev-note')?.remove();mount()},70));
mount();
