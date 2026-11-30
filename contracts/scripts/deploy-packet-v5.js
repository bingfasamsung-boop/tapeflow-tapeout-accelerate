const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  if (!deployer) throw new Error("A deployer wallet is required.");
  const network = await hre.ethers.provider.getNetwork();
  if (network.chainId !== 56n) throw new Error("TapeFlowPacketHubV5 deployment is BSC-only.");
  const authorizer = process.env.CLAIM_AUTHORIZER_ADDRESS;
  const feeRecipient = process.env.TAPEFLOW_FEE_RECIPIENT;
  if (!hre.ethers.isAddress(authorizer || "") || !hre.ethers.isAddress(feeRecipient || "")) {
    throw new Error("Set public CLAIM_AUTHORIZER_ADDRESS and TAPEFLOW_FEE_RECIPIENT.");
  }
  if (hre.ethers.getAddress(authorizer) === deployer.address) {
    throw new Error("The claim authorizer must be separate from the deployment wallet.");
  }
  const factory = await hre.ethers.getContractFactory("TapeFlowPacketHubV5");
  const packet = await factory.deploy(hre.ethers.getAddress(authorizer), hre.ethers.getAddress(feeRecipient));
  await packet.waitForDeployment();
  console.log(JSON.stringify({
    chainId: Number(network.chainId),
    contract: "TapeFlowPacketHubV5",
    packetHub: await packet.getAddress(),
    deployer: deployer.address,
    claimAuthorizer: hre.ethers.getAddress(authorizer),
    feeRecipient: hre.ethers.getAddress(feeRecipient),
    feeBps: 10,
    directMassClaims: false,
    deploymentTx: packet.deploymentTransaction().hash
  }, null, 2));
}

main().catch(error => { console.error(error.message || error); process.exitCode = 1; });
