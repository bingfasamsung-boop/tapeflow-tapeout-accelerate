import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import {
  createPublicClient,
  createWalletClient,
  fallback,
  getAddress,
  http,
  encodeFunctionData,
  parseAbiItem
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { defineChain } from "viem/utils";
import {
  approvedDeposits,
  assertDecimal,
  normalizeDeposits,
  proofFor,
  redactError
} from "./lib.mjs";
import {guardedTransaction} from '../../common/transaction-guard.mjs';
import {poolConfigs,migratePoolState,emptyPoolState,selectedPool,associationDeposits} from './multi-pool.mjs';

const env = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3010),
  CHAIN_ID: z.coerce.number().int().positive().default(196),
  RPC_URL: z.string().url(),
  RPC_FALLBACK_URL: z.string().url().optional(),
  LOG_RPC_URL: z.string().url().optional(),
  TRANSACTION_RPC_URL: z.string().url().optional(),
  RPC_PROXY_DELAY_MS: z.coerce.number().int().min(50).max(1000).default(125),
  ENTRYPOINT_ADDRESS: z.string().transform(value => getAddress(value)),
  POOL_ADDRESS: z.string().transform(value => getAddress(value)),
  POOL_ASSET: z.string().default("0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE").transform(value => getAddress(value)),
  POOLS_FILE: z.string().optional(),
  DEPLOYMENT_BLOCK: z.coerce.bigint().nonnegative(),
  RELAYER_URL: z.string().url(),
  RELAYER_ADDRESS: z.string().transform(value => getAddress(value)),
  MAX_RELAY_FEE_BPS: z.coerce.number().int().min(1).max(9999).default(500),
  MIN_SERVICE_BALANCE_WEI: z.coerce.bigint().nonnegative().default(1000000000000000n),
  PUBLIC_ORIGIN: z.string().url(),
  CANARY_ORIGIN: z.string().url().optional(),
  POSTMAN_PRIVATE_KEY: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
  LOCAL_DEV: z.enum(["0", "1"]).default("0"),
  BIND_ADDRESS: z.string().default("127.0.0.1"),
  IPFS_PROVIDER: z.enum(["pinata", "kubo", "local"]).default("pinata"),
  IPFS_API_URL: z.string().url(),
  IPFS_API_TOKEN: z.string().default(""),
  DATA_DIR: z.string().default("/data"),
  CONFIRMATIONS: z.coerce.bigint().min(2n).default(12n),
  POLL_INTERVAL_MS: z.coerce.number().int().min(5000).default(30000),
  ROOT_LEASE_MS: z.coerce.number().int().min(60000).default(1200000),
  LOG_CHUNK_SIZE: z.coerce.bigint().min(1n).max(100n).default(100n)
}).parse({...process.env,POSTMAN_PRIVATE_KEY:process.env.POSTMAN_PRIVATE_KEY||process.env.RELAYER_PRIVATE_KEY});
const legacyPool={pool:env.POOL_ADDRESS,asset:env.POOL_ASSET,deploymentBlock:env.DEPLOYMENT_BLOCK.toString()};
const pools=poolConfigs(env.POOLS_FILE?JSON.parse(await fs.readFile(env.POOLS_FILE,'utf8')):undefined,legacyPool);
if (env.IPFS_PROVIDER === "pinata" && env.IPFS_API_TOKEN.length < 16) {
  throw new Error("IPFS_API_TOKEN is required for the Pinata provider");
}
if(env.IPFS_PROVIDER === "local" && (env.LOCAL_DEV !== "1" || !["127.0.0.1","localhost"].includes(new URL(env.RPC_URL).hostname)))throw new Error("Local snapshot storage is only allowed on a loopback test chain");

