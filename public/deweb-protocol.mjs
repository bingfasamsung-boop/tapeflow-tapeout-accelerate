// Native ABI subset. Shared by the configurator and the self-contained checkout.
export const TAPEOUT_PROJECT='0x173b0c58d08e053ae6a2c2ffe4bb51c37c03c9a3';
export const DW={hub:'0xd0fecb3371d5ddcde9bfef436d1e0dfba8b8e074',policy:'0x73bebf28704e0d4e56edd559291484c18c091ed5',factory:'0x1f09daefa827f02cbb40967cc91b259763760761',opener:'0x536add8f30f03b69f6fbf29d425a816a0dc50106',zero:'0x0000000000000000000000000000000000000000',payment:'0xf5123f9c018c91c3e26825f0fc474af4d3e7a6a4e4b25b7f9b6946fc00d404ad',transfer:'0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',decision:'0x5ad83ab017198003c9f9920d3c8674592217b6437f2c658111de9cb872aa650a'};
export const address=v=>/^0x[0-9a-f]{40}$/i.test(v||'')&&!same(v,DW.zero),same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
export function word(v){const s=typeof v==='string'&&/^0x[0-9a-f]+$/i.test(v)?v.slice(2):BigInt(v).toString(16);if(s.length>64)throw Error('INTEGER_RANGE');return s.padStart(64,'0')}
export function words(v){if(typeof v!=='string'||!/^0x(?:[0-9a-f]{64})*$/i.test(v))throw Error('INVALID_ABI');return v.slice(2).match(/.{64}/g)||[]}
export function abiAddress(v){if(!/^[0-9a-f]{64}$/i.test(v)||!/^0{24}/i.test(v))throw Error('INVALID_ADDRESS');return '0x'+v.slice(-40).toLowerCase()}
export function parseContainer(value){const input=String(value||'').trim().replace(/^tape:\/\//i,'').replace(/\/$/,'').replace(/\.tape$/i,'');if(address(input))return {container:input.toLowerCase()};const m=/^([1-9]\d*)\.2\.(0|[1-9]\d*)$/.exec(input);if(!m||BigInt(m[1])>=2n**256n||BigInt(m[2])>=2n**256n)throw Error('INVALID_XLAYER_NAME');return {id:m[1],cpu:m[2],name:m[1]+'.2.'+m[2]};}
export async function resolveContainer(value,request){
  const p=parseContainer(value);if(BigInt(await request('eth_chainId',[]))!==196n)throw Error('WRONG_CHAIN');
  const block=await request('eth_getBlockByNumber',['latest',false]);if(!block?.hash||Math.abs(Date.now()/1000-Number(BigInt(block.timestamp)))>180)throw Error('STALE_CHAIN');
  const call=async(to,data)=>words(await request('eth_call',[{to,data},block.number]));let circuits,id,container=p.container;
  if(container){const a=await call(container,'0xfc0c546a');if(a.length!==3||BigInt('0x'+a[0])!==196n)throw Error('NOT_CONTAINER');circuits=abiAddress(a[1]);id=BigInt('0x'+a[2]).toString()}
  else {const a=await call(DW.factory,'0x4bc7cbbd'+word(p.cpu));circuits=abiAddress(a[0]);id=p.id}
  if(!address(circuits)||BigInt('0x'+(await call(DW.factory,'0x5f5a364f'+word(circuits)))[0])!==1n)throw Error('NOT_TAPEOUT');
  const derived=abiAddress((await call(DW.opener,'0x0c1905e5'+word(circuits)+word(id)))[0]);if(container&&!same(derived,container))throw Error('CONTAINER_MISMATCH');container=derived;
  const holder=abiAddress((await call(circuits,'0x6352211e'+word(id)))[0]),opened=BigInt('0x'+(await call(DW.opener,'0x8b508494'+word(circuits)+word(id)))[0])===1n;
  if(!address(holder)||!opened||(await request('eth_getCode',[container,block.number]))==='0x')throw Error('CONTAINER_NOT_OPENED');
  if((await request('eth_getBlockByNumber',[block.number,false]))?.hash!==block.hash)throw Error('BLOCK_CHANGED');
  return {container,holder,circuits,id,name:p.name||'',block:Number(BigInt(block.number)),blockHash:block.hash};
}
export function atomic(value,decimals){if(!Number.isInteger(decimals)||decimals<0||decimals>36)throw Error('TOKEN_PRECISION');const s=String(value).trim();if(!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(s))throw Error('INVALID_AMOUNT');const [a,b='']=s.split('.');if(a.length>40||b.length>decimals)throw Error('AMOUNT_PRECISION');const n=BigInt(a)*10n**BigInt(decimals)+BigInt((b+'0'.repeat(decimals)).slice(0,decimals)||'0');if(n<=0n||n>=2n**128n)throw Error('AMOUNT_RANGE');return n}
export function paymentData({recipient,token=DW.zero,amount,reference,useHub=true}){if(!address(recipient)||!/^0x[0-9a-f]{64}$/i.test(reference))throw Error('INVALID_PAYMENT');const native=same(token,DW.zero),tail=word(0);if(!useHub)return native?'0x':'0xa9059cbb'+word(recipient)+word(amount);return native?'0xf5ac9997'+word(recipient)+word(reference)+word(DW.policy)+word(128)+tail:'0xf0c2d43d'+word(token)+word(recipient)+word(amount)+word(reference)+word(DW.policy)+word(192)+tail}
export function policyData({payer,recipient,token=DW.zero,amount,reference}){return '0x10ad2842'+word(payer)+word(token)+word(recipient)+word(amount)+word(reference)+word(192)+word(0)}
export async function verifyPayment(pending,request){
  if(!/^0x[0-9a-f]{64}$/i.test(pending.hash))throw Error('INVALID_HASH');if(BigInt(await request('eth_chainId',[]))!==196n)throw Error('WRONG_CHAIN');
  const r=await request('eth_getTransactionReceipt',[pending.hash]);if(!r)return {pending:true};if(BigInt(r.status)!==1n)throw Error('TX_REVERTED');
  const tx=await request('eth_getTransactionByHash',[pending.hash]);if(!tx||BigInt(tx.chainId)!==196n||!same(tx.hash,pending.hash)||!same(r.transactionHash,pending.hash)||!same(tx.from,pending.payer)||!same(r.from,pending.payer)||!same(tx.to,pending.to)||!same(r.to,pending.to)||BigInt(tx.value)!==BigInt(pending.value)||!same(tx.input,pending.data)||tx.blockHash!==r.blockHash||tx.blockNumber!==r.blockNumber)throw Error('RECEIPT_MISMATCH');
  const block=await request('eth_getBlockByNumber',[r.blockNumber,false]);if(block?.hash!==r.blockHash)throw Error('BLOCK_CHANGED');
  if(BigInt(await request('eth_blockNumber',[]))-BigInt(r.blockNumber)<2n)return {pending:true};
  let paid=0,decision=0,transfer=0;for(const log of r.logs||[]){if(log.removed)throw Error('BLOCK_CHANGED');const topics=log.topics||[];if(!(pending.useHub&&same(log.address,DW.hub)&&same(topics[0],DW.payment)||pending.useHub&&same(log.address,DW.policy)&&same(topics[0],DW.decision)||!same(pending.token,DW.zero)&&same(log.address,pending.token)&&same(topics[0],DW.transfer)))continue;const data=words(log.data||'0x');if(pending.useHub&&same(log.address,DW.hub)&&same(topics[0],DW.payment)&&topics.length===4&&data.length===3&&same(topics[1],'0x'+word(pending.payer))&&same(topics[2],'0x'+word(pending.recipient))&&same(topics[3],'0x'+word(pending.token))&&BigInt('0x'+data[0])===BigInt(pending.amount)&&same('0x'+data[1],pending.reference)&&same(abiAddress(data[2]),DW.policy))paid++;
    if(pending.useHub&&same(log.address,DW.policy)&&same(topics[0],DW.decision)&&topics.length===3&&data.length===2&&same(topics[1],'0x'+word(pending.payer))&&same(topics[2],'0x'+word(pending.token))&&BigInt('0x'+data[0])===31n&&BigInt('0x'+data[1])===1n)decision++;
    if(!same(pending.token,DW.zero)&&same(log.address,pending.token)&&same(topics[0],DW.transfer)&&topics.length===3&&data.length===1&&same(topics[1],'0x'+word(pending.payer))&&same(topics[2],'0x'+word(pending.recipient))&&BigInt('0x'+data[0])===BigInt(pending.amount))transfer++;
  }
  if(pending.useHub&&(paid!==1||decision!==1)||!same(pending.token,DW.zero)&&transfer!==1)throw Error('PAYMENT_EVENT_MISSING');
  if((await request('eth_getBlockByNumber',[r.blockNumber,false]))?.hash!==block.hash)throw Error('BLOCK_CHANGED');
  return {pending:false,hash:pending.hash,block:Number(BigInt(r.blockNumber)),confirmations:3,recipient:pending.recipient};
}
