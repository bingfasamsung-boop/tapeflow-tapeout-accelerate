import {CONTRACTS,ZERO,isAddress,same,units} from './firewall-core.mjs';
export function configFromEnv(env=process.env){
  if(String(env.TAPEFLOW_CHAIN_ID||'196')!=='196')throw Error('Only X Layer eip155:196 is supported');
  for(const [key,n] of [['hub','TAPEFLOW_HUB'],['policy','TAPEFLOW_POLICY_V2'],['legacy','TAPEFLOW_BUDGET_POLICY_V1'],['oracle','TAPEFLOW_PRICE_ORACLE']])if(env[n]&&!same(env[n],CONTRACTS[key]))throw Error('Unverified contract override: '+n);
  if(env.TAPEFLOW_CIRCUIT&&env.TAPEFLOW_CIRCUIT!=='1.2.247')throw Error('Wrong circuit');
  const decimals=Number(env.TAPEFLOW_TOKEN_DECIMALS||18),token=(env.TAPEFLOW_TOKEN||ZERO).toLowerCase(),payer=String(env.TAPEFLOW_WALLET_ADDRESS||'').toLowerCase(),payTo=String(env.TAPEFLOW_PAY_TO||'').toLowerCase(),demo=env.TAPEFLOW_DEMO_MODE==='1';
  if(!isAddress(payer)||same(payer,ZERO)||!isAddress(token))throw Error('A valid payer and token address are required');
  if(payTo&&(!isAddress(payTo)||same(payTo,ZERO)))throw Error('Invalid payTo');
  const singleLimit=String(env.TAPEFLOW_SINGLE_LIMIT??'0'),dailyLimit=String(env.TAPEFLOW_DAILY_LIMIT??'0');units(singleLimit,decimals);units(dailyLimit,decimals);
  const whitelist=JSON.parse(env.TAPEFLOW_WHITELIST||'[]');if(!Array.isArray(whitelist)||whitelist.some(x=>!isAddress(x)||same(x,ZERO)))throw Error('Invalid integration whitelist');
  const rpcUrl=env.TAPEFLOW_RPC_URL||'https://rpc.xlayer.tech',u=new URL(rpcUrl);if(u.protocol!=='https:'||u.username||u.password)throw Error('Use a trusted HTTPS mainnet RPC');
  const mockDailySpent=String(env.TAPEFLOW_DAILY_SPENT??(token===ZERO?'0.35':'0')),mockBalance=String(env.TAPEFLOW_MOCK_BALANCE??(token===ZERO?'12.5':'2500'));if(demo){units(mockDailySpent,decimals);units(mockBalance,decimals)}
  return Object.freeze({chainId:196,network:'eip155:196',contracts:CONTRACTS,rpcUrls:[rpcUrl],payer,payTo,token,decimals,symbol:String(env.TAPEFLOW_TOKEN_SYMBOL||'OKB').slice(0,20),singleLimit,dailyLimit,frozen:env.TAPEFLOW_FROZEN==='true',whitelistOnly:env.TAPEFLOW_WHITELIST_ONLY==='true',whitelist:whitelist.map(x=>x.toLowerCase()),demo,mockDailySpent,mockBalance,confirmations:3});
}
export function integrationCheck(config,{recipient,value,dailySpent='0'}){if(config.frozen)throw Error('Integration payments are frozen');const n=units(value,config.decimals);if(n<=0n)throw Error('Amount must be positive');if(units(config.singleLimit,config.decimals)>0n&&n>units(config.singleLimit,config.decimals))throw Error('Integration single limit exceeded');if(units(config.dailyLimit,config.decimals)>0n&&units(dailySpent,config.decimals)+n>units(config.dailyLimit,config.decimals))throw Error('Integration daily limit exceeded');if(!isAddress(recipient)||same(recipient,ZERO))throw Error('Invalid recipient');if(config.whitelistOnly&&!config.whitelist.some(x=>same(x,recipient)))throw Error('Recipient is outside integration allowlist');return n;}
