// Run only against an isolated rehearsal database or while the backend is stopped.
// Emit counts, sizes and an equality result only. Never include record contents in errors.
import {LocalStore} from '../src/store.mjs';
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import crypto from 'node:crypto';
const [op,dir]=process.argv.slice(2);
const fail=(condition,message)=>{if(!condition)throw Error(message)};
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
function inspect(){
  const db=new DatabaseSync(dir+'/store.sqlite',{readOnly:true});
  try{
    db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=5000; BEGIN');
    const row=db.prepare('SELECT revision,payload FROM encrypted_state WHERE id=1').get();
    fail(row&&row.revision>=1,'Existing state row required');
    const bytes=row.payload,key=fs.readFileSync(dir+'/storage.key');
    const dec=crypto.createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
    dec.setAuthTag(bytes.subarray(12,28));
    const plaintext=dec.update(bytes.subarray(28));
    fail(dec.final().length===0,'Unexpected cipher');
    const state=JSON.parse(plaintext.toString());plaintext.fill(0);
    const s=new LocalStore(dir);s.db=db;s.key=key;s.data=state;
    const split=state.attachmentStorage==='tapeflow.escrow.blobs.v1';
    fail(split||!Object.hasOwn(state,'attachmentStorage'),'Unknown state version');
    const orders=Object.values(state.orders),n=orders.length;
    fail(n>=1&&state.profiles,'Empty store refused');
    let attachments=0,attachmentBytes=0,messages=0,funded=0;
    for(const [oid,o] of Object.entries(state.orders)){
      messages+=o.messages?.length||0;
      if(o.funding)funded++;
      for(const [id,file] of Object.entries(o.attachments||{})){
        const {cipher,blobRef,...other}=file;
        const content=split?s.readAttachment(oid,id):cipher;
        fail(typeof content==='string'&&content.length>0&&Boolean(blobRef)===split&&(!split||cipher===undefined),'Attachment mismatch');
        attachments++;attachmentBytes+=Buffer.byteLength(content);
        o.attachments[id]={...other,cipherHash:hash(content)};
      }
    }
    if(split)fail(attachments===db.prepare('SELECT count(*) AS n FROM encrypted_attachments').get().n,'Orphaned attachments');
    else fail(!db.prepare("SELECT 1 FROM sqlite_master WHERE name='encrypted_attachments'").get(),'Mixed database formats');
    delete state.attachmentStorage;
    const result={split,revision:row.revision,orders:n,messages,funded,attachments,attachmentBytes,hotBytes:bytes.length};
    return {result,digest:hash(JSON.stringify(state))};
  }finally{db.close()}
}
async function run(){
  fail(['check','migrate','rollback'].includes(op),'Unknown command');
  fail(dir==='/var/lib/tapeflow-escrow'||/^\/var\/backups\/tapeflow\/escrow-check-[A-Za-z0-9]+$/.test(dir),'Unexpected directory');
  fail(fs.realpathSync(dir)===dir,'Unexpected link');
  for(const file of ['storage.key','store.sqlite']){
    const stat=fs.lstatSync(dir+'/'+file);
    fail(stat.isFile()&&stat.size>0&&(stat.mode&0o077)===0,'Missing or unprotected existing state');
  }
  const before=inspect();
  if(op==='check'||before.result.split===(op==='migrate')){console.log(JSON.stringify(before.result));return}
  global.gc?.();
  const store=await new LocalStore(dir).open();
  try{
    fail(store.revision===before.result.revision+Number(op==='migrate'),'Unexpected revision');
    if(op==='rollback')await store.repackLegacy();
  }finally{store.close()}
  global.gc?.();
  const after=inspect();
  fail(before.digest===after.digest&&after.result.split===(op==='migrate')&&after.result.revision===before.result.revision+1,'State equality check failed');
  console.log(JSON.stringify({op,before:before.result,after:after.result,allRecordsMatched:true,maxRSSKiB:process.resourceUsage().maxRSS}));
}
run().catch(e=>{console.error('Escrow offline validation failed',e.code||e.name, String(e.stack).split('\n').find(v=>v.includes('convert.mjs:'))?.trim());process.exitCode=1});
