import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {createMerchantServer} from '../src/server.mjs';
const E=createRequire(new URL('../../../contracts/package.json',import.meta.url))('ethers'),A=createRequire(import.meta.url)('../../../web/advanced-core.js')(E);
const payer='0x1111111111111111111111111111111111111111',recipient='0x2222222222222222222222222222222222222222',hub='0x3333333333333333333333333333333333333333',txHash='0x'+'a'.repeat(64),blockHash='0x'+'b'.repeat(64);
const iface=new E.Interface(['event Payment(address indexed payer,address indexed recipient,address indexed token,uint256 amount,bytes32 referenceId,address policy)']);
function provider(){const log=iface.encodeEventLog(iface.getEvent('Payment'),[payer,recipient,E.ZeroAddress,100n,E.id('ORDER_1'),E.ZeroAddress]);return{getNetwork:async()=>({chainId:56n}),getCode:async()=>'0x6000',getBlockNumber:async()=>110,getBlock:async n=>({number:n==='latest'?99:n,hash:blockHash,timestamp:1000}),getTransaction:async()=>({to:hub,from:payer,value:100n}),getTransactionReceipt:async()=>({status:1,blockNumber:100,blockHash,hash:txHash,logs:[{address:hub,...log}]})}}
test('receipt verification rejects reorgs, failed txs, wrong recipients and insufficient confirmations',async()=>{
  const p=provider(),o={chainId:56,txHash,recipient,token:E.ZeroAddress,minimumAmount:100n,hub,referenceId:E.id('ORDER_1'),confirmations:2};assert.equal((await A.verifyTransfer(p,o)).amount,'100');
  await assert.rejects(A.verifyTransfer(p,{...o,recipient:payer}));await assert.rejects(A.verifyTransfer(p,{...o,referenceId:E.id('ORDER_2')}));await assert.rejects(A.verifyTransfer(p,{...o,confirmations:12}));
  await assert.rejects(A.verifyTransfer({...p,getBlock:async()=>({hash:'0x'+'c'.repeat(64)})},o),/重组/);
  await assert.rejects(A.verifyTransfer({...p,getTransactionReceipt:async()=>({status:0})},o));
});
test('privacy quote checks the encoded recipient and rejects substituted payment data',()=>{
  const data=E.AbiCoder.defaultAbiCoder().encode(['address','address','uint256'],[recipient,hub,100n]);
  const input={relayFeeBPS:'100',withdrawal:{processooor:hub,data},feeCommitment:{withdrawalData:data,asset:E.ZeroAddress,amount:'100',expiration:'2000',extraGas:'0'}};
  const expected={entrypoint:hub,asset:E.ZeroAddress,recipient,amount:100n,fixedFeeBPS:100,now:1000};
  assert.equal(A.privacyQuote(input,expected).feeBPS,100);
  assert.throws(()=>A.privacyQuote(input,{...expected,recipient:payer}));
  assert.throws(()=>A.privacyQuote(input,{...expected,asset:recipient}));
  assert.throws(()=>A.privacyQuote(input,{...expected,amount:200n}));
  assert.throws(()=>A.privacyQuote(input,{...expected,now:2001}));
  const bad=E.AbiCoder.defaultAbiCoder().encode(['address','address','uint256'],[payer,hub,100n]);
  assert.throws(()=>A.privacyQuote({...input,withdrawal:{processooor:hub,data:bad},feeCommitment:{...input.feeCommitment,withdrawalData:bad}},expected));
  assert.throws(()=>A.privacyQuote({...input,relayFeeBPS:'501'},expected));
});
test('durable idempotent orders and signed webhook retries survive server restarts',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'tapeflow-merchant-test-')),file=path.join(dir,'orders.json'),apiKey='local_test_key_only_1234567890',secret='local_webhook_secret_1234567890';let attempts=0,seen=[];
  const spec={provider:provider(),chainId:56,hub,apiKey,dataFile:file,publicUrl:'https://tapeflow.world/',confirmations:2,webhookUrl:'https://merchant.invalid/webhook',webhookSecret:secret,clock:()=>1100,fetcher:async(_url,request)=>{seen.push(request);return{ok:++attempts>1}}};
  let app=createMerchantServer(spec);await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port,headers={'Content-Type':'application/json',Authorization:'Bearer '+apiKey};
  t.after(()=>app.server.close());
  assert.equal((await fetch(base+'/v1/orders/ORDER_1')).status,401);
  const order={reference:'ORDER_1',recipient,amount:'0.0000000000000001'};
  assert.equal((await fetch(base+'/v1/orders',{method:'POST',headers,body:JSON.stringify(order)})).status,201);
  assert.equal((await fetch(base+'/v1/payments/verify',{method:'POST',headers,body:JSON.stringify({reference:'ORDER_1',txHash})})).status,200);
  await app.deliver();await new Promise(r=>app.server.close(r));
  app=createMerchantServer({...spec,clock:()=>1200});await app.deliver();assert.equal(attempts,2);
  const h=seen[1].headers;assert.equal(h['X-TapeFlow-Signature'],crypto.createHmac('sha256',secret).update(h['X-TapeFlow-Timestamp']+'.'+seen[1].body).digest('hex'));
  await app.deliver();assert.equal(attempts,2);
  const stored=JSON.parse(await fs.readFile(file,'utf8'));assert.equal(stored.orders.ORDER_1.status,'paid');assert.equal(stored.outbox[0].deliveredAt,1200);
});
