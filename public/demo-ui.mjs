import {text,escape} from './mode-ui.mjs';
export const $=id=>document.getElementById(id);
export function status(id,message,kind=''){const e=$(id);if(!e)return;e.className='demo-status '+kind;e.textContent=message;e.setAttribute('role','status')}
export function toast(message){let e=$('demo-toast');if(!e){e=document.createElement('div');e.id='demo-toast';e.className='toast';e.setAttribute('role','status');e.style.zIndex='2000';document.body.append(e)}e.textContent=message;e.hidden=false;e.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>{e.hidden=true;e.classList.remove('show')},3500)}
export async function copy(value){try{await navigator.clipboard.writeText(value);toast(text('已复制演示内容','Demo content copied','데모 내용을 복사했습니다.'))}catch{toast(text('复制失败，请手动选择内容','Copy unavailable; select the text manually','직접 텍스트를 선택해 주세요.'))}}
export function simulation(statusId,title,details,action){
  window.TapeFlowMode.assertDemo();
  let dialog=$('demo-confirm-dialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='demo-confirm-dialog';dialog.className='demo-confirm-dialog';dialog.setAttribute('data-i18n-skip','');document.body.append(dialog)}
  if(dialog.open)return Promise.reject(Error(text('请先完成当前模拟操作','Finish the current simulation first','현재 시뮬레이션을 먼저 완료하세요')));
  dialog.innerHTML=`<span class="demo-kicker">${text("本地模拟","LOCAL SIMULATION","로컬 시뮬레이션")}</span><h2>${escape(title)}</h2><div class="demo-summary">${details.map(([a,b])=>`<div><span>${escape(a)}</span><b>${escape(b)}</b></div>`).join('')}</div><p>${text('仅在本地模拟确认，不会打开真实钱包或消耗 OKB。','Local confirmation only. No real wallet or OKB is used.','로컬 확인입니다. 실제 지갑이나 OKB를 사용하지 않습니다.')}</p><p id="demo-confirm-status" class="demo-status" role="status"></p><div class="demo-actions"><button id="demo-confirm-action" class="demo-primary" type="button">${text('模拟确认','Simulate confirmation','시뮬레이션 확인')}</button><button id="demo-confirm-cancel" class="demo-secondary" type="button">${text('取消','Cancel','취소')}</button></div>`;
  return new Promise((resolve,reject)=>{
    let running=false,done=false;dialog.oncancel=e=>{if(running)e.preventDefault()};dialog.onclose=()=>{if(!done)resolve(null)};$('demo-confirm-cancel').onclick=()=>dialog.close();
    $('demo-confirm-action').onclick=async()=>{if(running)return;running=true;$('demo-confirm-action').disabled=true;$('demo-confirm-cancel').disabled=true;status('demo-confirm-status',text('正在模拟确认…','Simulating confirmation…','확인 시뮬레이션 중…'),'pending demo-loading');status(statusId,text('正在进行本地模拟确认…','Local confirmation in progress…','로컬 확인 진행 중…'),'pending demo-loading');
      try{const result=await action();done=true;dialog.close();status(statusId,text('模拟确认成功 · ','Simulation confirmed · ','시뮬레이션 확인 완료 · ')+result.txHash,'success');resolve(result)}catch(error){status('demo-confirm-status',error.message,'error');status(statusId,error.message,'error');running=false;$('demo-confirm-action').disabled=false;$('demo-confirm-cancel').disabled=false}
    };dialog.showModal();
  });
}
export function renderDemoWallet(store,{escrow=false}={}){
  const state=store.state;window.TapeFlowWalletLoading?.finish(true);if($('wallet-label'))$('wallet-label').textContent='Demo Judge · 1.2.88';if($('wallet-header-balances'))$('wallet-header-balances').hidden=false;if($('wallet-native-balance'))$('wallet-native-balance').textContent=state.mockBalances.OKB+' OKB';if($('wallet-bem-balance'))$('wallet-bem-balance').textContent=state.mockBalances.USDT+' USDT';
  const trigger=$(escrow?'connect-real':'wallet-button');trigger.title=text('虚拟演示账户，不是真实钱包','Virtual demo account, not a real wallet','실제 지갑과 분리된 가상 데모 계정');trigger.onclick=()=>{
    const d=$('wallet-account-dialog');if(!d)return;d.querySelector('h2').textContent=text('虚拟演示账户','Virtual demo account','가상 데모 계정');$('wallet-account-address').textContent=state.address;$('wallet-balance-network').textContent='X Layer · 196 · DEMO';$('wallet-native-full').textContent=state.mockBalances.OKB+' OKB';$('wallet-bem-full').textContent=state.mockBalances.USDT+' USDT';$('wallet-balance-status').textContent=text('余额为本地模拟，不代表主网资产。','Local simulated balances, not mainnet assets.','로컬 시뮬레이션 잔액입니다.');if(!d.open)d.showModal();
  };
  const d=$('wallet-account-dialog');if(d){
    d.setAttribute('data-i18n-skip','');
    const kicker=d.querySelector('.dialog-kicker');if(kicker)kicker.textContent=text('模拟账户','DEMO ACCOUNT','데모 계정');
    trigger.setAttribute('aria-label',text('查看演示账户','View demo account','데모 계정 보기'));
    d.querySelector('.connected-wallet-address :first-child').textContent=text('演示地址','Demo address','데모 주소');
    d.querySelector('.wallet-assets').setAttribute('aria-label',text('演示余额','Demo balances','데모 잔액'));
    d.querySelector('[data-close-dialog],[data-close]').setAttribute('aria-label',text('关闭','Close','닫기'));
    $('refresh-wallet-balances').textContent=text('刷新余额','Refresh balances','잔액 새로고침');
    $('copy-wallet-address').textContent=text('复制演示地址','Copy demo address','데모 주소 복사');
    d.querySelector('.wallet-disconnect + small').textContent=text('退出后清除本标签页的演示数据并返回原页面。','Exit to clear this tab’s demo data and return to your previous page.','종료하면 이 탭의 데모 데이터가 삭제되고 이전 화면으로 돌아갑니다.');
    for(const b of d.querySelectorAll('[data-close-dialog],[data-close]'))b.onclick=()=>d.close();if($('copy-wallet-address'))$('copy-wallet-address').onclick=()=>copy(state.address);const exit=$(escrow?'logout':'disconnect-wallet');if(exit){exit.hidden=false;exit.textContent=text('退出演示模式','Exit Demo Mode','데모 모드 종료');exit.onclick=()=>window.TapeFlowMode.exitDemo()}if($('refresh-wallet-balances'))$('refresh-wallet-balances').onclick=()=>{renderDemoWallet(store,{escrow});$('wallet-native-full').textContent=store.state.mockBalances.OKB+' OKB';$('wallet-bem-full').textContent=store.state.mockBalances.USDT+' USDT'}}
}
