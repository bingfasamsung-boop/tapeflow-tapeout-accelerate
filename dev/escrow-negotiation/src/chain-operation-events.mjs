// Derive notices from confirmed contract logs, including transactions sent outside this UI.
export async function readOperationEvents(chain,order,snapshot,{maxBlocks=500}={}) {
  if(!snapshot?.escrowId||!snapshot.confirmed)return null;
  const config=chain.entry(order.chainId,order),provider=chain.provider(order.chainId);
  const contract=chain.contract(order.chainId,undefined,order);
  let fromBlock=Number.isInteger(order.operationEventBlock)?order.operationEventBlock+1:0;
  if(!Number.isInteger(order.operationEventBlock)&&config.mode==='mainnet') {
    const escrow=await contract.escrows(snapshot.escrowId,{blockTag:snapshot.checkedBlock});
    let low=config.deploymentBlock||0,high=snapshot.checkedBlock;
    while(low<high) {
      const mid=Math.floor((low+high)/2),block=await provider.getBlock(mid);
      if(!block)throw new Error('无法读取订单操作起始区块');
      if(BigInt(block.timestamp)<escrow.createdAt)low=mid+1;else high=mid;
    }
    fromBlock=low;
  }
  const toBlock=Math.min(snapshot.checkedBlock,fromBlock+maxBlocks-1);
  if(fromBlock>toBlock)return {events:[],throughBlock:snapshot.checkedBlock};
  const names=['EscrowStatusChanged','CaseKeyGranted','TapeFlowArbiterRequested','ArbiterChanged','TapeFlowInterventionActivated','EscrowResolved',
    ...(config.supportsDoubleEscrow?['PartyDeposit','CompletionApproved']:[]),
    ...(config.supportsMutualRefund?['RefundDecided']:[]),
    ...(config.supportsMutualSettlement?['SettlementDecided']:[])];
  const topics=names.map(name=>contract.interface.getEvent(name).topicHash);
  const escrowTopic='0x'+BigInt(snapshot.escrowId).toString(16).padStart(64,'0');
  const logs=await provider.getLogs({address:config.contract,fromBlock,toBlock,topics:[topics,escrowTopic]});
  const parsed=logs.filter(log=>!log.removed).sort((a,b)=>a.blockNumber-b.blockNumber||a.index-b.index)
    .map(log=>({log,event:contract.interface.parseLog(log)}));
  const explicitClosures=new Set(parsed.filter(({event})=>['RefundDecided','SettlementDecided'].includes(event.name)&&event.args.accepted).map(({log})=>log.transactionHash));
  const blocks=new Map(),events=[];
  const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
  for(const {log,event}of parsed) {
    const a=event.args;
    let type,actor=a.actor||a.party||a.grantedBy||a.arbiter,details={};
    if(event.name==='EscrowStatusChanged') {
      const status=Number(a.status);
      if(status===1&&!config.supportsDoubleEscrow)type='funds-locked';
      else if(status===2)type='delivery-submitted';
      else if(status===3&&!explicitClosures.has(log.transactionHash))type='order-released';
      else if(status===4&&!explicitClosures.has(log.transactionHash))type='order-refunded';
      else if(status===5)type='dispute-opened';
      details={status,completionMode:Number(order.funding.agreement.completionMode??0)};
    } else if(event.name==='PartyDeposit') {
      type='party-funded';details={amount:a.amount.toString(),bothFunded:a.bothFunded};
    } else if(event.name==='CompletionApproved')type='completion-approved';
    else if(event.name==='CaseKeyGranted') {
      if(!same(a.grantee,order.buyer)&&!same(a.grantee,order.seller)) {
        type='evidence-authorized';details={grantee:a.grantee};
      }
    } else if(event.name==='TapeFlowArbiterRequested') {
      type='arbiter-change-approved';details={buyerApproved:a.payerApproved,sellerApproved:a.payeeApproved};
    } else if(event.name==='ArbiterChanged') {
      type='arbiter-changed';actor=null;details={previousArbiter:a.previousArbiter,newArbiter:a.newArbiter};
    } else if(event.name==='TapeFlowInterventionActivated') {
      type='arbiter-intervention';actor=null;details={appointedArbiter:a.appointedArbiter,tapeFlowArbiter:a.tapeFlowArbiter};
    } else if(event.name==='EscrowResolved') {
      type='order-resolved';details={buyerAmount:a.payerAmount.toString(),sellerAmount:a.payeeAmount.toString(),reasonHash:a.reasonHash};
    }
    if(!type)continue;
    if(!blocks.has(log.blockNumber))blocks.set(log.blockNumber,await provider.getBlock(log.blockNumber));
    const block=blocks.get(log.blockNumber);
    if(!block||block.hash!==log.blockHash)throw new Error('订单操作区块尚未一致确认');
    events.push({...details,id:`operation:${order.chainId}:${config.contract.toLowerCase()}:${log.transactionHash}:${log.index}`,
      type,actor:actor||null,time:Number(block.timestamp)*1000,source:'chain',mode:config.mode,confirmed:true,
      transactionHash:log.transactionHash,blockNumber:log.blockNumber,blockHash:log.blockHash,logIndex:log.index});
  }
  return {events,throughBlock:toBlock};
}
