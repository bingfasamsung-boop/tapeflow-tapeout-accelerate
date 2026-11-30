// Reuses the existing per-chain lock and Gas ledger, never another service's
// private-key file or principal authority. Original transaction bytes survive
// process failure; only the three permissionless settlement selectors exist.
import fs from 'node:fs/promises';import path from 'node:path';import {spawn} from 'node:child_process';
import {SettlementExecutor} from './settlement-executor.mjs';
const check=(value,message)=>{if(!value)throw Error(message)},same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
export async function atomicJson(file,value,{mode=0o600}={}){const tmp=file+'.'+process.pid+'.tmp',h=await fs.open(tmp,'w',mode);try{await h.chmod(mode);await h.writeFile(JSON.stringify(value));await h.sync()}finally{await h.close()}await fs.rename(tmp,file);if(process.platform!=='win32'){const dir=await fs.open(path.dirname(file),'r');try{await dir.sync()}finally{await dir.close()}}}
export class SettlementStore{
  constructor(file){this.file=file;this.data={};this.queue=Promise.resolve()}
  async open(){try{this.data=JSON.parse(await fs.readFile(this.file,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}return this}
  mutate(fn){const task=this.queue.then(async()=>{const next=structuredClone(this.data),result=fn(next);await atomicJson(this.file,next);this.data=next;return result});this.queue=task.catch(()=>{});return task}
}
export async function withSettlementLock(file,task){
  check(file,'Shared transaction lock is required');const holder=spawn('/usr/bin/flock',['-x','-w','180',file,'/bin/sh','-c',"printf 'LOCKED\\n'; IFS= read -r _"],{stdio:['pipe','pipe','pipe']});holder.stdin.on('error',()=>{});
  try{await new Promise((resolve,reject)=>{let text='',done=false;const fail=()=>{if(!done){done=true;reject(Error('Shared transaction lock unavailable'))}};holder.once('error',fail);holder.once('exit',fail);holder.stdout.on('data',b=>{text+=b;if(!done&&text.includes('LOCKED\n')){done=true;resolve()}})});check(holder.exitCode===null,'Shared transaction lock lost');return await task()}finally{if(holder.exitCode===null){const closed=new Promise(r=>holder.once('close',r));holder.stdin.end('\n');await closed}}
}
export class SharedSettlementSender{
  constructor(E,{wallet,primary,witness,store,contracts,chainId,lockFile,ledgerFile,claimFiles=[],minBalanceWei,dailyGasBudgetWei,maxGasPrice,sendRaw,lock=withSettlementLock,now=Date.now,expectedSigner='0xb4e65c8c767186c456401f7079b4a894324dec76'}){
    check(E.isAddress(wallet.address)&&same(wallet.address,expectedSigner),'Unexpected production Gas signer');
    check(lockFile&&ledgerFile&&BigInt(minBalanceWei)>0n,'Shared Gas safety configuration missing');
    Object.assign(this,{E,wallet,primary,witness,store,chainId,lockFile,ledgerFile,claimFiles,minBalanceWei:BigInt(minBalanceWei),dailyGasBudgetWei:BigInt(dailyGasBudgetWei),sendRaw,lock,now});this.locked=false;
    const signer={getAddress:async()=>wallet.address,signTransaction:async proposal=>{
      check(this.locked,'No signing without cross-process transaction lock');await this.checkClaims();let ledger=await this.ledger();check(!ledger.pending,'Previous shared Gas transaction unresolved');
      const cost=proposal.gasLimit*proposal.gasPrice,day=Math.floor(now()/86400000);if(ledger.day!==day){ledger.day=day;ledger.reserved='0'}
      check(BigInt(ledger.reserved)+cost<=this.dailyGasBudgetWei,'Shared daily Gas budget exhausted');
      check((await Promise.all([primary,witness].map(p=>p.getBalance(wallet.address)))).every(v=>v>=this.minBalanceWei+cost),'Existing Gas reserve must be retained');
      // Null-hash intent freezes the older senders if we crash before the raw
      // signed job is durable. Our own recovery never invents a new nonce.
      ledger.reserved=String(BigInt(ledger.reserved)+cost);ledger.pending={source:'escrow-keeper',phase:'signing',chainId,nonce:proposal.nonce,job:'escrow:'+proposal.to+':'+proposal.data,startedAt:now(),reserved:String(cost),hash:null};await atomicJson(ledgerFile,ledger);
      try{return await wallet.signTransaction(proposal)}catch(e){ledger=await this.ledger();check(ledger.pending?.source==='escrow-keeper'&&ledger.pending.phase==='signing'&&ledger.pending.nonce===proposal.nonce,'Signing intent changed');ledger.lastAborted=ledger.pending;ledger.pending=null;await atomicJson(ledgerFile,ledger);throw Error('Local signing failed; no broadcast occurred')}
    }};
    this.executor=new SettlementExecutor(E,{chainId,primary,witness,signer,store,contracts,dailyGasBudgetWei,maxGasPrice,enabled:true,now,broadcast:async raw=>{
      check(this.locked,'No broadcast outside shared transaction lock');const tx=E.Transaction.from(raw);this.executor.decode(tx);check(same(tx.from,wallet.address)&&Number(tx.chainId)===chainId,'Unexpected signed sender/chain');
      const job=this.executor.rows().find(j=>j.hash===tx.hash&&j.rawTransaction===raw);check(job,'Original signed job must be durable before broadcast');
      const ledger=await this.ledger();check(ledger.pending?.source==='escrow-keeper'&&ledger.pending.nonce===tx.nonce&&(!ledger.pending.hash||same(ledger.pending.hash,tx.hash)),'Shared ledger does not own this exact nonce/hash');
      ledger.pending={...ledger.pending,phase:'broadcast',hash:tx.hash,intentId:job.id};await atomicJson(ledgerFile,ledger);return sendRaw(raw);
    }});
  }
  async ledger(){let value;try{value=JSON.parse(await fs.readFile(this.ledgerFile,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e;value={day:0,reserved:'0',pending:null}}check(Number.isInteger(value.day)&&/^\d+$/.test(String(value.reserved)),'Invalid shared Gas ledger');return value}
  async confirmed(hash){const receipts=await Promise.all([this.primary,this.witness].map(async p=>{const r=await p.getTransactionReceipt(hash);if(!r||(await p.getBlockNumber())-r.blockNumber+1<3)return null;check(same((await p.getBlock(r.blockNumber))?.hash,r.blockHash),'Shared transaction receipt reorg');return r}));this.executor.readers();const [a,b]=receipts;if(!a||!b)return false;check(same(a.blockHash,b.blockHash)&&a.status===b.status&&a.blockNumber===b.blockNumber,'Shared transaction receipt disagreement');return true}
  async checkClaims(){for(const file of this.claimFiles){let state;try{state=JSON.parse(await fs.readFile(file,'utf8'))}catch(e){if(e.code==='ENOENT')continue;throw e}if(!state.pending)continue;check(state.pending.hash,'Packet sender has unknown broadcast; manual reconciliation required');check(await this.confirmed(state.pending.hash),'Packet transaction awaiting canonical confirmations')}}
  async reconcile(){
    await this.checkClaims();const ledger=await this.ledger(),p=ledger.pending;if(!p)return;
    if(p.source==='escrow-keeper'&&!p.hash){const job=this.executor.rows().find(j=>j.nonce===p.nonce&&!['confirmed','failed'].includes(j.status));if(job){p.hash=job.hash;p.intentId=job.id;p.phase='broadcast';await atomicJson(this.ledgerFile,ledger)}else{
      // The only broadcast path requires a durable raw job. A pre-signing
      // crash without one cannot have broadcast; keep its budget reservation.
      check(p.phase==='signing','Unknown settlement journal state');ledger.lastAborted=p;ledger.pending=null;await atomicJson(this.ledgerFile,ledger);return;
    }}
    check(p.hash,'Existing shared sender has unknown broadcast; manual reconciliation required');
    if(await this.confirmed(p.hash)){if(p.source==='escrow-keeper'&&p.intentId)await this.executor.sync(p.intentId);ledger.lastCompleted=p;ledger.pending=null;await atomicJson(this.ledgerFile,ledger);return}
    check(p.source==='escrow-keeper'&&this.store.data.settlementJobs?.[p.intentId]?.hash===p.hash,'Another shared Gas transaction is pending');
  }
  async run(task){return this.lock(this.lockFile,async()=>{check(!this.locked,'Concurrent worker call');this.locked=true;try{await this.reconcile();return await task()}finally{this.locked=false}})}
  async submit(transaction){return this.run(async()=>{const ledger=await this.ledger();check(!ledger.pending,'Original settlement still pending');return this.executor.submit(transaction)})}
  async recover(){return this.run(async()=>{for(const job of this.executor.rows().filter(j=>!['confirmed','failed'].includes(j.status))){const current=await this.executor.sync(job.id);if(['confirmed','failed'].includes(current.status))continue;if(current.resumes<3&&this.now()-current.createdAt>=30000)await this.executor.resume(job.id)}await this.reconcile();return !(await this.ledger()).pending})}
}
