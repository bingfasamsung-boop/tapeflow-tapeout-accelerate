import fs from "node:fs/promises";
import crypto from "node:crypto";
import {
  createPublicClient,
  defineChain,
  getAddress,
  http,
  keccak256,
  stringToHex
} from "viem";

const EXPECTED_CHAIN_ID = 196;
const EXPECTED_PLAN_SHA256 = "f87a3491ebc025cfcd62a2ad99ed96d8a2dd96ed95201a44b69ec34704bce151";
const EXPECTED_MINIMUM_DEPOSIT = 100000000000000n;
const EXPECTED_VETTING_FEE_BPS = 100n;
const EXPECTED_MAX_RELAY_FEE_BPS = 100n;
const NATIVE_ASSET = getAddress("0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE");
const IMPLEMENTATION_SLOT = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
const RPC_URLS = ["https://xlayerrpc.okx.com", "https://rpc.xlayer.tech"];

function invariant(condition, message) {
  if (!condition) throw new Error(message);
}

function sameAddress(actual, expected, label) {
  invariant(getAddress(actual) === getAddress(expected), `${label}_address_mismatch`);
}

function resultAt(results, index) {
  const result = results[String(index)];
  invariant(result && typeof result.hash === "string", `missing_result_${index}`);
  return result;
}

const entryAbi = [
  { type: "function", name: "scopeToPool", stateMutability: "view", inputs: [{ type: "uint256" }], outputs: [{ type: "address" }] },
  { type: "function", name: "assetConfig", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "address" }, { type: "uint256" }, { type: "uint256" }, { type: "uint256" }] },
  { type: "function", name: "hasRole", stateMutability: "view", inputs: [{ type: "bytes32" }, { type: "address" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "latestRoot", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] }
];

const poolAbi = [
  { type: "function", name: "SCOPE", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "ENTRYPOINT", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "WITHDRAWAL_VERIFIER", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "RAGEQUIT_VERIFIER", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "ASSET", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "dead", stateMutability: "view", inputs: [], outputs: [{ type: "bool" }] }
];

