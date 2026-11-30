// Real local EVM + real application UI. Synthetic identities; no external RPC.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {bootstrap} from '../src/bootstrap-local-chain.mjs';
import {startServer} from '../src/server.mjs';
import {EscrowChain} from '../src/chain.mjs';
const require=createRequire(import.meta.url),{chromium}=require('C:/Users/Admin/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'),E=require('../../../contracts/node_modules/ethers');
const directory=await fs.mkdtemp(path.join(os.tmpdir(),'tapeflow-evidence-recovery-')),listener=net.createServer();await new Promise(r=>listener.listen(0,'127.0.0.1',r));const rpcPort=listener.address().port;await new Promise(r=>listener.close(r));const rpcUrl='http://127.0.0.1:'+rpcPort;
const child=spawn(process.execPath,['node_modules/hardhat/internal/cli/cli.js','node','--hostname','127.0.0.1','--port',String(rpcPort)],{cwd:new URL('../../../contracts',import.meta.url),windowsHide:true,stdio:'ignore'});
let server,browser,chain;const errors=[],cases=[];
const wait=async fn=>{for(let i=0;i<200;i++){if(await fn())return;await new Promise(r=>setTimeout(r,100))}throw Error('recovery timeout')};
try{
  await wait(async()=>{try{return (await(await fetch(rpcUrl,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_chainId',params:[]})})).json()).result==='0x7a69'}catch{return false}});
  await bootstrap({directory,rpcUrl});chain=await EscrowChain.open(directory);server=await startServer({port:0,directory,demo:true,chain,evidenceRecoveryIntervalMs:100});browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  const meta=await(await fetch(server.origin+'/api/meta')).json();
  async function pageFor(index,logical){const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();page.setDefaultTimeout(25000);page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>new URL(r.request().url()).origin===server.origin?r.continue():r.abort());await page.goto(server.origin);await page.waitForFunction(()=>window.TapeFlowLocalRoomReady);await page.locator('#chain').selectOption(String(logical));await page.locator('#demo-wallet').selectOption(String(index));await page.locator('#connect-demo').click();await page.waitForFunction(()=>!document.getElementById('logout').hidden&&!document.getElementById('connect-demo').disabled);return page}
  async function modal(page){await page.locator('#confirm-dialog').waitFor({state:'visible'});await page.locator('#action-accept').click();await page.locator('#confirm-dialog').waitFor({state:'hidden'})}
  async function enter(page,id){await page.locator('#lookup').fill(id);await page.locator('#lookup-form button').click();await page.waitForFunction(id=>document.getElementById('room-number').textContent.startsWith(id),id)}
  const stable=o=>JSON.stringify({rulesHash:o.rulesHash,rulesCipher:o.rulesCipher,version:o.version,approvals:o.approvals,funding:o.funding});
  for(const logical of [56,196])for(const mode of ['single','double']){
    console.log('Testing offline recovery '+logical+' '+mode);
    const buyer=await pageFor(0,logical),seller=await pageFor(1,logical),title='离线证据恢复 '+logical+' '+mode;
    await buyer.locator('#new-order').click();await buyer.locator('#create-mode').selectOption(mode);await buyer.locator('#expected-wallet').fill(meta.demoWallets[1].address);await buyer.locator('#create-form .primary').click();await buyer.locator('#rules-dialog').waitFor({state:'visible'});await buyer.locator('#rule-token').selectOption(E.ZeroAddress);await buyer.locator('#rule-title').fill(title);await buyer.locator('#rule-amount').fill('1');if(mode==='double')await buyer.locator('#rule-seller-deposit').fill('2');await buyer.locator('#save-rules').click();await buyer.locator('#rules-dialog').waitFor({state:'hidden'});
    const id=(await buyer.locator('#room-number').textContent()).split(' · ')[0];await enter(seller,id);await seller.waitForFunction(t=>document.getElementById('room-title').textContent===t,title);
    const text='双方离线后仍可查看的历史聊天 '+id,file=Buffer.from('加密附件原文 '+id);
    await buyer.locator('#message').fill(text);await buyer.locator('#attachment').setInputFiles({name:'evidence.txt',mimeType:'text/plain',buffer:file});await buyer.locator('#pending-file').waitFor({state:'visible'});await buyer.locator('#send-message').click();await buyer.waitForFunction(t=>document.getElementById('chat').textContent.includes(t),text);
    for(const page of [buyer,seller]){await page.locator('#confirm-rules').click();await modal(page)}
    for(const page of [buyer,seller]){await page.waitForFunction(()=>document.getElementById('fund-order').textContent==='同意资金担保');await page.locator('#fund-order').click();await modal(page)}
    await buyer.waitForFunction(()=>document.getElementById('fund-order').textContent.includes('锁定买家')||document.getElementById('fund-order').textContent.includes('按已确认规则付款'));await buyer.locator('#fund-order').click();await modal(buyer);
    if(mode==='double'){await seller.waitForFunction(()=>document.getElementById('fund-order').textContent.includes('锁定卖家'));await seller.locator('#fund-order').click();await modal(seller)}
    await buyer.waitForFunction(()=>document.getElementById('room-state').textContent==='资金已锁定');buyer.once('dialog',d=>d.accept('证据恢复专项测试'));await buyer.locator('#dispute-order').click();await modal(buyer);await buyer.waitForFunction(()=>document.getElementById('room-state').textContent==='争议仲裁中');
    const original=stable(server.store.data.orders[id]),arbiter=meta.demoWallets[2].address.toLowerCase();assert(!server.store.data.orders[id].envelopes[arbiter]);
    // Hold only encrypted-key reads so confirmed authorization is visibly pending.
    const originalContract=chain.contract.bind(chain);let blockKey=true;
    chain.contract=(chainId,runner,o)=>{const ct=originalContract(chainId,runner,o);if(runner!==undefined)return ct;return new Proxy(ct,{get(target,key){if(key==='caseKeyEnvelope')return async(...args)=>{if(blockKey)throw Error('Injected temporary RPC outage');return target.caseKeyEnvelope(...args)};return Reflect.get(target,key)}})};
    await buyer.locator('#grant-arbiter').click();await modal(buyer);await wait(()=>server.store.data.orders[id].chainState.evidenceAuthorized?.[arbiter]);assert(!server.store.data.orders[id].envelopes[arbiter]);await buyer.waitForFunction(()=>document.getElementById('grant-arbiter').textContent==='证据同步中');assert(await buyer.locator('#grant-arbiter').isDisabled());await buyer.screenshot({path:path.join(directory,'syncing-'+logical+'-'+mode+'.png'),fullPage:true});
    await seller.context().close();await buyer.context().close();blockKey=false;
    await wait(()=>Boolean(server.store.data.orders[id].envelopes[arbiter]));chain.contract=originalContract;assert.equal(stable(server.store.data.orders[id]),original);
    cases.push({id,logical,mode,title,text,file,original,arbiter});
  }
  // Simulate a persisted chain-success/backend-missing record and restart with
  // no logged-in clients. The queue must be reconstructed from durable orders.
  const last=cases.at(-1);await server.store.mutate(data=>{delete data.orders[last.id].envelopes[last.arbiter]});await server.close();server=await startServer({port:0,directory,demo:true,chain,evidenceRecoveryIntervalMs:100});await wait(()=>Boolean(server.store.data.orders[last.id].envelopes[last.arbiter]));
  for(const item of cases){const arb=await pageFor(2,item.logical);await enter(arb,item.id);await arb.waitForFunction(t=>document.getElementById('chat').textContent.includes(t),item.text);assert.equal(await arb.locator('#room-title').textContent(),item.title);await arb.locator('#resolve-order').waitFor();const download=arb.waitForEvent('download');await arb.locator('#chat button').filter({hasText:'下载附件：evidence.txt'}).click();assert.deepEqual(await fs.readFile(await(await download).path()),item.file);assert.equal(stable(server.store.data.orders[item.id]),item.original);await arb.screenshot({path:path.join(directory,'recovered-'+item.logical+'-'+item.mode+'.png'),fullPage:true});if(item===last){await arb.locator('#resolve-order').click();await arb.locator('#resolution-buyer').fill('0');await arb.locator('#resolution-reason').fill('仅本机测试：验证结案后已授权证据的恢复');await arb.locator('#resolution-dialog button[type=submit]').click();await modal(arb);await arb.waitForFunction(()=>document.getElementById('room-state').textContent==='仲裁已结算')}await arb.context().close()}
  await server.close();server=await startServer({port:0,directory,demo:true,chain,evidenceRecoveryIntervalMs:100000});await server.evidenceRecovery.stop();await server.store.mutate(data=>{delete data.orders[last.id].envelopes[last.arbiter]});await server.close();server=await startServer({port:0,directory,demo:true,chain,evidenceRecoveryIntervalMs:100});await wait(()=>Boolean(server.store.data.orders[last.id].envelopes[last.arbiter]));const completed=await pageFor(2,last.logical);await enter(completed,last.id);await completed.waitForFunction(t=>document.getElementById('chat').textContent.includes(t),last.text);assert.equal(await completed.locator('#room-state').textContent(),'仲裁已结算');assert.equal(stable(server.store.data.orders[last.id]),last.original);for(const width of [390,768,1440]){await completed.setViewportSize({width,height:1000});assert(await completed.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))}await completed.context().close();
  assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,bscAndXLayerSingleAndDouble:true,allTraderPagesClosedBeforeRecovery:true,temporaryRpcFailureRecovered:true,restartWithoutSessions:true,closedCaseRecoveredFromActualChainEvent:true,arbiterDecryptsHistoryAndDownloadsOriginalAttachment:true,originalRulesSignaturesAndFundingUnchanged:true,responsive:true,pageErrors:errors,mainnetTransactions:0,evidence:directory}));
}finally{if(browser)await browser.close();if(server)await server.close();for(const p of chain?.providers.values()||[])await p.destroy();child.kill()}
