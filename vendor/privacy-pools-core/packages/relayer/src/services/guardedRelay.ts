import fs from 'node:fs/promises';
import {encodeFunctionData, type Abi, type Address} from 'viem';
import type {WithdrawalPayload} from '../interfaces/relayer/request.js';
import {getEntrypointAddress} from '../config/index.js';
import {web3Provider} from '../providers/index.js';

// BSC production uses the same cross-process lock as the packet services, an
// explicit pending nonce, a durable ambiguous-broadcast ledger and Gas caps.
export async function guardedRelay(request:WithdrawalPayload,chainId:number):Promise<{hash:string}>{
  if(chainId!==56||!process.env.TRANSACTION_GUARD_MODULE||!process.env.ENTRYPOINT_ABI_PATH)throw Error('Missing production transaction guard');
  const guard=await import(process.env.TRANSACTION_GUARD_MODULE);
  const abi=JSON.parse(await fs.readFile(process.env.ENTRYPOINT_ABI_PATH,'utf8')) as Abi;
  const to=getEntrypointAddress(chainId) as Address,signer=web3Provider.signer(chainId),account=signer.account;
  if(!account)throw Error('Relayer account missing');
  const proof=request.proof;
  const formatted={pA:proof.proof.pi_a.slice(0,2).map(BigInt),pB:[
    [BigInt(proof.proof.pi_b[0]![1]!),BigInt(proof.proof.pi_b[0]![0]!)],
    [BigInt(proof.proof.pi_b[1]![1]!),BigInt(proof.proof.pi_b[1]![0]!)]
  ],pC:proof.proof.pi_c.slice(0,2).map(BigInt),pubSignals:proof.publicSignals.map(BigInt)};
  const args=[request.withdrawal,formatted,request.scope];
  const data=encodeFunctionData({abi,functionName:'relay',args});
  const result=await guard.guardedTransaction({rpcUrl:web3Provider.chains[chainId]!.rpcUrls.default.http[0],address:account.address,chainId,transaction:{to,data},job:'privacy-withdrawal',send:({nonce,gasLimit,gasPrice}:{nonce:number;gasLimit:bigint;gasPrice:bigint})=>signer.writeContract({account,chain:web3Provider.chains[chainId]!,address:to,abi,functionName:'relay',args,nonce,gas:gasLimit,gasPrice})});
  return{hash:result.hash};
}
