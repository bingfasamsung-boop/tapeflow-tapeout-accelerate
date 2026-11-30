// Add a separate local double-deposit deployment. Never replace single contracts.
import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {EscrowChain} from './chain.mjs';
const require=createRequire(import.meta.url),E=require('../../../contracts/node_modules/ethers'),base=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export async function upgradeLocalDouble(directory=path.join(base,'.local')){
  const chain=await EscrowChain.open(directory);if(!chain)throw new Error('请先启动本机测试链');
  try{
    for(const [id,c]of Object.entries(chain.config)){
      if(c.mode!=='local'||c.rpcChainId!==31337||!/^http:\/\/127\.0\.0\.1:\d+$/.test(c.rpcUrl))throw new Error('双压升级只允许本机 31337 测试链');
      await chain.checked(Number(id));
    }
    if(Object.values(chain.config).every(c=>c.doubleContract))return chain.config;
    const artifact=JSON.parse(await fs.readFile(path.resolve(base,'../../contracts/artifacts/src/TapeFlowDoubleEscrowV4.sol/TapeFlowDoubleEscrowV4.json'),'utf8')),updated=structuredClone(chain.config);
    for(const [id,c]of Object.entries(chain.config)){
      if(c.doubleContract)continue;
      const p=chain.provider(Number(id)),ct=await new E.ContractFactory(artifact.abi,artifact.bytecode,await p.getSigner(0)).deploy(c.defaultArbiter,E.ZeroHash,c.feeRecipient);await ct.waitForDeployment();const address=await ct.getAddress();
      updated[id].doubleContract={mode:'local',rpcUrl:c.rpcUrl,rpcChainId:31337,contract:address,codeHash:E.keccak256(await p.getCode(address)),defaultArbiter:c.defaultArbiter,feeRecipient:c.feeRecipient,confirmations:1,supportsMutualRefund:true,supportsPartialRefund:true,supportsMutualSettlement:true,supportsDoubleEscrow:true,supportsCompletionPolicies:true,supportsFullSettlement:true,supportsManualReview:true,manualReviewVersion:2};
    }
    const file=path.join(directory,'chain-config.json');try{await fs.copyFile(file,file+'.before-double-escrow',constants.COPYFILE_EXCL)}catch(e){if(e.code!=='EEXIST')throw e}
    await fs.writeFile(file+'.double-pending',JSON.stringify(updated,null,2),{flag:'wx'});await fs.rename(file+'.double-pending',file);return updated;
  }finally{for(const p of chain.providers.values())await p.destroy()}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){await upgradeLocalDouble();console.log('双压资金合约已加入本机配置；旧单压合约、订单和资金未迁移。')}
