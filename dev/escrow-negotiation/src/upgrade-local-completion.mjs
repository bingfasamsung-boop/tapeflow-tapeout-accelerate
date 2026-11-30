// Local immutable upgrade only. Existing signed/funded orders stay on their original contracts.
import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {EscrowChain} from './chain.mjs';
const require=createRequire(import.meta.url),E=require('../../../contracts/node_modules/ethers'),base=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export async function upgradeLocalCompletion(directory=path.join(base,'.local')){
  const chain=await EscrowChain.open(directory);if(!chain)throw new Error('请先启动本机测试链');
  try{
    for(const [id,c]of Object.entries(chain.config)){if(c.mode!=='local'||c.rpcChainId!==31337||!/^http:\/\/127\.0\.0\.1:\d+$/.test(c.rpcUrl))throw new Error('资金去向升级只允许本机 31337 测试链');await chain.checked(Number(id));if(!c.doubleContract)throw new Error('请先准备双压本机合约');}
    const updated=structuredClone(chain.config);let changed=false;
    for(const [id,c]of Object.entries(chain.config)){
      const prior=c.doubleContract;if(prior.supportsCompletionPolicies&&prior.supportsFullSettlement)continue;
      const p=chain.provider(Number(id)),ct=await new E.ContractFactory(chain.doubleArtifact.abi,chain.doubleArtifact.bytecode,await p.getSigner(0)).deploy(c.defaultArbiter,E.ZeroHash,c.feeRecipient);await ct.waitForDeployment();const address=await ct.getAddress();
      updated[id].doubleContract={...prior,contract:address,codeHash:E.keccak256(await p.getCode(address)),supportsCompletionPolicies:true,supportsFullSettlement:true};
      updated[id].previousContracts=[prior,...(c.previousContracts||[]).filter(v=>v.contract.toLowerCase()!==prior.contract.toLowerCase())];changed=true;
    }
    if(!changed)return chain.config;
    const file=path.join(directory,'chain-config.json');try{await fs.copyFile(file,file+'.before-completion-policy',constants.COPYFILE_EXCL)}catch(e){if(e.code!=='EEXIST')throw e}
    await fs.writeFile(file+'.completion-pending',JSON.stringify(updated,null,2),{flag:'wx'});await fs.rename(file+'.completion-pending',file);return updated;
  }finally{for(const p of chain.providers.values())await p.destroy()}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){await upgradeLocalCompletion();console.log('新增资金去向已加入本机新建双压订单；旧订单及原合约不迁移。')}
