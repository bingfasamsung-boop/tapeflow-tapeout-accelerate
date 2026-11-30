import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
export class LocalStore{
  constructor(directory){this.directory=directory;this.queue=Promise.resolve()}
  async open(){
    await fs.mkdir(this.directory,{recursive:true});
    const keyFile=path.join(this.directory,'storage.key');
    try{this.key=await fs.readFile(keyFile)}catch(e){if(e.code!=='ENOENT')throw e;this.key=crypto.randomBytes(32);await fs.writeFile(keyFile,this.key,{flag:'wx',mode:0o600})}
    if(this.key.length!==32)throw new Error('存储密钥长度错误，拒绝创建新的空存储');
    this.db=new DatabaseSync(path.join(this.directory,'store.sqlite'));this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS encrypted_state (id INTEGER PRIMARY KEY CHECK(id=1), payload BLOB NOT NULL, revision INTEGER NOT NULL)');
    const row=this.db.prepare('SELECT payload, revision FROM encrypted_state WHERE id=1').get();this.revision=row?.revision||0;
    let bytes=row?Buffer.from(row.payload):null;
    if(!bytes){try{bytes=await fs.readFile(path.join(this.directory,'store.enc'))}catch(e){if(e.code!=='ENOENT')throw e}}
    if(bytes){const decipher=crypto.createDecipheriv('aes-256-gcm',this.key,bytes.subarray(0,12));decipher.setAuthTag(bytes.subarray(12,28));this.data=JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString())}else this.data={orders:{},profiles:{}};
    if(!row){const encrypted=this.encode(this.data);this.db.prepare('INSERT INTO encrypted_state(id,payload,revision) VALUES(1,?,0)').run(encrypted)}
    return this;
  }
  encode(data){const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',this.key,iv),body=Buffer.concat([cipher.update(JSON.stringify(data)),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),body])}
  mutate(fn){const result=this.queue.then(async()=>{const next=structuredClone(this.data),value=await fn(next),encrypted=this.encode(next);this.db.exec('BEGIN IMMEDIATE');try{const write=this.db.prepare('UPDATE encrypted_state SET payload=?, revision=revision+1 WHERE id=1 AND revision=?').run(encrypted,this.revision);if(write.changes!==1)throw new Error('数据已由另一服务实例更新，请重新启动当前实例');this.db.exec('COMMIT');this.revision++;this.data=next;return value}catch(e){this.db.exec('ROLLBACK');throw e}});this.queue=result.catch(()=>{});return result}
  async backup(target){await this.queue;const snapshot={schema:'tapeflow.encrypted-backup.v1',revision:this.revision,payload:this.encode(this.data).toString('base64')};await fs.writeFile(target,JSON.stringify(snapshot),{flag:'wx',mode:0o600})}
  close(){this.db.close()}
}
