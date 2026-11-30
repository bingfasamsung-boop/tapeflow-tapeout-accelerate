import http from 'node:http';
import fs from 'node:fs/promises';
import {settlementStatus} from './settlement-status.mjs';
import path from 'node:path';
import crypto from 'node:crypto';
import {isIP} from 'node:net';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {LocalStore} from './store.mjs';
import {CHAINS,ZERO,signing,ruleApproval,builtInAssets,normalizedAsset,messageRecordText} from '../public/protocol.mjs';
import {readToken as chainReadToken} from './assets.mjs';
import {EscrowChain} from './chain.mjs';
import {deploymentPackage,defaults,verifyDeployment} from './deployment.mjs';
import {createEscrowKeeper} from './escrow-keeper.mjs';
import {prepareDemoArbiters,separateLegacyDemoChains} from './demo-arbiter.mjs';
import {loadDemoWallets,DEMO_LABELS} from './demo-wallets.mjs';
import {applySupplement} from './supplements.mjs';
import {mergeRefundEvents} from './refund-events.mjs';
import {recordOrderEvent,mergeOperationEvents} from './order-events.mjs';
import {readOperationEvents} from './chain-operation-events.mjs';
import {readConfirmedEvidence,mergeConfirmedEvidence,createEvidenceRecovery} from './evidence-sync.mjs';
import {ChatRail} from './chat-rail.mjs';
import {TapeSendSetup} from './tapesend-setup.mjs';
import {openMainnetTapeSend} from './mainnet-tapesend.mjs';
import {readAccessText} from '../public/read-access-protocol.mjs';
import {createRelayProfiles} from './relay-profiles.mjs';
const base=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(import.meta.url),E=require(path.resolve(base,'../../contracts/node_modules/ethers'));
const check=(value,status,message)=>{if(!value){const e=new Error(message);e.status=status;throw e}};
const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
const opaque=(value,max=150000)=>{check(typeof value==='string'&&/^0x[0-9a-f]+$/i.test(value)&&value.length<=max&&value.length>=62,400,'无效或过大的加密内容');return value};
const bytes32=value=>typeof value==='string'&&/^0x[0-9a-f]{64}$/i.test(value);
const profileKey=(chain,wallet)=>chain+':'+wallet.toLowerCase();
function participant(o,w){return same(o.creator,w)||same(o.buyer,w)||same(o.seller,w)}
function room(data,id,w){const o=data.orders[id];check(o&&participant(o,w),404,'订单不存在或当前钱包无权查看');return o}
function baseOrderView(o,w,data){const copy=structuredClone(o);delete copy.inviteHash;delete copy.inviteCipher;delete copy.attachments;copy.myEnvelope=copy.envelopes[w.toLowerCase()]||null;copy.otherHasEnvelope=Boolean(copy.envelopes[(same(w,o.buyer)?o.seller:o.buyer).toLowerCase()]);copy.evidenceStored=Object.fromEntries(Object.keys(o.chainState?.evidenceAuthorized||{}).map(address=>[address,Boolean(o.envelopes[address])]));delete copy.envelopes;copy.creatorPublicKey=data.profiles[profileKey(o.chainId,o.creator)]?.publicKey;const other=same(w,o.buyer)?o.seller:o.buyer;copy.otherPublicKey=data.profiles[profileKey(o.chainId,other)]?.publicKey||null;return copy}
function editable(o){check(!o.cancelled&&!o.frozen,409,'订单已取消或规则已固定，不能修改');check(Date.now()<o.inviteExpiresAt||o.joined,410,'邀请已过期')}
export async function startServer({port=8894,directory=path.join(base,'.local'),demo=false,readToken=chainReadToken,chain:configuredChain,localKeeper=false,publicOrigin=null,canaryWallets=null,fundingEnabled=true,evidenceRecoveryIntervalMs=30000,mainnetTapeSendEnabled=false,mainnetTapeSendFactory=null}={}){
  if(publicOrigin){const parsed=new URL(publicOrigin);check(parsed.protocol==='https:'&&parsed.origin===publicOrigin&&!parsed.username&&!parsed.password&&!demo&&!localKeeper,400,'正式来源必须是 HTTPS，且关闭所有演示模式')}
  canaryWallets=canaryWallets?.length?canaryWallets:null;
  const allowedCanary=canaryWallets?new Set(canaryWallets.map(a=>E.getAddress(a).toLowerCase())):null;
  check(!allowedCanary||publicOrigin&&allowedCanary.size>=2,400,'主网验收需配置独立钱包白名单');
  const store=await new LocalStore(directory).open(),sessions=new Map(),challenges=new Map(),attempts=new Map();
  const chain=configuredChain===undefined?await EscrowChain.open(directory):configuredChain;
  function view(o,w,data){const copy=baseOrderView(o,w,data);copy.viewerRole=same(w,o.buyer)?'buyer':same(w,o.seller)?'seller':'arbiter';copy.defaultArbiter=chain?.public(o.chainId,o)?.defaultArbiter||null;return copy}
  const chainSyncs=new Map();
  async function syncChain(o){
    if(!chain||!o.funding)return o;
    if(chainSyncs.has(o.id))return chainSyncs.get(o.id);
    const job=(async()=>{
      o=store.data.orders[o.id]||o;const snapshot=await chain.snapshot(o);
      if(snapshot?.escrowId){const ct=chain.contract(o.chainId,undefined,o),opts={blockTag:snapshot.checkedBlock};snapshot.fallbackApprovals={[o.buyer.toLowerCase()]:await ct.fallbackApproval(snapshot.escrowId,o.buyer,opts),[o.seller.toLowerCase()]:await ct.fallbackApproval(snapshot.escrowId,o.seller,opts)}}
      // RPC log backfill must not block recovery of an already confirmed key.
      // Failed scans retain their old cursor and are retried on later cycles.
      const batches=await Promise.allSettled([chain.refundEvents(o,snapshot),readOperationEvents(chain,o,snapshot)]),[refundBatch,operationBatch]=batches.map(r=>r.status==='fulfilled'?r.value:null);
      const evidence=await readConfirmedEvidence(chain,o,snapshot,operationBatch);if(evidence)snapshot.evidenceAuthorized=evidence.authorized;
      return store.mutate(data=>{const current=data.orders[o.id];if(current?.funding?.digest!==o.funding.digest)return current;mergeRefundEvents(current,refundBatch);mergeOperationEvents(current,operationBatch);if(!current.chainState||snapshot?.checkedBlock>=current.chainState.checkedBlock){current.chainState=snapshot;mergeConfirmedEvidence(current,evidence)}return structuredClone(current)});
    })();chainSyncs.set(o.id,job);try{return await job}finally{if(chainSyncs.get(o.id)===job)chainSyncs.delete(o.id)}
  }
  async function authorizedRoom(id,wallet){const o=store.data.orders[id];check(o,404,'订单不存在');if(participant(o,wallet))return syncChain(o);check(chain&&o.funding,404,'订单不存在或当前钱包无权查看');const current=await syncChain(o),state=current.chainState;check(state?.disputedAt&&(same(state.arbiter,wallet)||same(chain.entry(o.chainId,o).defaultArbiter,wallet)&&(state.intervened||state.status===5&&(state.chainTime||Date.now())>=state.disputedAt+15*86400000)),404,'订单不存在或当前钱包无权查看');return current}
  let demoWallets=[];
  if(demo){if(Object.values(chain?.config||{}).some(c=>c.mode!=='local'))throw new Error('演示钱包只允许本机测试配置');demoWallets=await loadDemoWallets(directory)}
  if(demo&&chain){await separateLegacyDemoChains({chain,store,directory});await prepareDemoArbiters({chain,demoWallets,store})}
  const mainnetTapeSend=await(mainnetTapeSendFactory?mainnetTapeSendFactory({E,store}):openMainnetTapeSend(E,{directory,store,enabled:mainnetTapeSendEnabled,publicOrigin,canaryWallets,demo}));
  const chatRail=mainnetTapeSend?.rail||await ChatRail.open({chain,directory,demoWallets,demo});
  const tapeSendSetup=mainnetTapeSend?.setup||await TapeSendSetup.open({rail:chatRail,directory,wallets:demoWallets});
  const cookieName=publicOrigin?'__Host-tf_room':'tf_local_room';let origin;
  const relayProfiles=createRelayProfiles({store,E,authorizedRoom});
  const server=http.createServer(async(req,res)=>{
    const send=(status,value)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8'});res.end(JSON.stringify(value))};
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');
    try{
      check(req.headers.host===new URL(origin).host,403,'仅接受本地预览地址');
      if(publicOrigin&&req.headers.origin===origin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Credentials','true');res.setHeader('Vary','Origin')}
      if(req.method==='OPTIONS'){
        const requested=(req.headers['access-control-request-headers']||'').toLowerCase().split(',').map(v=>v.trim()).filter(Boolean);
        check(publicOrigin&&req.headers.origin===origin&&req.headers['access-control-request-method']==='POST'&&requested.every(v=>v==='content-type'),403,'预检来源或请求头不允许');
        res.writeHead(204,{'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'300'});res.end();return;
      }
      if(req.method!=='GET')check(req.headers.origin===origin,403,'请求来源不匹配');
      const url=new URL(req.url,origin),route=url.pathname;
      if(route.startsWith('/api/')){const suppliedIp=req.headers['x-real-ip'],clientIp=publicOrigin&&req.socket.remoteAddress==='127.0.0.1'&&typeof suppliedIp==='string'&&isIP(suppliedIp)?suppliedIp:req.socket.remoteAddress;const key='http:'+clientIp,bucket=attempts.get(key)||{count:0,until:Date.now()+60000};if(bucket.until<Date.now()){bucket.count=0;bucket.until=Date.now()+60000}check(++bucket.count<=600,429,'请求过于频繁，请稍后再试');attempts.set(key,bucket)}
      for(const [key,c] of challenges)if(c.expiresAt<Date.now())challenges.delete(key);for(const [key,c]of sessions)if(c.expiresAt<Date.now())sessions.delete(key);
      res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
      if(publicOrigin)res.setHeader('Strict-Transport-Security','max-age=15552000');
      if(publicOrigin&&(route==='/deploy'||route.startsWith('/api/deploy/')))check(false,404,'部署工具仅在本机开放');
      let body={};if(req.method==='POST'){let chunks=[],size=0;for await(const c of req){size+=c.length;check(size<=6*1024*1024,413,'请求内容过大');chunks.push(c)}body=JSON.parse(Buffer.concat(chunks).toString()||'{}')}
      if(route==='/api/meta')return send(200,{demo,canary:Boolean(allowedCanary),fundingEnabled,automaticSettlement:await settlementStatus(),evidenceRecovery:{enabled:Boolean(chain),confirmedAuthorizationsOnly:true,offline:true},relay:{enabled:true,chains:[196],alpha:true,kind:'self-identity',host:'relay1.taperelay.com:4246',requiresCircuit:false,gasPerMessage:false,evidenceArchive:'signed-encrypted-order-records'},chains:CHAINS,demoWallets:demoWallets.map((w,i)=>({address:w.address,label:DEMO_LABELS[i]||'演示钱包 '+(i+1)})),funding:Object.fromEntries(Object.keys(CHAINS).map(id=>[id,chain?.public(Number(id))||null])),doubleFunding:Object.fromEntries(Object.keys(CHAINS).map(id=>[id,chain?.public(Number(id),{escrowMode:'double'})||null])),chat:Object.fromEntries(Object.keys(CHAINS).map(id=>[id,chatRail?.public(Number(id))||null])),tapeSendSetup:{...(tapeSendSetup?.public()||{enabled:false,realPurchasesEnabled:false}),retiredChains:[196]},mainnetFundingEnabled:fundingEnabled&&Object.values(chain?.config||{}).some(c=>c.mode==='mainnet')});
      if(route==='/api/deploy/package'&&req.method==='GET')return send(200,await deploymentPackage(url.searchParams.get('mode')||'single'));
      if(route==='/api/deploy/defaults'&&req.method==='POST')return send(200,await defaults(Number(body.chainId)));
      if(route==='/api/deploy/verify'&&req.method==='POST')return send(200,await verifyDeployment(body));
      if(route==='/api/auth/capabilities'&&req.method==='GET')return send(200,{readOnlyOrderAccess:true,communicationUnlockOnDemand:true,readSessionDelegatesMessages:false});
      if(route==='/api/crypto-context'&&req.method==='POST'){const wallet=E.getAddress(body.wallet),chainId=Number(body.chainId);check(CHAINS[chainId],400,'网络无效');const profile=store.data.profiles[profileKey(chainId,wallet)];return send(200,{scheme:profile?(profile.cryptoScheme||1):2,legacyOrigin:profile?.keyOrigin||origin})}
      if(route==='/api/demo/sign'){
        check(demo,404,'演示签名未开启');const wallet=demoWallets[body.index];check(wallet,400,'演示身份无效');
        if(body.text){check(body.text.startsWith('TapeFlow LOCAL encrypted draft key\n')||body.text.startsWith('TapeFlow encrypted order access v2\n')||[...challenges.values()].some(c=>c.text===body.text),403,'不允许此类签名');return send(200,{signature:await wallet.signMessage(body.text)})}
        const typed=body.typed,local=typed?.domain?.name==='TapeFlow Local Negotiation'&&typed.domain.verifyingContract===ZERO&&Object.keys(typed.types).every(k=>['Join','Rules','Supplement','SupplementDecision'].includes(k)),funding=Object.values(chain?.config||{}).flatMap(c=>[c,...(c.previousContracts||[]),...(c.doubleContract?[c.doubleContract]:[])]).some(c=>c.mode==='local'&&c.rpcChainId===Number(typed?.domain?.chainId)&&same(c.contract,typed?.domain?.verifyingContract))&&typed?.domain?.name==='TapeFlow Escrow Agreement'&&Object.keys(typed.types).every(k=>k==='Agreement');const chat=chatRail&&typed?.domain?.name==='TapeFlow Order Chat'&&Object.keys(typed.types).every(k=>k==='ChatPermission')&&Object.entries(chatRail.config).some(([logical,c])=>Number(typed.domain.chainId)===c.rpcChainId&&same(c.contract,typed.domain.verifyingContract)&&Number(typed.value.logicalChainId)===Number(logical));check(local||funding||chat,403,'演示钱包只允许本地签名');return send(200,{signature:await wallet.signTypedData(typed.domain,typed.types,typed.value)});
      }
      if(route==='/api/auth/challenge'){
        check(req.method==='POST'&&(!body.purpose||body.purpose==='read'),400,'身份验证用途无效');
        const wallet=E.getAddress(body.wallet),chainId=Number(body.chainId);check(CHAINS[chainId],400,'钱包或网络无效');
        check(!allowedCanary||allowedCanary.has(wallet.toLowerCase()),403,'新版担保当前仅供指定钱包做主网小额验收，尚未开放商用入口');
        if(body.purpose==='read'){
          check(!body.publicKey&&!body.recordPublicKey&&!body.cryptoScheme&&!body.keyOrigin,400,'只读身份验证不能委托消息或加密权限');check(challenges.size<1000,429,'登录请求过多，请稍后重试');
          const id=crypto.randomUUID(),expiresAt=Date.now()+5*60*1000,text=readAccessText({origin,wallet,chainId,id,expiresAt});challenges.set(id,{text,wallet,chainId,scope:'read',expiresAt});return send(200,{id,text,origin,expiresAt});
        }
        check(bytes32(body.publicKey),400,'加密公钥无效');
        check(!body.recordPublicKey||bytes32(body.recordPublicKey),400,'消息签名公钥无效');
        const id=crypto.randomUUID(),expiresAt=Date.now()+5*60*1000,text=`TapeFlow local sign-in\nOrigin: ${origin}\nWallet: ${wallet}\nChain: ${chainId}\nPublic key: ${body.publicKey}\n${body.recordPublicKey?'Record signing key: '+body.recordPublicKey+'\n':''}Nonce: ${id}\nExpires: ${expiresAt}\nThis signature only opens a local negotiation session and delegates encrypted-message signing; it does not approve payment.`;
        check(!body.cryptoScheme||[1,2].includes(body.cryptoScheme),400,'加密身份版本无效');check(challenges.size<1000,429,'登录请求过多，请稍后重试');challenges.set(id,{text,wallet,chainId,publicKey:body.publicKey,recordPublicKey:body.recordPublicKey,cryptoScheme:body.cryptoScheme||1,keyOrigin:body.keyOrigin||origin,expiresAt});return send(200,{id,text});
      }
      if(route==='/api/auth/verify'){
        const c=challenges.get(body.id);check(c&&Date.now()<c.expiresAt,401,'登录签名已过期');check(same(E.verifyMessage(c.text,body.signature),c.wallet),401,'钱包签名不匹配');challenges.delete(body.id);
        if(c.scope!=='read')await store.mutate(data=>{const key=profileKey(c.chainId,c.wallet),old=data.profiles[key];check(!old||old.publicKey===c.publicKey,409,'加密公钥不一致，请用原钱包解锁');data.profiles[key]={wallet:c.wallet,publicKey:c.publicKey,cryptoScheme:old?.cryptoScheme||c.cryptoScheme,keyOrigin:old?.keyOrigin||c.keyOrigin}});
        const token=crypto.randomBytes(32).toString('hex');sessions.set(token,{wallet:c.wallet,chainId:c.chainId,scope:c.scope==='read'?'read':'communication',recordProof:c.recordPublicKey?{publicKey:c.recordPublicKey,challenge:c.text,signature:body.signature}:null,expiresAt:Date.now()+60*60*1000});res.setHeader('Set-Cookie',`${cookieName}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=3600${publicOrigin?'; Secure':''}`);return send(200,{wallet:c.wallet,chainId:c.chainId,scope:c.scope==='read'?'read':'communication'});
      }
      if(!route.startsWith('/api/')){
        const files={'/':'index.html','/deploy':'deploy.html','/deploy.mjs':'deploy.mjs','/app.mjs':'app.mjs','/identity.mjs':'identity.mjs','/funding.mjs':'funding.mjs','/arbiter-registration.mjs':'arbiter-registration.mjs','/archive-provider.mjs':'archive-provider.mjs','/funding-protocol.mjs':'funding-protocol.mjs','/style.css':'style.css','/protocol.mjs':'protocol.mjs','/vendor/ethers.js':'../../../web/vendor/ethers.umd.min.js','/vendor/crypto.js':'../../../web/vendor/tapeflow-case-crypto.js','/vendor/qr.js':'../../../web/vendor/qrcode-generator.min.js','/mark.svg':'../../../web/assets/tapeflow-mark.svg'};
        files['/wallet-balance-ui.js']='wallet-balance-ui.js';
        files['/wallet-loading.js']='wallet-loading.js';
        files['/read-access-protocol.mjs']='read-access-protocol.mjs';
        for(const name of ['chat-account-protocol','chat-intent-store','tapesend-account-setup','tapesend-mainnet-protocol','tapesend-mainnet-browser','main-wallet-tapesend-protocol','main-wallet-tapesend-browser','setup-request','chat-recovery-protocol','chat-maintenance','container-import-protocol','wallet-session','wallet-account','order-chat-protocol','encrypted-root-browser','chat-deployment-protocol'])files['/'+name+'.mjs']=name+'.mjs';
        files['/evidence-status.mjs']='evidence-status.mjs';files['/tapesend-setup.mjs']='tapesend-setup.mjs';files['/chat.mjs']='chat.mjs';files['/chat-protocol.mjs']='chat-protocol.mjs';files['/vendor/chat-crypto.js']='vendor/chat-crypto.js';files['/supplements.mjs']='supplements.mjs';files['/refund-notices.mjs']='refund-notices.mjs';files['/operation-notices.mjs']='operation-notices.mjs';files['/completion-policy.mjs']='completion-policy.mjs';files['/review-policy.mjs']='review-policy.mjs';files['/order-dashboard.mjs']='order-dashboard.mjs';check(files[route],404,'页面不存在');const file=path.resolve(base,'public',files[route]),ext=path.extname(file);res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml'})[ext]);res.end(await fs.readFile(file));return;
      }
      const token=req.headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith(cookieName+'='))?.slice(cookieName.length+1),session=sessions.get(token);check(session&&session.expiresAt>Date.now(),401,'请连接钱包并签名登录');const w=session.wallet;
      if(route==='/api/logout'){sessions.delete(token);res.setHeader('Set-Cookie',`${cookieName}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${publicOrigin?'; Secure':''}`);return send(200,{ok:true})}
      if(route==='/api/auth/session'&&req.method==='GET')return send(200,{wallet:w,chainId:session.chainId,expiresAt:session.expiresAt,scope:session.scope||'communication',publicKey:store.data.profiles[profileKey(session.chainId,w)]?.publicKey,recordPublicKey:session.recordProof?.publicKey||null});
      if(session.scope==='read')check(req.method==='GET'&&(route==='/api/orders'||/^\/api\/orders\/TF-[A-F0-9]{16}$/.test(route)),403,'当前仅授权查看订单概览；消息和操作需在订单中解锁');
      if(session.chainId===196&&/^\/api\/tapesend\/(?:main\/(?:quote|register|authorize)|setup\/(?:quote|authorize|execute|import-quote|import-authorize))$/.test(route))check(false,410,'X Layer 新消息已改用 TapeRelay，无需购买聊天容器；旧记录和资产取回仍保留');
      if(route.startsWith('/api/tapesend/main/')){
        const r=tapeSendSetup?.runtimes?.[session.chainId]?.mainWallet;check(r,409,'当前尚未配置主钱包 TapeSend');
        if(route==='/api/tapesend/main/status'&&req.method==='GET')return send(200,r.selected(w)?await r.status(w):{selected:false,ready:false,automaticAvailable:false});
        if(route==='/api/tapesend/main/quote'&&req.method==='POST')return send(200,await r.quote(w,body));
        if(route==='/api/tapesend/main/register'&&req.method==='POST')return send(200,await r.register(w,body.quoteId));
        if(route==='/api/tapesend/main/select-isolated'&&req.method==='POST')return send(200,await r.selectIsolated(w));
        if(route==='/api/tapesend/main/authorize'&&req.method==='POST')return send(200,await r.authorize(w,body));
        if(route==='/api/tapesend/main/operations'&&req.method==='GET')return send(200,{operations:r.operations(w).slice(0,50)});
        if(route==='/api/tapesend/main/sync'&&req.method==='POST')return send(200,await r.sync(w,body.operationId));
        if(route==='/api/tapesend/main/intent'&&req.method==='POST')return send(200,await r.intent(w,body.operationId,body.step));
        if(route==='/api/tapesend/main/hash'&&req.method==='POST')return send(200,await r.attach(w,body.operationId,body.step,body.hash));
        if(route==='/api/tapesend/main/cancel-rejected'&&req.method==='POST')return send(200,await r.cancelRejected(w,body.operationId,body.step));
        check(false,404,'主钱包 TapeSend 接口不存在');
      }
      if(route.startsWith('/api/tapesend/setup/')){
        check(tapeSendSetup,409,'当前未启用容器购买，普通聊天仍可使用；不会操作主网');
        try{
          if(tapeSendSetup.mode==='mainnet-isolated'){
            const r=tapeSendSetup.runtimes[session.chainId];check(r,409,'此链尚未配置 TapeSend 主网开通');
            if(route==='/api/tapesend/setup/status'&&req.method==='GET')return send(200,await r.status(w,E.getAddress(url.searchParams.get('account'))));
            if(route==='/api/tapesend/setup/import-info'&&req.method==='POST')return send(200,await r.containerImport.info(w,E.getAddress(body.account)));
            if(route==='/api/tapesend/setup/import-operations'&&req.method==='GET')return send(200,{operations:r.containerImport.operations(w).slice(0,20)});
            if(route==='/api/tapesend/setup/import-quote'&&req.method==='POST')return send(200,await r.containerImport.quote(w,E.getAddress(body.account),body));
            if(route==='/api/tapesend/setup/import-authorize'&&req.method==='POST')return send(200,await r.containerImport.authorize(w,body));
            if(route==='/api/tapesend/setup/import-hash'&&req.method==='POST')return send(200,await r.containerImport.attach(w,body.id,body.hash));
            if(route==='/api/tapesend/setup/import-sync'&&req.method==='POST')return send(200,await r.containerImport.sync(w,body.id));
            if(route==='/api/tapesend/setup/import-context'&&req.method==='POST')return send(200,await r.containerImport.context(w,body.id));
            if(route==='/api/tapesend/setup/quote'&&req.method==='POST')return send(200,await r.quote(w,E.getAddress(body.account),{separateAccountConfirmed:body.separateAccountConfirmed===true}));
            if(route==='/api/tapesend/setup/authorize'&&req.method==='POST')return send(200,await r.authorize(w,body));
            if(route==='/api/tapesend/setup/operations'&&req.method==='GET')return send(200,{operations:Object.values(store.data.tapeSendOperations||{}).filter(o=>o.chainId===session.chainId&&same(o.wallet,w)).sort((a,b)=>b.createdAt-a.createdAt).slice(0,50)});
            if(route==='/api/tapesend/setup/operation'&&req.method==='POST')return send(200,await r.operationStatus(w,body.operationId));
            if(route==='/api/tapesend/setup/funding'&&req.method==='POST')return send(200,await r.funding(w,body.operationId));
            if(route==='/api/tapesend/setup/funding-hash'&&req.method==='POST')return send(200,await r.fundingHash(w,body.operationId,body.hash));
            if(route==='/api/tapesend/setup/step-context'&&req.method==='POST')return send(200,await r.stepContext(w,body.operationId,body.step));
            if(route==='/api/tapesend/setup/step'&&req.method==='POST')return send(200,await r.submitStep(w,body.operationId,body));
            if(route==='/api/tapesend/setup/resume'&&req.method==='POST')return send(200,await r.resumeStep(w,body.operationId,body.step));
            if(route==='/api/tapesend/setup/maintenance-quote'&&req.method==='POST')return send(200,await r.maintenance.quote(w,body.kind,body.valueWei));
            if(route==='/api/tapesend/setup/maintenance-authorize'&&req.method==='POST')return send(200,await r.maintenance.authorize(w,body));
            if(route==='/api/tapesend/setup/maintenance-submit'&&req.method==='POST')return send(200,await r.maintenance.submit(w,body));
            if(route==='/api/tapesend/setup/maintenance-hash'&&req.method==='POST')return send(200,await r.maintenance.topupHash(w,body.id,body.hash));
            if(route==='/api/tapesend/setup/maintenance-sync'&&req.method==='POST')return send(200,await r.maintenance.sync(w,body.id));
            if(route==='/api/tapesend/setup/maintenance-resume'&&req.method==='POST')return send(200,await r.maintenance.resume(w,body.id));
            if(route==='/api/tapesend/setup/maintenance-info'&&req.method==='GET')return send(200,await r.maintenance.info(w));
            if(route==='/api/tapesend/setup/maintenance-renew'&&req.method==='POST')return send(200,await r.maintenance.renewQuote(w,body.id));
            check(false,404,'主网开通接口不存在');
          }
          if(route==='/api/tapesend/setup/status'&&req.method==='GET')return send(200,{ready:Boolean(await chatRail.endpoint(session.chainId,w))});
          if(route==='/api/tapesend/setup/quote'&&req.method==='GET')return send(200,await tapeSendSetup.quote(session.chainId,w));
          if(route==='/api/tapesend/setup/execute'&&req.method==='POST')return send(200,await tapeSendSetup.execute(session.chainId,w,body.quoteId));
          check(false,404,'开通操作不存在');
        }catch(e){return send(409,{error:e.message,transactions:e.setupTransactions||[]})}
      }
      if(route==='/api/funding/abi')return send(200,{abi:(url.searchParams.get('mode')==='double'?chain?.doubleArtifact:chain?.artifact)?.abi||[]});
      if(route==='/api/funding/register'&&req.method==='POST'){check(demo&&chain?.entry(session.chainId).mode==='local',403,'仅允许本机测试链');const wallet=demoWallets.find(v=>same(v.address,w));check(wallet,403,'真实钱包不能调用演示代签');const target={escrowMode:body.escrowMode==='double'?'double':'single'};await chain.checked(session.chainId,target);const ct=chain.contract(session.chainId,wallet.connect(chain.provider(session.chainId)),target),tx=await ct.registerInboxKey(store.data.profiles[profileKey(session.chainId,w)].publicKey);await tx.wait();return send(200,{hash:tx.hash})}
      if(route==='/api/funding/arbiter-key'&&req.method==='GET'){check(chain,409,'资金合约未配置');const address=E.getAddress(url.searchParams.get('wallet'));const target={escrowMode:url.searchParams.get('mode')==='double'?'double':'single'};const c=await chain.checked(session.chainId,target),head=await chain.provider(session.chainId).getBlockNumber(),checkedBlock=Math.max(0,head-(c.confirmations||1)+1),publicKey=await chain.contract(session.chainId,undefined,target).inboxPublicKey(address,{blockTag:checkedBlock});return send(200,{wallet:address,registered:publicKey!==E.ZeroHash,publicKey:publicKey===E.ZeroHash?null:publicKey,checkedBlock,confirmed:true})}
      if(route==='/api/tokens'&&req.method==='GET')return send(200,{assets:[...builtInAssets(session.chainId),...Object.values(store.data.tokens?.[profileKey(session.chainId,w)]||{})]});
      if(route==='/api/tokens/resolve'&&req.method==='POST'){
        check(Number(body.chainId)===session.chainId,409,'代币网络与钱包会话不一致');check(E.isAddress(body.address)&&!same(body.address,ZERO),400,'请输入有效代币合约，原生币请直接选择');
        let asset;try{asset=chain?.public(session.chainId)?.mode==='local'?await chain.readLocalToken(session.chainId,body.address):await readToken(session.chainId,body.address)}catch(e){check(false,422,'无法核验代币：'+String(e.message).slice(0,160))}normalizedAsset(asset);check(asset.chainId===session.chainId&&same(asset.address,body.address),400,'链上代币信息不匹配');
        if(body.save){check(body.save===true,400,'导入参数无效');await store.mutate(data=>{data.tokens??={};const key=profileKey(session.chainId,w);data.tokens[key]??={};check(Object.keys(data.tokens[key]).length<50||data.tokens[key][asset.address],413,'每条链最多导入 50 个代币');if(!builtInAssets(session.chainId).some(a=>same(a.address,asset.address)))data.tokens[key][asset.address]=asset})}
        return send(200,{asset});
      }
      if(route.startsWith('/api/profiles/')){const address=E.getAddress(route.slice(14));return send(200,{publicKey:store.data.profiles[profileKey(session.chainId,address)]?.publicKey||null})}
      if(route==='/api/orders'&&req.method==='GET'){const orders=[];for(const o of Object.values(store.data.orders).filter(o=>o.chainId===session.chainId)){try{orders.push(view(await authorizedRoom(o.id,w),w,store.data))}catch(e){if(e.status!==404)throw e}}const arbitrationEnabled=orders.some(o=>o.viewerRole==='arbiter')||[chain?.public(session.chainId),chain?.public(session.chainId,{escrowMode:'double'})].some(c=>c&&same(c.defaultArbiter,w))||demoWallets.slice(2,4).some(wallet=>same(wallet.address,w));return send(200,{orders,arbitrationEnabled})}
      if(route==='/api/orders'&&req.method==='POST'){
        check(!body.escrowMode||['single','double'].includes(body.escrowMode),400,'担保类型无效');check(body.escrowMode!=='double'||chain?.public(session.chainId,{escrowMode:'double'}),409,'当前链尚未开通双压资金流程');check(['buyer','seller'].includes(body.role)&&bytes32(body.inviteHash)&&bytes32(body.rulesHash),400,'订单参数无效');const target=body.expected?E.getAddress(body.expected):ZERO;check(target===ZERO||!same(target,w),400,'买卖双方不能使用同一钱包');
        check(Number.isInteger(body.inviteHours)&&body.inviteHours>=1&&body.inviteHours<=168,400,'邀请有效期需为 1–168 小时');
        check(Number.isInteger(body.paymentHours)&&body.paymentHours>=1&&body.paymentHours<=168,400,'付款有效期需为 1–168 小时');
        const id=body.id;check(/^TF-[A-F0-9]{16}$/.test(id),400,'订单号格式无效');
        const o={id,chainId:session.chainId,escrowMode:body.escrowMode||'single',creator:w,creatorRole:body.role,buyer:body.role==='buyer'?w:target,seller:body.role==='seller'?w:target,expected:target,joined:false,inviteHash:body.inviteHash,inviteCipher:opaque(body.inviteCipher,2000),inviteExpiresAt:Date.now()+body.inviteHours*3600000,createdAt:Date.now(),version:1,rulesHash:body.rulesHash,rulesCipher:opaque(body.rulesCipher),paymentHours:body.paymentHours,approvals:{},frozen:false,cancelled:false,envelopes:{[w.toLowerCase()]:opaque(body.envelope,500)},messages:[],history:[],attachments:{}};
        if(target!==ZERO){o.joined=true;o.inviteHash=null;o.inviteCipher=null}
        recordOrderEvent(o,'order-created',w,{directBinding:target!==ZERO},'created:'+id,o.createdAt);
        await store.mutate(data=>{check(!data.orders[id]&&!Object.values(data.orders).some(v=>o.inviteHash&&v.inviteHash===o.inviteHash),409,'订单号或邀请码重复');data.orders[id]=o});return send(201,view(o,w,store.data));
      }
      if(route==='/api/invite/resolve'){
        const bucket=attempts.get(w)||{count:0,until:Date.now()+60000};if(bucket.until<Date.now()){bucket.count=0;bucket.until=Date.now()+60000}check(++bucket.count<=30,429,'查询过于频繁，请稍后再试');attempts.set(w,bucket);
        const o=Object.values(store.data.orders).find(v=>v.inviteHash===body.inviteHash);check(o&&!o.joined&&!o.cancelled&&o.inviteExpiresAt>Date.now(),410,'邀请无效、已使用或已过期');check(o.chainId===session.chainId,409,'请先切换到订单所在链');check(!same(w,o.creator)&&(o.expected===ZERO||same(o.expected,w)),403,'只有指定钱包能加入');return send(200,{id:o.id,chainId:o.chainId,creator:o.creator,role:o.creatorRole==='buyer'?'seller':'buyer',inviteHash:o.inviteHash,inviteCipher:o.inviteCipher});
      }
      if(route==='/api/invite/join'){
        const result=await store.mutate(data=>{const o=data.orders[body.id];check(o&&!o.joined&&!o.cancelled&&o.inviteExpiresAt>Date.now()&&o.inviteHash===body.inviteHash,410,'邀请已使用、撤销或过期');check(o.chainId===session.chainId&&!same(w,o.creator)&&(o.expected===ZERO||same(o.expected,w)),403,'当前钱包不能加入');const role=o.creatorRole==='buyer'?'seller':'buyer',typed=signing(o,'Join',{orderId:o.id,inviteHash:body.inviteHash,wallet:w,role});check(same(E.verifyTypedData(typed.domain,typed.types,typed.value,body.signature),w),401,'加入签名不匹配');o.envelopes[w.toLowerCase()]=opaque(body.envelope,500);o[role]=w;o.joined=true;o.inviteHash=null;o.inviteCipher=null;o.approvals={};recordOrderEvent(o,'party-bound',w,{},'joined:'+o.id);return {order:view(o,w,data)}});return send(200,result);
      }
      const match=route.match(/^\/api\/orders\/(TF-[A-F0-9]{16})(?:\/(.*))?$/);check(match,404,'接口不存在');const [,id,action]=match;
      if(action==='relay-profiles'&&req.method==='GET')return send(200,await relayProfiles.list(id,session));
      if(action==='relay-profile'&&req.method==='POST')return send(200,await relayProfiles.put(id,session,body));
      if(action?.startsWith('chat/')){
        check(chatRail,409,'聊天上链通道尚未配置；普通消息仍可使用');const o=await authorizedRoom(id,w);check(o.chainId===session.chainId&&participant(o,w)&&o.joined&&!o.cancelled,403,'只有已绑定订单的买卖双方可使用聊天上链');const op=action.slice(5);
        if(op==='context'&&req.method==='GET')return send(200,await chatRail.context(o,w));
        if(mainnetTapeSend&&op==='message-context'&&req.method==='POST')return send(200,await chatRail.messageContext(o,w,body.messageId));
        if(mainnetTapeSend&&op==='submit'&&req.method==='POST')return send(200,await chatRail.submit(o,w,body.messageId,body.rawTransaction));
        if(mainnetTapeSend&&op==='sync-message'&&req.method==='POST')return send(200,await chatRail.syncMessage(o,w,body.messageId));
        if(mainnetTapeSend&&op==='resume-message'&&req.method==='POST')return send(200,await chatRail.resume(o,w,body.messageId));
        if(mainnetTapeSend&&op==='root-intent'&&req.method==='POST')return send(200,await chatRail.rootIntent(o,w,body.messageId));
        if(mainnetTapeSend&&op==='root-hash'&&req.method==='POST')return send(200,await chatRail.rootHash(o,w,body.messageId,body.hash));
        if(mainnetTapeSend&&op==='root-cancel'&&req.method==='POST')return send(200,await chatRail.rootCancel(o,w,body.messageId));
        if(op==='authorize'&&req.method==='POST'){check(session.chainId!==196,410,'X Layer 新消息已改用 TapeRelay，不再新建付费聊天授权；旧消息仍可查询与恢复');const permission=await chatRail.authorize(o,w,body.permission,body.signature);return send(200,await store.mutate(data=>{const current=data.orders[id];current.chatPermissions??={};current.chatPermissionIds??=[];check(!current.chatPermissionIds.includes(permission.id),409,'聊天权限不能重放或重置发送限额');check(current.chatPermissionIds.length<100,413,'授权更新数量已达上限');current.chatPermissionIds.push(permission.id);current.chatPermissions[w.toLowerCase()]=permission;return {permission}}))}
        if(op==='revoke'&&req.method==='POST'){const result=await store.mutate(data=>{const permission=data.orders[id].chatPermissions?.[w.toLowerCase()];check(permission,404,'尚未授权');permission.revoked=true;for(const m of data.orders[id].messages)if(same(m.sender,w)&&m.transport?.status==='queued'&&m.transport.permission.id===permission.id){m.transport.status='failed';m.transport.error='聊天权限已撤销，未广播'}return {permission:structuredClone(permission)}});const hash=await chatRail.revokeDemo(o,w,result.permission);if(hash)await store.mutate(data=>{const p=data.orders[id].chatPermissions[w.toLowerCase()];if(p.id===result.permission.id)p.revokeTransactionHash=hash});return send(200,{ok:true,hash,backendOnly:!hash})}
        if(op==='retry'&&req.method==='POST')return send(200,await store.mutate(data=>{const current=data.orders[id],m=current.messages.find(v=>v.id===body.messageId),permission=current.chatPermissions?.[w.toLowerCase()];check(m&&same(m.sender,w)&&m.transport?.status==='failed'&&!m.transport.transactionHash,409,'只允许发送者重试明确失败且未广播的消息');check(permission&&!permission.revoked&&permission.id===m.transport.permission.id&&permission.value.expiresAt>Math.floor(Date.now()/1000),403,'原聊天权限已撤销或过期；不能使用旧签名重试');m.transport.status='queued';m.transport.error=null;return {ok:true}}));
        check(false,404,'聊天接口不存在');
      }
      if(req.method==='GET'&&!action)return send(200,view(await authorizedRoom(id,w),w,store.data));
      if(req.method==='GET'&&action?.startsWith('attachments/')){const o=await authorizedRoom(id,w),file=o.attachments[action.slice(12)];check(file,404,'附件不存在');return send(200,{cipher:file.cipher})}
      if(action?.startsWith('funding/')){
        check(chain,409,'资金合约尚未配置，请启动本地完整流程或由钱包部署 V3');const o=await authorizedRoom(id,w);check(o.chainId===session.chainId,403,'订单与钱包网络不匹配');const op=action.slice(8);
        if(['context','prepare','authorize'].includes(op))check(fundingEnabled,409,'主网付款暂未开放：先完成仲裁公钥登记及专用 RPC 配置');
        if(op==='prepare'&&allowedCanary){const a=body.agreement,asset=builtInAssets(o.chainId).find(v=>same(v.address,a?.token||''));check(asset,400,'小额验收阶段仅支持本链原生币、BEM、USDT');const maximum=asset.kind==='native'?100000000000000n:10n**BigInt(asset.decimals);check(BigInt(a.amount)<=maximum&&BigInt(a.arbiterReward)<=maximum&&(!a.sellerDeposit||BigInt(a.sellerDeposit)<=maximum),400,'超过小额验收上限：原生币各方最多 0.0001；BEM／USDT 各方最多 1 个')}
        if(op==='context'&&req.method==='GET'){check(participant(o,w)&&o.frozen,403,'仅已确认订单的买卖双方可准备付款');return send(200,{config:chain.public(o.chainId,o),buyerEnvelope:o.envelopes[o.buyer.toLowerCase()],sellerEnvelope:o.envelopes[o.seller.toLowerCase()]})}
        if(op==='prepare'&&req.method==='POST'){check(participant(o,w),403,'只有双方可准备资金条款');const packet=await chain.prepare(o,body.agreement);check(await chain.contract(o.chainId,undefined,o).inboxPublicKey(packet.agreement.arbiter)!==E.ZeroHash,409,'仲裁钱包须先完成一次性加密登记，登记后可离线接收授权');return send(200,await store.mutate(data=>{const current=room(data,id,w);check(current.version===o.version&&current.frozen&&!current.cancelled,409,'订单已变化');if(current.funding){check(current.funding.digest===packet.digest,409,'资金条款已固定，不能替换');return view(current,w,data)}current.funding=packet;return view(current,w,data)}))}
        if(op==='authorize'&&req.method==='POST'){check(participant(o,w)&&o.funding&&!o.cancelled&&!o.chainState?.status&&Date.now()<=o.paymentExpiresAt,409,'当前不能授权付款');check(body.digest===o.funding.digest&&await chain.verifySignature(o,body.signature,w),401,'资金授权签名不匹配');return send(200,await store.mutate(data=>{const current=room(data,id,w);check(!current.cancelled&&current.funding?.digest===body.digest,409,'订单已变化');const first=!current.funding.signatures[w.toLowerCase()];current.funding.signatures[w.toLowerCase()]=body.signature;if(first){recordOrderEvent(current,'funding-authorized',w,{},'funding-authorized:'+current.funding.digest+':'+w.toLowerCase());if(current.funding.signatures[current.buyer.toLowerCase()]&&current.funding.signatures[current.seller.toLowerCase()])recordOrderEvent(current,'funding-ready',w,{},'funding-ready:'+current.funding.digest)}return view(current,w,data)}))}
        if(op==='demo'&&req.method==='POST'){check(demo&&chain.entry(o.chainId,o).mode==='local',403,'演示交易仅允许本地链');const wallet=demoWallets.find(v=>same(v.address,w));check(wallet,403,'真实钱包不能调用演示交易');const hash=await chain.demoTransaction(o,wallet,body.action,body.args||[]);return send(200,{hash,order:view(await syncChain(o),w,store.data)})}
        if(op==='sync'&&req.method==='POST')return send(200,view(await syncChain(o),w,store.data));
        if(op==='arbiter-profile'&&req.method==='GET'){check(participant(o,w)&&o.chainState?.status===5,403,'只有争议中的双方可以授权仲裁人');const arbiter=E.getAddress(url.searchParams.get('wallet')||o.chainState.arbiter);check(same(arbiter,o.chainState.arbiter)||o.chainState.intervened&&same(arbiter,chain.entry(o.chainId,o).defaultArbiter),403,'仲裁地址未获链上权限');const registered=await chain.contract(o.chainId,undefined,o).inboxPublicKey(arbiter,{blockTag:o.chainState.checkedBlock}),has=Boolean(o.chainState.evidenceAuthorized?.[arbiter.toLowerCase()]),chainEnvelope=has?o.envelopes[arbiter.toLowerCase()]||null:null;return send(200,{arbiter,publicKey:registered!==E.ZeroHash?registered:null,chainEnvelope,authorizedConfirmed:has,checkedBlock:o.chainState.checkedBlock})}
        if(op==='grant'&&req.method==='POST'){check(participant(o,w)&&o.chainState?.status===5&&(same(body.wallet,o.chainState.arbiter)||o.chainState.intervened&&same(body.wallet,chain.entry(o.chainId,o).defaultArbiter)),403,'只有争议中的双方可授权已指定仲裁人');const key=String(body.wallet).toLowerCase(),envelope=o.envelopes[key];check(o.chainState.evidenceAuthorized?.[key]&&envelope&&envelope===body.envelope,409,'链上授权正在自动确认或同步，请勿重复授权');return send(200,view(o,w,store.data))}
        check(false,404,'资金接口不存在');
      }
      check(req.method==='POST',405,'不支持该请求');
      const fundingClock=action==='approve'&&chain?.public(session.chainId)?.mode==='local'?Math.max(Date.now(),Number((await chain.provider(session.chainId).getBlock('latest')).timestamp)*1000):Date.now();const authorized=await authorizedRoom(id,w);check(participant(authorized,w)||['message','attachment'].includes(action),403,'仲裁人不能改动交易双方的规则或取消订单');
      check(session.chainId!==196||!body.transport,410,'X Layer 新消息请使用 TapeRelay 或普通加密消息；旧链上消息仍可查询与恢复');
      const nativeChatContext=['tapesend','encrypted'].includes(body.transport?.mode)&&chatRail?await chatRail.context(authorized,w):null;
      const result=await store.mutate(data=>{
        const o=data.orders[id];check(o.chainId===session.chainId,403,'钱包会话网络不匹配');
        if(['supplement','supplement-decision'].includes(action)){applySupplement(o,action,body,w,E)}
        else if(action==='envelope'){check(body.wallet&&participant(o,body.wallet),403,'不能授权给订单外的钱包');const key=body.wallet.toLowerCase();check(!o.envelopes[key]||o.envelopes[key]===body.envelope,409,'已绑定的密钥封套不能替换');o.envelopes[key]=opaque(body.envelope,500)}
        else if(action==='rules'){
          editable(o);check(body.version===o.version,409,'规则已更新，请刷新后再修改');check(bytes32(body.rulesHash)&&Number.isInteger(body.paymentHours)&&body.paymentHours>=1&&body.paymentHours<=168,400,'规则参数无效');const cipher=opaque(body.rulesCipher);
          if(body.rulesHash!==o.rulesHash||body.paymentHours!==o.paymentHours){
            const time=Date.now();o.history.push({version:o.version,rulesHash:o.rulesHash,rulesCipher:o.rulesCipher,approvals:o.approvals,time});o.rulesCipher=cipher;o.rulesHash=body.rulesHash;o.paymentHours=body.paymentHours;o.version++;o.approvals={};
            o.events??=[];o.events.push({id:crypto.randomUUID(),type:'rules-updated',actor:w,time,version:o.version,rulesHash:o.rulesHash});
          }
        }
        else if(action==='approve'){editable(o);check(o.joined,409,'双方绑定完成后才能确认规则');check(body.version===o.version&&body.rulesHash===o.rulesHash,409,'规则已更新，请重新核对');const typed=ruleApproval(o);check(same(E.verifyTypedData(typed.domain,typed.types,typed.value,body.signature),w),401,'规则确认签名不匹配');if(!o.approvals[w.toLowerCase()]){o.approvals[w.toLowerCase()]={signature:body.signature,time:Date.now()};recordOrderEvent(o,'rules-approved',w,{version:o.version,rulesHash:o.rulesHash},'rules-approved:'+o.version+':'+w.toLowerCase(),o.approvals[w.toLowerCase()].time)}if(o.approvals[o.buyer.toLowerCase()]&&o.approvals[o.seller.toLowerCase()]){o.frozen=true;o.frozenAt=fundingClock;o.paymentExpiresAt=o.frozenAt+o.paymentHours*3600000;recordOrderEvent(o,'rules-confirmed',w,{version:o.version,rulesHash:o.rulesHash},'rules-confirmed:'+o.version)}}
        else if(action==='message'){check(!o.cancelled,409,'已取消订单不能继续发消息');check(o.messages.length<500,413,'本地订单消息数量已达上限');const cipher=opaque(body.cipher);check(session.recordProof&&body.record&&/^[-a-f0-9]{36}$/i.test(body.record.id)&&Number.isSafeInteger(body.record.time)&&Math.abs(body.record.time-Date.now())<300000&&body.record.sender===w&&body.record.cipherHash===E.keccak256(cipher)&&/^0x[0-9a-f]{128}$/i.test(body.record.signature),400,'消息缺少有效的发送者签名');const record=body.record,key=crypto.createPublicKey({key:{kty:'OKP',crv:'Ed25519',x:Buffer.from(session.recordProof.publicKey.slice(2),'hex').toString('base64url')},format:'jwk'});check(crypto.verify(null,Buffer.from(messageRecordText(o,record)),key,Buffer.from(record.signature.slice(2),'hex')),401,'消息签名不匹配');check(!o.messages.some(m=>m.id===record.id),409,'消息不能重复发送');const message={id:record.id,sender:w,time:record.time,cipher,record:{...record,proof:session.recordProof}};if(body.transport){check(chatRail&&o.joined&&participant(o,w),403,'聊天上链仅供已绑定双方使用');message.transport=chatRail.validateRequest(o,w,message,body.transport,nativeChatContext);o.chatPermissions[w.toLowerCase()].used++}o.messages.push(message)}
        else if(action==='attachment'){check(!o.cancelled,409,'订单已取消');check(Object.keys(o.attachments).length<30,413,'附件数量已达上限');const attachmentId=crypto.randomUUID();o.attachments[attachmentId]={cipher:opaque(body.cipher,4200000),sender:w};return {attachmentId}}
        else if(action==='rotate'){check(!o.cancelled&&!o.frozen&&!o.joined&&same(o.creator,w),409,'订单取消或绑定后不能更换邀请');check(bytes32(body.inviteHash)&&Number.isInteger(body.inviteHours)&&body.inviteHours>=1&&body.inviteHours<=168,400,'邀请码无效');check(!Object.values(data.orders).some(v=>v.id!==o.id&&v.inviteHash===body.inviteHash),409,'邀请码重复');o.inviteHash=body.inviteHash;o.inviteCipher=opaque(body.inviteCipher,2000);o.inviteExpiresAt=Date.now()+body.inviteHours*3600000;recordOrderEvent(o,'invite-renewed',w)}
        else if(action==='cancel'){check(!o.cancelled&&!o.chainState?.status,409,'已锁款或已取消订单不能取消，请使用履约或退款操作');check(!o.funding||o.chainState?.cancelled,409,'存在资金授权，请先在链上撤销未付款协议');if(o.frozen){o.cancelRequests??=[];if(!o.cancelRequests.some(a=>same(a,w))){o.cancelRequests.push(w);recordOrderEvent(o,'cancel-requested',w,{},'cancel-requested:'+w.toLowerCase())}if(o.cancelRequests.length===2)o.cancelled=true}else o.cancelled=true;if(o.cancelled){o.inviteHash=null;o.inviteCipher=null;recordOrderEvent(o,'order-cancelled',w,{bilateral:o.frozen},'order-cancelled:'+o.id)}}
        else check(false,404,'操作不存在');
        return view(o,w,data);
      });return send(200,result);
    }catch(e){send(e.status||400,{error:e.status?e.message:'请求无法处理，请检查输入'})}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve)});origin=publicOrigin||`http://127.0.0.1:${server.address().port}`;
  let keeperTimer;if(localKeeper){check(chain&&Object.values(chain.config).every(c=>c.mode==='local'&&c.rpcChainId===31337),400,'自动测试结算器只允许本机测试链');const keeper=createEscrowKeeper({chain,signerForChain:async id=>chain.provider(id).getSigner(8)});keeperTimer=setInterval(()=>keeper.cycle().catch(e=>console.error('Local keeper:',e.message)),10000);keeperTimer.unref()}
  const chatTimer=chatRail?setInterval(()=>chatRail.cycle(store).catch(e=>console.error('Chat receipt verification:',e.message)),mainnetTapeSend?10000:750):null;chatTimer?.unref();
  const evidenceRecovery=createEvidenceRecovery({store,syncOrder:syncChain,intervalMs:evidenceRecoveryIntervalMs});if(chain)evidenceRecovery.start();
  return {server,origin,store,chatRail,tapeSendSetup,evidenceRecovery,close:async()=>{clearInterval(keeperTimer);clearInterval(chatTimer);await evidenceRecovery.stop();while(chatRail?.running)await new Promise(resolve=>setTimeout(resolve,25));await new Promise(resolve=>server.close(resolve));await Promise.allSettled([...chainSyncs.values()]);await store.queue;store.close()}};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){const arg=name=>{const i=process.argv.indexOf(name);return i<0?undefined:process.argv[i+1]};const instance=await startServer({port:Number(arg('--port')||process.env.TAPEFLOW_ROOM_PORT||8894),directory:arg('--data')||path.join(base,'.local'),demo:process.argv.includes('--demo'),localKeeper:process.argv.includes('--local-keeper'),publicOrigin:process.env.TAPEFLOW_PUBLIC_ORIGIN||null,canaryWallets:process.env.TAPEFLOW_ESCROW_CANARY_WALLETS?.split(',').filter(Boolean)||null,fundingEnabled:process.env.TAPEFLOW_ESCROW_FUNDING_LOCKED!=='1',mainnetTapeSendEnabled:process.env.TAPEFLOW_TAPESEND_CANARY_ENABLED==='1'});console.log('TapeFlow negotiation: '+instance.origin);console.log('Funding requires verified chain configuration and explicit wallet confirmation.');let stopping=false;const stop=()=>{if(stopping)return;stopping=true;instance.close().then(()=>process.exit(0),()=>process.exit(1))};process.on('SIGINT',stop);process.on('SIGTERM',stop)}
