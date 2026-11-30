// Public signed-transaction journal only. NEVER store inbox/account private
// keys or key-derivation signatures here. The commit must finish before a
// caller is allowed to broadcast. IndexedDB serializes overlapping commits,
// including commits from another tab using the same account namespace.
const copy=value=>structuredClone(value);
const check=(ok,message)=>{if(!ok)throw Error(message)};
export function memoryIntentStore(){
  let rows=[];
  return Object.freeze({durable:false,read:async()=>copy(rows),mutate:async fn=>{
    const changed=fn(copy(rows));check(changed&&Array.isArray(changed.rows),'消息恢复记录无效');
    rows=copy(changed.rows);return copy(changed.result);
  }});
}
export async function openBrowserIntentStore({chainId,account,indexedDB=globalThis.indexedDB,databaseName='tapeflow-chat-intents-v1'}){
  check(indexedDB&&[56,196,31337].includes(Number(chainId))&&/^0x[0-9a-f]{40}$/i.test(account),'当前浏览器无法安全保存发送记录，尚未提交交易');
  const namespace=Number(chainId)+':'+account.toLowerCase();
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open(databaseName,1);
    req.onupgradeneeded=()=>req.result.createObjectStore('journals');
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(Error('无法打开消息恢复记录，尚未提交交易'));
    req.onblocked=()=>reject(Error('消息恢复记录正在升级，请关闭旧标签页后重试'));
  });
  function transact(mode,fn){return new Promise((resolve,reject)=>{
    const tx=db.transaction('journals',mode),store=tx.objectStore('journals'),req=store.get(namespace);let result,failure;
    req.onsuccess=()=>{try{
      const record=req.result||{version:1,rows:[]};check(record.version===1&&Array.isArray(record.rows),'消息恢复记录版本无效');
      const changed=fn(copy(record.rows));result=changed.result;
      if(mode==='readwrite'){check(Array.isArray(changed.rows),'消息恢复记录无效');store.put({version:1,rows:copy(changed.rows)},namespace)}
    }catch(e){failure=e;tx.abort()}};
    tx.oncomplete=()=>resolve(copy(result));
    tx.onerror=()=>{failure??=Error('消息发送记录未保存，不会提交或重新签名交易')};
    tx.onabort=()=>reject(failure||Error('消息发送记录未保存，不会提交交易'));
  })}
  db.onversionchange=()=>db.close();
  return Object.freeze({durable:true,read:()=>transact('readonly',rows=>({result:rows})),mutate:fn=>transact('readwrite',fn),close:()=>db.close()});
}
