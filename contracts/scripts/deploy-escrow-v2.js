const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  if (!deployer) throw new Error("No deployer. Set DEPLOYER_KEY in the current terminal only.");

  const defaultArbiter = process.env.TAPEFLOW_ARBITER || deployer.address;
  const defaultEndpoint = process.env.TAPEFLOW_ARBITER_ENDPOINT || hre.ethers.ZeroHash;
  const feeRecipient = process.env.TAPEFLOW_FEE_RECIPIENT || "0x382e86E61b8C3aD6c32b8EEfdF81C5E9819703e6";
  if (!hre.ethers.isAddress(defaultArbiter)) throw new Error("TAPEFLOW_ARBITER must be a valid address.");
  if (!hre.ethers.isHexString(defaultEndpoint, 32)) throw new Error("TAPEFLOW_ARBITER_ENDPOINT must be a 32-byte TapeSend endpoint when supplied.");
  if (!hre.ethers.isAddress(feeRecipient)) throw new Error("TAPEFLOW_FEE_RECIPIENT must be a valid address.");

  console.log("Deploying immutable TapeFlowEscrowV2 from", deployer.address);
  console.log("Default TapeFlow arbiter", defaultArbiter);
  console.log("Default TapeSend endpoint", defaultEndpoint === hre.ethers.ZeroHash ? "not set (wallet inbox only)" : defaultEndpoint);
  console.log("Immutable fee recipient", hre.ethers.getAddress(feeRecipient));
  console.log("Immutable escrow service fee: 100 bps (1%)");

  const Escrow = await hre.ethers.getContractFactory("TapeFlowEscrowV2");
  const escrow = await Escrow.deploy(defaultArbiter, defaultEndpoint, hre.ethers.getAddress(feeRecipient));
  await escrow.waitForDeployment();

  console.log(JSON.stringify({
    chainId: Number((await hre.ethers.provider.getNetwork()).chainId),
    deployer: deployer.address,
    escrow: await escrow.getAddress(),
    defaultArbiter,
    defaultEndpoint,
    feeRecipient: hre.ethers.getAddress(feeRecipient),
    serviceFeeBps: 100
  }, null, 2));
  console.log("Verify the contract, then copy escrow into web/config.js.");
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
