import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startServer} from '../src/server.mjs';
const E=createRequire(import.meta.url)('../../../contracts/node_modules/ethers'),wallet=E.Wallet.createRandom(),other=E.Wallet.createRandom(),origin='https://tapeflow.world';
const server=await startServer({port:0,directory:await fs.mkdtemp(path.join(os.tmpdir(),'tapeflow-mainnet-origin-')),chain:null,publicOrigin:origin,canaryWallets:[wallet.address,other.address]});
const call=(method,route,body,headers={})=>new Promise((resolve,reject)=>{const req=http.request({hostname:'127.0.0.1',port:server.server.address().port,path:route,method,headers:{Host:'tapeflow.world',Origin:origin,'Content-Type':'application/json',Connection:'close',...headers}},res=>{const chunks=[];res.on('data',v=>chunks.push(v));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,json:()=>JSON.parse(Buffer.concat(chunks).toString())}))});req.on('error',reject);req.end(body?JSON.stringify(body):undefined)});
try{
  const pre=await call('OPTIONS','/api/auth/challenge',null,{'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type'});
  assert.equal(pre.status,204);assert.equal(pre.headers['access-control-allow-origin'],origin);assert.equal(pre.headers['access-control-allow-credentials'],'true');
  assert.equal((await call('OPTIONS','/api/meta',null,{Origin:'https://evil.example','Access-Control-Request-Method':'POST'})).status,403);
  assert.equal((await call('OPTIONS','/api/meta',null,{'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'x-arbitrary'})).status,403);
  assert.equal((await call('POST','/api/auth/challenge',{wallet:E.Wallet.createRandom().address,chainId:56,publicKey:E.id('key')})).status,403);
  const challenge=(await call('POST','/api/auth/challenge',{wallet:wallet.address,chainId:56,publicKey:E.id('key')})).json();
  const verified=await call('POST','/api/auth/verify',{id:challenge.id,signature:await wallet.signMessage(challenge.text)});
  assert.equal(verified.status,200);assert(verified.headers['set-cookie'][0].includes('SameSite=Strict'));assert(verified.headers['set-cookie'][0].includes('Secure'));assert.equal(verified.headers['access-control-allow-origin'],origin);
  const foreign=await call('GET','/api/meta',null,{Origin:'https://evil.example'});assert.equal(foreign.headers['access-control-allow-origin'],undefined);
  console.log(JSON.stringify({passed:true,exactOriginCors:true,credentials:true,unsafePreflightRejected:true,canaryWalletGate:true,mainnetTransactions:0}));
}finally{await server.close()}
