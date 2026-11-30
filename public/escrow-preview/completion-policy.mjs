export const DEFAULT_DOUBLE_COMPLETION=1;
export const COMPLETION_OPTIONS=[
  [1,'双方资金各自退回'],
  [0,'买家交易款给卖家，退回卖家保证金'],
  [2,'买卖双方自行约定'],
  [3,'卖家违约：卖家保证金给买家，买家保证金退回买家']
];
export function completionLabel(r) {
  return COMPLETION_OPTIONS.find(([mode])=>mode===Number(r.completionMode))?.[1]||'无效的资金去向';
}
export function validateCompletionPolicy(r,config) {
  const mode=Number(r.completionMode);
  if(![0,1,2,3].includes(mode))throw new Error('双压资金去向无效');
  if(mode>=2&&!config?.supportsCompletionPolicies)throw new Error('此旧合约不支持新增资金去向，请使用新建双压订单');
  if(r.completionTerms!==undefined&&(typeof r.completionTerms!=='string'||r.completionTerms.length>2000))throw new Error('资金去向约定最多 2000 字');
  if(mode===2&&!r.completionTerms?.trim())throw new Error('请填写双方自行约定的资金分配、触发条件及处理方式');
}
export function completionDescription(r) {
  switch(Number(r.completionMode)) {
    case 0:return '买家交易款给卖家，卖家保证金退回。';
    case 1:return r.buyerConfirmationRequired===true?'正常完成后双方资金各自退回；需买家确认，无验收期，不会自动结算。':'正常完成后双方资金各自退回；交付后的验收期满且无争议，也按此方式结算。';
    case 2:return '买卖双方自行约定：'+(r.completionTerms||'尚未填写')+'。锁款后按约定提出结算，由对方同意；有争议由仲裁处理。不按默认放款或超时规则自动分配。';
    case 3:return '正常完成后双方资金各自退回。经双方同意或仲裁确认卖家违约后，卖家剩余保证金给买家，买家剩余保证金退回买家。单方声明或交付超时不会自动罚没；应发起赔付申请或争议。';
    default:return '无效的资金去向。';
  }
}
export const isSellerDefaultSettlement=(r,state,request)=>Number(r?.completionMode)===3&&Number(request?.kind)===0&&Number(request?.source)===1&&BigInt(request?.payment||0)>0n&&BigInt(request.payment)===BigInt(state?.sellerDeposit||0);
