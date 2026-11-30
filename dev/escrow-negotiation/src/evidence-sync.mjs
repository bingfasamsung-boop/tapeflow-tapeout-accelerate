const same=(a,b)=>Boolean(a&&b)&&String(a).toLowerCase()===String(b).toLowerCase();
const validEnvelope=value=>typeof value==='string'&&/^0x(?:[0-9a-f]{2}){30,192}$/i.test(value);

// Read encrypted envelopes only. This worker has no signer, plaintext or case key.
export async function readConfirmedEvidence(chain,order,snapshot,operationBatch) {
  if(!snapshot?.escrowId||!snapshot.confirmed||!Number.isInteger(snapshot.checkedBlock))return null;
  const config=chain.entry(order.chainId,order);
  if(!same(snapshot.contract,config.contract))throw new Error('证据授权合约不匹配');
  const contract=chain.contract(order.chainId,undefined,order),provider=chain.provider(order.chainId);
  const opts={blockTag:snapshot.checkedBlock},authorized={},envelopes={},pending=[];
  const recipients=[...new Set([snapshot.arbiter,...(snapshot.intervened?[config.defaultArbiter]:[])].map(a=>String(a).toLowerCase()))];
  const block=await provider.getBlock(snapshot.checkedBlock);
  if(!block?.hash)throw new Error('证据授权确认区块不可用');
  for(const recipient of recipients) {
    if(!/^0x[0-9a-f]{40}$/.test(recipient)||same(recipient,order.buyer)||same(recipient,order.seller))throw new Error('证据仲裁地址无效');
    authorized[recipient]=await contract.hasCaseKeyEnvelope(snapshot.escrowId,recipient,opts);
    if(!authorized[recipient]||order.envelopes?.[recipient])continue;
    try {
      let envelope;
      if(snapshot.status===5)envelope=await contract.caseKeyEnvelope(snapshot.escrowId,recipient,{...opts,from:recipient});
      else {
        // A resolved contract no longer exposes this getter. Recover its original
        // grant from a verified, confirmed event, including after a server restart.
        const event=[...(operationBatch?.events||[]),...(order.events||[])].find(e=>e.type==='evidence-authorized'&&e.confirmed&&same(e.grantee,recipient)&&e.blockNumber<=snapshot.checkedBlock);
        if(!event){pending.push(recipient);continue}
        const grantBlock=await provider.getBlock(event.blockNumber);
        if(grantBlock?.hash!==event.blockHash)throw new Error('证据授权事件区块不一致');
        const topic='0x'+BigInt(snapshot.escrowId).toString(16).padStart(64,'0');
        const logs=await provider.getLogs({address:config.contract,fromBlock:event.blockNumber,toBlock:event.blockNumber,topics:[contract.interface.getEvent('CaseKeyGranted').topicHash,topic,'0x'+recipient.slice(2).padStart(64,'0')]});
        const log=logs.find(l=>!l.removed&&same(l.address,config.contract)&&l.blockHash===event.blockHash&&l.transactionHash===event.transactionHash&&l.index===event.logIndex);
        if(!log)throw new Error('证据授权事件不可用');
        const parsed=contract.interface.parseLog(log);
        if(parsed.name!=='CaseKeyGranted'||String(parsed.args.escrowId)!==String(snapshot.escrowId)||!same(parsed.args.grantee,recipient)||![order.buyer,order.seller].some(a=>same(a,parsed.args.grantedBy)))throw new Error('证据授权事件身份不匹配');
        envelope=parsed.args.envelope;
      }
      if(!validEnvelope(envelope))throw new Error('加密授权封套无效');
      envelopes[recipient]=envelope;
    }catch{pending.push(recipient)}
  }
  if((await provider.getBlock(snapshot.checkedBlock))?.hash!==block.hash)throw new Error('证据授权区块发生变化，等待重新确认');
  return {authorized,envelopes,pending,checkedBlock:snapshot.checkedBlock,contract:snapshot.contract,escrowId:String(snapshot.escrowId),fundingDigest:order.funding.digest};
}

export function mergeConfirmedEvidence(order,batch) {
  if(!batch)return;
  if(order.funding?.digest!==batch.fundingDigest||!same(order.funding.config.contract,batch.contract)||String(order.chainState?.escrowId)!==batch.escrowId||order.chainState.checkedBlock!==batch.checkedBlock)return;
  for(const [recipient,envelope]of Object.entries(batch.envelopes)) {
    if(!batch.authorized[recipient]||!validEnvelope(envelope))throw new Error('未确认的证据授权不能保存');
    if(order.envelopes[recipient]&&order.envelopes[recipient]!==envelope)throw new Error('已有证据授权不能被替换');
    order.envelopes[recipient]=envelope;
  }
}

// Reconstruct the queue from durable orders. No browser session or user presence
// is required. Bounded, serial reads avoid flooding public RPCs; errors retry.
export function createEvidenceRecovery({store,syncOrder,intervalMs=30000,batchSize=4,retryMs=30000,now=Date.now}) {
  const failures=new Map();let timer,running=null,stopped=false,cursor=0;
  function eligible(order) {
    if(!order.funding)return false;
    const state=order.chainState;
    if(!state||![3,4,6,8].includes(Number(state.status)))return true;
    return Object.entries(state.evidenceAuthorized||{}).some(([address,granted])=>granted&&!order.envelopes?.[address]);
  }
  function cycle() {
    if(stopped)return Promise.resolve();
    if(running)return running;
    running=(async()=>{
      const orders=Object.values(store.data.orders).filter(eligible);if(!orders.length){cursor=0;return}
      const start=cursor%orders.length,count=Math.min(batchSize,orders.length);cursor=(start+count)%orders.length;
      for(let i=0;i<count&&!stopped;i++) {
        const order=orders[(start+i)%orders.length],failure=failures.get(order.id);
        if(failure?.until>now())continue;
        try{await syncOrder(order);failures.delete(order.id)}catch{
          const attempts=Math.min((failure?.attempts||0)+1,5);
          failures.set(order.id,{attempts,until:now()+Math.min(retryMs*2**(attempts-1),300000)});
        }
      }
    })().finally(()=>{running=null});
    return running;
  }
  return {cycle,start(){if(timer||stopped)return;timer=setInterval(()=>void cycle(),intervalMs);timer.unref();void cycle()},async stop(){stopped=true;clearInterval(timer);await running}};
}
