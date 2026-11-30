import fs from 'node:fs/promises';
export async function loadEncryptedChatConfig(E,{directory,runtimes}){
  let file;try{file=JSON.parse(await fs.readFile(directory+'/chat-mainnet.json','utf8'))}catch(e){if(e.code==='ENOENT')return {};throw Error('聊天部署配置不可读取')}
  if(file.schema!=='tapeflow.chat-mainnet-config.v1'||!file.chains||Object.keys(file.chains).some(id=>!['56','196'].includes(id)))throw Error('聊天配置版本或网络错误');
  const result={};for(const [id,c] of Object.entries(file.chains)){const r=runtimes[id];if(!r||!E.isAddress(c.contract)||!E.isHexString(c.codeHash,32)||!E.isHexString(c.deploymentHash,32)||c.confirmations<3)throw Error('聊天配置缺少核验凭证');await Promise.all([r.primary,r.witness].map(async p=>{if(Number(BigInt(await p.send('eth_chainId',[])))!==Number(id)||E.keccak256(await p.getCode(c.contract))!==c.codeHash)throw Error('聊天通道代码不匹配')}));r.assertReaders?.();result[id]=c}return result;
}
