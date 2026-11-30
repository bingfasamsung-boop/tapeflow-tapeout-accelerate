// Render-only fixtures: no wallets, signatures, transactions, or order writes.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {startServer} from '../src/server.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require('C:/Users/Admin/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const directory=await fs.mkdtemp(path.join(os.tmpdir(),'tapeflow-rules-layout-'));
const server=await startServer({port:0,directory,chain:null});
let browser;
try {
  browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  const errors=[],writes=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(!['GET','HEAD'].includes(request.method()))writes.push(request.url())});
  await page.route('**/*',route=>new URL(route.request().url()).origin===server.origin?route.continue():route.abort());
  await page.goto(server.origin);
  await page.waitForFunction(()=>window.TapeFlowLocalRoomReady);
  await page.evaluate(()=>{
    const $=id=>document.getElementById(id);
    $('rule-template').value='video';
    $('rule-title').value='宣传视频制作';
    $('rule-token').replaceChildren(new Option('BEM','fixture'));
    $('rule-amount-label').textContent='买家／甲方锁款金额（BEM）';
    $('rule-seller-deposit-label').textContent='卖家／乙方锁款金额（BEM）';
    $('rule-amount').value='100';
    $('rule-seller-deposit').value='25';
    $('rule-seller-deposit-field').hidden=false;
    $('rule-completion-field').hidden=false;
    $('rule-completion').value='1';
    $('token-detail').textContent='BEM · BSC · 8 位小数';
    $('rules-dialog').showModal();
  });
  for(const width of [390,768,1440]) {
    await page.setViewportSize({width,height:1000});
    const geometry=await page.evaluate(()=>{
      const $=id=>document.getElementById(id);
      const box=n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,bottom:r.bottom}};
      const grid=$('rule-amount').closest('.fields');
      return {
        buyer:box($('rule-amount').parentElement),seller:box($('rule-seller-deposit-field')),
        destination:box($('rule-completion-field')),grid:box(grid),
        overflowing:document.documentElement.scrollWidth>innerWidth+1||$('rules-form').scrollWidth>$('rules-form').clientWidth+1,
        amounts:[$('rule-amount').value,$('rule-seller-deposit').value],
        destinationValue:$('rule-completion').value
      };
    });
    assert(Math.abs(geometry.buyer.y-geometry.seller.y)<1,`both amounts share a row at ${width}px`);
    assert(geometry.seller.x>geometry.buyer.x+geometry.buyer.width,`amounts have separate columns at ${width}px`);
    assert(geometry.destination.y>Math.max(geometry.buyer.bottom,geometry.seller.bottom),`destination follows amounts at ${width}px`);
    assert(Math.abs(geometry.destination.width-geometry.grid.width)<1,`destination spans the row at ${width}px`);
    assert(!geometry.overflowing,`no horizontal overflow at ${width}px`);
    assert.deepEqual(geometry.amounts,['100','25']);
    assert.equal(geometry.destinationValue,'1');
    await page.locator('#rules-dialog').screenshot({path:path.join(directory,`double-${width}.png`)});
  }
  await page.evaluate(()=>{
    document.getElementById('rule-seller-deposit-field').hidden=true;
    document.getElementById('rule-completion-field').hidden=true;
  });
  for(const width of [390,1440]) {
    await page.setViewportSize({width,height:1000});
    const single=await page.evaluate(()=>{
      const $=id=>document.getElementById(id);
      return {
        columns:getComputedStyle($('rule-amount').closest('.fields')).gridTemplateColumns.split(' ').length,
        hidden:[$('rule-seller-deposit-field'),$('rule-completion-field')].every(n=>getComputedStyle(n).display==='none'),
        overflowing:$('rules-form').scrollWidth>$('rules-form').clientWidth+1,
        amount:$('rule-amount').value
      };
    });
    assert.equal(single.columns,width===390?1:2,'single escrow retains its responsive grid');
    assert(single.hidden);
    assert(!single.overflowing);
    assert.equal(single.amount,'100');
  }
  assert.equal(await page.locator('#rule-review').inputValue(),'5');
  assert.equal(await page.locator('#rule-review-warning').evaluate(el=>getComputedStyle(el).color),'rgb(189, 53, 69)');
  await page.locator('#rule-manual-review').check();
  assert(await page.locator('#rule-review').isDisabled());
  assert.equal(await page.locator('#rule-review').inputValue(),'');
  assert.equal(await page.locator('#rule-review').getAttribute('placeholder'),'无验收期');
  assert((await page.locator('#rule-review-warning').textContent()).includes('不会因等待时间自动放款'));
  assert((await page.locator('#rule-days').boundingBox()).height<60,'delivery input does not stretch with warning text');
  await page.locator('#rules-dialog').screenshot({path:path.join(directory,'review-manual.png')});
  await page.locator('#rule-manual-review').uncheck();
  assert(await page.locator('#rule-review').isEnabled());
  assert.equal(await page.locator('#rule-review').inputValue(),'5');
  await page.locator('#rule-review').fill('7');await page.locator('#rule-manual-review').check();await page.locator('#rule-manual-review').uncheck();
  assert.equal(await page.locator('#rule-review').inputValue(),'7','toggling preserves the current unsaved duration');
  assert.deepEqual(errors,[]);
  assert.deepEqual(writes,[]);
  console.log(JSON.stringify({passed:true,pairedAmounts:true,fullWidthDestination:true,singleEscrowUnchanged:true,responsive:true,renderOnly:true,evidence:directory}));
} finally {
  if(browser)await browser.close();
  await server.close();
}
