import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {applySupplement} from '../src/supplements.mjs';
import {canonicalSupplement,supplementProposal,supplementDecision} from '../public/protocol.mjs';
const require=createRequire(import.meta.url),E=require('../../../contracts/node_modules/ethers'),buyer=E.Wallet.createRandom(),seller=E.Wallet.createRandom(),outsider=E.Wallet.createRandom();
const fresh=()=>({id:'TF-AAAAAAAAAAAAAAAA',chainId:56,buyer:buyer.address,seller:seller.address,joined:true,frozen:true,cancelled:false,version:3,rulesHash:E.id('original'),funding:{digest:E.id('locked')},chainState:{status:1},approvals:{original:true},rulesCipher:'immutable'});
async function request(o,w=buyer){const cipher='0x'+'ab'.repeat(120),p={id:crypto.randomUUID(),cipher,cipherHash:E.keccak256(cipher),contentHash:E.id(canonicalSupplement('补充约定')),proposer:w.address,time:Date.now()};return {...p,...supplementProposal(o,p).value,signature:await w.signTypedData(...Object.values(supplementProposal(o,p)))}}
async function decision(o,p,w=seller,choice=1){const time=Date.now(),typed=supplementDecision(o,p,choice,w.address,time);return {...typed.value,signature:await w.signTypedData(typed.domain,typed.types,typed.value)}}
const fail=(fn,status)=>assert.throws(fn,e=>e.status===status);
const o=fresh(),before=JSON.stringify(o),p=await request(o);
fail(()=>applySupplement(o,'supplement',p,outsider.address,E),403);
fail(()=>applySupplement(o,'supplement',{...p,cipher:p.cipher+'00'},buyer.address,E),400);
fail(()=>applySupplement(o,'supplement',{...p,version:o.version-1},buyer.address,E),409);
fail(()=>applySupplement(o,'supplement',{...p,fundingDigest:E.id('different funds')},buyer.address,E),409);
fail(()=>applySupplement(o,'supplement',{...p,signature:undefined},buyer.address,E));
applySupplement(o,'supplement',p,buyer.address,E);assert.equal(o.supplements[0].status,'pending');
fail(()=>applySupplement(o,'supplement',p,buyer.address,E),409);
const self=await decision(o,p,buyer);fail(()=>applySupplement(o,'supplement-decision',self,buyer.address,E),403);
const reject=await decision(o,p,seller,2);applySupplement(o,'supplement-decision',reject,seller.address,E);assert.equal(o.supplements[0].status,'rejected');
fail(()=>applySupplement(o,'supplement-decision',reject,seller.address,E),409);
const disputedPending=fresh(),disputedP=await request(disputedPending);applySupplement(disputedPending,'supplement',disputedP,buyer.address,E);const late=await decision(disputedPending,disputedP);disputedPending.chainState.status=5;fail(()=>applySupplement(disputedPending,'supplement-decision',late,seller.address,E),409);assert.equal(disputedPending.supplements[0].status,'pending');
o.chainState.status=2;const second=await request(o,seller);applySupplement(o,'supplement',second,seller.address,E);
const accept=await decision(o,second,buyer,1);fail(()=>applySupplement(o,'supplement-decision',{...accept,decision:2},buyer.address,E),401);
applySupplement(o,'supplement-decision',accept,buyer.address,E);assert.equal(o.supplements[1].status,'accepted');
const exported=structuredClone(o);delete exported.supplements;exported.chainState.status=1;assert.equal(JSON.stringify(exported),before);
for(const status of [0,3,4,5,6]){const closed=fresh();closed.chainState.status=status;fail(()=>applySupplement(closed,'supplement',p,buyer.address,E),409)}
const other=fresh();other.id='TF-BBBBBBBBBBBBBBBB';fail(()=>applySupplement(other,'supplement',p,buyer.address,E),401);
const cross=fresh();cross.chainId=196;fail(()=>applySupplement(cross,'supplement',p,buyer.address,E),401);
const expired=fresh();fail(()=>applySupplement(expired,'supplement',{...p,time:Date.now()-600000},buyer.address,E),400);
console.log(JSON.stringify({passed:true,proposerCannotSelfAccept:true,oppositePartyOnly:true,rejectAndAccept:true,immutableOriginal:true,signatureTamperingAndReplayBlocked:true,closedAndDisputedBlocked:true,crossOrderAndChainBlocked:true}));
