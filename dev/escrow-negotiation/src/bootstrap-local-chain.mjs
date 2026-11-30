import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {startServer} from './server.mjs';
import {upgradeLocalDouble} from './upgrade-local-double.mjs';
import {builtInAssets} from '../public/protocol.mjs';
const base=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),require=createRequire(import.meta.url),E=require(path.resolve(base,'../../contracts/node_modules/ethers'));
export async function bootstrap({directory=path.join(base,'.local'),rpcUrl='http://127.0.0.1:18545'}={}){
  if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(rpcUrl))throw new Error('测试部署只允许本机节点');const provider=new E.JsonRpcProvider(rpcUrl,undefined,{cacheTimeout:0});provider.pollingInterval=100;if(Number((await provider.getNetwork()).chainId)!==31337)throw new Error('测试部署只允许 31337 测试链');
  const initial=await startServer({port:0,directory,demo:true,chain:null});await initial.close();const demoKeys=JSON.parse(await fs.readFile(path.join(directory,'demo-wallets.json'),'utf8')),demo=demoKeys.map(key=>new E.Wallet(key)),deployer=await provider.getSigner(0),fee=await provider.getSigner(4);
  const artifact=JSON.parse(await fs.readFile(path.resolve(base,'../../contracts/artifacts/src/TapeFlowEscrowV3Partial.sol/TapeFlowEscrowV3Partial.json'),'utf8')),testArtifact=JSON.parse(await fs.readFile(path.resolve(base,'../../contracts/artifacts/src/NegotiationTestToken.sol/NegotiationTestToken.json'),'utf8'));
  const factory=new E.ContractFactory(artifact.abi,artifact.bytecode,deployer),config={};
  for(const wallet of demo)await provider.send('hardhat_setBalance',[wallet.address,E.toBeHex(E.parseEther('1000'))]);
  const test=await new E.ContractFactory(testArtifact.abi,testArtifact.bytecode,deployer).deploy();await test.waitForDeployment();const testCode=await provider.getCode(await test.getAddress());
  for(const chainId of [56,196]){const hub=await factory.deploy(demo[2].address,E.ZeroHash,await fee.getAddress());await hub.waitForDeployment();const code=await provider.getCode(await hub.getAddress());config[chainId]={mode:'local',rpcUrl,rpcChainId:31337,contract:await hub.getAddress(),codeHash:E.keccak256(code),defaultArbiter:demo[2].address,feeRecipient:await fee.getAddress(),confirmations:1,supportsMutualRefund:true,supportsPartialRefund:true,supportsMutualSettlement:true,supportsManualReview:true};for(const asset of builtInAssets(chainId).filter(a=>a.kind==='erc20')){await provider.send('hardhat_setCode',[asset.address,testCode]);const token=new E.Contract(asset.address,testArtifact.abi,deployer);if(!await token.name())await(await token.initialize(asset.name,asset.symbol,asset.decimals)).wait();for(const wallet of demo)await(await token.mint(wallet.address,E.parseUnits('1000000',asset.decimals))).wait()}}
  // Only addresses/configuration are written here, never real-wallet keys.
  await fs.writeFile(path.join(directory,'chain-config.json'),JSON.stringify(config,null,2));await provider.destroy();return upgradeLocalDouble(directory);
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){const config=await bootstrap();console.log(JSON.stringify({localOnly:true,chainId:31337,contract:config[56].contract,demoAssetsOnly:true}));}
