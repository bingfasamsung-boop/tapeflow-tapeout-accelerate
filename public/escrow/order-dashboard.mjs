// Display policy only. Public-chain identities and authorized evidence are not anonymous.
const same=(a,b)=>Boolean(a&&b)&&String(a).toLowerCase()===String(b).toLowerCase();
export function orderViewerRole(o,wallet){
  if(same(wallet,o.buyer))return 'buyer';
  if(same(wallet,o.seller))return 'seller';
  return o.viewerRole==='arbiter'||same(wallet,o.chainState?.arbiter)?'arbiter':null;
}
export function arbitrationCategory(o,wallet){
  if(orderViewerRole(o,wallet)!=='arbiter'||!o.chainState?.disputedAt)return null;
  const status=Number(o.chainState.status);
  return status===5?'arbitration-pending':[3,4,6].includes(status)?'arbitration-completed':null;
}
export function hidesPartyAddresses(o,wallet){
  return orderViewerRole(o,wallet)==='arbiter'&&!same(wallet,o.defaultArbiter||o.funding?.config?.defaultArbiter);
}
