import fs from 'node:fs/promises';import path from 'node:path';import {createRequire} from 'node:module';import {readRpcProvider} from './read-rpc.mjs';import {SharedSettlementSender,SettlementStore,atomicJson} from './shared-settlement.mjs';
// systemd reads the pre-existing key-only EnvironmentFile. No key output,
// copying, arbitrary HTTP job endpoint, fund recipients or arbiter signatures.
process.on('uncaughtException',()=>{console.error('Settlement worker fatal error; sensitive details suppressed');process.exit(1)});
const require=createRequire(import.meta.url),root=path.resolve(import.meta.dirname,'../../..'),E=require(path.join(root,'contracts/node_modules/ethers')),chainId=Number(process.argv[2]);
if(![56,196].includes(chainId))throw Error('Invalid settlement chain');
const dir='/var/lib/tapeflow-escrow-keeper/'+chainId,config=JSON.parse(await fs.readFile(dir+'/config.json','utf8')),wallet=new E.Wallet(process.env.RELAYER_PRIVATE_KEY||process.env.KEEPER_PRIVATE_KEY||'');
if(wallet.address.toLowerCase()!=='0xb4e65c8c767186c456401f7079b4a894324dec76')throw Error('Wrong settlement Gas signer');
if(config.chainId!==chainId||config.contracts.length!==2||config.rpcUrls.length<2||BigInt(config.dailyGasBudgetWei)>1000000000000000n)throw Error('Invalid bounded settlement configuration');
const primary=readRpcProvider(E,{chainId,urls:config.rpcUrls}),witness=readRpcProvider(E,{chainId,urls:[...config.rpcUrls].reverse(),excludeEndpoint:()=>primary.rpcEndpointId()}),store=await new SettlementStore(dir+'/jobs.json').open();
const artifacts=await Promise.all(['TapeFlowEscrowV3Partial','TapeFlowDoubleEscrowV4'].map(async name=>JSON.parse(await fs.readFile(path.join(root,'contracts/artifacts/src/'+name+'.sol/'+name+'.json'),'utf8'))));
const sender=new SharedSettlementSender(E,{wallet,primary,witness,store,contracts:config.contracts,chainId,lockFile:config.lockFile,ledgerFile:config.ledgerFile,claimFiles:config.claimFiles,minBalanceWei:config.minBalanceWei,dailyGasBudgetWei:config.dailyGasBudgetWei,maxGasPrice:config.maxGasPrice,sendRaw:async raw=>{
  const url=primary.rpcEndpointId(),response=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_sendRawTransaction',params:[raw]}),signal:AbortSignal.timeout(12000)});if(!response.ok)throw Error('Broadcast HTTP error');const body=await response.json();if(body.error||!E.isHexString(body.result,32))throw Error('Broadcast result unknown');return body.result;
}});
let stopping=false,busy=false;const cursors=new Map(),statusFile='/run/tapeflow-escrow-keeper-'+chainId+'/status.json';
async function cycle(){if(busy||stopping)return;busy=true;let scanned=0,eligible=0,submitted=0;try{
  for(const c of config.contracts)await sender.executor.checkedContract(c);if(!await sender.recover())throw Error('Pending shared transaction');
  const now=(await primary.getBlock('latest')).timestamp;
  for(let i=0;i<config.contracts.length;i++){const entry=config.contracts[i],ct=new E.Contract(entry.contract,artifacts[i].abi,primary),limit=await ct.nextEscrowId();let cursor=cursors.get(i)||1n;
    for(let n=0;n<25&&BigInt(n)<limit-1n;n++){if(cursor>=limit)cursor=1n;const id=cursor++,e=await ct.escrows(id);scanned++;let method=Number(e.status)===7&&now>Number(await ct.fundingDeadline(id))?'refundIncompleteFunding':Number(e.status)===1&&now>Number(e.deliveryDeadline)?'refundUndelivered':Number(e.status)===2&&e.reviewPeriod>0n&&now>=Number(e.deliveredAt+e.reviewPeriod)?'finalizeAfterReview':null;
      if(!method)continue;if(i===1){const mode=Number(await ct.completionMode(id));if(mode===2&&['refundUndelivered','finalizeAfterReview'].includes(method)||mode===3&&method==='refundUndelivered')continue}eligible++;
      // A zero review period requires buyer confirmation, never time-based
      // release. Dispute status has no automated money/decision method here.
      const request={to:entry.contract,value:0n,data:ct.interface.encodeFunctionData(method,[id])},job=await sender.submit(request);if(!['confirmed','failed'].includes(job.status)){submitted++;console.log(JSON.stringify({chainId,escrowId:String(id),method,hash:job.hash,status:job.status}));break}
    }cursors.set(i,cursor);if(submitted)break;
  }
  await atomicJson(statusFile,{schema:'tapeflow.settlement-status.v1',chainId,gasWallet:wallet.address,enabled:true,ready:true,checkedAt:Date.now(),scanned,eligible,submitted,pending:sender.executor.rows().filter(j=>!['confirmed','failed'].includes(j.status)).length,confirmed:sender.executor.rows().filter(j=>j.status==='confirmed').length,dailyGasBudgetWei:config.dailyGasBudgetWei,arbitrationAuthority:false},{mode:0o644});
}catch{const readersDistinct=primary.rpcEndpointId()!==witness.rpcEndpointId();await atomicJson(statusFile,{schema:'tapeflow.settlement-status.v1',chainId,gasWallet:wallet.address,enabled:true,ready:false,checkedAt:Date.now(),scanned,eligible,submitted,reason:'节点、共享交易、预算或合约校验尚未通过；未分配新的交易序号',readersDistinct,arbitrationAuthority:false},{mode:0o644});console.warn(JSON.stringify({chainId,ready:false,readersDistinct,privateDetailsSuppressed:true}))}finally{busy=false}}
console.log(JSON.stringify({service:'escrow-expiry-settlement',chainId,gasWallet:wallet.address,exactContracts:config.contracts.map(c=>c.contract),dailyGasBudgetWei:config.dailyGasBudgetWei,onlyPermissionlessSettlement:true}));await cycle();const timer=setInterval(cycle,30000);process.on('SIGTERM',()=>{stopping=true;clearInterval(timer);const end=setInterval(()=>{if(!busy){clearInterval(end);primary.destroy();witness.destroy();process.exit(0)}},250)});
