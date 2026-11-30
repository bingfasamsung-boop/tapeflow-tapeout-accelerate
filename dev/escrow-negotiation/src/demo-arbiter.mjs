// Synthetic local identities only. Never use this with mainnet or real wallet keys.
import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {createRequire} from 'node:module';
import {webcrypto} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {keyText} from '../public/identity.mjs';
let cryptoLibrary;
export async function separateLegacyDemoChains({chain,store,directory}){
  const bsc=chain.config[56],x=chain.config[196];if(!bsc||!x||bsc.mode!=='local'||x.mode!=='local'||bsc.rpcUrl!==x.rpcUrl||bsc.contract.toLowerCase()!==x.contract.toLowerCase())return;
  if(Object.values(store.data.orders).some(o=>o.chainId===196&&o.funding))return; // Never move an existing funded/signed order.
  if(x.rpcChainId!==31337||!/^http:\/\/127\.0\.0\.1:\d+$/.test(x.rpcUrl))throw new Error('只允许分离本机演示合约');await chain.checked(196);
  const require=createRequire(import.meta.url),E=require('../../../contracts/node_modules/ethers'),provider=chain.provider(196),signer=await provider.getSigner(0),factory=new E.ContractFactory(chain.artifact.abi,chain.artifact.bytecode,signer),hub=await factory.deploy(x.defaultArbiter,E.ZeroHash,x.feeRecipient);await hub.waitForDeployment();
  const updated={...chain.config,196:{...x,contract:await hub.getAddress(),codeHash:E.keccak256(await provider.getCode(await hub.getAddress()))}},target=path.join(directory,'chain-config.json');
  try{await fs.copyFile(target,target+'.before-chain-separation',constants.COPYFILE_EXCL)}catch(error){if(error.code!=='EEXIST')throw error}
  await fs.writeFile(target+'.pending',JSON.stringify(updated,null,2));await fs.rename(target+'.pending',target);chain.config=updated;
}
async function library(){if(!cryptoLibrary){const window={},sandbox={window,crypto:webcrypto,TextEncoder,Uint8Array};vm.runInNewContext(await fs.readFile(fileURLToPath(new URL('../../../web/vendor/tapeflow-case-crypto.js',import.meta.url)),'utf8'),sandbox);cryptoLibrary=window.TapeFlowCaseCrypto}return cryptoLibrary}
export async function prepareDemoArbiters({chain,demoWallets,store}){
  const prepared=new Map(),require=createRequire(import.meta.url),E=require('../../../contracts/node_modules/ethers');
  for(const id of Object.keys(chain.config).map(Number)){
    for(const order of [{},...(chain.config[id].doubleContract?[{escrowMode:'double'}]:[])]){const c=chain.entry(id,order);if(c.mode!=='local')continue;
    if(c.rpcChainId!==31337||!/^http:\/\/127\.0\.0\.1:\d+$/.test(c.rpcUrl))throw new Error('演示仲裁准备只允许本机测试链');
    const wallets=demoWallets.filter((w,index)=>index===3||w.address.toLowerCase()===c.defaultArbiter.toLowerCase());
    for(const wallet of wallets){
      const scope=c.rpcUrl+':'+c.contract.toLowerCase()+':'+wallet.address.toLowerCase();if(prepared.has(scope))continue;prepared.set(scope,id);
      const provider=chain.provider(id),ct=chain.contract(id,wallet.connect(provider),order),registered=await ct.inboxPublicKey(wallet.address);
      if(registered!=='0x'+'0'.repeat(64))continue;
      if(Number((await provider.getNetwork()).chainId)!==31337)throw new Error('不能向非本机测试链准备演示仲裁');
      if(await provider.getBalance(wallet.address)<E.parseEther('0.01'))await provider.send('hardhat_setBalance',[wallet.address,E.toBeHex(E.parseEther('1000'))]);
      const profile=store.data.profiles[id+':'+wallet.address.toLowerCase()],context={scheme:profile?.cryptoScheme||2,legacyOrigin:profile?.keyOrigin};let publicKey=profile?.publicKey;
      if(!publicKey){const C=await library(),signature=await wallet.signMessage(keyText(wallet.address,id,context)),keys=await C.deriveInboxKeyPair({signature,holder:wallet.address,chainId:id,escrow:'0x'+'0'.repeat(40)});publicKey=C.bytesToHex(keys.publicKey);keys.secretKey.fill(0)}
      // Registration only. Does not create a login session or grant any case evidence.
      await(await ct.registerInboxKey(publicKey)).wait();
    }
    }
  }
}
