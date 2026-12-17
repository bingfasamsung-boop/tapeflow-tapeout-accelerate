import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {LocalStore,verifyAttachments} from '../src/store.mjs';
const tempRoot=await fs.realpath(os.tmpdir());
const dir=await fs.mkdtemp(path.join(tempRoot,'tapeflow-offline-integrity-'));
let store;
const test={};
try{
 const s=store=await new LocalStore(dir).open();
 const a=crypto.randomBytes(2048).toString('hex'),b=crypto.randomBytes(2048).toString('hex');
 await s.mutate(d=>{
  d.orders.a={attachments:{one:{cipher:a,sender:'seller'}}};
  d.orders.b={attachments:{two:{cipher:b,sender:'buyer'}}};
 });
 const db=s.db;
 assert.equal(s.readAttachment('a','two'),undefined);
 assert.equal(s.readAttachment('a','constructor'),undefined);
 assert.equal(s.readAttachment('__proto__','one'),undefined);
 test.missingFileDenied=true;
 const refs=db.prepare('SELECT ref,payload FROM encrypted_attachments').all();
 assert.equal(refs.length,2);
 for(const {payload} of refs)for(const value of [a,b])assert(!Buffer.from(payload).includes(value));
 test.separateCiphertext=true;
 await s.backup(path.join(dir,'snapshot'));
 const doc=JSON.parse(await fs.readFile(path.join(dir,'snapshot'),'utf8'));
 const bytes=Buffer.from(doc.payload,'base64');
 const dec=crypto.createDecipheriv('aes-256-gcm',s.key,bytes.subarray(0,12));
 dec.setAuthTag(bytes.subarray(12,28));
 const state=JSON.parse(Buffer.concat([dec.update(bytes.subarray(28)),dec.final()]));
 assert.deepEqual(state,{orders:{a:{attachments:{one:{cipher:a,sender:'seller'}}},b:{attachments:{two:{cipher:b,sender:'buyer'}}}},profiles:{}});
 test.v1Restore=true;
 const check=()=>verifyAttachments(db,s.key,s.data);
 const bad=(name,fn)=>{
  db.exec('BEGIN');
  try{fn();assert.throws(check);test[name]=true}
  finally{db.exec('ROLLBACK')}
  assert.equal(check(),2);
 };
 const put=(p)=>db.prepare('UPDATE encrypted_attachments SET payload=? WHERE ref=?').run(p,refs[0].ref);
 bad('swappedCiphertextDenied',()=>put(refs[1].payload));
 bad('changedTagDenied',()=>{const bad=Buffer.from(refs[0].payload);bad[12]^=1;put(bad)});
 bad('missingBlobDenied',()=>db.prepare('DELETE FROM encrypted_attachments WHERE ref=?').run(refs[0].ref));
 bad('extraBlobDenied',()=>db.prepare('INSERT INTO encrypted_attachments(ref,payload) VALUES(?,?)').run('extra',refs[1].payload));
 const fingerprint=db.prepare('SELECT payload FROM encrypted_state').get().payload;
 put(refs[1].payload);
 s.close();
 store=null;
 await assert.rejects(new LocalStore(dir).open());
 const after=new DatabaseSync(path.join(dir,'store.sqlite'),{readOnly:true});
 try{assert.deepEqual(after.prepare('SELECT payload FROM encrypted_state').get().payload,fingerprint)}finally{after.close()}
 test.corruptOpenRefusedWithoutReset=true;
 console.log(JSON.stringify(test));
}finally{
 store?.close();
 const target=await fs.realpath(dir);
 assert.equal(path.dirname(target),tempRoot);
 assert(path.basename(target).startsWith('tapeflow-offline-integrity-'));
 await fs.rm(target,{recursive:true,maxRetries:3});
}
