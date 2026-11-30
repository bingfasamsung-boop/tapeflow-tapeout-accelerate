(() => {
  "use strict";
  const words={
    "zh-CN":{title:"你收到一个红包",subtitle:"一份心意，等你开启",loading:"正在查询红包",remaining:"剩余红包总额",claim:"领取红包",sponsored:"免 Gas 领取",password:"输入口令领取",note:"领取前仍需完成钱包授权",gas:"本次 Gas 由你的钱包支付",details:"查看详情",retry:"重新查询",close:"关闭红包",counts:(a,b)=>`已领 ${a} / ${b} 份`,full:"红包已领完",expired:"红包已过期",claimed:"你已领取过",wrong:"仅指定钱包可领",pending:"红包准备中",maintenance:"领取服务维护中",error:"查询失败，请重试"},
    en:{title:"A red packet for you",subtitle:"A little gift, ready to open",loading:"Checking red packet",remaining:"Total remaining",claim:"Claim red packet",sponsored:"Gas-free claim",password:"Enter password to claim",note:"Wallet authorization is still required",gas:"Your wallet pays Gas for this claim",details:"View details",retry:"Check again",close:"Close red packet",counts:(a,b)=>`${a} / ${b} claimed`,full:"Fully claimed",expired:"Red packet expired",claimed:"Already claimed",wrong:"Designated wallet only",pending:"Red packet preparing",maintenance:"Claim service unavailable",error:"Could not load. Try again"},
    ko:{title:"홍바오가 도착했어요",subtitle:"당신을 위한 마음을 열어보세요",loading:"홍바오 조회 중",remaining:"남은 홍바오 총액",claim:"홍바오 받기",sponsored:"Gas 없이 받기",password:"암호 입력 후 받기",note:"수령 전 지갑 승인이 필요합니다",gas:"이번 Gas는 사용자 지갑이 지불합니다",details:"상세 보기",retry:"다시 조회",close:"홍바오 닫기",counts:(a,b)=>`${a} / ${b}개 수령`,full:"모두 수령됨",expired:"홍바오 만료",claimed:"이미 수령함",wrong:"지정 지갑만 수령 가능",pending:"홍바오 준비 중",maintenance:"수령 서비스 점검 중",error:"조회 실패. 다시 시도하세요"}
  };
  const fullWords={
    "zh-CN":{title:"来晚了，红包已领完",subtitle:"这份心意已全部送达",stamp:"已领完"},
    en:{title:"This red packet is fully claimed",subtitle:"Every gift has found its recipient",stamp:"All claimed"},
    ko:{title:"홍바오가 모두 수령되었어요",subtitle:"모든 선물이 수령자에게 전달되었어요",stamp:"수령 완료"}
  };
  const failureWords={
    "zh-CN":{notfound:"口令未找到",error:"查询失败",notfoundNote:"请核对口令；红包已失效时也可能无法查到",errorNote:"暂时无法获取红包信息，请稍后再次查询",stamp:"请重试",retry:"再次查询",editPassword:"修改口令",editCode:"修改红包码"},
    en:{notfound:"Password packet not found",error:"Could not check this red packet",notfoundNote:"Check the password. Inactive packets may not appear in results.",errorNote:"Red packet details are temporarily unavailable. Please try again.",stamp:"Try again",retry:"Check again",editPassword:"Edit password",editCode:"Edit packet code"},
    ko:{notfound:"암호 홍바오를 찾지 못했어요",error:"홍바오 조회에 실패했어요",notfoundNote:"암호를 확인하세요. 유효하지 않은 홍바오는 조회되지 않을 수 있어요.",errorNote:"일시적으로 홍바오 정보를 불러올 수 없어요. 다시 조회해 주세요.",stamp:"다시 시도",retry:"다시 조회",editPassword:"암호 수정",editCode:"홍바오 코드 수정"}
  };
  const passwordErrors={"zh-CN":"口令错误，请重新输入",en:"Incorrect password. Please try again.",ko:"암호가 잘못되었습니다. 다시 입력하세요."};
  const queryErrors={"zh-CN":"查询失败，请稍后重试",en:"Query failed. Please try again later.",ko:"조회에 실패했습니다. 잠시 후 다시 시도하세요."};
  function create({config,onContinue,onRetry,onQueryRetry,onQueryEdit}){
    const $=id=>document.getElementById("packet-welcome-"+id),dialog=$("dialog");
    let key="",state={status:"loading"},previousFocus,queriedResult;
    function render(){
      const w=words[document.documentElement.lang]||words["zh-CN"],ready=state.status==="ready";
      const full=fullWords[document.documentElement.lang]||fullWords["zh-CN"],exhausted=state.status==="full";
      $("title").textContent=exhausted?full.title:w.title;$("subtitle").textContent=exhausted?full.subtitle:w.subtitle;
      if($("full-stamp"))$("full-stamp").textContent=full.stamp;
      $("network").textContent=config.chainId===56?"BSC":"X Layer";
      $("label").textContent=state.remaining?w.remaining:w[state.status]||w.loading;
      $("amount").textContent=state.remaining||"—";
      $("info").textContent=Number.isInteger(state.total)?w.counts(state.claimed,state.total):"";
      $("code").textContent=state.code||"";
      $("action").textContent=ready?(state.password?w.password:state.sponsored?w.sponsored:w.claim):w[state.status]||w.loading;
      $("action").disabled=!ready;$("retry").disabled=state.status==="loading";
      $("note").textContent=state.selfPaid?w.gas:w.note;
      $("details").textContent=w.details;$("retry").textContent=w.retry;$("close").setAttribute("aria-label",w.close);
      if(state.queryMode){
        const f=failureWords[document.documentElement.lang]||failureWords["zh-CN"],missing=state.status==="notfound";
        $("title").textContent=missing?f.notfound:f.error;$("subtitle").textContent=missing?f.notfoundNote:f.errorNote;
        if($("full-stamp"))$("full-stamp").textContent=f.stamp;
        $("action").textContent=f.retry;$("action").disabled=false;$("details").textContent=state.queryMode==="password"?f.editPassword:f.editCode;
      }
      dialog.dataset.state=state.status;
    }
    function close(){if(dialog.open)dialog.close();}
    function open(nextKey,code){
      if(dialog.open)dialog.close();key=nextKey;state={status:"loading",code};previousFocus=document.activeElement;render();
      dialog.showModal();$("close").focus({preventScroll:true});
    }
    function update(nextKey,nextState){
      if(nextState.code&&nextState.status!=="error")queriedResult={key:nextKey,state:{...nextState},at:Date.now()};
      if(nextKey!==key||!dialog.open)return;
      state=nextState.status==="error"?{status:"error",code:state.code}:{...state,...nextState};render();
    }
    function openQueried(nextKey,code){
      const result=queriedResult;
      if(!result||result.key!==nextKey||result.state.code!==code||Date.now()-result.at>5000)return false;
      open(nextKey,code);update(nextKey,result.state);return true;
    }
    function openFailure(mode,notfound=false){open("query-failure:"+mode,"");state={status:notfound?"notfound":"query-error",queryMode:mode};render();}
    function retryQuery(){const mode=state.queryMode;close();onQueryRetry?.(mode);}
    $("close").onclick=close;
    $("details").onclick=()=>{const mode=state.queryMode;close();if(mode){if(onQueryEdit?.(mode))return;const input=document.getElementById(mode==="password"?"claim-password":"packet-id");input?.scrollIntoView({behavior:"smooth",block:"center"});input?.focus();return}onContinue(key,"details");};
    $("action").onclick=()=>{if(state.queryMode){retryQuery();return}if(state.status!=="ready")return;const mode=state.password?"password":"claim";close();onContinue(key,mode);};
    $("retry").onclick=()=>{if(state.status==="loading")return;state={status:"loading",code:state.code};render();onRetry();};
    dialog.addEventListener("click",event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)close();}});
    dialog.addEventListener("close",()=>{if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});});
    new MutationObserver(()=>{if(dialog.open)render();}).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
    return Object.freeze({open,openQueried,openFailure,update,close,passwordError:()=>passwordErrors[document.documentElement.lang]||passwordErrors["zh-CN"],queryError:()=>queryErrors[document.documentElement.lang]||queryErrors["zh-CN"]});
  }
  window.TapeFlowPacketWelcome=Object.freeze({create});
})();
