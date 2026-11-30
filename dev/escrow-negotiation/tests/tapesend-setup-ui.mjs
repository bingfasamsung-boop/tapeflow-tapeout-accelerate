// Synthetic UI only. No external RPC, wallet transaction or secret exists here.
import http from 'node:http';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require('C:/Users/Admin/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'),root=path.resolve(import.meta.dirname,'../public'),evidence=await fs.mkdtemp(path.join(os.tmpdir(),'tapeflow-setup-dual-ui-'));
const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost'),file=path.resolve(root,'.'+url.pathname);assert(file.startsWith(root+path.sep));let data=await fs.readFile(file);if(url.pathname==='/index.html')data=Buffer.from(data.toString().replace(/<script[^>]*>[\s\S]*?<\/script>/g,''));res.setHeader('Content-Type',path.extname(file)==='.html'?'text/html':path.extname(file)==='.css'?'text/css':'text/javascript');res.end(data)}catch{res.writeHead(404);res.end()}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
try{
  await page.goto('http://127.0.0.1:'+server.address().port+'/index.html');
  await page.evaluate(async()=>{
    const {initTapeSendSetup}=await import('/tapesend-setup.mjs'),$=id=>document.getElementById(id),node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
    const state={meta:{tapeSendSetup:{enabled:false,mode:'mainnet-isolated'}},wallet:'0x1111111111111111111111111111111111111111',identity:{secretKey:'0x'+'11'.repeat(32)},chainId:56,order:null};
    window.fixture={errors:[],state};window.fixture.setup=initTapeSendSetup({s:state,E:{formatEther:()=>''},$,api:async()=>{throw Error('Unexpected API call in synthetic test')},node,toast:()=>{},handle:fn=>async()=>{try{await fn()}catch(e){window.fixture.errors.push(e.message)}},render:async()=>{},signTyped:async()=>{throw Error('No synthetic wallet should be requested')}});
    // Represent the observed root-owned failure without creating a wallet.
    $('tapesend-separate-field').hidden=false;window.fixture.loads=0;
    const original=$('tapesend-separate-account').onchange;$('tapesend-separate-account').onchange=async()=>{window.fixture.loads++;await original()};
    try{await window.fixture.setup.open()}catch(e){window.fixture.errors.push(e.message)}
  });
  assert.equal(await page.locator('#tapesend-setup-accept').innerText(),'请重新检测');assert(await page.locator('#tapesend-setup-accept').isDisabled());
  await page.locator('#tapesend-main-mode').check();await page.waitForFunction(()=>document.getElementById('tapesend-setup-state').textContent.includes('尚未开放'));assert.equal(await page.locator('#tapesend-setup-accept').innerText(),'待钱包适配验收');assert(await page.locator('#tapesend-setup-accept').isDisabled());
  await page.locator('#tapesend-isolated-mode').check();await page.waitForFunction(()=>document.getElementById('tapesend-setup-state').textContent.includes('未启用容器购买'));
  await page.evaluate(()=>document.getElementById('tapesend-separate-field').hidden=false);await page.locator('#tapesend-separate-account').check();await page.waitForFunction(()=>window.fixture.loads===1);
  await page.evaluate(()=>document.getElementById('tapesend-separate-field').hidden=false);const box=await page.locator('#tapesend-separate-account').boundingBox();assert(box.width<=18&&box.height<=18);
  for(const width of [390,768,1440]){await page.setViewportSize({width,height:1000});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:path.join(evidence,'setup-'+width+'.png'),fullPage:true})}
  assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,syntheticUi:true,errorNoLongerStuckChecking:true,checkboxRefreshesAutomatically:true,mainWalletGatedNoPurchase:true,responsive:true,evidence,mainnetTransactions:0}));
}finally{await browser.close();await new Promise(r=>server.close(r))}
