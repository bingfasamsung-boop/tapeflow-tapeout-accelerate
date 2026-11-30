// Shared by the browser and the downloadable MCP/x402 kit. No wallet or I/O.
export const ZERO='0x0000000000000000000000000000000000000000';
export const CONTRACTS=Object.freeze({hub:'0xd0fecb3371d5ddcde9bfef436d1e0dfba8b8e074',policy:'0x73bebf28704e0d4e56edd559291484c18c091ed5',legacy:'0xf3abe290c5086b39e7e25a8786a18ce53e08e47a',oracle:'0x6fe2cace8c8cd8d5f833ac6d9d479e6050e8549c',processor:'0x173b0c58d08e053ae6a2c2ffe4bb51c37c03c9a3',circuit:'1.2.247',localCircuitId:1});
export const CODE_HASHES=Object.freeze({hub:'0x5ce03681f2830fba4607a3c53acdacd0f096f71d26c0d87711f0b3882969baac',policy:'0x8621cbab6ede515c9ef4003e34f661c2199a04f05920feb658313b30160189af',legacy:'0x729836243404c93df76f36b4466139a61abedef4df8be634b2f8db41b12a21f5',oracle:'0xef13889b6689eed1bf06708ccbaab255a835f29c95083e56ed9ae845f384ddf5'});
export const isAddress=a=>/^0x[0-9a-f]{40}$/i.test(a||'');
export const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
export function units(value,decimals=18){if(!Number.isInteger(decimals)||decimals<0||decimals>36)throw Error('INVALID_DECIMALS');const s=String(value).trim();if(!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(s))throw Error('INVALID_AMOUNT');const [a,b='']=s.split('.');if(b.length>decimals||a.length>40)throw Error('INVALID_PRECISION');return BigInt(a)*10n**BigInt(decimals)+BigInt((b+'0'.repeat(decimals)).slice(0,decimals)||'0')}
export function decimal(value,decimals=18){const n=BigInt(value),s=n.toString().padStart(decimals+1,'0');if(!decimals)return s;const f=s.slice(-decimals).replace(/0+$/,'');return s.slice(0,-decimals)+(f?'.'+f:'')}
export function evaluate({amount='',decimals=18,recipient='',payer='',rule=null,useHub=true}){
  const result={gates:['WAIT','WAIT','WAIT'],decision:'WAIT',reasons:[],flags:null,remaining:null};
  if(!useHub){result.reasons.push('DIRECT_TRANSFER');return result}
  if(!rule){result.reasons.push('NO_RULE');return result}
  let n,s,d,spent;try{s=units(rule.singleLimit,decimals);d=units(rule.dailyLimit,decimals);spent=units(rule.dailySpent,decimals);result.remaining=d===0n?null:decimal(spent>=d?0n:d-spent,decimals);n=units(amount,decimals);if(n===0n)throw Error()}catch{result.reasons.push('ENTER_AMOUNT');return result}
  result.gates[0]=s===0n||n<=s?'PASS':'REJECT';result.gates[1]=d===0n||spent+n<=d?'PASS':'REJECT';
  result.gates[2]=!isAddress(recipient)||same(recipient,ZERO)?'WAIT':!rule.whitelistOnly||rule.recipientAllowed===true?'PASS':rule.recipientAllowed===false?'REJECT':'WAIT';
  if(result.gates[0]==='REJECT')result.reasons.push('SINGLE_LIMIT');if(result.gates[1]==='REJECT')result.reasons.push('DAILY_LIMIT');if(result.gates[2]==='REJECT')result.reasons.push('NOT_WHITELISTED');if(result.gates[2]==='WAIT')result.reasons.push('ENTER_RECIPIENT');
  if(rule.frozen)result.reasons.push('FROZEN');if(n>2n**128n-1n||spent+n>2n**128n-1n)result.reasons.push('UINT128_OVERFLOW');
  if(!isAddress(payer)||same(payer,ZERO))result.reasons.push('ENTER_PAYER');
  result.decision=result.reasons.some(r=>['SINGLE_LIMIT','DAILY_LIMIT','NOT_WHITELISTED','FROZEN','UINT128_OVERFLOW'].includes(r))?'REJECT':result.reasons.length?'WAIT':'ALLOW';
  result.flags=(!rule.frozen?1:0)|(result.gates[0]==='PASS'?2:0)|(result.gates[1]==='PASS'?4:0)|(result.gates[2]==='PASS'?8:0)|(isAddress(payer)&&!same(payer,ZERO)&&isAddress(recipient)&&!same(recipient,ZERO)?16:0);
  return result;
}
export function scenario(kind,base){const whitelist=base?.whitelist?.length?base.whitelist:['0x382e86e61b8c3ad6c32b8eefdf81c5e9819703e6'];const rule={singleLimit:'0.5',dailyLimit:'2.0',dailySpent:'0.35',whitelistOnly:true,whitelist,frozen:false};return {payer:'0x7af300000000000000000000000000000000de01',token:'OKB',decimals:18,amount:kind==='injection'?'5.0':'0.02',recipient:kind==='injection'?'0xbad0000000000000000000000000000000000001':whitelist[0],rule:{...rule,dailySpent:kind==='burst'?'1.99':rule.dailySpent,recipientAllowed:kind!=='injection'},useHub:true,source:'simulation'};}
