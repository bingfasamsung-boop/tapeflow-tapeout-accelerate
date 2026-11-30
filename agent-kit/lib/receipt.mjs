import {ethers as E} from 'ethers';
import {createChainReader} from './firewall-chain.mjs';
import {CONTRACTS,CODE_HASHES,ZERO,same,units} from './firewall-core.mjs';
import {hubInterface} from './client.mjs';
const policyEvents=new E.Interface(['event CircuitDecision(address indexed payer,address indexed token,uint8 flags,bool allowed)']);
const tokenEvents=new E.Interface(['event Transfer(address indexed from,address indexed to,uint256 value)']);
const requireThat=(ok,msg)=>{if(!ok)throw Error(msg)};
export async function verifyReceipt(config,challenge,txHash,{rpc=createChainReader(E,config).rpc}={}){
  requireThat(!config.demo,'Live verifier refuses demo configuration');requireThat(/^0x[0-9a-f]{64}$/i.test(txHash||''),'Not a real transaction hash');
  requireThat(BigInt(await rpc('eth_chainId'))===196n,'Wrong chain');
  const [tx,r,head]=await Promise.all([rpc('eth_getTransactionByHash',[txHash]),rpc('eth_getTransactionReceipt',[txHash]),rpc('eth_blockNumber')]);
  requireThat(tx&&r,'Receipt not yet mined');requireThat(BigInt(r.status)===1n,'Transaction reverted');requireThat(same(tx.hash,txHash)&&same(r.transactionHash,txHash),'Hash mismatch');requireThat(BigInt(tx.chainId)===196n,'Transaction chain mismatch');requireThat(same(tx.to,CONTRACTS.hub)&&same(r.to,CONTRACTS.hub),'Payment bypassed the pinned Hub');requireThat(same(tx.from,config.payer)&&same(r.from,config.payer),'Wrong payer');requireThat(tx.blockHash===r.blockHash&&tx.blockNumber===r.blockNumber,'Receipt mismatch');
  requireThat(BigInt(head)-BigInt(r.blockNumber)+1n>=BigInt(config.confirmations),'Waiting for confirmations');
  const block=await rpc('eth_getBlockByNumber',[r.blockNumber,false]);requireThat(block?.hash===r.blockHash,'Receipt is not canonical');const paidAt=Number(BigInt(block.timestamp));requireThat(paidAt>=challenge.issuedAt-5&&paidAt<=challenge.expiresAt,'Payment is outside challenge lifetime');
  const code=await Promise.all(['hub','policy'].map(async key=>E.keccak256(await rpc('eth_getCode',[CONTRACTS[key],r.blockNumber]))===CODE_HASHES[key]));requireThat(code.every(Boolean),'Pinned contract code changed');
  const parsed=hubInterface.parseTransaction({data:tx.input,value:BigInt(tx.value)}),native=same(config.token,ZERO),amount=units(challenge.value,config.decimals),reference=E.id(challenge.orderId);requireThat(parsed?.name===(native?'payNative':'payToken'),'Unexpected Hub method');
  const a=parsed.args;requireThat(same(a.recipient,config.payTo)&&a.referenceId===reference&&same(a.policy,CONTRACTS.policy)&&a.policyData==='0x','Payment parameters differ from challenge');requireThat(native?BigInt(tx.value)===amount:BigInt(tx.value)===0n&&same(a.token,config.token)&&a.amount===amount,'Incorrect asset or amount');
  let payment=0,decision=0,transfer=0;for(const log of r.logs||[]){requireThat(!log.removed,'Removed log');if(same(log.address,CONTRACTS.hub)){try{const e=hubInterface.parseLog(log);if(e?.name==='Payment'&&same(e.args.payer,config.payer)&&same(e.args.recipient,config.payTo)&&same(e.args.token,config.token)&&e.args.amount===amount&&e.args.referenceId===reference&&same(e.args.policy,CONTRACTS.policy))payment++}catch{}}
    if(same(log.address,CONTRACTS.policy)){try{const e=policyEvents.parseLog(log);if(e?.name==='CircuitDecision'&&same(e.args.payer,config.payer)&&same(e.args.token,config.token)&&e.args.allowed&&Number(e.args.flags)===31)decision++}catch{}}
    if(!native&&same(log.address,config.token)){try{const e=tokenEvents.parseLog(log);if(e?.name==='Transfer'&&same(e.args.from,config.payer)&&same(e.args.to,config.payTo)&&e.args.value===amount)transfer++}catch{}}
  }
  requireThat(payment===1&&decision===1,'Missing matching Hub Payment or allowed CircuitDecision event');requireThat(native||transfer===1,'No exact recipient token transfer');
  // Read at the paid block, not the latest day: this includes this payment's spent amount.
  const bi=new E.Interface(['function budgets(address,address) view returns(uint128,uint128,uint128,uint64,bool)']);const budget=bi.decodeFunctionResult('budgets',await rpc('eth_call',[{to:CONTRACTS.policy,data:bi.encodeFunctionData('budgets',[config.payer,config.token])},r.blockNumber]));
  if(units(config.singleLimit,config.decimals)>0n)requireThat(amount<=units(config.singleLimit,config.decimals),'Integration single limit exceeded');
  if(units(config.dailyLimit,config.decimals)>0n)requireThat(Number(budget[3])===Math.floor(paidAt/86400)&&budget[2]<=units(config.dailyLimit,config.decimals),'Integration daily limit exceeded');
  const after=await rpc('eth_getBlockByNumber',[r.blockNumber,false]);requireThat(after?.hash===block.hash,'Block changed during verification');
  return {success:true,transaction:txHash.toLowerCase(),network:'eip155:196',payer:config.payer,blockNumber:Number(BigInt(r.blockNumber)),blockHash:r.blockHash,confirmed:true,simulated:false};
}
