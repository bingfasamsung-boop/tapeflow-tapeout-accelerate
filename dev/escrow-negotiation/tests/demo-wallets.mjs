// Synthetic fixtures only; verifies that existing demo identities are never replaced.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {loadDemoWallets,DEMO_LABELS} from '../src/demo-wallets.mjs';
import {prepareDemoArbiters} from '../src/demo-arbiter.mjs';
const require=createRequire(import.meta.url),E=require('../../../contracts/node_modules/ethers');
const directory=await fs.mkdtemp(path.join(os.tmpdir(),'tapeflow-demo-wallet-migration-')),file=path.join(directory,'demo-wallets.json');
const original=Array.from({length:3},()=>E.Wallet.createRandom()),originalData=JSON.stringify(original.map(w=>w.privateKey));await fs.writeFile(file,originalData,{flag:'wx',mode:0o600});
const expanded=await loadDemoWallets(directory);assert.equal(expanded.length,5);assert.deepEqual(expanded.slice(0,3).map(w=>w.address),original.map(w=>w.address));assert.equal(new Set(expanded.map(w=>w.address)).size,5);assert.equal(await fs.readFile(file+'.before-second-arbiter','utf8'),originalData);assert.equal(JSON.parse(await fs.readFile(file+'.before-tapesend-setup','utf8')).length,4);
const restored=await loadDemoWallets(directory);assert.deepEqual(restored.map(w=>w.address),expanded.map(w=>w.address));assert.equal(DEMO_LABELS[2],'TapeFlow 默认仲裁演示钱包');assert.equal(DEMO_LABELS[3],'其他仲裁演示钱包');
const fresh=await fs.mkdtemp(path.join(os.tmpdir(),'tapeflow-demo-wallet-new-'));assert.equal((await loadDemoWallets(fresh)).length,5);
const mockWallet={address:expanded[2].address,connect(){return this}},wrongNetwork={config:{56:{mode:'local',rpcChainId:31337,rpcUrl:'http://127.0.0.1:19999',contract:E.ZeroAddress,defaultArbiter:mockWallet.address}},entry(){return this.config[56]},provider(){return {getNetwork:async()=>({chainId:1n})}},contract(){return {inboxPublicKey:async()=>E.ZeroHash}}};
await assert.rejects(prepareDemoArbiters({chain:wrongNetwork,demoWallets:[mockWallet],store:{data:{profiles:{}}}}),/非本机测试链/);
console.log(JSON.stringify({passed:true,originalThreeWalletsPreserved:true,secondArbiterAdded:true,restartStable:true,realWalletTransactions:0,websiteUploads:0}));
