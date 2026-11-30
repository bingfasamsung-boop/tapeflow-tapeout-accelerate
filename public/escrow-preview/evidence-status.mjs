export function evidenceTargets(order,defaultArbiter) {
  const state=order.chainState;
  return [...new Set([state.arbiter,...(state.intervened?[defaultArbiter]:[])].map(a=>a.toLowerCase()))];
}
export function evidenceState(order,recipient) {
  const address=recipient.toLowerCase();
  if(!order.chainState?.evidenceAuthorized?.[address])return 'needs-authorization';
  return order.evidenceStored?.[address]?'ready':'syncing';
}
export function evidenceGrantState(order,defaultArbiter,pending) {
  const states=evidenceTargets(order,defaultArbiter).map(a=>evidenceState(order,a));
  if(states.every(s=>s==='ready'))return 'ready';
  if(states.every(s=>s!=='needs-authorization'))return 'syncing';
  if(pending?.kind==='grant')return 'confirming';
  return 'needs-authorization';
}
export async function readEvidenceReceipt(pending,provider,confirmations) {
  if(pending?.kind!=='grant')return null;
  const receipt=await provider.getTransactionReceipt(pending.hash);
  if(!receipt||await receipt.confirmations()<confirmations)return 'pending';
  return receipt.status===0?'failed':'confirmed';
}
