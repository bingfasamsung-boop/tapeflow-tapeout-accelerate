// Browser/server shared, read-only verification. No signer or automatic retry.
export const CHAT_WALLET_IMPLEMENTATION='0xe40ccB2D94975c51bff0C004eFDfd9B3a5796fA4';
export const CHAT_WALLET_HASHES={56:'0xde2f1e39aa3e9a61b4d69bae16eb4f91533dad98589767e359fd1ec74f28f45f',196:'0xef2c339869b7f98f617866a7d78423c05e5f46795cce5dee5c9d3b91ca8733b0'};
const check=(ok,message)=>{if(!ok)throw Error(message)},same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
export function chatCreationData(E,plan,chainId,kind,chatAddress){const pkg=plan.packages[kind],pin=plan.chains[chainId];check(plan.schema==='tapeflow.chat-deployment.v1'&&pin&&['encrypted','session'].includes(kind)&&E.keccak256(pkg.bytecode)===pkg.creationHash&&pkg.runtimeBytes<=24576,'聊天部署包无效');const args=kind==='encrypted'?[]:[CHAT_WALLET_IMPLEMENTATION,CHAT_WALLET_HASHES[chainId],pin.hub,chatAddress];check(kind!=='session'||E.isAddress(chatAddress)&&chatAddress!==E.ZeroAddress,'先部署并核验本链加密聊天通道');return pkg.bytecode+new E.Interface(pkg.abi).encodeDeploy(args).slice(2)}
export function maskedRuntime(code,ranges){let result=code.slice(2);for(const {start,length} of ranges){check(Number.isInteger(start)&&Number.isInteger(length)&&start>=0&&length>0&&(start+length)*2<=result.length,'不可变字段范围错误');result=result.slice(0,start*2)+'0'.repeat(length*2)+result.slice((start+length)*2)}return '0x'+result}
export async function verifyChatDeployment(E,{plan,chainId,kind,transactionHash,providers,expected=null,chatAddress}){
  check([56,196].includes(chainId)&&E.isHexString(transactionHash,32)&&providers.length===2&&providers[0]!==providers[1],'聊天部署核验输入无效');const pkg=plan.packages[kind],creation=chatCreationData(E,plan,chainId,kind,chatAddress);let accepted;
  for(const p of providers){
    check(Number(BigInt(await p.send('eth_chainId',[])))===chainId,'核验网络错误');const [receipt,tx,head]=await Promise.all([p.getTransactionReceipt(transactionHash),p.getTransaction(transactionHash),p.getBlockNumber()]);
    check(receipt&&tx&&receipt.status===1&&head-receipt.blockNumber+1>=3&&receipt.contractAddress,'部署尚未成功取得三个确认；请查询原交易，不要重部署');
    check((tx.to===null||tx.to==='')&&Number(tx.chainId)===chainId&&tx.value===0n&&same(tx.data,creation)&&same(receipt.hash,transactionHash)&&same(receipt.contractAddress,E.getCreateAddress({from:tx.from,nonce:tx.nonce})),'部署字节码、网络或地址不匹配');
    if(expected)check(same(tx.from,expected.deployer)&&tx.nonce===expected.nonce&&same(receipt.contractAddress,expected.address),'不是此前确认的部署账户或序号');
    const [code,block]=await Promise.all([p.getCode(receipt.contractAddress),p.getBlock(receipt.blockNumber)]);check(block&&same(block.hash,receipt.blockHash)&&code!=='0x'&&same(maskedRuntime(code,pkg.immutableRanges),maskedRuntime(pkg.deployedBytecode,pkg.immutableRanges)),'部署区块或运行字节码错误');
    const ct=new E.Contract(receipt.contractAddress,pkg.abi,p);
    if(kind==='encrypted'){const d=await ct.eip712Domain();check(d.name==='TapeFlow Order Chat'&&d.version==='1'&&Number(d.chainId)===chainId&&same(d.verifyingContract,receipt.contractAddress)&&await ct.MAX_CIPHERTEXT()===16384n,'加密消息签名域或上限错误')}
    else check(same(await ct.walletImplementation(),CHAT_WALLET_IMPLEMENTATION)&&same(await ct.walletCodeHash(),CHAT_WALLET_HASHES[chainId])&&same(await ct.sendHub(),plan.chains[chainId].hub)&&same(await ct.encryptedChat(),chatAddress),'受限钱包适配器配置不匹配');
    const entry={chainId,kind,address:E.getAddress(receipt.contractAddress),transactionHash,deployer:tx.from,nonce:tx.nonce,codeHash:E.keccak256(code),blockNumber:receipt.blockNumber,blockHash:receipt.blockHash,...(kind==='session'?{chatAddress}:{})};if(accepted)check(entry.codeHash===accepted.codeHash&&entry.blockHash===accepted.blockHash,'两个端点的代码或回执不一致');accepted=entry;
  }return accepted;
}
