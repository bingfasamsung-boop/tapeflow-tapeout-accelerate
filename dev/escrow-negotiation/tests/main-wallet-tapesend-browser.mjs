import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {startServer} from '../src/server.mjs';
import {TapeSendMainnetRuntime} from '../src/tapesend-mainnet-runtime.mjs';
import {EncryptedMainnetChatRail} from '../src/encrypted-mainnet-chat.mjs';
import {MainWalletTapeSend} from '../src/main-wallet-tapesend.mjs';
import {MAINNET_TAPESEND,setupABI} from '../public/tapesend-mainnet-protocol.mjs';
import {selectedForkCatalog} from './helpers/tapesend-fork.mjs';
const require=createRequire(import.meta.url),E=require('../../../contracts/node_modules/ethers'),{chromium}=require('C:/Users/Admin/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'),contracts=path.resolve(import.meta.dirname,'../../../contracts');
const chainId=Number(process.argv[2]||196),sourceBlock=chainId===196?72931847:126975257;assert([56,196].includes(chainId));
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'tapeflow-main-wallet-browser-')),listener=net.createServer();await new Promise(r=>listener.listen(0,'127.0.0.1',r));const port=listener.address().port;await new Promise(r=>listener.close(r));
const rpcUrl='http://127.0.0.1:'+port,child=spawn(process.execPath,['node_modules/hardhat/internal/cli/cli.js','--config','hardhat.tapesend-fork.config.js','node','--hostname','127.0.0.1','--port',String(port)],{cwd:contracts,windowsHide:true,stdio:'ignore',env:{...process.env,TAPESEND_FORK_CHAIN_ID:String(chainId)}});let server,browser,mining,provider,witness;
const roots=['buyer','seller'].map(role=>new E.Wallet(E.id('LOCAL browser wallet fixture '+role))),walletCalls=roots.map(()=>({signatures:0,transactions:0})),errors=[],pages=[],requestErrors=[];
try{
  for(let i=0;i<100;i++){try{const r=await fetch(rpcUrl,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_chainId',params:[]})});if(BigInt((await r.json()).result)===BigInt(chainId))break}catch{}await new Promise(r=>setTimeout(r,100));if(i===99)throw Error('local fork node did not start')}
  provider=new E.JsonRpcProvider(rpcUrl,chainId,{staticNetwork:true,cacheTimeout:0,batchMaxCount:1});witness=new E.JsonRpcProvider(rpcUrl,chainId,{staticNetwork:true,cacheTimeout:0,batchMaxCount:1});
  await provider.send('hardhat_reset',[{forking:{jsonRpcUrl:chainId===196?'https://rpc.xlayer.tech':'https://bsc-mainnet.public.blastapi.io',blockNumber:sourceBlock}}]);await provider.send('hardhat_mine',['0x3']);
  for(const root of roots){assert.equal(await provider.getCode(root.address),'0x');await provider.send('hardhat_setBalance',[root.address,E.toQuantity(E.parseEther('100'))])}
  const catalog=await selectedForkCatalog(E,provider,chainId),witnessCatalog=await selectedForkCatalog(E,witness,chainId);
  server=await startServer({port:0,directory:temp,chain:null,mainnetTapeSendFactory:async({store})=>{
    const rt=new TapeSendMainnetRuntime(E,{chainId,primary:provider,witness,store,enabled:true,catalog,witnessCatalog,broadcast:raw=>provider.send('eth_sendRawTransaction',[raw])}),runtimes={[chainId]:rt};
    rt.mainWallet=new MainWalletTapeSend(E,rt);const rail=new EncryptedMainnetChatRail(E,{runtimes,store}),authorize=rail.authorize.bind(rail);rail.authorize=async(...args)=>{try{return await authorize(...args)}catch(error){requestErrors.push({localFixtureStage:'authorize',error:error.message});throw error}};
    return {setup:{mode:'mainnet-isolated',runtimes,public:()=>({enabled:true,mode:'mainnet-isolated',realPurchasesEnabled:true,chains:{[chainId]:rt.public()}})},rail};
  }});
  let ticking=false;mining=setInterval(async()=>{if(ticking)return;ticking=true;try{await provider.send('hardhat_mine',['0x1'])}finally{ticking=false}},750);
  browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  for(let i=0;i<2;i++){
    const context=await browser.newContext({viewport:{width:1440,height:1000}});await context.exposeBinding('localFixtureWallet',async(_,method,params)=>{
      const root=roots[i].connect(provider);if(['eth_requestAccounts','eth_accounts'].includes(method))return [root.address];if(method==='eth_chainId')return E.toQuantity(chainId);
      if(method==='personal_sign'){walletCalls[i].signatures++;return root.signMessage(E.getBytes(params[0]))}
      if(method==='eth_signTypedData_v4'){walletCalls[i].signatures++;const typed=JSON.parse(params[1]);delete typed.types.EIP712Domain;return root.signTypedData(typed.domain,typed.types,typed.message)}
if(method==='eth_sendTransaction'){walletCalls[i].transactions++;const tx=params[0];assert.notEqual(tx.to.toLowerCase(),root.address.toLowerCase());assert((tx.data||'0x')!=='0x','root mode never transfers Gas to another EOA');let parsed;for(const abi of Object.values(setupABI)){try{parsed=new E.Interface(abi).parseTransaction(tx);if(parsed)break}catch{}}assert(parsed&&['mint','tapeout','open','publishKey','send'].includes(parsed.name),'root transaction must be setup or Hub send');if(parsed.name==='send')assert.equal(BigInt(tx.value||'0x0'),0n);return (await root.sendTransaction({chainId,to:tx.to,value:BigInt(tx.value||'0x0'),data:tx.data||'0x',nonce:Number(BigInt(tx.nonce)),...(tx.gas?{gasLimit:BigInt(tx.gas)}:{}),...(tx.gasPrice?{type:0,gasPrice:BigInt(tx.gasPrice)}:{})})).hash}
      if(method==='wallet_switchEthereumChain')return null;
      assert(['eth_blockNumber','eth_getBalance','eth_getTransactionReceipt','eth_getTransactionByHash','eth_getBlockByNumber','eth_getTransactionCount','eth_call','eth_gasPrice','eth_estimateGas','eth_maxPriorityFeePerGas'].includes(method),'unexpected wallet method '+method);return provider.send(method,params);
    });
    await context.addInitScript(()=>{window.ethereum={request:({method,params=[]})=>window.localFixtureWallet(method,params),on(){},removeListener(){}}});
    const page=await context.newPage();page.setDefaultTimeout(40000);page.on('pageerror',e=>errors.push(e.message));page.on('response',async response=>{if(response.status()>=400)requestErrors.push({url:new URL(response.url()).pathname,status:response.status(),body:await response.text()})});await page.route('**/*',r=>new URL(r.request().url()).origin===server.origin?r.continue():r.abort());await page.goto(server.origin);await page.waitForFunction(()=>window.TapeFlowLocalRoomReady);await page.locator('#chain').selectOption(String(chainId));await page.locator('#connect-real').click();await page.waitForFunction(()=>!document.getElementById('logout').hidden);pages.push(page);
  }
  const [buyer,seller]=pages;
  await buyer.locator('#new-order').click();await buyer.locator('#expected-wallet').fill(roots[1].address);await buyer.locator('#create-form .primary').click();await buyer.locator('#rules-dialog').waitFor({state:'visible'});await buyer.locator('#save-rules').click();await buyer.locator('#rules-dialog').waitFor({state:'hidden'});const id=(await buyer.locator('#room-number').textContent()).split(' · ')[0];
  await seller.locator('#lookup').fill(id);await seller.locator('#lookup-form button').click();await seller.waitForFunction(()=>!document.getElementById('room-view').hidden);
  const waitState=async predicate=>{for(let i=0;i<100;i++){if(predicate())return;await new Promise(r=>setTimeout(r,250))}throw Error('state did not advance')};
  for(const page of pages){
    await page.locator('#open-tapesend').click();await page.locator('#tapesend-main-mode').waitFor({state:'visible'});await page.waitForFunction(()=>!document.getElementById('tapesend-main-mode').disabled);await page.locator('#tapesend-main-mode').check();await page.waitForFunction(()=>!document.getElementById('tapesend-setup-accept').disabled&&document.getElementById('tapesend-setup-detail').textContent.includes('容器保留在主钱包'));await page.locator('#tapesend-setup-accept').click();await page.locator('#tapesend-setup-dialog').waitFor({state:'hidden',timeout:120000});
  }
  assert.deepEqual(walletCalls.map(c=>c.transactions),[4,4]);
  const callsBeforeReuse=structuredClone(walletCalls);await buyer.locator('#open-tapesend').click();await buyer.waitForFunction(()=>document.getElementById('tapesend-setup-state').textContent.includes('使用现有主钱包容器'));assert.match(await buyer.locator('#tapesend-setup-costs').textContent(),/最多支出0(?:\.0+)? (?:BNB|OKB)/);await buyer.locator('#tapesend-setup-accept').click();await buyer.locator('#tapesend-setup-dialog').waitFor({state:'hidden'});assert.deepEqual(walletCalls,callsBeforeReuse);
  const rt=server.tapeSendSetup.runtimes[chainId],b=rt.mainWallet.binding(roots[0].address);assert(b.endpoint);assert.equal(b.endpoint.current.toLowerCase(),roots[0].address.toLowerCase());assert.equal(rt.binding(roots[0].address),null);
  await buyer.locator('#chat-mode-menu summary').click();await buyer.locator('#choose-tapesend').click();
  let interruptOnce=true;await buyer.route('**/api/orders/'+id+'/chat/message-context',route=>{if(interruptOnce){interruptOnce=false;return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'LOCAL fixture intentional connection interruption'})})}return route.continue()});
  await buyer.locator('#message').fill('LOCAL fork browser encrypted message one');await buyer.locator('#send-message').click();await buyer.locator('#confirm-dialog').waitFor({state:'visible'});assert((await buyer.locator('#action-title').textContent()).includes('本订单'));await buyer.locator('#action-accept').click();
  await buyer.getByRole('button',{name:'继续上链',exact:true}).waitFor();assert.equal(server.store.data.orders[id].messages.at(-1).transport.status,'queued');assert.equal(server.store.data.orders[id].messages.at(-1).transport.rawTransaction,undefined);await buyer.getByRole('button',{name:'继续上链',exact:true}).click();
  await waitState(()=>server.store.data.orders[id].messages.some(m=>m.transport?.rootIntent?.candidateHash));await provider.send('hardhat_mine',['0x3']);await server.chatRail.syncMessage(server.store.data.orders[id],roots[0].address,server.store.data.orders[id].messages.at(-1).id);assert.equal(server.store.data.orders[id].messages.at(-1).transport.status,'confirmed');
  const signatures=walletCalls[0].signatures,transactions=walletCalls.map(c=>c.transactions);
  await buyer.locator('#message').fill('LOCAL fork browser root TapeSend message two, explicit Gas prompt');await buyer.locator('#send-message').click();await waitState(()=>server.store.data.orders[id].messages.filter(m=>m.transport?.rootIntent?.candidateHash).length===2);await provider.send('hardhat_mine',['0x3']);await server.chatRail.syncMessage(server.store.data.orders[id],roots[0].address,server.store.data.orders[id].messages.at(-1).id);
  assert.equal(walletCalls[0].signatures,signatures);assert.deepEqual(walletCalls.map(c=>c.transactions),[transactions[0]+1,transactions[1]]);assert.equal(server.store.data.orders[id].messages.at(-1).transport.status,'confirmed');assert.equal(errors.length,0,errors.join('\n'));
  assert.equal(server.store.data.orders[id].messages.filter(m=>m.transport?.kind==='root-transaction').length,2);assert(!server.store.data.orders[id].funding);assert.equal(rt.mainWallet.binding(roots[0].address).endpoint.current,roots[0].address);
  await buyer.screenshot({path:path.join(temp,'mainnet-chat-fixture.png'),fullPage:true});
  console.log(JSON.stringify({passed:true,localForkOnly:true,sourceChainId:chainId,mainnetTransactions:0,realWalletAppTested:false,syntheticEip1193Wallet:true,rootContainerPurchase:true,containerStaysInRoot:true,noAuxiliaryFunding:true,readyReuseNoPayment:true,oneMessageSignatureGrant:true,eachMessageWalletGasPrompt:true,actualHubReceipts:true,originalInterruptedMessageResumed:true,caseFundingUntouched:true,errors:0,evidence:temp,catalogSampleOnly:true}));
}catch(error){
  console.error(JSON.stringify({failure:error.message,pageErrors:errors,requestErrors,walletCalls,orders:Object.values(server?.store.data.orders||{}).map(o=>({id:o.id,permissions:Object.values(o.chatPermissions||{}).map(p=>({kind:p.kind,used:p.used,gasBudget:p.value.gasBudget})),messages:o.messages.map(m=>({id:m.id,status:m.transport?.status,hash:m.transport?.transactionHash,error:m.transport?.error}))})),evidence:temp}));
  for(let i=0;i<pages.length;i++){await pages[i].screenshot({path:path.join(temp,'failure-'+i+'.png'),fullPage:true});console.error(JSON.stringify({page:i,text:(await pages[i].locator('body').innerText()).slice(-5000)}))}throw error;
}finally{clearInterval(mining);await browser?.close();await server?.close();provider?.destroy();witness?.destroy();child.kill()}
