// Tests HTTP gates against an isolated synthetic server; no RPC or mainnet signer.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startServer} from '../src/server.mjs';
const E=createRequire(import.meta.url)('../../../contracts/node_modules/ethers');
const buyer=E.Wallet.createRandom(),seller=E.Wallet.createRandom(),outsider=E.Wallet.createRandom();
const origin='https://tapeflow.world',id='TF-000000000000CA56';
let preparations=0;
const config={mode:'mainnet',contract:seller.address,defaultArbiter:outsider.address,feeRecipient:outsider.address};
const chain={config:{56:config},public:()=>config,prepare:async(o,agreement)=>{preparations++;return {agreement,digest:E.id('isolated fake funding packet'),signatures:{}}},contract:()=>({inboxPublicKey:async()=>E.id('isolated arbiter public key')})};
const server=await startServer({port:0,directory:await fs.mkdtemp(path.join(os.tmpdir(),'tapeflow-canary-funding-')),chain,publicOrigin:origin,canaryWallets:[buyer.address,seller.address],fundingEnabled:true,evidenceRecoveryIntervalMs:3600000});
const call=(method,route,body,headers={})=>new Promise((resolve,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port:server.server.address().port,path:route,method,headers:{Host:'tapeflow.world',Origin:origin,'Content-Type':'application/json',Connection:'close',...headers}},res=>{
    const chunks=[];res.on('data',v=>chunks.push(v));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,json:()=>JSON.parse(Buffer.concat(chunks).toString())}));
  });req.on('error',reject);req.end(body?JSON.stringify(body):undefined);
});
try {
  const meta=(await call('GET','/api/meta')).json();assert(meta.canary&&meta.fundingEnabled&&!meta.demo&&!meta.tapeSendSetup.realPurchasesEnabled);
  assert.equal((await call('GET','/api/orders')).status,401);
  assert.equal((await call('POST','/api/auth/challenge',{wallet:outsider.address,chainId:56,publicKey:E.id('outsider public identity')})).status,403);
  const challenge=(await call('POST','/api/auth/challenge',{wallet:buyer.address,chainId:56,publicKey:E.id('buyer identity')})).json();
  const login=await call('POST','/api/auth/verify',{id:challenge.id,signature:await buyer.signMessage(challenge.text)});assert.equal(login.status,200);
  const Cookie=login.headers['set-cookie'][0].split(';')[0];
  server.store.data.orders[id]={id,chainId:56,creator:buyer.address,buyer:buyer.address,seller:seller.address,escrowMode:'single',version:2,rulesHash:E.id('unchanged synthetic rules'),rulesCipher:'0x'+'ab'.repeat(40),frozen:true,cancelled:false,joined:true,approvals:{},envelopes:{[buyer.address.toLowerCase()]:'0x'+'bc'.repeat(40),[seller.address.toLowerCase()]:'0x'+'cd'.repeat(40)}};
  const request={agreement:{token:E.ZeroAddress,amount:'10000000000000',arbiterReward:'10000000000',arbiter:outsider.address}};
  const prepare=a=>call('POST','/api/orders/'+id+'/funding/prepare',a,{Cookie});
  const initialTerms=JSON.stringify({version:server.store.data.orders[id].version,rulesHash:server.store.data.orders[id].rulesHash,rulesCipher:server.store.data.orders[id].rulesCipher});
  assert.equal((await prepare({agreement:{...request.agreement,amount:'100000000000001'}})).status,400);
  assert.equal((await prepare({agreement:{...request.agreement,arbiterReward:'100000000000001'}})).status,400);
  assert.equal((await prepare({agreement:{...request.agreement,sellerDeposit:'100000000000001'}})).status,400);
  assert.equal((await prepare({agreement:{...request.agreement,token:outsider.address}})).status,400);
  assert.equal((await prepare({agreement:{...request.agreement,token:'0x55d398326f99059ff775485246999027b3197955',amount:'1000000000000000001'}})).status,400);
  assert.equal(preparations,0,'Oversized or unapproved token requests stop before chain preparation');
  server.store.data.orders[id].chainId=196;assert.equal((await prepare(request)).status,403);server.store.data.orders[id].chainId=56;
  assert.equal((await call('POST','/api/orders/'+id+'/funding/prepare',request,{Cookie,Origin:'https://evil.example'})).status,403);
  assert.equal((await prepare(request)).status,200);assert.equal(preparations,1);
  const o=server.store.data.orders[id];assert.equal(JSON.stringify({version:o.version,rulesHash:o.rulesHash,rulesCipher:o.rulesCipher}),initialTerms);
  assert(!o.chainState,'A saved funding packet is not chain funding');
  console.log(JSON.stringify({passed:true,walletWhitelist:true,nativeCaps:true,tokenAllowlistAndCaps:true,networkAndOriginGuards:true,existingRulesPreserved:true,mainnetTransactions:0}));
} finally {await server.close()}
