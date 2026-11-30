// Deploy only new synthetic local contracts; retain all prior bindings and data.
import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {EscrowChain} from './chain.mjs';
const require=createRequire(import.meta.url),E=require('../../../contracts/node_modules/ethers'),base=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export async function upgradeLocalRefund(directory=path.join(base,'.local')){
  const chain=await EscrowChain.open(directory);if(!chain)throw new Error('请先启动本机测试链');
  try{
    for(const [id,c]of Object.entries(chain.config)){if(c.mode!=='local'||c.rpcChainId!==31337||!/^http:\/\/127\.0\.0\.1:\d+$/.test(c.rpcUrl))throw new Error('只允许本机 31337 测试链升级');await chain.checked(Number(id));if(Number((await chain.provider(Number(id)).getNetwork()).chainId)!==31337)throw new Error('测试节点身份不匹配')}
    if(Object.values(chain.config).every(c=>c.supportsMutualRefund))return chain.config;
    const updated=structuredClone(chain.config);
    for(const [logical,c]of Object.entries(chain.config)){
      if(c.supportsMutualRefund)continue;const provider=chain.provider(Number(logical)),factory=new E.ContractFactory(chain.artifact.abi,chain.artifact.bytecode,await provider.getSigner(0)),hub=await factory.deploy(c.defaultArbiter,E.ZeroHash,c.feeRecipient);await hub.waitForDeployment();const address=await hub.getAddress(),{previousContracts=[],...prior}=c;
      updated[logical]={...prior,contract:address,codeHash:E.keccak256(await provider.getCode(address)),supportsMutualRefund:true,previousContracts:[prior,...previousContracts]};
    }
    const target=path.join(directory,'chain-config.json');try{await fs.copyFile(target,target+'.before-mutual-refund',constants.COPYFILE_EXCL)}catch(e){if(e.code!=='EEXIST')throw e}
    await fs.writeFile(target+'.refund-pending',JSON.stringify(updated,null,2),{flag:'wx'});await fs.rename(target+'.refund-pending',target);return updated;
  }finally{for(const provider of chain.providers.values())await provider.destroy()}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){const config=await upgradeLocalRefund();console.log(JSON.stringify({localOnly:true,newContracts:Object.fromEntries(Object.entries(config).map(([id,c])=>[id,c.contract])),legacyContractsRetained:true,mainnetTransactions:0}))}
