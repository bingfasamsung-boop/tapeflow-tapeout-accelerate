import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

// Orders and attachment records share one transaction and one SQLite backup.
// Only random references and authenticated ciphertext are visible outside the
// encrypted state. Bind each blob to its original order, file and generation.
const schema='tapeflow.escrow.blobs.v1';
const aad=(orderId,id,ref)=>Buffer.from(JSON.stringify([schema,orderId,id,ref]));
function encrypt(key,bytes,binding){
  const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
  if(binding)cipher.setAAD(binding);
  const body=cipher.update(bytes),tail=cipher.final();
  return Buffer.concat([iv,cipher.getAuthTag(),body,tail]);
}
function decrypt(key,bytes,binding){
  if(!bytes||bytes.length<28)throw Error('Encrypted escrow record missing or incomplete');
  const d=crypto.createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
  if(binding)d.setAAD(binding);
  d.setAuthTag(bytes.subarray(12,28));
  const body=d.update(bytes.subarray(28));
  if(d.final().length)throw Error('Unexpected record format');
  return body.toString('utf8');
}
function* files(data){
  for(const [oid,order] of Object.entries(data.orders)){
    for(const [id,file] of Object.entries(order.attachments||{}))yield [oid,id,file];
  }
}
const hasCipher=f=>Object.hasOwn(f,'cipher');
function requireState(state){
  if(!state?.orders||!state.profiles||(Object.hasOwn(state,'attachmentStorage')&&state.attachmentStorage!==schema))throw Error('Unsupported escrow state');
}
function readBlob(db,key,oid,id,ref){
  if(typeof ref!=='string'||!/^[0-9a-f]{32}$/.test(ref))throw Error('Invalid escrow attachment reference');
  const row=db.prepare('SELECT payload FROM encrypted_attachments WHERE ref=?').get(ref);
  return decrypt(key,row?.payload,aad(oid,id,ref));
}
function verifyFiles(db,key,state){
  requireState(state);
  const split=state.attachmentStorage===schema;
  let count=0;
  for(const [oid,id,f] of files(state)){
    if(split){
      if(hasCipher(f)||!readBlob(db,key,oid,id,f.blobRef))throw Error('Invalid stored attachment');
    }else if(typeof f.cipher!=='string'||!f.cipher||Object.hasOwn(f,'blobRef'))throw Error('Invalid legacy attachment');
    count++;
  }
  if(split&&db.prepare('SELECT count(*) AS n FROM encrypted_attachments').get().n!==count)throw Error('Escrow attachment count mismatch');
  return count;
}
// Called by the backup job on its isolated, read-only SQLite copy.
export function verifyAttachments(db,key,state){return verifyFiles(db,key,state)}
function inlineFile(f,cipher){
  const {blobRef,...metadata}=f;
  return {cipher,...metadata};
}
export class LocalStore{
  constructor(directory){this.directory=directory;this.queue=Promise.resolve()}
  async open(){
    await fs.mkdir(this.directory,{recursive:true});
    const keyFile=path.join(this.directory,'storage.key');
    try{this.key=await fs.readFile(keyFile)}catch(e){if(e.code!=='ENOENT')throw e;this.key=crypto.randomBytes(32);await fs.writeFile(keyFile,this.key,{flag:'wx',mode:0o600})}
    if(this.key.length!==32)throw new Error('存储密钥长度错误，拒绝创建新的空存储');
    this.db=new DatabaseSync(path.join(this.directory,'store.sqlite'));
    try{
      this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS encrypted_state (id INTEGER PRIMARY KEY CHECK(id=1), payload BLOB NOT NULL, revision INTEGER NOT NULL)');
      const row=this.db.prepare('SELECT payload, revision FROM encrypted_state WHERE id=1').get();
      this.revision=row?.revision||0;
      let bytes=row?.payload;
      if(!bytes){try{bytes=await fs.readFile(path.join(this.directory,'store.enc'))}catch(e){if(e.code!=='ENOENT')throw e}}
      this.data=bytes?JSON.parse(decrypt(this.key,bytes)):{orders:{},profiles:{}};
      requireState(this.data);
      if(this.data.attachmentStorage===schema){
        if(!row)throw Error('Missing escrow database for external attachments');
        verifyFiles(this.db,this.key,this.data);
      }else{
        verifyFiles(this.db,this.key,this.data);
        // First open only. A failed conversion rolls back the old row and all blobs.
        // Do not clone the original attachment-heavy state while migrating.
        this.commit(this.data,{migrate:true,insert:!row});
      }
      return this;
    }catch(e){this.db.close();throw e}
  }
  encode(data){return encrypt(this.key,JSON.stringify(data))}
  readAttachment(oid,id){
    if(!Object.hasOwn(this.data.orders,oid))return undefined;
    const map=this.data.orders[oid].attachments;
    if(!map||!Object.hasOwn(map,id))return undefined;
    return readBlob(this.db,this.key,oid,id,map[id].blobRef);
  }
  persistFiles(next,migrate){
    if(migrate){
      this.db.exec('CREATE TABLE encrypted_attachments (ref TEXT PRIMARY KEY, payload BLOB NOT NULL) WITHOUT ROWID');
      next.attachmentStorage=schema;
    }
    if(next.attachmentStorage!==schema)throw Error('Bad escrow attachment storage version');
    let insert;
    // Existing attachments are immutable evidence. Mutations can append, never
    // retarget or silently discard them, including on administrative mistakes.
    if(!migrate)for(const [oid,id,prior] of files(this.data)){
      const current=next.orders[oid]?.attachments?.[id];
      if(!current||current.blobRef!==prior.blobRef||current.sender!==prior.sender||hasCipher(current))throw Error('Stored attachment changed');
    }
    for(const [oid,id,f] of files(next)){
      if(!hasCipher(f)){
        if(migrate||!f.blobRef||this.data.orders[oid]?.attachments?.[id]?.blobRef!==f.blobRef)throw Error('Unknown attachment reference');
        continue;
      }
      if(typeof f.cipher!=='string'||!f.cipher||Object.hasOwn(f,'blobRef'))throw Error('Invalid new escrow attachment');
      const ref=crypto.randomBytes(16).toString('hex');
      insert??=this.db.prepare('INSERT INTO encrypted_attachments(ref,payload) VALUES(?,?)');
      insert.run(ref,encrypt(this.key,f.cipher,aad(oid,id,ref)));
      if(readBlob(this.db,this.key,oid,id,ref)!==f.cipher)throw Error('Escrow attachment round-trip failed');
      f.blobRef=ref;
      delete f.cipher;
    }
  }
  commit(next,{insert=false,migrate=false,legacy=false}={}){
    this.db.exec('BEGIN IMMEDIATE');
    try{
      if(!legacy)this.persistFiles(next,migrate);
      const payload=this.encode(next);
      if(insert){
        this.db.prepare('INSERT INTO encrypted_state(id,payload,revision) VALUES(1,?,0)').run(payload);
      }else{
        const write=this.db.prepare('UPDATE encrypted_state SET payload=?, revision=revision+1 WHERE id=1 AND revision=?').run(payload,this.revision);
        if(write.changes!==1)throw new Error('数据已由另一服务实例更新，请重新启动当前实例');
      }
      if(legacy)this.db.exec('DROP TABLE encrypted_attachments');
      this.db.exec('COMMIT');
    }catch(e){this.db.exec('ROLLBACK');throw e}
    if(!insert)this.revision++;
    this.data=next;
  }
  mutate(fn){
    const result=this.queue.then(async()=>{
      const next=structuredClone(this.data),value=await fn(next);
      this.commit(next);
      return value;
    });
    this.queue=result.then(()=>{},()=>{});
    return result;
  }
  // Compatibility export and offline rollback only. Resolve all references
  // before changing anything; never revert to a possibly stale data snapshot.
  legacyState(){
    const copy=structuredClone(this.data);
    for(const [oid,id,f] of files(copy))copy.orders[oid].attachments[id]=inlineFile(f,this.readAttachment(oid,id));
    delete copy.attachmentStorage;
    return copy;
  }
  async repackLegacy(){
    await this.queue;
    this.commit(this.legacyState(),{legacy:true});
  }
  async backup(target){
    await this.queue;
    const snapshot={schema:'tapeflow.encrypted-backup.v1',revision:this.revision,payload:this.encode(this.legacyState()).toString('base64')};
    await fs.writeFile(target,JSON.stringify(snapshot),{flag:'wx',mode:0o600});
  }
  close(){this.db.close()}
}
