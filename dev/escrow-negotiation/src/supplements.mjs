import {supplementPeriod,supplementProposal,supplementDecision} from '../public/protocol.mjs';

// Called inside the store transaction, after a fresh chain snapshot. Ciphertext only.
export function applySupplement(o,action,body,w,E){
  const check=(ok,status,message)=>{if(!ok)throw Object.assign(new Error(message),{status})},same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
  check(same(w,o.buyer)||same(w,o.seller),403,'只有买卖双方可以申请或处理补充规则');
  check(supplementPeriod(o),409,'仅资金锁定或交付验收期间可以补充规则；原规则保持不变');
  check(body.version===o.version&&body.rulesHash===o.rulesHash&&body.fundingDigest===o.funding.digest,409,'订单资金或原规则已变化，请重新核对');
  check(Number.isSafeInteger(body.time)&&Math.abs(body.time-Date.now())<300000,400,'补充规则签名已过期，请重新提交');
  const records=o.supplements||[],now=Date.now();
  if(action==='supplement'){
    check(records.length<50,413,'本订单最多保存 50 次补充申请');
    check(!records.some(p=>p.status==='pending'),409,'已有待处理的补充申请，请先由对方同意或拒绝');
    check(typeof body.id==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(body.id)&&!records.some(p=>p.id===body.id),409,'申请编号无效或已使用');
    check(typeof body.cipher==='string'&&/^0x[0-9a-f]+$/i.test(body.cipher)&&body.cipher.length>=62&&body.cipher.length<=60000,400,'补充规则密文无效或过大');
    check(body.cipherHash===E.keccak256(body.cipher)&&/^0x[0-9a-f]{64}$/i.test(body.contentHash),400,'补充规则摘要不匹配');
    const p={id:body.id,version:o.version,rulesHash:o.rulesHash,fundingDigest:o.funding.digest,cipher:body.cipher,cipherHash:body.cipherHash,contentHash:body.contentHash,proposer:w,time:body.time,status:'pending',receivedAt:now};
    const typed=supplementProposal(o,p);check(same(E.verifyTypedData(typed.domain,typed.types,typed.value,body.signature),w),401,'补充规则申请签名不匹配');
    p.signature=body.signature;o.supplements=[...records,p];
  }else{
    const p=records.find(p=>p.id===body.id);check(p&&p.status==='pending',409,'申请已处理或不存在');
    check(!same(w,p.proposer),403,'只能由对方同意或拒绝，申请人不能替对方确认');
    check([1,2].includes(body.decision),400,'请选择同意或拒绝');
    check(body.time>=p.time,400,'确认时间不能早于申请');
    const typed=supplementDecision(o,p,body.decision,w,body.time);check(same(E.verifyTypedData(typed.domain,typed.types,typed.value,body.signature),w),401,'补充规则处理签名不匹配');
    p.status=body.decision===1?'accepted':'rejected';p.response={actor:w,decision:body.decision,time:body.time,signature:body.signature,receivedAt:now};
  }
}
