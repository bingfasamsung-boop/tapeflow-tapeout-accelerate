import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createRequire} from 'node:module';
import {startServer} from '../src/server.mjs';
const require=createRequire(import.meta.url),E=require('../../../contracts/node_modules/ethers'),directory=await fs.mkdtemp(path.join(os.tmpdir(),'tapeflow-origin-')),origin='https://escrow.tapeflow.world',instance=await startServer({port:0,directory,demo:false,chain:null,publicOrigin:origin}),local='http://127.0.0.1:'+instance.server.address().port;
// Simulate the trusted loopback reverse proxy, including its explicit Host header.
const call=(route,body,headers={})=>new Promise((resolve,reject)=>{
  const request=http.request(local+route,{method:body?'POST':'GET',headers:{Host:'escrow.tapeflow.world',Origin:origin,'Content-Type':'application/json',Connection:'close',...headers}},response=>{
    const chunks=[];response.on('data',chunk=>chunks.push(chunk));response.on('end',()=>resolve({status:response.statusCode,headers:{get:name=>{const value=response.headers[name.toLowerCase()];return Array.isArray(value)?value.join('; '):value}},json:async()=>JSON.parse(Buffer.concat(chunks).toString())}));response.on('error',reject);
  });request.on('error',reject);request.end(body?JSON.stringify(body):undefined);
});
try{
  assert.equal((await call('/api/meta',null,{Host:new URL(local).host})).status,403);
  assert.equal((await call('/api/auth/challenge',{}, {Origin:'https://evil.example'})).status,403);
  assert.equal((await call('/deploy')).status,404);
  assert.equal((await call('/api/deploy/package')).status,404);
  const w=E.Wallet.createRandom(),c=await(await call('/api/auth/challenge',{wallet:w.address,chainId:56,publicKey:E.id('synthetic public key')})).json();
  const verified=await call('/api/auth/verify',{id:c.id,signature:await w.signMessage(c.text)});
  assert.equal(verified.status,200);const cookie=verified.headers.get('set-cookie');assert(cookie.startsWith('__Host-tf_room='));for(const flag of ['HttpOnly','Secure','SameSite=Strict','Path=/'])assert(cookie.includes(flag));
  assert(verified.headers.get('content-security-policy').includes("frame-ancestors 'none'"));assert(verified.headers.get('strict-transport-security').includes('max-age='));
  console.log(JSON.stringify({passed:true,httpsOriginValidated:true,secureHostCookie:true,csrfRejected:true,localDeploymentToolHidden:true,mainnetTransactions:0}));
}finally{await instance.close()}
