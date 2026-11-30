const hre = require("hardhat");

const LIVE_ADDRESS = process.env.PACKET_V4_ADDRESS;
const RPC_URL = process.env.XLAYER_RPC || "https://rpc.xlayer.tech";
const EXPECTED_CHAIN_ID = 196n;
const EXPECTED_AUTHORIZER = "0xC4537A2e9401CB4425F06ac06A196a0A0A8f11a8";
const EXPECTED_FEE_RECIPIENT = "0x382e86E61b8C3aD6c32b8EEfdF81C5E9819703e6";

function assertEqual(label, actual, expected) {
  if (String(actual).toLowerCase() !== String(expected).toLowerCase()) {
    throw new Error(`${label} mismatch: expected ${expected}, got ${actual}`);
  }
}

function maskImmutableReferences(bytecode, immutableReferences) {
  const chars = bytecode.slice(2).split("");
  for (const ranges of Object.values(immutableReferences || {})) {
    for (const { start, length } of ranges) {
      chars.fill("0", start * 2, (start + length) * 2);
    }
  }
  return `0x${chars.join("")}`;
}

async function findDeployment(provider, address, latestBlockNumber) {
  let low = 0;
  let high = latestBlockNumber;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    const code = await provider.getCode(address, middle);
    if (code === "0x") low = middle + 1;
    else high = middle;
  }
  const block = await provider.getBlock(low, true);
  const transactions = block.prefetchedTransactions || [];
  const creation = transactions.find((transaction) =>
    transaction.to === null
    && hre.ethers.getCreateAddress({ from: transaction.from, nonce: transaction.nonce }).toLowerCase() === address.toLowerCase()
  );
  return { blockNumber: low, transactionHash: creation?.hash || null, deployer: creation?.from || null };
}

async function main() {
  if (!hre.ethers.isAddress(LIVE_ADDRESS || "")) {
    throw new Error("Set PACKET_V4_ADDRESS to the deployed contract address");
  }

  const liveProvider = new hre.ethers.JsonRpcProvider(RPC_URL);
  const network = await liveProvider.getNetwork();
  assertEqual("chainId", network.chainId, EXPECTED_CHAIN_ID);

  const liveCode = await liveProvider.getCode(LIVE_ADDRESS);
  if (liveCode === "0x") throw new Error("No runtime bytecode at deployed address");

  const factory = await hre.ethers.getContractFactory("TapeFlowPacketHubV4");
  const localContract = await factory.deploy(EXPECTED_AUTHORIZER, EXPECTED_FEE_RECIPIENT);
  await localContract.waitForDeployment();
  const expectedCode = await hre.ethers.provider.getCode(await localContract.getAddress());
  const buildInfo = await hre.artifacts.getBuildInfo(
    "src/TapeFlowPacketHubV4.sol:TapeFlowPacketHubV4"
  );
  const immutableReferences =
    buildInfo.output.contracts["src/TapeFlowPacketHubV4.sol"].TapeFlowPacketHubV4
      .evm.deployedBytecode.immutableReferences;
  const maskedLiveCode = maskImmutableReferences(liveCode, immutableReferences);
  const maskedExpectedCode = maskImmutableReferences(expectedCode, immutableReferences);
  assertEqual("runtime bytecode outside compiler immutable regions", maskedLiveCode, maskedExpectedCode);

  const live = new hre.ethers.Contract(LIVE_ADDRESS, factory.interface, liveProvider);
  const [authorizer, feeRecipient, feeBps, nextPacketId, latestBlock] = await Promise.all([
    live.CLAIM_AUTHORIZER(),
    live.FEE_RECIPIENT(),
    live.SERVICE_FEE_BPS(),
    live.nextPacketId(),
    liveProvider.getBlock("latest"),
  ]);

  assertEqual("CLAIM_AUTHORIZER", authorizer, EXPECTED_AUTHORIZER);
  assertEqual("FEE_RECIPIENT", feeRecipient, EXPECTED_FEE_RECIPIENT);
  assertEqual("SERVICE_FEE_BPS", feeBps, 10n);
  assertEqual("nextPacketId", nextPacketId, 1n);
  const deployment = await findDeployment(liveProvider, LIVE_ADDRESS, latestBlock.number);

  const output = {
    address: hre.ethers.getAddress(LIVE_ADDRESS),
    chainId: Number(network.chainId),
    runtimeCodeBytes: (liveCode.length - 2) / 2,
    runtimeBytecodeMatchOutsideImmutableRegions: true,
    immutableReferenceSlots: Object.values(immutableReferences).flat().length,
    claimAuthorizer: authorizer,
    feeRecipient,
    serviceFeeBps: Number(feeBps),
    nextPacketId: nextPacketId.toString(),
    deployment,
    latestBlock: latestBlock.number,
    latestBlockTimestamp: latestBlock.timestamp,
  };

  console.log(JSON.stringify(output, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
