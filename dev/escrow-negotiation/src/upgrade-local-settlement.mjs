// Local immutable upgrade: old contracts and funded orders retain their bindings.
import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {EscrowChain} from './chain.mjs';
const require=createRequire(import.meta.url),E=require('../../../contracts/node_modules/ethers'),base=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export async function upgradeLocalSettlement(directory=path.join(base,'.local')){
  const chain=await EscrowChain.open(directory);if(!chain)throw new Error('请先启动本机测试链');
  try{
    for(const [id,c]of Object.entries(chain.config)){if(c.mode!=='local'||c.rpcChainId!==31337||!/^http:\/\/127\.0\.0\.1:\d+$/.test(c.rpcUrl))throw new Error('协商结束升级只允许本机 31337 测试链');await chain.checked(Number(id));}
    const updated=structuredClone(chain.config);let changed=false;
    for(const [id,c]of Object.entries(chain.config)){
      for(const dual of [false,true]){
        const entry=dual?c.doubleContract:c;if(!entry||entry.supportsMutualSettlement)continue;
        const p=chain.provider(Number(id)),artifact=dual?chain.doubleArtifact:chain.artifact,ct=await new E.ContractFactory(artifact.abi,artifact.bytecode,await p.getSigner(0)).deploy(c.defaultArbiter,E.ZeroHash,c.feeRecipient);await ct.waitForDeployment();
        const address=await ct.getAddress(),{previousContracts=[],doubleContract,...prior}=entry,next={...prior,contract:address,codeHash:E.keccak256(await p.getCode(address)),supportsMutualRefund:true,supportsPartialRefund:true,supportsMutualSettlement:true};
        if(dual){updated[id].doubleContract=next;updated[id].previousContracts=[prior,...(updated[id].previousContracts||[])];}
        else updated[id]={...next,...(doubleContract?{doubleContract}:{}),previousContracts:[prior,...previousContracts]};
        changed=true;
      }
    }
    if(!changed)return chain.config;
    const file=path.join(directory,'chain-config.json');try{await fs.copyFile(file,file+'.before-mutual-settlement',constants.COPYFILE_EXCL)}catch(e){if(e.code!=='EEXIST')throw e}
    await fs.writeFile(file+'.settlement-pending',JSON.stringify(updated,null,2),{flag:'wx'});await fs.rename(file+'.settlement-pending',file);return updated;
  }finally{for(const p of chain.providers.values())await p.destroy()}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){await upgradeLocalSettlement();console.log('双方协商结束已加入本机新建订单；原订单和原合约不迁移。')}
