import crypto from 'node:crypto';

// Called only after the server validates an order operation. Stable IDs suppress retries.
export function recordOrderEvent(order,type,actor,details={},id=crypto.randomUUID(),time=Date.now()) {
  order.events??=[];
  if(order.events.some(event=>event.id===id))return;
  order.events.push({...details,id,type,actor,time,source:'order'});
}

export function mergeOperationEvents(order,batch) {
  if(!batch)return;
  order.events??=[];
  const seen=new Set(order.events.map(event=>event.id));
  for(const event of batch.events)if(!seen.has(event.id)) {
    order.events.push(event);
    seen.add(event.id);
  }
  order.operationEventBlock=Math.max(order.operationEventBlock??-1,batch.throughBlock);
}
