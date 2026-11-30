import {getAddress} from 'viem';
const same=(a,b)=>getAddress(a)===getAddress(b);
export function poolConfigs(raw,legacy){
  const list=raw||[legacy];if(!Array.isArray(list)||list.length<1||list.length>16)throw Error('invalid_pool_configuration');
  const seen=new Set(),assets=new Set();
  const pools=list.map(p=>{
    const pool=getAddress(p.pool),asset=getAddress(p.asset),block=String(p.deploymentBlock);
    if(seen.has(pool)||assets.has(asset)||!/^\d+$/.test(block)||BigInt(block)<=0n)throw Error('duplicate_or_invalid_pool');
    seen.add(pool);assets.add(asset);return{...p,pool,asset,deploymentBlock:block};
  });
  if(!pools.some(p=>same(p.pool,legacy.pool)&&same(p.asset,legacy.asset)&&p.deploymentBlock===String(legacy.deploymentBlock)))throw Error('legacy_pool_must_be_preserved');
  return pools;
}
export function migratePoolState(state,pools,legacy){
  if(state.snapshotVersion===2){for(const old of Object.keys(state.pools||{}))if(!pools.some(p=>same(p.pool,old)))throw Error('existing_pool_removed_from_configuration');return state}
  if(![0,1].includes(state.snapshotVersion))throw Error('unsupported_snapshot_version');
  const prior=state.snapshotVersion===1?{snapshotVersion:1,deposits:state.deposits||[],withdrawals:state.withdrawals||[],ragequits:state.ragequits||[],stateLeaves:state.stateLeaves||[],safeBlock:state.safeBlock||'0',lastScannedBlock:state.lastScannedBlock||state.safeBlock||'0'}:emptyPoolState();
  return{...state,snapshotVersion:2,pools:{[getAddress(legacy.pool)]:{...prior,asset:getAddress(legacy.asset)}}};
}
export function emptyPoolState(){return{snapshotVersion:0,deposits:[],withdrawals:[],ragequits:[],stateLeaves:[],safeBlock:'0',lastScannedBlock:'0'}}
export function selectedPool(pools,value,legacy){const address=getAddress(value||legacy.pool),found=pools.find(p=>same(p.pool,address));if(!found)throw Error('pool_mismatch');return found}
export function associationDeposits(state,pools){
  const seen=new Set(),all=[];
  for(const p of pools)for(const d of state.pools[p.pool]?.deposits||[]){if(seen.has(d.label))throw Error('cross_pool_label_collision');seen.add(d.label);all.push({...d,pool:p.pool})}
  return all;
}