const chain = defineChain({
  id: env.CHAIN_ID,
  name: env.CHAIN_ID === 196 ? "X Layer" : env.CHAIN_ID === 56 ? "BNB Smart Chain" : `Chain ${env.CHAIN_ID}`,
  nativeCurrency: env.CHAIN_ID === 56 ? { name: "BNB", symbol: "BNB", decimals: 18 } : { name: "OKB", symbol: "OKB", decimals: 18 },
  rpcUrls: { default: { http: [env.RPC_URL] } }
});
const account = privateKeyToAccount(env.POSTMAN_PRIVATE_KEY);
const publicClient = createPublicClient({ chain, transport: fallback([
  http(env.RPC_URL, { timeout: 10000, retryCount: 0 }),
  http(env.RPC_FALLBACK_URL || env.RPC_URL, { timeout: 10000, retryCount: 0 })
]) });
const transactionRpcUrl = env.TRANSACTION_RPC_URL || env.RPC_URL;
const logClient=env.LOG_RPC_URL?createPublicClient({chain,transport:http(env.LOG_RPC_URL,{timeout:15000,retryCount:2})}):publicClient;
const transactionClient = createPublicClient({chain,transport:http(transactionRpcUrl,{timeout:20000,retryCount:0})});
const walletClient = createWalletClient({ account, chain, transport: http(transactionRpcUrl, { timeout: 20000, retryCount: 0 }) });
const depositEvent = parseAbiItem("event Deposited(address indexed _depositor,uint256 _commitment,uint256 _label,uint256 _value,uint256 _merkleRoot)");
const withdrawalEvent = parseAbiItem("event Withdrawn(address indexed _processooor,uint256 _value,uint256 _spentNullifier,uint256 _newCommitment)");
const ragequitEvent = parseAbiItem("event Ragequit(address indexed _ragequitter,uint256 _commitment,uint256 _label,uint256 _value)");
const POSTMAN_ROLE = "0xfc84ade01695dae2ade01aa4226dc40bdceaf9d5dbd3bf8630b1dd5af195bbc5";
// A deterministic non-zero field element lets a fresh deployment publish a
// valid ASP root before the first public deposit. It is never treated as a
// user deposit label.
const ASP_SENTINEL = 16857607573674690209017051588217656592437293359555850622409171401795810381984n;
const entryAbi = [
  { type: "function", name: "latestRoot", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "updateRoot", stateMutability: "nonpayable", inputs: [{ name: "_root", type: "uint256" }, { name: "_ipfsCID", type: "string" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "scopeToPool", stateMutability: "view", inputs: [{ type: "uint256" }], outputs: [{ type: "address" }] },
  { type: "function", name: "hasRole", stateMutability: "view", inputs: [{ type: "bytes32" }, { type: "address" }], outputs: [{ type: "bool" }] }
];
const poolAbi = [
  { type: "function", name: "SCOPE", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "ENTRYPOINT", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "ASSET", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "currentTreeSize", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "dead", stateMutability: "view", inputs: [], outputs: [{ type: "bool" }] }
];
const statePath = path.join(env.DATA_DIR, "operator-state.json");
const policyPath = path.join(env.DATA_DIR, "blocked-labels.json");
let state = { snapshotVersion: 0, deposits: [], withdrawals: [], ragequits: [], stateLeaves: [], safeBlock: "0", lastScannedBlock: "0", publishedRoot: "0", publishedCid: "", publishedLabels: [], rootLeaseUntil: 0, lastSyncAt: 0, lastError: "" };
let serialized = Promise.resolve();
let rpcSerialized = Promise.resolve();
let lastRpcAt = 0;
const rpcCache = new Map();
const allowedRpcTopics = new Set([
  "0xe3b53cd1a44fbf11535e145d80b8ef1ed6d57a73bf5daa7e939b6b01657d6549",
  "0x75e161b3e824b114fc1a33274bd7091918dd4e639cede50b78b15a4eea956a21",
  "0xd2b3e868ae101106371f2bd93abc8d5a4de488b9fe47ed122c23625aa7172f13"
]);

function exclusive(task) {
  const next = serialized.then(task, task);
  serialized = next.catch(() => {});
  return next;
}

function rpcExclusive(task) {
  const next = rpcSerialized.then(async () => {
    const remaining = env.RPC_PROXY_DELAY_MS - (Date.now() - lastRpcAt);
    if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
    try { return await task(); } finally { lastRpcAt = Date.now(); }
  }, task);
  rpcSerialized = next.catch(() => {});
  return next;
}

function validatedRpcPayload(body) {
  if (!body || body.jsonrpc !== "2.0" || !["string", "number"].includes(typeof body.id)) throw new Error("rpc_invalid_envelope");
  if (body.method === "eth_blockNumber" && (body.params === undefined || (Array.isArray(body.params) && body.params.length === 0))) return { jsonrpc: "2.0", id: body.id, method: body.method, params: [] };
  if (body.method !== "eth_getLogs" || !Array.isArray(body.params) || body.params.length !== 1) throw new Error("rpc_method_not_allowed");
  const filter = body.params[0], from = filter?.fromBlock, to = filter?.toBlock, topic = filter?.topics?.[0];
  if (typeof from !== "string" || typeof to !== "string" || !/^0x[0-9a-f]+$/i.test(from) || !/^0x[0-9a-f]+$/i.test(to)) throw new Error("rpc_invalid_block_range");
  const fromBlock = BigInt(from), toBlock = BigInt(to);
  if (toBlock < fromBlock || toBlock - fromBlock > 99n) throw new Error("rpc_block_range_too_large");
  const selected=selectedPool(pools,filter.address,legacyPool);
  if (typeof topic !== "string" || !allowedRpcTopics.has(topic.toLowerCase())) throw new Error("rpc_filter_not_allowed");
  return { jsonrpc: "2.0", id: body.id, method: body.method, params: [{ address: selected.pool, fromBlock: from.toLowerCase(), toBlock: to.toLowerCase(), topics: [topic.toLowerCase()] }] };
}

async function forwardRpc(payload) {
  const key = JSON.stringify({ method: payload.method, params: payload.params });
  const cached = rpcCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return { ...cached.body, id: payload.id };
  const body = await rpcExclusive(async () => {
    let lastError;
    for (const url of [...new Set([...(payload.method==='eth_getLogs'&&env.LOG_RPC_URL?[env.LOG_RPC_URL]:[]),env.RPC_URL, env.RPC_FALLBACK_URL])].filter(Boolean)) {
      try {
        const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(20000) });
        if (!response.ok) throw new Error(`rpc_upstream_http_${response.status}`);
        const result = await response.json();
        if (result.error) throw new Error(`rpc_upstream_${result.error.code}`);
        return result;
      } catch (error) { lastError = error; }
    }
    throw lastError || new Error("rpc_upstream_unavailable");
  });
  rpcCache.set(key, { body: { ...body, id: null }, expiresAt: Date.now() + (payload.method === "eth_blockNumber" ? 1000 : 600000) });
  if (rpcCache.size > 5000) rpcCache.delete(rpcCache.keys().next().value);
  return { ...body, id: payload.id };
}

