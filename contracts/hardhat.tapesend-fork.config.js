// Local fork fixtures only. No configured mainnet network or deployer account.
const base=require('./hardhat.config');
const chainId=Number(process.env.TAPESEND_FORK_CHAIN_ID||196);
if(![56,196].includes(chainId))throw Error('TapeSend fork supports source chains 56/196 only');
module.exports={...base,networks:{hardhat:{chainId,hardfork:'cancun',chains:{[chainId]:{hardforkHistory:{cancun:0}}}}}};
