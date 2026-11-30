export const DEFAULT_REVIEW_DAYS=5;
export const requiresBuyerConfirmation=r=>r.buyerConfirmationRequired===true;
export function validateReviewPolicy(r,config){
  if(Object.hasOwn(r,'buyerConfirmationRequired')&&typeof r.buyerConfirmationRequired!=='boolean')throw new Error('买家确认放款选项无效');
  const manual=requiresBuyerConfirmation(r);
  if(!Number.isInteger(r.reviewDays)||(manual?r.reviewDays!==0:r.reviewDays<1||r.reviewDays>30))throw new Error('验收期须为 1 至 30 天；买家确认模式不设验收期');
  if(manual&&!config?.supportsManualReview)throw new Error('此旧资金合约不支持无验收期，请使用新建订单；已确认订单保持原规则');
}
export function reviewSummary(r){return requiresBuyerConfirmation(r)?'需买家确认放款，无验收期':r.reviewDays+' 天（从提交交付成功后开始）'}
export function reviewExpiryDescription(r){
  if(requiresBuyerConfirmation(r))return '不自动放款；正常结算必须包含买家确认，退款与争议仲裁仍按约定执行';
  if(r.escrowMode==='double'){
    if(Number(r.completionMode)===2)return '不自动分配，按自行约定由双方同意或仲裁结算';
    if([1,3].includes(Number(r.completionMode)))return '验收期满且无争议，自动按约定退回双方本金';
  }
  return '验收期满且无争议，自动放款给卖家';
}
export function reviewWarning(r){
  if(requiresBuyerConfirmation(r))return '已选择买家确认放款：无验收期，不会因等待时间自动放款；退款与争议仲裁仍按约定执行。';
  if(r.escrowMode==='double'&&Number(r.completionMode)===2)return '自行约定模式不会自动放款；需双方同意结算或仲裁处理，验收期仅作核对参考。';
  const result=r.escrowMode==='double'&&[1,3].includes(Number(r.completionMode))?'自动按约定退回双方本金':'自动放款给卖家';
  return '卖家提交交付成功后开始计时；'+r.reviewDays+' 天内未正式发起争议，到期将'+result+'。聊天中的异议不会暂停结算。';
}
