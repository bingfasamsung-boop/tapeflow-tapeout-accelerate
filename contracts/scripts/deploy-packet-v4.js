const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  if (!deployer) throw new Error("A deployer wallet is required.");
  const network = await hre.ethers.provider.getNetwork();
  const authorizer = process.env.CLAIM_AUTHORIZER_ADDRESS;
  const feeRecipient = process.env.TAPEFLOW_FEE_RECIPIENT || "0x382e86E61b8C3aD6c32b8EEfdF81C5E9819703e6";
  if (!hre.ethers.isAddress(authorizer || "") || !hre.ethers.isAddress(feeRecipient)) {
    throw new Error("Set public CLAIM_AUTHORIZER_ADDRESS and a valid TAPEFLOW_FEE_RECIPIENT.");
  }
  if (hre.ethers.getAddress(authorizer) === deployer.address) {
    throw new Error("The gasless-claim authorizer must be separate from the deployment wallet.");
  }
  const factory = await hre.ethers.getContractFactory("TapeFlowPacketHubV4");
  const packet = await factory.deploy(hre.ethers.getAddress(authorizer), hre.ethers.getAddress(feeRecipient));
  await packet.waitForDeployment();
  console.log(JSON.stringify({
    chainId: Number(network.chainId),
    contract: "TapeFlowPacketHubV4",
    packetV2: await packet.getAddress(),
    deployer: deployer.address,
    claimAuthorizer: hre.ethers.getAddress(authorizer),
    feeRecipient: hre.ethers.getAddress(feeRecipient),
    feeBps: 10,
    deploymentTx: packet.deploymentTransaction().hash
  }, null, 2));
}

main().catch(error => { console.error(error.message || error); process.exitCode = 1; });
