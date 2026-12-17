import {verifyAttachments} from '../src/store.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import{DatabaseSync,backup}from'node:sqlite';
const source=path.resolve(process.argv[2]||'/var/lib/tapeflow-escrow'),parent=path.resolve(process.argv[3]||'/var/backups/tapeflow-escrow');
if(source===parent||parent.startsWith(source+path.sep)||source.startsWith(parent+path.sep))throw Error('备份目录必须独立于运行数据目录');
const stamp=new Date().toISOString().replaceAll(':','-').replaceAll('.','-'),target=path.join(parent,'snapshot-'+stamp);
await fs.mkdir(parent,{recursive:true,mode:0o700});await fs.mkdir(target,{mode:0o700});
const key=await fs.readFile(path.join(source,'storage.key'));if(key.length!==32)throw Error('存储密钥无效，备份未完成');
const original=new DatabaseSync(path.join(source,'store.sqlite'),{readOnly:true});
try{await backup(original,path.join(target,'store.sqlite'))}finally{original.close()}
await fs.copyFile(path.join(source,'storage.key'),path.join(target,'storage.key'));await fs.chmod(path.join(target,'storage.key'),0o600);await fs.chmod(path.join(target,'store.sqlite'),0o600);
await fs.copyFile(path.join(source,'chain-config.json'),path.join(target,'chain-config.json'));await fs.chmod(path.join(target,'chain-config.json'),0o600);
const configurationFiles=['chain-config.json'];
for(const name of ['tapesend-mainnet.json','chat-mainnet.json']){
  const file=path.join(source,name);let stat;try{stat=await fs.lstat(file)}catch(e){if(e.code==='ENOENT')continue;throw e}
  if(!stat.isFile()||stat.isSymbolicLink())throw Error('备份配置必须是普通受保护文件');
  await fs.copyFile(file,path.join(target,name));await fs.chmod(path.join(target,name),0o600);configurationFiles.push(name);
}
 // Compact only the new offline copy, keeping unused SQLite pages out of every future backup.
 const snapshot=new DatabaseSync(path.join(target,'store.sqlite'));
 try{
   snapshot.exec('PRAGMA temp_store=FILE; PRAGMA cache_size=-2048');
   if(snapshot.prepare('PRAGMA freelist_count').get().freelist_count>1024)snapshot.exec('VACUUM');
 }finally{snapshot.close()}
const restored=new DatabaseSync(path.join(target,'store.sqlite'),{readOnly:true});let row;try{row=restored.prepare('SELECT payload,revision FROM encrypted_state WHERE id=1').get()}finally{restored.close()}
if(!row)throw Error('备份没有有效状态');
const bytes=Buffer.from(row.payload),decipher=crypto.createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));decipher.setAuthTag(bytes.subarray(12,28));const data=JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString());
if(!data.orders||!data.profiles)throw Error('备份恢复结构不完整');
const copy=new DatabaseSync(path.join(target,'store.sqlite'),{readOnly:true});let attachmentCount;try{if(copy.prepare('PRAGMA quick_check').get().quick_check!=='ok')throw Error('Invalid SQLite backup');attachmentCount=verifyAttachments(copy,key,data)}finally{copy.close()}
const evidence={attachmentCount,attachmentsVerified:true,schema:'tapeflow.verified-backup.v1',checkedAt:new Date().toISOString(),revision:row.revision,orderCount:Object.keys(data.orders).length,profileCount:Object.keys(data.profiles).length,configurationFiles,restoredAndDecrypted:true,secretsPrinted:false};
await fs.writeFile(path.join(target,'verified.json'),JSON.stringify(evidence,null,2)+'\n',{flag:'wx',mode:0o600});
console.log(JSON.stringify({directory:target,...evidence}));
