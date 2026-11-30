import { readFile } from "node:fs/promises";
import { createPublicClient, createWalletClient, defineChain, encodeDeployData, getAddress, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { withSharedTransactionLock } from "../src/transaction-lock.js";

const mode = process.argv[2];
const artifactPath = process.argv[3];
if (!["preflight", "deploy"].includes(mode) || !artifactPath) throw new Error("Usage: deploy-packet-v5-xlayer.mjs preflight|deploy ARTIFACT_PATH");

const chain = defineChain({
  id: 196,
  name: "X Layer",
  nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 },
  rpcUrls: { default: { http: [process.env.RPC_URL || "https://rpc.xlayer.tech"] } }
});
const publicClient = createPublicClient({ chain, transport: http(chain.rpcUrls.default.http[0], { timeout: 20_000 }) });
const artifact = JSON.parse(await readFile(artifactPath, "utf8"));
if (artifact.contractName !== "TapeFlowPacketHubV5" || !/^0x[0-9a-fA-F]+$/.test(artifact.bytecode)) throw new Error("Invalid V5 artifact");
const deployer = getAddress(process.env.EXPECTED_RELAYER_ADDRESS);
const authorizer = getAddress(process.env.EXPECTED_CLAIM_AUTHORIZER_ADDRESS);
const feeRecipient = getAddress("0x382e86E61b8C3aD6c32b8EEfdF81C5E9819703e6");
if (deployer === authorizer) throw new Error("Deployer and claim authorizer must differ");
if (await publicClient.getChainId() !== 196) throw new Error("Wrong chain");
const data = encodeDeployData({ abi: artifact.abi, bytecode: artifact.bytecode, args: [authorizer, feeRecipient] });
const [balance, estimatedGas, gasPrice] = await Promise.all([
  publicClient.getBalance({ address: deployer }),
  publicClient.estimateGas({ account: deployer, data }),
  publicClient.getGasPrice()
]);
const gasLimit = estimatedGas * 12n / 10n;
const costCeiling = gasLimit * gasPrice * 2n;
const preflight = {
  chainId: 196,
  contract: artifact.contractName,
  deployer,
  authorizer,
  feeRecipient,
  balanceWei: balance.toString(),
  estimatedGas: estimatedGas.toString(),
  gasPriceWei: gasPrice.toString(),
  costCeilingWei: costCeiling.toString(),
  sufficientBalance: balance >= costCeiling
};
console.log(JSON.stringify({ event: "packet_v5_deploy_preflight", ...preflight }));
if (balance < costCeiling) throw new Error("Insufficient OKB for V5 deployment with safety margin");
if (mode === "preflight") process.exit(0);

const key = process.env.RELAYER_PRIVATE_KEY;
if (!/^0x[0-9a-fA-F]{64}$/.test(key || "")) throw new Error("RELAYER_PRIVATE_KEY missing");
const account = privateKeyToAccount(key);
if (account.address !== deployer) throw new Error("Gas key does not match expected deployer");
const walletClient = createWalletClient({ account, chain, transport: http(chain.rpcUrls.default.http[0], { timeout: 20_000 }) });
const receipt = await withSharedTransactionLock(process.env.SHARED_TRANSACTION_LOCK_FILE, async () => {
  const hash = await walletClient.deployContract({ abi: artifact.abi, bytecode: artifact.bytecode, args: [authorizer, feeRecipient], gas: gasLimit });
  console.log(JSON.stringify({ event: "packet_v5_deploy_submitted", hash }));
  return publicClient.waitForTransactionReceipt({ hash, confirmations: 1, timeout: 120_000 });
});
if (receipt.status !== "success" || !receipt.contractAddress) throw new Error("V5 deployment transaction failed");
const address = getAddress(receipt.contractAddress);
const [code, policyVersion, onchainAuthorizer, onchainFeeRecipient] = await Promise.all([
  publicClient.getBytecode({ address }),
  publicClient.readContract({ address, abi: artifact.abi, functionName: "CLAIM_POLICY_VERSION" }),
  publicClient.readContract({ address, abi: artifact.abi, functionName: "CLAIM_AUTHORIZER" }),
  publicClient.readContract({ address, abi: artifact.abi, functionName: "FEE_RECIPIENT" })
]);
if (!code || code === "0x" || policyVersion !== 5n || getAddress(onchainAuthorizer) !== authorizer || getAddress(onchainFeeRecipient) !== feeRecipient) {
  throw new Error("Deployed V5 bytecode or immutable roles did not verify");
}
console.log(JSON.stringify({ event: "packet_v5_deployed", chainId: 196, address, hash: receipt.transactionHash, authorizer, feeRecipient }));
