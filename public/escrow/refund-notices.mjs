const types=new Set(['refund-requested','refund-rejected','refund-accepted','refund-withdrawn','partial-refund-requested','partial-refund-rejected','partial-refund-accepted','partial-refund-withdrawn','settlement-requested','settlement-rejected','settlement-accepted','settlement-withdrawn']);
export const isRefundNotice=event=>types.has(event.type);
export function refundNoticeText(event,wallet,buyer,seller,double=false,asset){
  const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase(),mine=same(wallet,event.actor);
  if(event.type.startsWith('settlement-')){
    const decimals=asset?.decimals??0,value=String(event.payment||'0').padStart(decimals+1,'0'),formatted=decimals?(value.slice(0,-decimals)+'.'+value.slice(-decimals)).replace(/\.?0+$/,''):value,amount=formatted+' '+(asset?.symbol||'最小单位'),cancel=Number(event.settlementKind)===1,direction=Number(event.source)===0?'买家／甲方支付卖家／乙方':'卖家／乙方支付买家／甲方',terms=cancel?'退回各自资金并结束订单':event.sellerDefault?'卖家违约赔付 '+amount+' 给买家，买家剩余本金退回，订单结束':'部分付款 '+amount+'（'+direction+'），余款及对方保证金各自退回并结束订单';
    if(event.type==='settlement-requested')return (mine?'你已申请':'对方已申请')+terms+'。等待另一方同意，尚未付款、退款或结束。';
    if(event.type==='settlement-rejected')return (mine?'你已拒绝':'对方已拒绝')+'结束订单申请，资金不变，原订单继续执行。';
    if(event.type==='settlement-withdrawn')return (mine?'你已撤回':'对方已撤回')+'结束订单申请，资金不变，原订单继续执行。';
    return '双方已同意，合约已确认：'+terms+'。'+(cancel?'未用服务费及仲裁奖励一并退回买家／甲方。':'服务费按原约定结算，未用仲裁奖励退回买家／甲方。')+'订单已结束，无需仲裁。';
  }
  if(event.type.startsWith('partial-refund-')){
    const decimals=asset?.decimals??0,value=String(event.amount||'0').padStart(decimals+1,'0'),formatted=decimals?(value.slice(0,-decimals)+'.'+value.slice(-decimals)).replace(/\.?0+$/,''):value,amount=formatted+' '+(asset?.symbol||'最小单位'),source=Number(event.source)===0?'买家／甲方':'卖家／乙方';
    if(event.type==='partial-refund-requested')return (mine?'你已申请部分退回':'对方已申请部分退回')+'：'+amount+'，从'+source+'本金原路退回。等待另一方同意，尚未退款。';
    if(event.type==='partial-refund-rejected')return (mine?'你已拒绝':'对方已拒绝')+'部分退回申请（'+amount+'），不退款，原订单继续执行。';
    if(event.type==='partial-refund-accepted')return '双方已同意部分退回，合约已确认 '+amount+' 原路退回'+source+'。剩余资金继续担保，原规则及期限不变。';
    return (mine?'你已撤回':'对方已撤回')+'部分退回申请（'+amount+'），资金与原订单不变。';
  }
  if(event.type==='refund-requested')return mine?'你已申请资金退回，等待卖家同意。卖家未同意前不会退款。':same(wallet,seller)?'买家申请资金退回，请核对后选择同意或拒绝。':'买家已申请资金退回，等待卖家同意。';
  if(event.type==='refund-rejected')return mine?'你已拒绝资金退回申请，原订单继续执行。':'卖家已拒绝资金退回申请，原订单继续执行。';
  if(event.type==='refund-accepted'&&double)return '卖家已同意资金退回，合约已确认双方本金各自原路退回；买家／甲方服务费和未用仲裁奖励一并退回。订单已完成，无需仲裁。';
  if(event.type==='refund-accepted')return '卖家已同意资金退回，合约已确认退款成功。本金、服务费及未使用仲裁奖励已退回买家，订单已完成，无需仲裁。';
  if(event.type==='refund-withdrawn')return mine?'你已撤回资金退回申请，原订单继续执行。':'买家已撤回资金退回申请，原订单继续执行。';
  return '';
}
