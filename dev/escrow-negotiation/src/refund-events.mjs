// Only confirmed contract logs produce notices. Atomic IDs make polling/restart idempotent.
export function mergeRefundEvents(order,batch){
  if(!batch)return;
  order.events??=[];
  const seen=new Set(order.events.map(event=>event.id));
  for(const event of batch.events)if(!seen.has(event.id)){order.events.push(event);seen.add(event.id)}
  order.refundEventBlock=Math.max(order.refundEventBlock??-1,batch.throughBlock);
}
