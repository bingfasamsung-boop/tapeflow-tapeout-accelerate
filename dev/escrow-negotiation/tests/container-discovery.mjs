// Synthetic public read provider. No signers, keys or real transactions.
import {test} from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
import {TapeSendMainnetCatalog,setupABI} from '../public/tapesend-mainnet-protocol.mjs';
const E=createRequire(import.meta.url)('../../../contracts/node_modules/ethers'),holder='0x1111111111111111111111111111111111111111',other='0x2222222222222222222222222222222222222222',cpus=['0x3333333333333333333333333333333333333333','0x4444444444444444444444444444444444444444'],code='0x123456';
function fixture({sizes=[12356],ids=[3057]}={}){
  const calls=[],catalog=new TapeSendMainnetCatalog(E,{provider:{getCode:async()=>code},chainId:56}),snapshot={block:50,blockHash:E.id('pinned'),chainId:56,holder,ownedProcessors:sizes.map((_,i)=>({circuits:cpus[i],cpuIndex:i,balance:'1'}))};
  catalog.config={...catalog.config,circuitCodehash:E.keccak256(code)};catalog.snapshot=async()=>snapshot;catalog.canonical=async()=>{};let fail=null;
  catalog.call=async(target,abi,method,args=[])=>{
    calls.push({target,abi,method,args});if(fail===method)throw Error('public RPC unavailable');const cpu=cpus.indexOf(target);
    if(method==='cpuCount')return [BigInt(sizes.length)];if(method==='cpuAt')return [cpus[args[0]]];if(method==='isCPU')return [cpus.includes(args[0])];
    if(method==='ownerOf')return [Number(args[0])===ids[cpu]?holder:other];
    if(method==='nextId')return [BigInt(sizes[cpu]+1)];
    if(method==='keyFor')return [{current:holder,opened:true,usable:false,key:E.ZeroHash,container:other,endpoint:E.id(args.join(':')),keyIndex:0n,version:0n,suite:1n,chains:7n}];
    throw Error('unexpected call '+method);
  };
  catalog.batch=async(items,block)=>{assert.equal(block,50);return Promise.all(items.map(i=>catalog.call(i.target,i.abi,i.method,i.args)))};
  catalog.ownedStatus=async()=>snapshot;
  return {catalog,calls,snapshot,fail:method=>{fail=method}};
}
test('bounded pages continue past 512 and resolve owned 3057.0; keyFor reads only a positive match',async()=>{
  const f=fixture();let offset=0,result;
  for(let page=0;page<6;page++){result=await f.catalog.discoverOwned(holder,{startOffset:offset,status:f.snapshot});assert(result.checkedIds<=512);if(page<5){assert.equal(result.tokens.length,0);assert.equal(result.scanExhausted,false);assert.equal(result.nextOffset,offset+512)}offset=result.nextOffset}
  assert.equal(result.tokens[0].tokenId,'3057');assert.equal(result.tokens[0].cpuIndex,0);assert.equal(result.tokens[0].opened,true);assert.equal(result.tokens[0].usable,false);assert.equal(result.discoveryComplete,true);assert.equal(result.nextOffset,null);assert.equal(f.calls.filter(c=>c.method==='keyFor').length,1);
});
test('cursor crosses processor boundaries and knows the whole remaining range',async()=>{
  const f=fixture({sizes:[100,900],ids:[10,800]});const a=await f.catalog.discoverOwned(holder,{maxIds:100,maxResults:1,status:f.snapshot});assert.equal(a.tokens[0].tokenId,'10');assert.equal(a.nextOffset,100);assert.equal(a.scanExhausted,false);
  const b=await f.catalog.discoverOwned(holder,{startOffset:612,status:f.snapshot});assert.equal(b.tokens[0].cpuIndex,1);assert.equal(b.tokens[0].tokenId,'800');assert.equal(b.scanExhausted,true);assert.equal(b.scannedIds,1000);assert.equal(b.nextOffset,null);
});
test('exhausted or failed lookup is not proof of missing ownership',async()=>{
  const f=fixture();const a=await f.catalog.discoverOwned(holder,{startOffset:12300,status:f.snapshot});assert.equal(a.tokens.length,0);assert.equal(a.scanExhausted,true);assert.equal(a.nextOffset,null);assert.notEqual(a.state,'missing');f.fail('ownerOf');await assert.rejects(()=>f.catalog.discoverOwned(holder,{status:f.snapshot}),/RPC/);
});
test('known locator takes the positive path, verifies owner/code/factory/index, no global balance scan',async()=>{
  const f=fixture(),t=await f.catalog.resolveLocator('3057.0'),s=await f.catalog.knownOwnedStatus(holder,[t]);assert.equal(s.state,'needs-activation');assert.equal(s.endpoint.tokenId,'3057');assert.equal(s.verifiedScope,'specified-owned-containers');assert.equal(f.calls.filter(c=>c.method==='balanceOf').length,0);
  await assert.rejects(()=>f.catalog.knownOwnedStatus(other,[t]),/属于/);await assert.rejects(()=>f.catalog.knownOwnedStatus(holder,[{...t,cpuIndex:1}]),/不匹配/);
  for(const locator of ['3057','0.0','3057.9','-1.0','3057.0.0','1e3.0',((1n<<256n)).toString()+'.0'])await assert.rejects(()=>f.catalog.resolveLocator(locator));
});
test('only nonexistent ownerOf may fail in multicall; malformed and other failed reads fail closed',async()=>{
  const catalog=new TapeSendMainnetCatalog(E,{provider:{},chainId:56,multicallCodehash:E.keccak256(code)}),it=new E.Interface(setupABI.multi);let mode='burned';
  catalog.provider={getCode:async()=>code,send:async(method,params)=>{assert.equal(method,'eth_call');const rows=it.parseTransaction(params[0]).args[0].map((call,i)=>({success:i>0,returnData:i>0?catalog.interfaces.circuit.encodeFunctionResult('ownerOf',[holder]):'0x'}));if(mode==='malformed')rows[1].returnData='0x';return it.encodeFunctionResult('aggregate3',[rows])}};
  const items=[1,2].map(id=>({target:cpus[0],abi:'circuit',method:'ownerOf',args:[id],allowMissing:true})),rows=await catalog.batch(items,50);assert.equal(rows[0],null);assert.equal(rows[1][0],holder);
  await assert.rejects(()=>catalog.batch([{...items[0],allowMissing:false}],50));await assert.rejects(()=>catalog.batch([{...items[0],method:'balanceOf',args:[holder]}],50));mode='malformed';await assert.rejects(()=>catalog.batch(items,50));
});
