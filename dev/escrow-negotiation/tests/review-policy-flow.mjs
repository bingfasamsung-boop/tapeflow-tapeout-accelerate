// Isolated real EVM + browser workflow; demo identities/test assets only.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {bootstrap} from '../src/bootstrap-local-chain.mjs';
import {startServer} from '../src/server.mjs';
import {EscrowChain} from '../src/chain.mjs';
import {createEscrowKeeper} from '../src/escrow-keeper.mjs';
const base=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),require=createRequire(import.meta.url),E=require(path.resolve(base,'../../contracts/node_modules/ethers'));
const {chromium}=require('C:/Users/Admin/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'tapeflow-review-policy-flow-')),listener=net.createServer();await new Promise(r=>listener.listen(0,'127.0.0.1',r));const port=listener.address().port;await new Promise(r=>listener.close(r));
const rpcUrl='http://127.0.0.1:'+port,child=spawn(process.execPath,['node_modules/hardhat/internal/cli/cli.js','node','--hostname','127.0.0.1','--port',String(port)],{cwd:path.resolve(base,'../../contracts'),windowsHide:true,stdio:'ignore'});let server,browser,chain;
try{
  for(let i=0;i<100;i++){try{const r=await fetch(rpcUrl,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_chainId',params:[]})});if((await r.json()).result==='0x7a69')break}catch{}await new Promise(r=>setTimeout(r,100));if(i===99)throw new Error('node start failed')}
  await bootstrap({directory:temp,rpcUrl});chain=await EscrowChain.open(temp);server=await startServer({port:0,directory:temp,demo:true,chain});
  browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});const errors=[],meta=await(await fetch(server.origin+'/api/meta')).json();
  async function pageFor(index,logical=56){const ctx=await browser.newContext({viewport:{width:1440,height:1000}}),page=await ctx.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>new URL(r.request().url()).origin===server.origin?r.continue():r.abort());await page.goto(server.origin);await page.waitForFunction(()=>window.TapeFlowLocalRoomReady);await page.locator('#chain').selectOption(String(logical));await page.locator('#demo-wallet').selectOption(String(index));await page.locator('#connect-demo').click();await page.waitForFunction(()=>!document.getElementById('logout').hidden&&!document.getElementById('connect-demo').disabled);return page}
  async function modal(page){await page.locator('#confirm-dialog').waitFor({state:'visible'});await page.locator('#action-accept').click();await page.locator('#confirm-dialog').waitFor({state:'hidden'})}
  async function enter(page,id){await page.locator('#lookup').fill(id);await page.locator('#lookup-form button').click();await page.waitForFunction(id=>document.getElementById('room-number').textContent.startsWith(id),id)}
  async function state(page,text){await page.waitForFunction(t=>document.getElementById('room-state').textContent===t,text)}
  const keeper=createEscrowKeeper({chain,signerForChain:async id=>chain.provider(id).getSigner(8),logger:{log(){},warn(m){throw new Error(m)}}});
  const cases=[];
  for(const [logical,dual,mode,manual]of [[56,false,0,false],[56,false,0,true],[56,true,0,true],[196,true,1,true],[196,true,1,false],[56,true,2,true]]){
    console.log('Checking review UI',logical,dual,mode,manual);
    const b=await pageFor(0,logical),s=await pageFor(1,logical);assert(meta.funding[logical].supportsManualReview&&meta.doubleFunding[logical].supportsManualReview);
    await b.locator(dual?'#start-create-double':'#start-create').click();await b.locator('#expected-wallet').fill(meta.demoWallets[1].address);await b.locator('#create-form .primary').click();await b.locator('#rules-dialog').waitFor({state:'visible'});
    assert.equal(await b.locator('#rule-review').inputValue(),'5');assert.equal(await b.locator('#rule-manual-review').isChecked(),false);assert.equal(await b.locator('#rule-manual-review').isEnabled(),true);
    assert.equal(await b.locator('#rule-review-warning').evaluate(el=>getComputedStyle(el).color),'rgb(189, 53, 69)');
    assert((await b.locator('#rule-review-warning').textContent()).includes(dual?'退回双方本金':'自动放款给卖家'));
    if(dual){await b.locator('#rule-completion').selectOption(String(mode));if(mode===2)await b.locator('#rule-completion-terms').fill('甲方支付乙方 4 BEM，剩余本金各自退回，必须双方同意。')}
    if(manual){await b.locator('#rule-manual-review').check();assert.equal(await b.locator('#rule-review').isDisabled(),true);assert((await b.locator('#rule-review-warning').textContent()).includes('不会因等待时间自动放款'));await b.locator('#rule-manual-review').uncheck();assert.equal(await b.locator('#rule-review').isEnabled(),true);assert.equal(await b.locator('#rule-review').inputValue(),'5');await b.locator('#rule-manual-review').check()}
    await b.locator('#rule-amount').fill('10');if(dual)await b.locator('#rule-seller-deposit').fill('3');await b.locator('#rule-days').fill('1');
    for(const width of [390,768,1440]){await b.setViewportSize({width,height:1000});assert(await b.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))}
    await b.screenshot({path:path.join(temp,'rules-'+logical+'-'+dual+'-'+mode+'-'+manual+'.png'),fullPage:true});
    await b.locator('#save-rules').click();await b.locator('#rules-dialog').waitFor({state:'hidden'});const id=(await b.locator('#room-number').textContent()).split(' · ')[0];await enter(s,id);
    if(manual){assert((await b.locator('#rules').textContent()).includes('需买家确认放款，无验收期'));await b.locator('#edit-rules').click();await b.locator('#rules-dialog').waitFor({state:'visible'});assert(await b.locator('#rule-manual-review').isChecked());assert(await b.locator('#rule-review').isDisabled());await b.locator('[data-close=rules-dialog]').click()}
    for(const page of [b,s]){await page.locator('#confirm-rules').click();await page.locator('#confirm-dialog').waitFor({state:'visible'});if(manual)assert((await page.locator('#action-text').textContent()).includes('无验收期'));await modal(page)}
    for(const page of [b,s]){await page.waitForFunction(()=>document.getElementById('fund-order').textContent==='同意资金担保');await page.locator('#fund-order').click();await modal(page)}
    const o=server.store.data.orders[id];assert.equal(o.funding.agreement.reviewSeconds,manual?0:432000);
    const deposit=async page=>{await page.waitForFunction(()=>/锁定买家|锁定卖家|按已确认规则付款/.test(document.getElementById('fund-order').textContent));await page.locator('#fund-order').click();await modal(page)};
    await deposit(b);if(dual){await state(s,'等待双方锁款');await deposit(s)}await state(b,'资金已锁定');await state(s,'资金已锁定');
    if(dual&&mode===1&&manual){await b.locator('#release-order').click();await modal(b);assert.equal(server.store.data.orders[id].chainState.status,1)}
    s.once('dialog',d=>d.accept('已提交约定的交付证明'));await s.locator('#deliver-order').click();await modal(s);await state(b,'已交付 · 待验收');
    if(manual){await b.waitForFunction(()=>document.getElementById('funding-actions').textContent.includes('无验收期'));assert.equal(server.store.data.orders[id].chainState.reviewDeadline,0);assert.equal(server.store.data.orders[id].chainState.buyerConfirmationRequired,true);assert.equal(await b.locator('#finalize-order').count(),0);await b.waitForFunction(()=>document.getElementById('chat').textContent.includes('无验收期，不会自动放款'));}
    cases.push({b,s,id,logical,dual,mode,manual});console.log('review creation+delivery passed',logical,dual?'double':'single',mode,manual?'manual':'5-day');
  }
  await chain.provider(56).send('evm_increaseTime',[40*86400]);await chain.provider(56).send('evm_mine',[]);await keeper.cycle();
  for(const {b,s,id,logical,dual,mode,manual}of cases){
    await enter(b,id);
    if(manual){assert.equal(server.store.data.orders[id].chainState.status,2);assert.equal(await b.locator('#finalize-order').count(),0);assert(!(await b.locator('#funding-actions').textContent()).includes('1970'));if(mode===2){await b.locator('#request-partial-settlement').click();await b.locator('#settlement-payment').fill('4');await b.locator('#settlement-dialog button[type=submit]').click();await modal(b);await enter(s,id);await s.locator('#accept-settlement').click();await modal(s);await state(b,'部分付款已结算 · 订单已结束')}else{await b.locator('#release-order').click();await modal(b);await b.waitForFunction(()=>document.getElementById('order-completed-banner')!==null);assert.equal(server.store.data.orders[id].chainState.status,3)}}else{await b.locator('#order-completed-banner').waitFor();assert.equal(server.store.data.orders[id].chainState.status,3);}
    await b.context().close();await s.context().close();console.log('review settlement passed',logical,dual?'double':'single',mode,manual?'manual':'5-day');
  }
  assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,defaultFiveDays:true,bothEscrowTypes:true,manualKeeperSkip:true,manualRequiresBuyer:true,automaticModeStillSettles:true,modeAwareRedWarning:true,ruleAndFundingSignatureBound:true,responsive:true,mainnetTransactions:0,websiteUploads:0,evidence:temp}));
}finally{await browser?.close();await server?.close();for(const p of chain?.providers.values()||[])await p.destroy();child.kill()}