async function atomicWrite(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  await fs.rename(temporary, file);
}

async function loadState() {
  try { state = { ...state, ...JSON.parse(await fs.readFile(statePath, "utf8")) }; } catch (error) { if (error.code !== "ENOENT") throw error; }
  state=migratePoolState(state,pools,legacyPool);
}

async function blockedLabels() {
  try {
    const parsed = JSON.parse(await fs.readFile(policyPath, "utf8"));
    if (!Array.isArray(parsed.blockedLabels)) throw new Error("blockedLabels must be an array");
    return parsed.blockedLabels.map(String);
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function fetchPoolLogs(fromBlock, toBlock, poolAddress) {
  const deposits = [], withdrawals = [], ragequits = [];
  for (let from = fromBlock; from <= toBlock; from += env.LOG_CHUNK_SIZE) {
    const end = from + env.LOG_CHUNK_SIZE - 1n > toBlock ? toBlock : from + env.LOG_CHUNK_SIZE - 1n;
    const [depositLogs, withdrawalLogs, ragequitLogs] = await Promise.all([
      logClient.getLogs({ address: poolAddress, event: depositEvent, fromBlock: from, toBlock: end, strict: true }),
      logClient.getLogs({ address: poolAddress, event: withdrawalEvent, fromBlock: from, toBlock: end, strict: true }),
      logClient.getLogs({ address: poolAddress, event: ragequitEvent, fromBlock: from, toBlock: end, strict: true })
    ]);
    deposits.push(...depositLogs);
    withdrawals.push(...withdrawalLogs);
    ragequits.push(...ragequitLogs);
  }
  return { deposits, withdrawals, ragequits };
}

async function pinSnapshot(snapshot) {
  const name = `tapeflow-${env.CHAIN_ID}-asp-${snapshot.root}.json`;
  if(env.IPFS_PROVIDER === "local"){
    const cid=crypto.createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
    await fs.mkdir(path.join(env.DATA_DIR,"snapshots"),{recursive:true});
    await fs.writeFile(path.join(env.DATA_DIR,"snapshots",cid+".json"),JSON.stringify(snapshot));return cid;
  }
  let response;
  if (env.IPFS_PROVIDER === "kubo") {
    const form = new FormData();
    form.append("file", new Blob([`${JSON.stringify(snapshot, null, 2)}\n`], { type: "application/json" }), name);
    const endpoint = new URL(env.IPFS_API_URL);
    endpoint.searchParams.set("pin", "true");
    endpoint.searchParams.set("cid-version", "1");
    endpoint.searchParams.set("quieter", "true");
    response = await fetch(endpoint, { method: "POST", body: form, signal: AbortSignal.timeout(20000) });
  } else {
    response = await fetch(env.IPFS_API_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${env.IPFS_API_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({ pinataContent: snapshot, pinataMetadata: { name } }),
      signal: AbortSignal.timeout(20000)
    });
  }
  if (!response.ok) throw new Error(`ipfs_publish_http_${response.status}`);
  const text = await response.text();
  const body = JSON.parse(text.trim().split("\n").at(-1));
  const cid = String(body.IpfsHash || body.cid || body.Hash || "");
  if (cid.length < 32 || cid.length > 64) throw new Error("ipfs_response_missing_valid_cid");
  return cid;
}

async function publishRoot(root, approved) {
  if (Date.now() < Number(state.rootLeaseUntil || 0)) return false;
  let onchain;
  try { onchain = await publicClient.readContract({ address: env.ENTRYPOINT_ADDRESS, abi: entryAbi, functionName: "latestRoot" }); }
  catch { onchain = 0n; }
  if (onchain === root) {
    state.publishedRoot = root.toString();
    state.publishedLabels = approved.map(item => item.label);
    return true;
  }
  const snapshot = {
    schema: "tapeflow-association-set/v1",
    chainId: env.CHAIN_ID,
    entrypoint: env.ENTRYPOINT_ADDRESS,
    pool: env.POOL_ADDRESS,
    pools:pools.map(p=>({pool:p.pool,asset:p.asset})),
    root: root.toString(),
    sentinel: ASP_SENTINEL.toString(),
    labels: approved.map(item => item.label),
    safeBlock: state.safeBlock,
    generatedAt: new Date().toISOString()
  };
  const cid = await pinSnapshot(snapshot);
  const request={address:env.ENTRYPOINT_ADDRESS,abi:entryAbi,functionName:'updateRoot',args:[root,cid]};
  const guarded=env.CHAIN_ID===56&&env.LOCAL_DEV!=='1';
  const hash = guarded ? (await guardedTransaction({rpcUrl:transactionRpcUrl,address:account.address,chainId:56,transaction:{to:env.ENTRYPOINT_ADDRESS,data:encodeFunctionData(request)},job:'asp-root',send:({nonce,gasLimit,gasPrice})=>walletClient.writeContract({...request,nonce,gas:gasLimit,gasPrice})})).hash : await walletClient.writeContract(request);
  const receipt = await transactionClient.waitForTransactionReceipt({ hash, confirmations: 2, timeout: 120000 });
  if (receipt.status !== "success") throw new Error("root_update_reverted");
  state.publishedRoot = root.toString();
  state.publishedCid = cid;
  state.publishedLabels = approved.map(item => item.label);
  return true;
}

async function sync() {
  return exclusive(async () => {
    try {
      const head = await publicClient.getBlockNumber();
      const safe = head > env.CONFIRMATIONS ? head - env.CONFIRMATIONS : 0n;
      for(const configuredPool of pools){
      const address=configuredPool.pool,deployBlock=BigInt(configuredPool.deploymentBlock);
      if (safe < deployBlock) throw new Error("deployment_block_not_finalized");
      const [scope, entrypoint, asset, dead] = await Promise.all([
        publicClient.readContract({ address, abi: poolAbi, functionName: "SCOPE" }),
        publicClient.readContract({ address, abi: poolAbi, functionName: "ENTRYPOINT" }),
        publicClient.readContract({ address, abi: poolAbi, functionName: "ASSET" }),
        publicClient.readContract({ address, abi: poolAbi, functionName: "dead" })
      ]);
      if (getAddress(entrypoint) !== env.ENTRYPOINT_ADDRESS) throw new Error("pool_entrypoint_mismatch");
      if (getAddress(asset) !== configuredPool.asset) throw new Error("pool_asset_mismatch");
      if (dead) throw new Error("pool_is_dead");
      const mapped = await publicClient.readContract({ address: env.ENTRYPOINT_ADDRESS, abi: entryAbi, functionName: "scopeToPool", args: [scope] });
      if (getAddress(mapped) !== address) throw new Error("scope_pool_mismatch");
      const ps=state.pools[address]||emptyPoolState();
      if(ps.asset&&getAddress(ps.asset)!==configuredPool.asset)throw Error('snapshot_asset_mismatch');
      ps.asset=configuredPool.asset;ps.scope=scope.toString();
      const previousSafe = BigInt(ps.lastScannedBlock || ps.safeBlock || "0");
      const incremental = ps.snapshotVersion === 1 && previousSafe >= deployBlock && previousSafe <= safe;
      let fromBlock = incremental ? previousSafe + 1n : deployBlock;
      // The append-only on-chain tree proves that an unused pool has no historic
      // deposits/withdrawals. Only a finalized zero size permits this bootstrap;
      // a funded pool must replay every event and can never skip its history.
      if(!incremental&&ps.snapshotVersion===0){
        const size=await publicClient.readContract({address,abi:poolAbi,functionName:'currentTreeSize',blockNumber:safe});
        if(size===0n){fromBlock=safe+1n;ps.emptyBootstrapBlock=safe.toString()}
      }
      console.log(`sync scan ${fromBlock}-${safe} (${incremental ? "incremental" : "full"})`);
      const logs = fromBlock <= safe ? await fetchPoolLogs(fromBlock, safe,address) : { deposits: [], withdrawals: [], ragequits: [] };
      console.log(`sync events deposits=${logs.deposits.length} withdrawals=${logs.withdrawals.length} ragequits=${logs.ragequits.length}`);
      const deposits = normalizeDeposits(logs.deposits);
      const withdrawals = logs.withdrawals.map(log => ({
        withdrawn: log.args._value.toString(),
        spentNullifier: log.args._spentNullifier.toString(),
        newCommitment: log.args._newCommitment.toString(),
        blockNumber: log.blockNumber.toString(),
        logIndex: Number(log.logIndex),
        transactionHash: log.transactionHash
      }));
      const ragequits = logs.ragequits.map(log => ({
        ragequitter: log.args._ragequitter,
        commitment: log.args._commitment.toString(),
        label: log.args._label.toString(),
        value: log.args._value.toString(),
        blockNumber: log.blockNumber.toString(),
        logIndex: Number(log.logIndex),
        transactionHash: log.transactionHash
      }));
      if (incremental) {
        ps.deposits.push(...deposits);
        ps.withdrawals.push(...withdrawals);
        ps.ragequits.push(...ragequits);
      } else {
        ps.deposits = deposits;
        ps.withdrawals = withdrawals;
        ps.ragequits = ragequits;
      }
      ps.snapshotVersion = 1;
      const newLeaves = [
        ...logs.deposits.map(log => ({ blockNumber: log.blockNumber, logIndex: Number(log.logIndex), commitment: log.args._commitment.toString() })),
        ...logs.withdrawals.map(log => ({ blockNumber: log.blockNumber, logIndex: Number(log.logIndex), commitment: log.args._newCommitment.toString() }))
      ].sort((a, b) => Number(a.blockNumber - b.blockNumber) || a.logIndex - b.logIndex).map(item => item.commitment);
      ps.stateLeaves = incremental ? [...ps.stateLeaves, ...newLeaves] : newLeaves;
      ps.safeBlock=safe.toString();ps.lastScannedBlock=safe.toString();state.pools[address]=ps;
      }
      state.safeBlock = safe.toString();
      state.lastScannedBlock = safe.toString();
      // Retain legacy snapshot fields for old tooling; state trees stay per-pool.
      const prior=state.pools[env.POOL_ADDRESS];for(const key of ['deposits','withdrawals','ragequits','stateLeaves'])state[key]=prior[key];
      const approved = approvedDeposits(associationDeposits(state,pools), await blockedLabels());
      const aspLeaves = [ASP_SENTINEL, ...approved.map(item => BigInt(item.label))];
      const { tree } = proofFor(aspLeaves, ASP_SENTINEL);
      await publishRoot(tree.root, approved);
      state.lastSyncAt = Date.now();
      state.lastError = "";
      await atomicWrite(statePath, state);
      const published = new Set((state.publishedLabels || []).map(String));
      return { approved: approved.filter(item => published.has(String(item.label))) };
    } catch (error) {
      state.lastError = redactError(error);
      state.lastSyncAt = Date.now();
      await atomicWrite(statePath, state);
      throw error;
    }
  });
}

async function relayerQuote(amount, recipient, selected) {
  const response = await fetch(`${env.RELAYER_URL.replace(/\/$/, "")}/relayer/quote`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chainId: env.CHAIN_ID, amount: amount.toString(), asset: selected.asset, recipient, extraGas: false }),
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`relayer_quote_http_${response.status}`);
  const quote = await response.json();
  if (!quote.feeCommitment?.withdrawalData || !quote.feeCommitment?.signedRelayerCommitment) throw new Error("relayer_quote_missing_commitment");
  const feeBPS = Number(quote.feeBPS);
  if (!Number.isSafeInteger(feeBPS) || feeBPS < 0 || feeBPS > env.MAX_RELAY_FEE_BPS) {
    throw new Error("relayer_quote_above_pool_cap");
  }
  if(selected.withdrawFeeBps!==undefined&&feeBPS!==Number(selected.withdrawFeeBps))throw Error('relayer_fixed_fee_mismatch');
  return quote;
}

