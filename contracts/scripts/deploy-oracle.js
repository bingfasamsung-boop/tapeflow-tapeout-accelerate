const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  if (!deployer) throw new Error("A deployer wallet is required.");
  const initialSigner = process.env.TAPEFLOW_ORACLE_SIGNER;
  if (!hre.ethers.isAddress(initialSigner || "")) {
    throw new Error("Set TAPEFLOW_ORACLE_SIGNER to a separate public quote-signer address.");
  }
  const admin = process.env.TAPEFLOW_ORACLE_ADMIN || deployer.address;
  if (!hre.ethers.isAddress(admin)) throw new Error("Invalid TAPEFLOW_ORACLE_ADMIN.");
  const oracle = await (await hre.ethers.getContractFactory("TapeFlowPriceOracleV1"))
    .deploy(hre.ethers.getAddress(admin), hre.ethers.getAddress(initialSigner));
  await oracle.waitForDeployment();
  console.log(JSON.stringify({
    chainId: Number((await hre.ethers.provider.getNetwork()).chainId),
    contract: "TapeFlowPriceOracleV1",
    priceOracle: await oracle.getAddress(),
    admin: hre.ethers.getAddress(admin),
    initialSigner: hre.ethers.getAddress(initialSigner),
    deploymentTx: oracle.deploymentTransaction().hash
  }, null, 2));
}

main().catch(error => { console.error(error.message || error); process.exitCode = 1; });
