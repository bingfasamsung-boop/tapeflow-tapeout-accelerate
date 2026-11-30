const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  if (!deployer) throw new Error("No deployer. Set DEPLOYER_KEY in the current terminal only.");
  console.log("Deploying immutable TapeFlow X V1 contracts from", deployer.address);
  const feeRecipient = process.env.TAPEFLOW_FEE_RECIPIENT || "0x382e86E61b8C3aD6c32b8EEfdF81C5E9819703e6";
  if (!hre.ethers.isAddress(feeRecipient)) throw new Error("TAPEFLOW_FEE_RECIPIENT must be a valid address.");

  const Hub = await hre.ethers.getContractFactory("TapeFlowXHubV1");
  const hub = await Hub.deploy(hre.ethers.getAddress(feeRecipient));
  await hub.waitForDeployment();

  const Policy = await hre.ethers.getContractFactory("TapeFlowBudgetPolicyV1");
  const policy = await Policy.deploy(await hub.getAddress());
  await policy.waitForDeployment();

  const Intent = await hre.ethers.getContractFactory("TapeFlowCrossChainIntentV1");
  const intent = await Intent.deploy();
  await intent.waitForDeployment();

  const result = {
    chainId: Number((await hre.ethers.provider.getNetwork()).chainId),
    deployer: deployer.address,
    hub: await hub.getAddress(),
    policy: await policy.getAddress(),
    intent: await intent.getAddress(),
    feeRecipient: hre.ethers.getAddress(feeRecipient),
    privacyServiceFeeBps: 100
  };
  console.log(JSON.stringify(result, null, 2));
  console.log("Copy the three contract addresses into web/config.js only after explorer verification.");
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
