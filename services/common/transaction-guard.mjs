import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';

export async function withFlock(file,task){
  if(!file)return task();
  const holder=spawn('/usr/bin/flock',['-x','-w','180',file,'/bin/sh','-c',"printf 'LOCKED\\n'; IFS= read -r _"],{stdio:['pipe','pipe','pipe']});
  holder.stdin.on('error',()=>{});
  try{
    await new Promise((resolve,reject)=>{let output='',done=false;const fail=e=>{if(!done){done=true;reject(e)}};holder.once('error',fail);holder.once('exit',code=>fail(Error('transaction_lock_unavailable_'+code)));holder.stdout.on('data',chunk=>{output+=chunk;if(!done&&output.includes('LOCKED\n')){done=true;resolve()}})});
    if(holder.exitCode!==null)throw Error('transaction_lock_lost');
    return await task();
  }finally{if(holder.exitCode===null){const closed=new Promise(r=>holder.once('close',r));holder.stdin.end('\n');await closed}}
}
const hex=value=>'0x'+BigInt(value).toString(16);
export async function rpc(url,method,params){
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error('rpc_http_'+response.status);
  const body=await response.json();if(body.error)throw Error('rpc_error_'+body.error.code);return body.result;
}
async function atomic(file,value){await fs.mkdir(path.dirname(file),{recursive:true});const tmp=file+'.'+process.pid+'.tmp',handle=await fs.open(tmp,'w',0o600);try{await handle.writeFile(JSON.stringify(value));await handle.sync()}finally{await handle.close()}await fs.rename(tmp,file)}
export async function guardedTransaction({rpcUrl,address,chainId=56,transaction,send,job='transaction',lockFile=process.env.SHARED_TRANSACTION_LOCK_FILE,ledgerFile=process.env.GAS_LEDGER_FILE,minBalance=BigInt(process.env.MIN_SERVICE_BALANCE_WEI||'1000000000000000'),dailyLimit=BigInt(process.env.DAILY_GAS_LIMIT_WEI||'1000000000000000'),maxGasPrice=BigInt(process.env.MAX_GAS_PRICE_WEI||'3000000000'),allowedTargets=(process.env.ALLOWED_TRANSACTION_TARGETS||'').split(',').filter(Boolean),rpcCall=rpc,clock=Date.now,lock=withFlock}){
  if(!ledgerFile)throw Error('gas_ledger_required');
  if(BigInt(transaction.value||0)!==0n)throw Error('service_cannot_send_native_principal');
  if(!allowedTargets.some(a=>a.toLowerCase()===String(transaction.to).toLowerCase()))throw Error('transaction_target_not_allowed');
  return lock(lockFile,async()=>{
    let state={day:0,reserved:'0',pending:null};try{state=JSON.parse(await fs.readFile(ledgerFile,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
    const call=(method,params)=>rpcCall(rpcUrl,method,params);
    if(Number(BigInt(await call('eth_chainId',[])))!==chainId)throw Error('gas_guard_chain_mismatch');
    if(state.pending){
      if(!state.pending.hash)throw Error('previous_broadcast_uncertain_manual_reconciliation_required');
      const receipt=await call('eth_getTransactionReceipt',[state.pending.hash]);if(!receipt)throw Error('previous_transaction_pending');
      const block=await call('eth_getBlockByNumber',[receipt.blockNumber,false]);if(!block||block.hash.toLowerCase()!==receipt.blockHash.toLowerCase())throw Error('pending_receipt_reorg');
      state.lastCompleted=state.pending;state.pending=null;await atomic(ledgerFile,state);
    }
    const day=Math.floor(clock()/86400000);if(state.day!==day){state.day=day;state.reserved='0'}
    const from=address,tx={from,to:transaction.to,data:transaction.data,value:'0x0'};
    const price=BigInt(await call('eth_gasPrice',[]));if(price<=0n||price>maxGasPrice)throw Error('gas_price_above_limit');
    const gas=BigInt(await call('eth_estimateGas',[tx]))*125n/100n;if(gas>1000000n)throw Error('gas_estimate_above_service_limit');
    const cost=gas*price,balance=BigInt(await call('eth_getBalance',[address,'latest']));
    if(balance<minBalance+cost)throw Error('service_gas_reserve_insufficient');
    if(BigInt(state.reserved)+cost>dailyLimit)throw Error('daily_service_gas_limit_reached');
    const nonce=Number(BigInt(await call('eth_getTransactionCount',[address,'pending'])));
    state.reserved=(BigInt(state.reserved)+cost).toString();state.pending={nonce,job,startedAt:clock(),reserved:cost.toString(),hash:null};await atomic(ledgerFile,state);
    // Save the pending intent before signing. Ambiguous RPC outcomes remain
    // locked across process restarts; no blind resend or fee replacement.
    const sent=await send({nonce,gasLimit:gas,gasPrice:price});
    const hash=typeof sent==='string'?sent:sent.hash;if(!/^0x[0-9a-f]{64}$/i.test(hash||''))throw Error('broadcast_hash_missing');
    state.pending.hash=hash;await atomic(ledgerFile,state);
    const deadline=clock()+120000;
    while(clock()<deadline){
      const receipt=await call('eth_getTransactionReceipt',[hash]);
      if(receipt){const block=await call('eth_getBlockByNumber',[receipt.blockNumber,false]);if(!block||block.hash.toLowerCase()!==receipt.blockHash.toLowerCase())throw Error('transaction_receipt_reorg');state.lastCompleted=state.pending;state.pending=null;await atomic(ledgerFile,state);if(BigInt(receipt.status)!==1n)throw Error('service_transaction_reverted');return{hash,receipt}}
      await new Promise(r=>setTimeout(r,1500));
    }
    throw Error('transaction_confirmation_timeout_pending_saved');
  });
}
