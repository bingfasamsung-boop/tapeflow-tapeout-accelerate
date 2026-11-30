const hre = require("hardhat");

async function main() {
  const oracleAddress = process.env.TAPEFLOW_PRICE_ORACLE;
  if (!hre.ethers.isAddress(oracleAddress || "")) {
    throw new Error("Set TAPEFLOW_PRICE_ORACLE to the verified oracle address on this chain.");
  }
  const code = await hre.ethers.provider.getCode(oracleAddress);
  if (code === "0x") throw new Error("TAPEFLOW_PRICE_ORACLE has no bytecode on this chain.");
  const lock = await (await hre.ethers.getContractFactory("TapeLockV2"))
    .deploy(hre.ethers.getAddress(oracleAddress));
  await lock.waitForDeployment();
  console.log(JSON.stringify({
    chainId: Number((await hre.ethers.provider.getNetwork()).chainId),
    contract: "TapeLockV2",
    lock: await lock.getAddress(),
    oracle: hre.ethers.getAddress(oracleAddress),
    deploymentTx: lock.deploymentTransaction().hash
  }, null, 2));
}

main().catch(error => { console.error(error.message || error); process.exitCode = 1; });
