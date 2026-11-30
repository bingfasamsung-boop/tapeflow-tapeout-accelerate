import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {archiveProvider} from '../public/archive-provider.mjs';
const base=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),require=createRequire(import.meta.url),E=require(path.resolve(base,'../../contracts/node_modules/ethers'));
export const MAINNET_RPC={56:['https://rpc-bsc.48.club','https://rpc-bnb.blockmachine.io','https://bsc-mainnet.gateway.tatum.io'],196:['https://rpc.xlayer.tech','https://xlayerrpc.okx.com']};
// Creation-block checks require archive state. PublicNode's free BSC endpoint
// rejects historical reads; never weaken verification to bypass that error.
export const DEPLOYMENT_RPC={56:['https://rpc-bnb.blockmachine.io','https://bsc-mainnet.gateway.tatum.io'],196:MAINNET_RPC[196]};
export const CONTRACTS={single:'TapeFlowEscrowV3Partial',double:'TapeFlowDoubleEscrowV4'};
export const APPROVED_ADDRESS='0x382e86E61b8C3aD6c32b8EEfdF81C5E9819703e6';
const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
const prior={56:'0xeb0aCc10951177E0947f5C1FfAb72d082eE5aafC',196:'0x1913374b8B09C02eE1aC85d5215785aaeB99ca04'};
export async function deploymentPackage(mode='single'){
  const contract=CONTRACTS[mode];if(!contract)throw new Error('无效担保部署模式');
  const a=JSON.parse(await fs.readFile(path.resolve(base,'../../contracts/artifacts/src',contract+'.sol',contract+'.json'),'utf8'));
  if(Object.keys(a.linkReferences||{}).length||(a.deployedBytecode.length-2)/2>24576)throw new Error('部署字节码未通过链接或大小检查');
  return {contract,mode,abi:a.abi,bytecode:a.bytecode,creationHash:E.keccak256(a.bytecode),runtimeBytes:(a.deployedBytecode.length-2)/2};
}
export async function defaults(chainId){if(!MAINNET_RPC[chainId])throw new Error('不支持的主网');const p=new E.JsonRpcProvider(MAINNET_RPC[chainId][0]);try{if(Number((await p.getNetwork()).chainId)!==chainId)throw new Error('网络错误');const ct=new E.Contract(prior[chainId],['function defaultArbiter() view returns(address)','function FEE_RECIPIENT() view returns(address)'],p);return {chainId,defaultArbiter:await ct.defaultArbiter(),feeRecipient:await ct.FEE_RECIPIENT()}}finally{await p.destroy()}}
export function deploymentData(pkg,arbiter,fee){return pkg.bytecode+new E.Interface(pkg.abi).encodeDeploy([arbiter,E.ZeroHash,fee]).slice(2)}
export async function verifyDeployment(m,{rpcUrls=DEPLOYMENT_RPC}={}){
  const chainId=Number(m.chainId),mode=m.mode||'single';
  if(!MAINNET_RPC[chainId]||!CONTRACTS[mode]||m.contract!==CONTRACTS[mode]||!E.isAddress(m.address)||!same(m.defaultArbiter,APPROVED_ADDRESS)||!same(m.feeRecipient,APPROVED_ADDRESS)||!/^0x[0-9a-f]{64}$/i.test(m.transactionHash))throw new Error('部署文件或已确认的不可变地址不匹配');
  const a=await deploymentPackage(mode),expected=deploymentData(a,m.defaultArbiter,m.feeRecipient);let accepted;
  for(const url of rpcUrls[chainId]){
    const p=archiveProvider(E,url);
    try{
      if(Number((await p.getNetwork()).chainId)!==chainId)throw new Error('主网 RPC 网络不匹配');
      const receipt=await p.getTransactionReceipt(m.transactionHash),tx=await p.getTransaction(m.transactionHash);
      if(!receipt||receipt.status!==1||!receipt.contractAddress||!same(receipt.contractAddress,m.address)||await receipt.confirmations()<3||!tx||tx.to!==null||!same(tx.data,expected))throw new Error('部署交易尚未确认或精确创建字节码/构造参数不匹配');
      const opts={blockTag:receipt.blockNumber},block=await p.getBlock(receipt.blockNumber),code=await p.getCode(m.address,receipt.blockNumber),ct=new E.Contract(m.address,a.abi,p);
      if(!block||block.hash!==receipt.blockHash||code==='0x')throw new Error('部署区块或合约代码不匹配');
      const item={mode:'mainnet',rpcUrl:MAINNET_RPC[chainId][0],rpcChainId:chainId,contract:E.getAddress(m.address),contractName:a.contract,codeHash:E.keccak256(code),defaultArbiter:await ct.defaultArbiter(opts),feeRecipient:await ct.FEE_RECIPIENT(opts),deploymentHash:m.transactionHash,deploymentBlock:receipt.blockNumber,deploymentBlockHash:receipt.blockHash,confirmations:3,supportsMutualRefund:await ct.supportsMutualRefund(opts),supportsPartialRefund:await ct.supportsPartialRefund(opts),supportsMutualSettlement:await ct.supportsMutualSettlement(opts),supportsManualReview:true,...(mode==='double'?{supportsDoubleEscrow:await ct.supportsDoubleEscrow(opts),supportsCompletionPolicies:true,supportsFullSettlement:true,manualReviewVersion:2}:{})};
      if(!same(item.defaultArbiter,m.defaultArbiter)||!same(item.feeRecipient,m.feeRecipient)||!item.supportsMutualRefund||!item.supportsPartialRefund||!item.supportsMutualSettlement||mode==='double'&&!item.supportsDoubleEscrow)throw new Error('链上不可修改参数或完整担保能力不匹配');
      if(accepted&&(accepted.codeHash!==item.codeHash||accepted.deploymentBlockHash!==item.deploymentBlockHash))throw new Error('两个节点的合约代码或部署区块不一致');accepted=item;
    }finally{await p.destroy()}
  }
  return mode==='double'?{[chainId]:{doubleContract:accepted}}:{[chainId]:accepted};
}
export async function verifyRelease(manifest,options={}){
  if(manifest.schema!=='tapeflow.escrow-mainnet-release.v1'||!Array.isArray(manifest.deployments)||manifest.deployments.length!==4)throw new Error('需要完整的两链单压、双压四份部署凭证');
  const config={},seen=new Set();for(const m of manifest.deployments){const key=m.chainId+':'+m.mode;if(seen.has(key))throw new Error('部署凭证重复');seen.add(key);const v=await verifyDeployment(m,options),id=String(m.chainId);config[id]={...(config[id]||{}),...v[id]}}
  for(const id of ['56','196'])if(!config[id]?.contract||!config[id]?.doubleContract)throw new Error('缺少单压或双压部署');return config;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [manifestPath,directory]=process.argv.slice(2);if(!manifestPath||!directory)throw new Error('需要公开部署文件和独立主网数据目录');
  const m=JSON.parse(await fs.readFile(manifestPath,'utf8')),verified=m.schema?await verifyRelease(m):await verifyDeployment(m),configPath=path.join(path.resolve(directory),'chain-config.json');await fs.mkdir(path.dirname(configPath),{recursive:true});
  let previous={};try{previous=JSON.parse(await fs.readFile(configPath,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
  for(const [id,c]of Object.entries(verified))for(const entry of [c,c.doubleContract].filter(v=>v?.contract)){const old=entry.supportsDoubleEscrow?previous[id]?.doubleContract:previous[id];if(old&&!same(old.contract,entry.contract))throw new Error('该链已绑定另一资金合约，拒绝覆盖已有订单')}
  const merged={...previous};for(const [id,c]of Object.entries(verified))merged[id]={...(merged[id]||{}),...c};
  const next=configPath+'.pending';await fs.writeFile(next,JSON.stringify(merged,null,2),{flag:'wx',mode:0o600});await fs.rename(next,configPath);console.log('完整担保部署已通过两节点只读核验，写入独立配置；此操作不自动开放网站资金入口。');
}
