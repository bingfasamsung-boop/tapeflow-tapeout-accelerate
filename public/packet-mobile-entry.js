(() => {
  'use strict';
  const copy={
    'zh-CN':{receive:'领取红包',unified:'四种红包，一个入口',input:'红包码、口令或分享链接',placeholder:'输入红包码或口令',query:'查询',busy:'查询中',types:'普通 · 随机 · 指定 · 口令',send:'发一个红包',choose:'选择类型后填写',back:'返回红包入口',direct:'分享链接、扫码仍直接打开领取',password:'按口令查询',empty:'请输入红包码、口令或分享链接',failed:'查询失败，请稍后重试'},
    en:{receive:'Claim a red packet',unified:'One entry for all four types',input:'Packet code, password or share link',placeholder:'Packet code or password',query:'Check',busy:'Checking',types:'Equal · Lucky · Directed · Password',send:'Send a red packet',choose:'Choose a type to continue',back:'Back to red packets',direct:'Share links and scans still open the claim directly',password:'Use as password',empty:'Enter a packet code, password or share link',failed:'Query failed. Please try again later.'},
    ko:{receive:'홍바오 받기',unified:'네 가지 홍바오, 하나의 조회',input:'홍바오 코드, 암호 또는 공유 링크',placeholder:'홍바오 코드 또는 암호',query:'조회',busy:'조회 중',types:'균등 · 랜덤 · 지정 · 암호',send:'홍바오 보내기',choose:'유형을 선택한 후 입력하세요',back:'홍바오 메뉴로 돌아가기',direct:'공유 링크와 스캔은 바로 수령 화면을 엽니다',password:'암호로 조회',empty:'홍바오 코드, 암호 또는 공유 링크를 입력하세요',failed:'조회에 실패했습니다. 잠시 후 다시 시도하세요.'}
  };
  function create({queryCode,queryPassword,queryLink,onQueryError}){
    const $=id=>document.getElementById(id),page=document.querySelector('[data-page="packet"]'),input=$('packet-unified-query'),button=$('packet-unified-submit'),fallback=$('packet-unified-password-fallback'),media=matchMedia('(max-width:940px)');
    let busy=false,lastQuery=null,statusKind='';
    const words=()=>copy[document.documentElement.lang]||copy['zh-CN'];
    function message(kind){statusKind=kind;$('packet-unified-status').textContent=kind?words()[kind]:'';$('packet-unified-status').classList.toggle('error',!!kind);}
    function likelyCode(value){return /^\d+$/.test(value)||/^TFX[3456]?[-\s]*[0-9a-z]{4}[-\s]*[0-9a-z]{4}[-\s]*[0-9a-z]{2}$/i.test(value);}
    function classify(value){return /^(?:https?:\/\/|#?packet=)/i.test(value)?'link':likelyCode(value)?'code':'password';}
    function render(){const w=words();for(const [id,key] of Object.entries({'packet-mobile-receive-title':'receive','packet-mobile-unified-hint':'unified','packet-mobile-input-label':'input','packet-mobile-query-types':'types','packet-mobile-send-title':'send','packet-mobile-send-hint':'choose','packet-mobile-back':'back','packet-mobile-link-note':'direct','packet-unified-password-fallback':'password'}))$(id).textContent=w[key];input.placeholder=w.placeholder;button.textContent=busy?w.busy:w.query;if(statusKind)message(statusKind);}
    function home(){page.dataset.packetMobileMode='home';page.classList.remove('packet-mobile-has-claim');}
    function showClaim(){page.classList.add('packet-mobile-has-claim');}
    function showCreate(){page.dataset.packetMobileMode='create';if(media.matches)$('packet-form').scrollIntoView({behavior:'smooth',block:'start'});}
    async function query(forceMode){if(busy)return;const value=input.value.trim();if(!value){message('empty');input.focus();return;}
      const mode=forceMode||classify(value);lastQuery={mode,value};busy=true;button.disabled=true;input.disabled=true;fallback.disabled=true;message('');render();showClaim();
      try{if(mode==='link')await queryLink(value);else if(mode==='code')await queryCode(value);else await queryPassword(value);}
      catch{message('failed');onQueryError();}
      finally{busy=false;button.disabled=false;input.disabled=false;fallback.disabled=false;render();}
    }
    button.onclick=()=>query();fallback.onclick=()=>query('password');
    input.addEventListener('input',()=>{fallback.hidden=!likelyCode(input.value.trim());message('');});
    input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();query();}});
    for(const type of page.querySelectorAll('[data-packet-kind]'))type.addEventListener('click',showCreate);
    $('packet-mobile-back').onclick=()=>{home();page.querySelector('.packet-mobile-entry').scrollIntoView({behavior:'smooth',block:'start'});};
    new MutationObserver(render).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});home();render();
    return Object.freeze({showClaim,navigate:route=>{if(route==='packet')home();},editQuery:()=>{if(!media.matches||!lastQuery)return false;input.focus();input.scrollIntoView({behavior:'smooth',block:'center'});return true;},retryQuery:()=>{if(!media.matches||!lastQuery)return false;query(lastQuery.mode);return true;}});
  }
  window.TapeFlowPacketMobile=Object.freeze({create});
})();
