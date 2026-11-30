// Isolated fixtures for metadata validation and the actual local browser workflow.
// No real wallets, transactions, website writes or public RPC calls in this test.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readToken} from '../src/assets.mjs';
import {startServer} from '../src/server.mjs';
import {builtInAssets,canonicalRules,defaultArbiterReward,ZERO} from '../public/protocol.mjs';
const require=createRequire(import.meta.url),E=require('../../../contracts/node_modules/ethers'),{chromium}=require('C:/Users/Admin/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const customAddress='0x0000000000000000000000000000000000000042';
const fixture=(chain,address)=>builtInAssets(chain).find(a=>a.address===address.toLowerCase())||(address.toLowerCase()===customAddress?{chainId:chain,kind:'erc20',address:customAddress,symbol:'DEMO6',name:'Fixture token '+chain,decimals:6}:null);
const abi=new E.Interface(['function name() view returns(string)','function symbol() view returns(string)','function decimals() view returns(uint8)','function totalSupply() view returns(uint256)']);
function transport(mode='ok'){return async(url,options)=>{const chain=url.includes('bsc')?56:196,requests=JSON.parse(options.body);return new Response(JSON.stringify(requests.map(r=>{let result;if(r.method==='eth_chainId')result='0x'+(mode==='wrong-chain'?1:chain).toString(16);else if(r.method==='eth_blockNumber')result='0x100';else if(r.method==='eth_getCode'){assert.equal(r.params[1],'0x100');result=fixture(chain,r.params[0])?'0x60006000':'0x'}else{assert.equal(r.params[1],'0x100');const a=fixture(chain,r.params[0].to);if(!a)result='0x';else{const name=abi.parseTransaction({data:r.params[0].data}).name;let value=name==='totalSupply'?1000000n:a[name];if(mode==='disagree'&&url.includes('publicnode')&&name==='symbol')value='OTHER';if(mode==='bad-decimals'&&name==='decimals')value=37;result=abi.encodeFunctionResult(name,[value])}}return {jsonrpc:'2.0',id:r.id,result}})),{headers:{'content-type':'application/json'}})}}
for(const chain of [56,196])for(const asset of builtInAssets(chain).filter(a=>a.kind==='erc20'))assert.equal((await readToken(chain,asset.address,{transport:transport()})).decimals,asset.decimals);
await assert.rejects(readToken(56,customAddress,{transport:transport('wrong-chain')}),/网络不匹配/);
await assert.rejects(readToken(56,customAddress,{transport:transport('disagree')}),/不一致/);
await assert.rejects(readToken(56,customAddress,{transport:transport('bad-decimals')}),/元数据无效/);
await assert.rejects(readToken(56,'0x0000000000000000000000000000000000000099',{transport:transport()}),/没有代币合约/);
const legacy={chainId:56,amount:'100',title:'Legacy',template:'custom',delivery:'Deliver',acceptance:'Accept',deliveryDays:7,reviewDays:3,revisions:1,arbiter:ZERO,arbiterReward:'0',paymentHours:24};
assert.equal(canonicalRules(legacy),JSON.stringify({schema:1,chainId:56,token:'BEM',amount:'100',title:'Legacy',template:'custom',delivery:'Deliver',acceptance:'Accept',deliveryDays:7,reviewDays:3,revisions:1,release:'existing-auto-release-if-undisputed',arbitration:'existing-escrow-v2',arbiter:ZERO,arbiterReward:'0',serviceFeeBps:100,paymentHours:24,attachments:[]}));
const withAsset={...legacy,asset:fixture(56,customAddress)};assert.notEqual(canonicalRules(withAsset),canonicalRules({...withAsset,asset:{...withAsset.asset,decimals:18}}));
assert.equal(defaultArbiterReward('100',8),'0.1');
assert.equal(defaultArbiterReward('123.456789',6),'0.123456');
assert.equal(defaultArbiterReward('0.000001',6),'0');
assert.equal(defaultArbiterReward('.2',18),'0.0002');
assert.equal(defaultArbiterReward('1000',0),'1');
assert.equal(defaultArbiterReward('999',0),'0');
assert.equal(defaultArbiterReward('9007199254740993',18),'9007199254740.993');
assert.throws(()=>defaultArbiterReward('-100',8));
assert.throws(()=>defaultArbiterReward('1.1234567',6));
assert.throws(()=>defaultArbiterReward('1e3',8));
assert.throws(()=>defaultArbiterReward('100',37));
const modern={...withAsset,rulesSchema:3,arbiterRewardMode:'default',arbiterReward:'0.1'};delete modern.revisions;
assert.equal(JSON.parse(canonicalRules(modern)).schema,3);
assert.equal(Object.hasOwn(JSON.parse(canonicalRules(modern)),'revisions'),false);
assert.notEqual(canonicalRules(modern),canonicalRules({...modern,arbiterReward:'0.2'}));
assert.equal(Object.hasOwn(JSON.parse(canonicalRules(modern)),'breachTerms'),false,'old schema 3 hashes retain their field layout');
assert.notEqual(canonicalRules(modern),canonicalRules({...modern,breachTerms:''}));
assert.notEqual(canonicalRules({...modern,breachTerms:'约定 A'}),canonicalRules({...modern,breachTerms:'约定 B'}),'breach terms are covered by the rule signature hash');
assert.notEqual(canonicalRules(withAsset),canonicalRules({...withAsset,asset:{...withAsset.asset,address:'0x0000000000000000000000000000000000000043'}}));
const data=await fs.mkdtemp(path.join(os.tmpdir(),'tapeflow-local-assets-')),instance=await startServer({port:0,directory:data,demo:true,readToken:(chain,address)=>readToken(chain,address,{transport:transport()})});
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),errors=[];
async function session(chain,index){const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>new URL(r.request().url()).origin===instance.origin?r.continue():r.abort());await page.goto(instance.origin);await page.waitForFunction(()=>window.TapeFlowLocalRoomReady);await page.locator('#chain').selectOption(String(chain));await page.locator('#demo-wallet').selectOption(String(index));await page.locator('#connect-demo').click();await page.waitForFunction(()=>!document.getElementById('logout').hidden&&!document.getElementById('connect-demo').disabled);return page}
async function approve(page){await page.locator('#confirm-rules').click();await page.locator('#confirm-dialog').waitFor({state:'visible'});assert((await page.locator('#action-text').textContent()).includes('违约风险评判约定：'));await page.locator('#action-accept').click();await page.locator('#confirm-dialog').waitFor({state:'hidden'})}
try{
  for(const chain of [56,196]){
    console.log('Checking asset workflow on chain '+chain);
    const buyer=await session(chain,0),seller=await session(chain,1),native=builtInAssets(chain)[1],usdt=builtInAssets(chain)[2];
    const metadata=await (await fetch(instance.origin+'/api/meta')).json();await buyer.locator('#new-order').click();await buyer.locator('#expected-wallet').fill(metadata.demoWallets[1].address);await buyer.locator('#create-form .primary').click();await buyer.locator('#rules-dialog').waitFor({state:'visible'});assert.equal(await buyer.locator('#rule-token option').count(),3);
    assert.equal(await buyer.locator('#rule-revisions').count(),0);assert.equal(await buyer.locator('#rule-reward').inputValue(),'0.1');
    assert.equal(await buyer.locator('#reward-hint').count(),0);assert.equal(await buyer.locator('#reward-default').count(),0);assert.equal(await buyer.locator('#rule-breach').inputValue(),'');
    assert(await buyer.locator('#rule-breach').evaluate(n=>Boolean(document.getElementById('rule-acceptance').compareDocumentPosition(n)&Node.DOCUMENT_POSITION_FOLLOWING)));
    await buyer.locator('#rule-breach').fill('测试违约约定：延期需双方确认处理方式。');
    await buyer.locator('#rule-amount').fill('250');assert.equal(await buyer.locator('#rule-reward').inputValue(),'0.25');
    // Default mode survives saving and reopening; new rules contain no implicit revision count.
    await buyer.locator('#save-rules').click();await buyer.locator('#rules-dialog').waitFor({state:'hidden'});assert(!(await buyer.locator('#rules').textContent()).includes('修改次数'));
    assert.equal(await buyer.locator('#share-dialog').isVisible(),false,'known counterparty does not open invitation');
    assert((await buyer.locator('#rules').textContent()).includes('测试违约约定：延期需双方确认处理方式。'));
    await buyer.locator('#edit-rules').click();await buyer.locator('#rules-dialog').waitFor({state:'visible'});assert.equal(await buyer.locator('#rule-breach').inputValue(),'测试违约约定：延期需双方确认处理方式。');await buyer.locator('#rule-amount').fill('100');assert.equal(await buyer.locator('#rule-reward').inputValue(),'0.1');
    await buyer.locator('#rule-reward').fill('0.7');await buyer.locator('#rule-amount').fill('400');assert.equal(await buyer.locator('#rule-reward').inputValue(),'0.7');
    await buyer.locator('#rule-token').selectOption(ZERO);await buyer.waitForFunction(()=>!document.getElementById('save-rules').disabled);assert.equal(await buyer.locator('#rule-amount-label').textContent(),`担保本金（${native.symbol}）`);await buyer.locator('#rule-amount').fill('0.2');await buyer.locator('#rule-reward').fill('0.01');await buyer.locator('#save-rules').click();await buyer.locator('#rules-dialog').waitFor({state:'hidden'});assert((await buyer.locator('#rules').textContent()).includes('0.212 '+native.symbol));const id=(await buyer.locator('#room-number').textContent()).split(' · ')[0];await approve(buyer);assert.equal(Object.keys(instance.store.data.orders[id].approvals).length,1);
    // Only changing the new term must clear old approvals and create the normal rule-change notice.
    await buyer.locator('#edit-rules').click();await buyer.locator('#rules-dialog').waitFor({state:'visible'});await buyer.locator('#rule-breach').fill('更新违约约定：延期或缺件的责任以双方确认规则为准。');const previousHash=instance.store.data.orders[id].rulesHash;await buyer.locator('#save-rules').click();await buyer.locator('#rules-dialog').waitFor({state:'hidden'});assert.notEqual(instance.store.data.orders[id].rulesHash,previousHash);assert.equal(Object.keys(instance.store.data.orders[id].approvals).length,0);assert((await buyer.locator('#chat').textContent()).includes('你对规则进行了修改'));
    await buyer.locator('#edit-rules').click();await buyer.locator('#rules-dialog').waitFor({state:'visible'});await buyer.locator('#rule-token').selectOption(usdt.address);await buyer.waitForFunction(()=>!document.getElementById('save-rules').disabled);assert((await buyer.locator('#token-detail').textContent()).includes(usdt.decimals+' 位小数'));
    assert.equal(await buyer.locator('#rule-reward').inputValue(),'0.01');await buyer.locator('#rule-amount').fill('1.123456');assert.equal(await buyer.locator('#rule-reward').inputValue(),'0.01');
    if(chain===196){const version=instance.store.data.orders[id].version;await buyer.locator('#rule-amount').fill('1.1234567');await buyer.locator('#save-rules').click();await buyer.waitForFunction(()=>document.getElementById('toast').textContent.includes('最多 6 位小数'));assert.equal(instance.store.data.orders[id].version,version)}
    const amount=chain===56?'1.123456789':'1.123456';await buyer.locator('#rule-amount').fill(amount);await buyer.locator('#rule-reward').fill('0.5');await buyer.locator('#save-rules').click();await buyer.locator('#rules-dialog').waitFor({state:'hidden'});assert.equal(Object.keys(instance.store.data.orders[id].approvals).length,0);const units=E.parseUnits(amount,usdt.decimals),expected=E.formatUnits(units+(units*100n+9999n)/10000n+E.parseUnits('0.5',usdt.decimals),usdt.decimals);assert((await buyer.locator('#rules').textContent()).includes(expected+' USDT'));
    await buyer.locator('#edit-rules').click();await buyer.locator('#rules-dialog').waitFor({state:'visible'});await buyer.locator('#import-token').click();await buyer.locator('#token-address').fill('0x0000000000000000000000000000000000000099');await buyer.locator('#token-import-submit').click();await buyer.waitForFunction(()=>document.getElementById('token-import-status').textContent.includes('没有代币合约'));assert.equal(await buyer.locator('#token-dialog').isVisible(),true);await buyer.locator('#token-address').fill(customAddress);await buyer.locator('#token-import-submit').click();await buyer.locator('#token-dialog').waitFor({state:'hidden'});assert((await buyer.locator('#rule-amount-label').textContent()).includes('DEMO6'));await buyer.locator('#rule-amount').fill('25.123456');await buyer.locator('#rule-reward').fill('1.000001');await buyer.locator('#save-rules').click();await buyer.locator('#rules-dialog').waitFor({state:'hidden'});assert((await buyer.locator('#rules').textContent()).includes(customAddress));assert((await buyer.locator('#rules').textContent()).includes('25.123456 DEMO6'));
    await seller.locator('#lookup').fill(id);await seller.locator('#lookup-form button').click();await seller.waitForFunction(()=>document.getElementById('rules').textContent.includes('25.123456 DEMO6'));await approve(buyer);await approve(seller);assert.equal(instance.store.data.orders[id].frozen,true);
    assert((await seller.locator('#rules').textContent()).includes('更新违约约定：延期或缺件的责任以双方确认规则为准。'));
    const exportPending=buyer.waitForEvent('download');await buyer.locator('#export-room').click();const exported=JSON.parse(await fs.readFile(await (await exportPending).path(),'utf8'));assert.equal(exported.rules.breachTerms,'更新违约约定：延期或缺件的责任以双方确认规则为准。');assert.equal(E.id(canonicalRules(exported.rules)),exported.rulesHash);assert(!JSON.stringify(instance.store.data).includes(exported.rules.breachTerms),'new terms stay encrypted in backend state');
    assert.equal(await buyer.evaluate(async()=>{const r=await fetch('/api/tokens/resolve',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chainId:1,address:'0x0000000000000000000000000000000000000042'})});return r.status}),409);
    await buyer.locator('#connect-real').click();await buyer.locator('#wallet-account-dialog').waitFor({state:'visible'});await buyer.locator('#logout').click();await buyer.locator('#connect-demo').click();await buyer.waitForFunction(()=>!document.getElementById('logout').hidden&&!document.getElementById('connect-demo').disabled);assert(await buyer.evaluate(async()=>{const {assets}=await (await fetch('/api/tokens')).json();return assets.some(a=>a.symbol==='DEMO6')}));
    // Invitation-based creation automatically shares only after the first successful rule save.
    for(const role of ['buyer','seller']){
      await buyer.locator('#new-order').click();await buyer.locator('#expected-wallet').fill('');await buyer.locator('input[name="role"][value="'+role+'"]').check();await buyer.locator('#create-form .primary').click();await buyer.locator('#rules-dialog').waitFor({state:'visible'});assert.equal(await buyer.locator('#share-dialog').isVisible(),false);
      const originalTitle=await buyer.locator('#rule-title').inputValue();await buyer.locator('#rule-title').fill('');await buyer.locator('#save-rules').click();assert.equal(await buyer.locator('#rules-dialog').isVisible(),true);assert.equal(await buyer.locator('#share-dialog').isVisible(),false,'invalid rules never open invitation');await buyer.locator('#rule-title').fill(originalTitle);
      // Saving unchanged default rules is still the first successful save.
      await buyer.locator('#save-rules').click();await buyer.locator('#rules-dialog').waitFor({state:'hidden'});await buyer.locator('#share-dialog').waitFor({state:'visible'});assert.equal(await buyer.locator('#invite-qr img').count(),1);assert((await buyer.locator('#share-code').inputValue()).startsWith('TF-'));await buyer.locator('[data-close="share-dialog"]').click();
      await buyer.locator('#edit-rules').click();await buyer.locator('#rules-dialog').waitFor({state:'visible'});await buyer.locator('#rule-title').fill('后续修改 · '+role);await buyer.locator('#save-rules').click();await buyer.locator('#rules-dialog').waitFor({state:'hidden'});assert.equal(await buyer.locator('#share-dialog').isVisible(),false,'later edits do not open invitation');await buyer.locator('#share-open').click();await buyer.locator('#share-dialog').waitFor({state:'visible'});await buyer.locator('[data-close="share-dialog"]').click();
    }
    // A fresh editable order checks the added picker at mobile widths.
    await buyer.locator('#new-order').click();await buyer.locator('#create-form .primary').click();await buyer.locator('#rules-dialog').waitFor({state:'visible'});await buyer.setViewportSize({width:390,height:900});assert(await buyer.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await buyer.screenshot({path:path.join(data,'asset-picker-'+chain+'.png'),fullPage:true});await buyer.locator('[data-close="rules-dialog"]').click();
  }
  assert.deepEqual(errors,[]);await browser.close();await instance.close();const restored=await startServer({port:0,directory:data,demo:true});assert.equal(Object.keys(restored.store.data.tokens).length,2);await restored.close();
  console.log(JSON.stringify({passed:true,legacyRulesHashUnchanged:true,bemNativeUsdtAndCustom:true,chainSpecificPrecision:true,feeRounding:true,currencyChangeClearsApprovals:true,customTokenPersistence:true,wrongChainAndInvalidTokenRejected:true,twoEndpointMetadataAgreement:true,realWalletTransactions:0,websiteUploads:0,evidence:data}));
}finally{await browser.close();if(instance.server.listening)await instance.close()}