const requestSchema = z.object({
  chainId: z.literal(env.CHAIN_ID),
  pool: z.string().transform(value => getAddress(value)),
  scope: z.string(),
  recipient: z.string().transform(value => getAddress(value)),
  amount: z.string(),
  commitment: z.string(),
  label: z.string()
}).strict();
const allowedOrigins = new Set([env.PUBLIC_ORIGIN, ...(env.CANARY_ORIGIN ? [env.CANARY_ORIGIN] : [])]);
const app = express();
app.set("trust proxy", "loopback");
app.disable("x-powered-by");
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    callback(new Error("cors_origin_not_allowed"));
  },
  methods: ["GET", "POST"],
  allowedHeaders: ["content-type"]
}));
app.use(express.json({ limit: "16kb", strict: true }));
app.use(rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false, skip: request => request.path === "/rpc" }));

app.post("/rpc", rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: true, legacyHeaders: false }), async (request, response) => {
  try {
    const payload = validatedRpcPayload(request.body);
    response.set("cache-control", "no-store").json(await forwardRpc(payload));
  } catch (error) {
    response.status(/invalid|not_allowed|too_large/.test(String(error?.message)) ? 400 : 503).json({ jsonrpc: "2.0", id: request.body?.id ?? null, error: { code: -32000, message: redactError(error) } });
  }
});

