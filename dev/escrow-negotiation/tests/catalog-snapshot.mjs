// Synthetic read-only provider: concurrency, pinned-block and upgrade checks.
import {test} from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
import {TapeSendMainnetCatalog,setupABI} from '../public/tapesend-mainnet-protocol.mjs';
const require=createRequire(import.meta.url),E=require('../../../contracts/node_modules/ethers');
function fixture(){
  const calls=[],reader=new TapeSendMainnetCatalog(E,{provider:{},chainId:56}),c=reader.config,beacon=new E.Interface(['function implementation() view returns(address)','function owner() view returns(address)']);
  let active=0,peak=0,tamper=null;
  const wait=async value=>{active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,5));active--;return value};
  reader.provider={
    getBlockNumber:()=>wait(52),getBlock:async block=>{calls.push({method:'block',block});return wait({hash:E.id('canonical '+block)})},
    getStorage:async(target,_slot,block)=>{calls.push({method:'storage',block});const address=tamper==='slot'?E.ZeroAddress:target===c.hub?c.implementation:c.factoryImplementation;return wait(E.zeroPadValue(address,32))},
    send:async(method,params)=>{calls.push({method,block:params?.[1]});if(method==='eth_chainId')return wait(tamper==='chain'?'0xc4':'0x38');assert.equal(method,'eth_call');const fn=beacon.parseTransaction(params[0]).name;return wait(beacon.encodeFunctionResult(fn,[tamper==='beacon'?E.ZeroAddress:fn==='owner'?c.factory:c.circuitImplementation]))}
  };
  reader.call=async(_target,_abi,method,_args,block)=>{calls.push({method,block});return wait([({factory:c.factory,circuitImplementation:c.circuitImplementation,circuitCodehash:c.circuitCodehash,circuitBeacon:c.circuitBeacon,isSealed:false})[method]])};
  return {reader,calls,peak:()=>peak,tamper:value=>{tamper=value}};
}
test('snapshot parallelizes independent reads while preserving every pinned-block check',async()=>{
  const f=fixture(),s=await f.reader.snapshot();assert.equal(s.block,50);assert.equal(s.blockHash,E.id('canonical 50'));assert(f.peak()>1);assert(f.peak()<=5);
  for(const call of f.calls.filter(c=>c.method!=='eth_chainId'))assert.equal(Number(call.block),50);assert.equal(f.calls.filter(c=>c.method==='storage').length,2);assert.equal(f.calls.filter(c=>c.method==='eth_call').length,2);
});
test('parallel snapshot still rejects wrong network, changed proxies and beacon implementation',async()=>{
  for(const mode of ['chain','slot','beacon']){const f=fixture();f.tamper(mode);await assert.rejects(()=>f.reader.snapshot())}
});
test('snapshot never reads an unconfirmed or future requested block',async()=>{
  const f=fixture();for(const block of [51,52,-1,1.1])await assert.rejects(()=>f.reader.snapshot(block));
});
