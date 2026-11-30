import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {guardedTransaction} from '../common/transaction-guard.mjs';
const require=createRequire(import.meta.url);let E;try{E=require('ethers')}catch{E=createRequire(new URL('../../contracts/package.json',import.meta.url))('ethers')}
const HUB_ABI=['function nextScheduleId() view returns(uint256)','function schedules(uint256) view returns(address payer,address payee,address token,uint128 amount,uint64 releaseTime,bool cancelable,bool claimed,bool cancelled,bytes32 metadataHash)','function claimSchedule(uint256)'];
const LOCK_ABI=['function nextLockId() view returns(uint256)','function locks(uint256) view returns(address creator,address beneficiary,address token,uint256 amount,uint192 targetPriceE18,uint64 unlockTime,uint64 fallbackTime,uint64 priceFirstConfirmedAt,uint32 confirmationDelay,uint8 condition,uint8 direction,bool claimed,bytes32 metadataHash)','function status(uint256) view returns(bool claimable,bool timeMet,bool priceMet,bool priceConfirmed,uint256 currentPriceE18)','function checkPrice(uint256) returns(bool conditionMet,uint256 priceE18,uint256 oracleUpdatedAt)','function claim(uint256)'];
export function createKeeper({provider,signer,hubAddress,lockAddress,batchSize=100,maxTransactions=4,maxGasPrice=3000000000n,logger=console,sendTransaction}){
  const hub=new E.Contract(hubAddress,HUB_ABI,signer),lock=new E.Contract(lockAddress,LOCK_ABI,signer);let scheduleCursor=1n,lockCursor=1n,busy=false;
  async function execute(contract,method,id,gasPrice){if(sendTransaction){const tx=await contract[method].populateTransaction(id);return sendTransaction(tx,method+':'+id)}return(await contract[method](id,{gasPrice})).wait()}
  async function cycle(){if(busy)return;busy=true;try{
    const fee=await provider.getFeeData(),gasPrice=fee.gasPrice;if(!gasPrice||gasPrice>maxGasPrice)return;
    const now=(await provider.getBlock('latest')).timestamp,limit=await hub.nextScheduleId(),lockLimit=await lock.nextLockId();let submitted=0;
    for(let n=0;n<batchSize&&BigInt(n)<limit-1n&&submitted<maxTransactions&&limit>1n;n++){
      if(scheduleCursor>=limit)scheduleCursor=1n;const id=scheduleCursor++;
      const s=await hub.schedules(id);if(s.claimed||s.cancelled||Number(s.releaseTime)>now)continue;
      try{await execute(hub,'claimSchedule',id,gasPrice);submitted++;logger.log('Schedule released to its fixed payee:',id.toString())}catch(e){logger.warn('Schedule retry later:',id.toString(),e.shortMessage||e.message)}
      if(scheduleCursor>=limit)break;
    }
    for(let n=0;n<batchSize&&BigInt(n)<lockLimit-1n&&submitted<maxTransactions&&lockLimit>1n;n++){
      if(lockCursor>=lockLimit)lockCursor=1n;const id=lockCursor++,p=await lock.locks(id);if(p.claimed)continue;
      try{
        let state=await lock.status(id);
        if(!state.claimable&&Number(p.condition)!==0&&now<Number(p.fallbackTime)){
          const check=await lock.checkPrice.staticCall(id);if(Boolean(check[0])!==Boolean(p.priceFirstConfirmedAt)) {await execute(lock,'checkPrice',id,gasPrice);submitted++;state=await lock.status(id)}
        }
        if(state.claimable&&submitted<maxTransactions){await execute(lock,'claim',id,gasPrice);submitted++;logger.log('Lock released to its fixed beneficiary:',id.toString())}
      }catch(e){logger.warn('Lock retry later:',id.toString(),e.shortMessage||e.message)}
      if(lockCursor>=lockLimit)break;
    }
  }finally{busy=false}}
  return{cycle};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const rpc=process.env.RPC_URL,chain=Number(process.env.CHAIN_ID||56);if(!rpc)throw Error('RPC_URL required');
  const provider=new E.JsonRpcProvider(rpc,chain,{cacheTimeout:-1});if(Number((await provider.getNetwork()).chainId)!==chain)throw Error('RPC chain mismatch');
  let signer;
  if(process.env.LOCAL_DEV==='1'){if(new URL(rpc).hostname!=='127.0.0.1')throw Error('Local Keeper refuses external RPC');signer=await provider.getSigner(8)}
  else{const privateKey=process.env.KEEPER_PRIVATE_KEY||process.env.RELAYER_PRIVATE_KEY,expected=process.env.EXPECTED_KEEPER_ADDRESS||process.env.EXPECTED_RELAYER_ADDRESS;if(!privateKey||!expected)throw Error('Private key and expected address must be supplied by service manager');signer=new E.Wallet(privateKey,provider);if(signer.address!==E.getAddress(expected))throw Error('Keeper address mismatch')}
  for(const a of [process.env.HUB_ADDRESS,process.env.LOCK_ADDRESS])if(!E.isAddress(a)||await provider.getCode(a)==='0x')throw Error('Missing Keeper target bytecode');
  const sendTransaction=process.env.LOCAL_DEV==='1'?undefined:(transaction,job)=>guardedTransaction({rpcUrl:rpc,address:signer.address,chainId:chain,transaction,job,send:({nonce,gasLimit,gasPrice})=>signer.sendTransaction({...transaction,nonce,gasLimit,gasPrice})});
  const keeper=createKeeper({provider,signer,hubAddress:process.env.HUB_ADDRESS,lockAddress:process.env.LOCK_ADDRESS,maxGasPrice:BigInt(process.env.MAX_GAS_PRICE_WEI||'3000000000'),sendTransaction});
  await keeper.cycle();setInterval(()=>keeper.cycle().catch(e=>console.error(e.message)),Math.max(5000,Number(process.env.POLL_INTERVAL_MS||30000)));
}
