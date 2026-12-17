import {demoStore,DEMO_ADDRESS,DEMO_RECIPIENTS} from './demo-store.mjs';
import {text as t,escape as h,onLanguage} from './mode-ui.mjs';
import {$,status,simulation,copy,toast,renderDemoWallet} from './demo-ui.mjs';
const store=demoStore();let selected=store.state.mockEscrowOrders[0].id;
const labels={draft:['待双方确认规则','Awaiting rule approval','양측 규칙 승인 대기'],agreed:['规则已确认 · 待锁款','Rules approved · Awaiting funding','규칙 승인 완료 · 예치 대기'],funded:['双方已锁款 · 待交付','Both funded · Awaiting delivery','양측 예치 완료 · 납품 대기'],delivered:['进行中 · 已锁款待验收','In progress · Funded, awaiting review','진행 중 · 예치 완료, 검수 대기'],completed:['已完成 · 已验收放款','Completed · Released','완료 · 검수 및 지급 완료'],disputed:['争议仲裁中','Dispute in progress','분쟁 중재 중'],refunded:['已模拟退款','Simulated refund complete','모의 환불 완료']};
const name=o=>t(...labels[o.status]);
// Translate built-in examples and fixed event names only. User content stays literal.
const samples={
  '品牌设计交付 · 双压担保':['Brand design · Double escrow','브랜드 디자인 · 쌍방 예치'],
  'API 接入服务 · 已完成':['API integration · Completed','API 연동 · 완료'],
  '交付品牌图标与源文件；买家验收后结算，争议后按双方确认的规则仲裁。':['Deliver brand assets and source files. Payment follows acceptance. Agreed rules govern arbitration.','브랜드 아이콘과 원본 파일을 납품하고 구매자가 검수한 뒤 정산합니다. 분쟁은 합의된 규칙에 따라 중재합니다.'],
  '交付 API 接入配置与使用文档；验收后释放款项。':['Deliver API configuration and documentation. Release payment after acceptance.','API 연동 설정과 사용 문서를 납품합니다. 검수 후 대금을 지급합니다.'],
  '卖家':['Seller','판매자'],'买家':['Buyer','구매자'],
  '设计源文件已经交付，请验收。':['The design files are ready for review.','디자인 원본 파일을 납품했습니다. 검수해 주세요.'],
  '接入验收通过，已模拟释放款项。':['Integration approved. Simulated payment released.','연동 검수가 완료되어 모의 대금을 지급했습니다.'],
  '双方确认规则':['Both parties approved the rules','양측 규칙 승인'],
  '双方模拟确认规则':['Rules approved in simulation','양측 규칙 승인 시뮬레이션 완료'],
  '双方模拟锁款':['Both parties funded in simulation','양측 모의 예치 완료'],
  '等待买家验收':['Awaiting buyer review','구매자 검수 대기'],
  'TapeSend 存证（演示历史）':['TapeSend evidence (simulation)','TapeSend 증빙 (데모)'],
  'TapeSend 模拟存证':['Simulated TapeSend evidence','모의 TapeSend 증빙'],
  '已验收并模拟放款':['Accepted and released in simulation','검수 및 모의 지급 완료'],
  '已创建演示协商空间':['Demo workspace created','데모 협의 공간 생성'],
  '卖家模拟交付':['Simulated delivery','판매자 모의 납품'],
  '买家验收并模拟放款':['Buyer accepted and released payment in simulation','구매자 검수 및 모의 지급 완료'],
  '已发起模拟争议':['Simulated dispute opened','모의 분쟁 접수'],
  '已模拟授权仲裁证据':['Arbitration evidence access simulated','모의 중재 증빙 열람 허용'],
  '模拟仲裁退款':['Simulated arbitration refund','모의 중재 환불']
};
const localize=s=>Object.hasOwn(samples,s)?t(s,...samples[s]):s;
const seed=(o,s)=>/^DEMO-ESCROW-100[12]$/.test(o.id)?localize(s):s;
function build(){
  document.documentElement.lang=window.TapeFlowMode.getLanguage();
  document.querySelector('.site-header .brand small').textContent=t('担保','Escrow','에스크로');
  document.querySelector('.header-caption b').textContent=t('让约定清晰，让协作有据。','Clear terms and a shared record.','명확한 약속과 함께하는 기록.');
  $('chain').setAttribute('aria-label',t('网络','Network','네트워크'));
  document.title=t('TapeFlow X · 演示担保','TapeFlow X · Demo Escrow','TapeFlow X · 데모 에스크로');document.body.dataset.demo='true';$('chain').value='196';$('chain').disabled=true;$('identity').hidden=false;$('identity').textContent='Demo Judge · 1.2.88\n'+DEMO_ADDRESS;$('escrow-orders-title').textContent=t('我的演示担保订单','My demo escrow orders','내 데모 에스크로 주문');$('lookup-form').hidden=true;document.querySelector('.workspace-note').innerHTML=`<span class="note-dot"></span><div><b>${t('仅本地模拟','Local simulation only','로컬 시뮬레이션 전용')}</b><small>${t('样例消息不上传，不构成真实链上存证。退出会清除本标签页演示数据。','Sample messages are not uploaded or real on-chain evidence. Exiting clears this tab’s demo data.','예시 메시지는 업로드되지 않으며 실제 온체인 증빙으로 사용할 수 없습니다. 종료하면 이 탭의 데모 데이터가 삭제됩니다.')}</small></div>`;document.querySelector('.workspace-back').href='../?demo=1&network=xlayer#home';document.querySelector('.workspace-back').textContent=t('← 返回演示首页','← Back to demo home','← 데모 홈으로');document.querySelector('.site-header .brand').href='../?demo=1&network=xlayer#home';document.querySelector('.site-header .brand b').textContent='TapeFlow X';
  for(const link of document.querySelectorAll('.workspace-back,.site-header .brand')){
    link.onclick=e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();location.replace(link.href)}};
  }
  for(const id of ['open-tapesend','manage-chat-gas','register-arbiter','connect-demo','demo-wallet'])$(id).hidden=true;$('new-order').textContent=t('新建','New','새 주문');$('new-order').onclick=createDialog;$('escrow-orders-shortcut').textContent=t('我的演示订单','My demo orders','내 데모 주문');$('escrow-orders-shortcut').onclick=()=>$('escrow-orders-panel').scrollIntoView({behavior:'smooth',block:'start'});document.querySelector('#escrow-disclosures')?.remove();render();
}
function render(){
  renderDemoWallet(store,{escrow:true});$('orders').replaceChildren();
  for(const o of store.state.mockEscrowOrders){const b=document.createElement('button');b.type='button';b.className='demo-order-item'+(selected===o.id?' active':'');b.dataset.demoOrder=o.id;b.innerHTML=`<b>${h(seed(o,o.title))}</b><small>${name(o)}</small><small>${o.amount} ${o.token} · ${o.id}</small>`;b.onclick=()=>{selected=o.id;render()};$('orders').append(b)}
  const o=store.state.mockEscrowOrders.find(o=>o.id===selected)||store.state.mockEscrowOrders[0];selected=o.id;
  const previous=$('message'),draft=previous?.dataset.order===o.id?previous.value:'';
  const main=document.querySelector('.layout>main');main.innerHTML=`<div class="demo-intro"><span class="demo-kicker">TAPEFLOW X · ESCROW SANDBOX</span><h1>${h(seed(o,o.title))}</h1><p>${t('从协商规则、模拟锁款到验收放款。账户与交易均为本地样例，不会连接真实钱包。','From agreement and simulated funding to review and release. Accounts and transactions are local samples, with no real wallet connection.','규칙 협의부터 모의 예치, 검수, 지급까지 체험하세요. 계정과 거래는 로컬 예제이며 실제 지갑에 연결되지 않습니다.')}</p><span class="demo-chip">${name(o)}</span></div><div class="demo-grid"><section class="demo-card"><h2>${t('协商沟通','Order conversation','주문 협의')}</h2><div id="demo-messages"></div><form id="demo-message-form"><label>${t('发送演示消息','Send a demo message','데모 메시지 보내기')}<textarea id="message" maxlength="4000" rows="3" placeholder="${t('讨论交付或验收要求…','Discuss delivery or acceptance…','납품 및 검수 조건을 논의하세요…')}" required></textarea></label><button id="send-message" class="demo-primary" type="submit">${t('模拟发送并记录','Simulate sending','모의 전송 및 기록')}</button></form><p class="demo-status">${t('仅本标签页的模拟记录，不是实际 TapeSend 或 TapeRelay 存证。','Local sample records, not actual TapeSend or TapeRelay evidence.','이 탭의 모의 기록이며 실제 TapeSend 또는 TapeRelay 증빙으로 사용할 수 없습니다.')}</p></section><section class="demo-card"><h2>${t('当前规则与资金','Rules and funding','현재 규칙 및 자금')}</h2><div class="demo-summary"><div><span>${t('订单类型','Type','주문 유형')}</span><b>${o.kind==='double'?t('双压担保','Double escrow','쌍방 예치'):t('单压担保','Single escrow','단일 예치')}</b></div><div><span>${t('买家锁款','Buyer funding','구매자 예치금')}</span><b>${o.amount} ${o.token}</b></div><div><span>${t('卖家押金','Seller deposit','판매자 보증금')}</span><b>${o.sellerDeposit} ${o.token}</b></div><code>${o.id}</code></div><p>${h(seed(o,o.rules))}</p><div class="demo-actions" id="demo-escrow-actions"></div><p id="demo-escrow-status" class="demo-status" role="status"></p>${o.evidence?`<span class="demo-chip">${h(localize(o.evidence))}</span>`:''}${o.txHash?`<p class="demo-code">${h(o.txHash)}</p>`:''}<h2 style="margin-top:24px">${t('操作时间线','Activity timeline','활동 내역')}</h2><div class="demo-timeline">${o.events.map(e=>`<div>${h(localize(e.label))}<small>${new Date(e.time).toLocaleString(document.documentElement.lang)}</small></div>`).join('')}</div></section></div>`;
  $('message').dataset.order=o.id;$('message').value=draft;
  for(const m of o.messages){const e=document.createElement('div');e.className='demo-message';const who=document.createElement('small');who.textContent=localize(m.author)+' · '+new Date(m.time).toLocaleTimeString(document.documentElement.lang);const body=document.createElement('span');body.textContent=/^DEMO-MSG-[12]$/.test(m.id)?localize(m.body):m.body;e.append(who,body);$('demo-messages').append(e)}
  $('demo-message-form').onsubmit=async e=>{e.preventDefault();const body=$('message').value;const result=await simulation('demo-escrow-status',t('模拟发送消息','Simulate message','메시지 전송 시뮬레이션'),[[t('订单','Order','주문'),o.id]],()=>store.escrowAction(o.id,'message',body));if(result&&$('message').dataset.order===o.id)$('message').value=''};
  const actions={draft:[['confirm','双方确认规则','Both approve rules','양측 규칙 승인']],agreed:[['fund','模拟双方锁款','Simulate both funding','양측 예치 시뮬레이션']],funded:[['deliver','模拟卖家交付','Simulate delivery','판매자 납품 시뮬레이션']],delivered:[['release','验收完成，模拟放款','Accept and simulate release','검수 및 지급 시뮬레이션'],['dispute','模拟发起争议','Simulate dispute','분쟁 신청 시뮬레이션']],disputed:o.evidenceGranted?[['refund','模拟仲裁退款','Simulate arbitration refund','중재 환불 시뮬레이션']]:[['grant','模拟授权仲裁证据','Simulate evidence authorization','증빙 열람 권한 부여 시뮬레이션']],completed:[],refunded:[]};
  for(const [action,zh,en,ko]of actions[o.status]||[]){const b=document.createElement('button');b.type='button';b.className=action==='dispute'?'demo-danger':'demo-primary';b.dataset.demoEscrowAction=action;b.textContent=t(zh,en,ko);b.onclick=()=>simulation('demo-escrow-status',t(zh,en,ko),[[t('订单','Order','주문'),o.id],[t('金额','Amount','금액'),o.amount+' '+o.token]],()=>store.escrowAction(o.id,action));$('demo-escrow-actions').append(b)}
}
function createDialog(){
  let dialog=$('demo-create-order');if(!dialog){dialog=document.createElement('dialog');dialog.id='demo-create-order';dialog.className='demo-confirm-dialog';document.body.append(dialog)}
  dialog.innerHTML=`<div class="demo-card" style="padding:0;border:0;box-shadow:none"><h2>${t('创建演示担保','Create a demo escrow','데모 에스크로 만들기')}</h2><form id="demo-create-form"><label>${t('订单标题','Order title','주문 제목')}<input id="demo-order-title" value="${t('设计交付演示','Design delivery demo','디자인 납품 데모')}" required></label><label>${t('担保类型','Escrow type','에스크로 유형')}<select id="demo-order-kind"><option value="double">${t('双压担保','Double escrow','쌍방 예치')}</option><option value="single">${t('单压担保','Single escrow','단일 예치')}</option></select></label><label>${t('币种','Token','토큰')}<select id="demo-order-token"><option>OKB</option><option>USDT</option></select></label><label>${t('金额','Amount','금액')}<input id="demo-order-amount" value="0.10" inputmode="decimal" required></label><label>${t('卖家地址','Seller address','판매자 주소')}<input id="demo-order-seller" value="${DEMO_RECIPIENTS[0]}" required></label><label>${t('交付和验收规则','Delivery and acceptance','납품 및 검수 규칙')}<textarea id="demo-order-rules" rows="2">${t('交付设计源文件，买家验收后放款。','Deliver editable design files; release after acceptance.','디자인 원본 파일을 납품하고 구매자의 검수가 끝나면 대금을 지급합니다.')}</textarea></label><div class="demo-actions"><button type="submit" class="demo-primary">${t('模拟创建订单','Simulate order creation','모의 주문 생성')}</button><button id="demo-create-close" type="button" class="demo-secondary">${t('取消','Cancel','취소')}</button></div></form><p id="demo-create-status" class="demo-status"></p></div>`;
  $('demo-create-close').onclick=()=>dialog.close();$('demo-create-form').onsubmit=async e=>{e.preventDefault();const payload={title:$('demo-order-title').value,token:$('demo-order-token').value,value:$('demo-order-amount').value,seller:$('demo-order-seller').value,kind:$('demo-order-kind').value,rules:$('demo-order-rules').value};const r=await simulation('demo-create-status',t('模拟创建担保','Simulate escrow creation','에스크로 생성 시뮬레이션'),[[t('金额','Amount','금액'),payload.value+' '+payload.token]],()=>store.createEscrow(payload));if(r){selected=r.order.id;dialog.close();render()}};dialog.showModal();
}
window.TapeFlowSandbox=Object.freeze({getState:()=>structuredClone(store.state),subscribe:fn=>store.subscribe(fn)});window.TapeFlowLocalRoomReady=true;onLanguage(build);store.subscribe(render);build();
