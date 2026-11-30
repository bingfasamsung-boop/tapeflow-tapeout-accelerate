// Read-only preservation check. Never prints wallet secrets or message content.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
const directory=path.resolve(process.argv[2]),db=new DatabaseSync(path.join(directory,'store.sqlite'),{readOnly:true}),row=db.prepare('SELECT payload FROM encrypted_state WHERE id=1').get(),bytes=Buffer.from(row.payload),key=await fs.readFile(path.join(directory,'storage.key')),dec=crypto.createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));dec.setAuthTag(bytes.subarray(12,28));const data=JSON.parse(Buffer.concat([dec.update(bytes.subarray(28)),dec.final()]));db.close();
const keys=['id','chainId','creator','creatorRole','buyer','seller','expected','createdAt','version','rulesHash','rulesCipher','frozen','funding','messages'];const orders=Object.values(data.orders).sort((a,b)=>a.id.localeCompare(b.id)).map(o=>Object.fromEntries(keys.filter(k=>o[k]!==undefined).map(k=>[k,o[k]])));
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');console.log(JSON.stringify({orderCount:orders.length,ordersHash:hash(JSON.stringify(orders)),fundingConfigHash:hash(await fs.readFile(path.join(directory,'chain-config.json'))),chatConfigHash:hash(await fs.readFile(path.join(directory,'chat-config.json')))}));
