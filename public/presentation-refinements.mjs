// Presentation only: native disclosure labels and a shortcut to the existing order list.
const words={
  'zh-CN':{homeTechnical:'技术与电路信息',homeDetail:'查看电路接入状态',merchantTechnical:'开发者接入',merchantDetail:'SDK 示例与服务端 API',settingsTechnical:'合约与服务配置',settingsDetail:'仅修改当前浏览器的测试覆盖',priceTechnical:'价格源运营',priceDetail:'查看报价与管理员权限'},
  en:{homeTechnical:'Technology & circuits',homeDetail:'View circuit integration status',merchantTechnical:'Developer integration',merchantDetail:'SDK examples and server API',settingsTechnical:'Contracts & services',settingsDetail:'Test overrides for this browser only',priceTechnical:'Price publisher',priceDetail:'Quotes and administrator permissions'},
  ko:{homeTechnical:'기술 및 회로 정보',homeDetail:'회로 연동 상태 보기',merchantTechnical:'개발자 연동',merchantDetail:'SDK 예제 및 서버 API',settingsTechnical:'컨트랙트 및 서비스 설정',settingsDetail:'현재 브라우저에만 적용되는 테스트 설정',priceTechnical:'가격 게시자',priceDetail:'가격 및 관리자 권한 보기'}
};
function localize(){const text=words[document.documentElement.lang]||words['zh-CN'];document.querySelectorAll('[data-presentation-label]').forEach(node=>{const value=text[node.dataset.presentationLabel];if(value&&node.textContent!==value)node.textContent=value})}
new MutationObserver(localize).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});localize();
const circuit=document.querySelector('#home-technical .tape-strip'),disclosure=document.getElementById('home-technical');
if(circuit&&disclosure){const sync=()=>{disclosure.hidden=circuit.hidden||circuit.classList.contains('hidden')};new MutationObserver(sync).observe(circuit,{attributes:true,attributeFilter:['class','hidden']});sync()}
const orders=document.getElementById('escrow-orders-panel'),shortcut=document.getElementById('escrow-orders-shortcut');
if(orders&&shortcut){let timer;shortcut.addEventListener('click',()=>{orders.style.scrollMarginTop=`${Math.ceil(document.querySelector('.site-header')?.getBoundingClientRect().height||0)+18}px`;orders.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});orders.focus({preventScroll:true});orders.classList.add('orders-highlight');clearTimeout(timer);timer=setTimeout(()=>orders.classList.remove('orders-highlight'),1600)})}
