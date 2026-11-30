import {isRefundNotice,refundNoticeText} from './refund-notices.mjs';

const types=new Set(['order-created','party-bound','invite-renewed','rules-updated','rules-approved','rules-confirmed',
  'funding-authorized','funding-ready','cancel-requested','order-cancelled','funds-locked','party-funded',
  'delivery-submitted','completion-approved','order-released','order-refunded','dispute-opened',
  'evidence-authorized','arbiter-change-approved','arbiter-changed','arbiter-intervention','order-resolved']);
const same=(a,b)=>Boolean(a&&b)&&String(a).toLowerCase()===String(b).toLowerCase();
export const isOperationNotice=event=>types.has(event.type)||isRefundNotice(event);
function amount(value,asset) {
  const decimals=asset?.decimals??0,raw=String(value??'0').padStart(decimals+1,'0');
  const text=decimals?(raw.slice(0,-decimals)+'.'+raw.slice(-decimals)).replace(/\.?0+$/,''):raw;
  return text+' '+(asset?.symbol||'最小单位');
}
export function operationNoticeText(event,wallet,order,asset,rules) {
  if(isRefundNotice(event))return refundNoticeText(event,wallet,order.buyer,order.seller,order.escrowMode==='double',asset);
  const party=same(wallet,order.buyer)||same(wallet,order.seller),role=same(event.actor,order.buyer)?'买家／甲方':same(event.actor,order.seller)?'卖家／乙方':'仲裁人';
  const who=same(event.actor,wallet)?'你':party&&[order.buyer,order.seller].some(a=>same(a,event.actor))?'对方':role;
  switch(event.type) {
    case 'order-created':return who+'已创建'+(order.escrowMode==='double'?'双压':'单压')+'担保订单。'+(event.directBinding?'已指定对方钱包，双方地址已绑定；仍需各自确认规则。':'等待对方通过邀请签名加入。')+'尚未锁款。';
    case 'party-bound':return who+'已签名加入订单，双方钱包已绑定，原邀请链接、二维码和邀请码已失效。加入不代表同意规则，也不扣款。';
    case 'invite-renewed':return who+'已重新生成邀请，旧邀请链接、二维码和邀请码已失效。';
    case 'rules-updated':return who+'对规则进行了修改，'+(!party?'双方需核对后':same(event.actor,wallet)?'请双方核对后':'请核对后')+'重新确认。';
    case 'rules-approved':return who+'已签名确认规则版本 '+event.version+'。双方确认齐备后规则才会固定；此操作不锁款。';
    case 'rules-confirmed':return '双方已确认规则版本 '+event.version+'，该版本已固定。接下来分别同意资金担保，再按约定锁款；当前尚未锁款。';
    case 'funding-authorized':return who+'已同意资金担保。双方同意齐备后才能锁款；这一步不扣款、不表示资金已锁定。';
    case 'funding-ready':return '双方已同意资金担保。'+(order.escrowMode==='double'?'请双方分别锁定约定金额，全部到账后订单才开始履约。':'请买家按已确认规则付款，到账后订单才开始履约。')+'当前尚未锁款。';
    case 'cancel-requested':return who+'已同意取消未付款订单。双方同意齐备后订单才会取消；此操作不涉及退款。';
    case 'order-cancelled':return (event.bilateral?'双方已同意取消':who+'已取消')+'未付款订单，邀请已失效。订单已结束；没有锁款，不发生退款。';
    case 'funds-locked':return '合约已确认买家付款，资金已锁定，订单开始履约。';
    case 'party-funded':return who+'已锁定 '+amount(event.amount,asset)+'。'+(same(event.actor,order.buyer)?'该到账金额含约定服务费及仲裁奖励。':'')+(event.bothFunded?'双方资金均已到账，订单开始履约。':'等待另一方锁款，双方未全部到账前不开始履约。');
    case 'delivery-submitted':return who+'已提交交付，合约已确认。'+(Number(order.funding?.agreement.reviewSeconds)===0?'需买家确认放款，无验收期，不会自动放款。':rules?.escrowMode==='double'&&Number(rules.completionMode)===2?'请在约定验收期内核对交付；自行约定模式不自动分配。':'订单进入验收期，到期无争议按已确认规则自动结算。')+'请按已确认规则核对交付内容。';
    case 'completion-approved':return who+'已确认约定事项完成。资金是否已退回，以后续合约结算提示为准。';
    case 'order-released':return [1,3].includes(Number(event.completionMode))?'合约已确认事项完成，双方剩余本金已各自退回，订单已结束。':'合约已确认放款，卖家已获得剩余交易款'+(order.escrowMode==='double'?'，卖家剩余保证金已退回':'')+'。订单已完成。';
    case 'order-refunded':return '合约已确认退款，实际锁定的资金已按订单约定退回。订单已结束。';
    case 'dispute-opened':return who+'已发起争议，合约已确认，订单进入仲裁流程。资金仍由合约保管，请授权已约定仲裁人查看证据。';
    case 'evidence-authorized':return who+'向仲裁钱包 '+event.grantee+' 发出的证据授权已在链上确认。系统会自动同步解密权限，无需双方再次上线；同步完成后，仲裁人可查看已保存的记录和附件。授权不代表已裁决。';
    case 'arbiter-change-approved':return who+'已同意更换为 TapeFlow 默认仲裁。'+(event.buyerApproved&&event.sellerApproved?'双方同意已齐备，实际更换以合约确认提示为准。':'等待另一方同意，当前仲裁人尚未更换。');
    case 'arbiter-changed':return '双方已同意，合约已确认更换仲裁人：'+event.previousArbiter+' → '+event.newArbiter+'。新仲裁人需要对应证据授权，原规则与资金不变。';
    case 'arbiter-intervention':return '合约已确认按原规则启动 TapeFlow 仲裁介入，介入钱包：'+event.tapeFlowArbiter+'。这不代表已裁决或已划转资金。';
    case 'order-resolved':return '仲裁人已提交裁决，合约已确认结算：买家／甲方收到 '+amount(event.buyerAmount,asset)+'，卖家／乙方收到 '+amount(event.sellerAmount,asset)+'。订单已完成。';
    default:return '';
  }
}
export function operationNoticeHeading(event) {
  if(event.source==='chain')return event.mode==='local'?'系统提醒 · 本机测试链确认':'系统提醒 · 链上确认';
  if(isRefundNotice(event))return '系统提醒 · '+(event.type.startsWith('settlement-')?'协商结束':'资金退回');
  return '系统提醒'+(event.version?' · 规则版本 '+event.version:'');
}
