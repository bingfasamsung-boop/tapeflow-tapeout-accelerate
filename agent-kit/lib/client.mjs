import {ethers as E} from 'ethers';
import {CONTRACTS,ZERO,same,decimal,units,evaluate,isAddress} from './firewall-core.mjs';
import {createChainReader} from './firewall-chain.mjs';
import {integrationCheck} from './config.mjs';
export const HUB_ABI=['function payNative(address recipient,bytes32 referenceId,address policy,bytes policyData) payable','function payToken(address token,address recipient,uint256 amount,bytes32 referenceId,address policy,bytes policyData)','event Payment(address indexed payer,address indexed recipient,address indexed token,uint256 amount,bytes32 referenceId,address policy)'];
export const hubInterface=new E.Interface(HUB_ABI);
export function paymentIntent(config,{recipient=config.payTo,value,orderId}){
  const n=integrationCheck(config,{recipient,value});if(typeof orderId!=='string'||!/^TFX402_[0-9a-f]{64}$/.test(orderId))throw Error('Use the challenge orderId');
  const reference=E.id(orderId),native=same(config.token,ZERO),data=hubInterface.encodeFunctionData(native?'payNative':'payToken',native?[recipient,reference,CONTRACTS.policy,'0x']:[config.token,recipient,n,reference,CONTRACTS.policy,'0x']);
  const request={v:1,chainId:196,token:config.token,recipient,amount:value,memo:orderId,useHub:true};
  return {mode:config.demo?'DEMO':'MAINNET',requiresWalletApproval:!config.demo,unsignedTransaction:{chainId:196,from:config.payer,to:CONTRACTS.hub,value:native?'0x'+n.toString(16):'0x0',data},approvalUrl:config.demo?'https://tapeflow.world/?demo=1#pay':'https://tapeflow.world/?network=xlayer&demo=0#request='+Buffer.from(JSON.stringify(request)).toString('base64url'),reference,orderId,...(!native?{tokenApproval:{token:config.token,spender:CONTRACTS.hub,amount:n.toString(),note:'Confirm ERC-20 allowance separately in your wallet if needed.'}}:{})};
}
export function decodeHeader(value,{settlement=false}={}){if(typeof value!=='string'||value.length>32768||!/^[A-Za-z0-9+/]*={0,2}$/.test(value))throw Error('Malformed payment header');const q=JSON.parse(Buffer.from(value,'base64').toString('utf8'));if(!q||typeof q!=='object'||(settlement?typeof q.success!=='boolean'||q.network!=='eip155:196':q.x402Version!==2))throw Error('Expected x402 v2 '+(settlement?'settlement response':'payment message'));return q;}
export const encodeHeader=q=>Buffer.from(JSON.stringify(q)).toString('base64');
export async function prepareChallenge(config,required,{reader=createChainReader(E,config)}={}){
  if(required.x402Version!==2||required.accepts?.length!==1)throw Error('Unsupported challenge');const a=required.accepts[0],x=a.extra;
  if(a.scheme!=='tapeflow-hub'||a.network!=='eip155:196'||!same(a.asset,config.token)||!same(a.payTo,config.payTo)||!same(x?.hub,CONTRACTS.hub)||!same(x?.policy,CONTRACTS.policy)||x?.circuit!=='1.2.247'||x?.payer?.toLowerCase()!==config.payer||x?.simulated!==config.demo||x?.expiresAt<=Math.floor(Date.now()/1000)||x?.issuedAt>Math.floor(Date.now()/1000)+5)throw Error('Challenge does not match the locally approved configuration');
  if(!/^\d+$/.test(a.amount))throw Error('Invalid atomic amount');const value=decimal(a.amount,config.decimals);integrationCheck(config,{recipient:a.payTo,value});
  if(!config.demo){const snap=await reader.snapshot({payer:config.payer,token:config.token,decimals:config.decimals,recipient:a.payTo,amount:value});const local=evaluate({payer:config.payer,recipient:a.payTo,amount:value,decimals:config.decimals,rule:snap.rule});integrationCheck(config,{recipient:a.payTo,value,dailySpent:snap.rule.dailySpent});if(local.decision!=='ALLOW'||snap.preflight.status!=='ALLOW')throw Error('Policy preflight did not allow this payment')}
  return paymentIntent(config,{recipient:a.payTo,value,orderId:x.orderId});
}
export function paymentHeader(required,txHash){const a=required.accepts?.[0];if(a?.scheme!=='tapeflow-hub')throw Error('Unsupported scheme');return encodeHeader({x402Version:2,resource:required.resource,accepted:a,payload:{challengeId:a.extra.challengeId,txHash}});}
