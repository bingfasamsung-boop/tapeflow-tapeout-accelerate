import {supplementPeriod,canonicalSupplement,supplementProposal,supplementDecision} from './protocol.mjs';

export function initSupplements({s,E,$,api,encrypt,decrypt,signTyped,node,handle,toast,confirmation,render}){
  const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase(),party=o=>same(s.wallet,o.buyer)||same(s.wallet,o.seller);
  const label=p=>({pending:'待对方确认',accepted:'已同意 · 补充规则生效',rejected:'已拒绝 · 不生效'})[p.status];
  let editing=null;
  const boundary='原规则保持不变，补充内容不能覆盖原规则。补充约定仅作为双方签名的附约，不会自动改变链上金额、截止时间、币种或仲裁人；申请期间原订单照常履行。';
  const panel=node('div');panel.id='supplements';panel.hidden=true;$('rules').after(panel);
  function verifyProposal(o,p){
    if(p.version!==o.version||p.rulesHash!==o.rulesHash||p.fundingDigest!==o.funding?.digest||p.cipherHash!==E.keccak256(p.cipher)||![o.buyer,o.seller].some(w=>same(w,p.proposer)))throw new Error('附约与原订单不匹配');
    const typed=supplementProposal(o,p);if(!same(E.verifyTypedData(typed.domain,typed.types,typed.value,p.signature),p.proposer))throw new Error('申请签名不匹配');
  }
  async function read(o,p){
    verifyProposal(o,p);
    const content=await decrypt(o,p.cipher);if(content.schema!==1||typeof content.body!=='string'||!content.body.trim()||content.body.length>4000||E.id(canonicalSupplement(content.body))!==p.contentHash)throw new Error('补充内容摘要不匹配');
    if(!['pending','accepted','rejected'].includes(p.status))throw new Error('附约状态无效');
    if(p.status!=='pending'){
      const r=p.response,expected=same(p.proposer,o.buyer)?o.seller:o.buyer;
      if(!r||!same(r.actor,expected)||r.decision!==(p.status==='accepted'?1:2)||r.time<p.time)throw new Error('对方确认记录无效');
      const decision=supplementDecision(o,p,r.decision,r.actor,r.time);if(!same(E.verifyTypedData(decision.domain,decision.types,decision.value,r.signature),expected))throw new Error('对方确认签名不匹配');
    }
    return content;
  }
  function show(){
    const o=s.order;if(!o||!s.rules||!party(o)||!supplementPeriod(o))throw new Error('当前订单不能申请补充规则');
    if((o.supplements||[]).some(p=>p.status==='pending'))throw new Error('已有申请待对方处理');
    editing={id:o.id,wallet:s.wallet,identity:s.identity,version:o.version,rulesHash:o.rulesHash,fundingDigest:o.funding.digest};
    $('supplement-body').value='';$('supplement-dialog').showModal();$('supplement-body').focus();
  }
  function current(){const o=s.order;if(!editing||o?.id!==editing.id||s.wallet!==editing.wallet||s.identity!==editing.identity||o.version!==editing.version||o.rulesHash!==editing.rulesHash||o.funding?.digest!==editing.fundingDigest)throw new Error('钱包或订单已切换，请重新打开申请');return o}
  async function submit(){
    const o=current(),body=$('supplement-body').value.trim();if(!body||body.length>4000)throw new Error('请填写 1–4000 字的补充约定');
    if(!supplementPeriod(o))throw new Error('订单已离开履约或验收阶段');
    $('supplement-submit').disabled=true;
    try{
      const cipher=await encrypt(o,{schema:1,body}),p={id:crypto.randomUUID(),cipher,cipherHash:E.keccak256(cipher),contentHash:E.id(canonicalSupplement(body)),proposer:s.wallet,time:Date.now()};
      const signature=await signTyped(supplementProposal(o,p));current();
      const updated=await api('/orders/'+o.id+'/supplement',{...p,version:o.version,rulesHash:o.rulesHash,fundingDigest:o.funding.digest,signature});
      current();s.order=updated;editing=null;$('supplement-dialog').close();await render();toast('已申请补充规则，等待对方同意或拒绝；原规则继续执行');
    }finally{$('supplement-submit').disabled=false}
  }
  async function decide(p,decision){
    const o=s.order,identity=s.identity,wallet=s.wallet;let content;
    try{content=await read(o,p)}catch(e){if(decision!==2)throw e;verifyProposal(o,p);content={body:'无法验证或解密此补充内容。本次仅拒绝申请，不确认任何补充条款。'}}
    if(s.order!==o||s.identity!==identity||s.wallet!==wallet)throw new Error('订单已更新，请重新核对');
    if(!party(o)||same(wallet,p.proposer)||!supplementPeriod(o)||p.status!=='pending')throw new Error('当前钱包不能处理这个申请');
    confirmation(decision===1?'同意规则补充？':'拒绝规则补充？',content.body+'\n\n'+boundary+'\n\n'+(decision===1?'同意后，这段内容将作为独立补充规则保存。':'拒绝后，这段内容不会生效；申请和拒绝记录仍保留。')+'\n这是附约签名，不是付款或代币授权。',async()=>{
      if(s.order?.id!==o.id||s.identity!==identity||s.wallet!==wallet)throw new Error('钱包或订单已切换，请重新核对');
      const time=Date.now(),signature=await signTyped(supplementDecision(o,p,decision,wallet,time));
      if(s.order?.id!==o.id||s.identity!==identity||s.wallet!==wallet)throw new Error('钱包或订单已切换');
      const updated=await api('/orders/'+o.id+'/supplement-decision',{id:p.id,version:o.version,rulesHash:o.rulesHash,fundingDigest:o.funding.digest,decision,time,signature});
      if(s.order?.id!==o.id||s.identity!==identity||s.wallet!==wallet)return;
      s.order=updated;await render();toast(decision===1?'已同意补充规则，原规则仍保持不变':'已拒绝补充规则，原规则继续执行');
    });
  }
  async function renderPanel(o){
    const identity=s.identity,panel=$('supplements'),records=o.supplements||[],pending=records.some(p=>p.status==='pending');
    panel.replaceChildren();panel.hidden=!records.length||!s.rules;
    const active=party(o)&&supplementPeriod(o);
    $('edit-rules').textContent=active?'申请补充规则':'修改规则';
    $('edit-rules').disabled=!s.rules||o.cancelled||(o.frozen&&!active)||(active&&pending);
    if(!records.length||!s.rules)return;
    panel.append(node('h3','补充规则（原规则不变）'),node('p',boundary,'hint'));
    const items=[];
    for(const [index,p] of records.entries()){
      const card=node('section',undefined,'supplement-card '+p.status);card.dataset.supplementId=p.id;
      card.append(node('b','补充申请 '+(index+1)+' · '+label(p)),node('small',(same(p.proposer,o.buyer)?'买家':'卖家')+'申请 · '+new Date(p.time).toLocaleString()));
      try{
        const content=await read(o,p);card.append(node('p',content.body,'supplement-content'),node('small',p.status==='pending'?'申请人签名已验证':'双方签名已验证 · '+new Date(p.response.time).toLocaleString()));
        if(p.status==='pending'){
          if(active&&!same(s.wallet,p.proposer)){
            const buttons=node('div',undefined,'supplement-actions'),reject=node('button','拒绝规则补充','danger'),accept=node('button','同意规则补充','primary');reject.classList.add('reject-supplement');accept.classList.add('accept-supplement');reject.onclick=handle(()=>decide(p,2));accept.onclick=handle(()=>decide(p,1));buttons.append(reject,accept);card.append(buttons);
          }else card.append(node('p',active?'等待对方同意或拒绝，暂未生效。':'当前阶段不能确认补充申请；未同意的内容不生效。','hint'));
        }
      }catch{card.replaceChildren(node('p','补充记录校验失败，不能作为已确认附约。','error'));if(p.status==='pending'&&active&&!same(s.wallet,p.proposer)){try{verifyProposal(o,p);const reject=node('button','拒绝规则补充','danger');reject.classList.add('reject-supplement');reject.onclick=handle(()=>decide(p,2));card.append(reject)}catch{}}}
      items.push(card);
    }
    if(s.order!==o||s.identity!==identity)return;panel.append(...items);
  }
  async function notices(o){const timeline=[];for(const [index,p]of(o.supplements||[]).entries()){try{await read(o,p);timeline.push({kind:'supplement',entry:{time:p.time,text:(same(p.proposer,o.buyer)?'买家':'卖家')+'申请补充规则（申请 '+(index+1)+'），请对方核对后同意或拒绝。原规则不变。'}});if(p.response)timeline.push({kind:'supplement',entry:{time:p.response.time,text:(same(p.response.actor,o.buyer)?'买家':'卖家')+(p.status==='accepted'?'已同意':'已拒绝')+'规则补充（申请 '+(index+1)+'）。'+(p.status==='accepted'?'附约已生效，原规则仍不变。':'补充内容不生效。')}})}catch{timeline.push({kind:'supplement',entry:{time:p.time,text:'补充记录校验失败，请核对原记录；未将其识别为有效附约。'}})}}return timeline}
  async function exportRecords(o){return Promise.all((o.supplements||[]).map(async p=>{let content,verified=true;try{content=await read(o,p)}catch{verified=false}return {...p,content,verified,storage:'signed-encrypted-offchain-appendix',changesOnchainTerms:false}}))}
  $('supplement-form').onsubmit=handle(submit);
  return {show,render:renderPanel,notices,exportRecords};
}