async function main() {
  const manifestPath = process.argv[2];
  invariant(manifestPath, "usage: node scripts/verify-mainnet-deployment.mjs <deployment-export.json>");
  const document = JSON.parse(await fs.readFile(manifestPath, "utf8"));
  const { plan, results } = document;

  invariant(document.chainId === EXPECTED_CHAIN_ID && plan?.chainId === EXPECTED_CHAIN_ID, "wrong_chain_id");
  invariant(Array.isArray(plan.transactions) && plan.transactions.length === 8, "unexpected_transaction_count");
  invariant(results?.final?.verified === true, "export_final_verification_missing");

  const canonical = JSON.stringify(plan.transactions.map(({ from, to, data, value, expectedAddress }) => ({ from, to, data, value, expectedAddress })));
  const planHash = crypto.createHash("sha256").update(canonical).digest("hex");
  invariant(planHash === EXPECTED_PLAN_SHA256, "deployment_plan_hash_mismatch");

  const chain = defineChain({
    id: EXPECTED_CHAIN_ID,
    name: "X Layer",
    nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 },
    rpcUrls: { default: { http: RPC_URLS } }
  });
  const clients = RPC_URLS.map(url => ({
    url,
    client: createPublicClient({ chain, transport: http(url, { timeout: 20000, retryCount: 2 }) })
  }));

  const addresses = Object.fromEntries(Object.entries(plan.addresses).map(([name, address]) => [name, getAddress(address)]));
  const codeReports = {};
  const receiptReports = [];

  for (const { url, client } of clients) {
    invariant(await client.getChainId() === EXPECTED_CHAIN_ID, `rpc_wrong_chain_${url}`);
    const codeHashes = {};
    for (const [name, address] of Object.entries(addresses)) {
      const code = await client.getBytecode({ address });
      invariant(code && code !== "0x", `missing_code_${name}_${url}`);
      codeHashes[name] = { bytes: (code.length - 2) / 2, keccak256: keccak256(code) };
    }
    codeReports[url] = codeHashes;

    for (let index = 0; index < plan.transactions.length; index += 1) {
      const expected = plan.transactions[index];
      const exported = resultAt(results, index);
      const [transaction, receipt] = await Promise.all([
        client.getTransaction({ hash: exported.hash }),
        client.getTransactionReceipt({ hash: exported.hash })
      ]);
      invariant(receipt.status === "success", `transaction_failed_${index}_${url}`);
      invariant(receipt.blockNumber === BigInt(exported.blockNumber), `receipt_block_mismatch_${index}_${url}`);
      sameAddress(transaction.from, expected.from, `transaction_${index}_from`);
      sameAddress(transaction.to, expected.to, `transaction_${index}_to`);
      invariant(transaction.input.toLowerCase() === expected.data.toLowerCase(), `transaction_${index}_input_mismatch_${url}`);
      invariant(transaction.value === BigInt(expected.value), `transaction_${index}_value_mismatch_${url}`);
      receiptReports.push({ rpc: url, index, hash: exported.hash, blockNumber: Number(receipt.blockNumber), status: receipt.status });
    }
  }

  for (const name of Object.keys(addresses)) {
    const [left, right] = clients.map(({ url }) => codeReports[url][name]);
    invariant(left.keccak256 === right.keccak256, `cross_rpc_code_hash_mismatch_${name}`);
  }

  const primary = clients[0].client;
  const [scope, entrypoint, withdrawalVerifier, ragequitVerifier, asset, dead] = await Promise.all([
    primary.readContract({ address: addresses.nativePool, abi: poolAbi, functionName: "SCOPE" }),
    primary.readContract({ address: addresses.nativePool, abi: poolAbi, functionName: "ENTRYPOINT" }),
    primary.readContract({ address: addresses.nativePool, abi: poolAbi, functionName: "WITHDRAWAL_VERIFIER" }),
    primary.readContract({ address: addresses.nativePool, abi: poolAbi, functionName: "RAGEQUIT_VERIFIER" }),
    primary.readContract({ address: addresses.nativePool, abi: poolAbi, functionName: "ASSET" }),
    primary.readContract({ address: addresses.nativePool, abi: poolAbi, functionName: "dead" })
  ]);
  invariant(scope.toString() === results.final.scope, "pool_scope_mismatch");
  sameAddress(entrypoint, addresses.entrypoint, "pool_entrypoint");
  sameAddress(withdrawalVerifier, addresses.withdrawalVerifier, "pool_withdrawal_verifier");
  sameAddress(ragequitVerifier, addresses.ragequitVerifier, "pool_ragequit_verifier");
  sameAddress(asset, NATIVE_ASSET, "pool_asset");
  invariant(dead === false, "pool_is_dead");

  const ownerRole = keccak256(stringToHex("OWNER_ROLE"));
  const postmanRole = keccak256(stringToHex("ASP_POSTMAN"));
  const [registeredPool, assetConfig, ownerGranted, postmanGranted, implementationStorage] = await Promise.all([
    primary.readContract({ address: addresses.entrypoint, abi: entryAbi, functionName: "scopeToPool", args: [scope] }),
    primary.readContract({ address: addresses.entrypoint, abi: entryAbi, functionName: "assetConfig", args: [NATIVE_ASSET] }),
    primary.readContract({ address: addresses.entrypoint, abi: entryAbi, functionName: "hasRole", args: [ownerRole, getAddress(plan.owner)] }),
    primary.readContract({ address: addresses.entrypoint, abi: entryAbi, functionName: "hasRole", args: [postmanRole, getAddress(plan.postman)] }),
    primary.getStorageAt({ address: addresses.entrypoint, slot: IMPLEMENTATION_SLOT })
  ]);
  let latestRoot = null;
  try {
    latestRoot = await primary.readContract({ address: addresses.entrypoint, abi: entryAbi, functionName: "latestRoot" });
  } catch (error) {
    const signature = error?.cause?.data?.slice?.(0, 10) || error?.data?.slice?.(0, 10) || "";
    invariant(signature === "0xa42a714f" || String(error.message).includes("0xa42a714f"), "unexpected_latest_root_failure");
  }
  sameAddress(registeredPool, addresses.nativePool, "scope_registry_pool");
  sameAddress(assetConfig[0], addresses.nativePool, "asset_registry_pool");
  invariant(assetConfig[1] === EXPECTED_MINIMUM_DEPOSIT, "minimum_deposit_mismatch");
  invariant(assetConfig[2] === EXPECTED_VETTING_FEE_BPS, "vetting_fee_mismatch");
  invariant(assetConfig[3] === EXPECTED_MAX_RELAY_FEE_BPS, "max_relay_fee_mismatch");
  invariant(ownerGranted === true, "owner_role_missing");
  invariant(postmanGranted === true, "postman_role_missing");
  invariant(implementationStorage, "implementation_slot_empty");
  sameAddress(`0x${implementationStorage.slice(-40)}`, addresses.entrypointImplementation, "proxy_implementation");

  const balances = {};
  for (const [label, address] of [["owner", plan.owner], ["postman", plan.postman], ["relayer", plan.relayer]]) {
    balances[label] = (await primary.getBalance({ address: getAddress(address) })).toString();
  }

  const report = {
    ok: true,
    checkedAt: new Date().toISOString(),
    chainId: EXPECTED_CHAIN_ID,
    planHash,
    deploymentBlock: Math.min(...plan.transactions.map((_, index) => Number(resultAt(results, index).blockNumber))),
    poolDeploymentBlock: Number(resultAt(results, 6).blockNumber),
    finalVerificationBlock: Number(results.final.blockNumber),
    addresses,
    receipts: receiptReports,
    code: codeReports,
    bindings: {
      scope: scope.toString(),
      asset: getAddress(asset),
      minimumDepositWei: assetConfig[1].toString(),
      vettingFeeBps: Number(assetConfig[2]),
      maxRelayFeeBps: Number(assetConfig[3]),
      ownerRole: ownerGranted,
      postmanRole: postmanGranted,
      proxyImplementation: addresses.entrypointImplementation,
      latestRoot: latestRoot === null ? null : latestRoot.toString(),
      poolDead: dead
    },
    balances,
    transactionHashes: plan.transactions.map((_, index) => resultAt(results, index).hash)
  };
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

main().catch(error => {
  console.error(`MAINNET_DEPLOYMENT_VERIFICATION_FAILED: ${error.message}`);
  process.exitCode = 1;
});
