import {randomBytes} from 'node:crypto';import {DatabaseSync} from 'node:sqlite';
import {configFromEnv,integrationCheck} from './config.mjs';
import {encodeHeader,decodeHeader} from './client.mjs';import {verifyReceipt} from './receipt.mjs';import {CONTRACTS,isAddress,same,ZERO} from './firewall-core.mjs';
export {configFromEnv};
export {default as express} from 'express';
export class SqliteReplayStore {
  constructor(filename){this.db=new DatabaseSync(filename);this.db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS challenges(id TEXT PRIMARY KEY, value TEXT NOT NULL, expires INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS settlements(challenge TEXT PRIMARY KEY, tx TEXT UNIQUE NOT NULL, body TEXT NOT NULL, proof TEXT NOT NULL);');}
  issue(c){this.db.prepare('INSERT INTO challenges VALUES(?,?,?)').run(c.id,JSON.stringify(c),c.expiresAt);return c;}
  get(id){const r=this.db.prepare('SELECT value FROM challenges WHERE id=?').get(id);return r?JSON.parse(r.value):null;}
  result(id){const r=this.db.prepare('SELECT * FROM settlements WHERE challenge=?').get(id);return r?{tx:r.tx,body:JSON.parse(r.body),proof:JSON.parse(r.proof)}:null;}
  commit(id,tx,body,proof){this.db.exec('BEGIN IMMEDIATE');try{const old=this.result(id);if(old){if(old.tx!==tx)throw Error('Challenge already settled by another transaction');this.db.exec('COMMIT');return old}if(this.db.prepare('SELECT 1 FROM settlements WHERE tx=?').get(tx))throw Error('Receipt already used');this.db.prepare('INSERT INTO settlements VALUES(?,?,?,?)').run(id,tx,JSON.stringify(body),JSON.stringify(proof));this.db.exec('COMMIT');return {tx,body,proof}}catch(e){this.db.exec('ROLLBACK');throw e}}
  close(){this.db.close()}
}
export function makeChallenge(config,{amount,resourceUrl,principal=config.payer,now=Math.floor(Date.now()/1000)}){
  if(!isAddress(config.payTo)||same(config.payTo,ZERO))throw Error('Merchant payTo is required');const n=integrationCheck(config,{recipient:config.payTo,value:amount}),url=new URL(resourceUrl);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('Invalid public resource URL');const id=randomBytes(32).toString('hex'),orderId='TFX402_'+id,expiresAt=now+600;
  const accepted={scheme:'tapeflow-hub',network:'eip155:196',amount:n.toString(),asset:config.token,payTo:config.payTo,maxTimeoutSeconds:600,extra:{paymentFlow:'settlement-first',hub:CONTRACTS.hub,policy:CONTRACTS.policy,circuit:CONTRACTS.circuit,payer:config.payer,challengeId:id,orderId,issuedAt:now,expiresAt,simulated:config.demo}};
  return {id,orderId,value:amount,issuedAt:now,expiresAt,principal,resource:resourceUrl,accepted};
}
function sameJSON(a,b){if(a===b)return true;if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;const ak=Object.keys(a).sort(),bk=Object.keys(b).sort();return ak.length===bk.length&&ak.every((k,i)=>k===bk[i]&&sameJSON(a[k],b[k]));}
export function createFirewallMiddleware({config,store,amount,resourceUrl,handler,getPrincipal=()=>config.payer,verify=verifyReceipt}){
  if(!(store instanceof SqliteReplayStore))throw Error('A durable SqliteReplayStore is required');if(typeof handler!=='function')throw Error('Provide a replay-safe read handler');const endpoint=new URL(resourceUrl);if(endpoint.search||endpoint.hash)throw Error('Example middleware uses an exact GET route without query parameters');
  return async(req,res)=>{res.set('Cache-Control','no-store');try{
    if(req.method!=='GET'||req.originalUrl!==endpoint.pathname)return res.status(400).json({error:'This payment covers the exact configured GET resource only'});const principal=await getPrincipal(req);if(!principal)return res.status(401).json({error:'Authentication required'});
    const header=req.get('PAYMENT-SIGNATURE');if(!header){const c=store.issue(makeChallenge(config,{amount,resourceUrl,principal}));const required={x402Version:2,resource:{url:resourceUrl,description:'TapeFlow Hub protected API',mimeType:'application/json'},accepts:[c.accepted]};return res.status(402).set('PAYMENT-REQUIRED',encodeHeader(required)).json({paymentRequired:true,simulated:config.demo})}
    const payload=decodeHeader(header),id=payload.payload?.challengeId,tx=payload.payload?.txHash;if(typeof id!=='string'||!/^[0-9a-f]{64}$/.test(id)||typeof tx!=='string')return res.status(400).json({error:'Malformed challenge or transaction'});const c=store.get(id);if(!c||c.resource!==resourceUrl||c.principal!==principal||payload.resource?.url!==resourceUrl||!sameJSON(payload.accepted,c.accepted))return res.status(400).json({error:'Unknown or altered challenge'});
    const normalized=tx.toLowerCase(),cached=store.result(id);if(cached){if(cached.tx!==normalized)return res.status(409).json({error:'Challenge already used'});if(cached.proof.simulated!==config.demo)throw Error('Demo/live store mismatch');if(!config.demo)await verify(config,c,tx);return res.status(200).set('PAYMENT-RESPONSE',encodeHeader(cached.proof)).json(cached.body)}
    if(Math.floor(Date.now()/1000)>c.expiresAt)return res.status(402).json({error:'Challenge expired; request a new challenge'});
    let proof;if(config.demo){if(!/^DEMO_TX_[a-z0-9_-]{8,100}$/i.test(tx))throw Error('Demo only accepts DEMO_TX_ receipts');proof={success:true,transaction:tx,network:'eip155:196',payer:config.payer,simulated:true,confirmed:false}}else proof=await verify(config,c,tx);
    // Handler must be a replay-safe read. The stored response is atomically tied to this receipt.
    const body={...(await handler({req,payment:proof})),paymentMode:config.demo?'DEMO':'MAINNET'},saved=store.commit(id,normalized,body,proof);return res.status(200).set('PAYMENT-RESPONSE',encodeHeader(saved.proof)).json(saved.body);
  }catch(e){return res.status(402).json({error:'Payment not verified',reason:String(e.message).slice(0,220),simulated:config.demo})}};
}
