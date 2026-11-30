import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import path from 'node:path';
const E=createRequire(import.meta.url)('ethers'),C=createRequire(import.meta.url)('./plan-core.js')(E);
const {plan,sha256}=JSON.parse(await fs.readFile('./plan.json','utf8')),manifest=JSON.parse(await fs.readFile('./mainnet-verified.json','utf8'));
if(crypto.createHash('sha256').update(JSON.stringify(plan)).digest('hex')!==sha256||manifest.planHash!==sha256||!manifest.mainnetVerified)throw Error('Unverified mainnet manifest');
const service=process.argv[2];if(!['operator','relayer','keeper','merchant'].includes(service))throw Error('Unknown service');
const rpc=process.env.RPC_URL||plan.rpcUrls[0],provider=new E.JsonRpcProvider(rpc,56,{cacheTimeout:-1});
await C.verifyDependencies(provider,plan);
for(const key of plan.steps.filter(k=>k!=='register')){if(!C.matchesRuntime(plan,key,manifest.records,await provider.getCode(manifest.records[key].address)))throw Error('Runtime mismatch '+key);await C.verifyBindings(provider,plan,key,manifest.records)}
const entry=new E.Contract(manifest.records.entrypoint.address,plan.artifacts.implementation.abi,provider),config=await entry.assetConfig(plan.bem);
if(!C.same(config.pool,manifest.records.pool.address)||config.minimumDepositAmount!==100000000n||config.vettingFeeBPS!==100n||config.maxRelayFeeBPS!==500n)throw Error('Privacy configuration changed');
provider.destroy();
if(service!=='merchant'){
  const signer=new E.Wallet(process.env.RELAYER_PRIVATE_KEY||'');if(!C.same(signer.address,plan.gasWallet))throw Error('Shared Gas signer mismatch');
  if(!process.env.SHARED_TRANSACTION_LOCK_FILE||!process.env.GAS_LEDGER_FILE)throw Error('Missing cross-process transaction guard');
}
const scripts={operator:'services/privacy-operator/src/app.mjs',relayer:'privacy-relayer/dist/index.js',keeper:'services/keeper/keeper.mjs',merchant:'services/merchant-api/src/server.mjs'};
const child=spawn(process.execPath,[path.resolve(scripts[service])],{cwd:service==='relayer'?path.resolve('privacy-relayer'):process.cwd(),env:process.env,stdio:'inherit'});
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>child.kill(signal));
child.once('error',()=>process.exit(1));child.once('exit',code=>process.exit(code??1));
