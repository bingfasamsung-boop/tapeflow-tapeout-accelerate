require("@nomicfoundation/hardhat-ethers");

module.exports = {
  solidity: { compilers: ["0.8.24", "0.8.28"].map(version => ({version,
    settings: { optimizer: {enabled:true,runs:500}, viaIR:true, ...(version==="0.8.28"?{evmVersion:"paris"}:{}) }
  })), overrides: {
    // Keep the growing double-escrow runtime below EIP-170 without relaxing limits.
    "src/TapeFlowDoubleEscrowV4.sol": { version: "0.8.24", settings: { optimizer: {enabled:true,runs:200}, viaIR:true } }
  } },
  networks: {
    hardhat: { chainId: Number(process.env.LOCAL_CHAIN_ID || 31337) },
    xlayer: {
      url: process.env.XLAYER_RPC || "https://rpc.xlayer.tech",
      chainId: 196,
      accounts: process.env.DEPLOYER_KEY ? [process.env.DEPLOYER_KEY] : []
    },
    bsc: {
      url: process.env.BSC_RPC || "https://bsc-dataseed.bnbchain.org",
      chainId: 56,
      accounts: process.env.DEPLOYER_KEY ? [process.env.DEPLOYER_KEY] : []
    }
  },
  paths: {
    sources: "./src",
    tests: "./test",
    cache: "./cache",
    artifacts: "./artifacts"
  }
};