// Account reconstruction only needs public pool events. Serving the operator's
// finalized snapshot avoids making every browser replay tens of thousands of
// tiny RPC ranges while keeping mnemonics, passwords and note secrets local.
app.get("/events", (request, response) => {
  let selected;try{selected=selectedPool(pools,request.query.pool,legacyPool)}catch{return response.status(422).json({ok:false,error:'pool_mismatch'})}
  const ps=state.pools[selected.pool];
  if (state.lastError || !state.lastSyncAt || state.snapshotVersion !== 2||ps?.snapshotVersion!==1) return response.status(503).json({ ok: false, error: state.lastError || "snapshot_not_ready" });
  response.set("cache-control", "public, max-age=15, stale-while-revalidate=30").json({
    ok: true,
    chainId: env.CHAIN_ID,
    pool: selected.pool,
    asset:selected.asset,
    safeBlock: ps.safeBlock,
    generatedAt: state.lastSyncAt,
    deposits: ps.deposits || [],
    withdrawals: ps.withdrawals || [],
    ragequits: ps.ragequits || []
  });
});

app.get("/health", async (request, response) => {
  try {
    const selected=selectedPool(pools,request.query.pool,legacyPool);
    const [block, relayer, onchainRoot, postman, postmanBalance, relayerBalance] = await Promise.all([
      publicClient.getBlockNumber(),
      fetch(`${env.RELAYER_URL.replace(/\/$/, "")}/${env.CHAIN_ID===56&&env.LOCAL_DEV!=='1'?'health/ready':'ping'}`, { signal: AbortSignal.timeout(5000) }).then(result => result.ok),
      publicClient.readContract({ address: env.ENTRYPOINT_ADDRESS, abi: entryAbi, functionName: "latestRoot" }).catch(() => 0n),
      publicClient.readContract({ address: env.ENTRYPOINT_ADDRESS, abi: entryAbi, functionName: "hasRole", args: [POSTMAN_ROLE, account.address] }),
      publicClient.getBalance({ address: account.address }),
      publicClient.getBalance({ address: env.RELAYER_ADDRESS })
    ]);
    const fresh = Date.now() - state.lastSyncAt < env.POLL_INTERVAL_MS * 3;
    const rootPublished = state.publishedRoot !== "0" && onchainRoot.toString() === state.publishedRoot;
    const serviceWalletsFunded = postmanBalance >= env.MIN_SERVICE_BALANCE_WEI && relayerBalance >= env.MIN_SERVICE_BALANCE_WEI;
    const ok = fresh && rootPublished && relayer && postman && serviceWalletsFunded && !state.lastError&&pools.every(p=>state.pools[p.pool]?.snapshotVersion===1);
    response.status(ok ? 200 : 503).json({
      ok,
      chainId: env.CHAIN_ID,
      entrypoint: env.ENTRYPOINT_ADDRESS,
      pool: selected.pool,
      poolAsset: selected.asset,
      pools:pools.map(p=>({...p,scope:state.pools[p.pool]?.scope,safeBlock:state.pools[p.pool]?.safeBlock})),
      block: block.toString(),
      safeBlock: state.safeBlock,
      rootPublished,
      relayer,
      postman,
      serviceWalletsFunded,
      postmanBalance: postmanBalance.toString(),
      relayerBalance: relayerBalance.toString(),
      minimumServiceBalance: env.MIN_SERVICE_BALANCE_WEI.toString(),
      lastSyncAt: state.lastSyncAt,
      error: state.lastError || undefined
    });
  } catch (error) { response.status(503).json({ ok: false, chainId: env.CHAIN_ID, error: redactError(error) }); }
});

