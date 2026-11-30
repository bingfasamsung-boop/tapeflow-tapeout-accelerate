// Separate immutable local deployments. Never migrate already signed or funded orders.
import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {EscrowChain} from './chain.mjs';
const require=createRequire(import.meta.url),E=require('../../../contracts/node_modules/ethers'),base=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export async function upgradeLocalReview(directory=path.join(base,'.local')){
  const chain=await EscrowChain.open(directory);if(!chain)throw new Error('请先启动本机测试链');
  try{
    for(const [id,c]of Object.entries(chain.config)){
      if(c.mode!=='local'||c.rpcChainId!==31337||!/^http:\/\/127\.0\.0\.1:\d+$/.test(c.rpcUrl))throw new Error('验收方式升级只允许本机 31337 测试链');
      await chain.checked(Number(id));if(!c.doubleContract)throw new Error('请先准备双压本机合约');
    }
    const updated=structuredClone(chain.config);let changed=false;
    for(const [id,c]of Object.entries(chain.config))for(const dual of [false,true]){
      const entry=dual?c.doubleContract:c;if(entry.supportsManualReview&&(!dual||entry.manualReviewVersion===2))continue;
      const p=chain.provider(Number(id)),artifact=dual?chain.doubleArtifact:chain.artifact;
      if((artifact.deployedBytecode.length-2)/2>24576)throw new Error('合约超过部署大小限制，拒绝升级');
      const ct=await new E.ContractFactory(artifact.abi,artifact.bytecode,await p.getSigner(0)).deploy(c.defaultArbiter,E.ZeroHash,c.feeRecipient);await ct.waitForDeployment();
      const address=await ct.getAddress(),{previousContracts,doubleContract,...prior}=entry;
      const next={...prior,contract:address,codeHash:E.keccak256(await p.getCode(address)),supportsManualReview:true,...(dual?{manualReviewVersion:2}:{})};
      if(dual)updated[id].doubleContract=next;else Object.assign(updated[id],next);
      updated[id].previousContracts=[prior,...(updated[id].previousContracts||[]).filter(v=>v.contract.toLowerCase()!==prior.contract.toLowerCase())];changed=true;
    }
    if(!changed)return chain.config;
    const file=path.join(directory,'chain-config.json');try{await fs.copyFile(file,file+'.before-review-policy',constants.COPYFILE_EXCL)}catch(e){if(e.code!=='EEXIST')throw e}
    await fs.writeFile(file+'.review-pending',JSON.stringify(updated,null,2),{flag:'wx'});await fs.rename(file+'.review-pending',file);return updated;
  }finally{for(const p of chain.providers.values())await p.destroy()}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){await upgradeLocalReview();console.log('新建单压、双压订单支持买家确认放款且无验收期；旧订单及原合约不迁移。')}
