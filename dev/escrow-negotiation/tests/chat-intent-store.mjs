// Isolated browser storage test. No wallet extension, keys, RPC or broadcasts.
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {readFile,mkdtemp} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),{chromium}=require('C:/Users/Admin/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const source=new URL('../public/chat-intent-store.mjs',import.meta.url),profile=await mkdtemp(path.join(os.tmpdir(),'tapeflow-chat-journal-'));
const server=createServer(async(req,res)=>{
  if(req.url==='/chat-intent-store.mjs'){res.setHeader('content-type','text/javascript');res.end(await readFile(source))}
  else if(req.url==='/'){res.setHeader('content-type','text/html');res.end('<!doctype html><title>Isolated chat intent journal test</title>')}
  else{res.writeHead(404);res.end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;let browser;
const launch=()=>chromium.launchPersistentContext(profile,{headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const attach=async page=>{await page.goto(origin);await page.evaluate(async()=>{
  const {openBrowserIntentStore}=await import('/chat-intent-store.mjs');window.store=await openBrowserIntentStore({chainId:196,account:'0x1111111111111111111111111111111111111111'});
})};
try{
  browser=await launch();const a=await browser.newPage(),b=await browser.newPage();await Promise.all([attach(a),attach(b)]);
  // Both tabs attempt to reserve nonce zero; the synchronous IDB transaction
  // sees the other tab's completed commit, not a stale read taken earlier.
  const results=await Promise.all([a,b].map((page,i)=>page.evaluate(i=>window.store.mutate(rows=>{
    if(rows.some(x=>x.nonce===0))throw Error('nonce already reserved');
    const entry={nonce:0,messageKey:'fixture-'+i,rawTransaction:'ciphertext-only-fixture'};
    return {rows:[...rows,entry],result:entry};
  }).then(()=>true,()=>false),i)));
  assert.equal(results.filter(Boolean).length,1);assert.equal((await a.evaluate(()=>window.store.read())).length,1);
  const saved=await a.evaluate(()=>window.store.read());await browser.close();browser=await launch();const restarted=await browser.newPage();await attach(restarted);
  assert.deepEqual(await restarted.evaluate(()=>window.store.read()),saved);
  await assert.rejects(()=>restarted.evaluate(()=>window.store.mutate(rows=>{rows.push({nonce:1});throw Error('abort before commit')})));
  assert.deepEqual(await restarted.evaluate(()=>window.store.read()),saved);
  const other=await restarted.evaluate(async()=>{
    const {openBrowserIntentStore}=await import('/chat-intent-store.mjs');const separate=await openBrowserIntentStore({chainId:56,account:'0x1111111111111111111111111111111111111111'});return separate.read();
  });assert.deepEqual(other,[]);
  console.log(JSON.stringify({passed:true,persistentAcrossBrowserRestart:true,crossTabNonceSerialized:true,failedCommitDoesNotPersist:true,separateChainNamespaces:true,mainnetTransactions:0,profile}));
}finally{await browser?.close();await new Promise(r=>server.close(r))}