app.post("/withdrawal-input", rateLimit({ windowMs: 60_000, limit: 10 }), async (request, response) => {
  try {
    const input = requestSchema.parse(request.body);
    const selected=selectedPool(pools,input.pool,legacyPool);
    const amount = assertDecimal(input.amount, "amount");
    if(amount<=0n)throw Error('amount_must_be_positive');
    const commitment = assertDecimal(input.commitment, "commitment");
    const label = assertDecimal(input.label, "label");
    await sync();
    if (input.scope !== state.pools[selected.pool]?.scope) throw new Error("scope_mismatch");
    // Acquire the root lease through the same serialization queue used by the
    // poller, then work only from immutable copies. A poll may refresh logs
    // during proof generation, but it cannot publish a different ASP root
    // until this request's lease expires.
    const snapshot = await exclusive(async () => {
      const ps=state.pools[selected.pool];
      // A failed/unfinalized withdrawal request must NOT renew a root lease:
      // doing that would prevent the new deposit's ASP root from ever publishing.
      const published = new Set((state.publishedLabels || []).map(String));
      // Partial withdrawals create a new state leaf but retain the original
      // deposit label. Membership of that label must remain provable for the
      // new leaf; the ZK circuit enforces their private binding.
      const candidate=ps.deposits.find(item=>BigInt(item.label)===label);
      if(!candidate)throw new Error("deposit_not_found");
      if(!ps.stateLeaves.some(value=>BigInt(value)===commitment))throw new Error("commitment_not_found");
      if(!published.has(candidate.label))throw new Error("association_root_pending");
      // Share an existing lease instead of extending it on every request.
      // New deposits can therefore be approved after a bounded lease window.
      if(Date.now() >= Number(state.rootLeaseUntil||0))state.rootLeaseUntil=Date.now()+env.ROOT_LEASE_MS;
      await atomicWrite(statePath, state);
      return {
        deposits: ps.deposits.map(item => ({ ...item })),
        stateLeaves: [...ps.stateLeaves],
        approved: associationDeposits(state,pools).filter(item => published.has(String(item.label))).map(item => ({ ...item })),
        publishedRoot: state.publishedRoot,
        leaseExpiresAt: state.rootLeaseUntil
      };
    });
    const deposit = snapshot.deposits.find(item => BigInt(item.label) === label);
    if (!deposit) throw new Error("deposit_not_found");
    if (!snapshot.approved.some(item => item.label === deposit.label)) throw new Error("association_policy_denied");
    const stateProof = proofFor(snapshot.stateLeaves.map(value => BigInt(value)), commitment);
    const aspProof = proofFor([ASP_SENTINEL, ...snapshot.approved.map(item => BigInt(item.label))], label);
    if (aspProof.tree.root.toString() !== snapshot.publishedRoot) throw new Error("association_root_not_published");
    const quote = await relayerQuote(amount, input.recipient,selected);
    response.set("cache-control", "no-store").json({
      withdrawal: { processooor: env.ENTRYPOINT_ADDRESS, data: quote.feeCommitment.withdrawalData },
      feeCommitment: quote.feeCommitment,
      relayFeeBPS: String(quote.feeBPS),
      baseFeeBPS: String(quote.baseFeeBPS),
      gasPrice: String(quote.gasPrice),
      stateMerkleProof: stateProof.proof,
      aspMerkleProof: aspProof.proof,
      stateRoot: stateProof.tree.root.toString(),
      stateTreeDepth: String(stateProof.tree.depth),
      aspRoot: aspProof.tree.root.toString(),
      aspTreeDepth: String(aspProof.tree.depth),
      leaseExpiresAt: snapshot.leaseExpiresAt
    });
  } catch (error) {
    const status = error?.name === "ZodError" ? 400 : /not_found|denied|mismatch|decimal/.test(String(error?.message)) ? 422 : 503;
    response.status(status).json({ ok: false, error: redactError(error), requestId: crypto.randomUUID() });
  }
});

app.use((_request, response) => response.status(404).json({ ok: false, error: "not_found" }));

await loadState();
if(await publicClient.getChainId() !== env.CHAIN_ID)throw new Error("RPC chain does not match CHAIN_ID");
if(await logClient.getChainId()!==env.CHAIN_ID)throw Error('Log RPC chain does not match CHAIN_ID');
app.listen(env.PORT, env.BIND_ADDRESS, () => console.log(`TapeFlow privacy operator listening on :${env.PORT}`));
sync().catch(error => console.error("initial sync failed", redactError(error)));
setInterval(() => sync().catch(error => console.error("sync failed", redactError(error))), env.POLL_INTERVAL_MS).unref();
