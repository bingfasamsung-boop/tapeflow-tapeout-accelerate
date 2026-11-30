import {createRequire} from 'node:module';
import {builtInAssets,normalizedAsset,ZERO,CHAINS} from '../public/protocol.mjs';
const require=createRequire(import.meta.url),E=require('../../../contracts/node_modules/ethers');
const RPCS={56:['https://bsc-dataseed.bnbchain.org','https://bsc-rpc.publicnode.com'],196:['https://rpc.xlayer.tech','https://xlayerrpc.okx.com']};
const abi=new E.Interface(['function name() view returns(string)','function symbol() view returns(string)','function decimals() view returns(uint8)','function totalSupply() view returns(uint256)']);
async function batch(url,methods,transport){const response=await transport(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(methods.map(([method,params],i)=>({jsonrpc:'2.0',id:i+1,method,params}))),signal:AbortSignal.timeout(7000)});if(!response.ok)throw new Error('节点读取失败');const replies=await response.json();if(!Array.isArray(replies))throw new Error('节点响应格式错误');return methods.map((_,i)=>{const r=replies.find(x=>x.id===i+1);if(!r||r.error||r.result===undefined)throw new Error('节点无法读取此代币');return r.result})}
function textResult(name,hex){try{return abi.decodeFunctionResult(name,hex)[0]}catch{if(E.dataLength(hex)===32)return E.decodeBytes32String(hex);throw new Error('代币名称或符号无法读取')}}
// Fixed, chain-specific RPC URLs only. Never accept a user-supplied server URL.
export async function readToken(chainId,address,{transport=fetch}={}){
  if(!CHAINS[chainId]||!E.isAddress(address)||address.toLowerCase()===ZERO)throw new Error('请输入当前链上的有效代币合约，原生币请直接选择');
  address=E.getAddress(address);const urls=RPCS[chainId],heads=await Promise.all(urls.map(url=>batch(url,[['eth_chainId',[]],['eth_blockNumber',[]]],transport)));
  if(heads.some(h=>BigInt(h[0])!==BigInt(chainId)))throw new Error('节点网络不匹配，已拒绝导入');
  const block='0x'+heads.reduce((min,h)=>BigInt(h[1])<min?BigInt(h[1]):min,BigInt(heads[0][1])).toString(16);
  const snapshots=await Promise.all(urls.map(async url=>{const [code,...values]=await batch(url,[['eth_getCode',[address,block]],...['name','symbol','decimals','totalSupply'].map(name=>['eth_call',[{to:address,data:abi.encodeFunctionData(name)},block]])],transport);if(code==='0x'||!/^0x[0-9a-f]+$/i.test(code))throw new Error('该地址在当前链上没有代币合约');const asset=normalizedAsset({chainId:Number(chainId),kind:'erc20',address,name:textResult('name',values[0]),symbol:textResult('symbol',values[1]),decimals:Number(abi.decodeFunctionResult('decimals',values[2])[0])});abi.decodeFunctionResult('totalSupply',values[3]);return {asset,codeHash:E.keccak256(code)}}));
  if(JSON.stringify(snapshots[0])!==JSON.stringify(snapshots[1]))throw new Error('两个节点的代币信息不一致，已拒绝导入');
  const known=builtInAssets(chainId).find(a=>a.address===address.toLowerCase());if(known&&(known.symbol!==snapshots[0].asset.symbol||known.decimals!==snapshots[0].asset.decimals))throw new Error('预设代币精度或符号与链上不一致');
  return {...snapshots[0].asset,verifiedAt:Date.now(),verifiedBlock:block,codeHash:snapshots[0].codeHash,custom:!known};
}
