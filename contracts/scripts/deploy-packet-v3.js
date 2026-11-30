const { ethers } = require("hardhat");

async function main() {
  const authorizer = process.env.CLAIM_AUTHORIZER_ADDRESS;
  const feeRecipient = process.env.TAPEFLOW_FEE_RECIPIENT || "0x382e86E61b8C3aD6c32b8EEfdF81C5E9819703e6";
  if (!authorizer || !ethers.isAddress(authorizer)) {
    throw new Error("Set CLAIM_AUTHORIZER_ADDRESS to the public address of the offline claim authorizer");
  }
  if (!ethers.isAddress(feeRecipient)) throw new Error("TAPEFLOW_FEE_RECIPIENT must be a valid address");

  const [deployer] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();
  console.log(`Deploying TapeFlowPacketHubV3 from ${deployer.address} on chain ${network.chainId}`);
  console.log(`Claim authorizer: ${ethers.getAddress(authorizer)}`);
  console.log(`Immutable fee recipient: ${ethers.getAddress(feeRecipient)}`);
  console.log("Immutable red-packet fee: 10 bps (0.1%)");

  const factory = await ethers.getContractFactory("TapeFlowPacketHubV3");
  const contract = await factory.deploy(ethers.getAddress(authorizer), ethers.getAddress(feeRecipient));
  await contract.waitForDeployment();
  console.log(`TapeFlowPacketHubV3: ${await contract.getAddress()}`);
  console.log("V3 supports sponsored lucky-packet activation through activateLucky().");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
