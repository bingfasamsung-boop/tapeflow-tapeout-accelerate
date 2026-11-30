import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
// Use the workspace dependency in local mode; deployed service installs its own.
const require=createRequire(import.meta.url);
let E;try{E=require('ethers')}catch{E=createRequire(new URL('../../../contracts/package.json',import.meta.url))('ethers')}
const A=require('../../../web/advanced-core.js')(E);
export function createMerchantServer({provider,chainId,hub,apiKey,dataFile,publicUrl,confirmations=12,webhookUrl='',webhookSecret='',fetcher=fetch,clock=()=>Math.floor(Date.now()/1000),requestsPerMinute=120}){
  if(!Number.isSafeInteger(confirmations)||confirmations<2||!E.isAddress(hub)||!Number.isSafeInteger(chainId)||chainId<1)throw Error('Invalid chain/Hub/confirmation configuration');
  if(!apiKey||apiKey.length<24)throw Error('MERCHANT_API_KEY must contain at least 24 characters');
  if(webhookUrl){const u=new URL(webhookUrl);if(u.protocol!=='https:'||!webhookSecret||webhookSecret.length<24)throw Error('Webhook needs a fixed HTTPS URL and a strong secret')}
  let db={orders:{},usedTransactions:{},outbox:[]},loaded=false,queue=Promise.resolve();
  const serial=fn=>{const r=queue.then(async()=>{try{return await fn()}catch(e){loaded=false;throw e}});queue=r.catch(()=>{});return r};
  async function load(){if(loaded)return;try{db=JSON.parse(await fs.readFile(dataFile,'utf8'));if(!db.orders||!db.usedTransactions||!Array.isArray(db.outbox))throw Error('Invalid order store')}catch(e){if(e.code!=='ENOENT')throw e;db={orders:{},usedTransactions:{},outbox:[]}}loaded=true}
  async function save(){await fs.mkdir(path.dirname(dataFile),{recursive:true});const tmp=dataFile+'.tmp',handle=await fs.open(tmp,'w',0o600);try{await handle.writeFile(JSON.stringify(db));await handle.sync()}finally{await handle.close()}await fs.rename(tmp,dataFile)}
  const authorized=value=>{const a=Buffer.from(value||''),b=Buffer.from('Bearer '+apiKey);return a.length===b.length&&crypto.timingSafeEqual(a,b)};
  async function readBody(req){let s='',length=0;for await(const c of req){length+=c.length;if(length>16384)throw Error('Request too large');s+=c}return JSON.parse(s||'{}')}
  function reply(res,status,value){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value))}
  function publicOrder(o){return{...o,paymentRequest:{chainId,recipient:o.recipient,token:o.token,amount:o.amount,orderId:o.reference,useHub:true,baseUrl:publicUrl}}}
  let rateWindow=0,rateCount=0;
  const server=http.createServer(async(req,res)=>{
    try{
      const u=new URL(req.url,'http://localhost');
      if(req.method==='GET'&&u.pathname==='/health'){try{const [n,code]=await Promise.all([provider.getNetwork(),provider.getCode(hub)]);await serial(async()=>{await load();await save()});const ok=Number(n.chainId)===chainId&&code!=='0x';return reply(res,ok?200:503,{ok,chainId,hub,confirmations,storeWritable:true})}catch{return reply(res,503,{ok:false,chainId,hub,storeWritable:false})}}
      if(!authorized(req.headers.authorization))return reply(res,401,{error:'Unauthorized'});
      const window=Math.floor(clock()/60);if(window!==rateWindow){rateWindow=window;rateCount=0}if(++rateCount>requestsPerMinute)return reply(res,429,{error:'Rate limit exceeded'});
      const result=await serial(async()=>{
        await load();
        if(req.method==='POST'&&u.pathname==='/v1/orders'){
          const b=await readBody(req),reference=String(b.reference||'');
          if(!/^[A-Za-z0-9_-]{1,96}$/.test(reference))throw Error('Invalid reference');
          const recipient=A.address(b.recipient),token=await A.token(provider,b.token||E.ZeroAddress),units=A.amount(b.amount,token.decimals);
          const expiresAt=Number(b.expiresAt||clock()+86400);if(!Number.isSafeInteger(expiresAt)||expiresAt<=clock()||expiresAt>clock()+30*86400)throw Error('Invalid expiry');
          const spec={recipient,token:token.address,amount:String(b.amount),amountUnits:units.toString()};
          if(Object.hasOwn(db.orders,reference)){const old=db.orders[reference];if(Object.keys(spec).some(k=>old[k]!==spec[k]))throw Error('Reference already exists with different fields');return[200,publicOrder(old)]}
          const block=await provider.getBlock('latest');
          const o={reference,...spec,chainId,decimals:token.decimals,symbol:token.symbol,referenceId:E.id(reference),hub,createdAt:clock(),createdBlock:block.number,expiresAt,status:'pending',receipt:null};
          Object.defineProperty(db.orders,reference,{value:o,enumerable:true,writable:true,configurable:true});await save();return[201,publicOrder(o)];
        }
        if(req.method==='POST'&&u.pathname==='/v1/payments/verify'){
          const b=await readBody(req),reference=String(b.reference||''),o=Object.hasOwn(db.orders,reference)?db.orders[reference]:null;if(!o)throw Error('Order not found');
          if(o.status==='paid'){if(A.same(o.receipt.txHash,b.txHash))return[200,publicOrder(o)];throw Error('Order already paid')}
          const key=chainId+':'+String(b.txHash).toLowerCase();if(db.usedTransactions[key])throw Error('Transaction already assigned to another order');
          const receipt=await A.verifyTransfer(provider,{chainId,txHash:b.txHash,recipient:o.recipient,token:o.token,minimumAmount:o.amountUnits,confirmations,hub,referenceId:o.referenceId,notAfter:o.expiresAt});
          if(receipt.blockNumber<=o.createdBlock)throw Error('Payment predates order');
          o.status='paid';o.receipt=receipt;db.usedTransactions[key]=o.reference;
          if(webhookUrl)db.outbox.push({id:crypto.randomUUID(),reference:o.reference,event:'payment.confirmed',createdAt:clock(),attempts:0,nextAt:0,deliveredAt:0});
          await save();return[200,publicOrder(o)];
        }
        if(req.method==='GET'&&u.pathname.startsWith('/v1/orders/')){const reference=decodeURIComponent(u.pathname.slice(11)),o=Object.hasOwn(db.orders,reference)?db.orders[reference]:null;return o?[200,publicOrder(o)]:[404,{error:'Not found'}]}
        return[404,{error:'Not found'}];
      });reply(res,...result);
    }catch(e){reply(res,400,{error:String(e.message).slice(0,240)})}
  });
  server.requestTimeout=10000;server.headersTimeout=10000;server.maxConnections=64;
  // Durable at-least-once callbacks. Merchants deduplicate X-TapeFlow-Event-Id.
  async function deliver(){return serial(async()=>{
    await load();const item=db.outbox.find(x=>!x.deliveredAt&&x.nextAt<=clock());if(!item||!webhookUrl)return;
    const body=JSON.stringify({id:item.id,event:item.event,order:publicOrder(db.orders[item.reference])}),timestamp=String(clock());
    const signature=crypto.createHmac('sha256',webhookSecret).update(timestamp+'.'+body).digest('hex');
    item.attempts++;try{const r=await fetcher(webhookUrl,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json','X-TapeFlow-Event-Id':item.id,'X-TapeFlow-Timestamp':timestamp,'X-TapeFlow-Signature':signature},body,signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('Webhook failed');item.deliveredAt=clock()}catch{item.nextAt=clock()+Math.min(3600,10*2**Math.min(item.attempts,8))}await save();
  })}
  return{server,deliver};
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===path.resolve(process.argv[1])){
  const chainId=Number(process.env.CHAIN_ID||56),provider=new E.JsonRpcProvider(process.env.RPC_URL,chainId);
  if(!process.env.RPC_URL||!process.env.HUB_ADDRESS)throw Error('RPC_URL and HUB_ADDRESS required');
  const app=createMerchantServer({provider,chainId,hub:E.getAddress(process.env.HUB_ADDRESS),apiKey:process.env.MERCHANT_API_KEY,dataFile:process.env.DATA_FILE||'./data/orders.json',publicUrl:process.env.PUBLIC_URL||'https://tapeflow.world/',confirmations:Number(process.env.CONFIRMATIONS||12),webhookUrl:process.env.WEBHOOK_URL,webhookSecret:process.env.WEBHOOK_SECRET});
  app.server.listen(Number(process.env.PORT||3020),process.env.BIND_ADDRESS||'127.0.0.1');
  const t=setInterval(()=>app.deliver().catch(()=>{}),5000);t.unref();
}
