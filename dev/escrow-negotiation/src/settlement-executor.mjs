// Dedicated Gas executor, NOT an escrow/arbiter key. Production signing must
// be injected from a separate service credential, never a customer key.
// This module alone does not enable/fund/start a production keeper.
const check=(ok,message)=>{if(!ok)throw Error(message)};
const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
const copy=v=>JSON.parse(JSON.stringify(v,(_,x)=>typeof x==='bigint'?String(x):x));
export const SETTLEMENT_ABI=['function finalizeAfterReview(uint256)','function refundUndelivered(uint256)','function refundIncompleteFunding(uint256)'];
export class SettlementExecutor {
  constructor(E,{chainId,primary,witness,signer,store,contracts,dailyGasBudgetWei,maxGasPrice,maxGasUnits=500000,enabled=false,broadcast,now=Date.now}){
    check([56,196].includes(chainId)&&primary&&witness&&primary!==witness&&store?.mutate&&typeof signer?.signTransaction==='function','独立结算执行环境未配置');
    check(Array.isArray(contracts)&&contracts.length===2&&contracts.every(c=>E.isAddress(c.contract)&&E.isHexString(c.codeHash,32)&&E.isAddress(c.defaultArbiter)&&E.isAddress(c.feeRecipient))&&new Set(contracts.map(c=>c.contract.toLowerCase())).size===2,'只允许本链已核验的单压／双压担保合约');
    check(BigInt(dailyGasBudgetWei)>0n&&BigInt(maxGasPrice)>0n&&Number.isInteger(maxGasUnits)&&maxGasUnits>=21000&&maxGasUnits<=500000,'必须明确确认每日 Gas 预算及单笔上限');
    Object.assign(this,{E,chainId,primary,witness,signer,store,contracts,dailyGasBudgetWei:BigInt(dailyGasBudgetWei),maxGasPrice:BigInt(maxGasPrice),maxGasUnits,enabled,broadcast,now});this.iface=new E.Interface(SETTLEMENT_ABI);this.busy=false;
  }
  rows(){return Object.values(this.store.data.settlementJobs||{}).filter(x=>x.chainId===this.chainId)}
  readers(){const a=this.primary.rpcEndpointId?.(),b=this.witness.rpcEndpointId?.();check(!a||!b||a!==b,'结算复核只剩一个端点，停止签名')}
  decode(transaction){
    const c=this.contracts.find(c=>same(c.contract,transaction.to));check(c&&BigInt(transaction.value||0)===0n,'结算只能调用两份担保合约，不能转账');
    const parsed=this.iface.parseTransaction({data:transaction.data});check(parsed&&parsed.args[0]>0n&&same(this.iface.encodeFunctionData(parsed.name,[parsed.args[0]]),transaction.data),'仅允许精确到期结算／退款调用');
    return {config:c,method:parsed.name,escrowId:String(parsed.args[0])};
  }
  async checkedContract(config){
    await Promise.all([this.primary,this.witness].map(async p=>{check(Number(BigInt(await p.send('eth_chainId',[])))===this.chainId,'结算节点网络不匹配');check(this.E.keccak256(await p.getCode(config.contract))===config.codeHash,'结算合约代码不匹配')}));this.readers();
  }
  async sync(id){
    const E=this.E,job=this.store.data.settlementJobs?.[id];check(job&&job.chainId===this.chainId,'结算记录不存在');
    const proofs=await Promise.all([this.primary,this.witness].map(async p=>{
      check(Number(BigInt(await p.send('eth_chainId',[])))===this.chainId,'回执节点网络不匹配');
      const [receipt,tx,head]=await Promise.all([p.getTransactionReceipt(job.hash),p.getTransaction(job.hash),p.getBlockNumber()]);
      if(!receipt||!tx||head-receipt.blockNumber+1<3)return null;
      check(same((await p.getBlock(receipt.blockNumber))?.hash,receipt.blockHash),'结算回执区块已变化');
      const raw=E.Transaction.from(job.rawTransaction);check(same(receipt.hash,job.hash)&&same(tx.hash,job.hash)&&same(tx.from,raw.from)&&same(tx.to,raw.to)&&same(tx.data,raw.data)&&tx.value===0n&&tx.nonce===raw.nonce&&Number(tx.chainId)===this.chainId,'结算回执不是原交易');return {receipt,tx};
    }));this.readers();
    if(proofs.some(p=>!p))return this.store.mutate(data=>{const current=data.settlementJobs[id];current.status='pending';delete current.actualGasWei;return copy(current)});
    const [a,b]=proofs;check(same(a.receipt.blockHash,b.receipt.blockHash)&&a.receipt.status===b.receipt.status&&a.receipt.blockNumber===b.receipt.blockNumber&&a.receipt.gasUsed===b.receipt.gasUsed&&a.receipt.gasPrice===b.receipt.gasPrice&&[0,1].includes(a.receipt.status),'结算回执或费用复核不一致');
    const cost=a.receipt.gasUsed*a.receipt.gasPrice;check(cost<=BigInt(job.maxGasWei),'结算实际费用超过确认上限');
    return this.store.mutate(data=>{const current=data.settlementJobs[id];Object.assign(current,{status:a.receipt.status===1?'confirmed':'failed',blockNumber:a.receipt.blockNumber,blockHash:a.receipt.blockHash,actualGasWei:String(cost)});return copy(current)});
  }
  async submit(transaction){
    check(!this.busy,'结算正在处理，不能并发分配序号');this.busy=true;
    try{
      check(this.enabled&&typeof this.broadcast==='function','自动结算尚未启用，未签名或付款');
      const E=this.E,{config,method,escrowId}=this.decode(transaction);await this.checkedContract(config);
      const jobId=E.id('TapeFlow/settlement/'+this.chainId+'/'+config.contract.toLowerCase()+'/'+method+'/'+escrowId),old=this.store.data.settlementJobs?.[jobId];
      if(old)return this.sync(jobId); // No second nonce/signature, including after failure.
      for(const old of this.rows().filter(j=>!['confirmed','failed'].includes(j.status)))await this.sync(old.id);
      check(!this.rows().some(j=>!['confirmed','failed'].includes(j.status)),'原结算交易仍待确认，停止新签名');
      const account=await this.signer.getAddress();check(E.isAddress(account)&&this.contracts.every(c=>!same(account,c.defaultArbiter)&&!same(account,c.feeRecipient)),'执行账户不能是默认仲裁／收款账户');
      const counts=await Promise.all([this.primary,this.witness].flatMap(p=>['latest','pending'].map(tag=>p.getTransactionCount(account,tag))));check(counts.every(n=>n===counts[0]),'执行账户有未知交易，停止分配新序号');
      await Promise.all([this.primary,this.witness].map(async p=>check(await p.getCode(account)==='0x','结算执行账户不是独立普通 Gas 账户')));
      const prices=await Promise.all([this.primary,this.witness].map(p=>p.send('eth_gasPrice',[]))),price=prices.map(BigInt).reduce((a,b)=>a>b?a:b);check(price>0n&&price<=this.maxGasPrice,'当前 Gas 超过确认上限');
      const call={from:account,to:config.contract,value:0n,data:transaction.data};
      const estimates=await Promise.all([this.primary,this.witness].map(async p=>{await p.send('eth_call',[{from:account,to:config.contract,value:'0x0',data:transaction.data},'latest']);return p.estimateGas(call)}));
      const limit=(estimates.reduce((a,b)=>a>b?a:b)*125n+99n)/100n;check(limit>=21000n&&limit<=BigInt(this.maxGasUnits),'结算 Gas 用量超过单笔限制');
      const maxCost=limit*price,day=Math.floor(this.now()/86400000),spent=()=>this.rows().filter(j=>j.day===day).reduce((sum,j)=>sum+BigInt(j.actualGasWei??j.maxGasWei),0n);
      check(spent()+maxCost<=this.dailyGasBudgetWei,'每日结算 Gas 预算已用完');
      const balances=await Promise.all([this.primary,this.witness].map(p=>p.getBalance(account)));check(balances.every(v=>v>=maxCost),'专用结算账户余额不足，等待本人确认 Gas 资助');this.readers();
      const proposal={chainId:this.chainId,type:0,to:config.contract,value:0n,data:transaction.data,nonce:counts[0],gasPrice:price,gasLimit:limit};
      const raw=await this.signer.signTransaction(proposal),tx=E.Transaction.from(raw);
      check(tx.isSigned()&&same(tx.from,account)&&Number(tx.chainId)===this.chainId&&same(tx.to,proposal.to)&&tx.value===0n&&same(tx.data,proposal.data)&&tx.type===0&&tx.nonce===proposal.nonce&&tx.gasPrice===price&&tx.gasLimit===limit,'结算签名不匹配原操作');
      const job={id:jobId,chainId:this.chainId,account,contract:config.contract,method,escrowId,day,rawTransaction:raw,hash:tx.hash,nonce:tx.nonce,maxGasWei:String(maxCost),createdAt:this.now(),status:'prepared',resumes:0};
      await this.store.mutate(data=>{data.settlementJobs??={};check(!data.settlementJobs[jobId]&&spent()+maxCost<=this.dailyGasBudgetWei&&!this.rows().some(j=>!['confirmed','failed'].includes(j.status)),'结算记录或预算已变化');check(Object.keys(data.settlementJobs).length<10000,'结算记录已满，需安全归档');data.settlementJobs[jobId]=copy(job)});
      // Intent and nonce are durable BEFORE sending. Timeout is unknown, not
      // success and not permission to spend again on a newly signed retry.
      try{const hash=await this.broadcast(raw);check(same(typeof hash==='string'?hash:hash.hash,tx.hash),'广播哈希与原交易不一致');await this.store.mutate(data=>{data.settlementJobs[jobId].status='pending'})}catch{await this.store.mutate(data=>{data.settlementJobs[jobId].status='unknown'})}
      return copy(this.store.data.settlementJobs[jobId]);
    }finally{this.busy=false}
  }
  async resume(id){
    check(this.enabled&&typeof this.broadcast==='function'&&!this.busy,'结算尚未启用或正在处理');this.busy=true;
    try{
      const job=await this.sync(id);if(['confirmed','failed'].includes(job.status))return job;
      check(job.resumes<3,'原结算交易恢复达到上限，请人工核对');const {config}=this.decode(this.E.Transaction.from(job.rawTransaction));await this.checkedContract(config);
      await this.store.mutate(data=>{data.settlementJobs[id].resumes++});
      try{const result=await this.broadcast(job.rawTransaction);check(same(typeof result==='string'?result:result.hash,job.hash),'恢复返回哈希不一致')}catch{}return copy(this.store.data.settlementJobs[id]);
    }finally{this.busy=false}
  }
}
