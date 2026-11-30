// Local-only integration: synthetic wallets, isolated data, no external traffic.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {startServer} from '../src/server.mjs';
import {builtInAssets} from '../public/protocol.mjs';
const require=createRequire(import.meta.url),{chromium}=require('C:/Users/Admin/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const data=await fs.mkdtemp(path.join(os.tmpdir(),'tapeflow-local-room-'));
const instance=await startServer({port:0,directory:data,demo:true,readToken:async(chainId,address)=>{const asset=builtInAssets(chainId).find(a=>a.address===address.toLowerCase());assert(asset,'Only fixture catalog tokens expected in negotiation regression');return {...asset,verifiedAt:Date.now()}}});
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const errors=[];
async function pageFor(index){const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>new URL(r.request().url()).origin===instance.origin?r.continue():r.abort());await page.goto(instance.origin);await page.waitForFunction(()=>window.TapeFlowLocalRoomReady);await page.locator('#demo-wallet').selectOption(String(index));await page.locator('#connect-demo').click();await page.waitForFunction(()=>!document.getElementById('logout').hidden);return {page,context}}
async function approve(page){await page.locator('#confirm-rules').click();await page.locator('#confirm-dialog').waitFor({state:'visible'});await page.locator('#action-accept').click();await page.locator('#confirm-dialog').waitFor({state:'hidden'})}
try{
  console.log('Checking local wallet sessions');
  const buyer=await pageFor(0),seller=await pageFor(1),outsider=await pageFor(2),b=buyer.page,s=seller.page,u=outsider.page;
  // Buyer can originate without knowing the other wallet.
  await b.locator('#new-order').click();await b.locator('#create-form .primary').click();await b.locator('#rules-dialog').waitFor({state:'visible'});await b.locator('#rule-title').fill('单押真实协商流程检查');await b.locator('#rules-form .primary').click();await b.locator('#rules-dialog').waitFor({state:'hidden'});
  const id=await b.locator('#room-number').textContent().then(t=>t.split(' · ')[0]);assert(/^TF-[0-9A-F]{16}$/.test(id));
  assert.equal(await b.locator('.rules-card .panel-heading h2').textContent(),id+' · 当前规则');
  await b.locator('#share-dialog').waitFor({state:'visible'});assert.equal(await b.locator('#invite-qr img').count(),1);await b.locator('[data-close="share-dialog"]').click();
  await b.locator('#message').fill('协商内容不公开，交付要求以规则卡为准。');await b.locator('#send-message').click();await b.waitForFunction(()=>document.querySelector('#chat').textContent.includes('协商内容不公开'));
  const originalFile=Buffer.from('仅供双方查看的参考脚本，附件正文不可明文存储。','utf8');
  console.log('Checking encrypted attachment and rule reference');
  await b.locator('#attachment').setInputFiles({name:'参考脚本.txt',mimeType:'text/plain',buffer:originalFile});await b.locator('#pending-file').waitFor({state:'visible'});await b.locator('#send-message').click();await b.locator('#chat button').filter({hasText:'将此附件加入规则卡'}).click();await b.locator('#action-accept').click();await b.waitForFunction(()=>document.querySelector('#rules').textContent.includes('参考脚本.txt'));
  await b.locator('#share-open').click();await b.locator('#share-dialog').waitFor({state:'visible'});let code=await b.locator('#share-code').inputValue();assert.equal(await b.locator('#invite-qr img').count(),1);
  // Expired invitations can be replaced, but never reused to bind a second wallet.
  const oldHash=instance.store.data.orders[id].inviteHash;await instance.store.mutate(data=>{data.orders[id].inviteExpiresAt=Date.now()-1});await b.locator('#rotate-invite').click();await b.locator('#action-accept').click();await b.waitForFunction(old=>document.getElementById('share-code').value!==old,code);await b.locator('#confirm-dialog').waitFor({state:'hidden'});code=await b.locator('#share-code').inputValue();await b.locator('[data-close="share-dialog"]').click();
  assert.equal(await u.evaluate(async hash=>(await fetch('/api/invite/resolve',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({inviteHash:hash})})).status,oldHash),410);
  // A wallet cannot read an order simply by knowing its ID, even before binding.
  const denied=await u.evaluate(async id=>{const r=await fetch('/api/orders/'+id);return r.status},id);assert.equal(denied,404);
  await s.locator('#lookup').fill(code);await s.locator('#lookup-form button').click();await s.locator('#confirm-dialog').waitFor({state:'visible'});await s.locator('#action-accept').click();await s.locator('#confirm-dialog').waitFor({state:'hidden'});await s.waitForFunction(()=>document.querySelector('#chat').textContent.includes('协商内容不公开'));assert.equal(await s.locator('#room-title').textContent(),'单押真实协商流程检查');
  const downloadedPromise=s.waitForEvent('download');await s.locator('#chat button').filter({hasText:'下载附件：参考脚本.txt'}).click();const downloaded=await downloadedPromise;assert.equal(downloaded.suggestedFilename(),'参考脚本.txt');assert.deepEqual(await fs.readFile(await downloaded.path()),originalFile);
  assert(await s.locator('#rules').textContent().then(t=>t.includes(crypto.createHash('sha256').update(originalFile).digest('hex'))));
  const normalized=code.replace(/^TF-/,'').replaceAll('-',''),inviteHash=await s.evaluate(raw=>window.ethers.id(raw),normalized);
  const stale=await u.evaluate(async hash=>{const r=await fetch('/api/invite/resolve',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({inviteHash:hash})});return r.status},inviteHash);assert.equal(stale,410);
  await b.waitForFunction(()=>!document.getElementById('confirm-rules').disabled);
  console.log('Checking signatures and access boundaries');
  // Messages are decrypted only by participants, never stored as plaintext.
  assert(!JSON.stringify(instance.store.data).includes('协商内容不公开'));
  assert(!JSON.stringify(instance.store.data).includes('单押真实协商流程检查'));
  assert(!JSON.stringify(instance.store.data).includes('参考脚本.txt'));assert(!JSON.stringify(instance.store.data).includes(originalFile.toString('hex')));
  const order=instance.store.data.orders[id];assert.equal(order.inviteHash,null);assert.equal(order.inviteCipher,null);assert.equal(Object.keys(order.envelopes).length,2);
  const buyerCookie=await buyer.context.cookies();const direct=async(route,data)=>fetch(instance.origin+'/api'+route,{method:data===undefined?'GET':'POST',headers:{Origin:instance.origin,Cookie:(await buyer.context.cookies()).map(c=>c.name+'='+c.value).join('; '),'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});
  const signedMessage=order.messages[0];assert(signedMessage.record?.proof,'new messages have wallet-delegated sender proof');assert((await b.locator('#chat').textContent()).includes('发送者签名已验证'));const {proof,...record}=signedMessage.record;assert.equal((await direct('/orders/'+id+'/message',{cipher:signedMessage.cipher,record})).status,409);assert.equal((await direct('/orders/'+id+'/message',{cipher:signedMessage.cipher,record:{...record,time:record.time+1}})).status,401);
  const wrongApproval=await b.evaluate(async id=>{const o=await (await fetch('/api/orders/'+id)).json(),{ruleApproval}=await import('/protocol.mjs');const signature=(await (await fetch('/api/demo/sign',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({index:1,typed:ruleApproval(o)})})).json()).signature;return (await fetch('/api/orders/'+id+'/approve',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({version:o.version,rulesHash:o.rulesHash,signature})})).status},id);assert.equal(wrongApproval,401);assert.equal(Object.keys(instance.store.data.orders[id].approvals).length,0);
  // First confirmation is cleared if either party edits the draft.
  await approve(b);assert.equal(Object.keys(instance.store.data.orders[id].approvals).length,1);
  const unchangedVersion=instance.store.data.orders[id].version,unchangedEvents=instance.store.data.orders[id].events.length;
  await b.locator('#edit-rules').click();await b.locator('#rules-form .primary').click();await b.locator('#rules-dialog').waitFor({state:'hidden'});
  assert.equal(instance.store.data.orders[id].version,unchangedVersion);assert.equal(instance.store.data.orders[id].events.length,unchangedEvents);assert.equal(Object.keys(instance.store.data.orders[id].approvals).length,1);
  await s.locator('#edit-rules').click();await s.locator('#rule-delivery').fill('双方协商后交付 60 秒宣传视频和源文件。');await s.locator('#rules-form .primary').click();await s.locator('#rules-dialog').waitFor({state:'hidden'});assert.equal(Object.keys(instance.store.data.orders[id].approvals).length,0);
  const sellerEvent=instance.store.data.orders[id].events.at(-1);assert.equal(sellerEvent.actor,instance.store.data.orders[id].seller);assert.equal(sellerEvent.version,unchangedVersion+1);
  await b.locator('.system-notice[data-event-id="'+sellerEvent.id+'"]').waitFor();assert((await b.locator('.system-notice[data-event-id="'+sellerEvent.id+'"]').textContent()).includes('对方对规则进行了修改，请核对后重新确认'));
  assert((await s.locator('.system-notice[data-event-id="'+sellerEvent.id+'"]').textContent()).includes('你对规则进行了修改'));
  await b.reload();await b.waitForFunction(()=>window.TapeFlowLocalRoomReady);await b.locator('#connect-demo').click();await b.locator('.system-notice[data-event-id="'+sellerEvent.id+'"]').waitFor();assert.equal(await b.locator('.system-notice[data-event-id="'+sellerEvent.id+'"]').count(),1);
  await b.locator('#edit-rules').click();await b.locator('#rule-acceptance').fill('双方核对视频、源文件及字幕，符合最终规则。');await b.locator('#rules-form .primary').click();await b.locator('#rules-dialog').waitFor({state:'hidden'});
  const buyerEvent=instance.store.data.orders[id].events.at(-1);assert.equal(buyerEvent.actor,instance.store.data.orders[id].buyer);await s.locator('.system-notice[data-event-id="'+buyerEvent.id+'"]').waitFor();assert((await s.locator('.system-notice[data-event-id="'+buyerEvent.id+'"]').textContent()).includes('对方对规则进行了修改，请核对后重新确认'));
  await b.screenshot({path:path.join(data,'rule-change-notice.png'),fullPage:true});
  const exportPromise=b.waitForEvent('download');await b.locator('#export-room').click();const exported=await exportPromise,archive=JSON.parse(await fs.readFile(await exported.path(),'utf8'));assert.equal(archive.events.at(-1).id,buyerEvent.id);
  await b.waitForFunction(()=>document.querySelector('#rules').textContent.includes('双方协商后交付'));await approve(b);await approve(s);await b.waitForFunction(()=>document.getElementById('room-state').textContent.includes('待付款'));
  assert.equal(instance.store.data.orders[id].frozen,true);assert(instance.store.data.orders[id].paymentExpiresAt>Date.now());assert.equal(await b.locator('#fund-order').isDisabled(),true);assert.equal(await b.locator('#edit-rules').isDisabled(),true);
  const forced=await direct('/orders/'+id+'/rules',{version:instance.store.data.orders[id].version,rulesHash:'0x'+'1'.repeat(64),rulesCipher:'0x'+'11'.repeat(60),paymentHours:24});assert.equal(forced.status,409);
  assert.equal(instance.store.data.orders[id].events.filter(e=>e.type==='rules-updated').at(-1).id,buyerEvent.id,'rejected edits cannot create notices');assert.equal(instance.store.data.orders[id].events.filter(e=>e.type==='rules-approved').length,3);assert.equal(instance.store.data.orders[id].events.filter(e=>e.type==='rules-confirmed').length,1);for(const page of [b,s])await page.locator('.system-notice[data-event-type="rules-confirmed"]').waitFor();
  const noOrigin=await fetch(instance.origin+'/api/orders/'+id+'/cancel',{method:'POST',headers:{Cookie:buyerCookie.map(c=>c.name+'='+c.value).join('; '),'content-type':'application/json'},body:'{}'});assert.equal(noOrigin.status,403);
  // Outsider is excluded from rules, message and attachment operations after binding.
  for(const action of ['','/message','/envelope','/approve','/cancel']){const status=await u.evaluate(async({id,action})=>{const r=await fetch('/api/orders/'+id+action,action?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({cipher:'0x'+'11'.repeat(60)})}:{});return r.status},{id,action});assert.equal(status,404)}
  const fileId=Object.keys(instance.store.data.orders[id].attachments)[0];assert.equal(await u.evaluate(async({id,fileId})=>(await fetch('/api/orders/'+id+'/attachments/'+fileId)).status,{id,fileId}),404);
  // A frozen, unpaid agreement cannot be cancelled by one party alone.
  await b.locator('#cancel-order').click();await b.locator('#action-accept').click();await b.locator('#confirm-dialog').waitFor({state:'hidden'});assert.equal(instance.store.data.orders[id].cancelled,false);assert.equal(instance.store.data.orders[id].cancelRequests.length,1);await s.locator('.system-notice[data-event-type="cancel-requested"]').waitFor();
  await s.locator('#cancel-order').click();await s.locator('#action-accept').click();await s.locator('#confirm-dialog').waitFor({state:'hidden'});assert.equal(instance.store.data.orders[id].cancelled,true);for(const page of [b,s])await page.locator('.system-notice[data-event-type="order-cancelled"]').waitFor();
  await b.locator('#order-filters [data-category="completed"]').click();await b.waitForFunction(()=>document.getElementById('orders').textContent.includes('已取消'));
  await b.locator('#order-filters [data-category="disputed"]').click();await b.waitForFunction(()=>document.querySelector('#order-filters [data-category="disputed"]').getAttribute('aria-pressed')==='true');assert.equal(await b.locator('#orders .order-item').count(),0);
  // Address-based orders can be originated by the seller; known buyer enters by order ID.
  console.log('Checking seller initiation and known address entry');
  await s.locator('#new-order').click();await s.locator('input[name="role"][value="seller"]').check();const buyerAddress=instance.store.data.orders[id].buyer;await s.locator('#expected-wallet').fill(buyerAddress);await s.locator('#create-form .primary').click();await s.locator('#rules-dialog').waitFor({state:'visible'});await s.locator('#rule-title').fill('卖家发起 · 指定买家');await s.locator('#rules-form .primary').click();await s.locator('#rules-dialog').waitFor({state:'hidden'});const second=await s.locator('#room-number').textContent().then(t=>t.split(' · ')[0]);await b.locator('#lookup').fill(second);await b.locator('#lookup-form button').click();await b.waitForFunction(()=>document.getElementById('room-title').textContent==='卖家发起 · 指定买家');assert.equal(instance.store.data.orders[second].joined,true);assert.equal(instance.store.data.orders[second].buyer,buyerAddress);assert.equal(instance.store.data.orders[second].creatorRole,'seller');
  // Re-login restores the same encryption keys; drafts persist across service restart.
  console.log('Checking logout and re-login');
  for(const page of [b,s])assert.equal(await page.locator('.rules-card .panel-heading h2').textContent(),second+' · 当前规则');
  await b.locator('#connect-real').click();await b.locator('#wallet-account-dialog').waitFor({state:'visible'});await b.locator('#logout').click();assert.equal(await b.locator('#room-view').isVisible(),false);assert.equal(await b.locator('#chat').textContent(),'');assert((await b.locator('#order-filters').textContent()).includes('已完成 0'));await b.locator('#connect-demo').click();await b.waitForFunction(()=>document.querySelector('#room-title').textContent==='卖家发起 · 指定买家');
  for(const page of [b,s])for(const width of [390,768,1440]){await page.setViewportSize({width,height:1000});await page.waitForTimeout(60);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`No overflow at ${width}`)}
  await b.setViewportSize({width:1440,height:1000});await b.screenshot({path:path.join(data,'desktop.png'),fullPage:true});await b.setViewportSize({width:390,height:1000});await b.screenshot({path:path.join(data,'mobile.png'),fullPage:true});
  assert.deepEqual(errors,[]);
  console.log('Checking durable service restart');
  await browser.close();
  await instance.close();const restored=await startServer({port:0,directory:data,demo:true});assert.equal(restored.store.data.orders[id].frozen,true);assert.equal(restored.store.data.orders[second].creatorRole,'seller');assert(restored.store.data.orders[id].events.some(e=>e.id===buyerEvent.id));assert.equal(restored.store.data.orders[id].events.filter(e=>e.type==='order-cancelled').length,1);await restored.close();
  console.log(JSON.stringify({passed:true,buyerAndSellerInitiation:true,oneTimeInvitation:true,expiredInvitationRenewal:true,wrongSignerRejected:true,serverSideWalletAccess:true,endToEndEncryptedMessagesAndRules:true,encryptedAttachmentsAndRuleReferences:true,bilateralUnpaidCancellation:true,logoutClearsPrivateView:true,staleApprovalsCleared:true,frozenRuleChangesRejected:true,csrfRejected:true,knownAddressEntry:true,persistAndReLogin:true,responsive:true,realWalletTransactions:0,websiteUploads:0,evidence:data}));
}finally{await browser.close();if(instance.server.listening)await instance.close()}
