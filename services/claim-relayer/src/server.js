import "dotenv/config";
import crypto from "node:crypto";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { createRemoteJWKSet, jwtVerify } from "jose";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  getAddress,
  http,
  isAddress,
  keccak256,
  parseAbi,
  verifyTypedData
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { createKernel, XLAYER_MAINNET } from "../../../vendor/TapeKit/kernel/src/index.js";
import { createPricePublisher } from "./price-publisher.js";
import { withSharedTransactionLock } from "./transaction-lock.js";
import { createClaimDelivery } from "./claim-delivery.js";
import { directedClaimPolicy } from "./directed-claim.js";

const ZERO = "0x0000000000000000000000000000000000000000";
const production = process.env.NODE_ENV === "production";
const walletlessClaimsEnabled = process.env.CLAIMS_ENABLED === "true";
const walletClaimsEnabled = process.env.WALLET_CLAIMS_ENABLED === "true";
const autoRefundsEnabled = process.env.AUTO_REFUNDS_ENABLED === "true";
const packetHubVersion = process.env.PACKET_HUB_VERSION || "4";
if (!["4", "5", "6"].includes(packetHubVersion)) throw new Error("PACKET_HUB_VERSION must be 4, 5 or 6");
const voucherOnlyClaims = ["5", "6"].includes(packetHubVersion);
const anyClaimsEnabled = walletlessClaimsEnabled || walletClaimsEnabled;
const required = [
  "RPC_URL",
  "CHAIN_ID",
  "PACKET_HUB_ADDRESS",
  "RELAYER_PRIVATE_KEY"
];
if (anyClaimsEnabled) required.push("CLAIM_AUTHORIZER_PRIVATE_KEY", "IDENTITY_PEPPER");
if (walletlessClaimsEnabled) required.push("OIDC_ISSUER", "OIDC_AUDIENCE", "OIDC_JWKS_URL");

for (const name of required) {
  if (!process.env[name]) throw new Error(`Missing required environment variable: ${name}`);
}

const privateKeyPattern = /^0x[0-9a-fA-F]{64}$/;
if (!privateKeyPattern.test(process.env.RELAYER_PRIVATE_KEY)) throw new Error("RELAYER_PRIVATE_KEY must be a 32-byte hex private key");
if (anyClaimsEnabled && !privateKeyPattern.test(process.env.CLAIM_AUTHORIZER_PRIVATE_KEY)) throw new Error("CLAIM_AUTHORIZER_PRIVATE_KEY must be a 32-byte hex private key");
if (anyClaimsEnabled && Buffer.byteLength(process.env.IDENTITY_PEPPER, "utf8") < 32) throw new Error("IDENTITY_PEPPER must be at least 32 bytes");
if (!isAddress(process.env.PACKET_HUB_ADDRESS) || process.env.PACKET_HUB_ADDRESS.toLowerCase() === ZERO) throw new Error("PACKET_HUB_ADDRESS is invalid");

const chainId = Number(process.env.CHAIN_ID);
if (!Number.isSafeInteger(chainId) || chainId <= 0) throw new Error("CHAIN_ID must be a positive integer");

const relayerAccount = privateKeyToAccount(process.env.RELAYER_PRIVATE_KEY);
const authorizerAccount = anyClaimsEnabled ? privateKeyToAccount(process.env.CLAIM_AUTHORIZER_PRIVATE_KEY) : null;
if (production && anyClaimsEnabled && relayerAccount.address.toLowerCase() === authorizerAccount.address.toLowerCase()) {
  throw new Error("Production requires separate relayer and claim-authorizer accounts");
}
if (production && !process.env.EXPECTED_RELAYER_ADDRESS) {
  throw new Error("EXPECTED_RELAYER_ADDRESS is required in production");
}
if (process.env.EXPECTED_RELAYER_ADDRESS) {
  if (!isAddress(process.env.EXPECTED_RELAYER_ADDRESS)) throw new Error("EXPECTED_RELAYER_ADDRESS is invalid");
  if (getAddress(process.env.EXPECTED_RELAYER_ADDRESS) !== relayerAccount.address) {
    throw new Error("RELAYER_PRIVATE_KEY does not match EXPECTED_RELAYER_ADDRESS");
  }
}
if (production && anyClaimsEnabled && !process.env.EXPECTED_CLAIM_AUTHORIZER_ADDRESS) {
  throw new Error("EXPECTED_CLAIM_AUTHORIZER_ADDRESS is required when claims are enabled in production");
}
if (anyClaimsEnabled && process.env.EXPECTED_CLAIM_AUTHORIZER_ADDRESS) {
  if (!isAddress(process.env.EXPECTED_CLAIM_AUTHORIZER_ADDRESS)) throw new Error("EXPECTED_CLAIM_AUTHORIZER_ADDRESS is invalid");
  if (getAddress(process.env.EXPECTED_CLAIM_AUTHORIZER_ADDRESS) !== authorizerAccount.address) {
    throw new Error("CLAIM_AUTHORIZER_PRIVATE_KEY does not match EXPECTED_CLAIM_AUTHORIZER_ADDRESS");
  }
}

const issuerUrl = walletlessClaimsEnabled ? new URL(process.env.OIDC_ISSUER) : null;
const jwksUrl = walletlessClaimsEnabled ? new URL(process.env.OIDC_JWKS_URL) : null;
if (production && walletlessClaimsEnabled && (issuerUrl.protocol !== "https:" || jwksUrl.protocol !== "https:")) {
  throw new Error("Production OIDC issuer and JWKS URLs must use HTTPS");
}

const allowedOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((value) => value.trim().replace(/\/$/, ""))
  .filter(Boolean);
if (allowedOrigins.includes("*")) throw new Error("Wildcard CORS origins are not allowed");
if (production && allowedOrigins.length === 0) throw new Error("ALLOWED_ORIGINS is required in production");
for (const origin of allowedOrigins) {
  const parsed = new URL(origin);
  if (parsed.origin !== origin) throw new Error(`ALLOWED_ORIGINS entries must be origins without a path: ${origin}`);
  if (production && parsed.protocol !== "https:") throw new Error(`Production CORS origins must use HTTPS: ${origin}`);
}

const oidcAlgorithms = (process.env.OIDC_ALGORITHMS || "RS256,ES256")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);
const voucherTtlSeconds = boundedInteger(process.env.VOUCHER_TTL_SECONDS || "180", 60, 600, "VOUCHER_TTL_SECONDS");
const minRelayerBalance = BigInt(process.env.MIN_RELAYER_BALANCE_WEI || "0");
const selfPaidVoucherClaims = process.env.SELF_PAID_VOUCHER_CLAIMS_ENABLED === "true";
const claimTransactionStateFile = process.env.CLAIM_TRANSACTION_STATE_FILE || "";
if (selfPaidVoucherClaims && (!claimTransactionStateFile || !sharedStatePath(claimTransactionStateFile))) throw new Error("Self-paid fallback requires an absolute persistent CLAIM_TRANSACTION_STATE_FILE");
function sharedStatePath(value) { return value.startsWith("/") || /^[A-Za-z]:[\\/]/.test(value); }
const enableTapeOutResolution = process.env.ENABLE_TAPEOUT_RESOLUTION !== "false" && chainId === 196;
const autoRefundIntervalSeconds = boundedInteger(process.env.AUTO_REFUND_INTERVAL_SECONDS || "60", 15, 3600, "AUTO_REFUND_INTERVAL_SECONDS");
const autoRefundScanBatch = boundedInteger(process.env.AUTO_REFUND_SCAN_BATCH || "100", 1, 500, "AUTO_REFUND_SCAN_BATCH");
const sharedTransactionLockFile = process.env.SHARED_TRANSACTION_LOCK_FILE || "";
if (sharedTransactionLockFile && !sharedTransactionLockFile.startsWith("/")) throw new Error("SHARED_TRANSACTION_LOCK_FILE must be absolute");
if (production && selfPaidVoucherClaims && !sharedTransactionLockFile) throw new Error("Production fallback requires SHARED_TRANSACTION_LOCK_FILE");

const chain = defineChain({
  id: chainId,
  name: chainId === 196 ? "X Layer" : chainId === 1952 ? "X Layer Testnet" : chainId === 56 ? "BNB Smart Chain" : `Chain ${chainId}`,
  nativeCurrency: chainId === 56
    ? { name: "BNB", symbol: "BNB", decimals: 18 }
    : { name: "OKB", symbol: "OKB", decimals: 18 },
  rpcUrls: { default: { http: [process.env.RPC_URL] } }
});
const transport = http(process.env.RPC_URL, { timeout: 20_000, retryCount: 2 });
const publicClient = createPublicClient({ chain, transport });
const walletClient = createWalletClient({ account: relayerAccount, chain, transport });
const packetHub = getAddress(process.env.PACKET_HUB_ADDRESS);
const jwks = walletlessClaimsEnabled ? createRemoteJWKSet(jwksUrl, { timeoutDuration: 5_000, cooldownDuration: 30_000 }) : null;
const tapeKit = enableTapeOutResolution ? createKernel({ networks: [XLAYER_MAINNET], locale: "zh" }) : null;

const abi = parseAbi([
  "function packets(uint256) view returns(address creator,address token,address directedTo,uint128 remaining,uint96 amountPerClaim,uint64 deadline,uint64 createdBlock,uint32 maxClaims,uint32 claimCount,uint8 kind,bytes32 secretHash,bytes32 randomSeed,bytes32 passwordSalt,bytes32 metadataHash)",
  "function nextPacketId() view returns(uint256)",
  "function CLAIM_AUTHORIZER() view returns(address)",
  "function CLAIM_POLICY_VERSION() view returns(uint256)",
  "function MULTI_DIRECTED_VERSION() view returns(uint256)",
  "function MAX_DIRECTED_RECIPIENTS() view returns(uint256)",
  "function directedRecipientAllowed(uint256 packetId,address recipient) view returns(bool)",
  "function claimedAddress(uint256,address) view returns(bool)",
  "function claimedIdentity(uint256,bytes32) view returns(bool)",
  "function activateLucky(uint256 packetId,bytes32 secret)",
  "function claimEqualTo((uint256 packetId,address recipient,bytes32 identityNullifier,uint256 voucherNonce,uint64 validUntil),bytes signature)",
  "function claimDirected(uint256 packetId)",
  "function claimDirectedTo((uint256 packetId,address recipient,bytes32 identityNullifier,uint256 voucherNonce,uint64 validUntil),bytes signature)",
  "function claimDirectedManyTo((uint256 packetId,address recipient,bytes32 identityNullifier,uint256 voucherNonce,uint64 validUntil),bytes signature)",
  "function claimLuckyTo((uint256 packetId,address recipient,bytes32 identityNullifier,uint256 voucherNonce,uint64 validUntil),bytes signature)",
  "function claimPasswordTo((uint256 packetId,address recipient,bytes32 identityNullifier,uint256 voucherNonce,uint64 validUntil),bytes32 passwordDigest,bytes signature)",
  "function refundExpiredPacket(uint256 packetId)"
]);
const claimDelivery = createClaimDelivery({ publicClient, walletClient, account: relayerAccount,
  abi, packetHub, chainId, minimumBalance: minRelayerBalance,
  stateFile: claimTransactionStateFile, selfPaidEnabled: selfPaidVoucherClaims });

const domain = {
  name: "TapeFlow Packet Hub",
  version: "2",
  chainId,
  verifyingContract: packetHub
};
const types = {
  ClaimVoucher: [
    { name: "packetId", type: "uint256" },
    { name: "recipient", type: "address" },
    { name: "identityNullifier", type: "bytes32" },
    { name: "voucherNonce", type: "uint256" },
    { name: "validUntil", type: "uint64" }
  ]
};
const walletClaimDomain = {
  name: "TapeFlow Gasless Claim",
  version: "1",
  chainId,
  verifyingContract: packetHub
};
const walletClaimTypes = {
  WalletClaim: [
    { name: "packetId", type: "uint256" },
    { name: "recipient", type: "address" },
    { name: "nonce", type: "bytes32" },
    { name: "validUntil", type: "uint64" }
  ]
};
const walletChallengeTtlSeconds = boundedInteger(
  process.env.WALLET_CHALLENGE_TTL_SECONDS || "180",
  60,
  600,
  "WALLET_CHALLENGE_TTL_SECONDS"
);

function boundedInteger(raw, min, max, name) {
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`${name} must be an integer from ${min} to ${max}`);
  return value;
}

function requestId(req) {
  const supplied = String(req.headers["x-request-id"] || "");
  return /^[A-Za-z0-9._:-]{8,80}$/.test(supplied) ? supplied : crypto.randomUUID();
}

function fail(res, status, error, id, extra = {}) {
  return res.status(status).json({ error, requestId: id, ...extra });
}

async function authenticate(req, res, next) {
  const id = req.requestId;
  if (!walletlessClaimsEnabled) return fail(res, 503, "walletless_claims_disabled", id);
  try {
    const match = /^Bearer\s+([^\s]+)$/i.exec(req.headers.authorization || "");
    if (!match) return fail(res, 401, "login_required", id);
    const { payload } = await jwtVerify(match[1], jwks, {
      issuer: process.env.OIDC_ISSUER,
      audience: process.env.OIDC_AUDIENCE,
      algorithms: oidcAlgorithms,
      clockTolerance: 5
    });
    if (!payload.sub || !payload.iss) return fail(res, 401, "invalid_login_subject", id);
    req.login = { issuer: String(payload.iss), subject: String(payload.sub) };
    req.identityKey = hmacHex(`rate\n${req.login.issuer}\n${req.login.subject}`);
    return next();
  } catch {
    return fail(res, 401, "invalid_login", id);
  }
}

function hmacHex(value) {
  return `0x${crypto.createHmac("sha256", process.env.IDENTITY_PEPPER).update(value, "utf8").digest("hex")}`;
}

function identityNullifier(login, packetId) {
  // Packet-specific and pseudonymous. Keep IDENTITY_PEPPER stable and backed up:
  // rotating it changes the nullifier and weakens login-level duplicate protection.
  return hmacHex(`claim\n${login.issuer}\n${login.subject}\n${packetId}`);
}

function walletIdentityNullifier(address, packetId) {
  return hmacHex(`wallet-claim\n${address.toLowerCase()}\n${packetId}`);
}

function parsePacketId(raw) {
  const value = String(raw ?? "");
  if (!/^[1-9][0-9]{0,77}$/.test(value)) throw apiError(400, "invalid_packet_id");
  return BigInt(value);
}

function parseBytes32(raw, errorCode = "invalid_secret") {
  const value = String(raw ?? "");
  if (!/^0x[0-9a-fA-F]{64}$/.test(value)) throw apiError(400, errorCode);
  return value;
}

function apiError(status, code) {
  const error = new Error(code);
  error.status = status;
  error.code = code;
  return error;
}

function randomVoucherNonce() {
  return BigInt(`0x${crypto.randomBytes(32).toString("hex")}`);
}

function jsonSafe(value) {
  return JSON.parse(JSON.stringify(value, (_, item) => typeof item === "bigint" ? item.toString() : item));
}

async function resolveRecipient(raw) {
  const input = String(raw ?? "").trim();
  if (!input || input.length > 128) throw apiError(400, "invalid_recipient");
  if (isAddress(input)) return { address: getAddress(input), source: "address" };
  if (!tapeKit) throw apiError(400, "tapeout_resolution_unavailable");

  let resolution;
  try {
    resolution = await tapeKit.resolve(input, { chainId: 196, fresh: true });
  } catch {
    throw apiError(400, "tapeout_name_unresolved");
  }
  if (Number(resolution.chainId) !== 196 || !resolution.container || !isAddress(resolution.container)) {
    throw apiError(400, "tapeout_name_wrong_network");
  }
  // A deterministic-but-unopened address may not contain deployed container code.
  // Refuse it so a user cannot accidentally send a packet to an unusable destination.
  if (!resolution.opened || !["ok", "unpaid"].includes(resolution.status)) {
    throw apiError(400, "tapeout_container_not_opened");
  }
  return {
    address: getAddress(resolution.container),
    source: "tapeout",
    canonicalName: resolution.name
  };
}

const app = express();
app.disable("x-powered-by");
if (process.env.TRUST_PROXY) app.set("trust proxy", boundedInteger(process.env.TRUST_PROXY, 1, 2, "TRUST_PROXY"));
app.use(helmet({ crossOriginResourcePolicy: { policy: "same-site" } }));
app.use(express.json({ limit: "16kb", strict: true }));
app.use((req, res, next) => {
  req.requestId = requestId(req);
  res.setHeader("x-request-id", req.requestId);
  res.setHeader("cache-control", "no-store");
  next();
});
app.use(cors({
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["authorization", "content-type", "x-request-id"],
  maxAge: 600,
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    const normalized = origin.replace(/\/$/, "");
    if (allowedOrigins.includes(normalized)) return callback(null, true);
    const error = new Error("origin_not_allowed");
    error.code = "origin_not_allowed";
    return callback(error);
  }
}));

const apiLimiter = rateLimit({
  windowMs: 60_000,
  limit: boundedInteger(process.env.API_RATE_LIMIT_PER_MINUTE || "30", 1, 10_000, "API_RATE_LIMIT_PER_MINUTE"),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: (req, res) => fail(res, 429, "rate_limited", req.requestId)
});
const identityLimiter = rateLimit({
  windowMs: 60_000,
  limit: boundedInteger(process.env.CLAIM_RATE_LIMIT_PER_MINUTE || "5", 1, 1_000, "CLAIM_RATE_LIMIT_PER_MINUTE"),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) => req.identityKey,
  handler: (req, res) => fail(res, 429, "claim_rate_limited", req.requestId)
});
const walletClaimLimiter = rateLimit({
  windowMs: 60_000,
  limit: boundedInteger(process.env.WALLET_CLAIM_RATE_LIMIT_PER_MINUTE || "5", 1, 100, "WALLET_CLAIM_RATE_LIMIT_PER_MINUTE"),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: (req, res) => fail(res, 429, "wallet_claim_rate_limited", req.requestId)
});
app.use("/v1", apiLimiter);

app.get("/health/live", (_req, res) => res.json({ live: true }));

async function readiness() {
  const [rpcChainId, blockNumber, balance, code] = await Promise.all([
    publicClient.getChainId(),
    publicClient.getBlockNumber(),
    publicClient.getBalance({ address: relayerAccount.address }),
    publicClient.getBytecode({ address: packetHub })
  ]);
  const checks = {
    rpcChain: rpcChainId === chainId,
    packetHubCode: Boolean(code && code !== "0x"),
    relayerBalance: balance >= minRelayerBalance
  };
  if (anyClaimsEnabled) {
    const onchainAuthorizer = await publicClient.readContract({ address: packetHub, abi, functionName: "CLAIM_AUTHORIZER" });
    checks.claimAuthorizer = onchainAuthorizer.toLowerCase() === authorizerAccount.address.toLowerCase();
  }
  if (voucherOnlyClaims) {
    const policyVersion = await publicClient.readContract({ address: packetHub, abi, functionName: "CLAIM_POLICY_VERSION" });
    checks.voucherOnlyContract = policyVersion === 5n;
  }
  if (packetHubVersion === "6") {
    const [version, maximum] = await Promise.all([
      publicClient.readContract({address:packetHub,abi,functionName:"MULTI_DIRECTED_VERSION"}),
      publicClient.readContract({address:packetHub,abi,functionName:"MAX_DIRECTED_RECIPIENTS"})
    ]);
    checks.multiDirectedContract = version === 1n && maximum === 100n;
  }
  if (pricePublisher.enabled) {
    const priceChecks = await pricePublisher.readiness();
    checks.priceOracleCode = priceChecks.oracleCode;
    checks.priceSignerAuthorized = priceChecks.signerAuthorized;
    checks.priceFresh = priceChecks.fresh;
  }
  const voucherReady = checks.rpcChain && checks.packetHubCode && checks.claimAuthorizer === true
    && (!voucherOnlyClaims || checks.voucherOnlyContract === true)
    && (packetHubVersion !== "6" || checks.multiDirectedContract === true);
  return { ready: Object.values(checks).every(Boolean), voucherReady, selfPaidVoucherClaims,
    checks, chainId, packetHub, blockNumber: blockNumber.toString() };
}

app.get(["/health", "/health/ready"], async (req, res) => {
  try {
    const state = await readiness();
    return res.status(state.ready ? 200 : 503).json({ ...state, requestId: req.requestId });
  } catch {
    return res.status(503).json({ ready: false, chainId, requestId: req.requestId });
  }
});

app.get("/v1/capabilities", (_req, res) => res.json({
  chainId,
  packetHub,
  packetHubVersion: Number(packetHubVersion),
  voucherOnlyClaims,
  multiDirectedPackets: packetHubVersion === "6",
  maxDirectedRecipients: packetHubVersion === "6" ? 100 : 1,
  automaticLuckyActivation: true,
  automaticExpiryRefunds: autoRefundsEnabled,
  walletSignatureClaims: walletClaimsEnabled,
  selfPaidVoucherClaims,
  walletlessClaims: walletlessClaimsEnabled,
  passwordPacketLookup: true,
  pricePublisher: pricePublisher.enabled,
  priceOracle: pricePublisher.oracleAddress,
  priceSigner: pricePublisher.signerAddress,
  walletAddress: true,
  tapeOutName: enableTapeOutResolution,
  walletConnectionRequired: !walletlessClaimsEnabled
}));

app.get("/v1/oracle/status", (_req, res) => res.json(pricePublisher.status()));

// One relayer account must submit transactions sequentially. This avoids nonce races and
// ensures two concurrent requests for the same identity cannot both pass simulation.
let submissionTail = Promise.resolve();
function serializedSubmission(task) {
  const lockedTask = () => withSharedTransactionLock(sharedTransactionLockFile, async () => {
    await claimDelivery.assertNoPending();
    return task();
  });
  const result = submissionTail.then(lockedTask, lockedTask);
  submissionTail = result.catch(() => undefined);
  return result;
}

const pricePublisher = createPricePublisher({
  publicClient,
  walletClient,
  relayerAccount,
  serializedSubmission
});

let refundScanCursor = 1n;
let refundSweepRunning = false;
let refundTimer;
async function submitExpiredRefund(packetId) {
  const { request } = await publicClient.simulateContract({
    account: relayerAccount,
    address: packetHub,
    abi,
    functionName: "refundExpiredPacket",
    args: [packetId]
  });
  const hash = await walletClient.writeContract(request);
  const receipt = await publicClient.waitForTransactionReceipt({ hash, confirmations: 1, timeout: 90_000 });
  if (receipt.status !== "success") throw new Error("refund_transaction_reverted");
  console.log(JSON.stringify({ level: "info", event: "packet_auto_refunded", packetId: packetId.toString(), hash }));
}

async function runExpiredRefundSweep() {
  if (!autoRefundsEnabled || refundSweepRunning) return;
  refundSweepRunning = true;
  try {
    const [nextPacketId, latestBlock] = await Promise.all([
      publicClient.readContract({ address: packetHub, abi, functionName: "nextPacketId" }),
      publicClient.getBlock({ blockTag: "latest" })
    ]);
    if (nextPacketId <= 1n) return;
    if (refundScanCursor >= nextPacketId) refundScanCursor = 1n;
    const end = refundScanCursor + BigInt(autoRefundScanBatch) < nextPacketId
      ? refundScanCursor + BigInt(autoRefundScanBatch)
      : nextPacketId;
    const ids = [];
    for (let packetId = refundScanCursor; packetId < end; packetId++) ids.push(packetId);
    const packets = await Promise.all(ids.map((packetId) => publicClient.readContract({ address: packetHub, abi, functionName: "packets", args: [packetId] })));
    for (let index = 0; index < packets.length; index++) {
      const packet = packets[index];
      if (!packet[0] || packet[0].toLowerCase() === ZERO || packet[3] === 0n || BigInt(packet[5]) >= latestBlock.timestamp) continue;
      try {
        await serializedSubmission(() => submitExpiredRefund(ids[index]));
      } catch (error) {
        console.error(JSON.stringify({ level: "warn", event: "packet_auto_refund_skipped", packetId: ids[index].toString(), name: error?.name || "Error" }));
      }
    }
    refundScanCursor = end >= nextPacketId ? 1n : end;
  } catch (error) {
    console.error(JSON.stringify({ level: "error", event: "packet_auto_refund_sweep_failed", name: error?.name || "Error" }));
  } finally {
    refundSweepRunning = false;
  }
}

const recentSuccess = new Map();
const walletChallenges = new Map();
const passwordPackets = new Map();
let lastIndexedPacketId = 0n;
let passwordIndexRefresh = null;
function pruneSuccesses() {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  for (const [key, value] of recentSuccess) if (value.savedAt < cutoff) recentSuccess.delete(key);
}

function pruneWalletChallenges() {
  const now = Math.floor(Date.now() / 1000);
  for (const [nonce, challenge] of walletChallenges) {
    if (challenge.validUntil < now) walletChallenges.delete(nonce);
  }
  while (walletChallenges.size > 10_000) {
    walletChallenges.delete(walletChallenges.keys().next().value);
  }
}

async function refreshPasswordPacketIndex() {
  if (passwordIndexRefresh) return passwordIndexRefresh;
  passwordIndexRefresh = (async () => {
    const nextPacketId = await publicClient.readContract({ address: packetHub, abi, functionName: "nextPacketId" });
    const newestPacketId = BigInt(nextPacketId) - 1n;
    while (lastIndexedPacketId < newestPacketId) {
      const first = lastIndexedPacketId + 1n;
      const last = first + 24n < newestPacketId ? first + 24n : newestPacketId;
      const ids = [];
      for (let packetId = first; packetId <= last; packetId++) ids.push(packetId);
      const packets = await Promise.all(ids.map((packetId) => publicClient.readContract({
        address: packetHub,
        abi,
        functionName: "packets",
        args: [packetId]
      })));
      packets.forEach((packet, index) => {
        if (Number(packet[9]) !== 3) return;
        passwordPackets.set(ids[index].toString(), {
          packetId: ids[index],
          secretHash: String(packet[10]).toLowerCase(),
          passwordSalt: String(packet[12])
        });
      });
      lastIndexedPacketId = last;
    }
  })().finally(() => {
    passwordIndexRefresh = null;
  });
  return passwordIndexRefresh;
}

async function locateActivePasswordPacket(passwordDigest) {
  const digest = parseBytes32(passwordDigest, "password_digest_required").toLowerCase();
  await refreshPasswordPacketIndex();
  const now = Math.floor(Date.now() / 1000);
  const matches = [];
  for (const entry of passwordPackets.values()) {
    const commitment = keccak256(`${digest}${entry.passwordSalt.slice(2)}`).toLowerCase();
    if (commitment !== entry.secretHash) continue;
    const packet = await publicClient.readContract({ address: packetHub, abi, functionName: "packets", args: [entry.packetId] });
    const active = Number(packet[9]) === 3
      && Number(packet[5]) >= now
      && Number(packet[8]) < Number(packet[7])
      && packet[3] > 0n;
    if (active) matches.push(entry.packetId);
  }
  if (matches.length === 0) throw apiError(404, "password_packet_not_found");
  if (matches.length > 1) throw apiError(409, "password_packet_ambiguous");
  return matches[0];
}

app.post("/v1/packet/lookup-password", async (req, res) => {
  const id = req.requestId;
  try {
    const packetId = await locateActivePasswordPacket(req.body?.passwordDigest);
    return res.json(jsonSafe({ success: true, packetId, requestId: id }));
  } catch (error) {
    const status = Number(error?.status) || 400;
    const code = error?.code || "password_lookup_failed";
    if (!error?.code) console.error(JSON.stringify({ level: "error", event: "password_lookup_failed", requestId: id, name: error?.name || "Error" }));
    return fail(res, status, code, id);
  }
});

async function submitLuckyActivation({ packetId, secret }) {
  let packet = await publicClient.readContract({ address: packetHub, abi, functionName: "packets", args: [packetId] });
  if (!packet[0] || packet[0].toLowerCase() === ZERO) throw apiError(404, "packet_not_found");
  if (Number(packet[9]) !== 2) throw apiError(409, "packet_not_lucky");
  if (packet[11] !== `0x${"0".repeat(64)}`) return { success: true, activated: true, replayed: true, packetId };
  if (keccak256(secret).toLowerCase() !== String(packet[10]).toLowerCase()) throw apiError(400, "invalid_activation_secret");

  const entropyBlock = BigInt(packet[6]) + 1n;
  for (let attempt = 0; attempt < 60; attempt++) {
    const blockNumber = await publicClient.getBlockNumber();
    if (blockNumber > entropyBlock) break;
    await new Promise((resolve) => setTimeout(resolve, 1_500));
  }
  const blockNumber = await publicClient.getBlockNumber();
  if (blockNumber <= entropyBlock) throw apiError(503, "activation_block_pending");
  if (blockNumber > entropyBlock + 256n) throw apiError(409, "activation_window_closed");

  packet = await publicClient.readContract({ address: packetHub, abi, functionName: "packets", args: [packetId] });
  if (packet[11] !== `0x${"0".repeat(64)}`) return { success: true, activated: true, replayed: true, packetId };
  const { request } = await publicClient.simulateContract({
    account: relayerAccount,
    address: packetHub,
    abi,
    functionName: "activateLucky",
    args: [packetId, secret]
  });
  const hash = await walletClient.writeContract(request);
  const receipt = await publicClient.waitForTransactionReceipt({ hash, confirmations: 1, timeout: 90_000 });
  if (receipt.status !== "success") throw apiError(502, "activation_transaction_reverted");
  return { success: true, activated: true, hash, packetId };
}

app.post("/v1/packet/activate", async (req, res) => {
  const id = req.requestId;
  try {
    const packetId = parsePacketId(req.body?.packetId);
    const secret = parseBytes32(req.body?.secret, "invalid_activation_secret");
    const response = await serializedSubmission(() => submitLuckyActivation({ packetId, secret }));
    console.log(JSON.stringify({
      level: "info",
      event: "lucky_packet_activated",
      requestId: id,
      packetId: packetId.toString(),
      transactionHash: response.hash || null,
      replayed: Boolean(response.replayed)
    }));
    return res.json({ ...jsonSafe(response), requestId: id });
  } catch (error) {
    const status = Number(error?.status) || 400;
    const code = error?.code || "activation_failed";
    if (!error?.code) console.error(JSON.stringify({ level: "error", event: "activation_failed", requestId: id, name: error?.name || "Error" }));
    return fail(res, status, code, id);
  }
});

app.post("/v1/packet/wallet-challenge", walletClaimLimiter, async (req, res) => {
  const id = req.requestId;
  if (!walletClaimsEnabled) return fail(res, 503, "wallet_claims_disabled", id);
  try {
    const packetId = parsePacketId(req.body?.packetId);
    const rawRecipient = String(req.body?.recipient || "");
    if (!isAddress(rawRecipient)) throw apiError(400, "invalid_recipient");
    const recipient = getAddress(rawRecipient);
    const nonce = `0x${crypto.randomBytes(32).toString("hex")}`;
    const validUntil = Math.floor(Date.now() / 1000) + walletChallengeTtlSeconds;
    pruneWalletChallenges();
    walletChallenges.set(nonce.toLowerCase(), { packetId, recipient, validUntil });
    return res.json(jsonSafe({
      success: true,
      chainId,
      packetHub,
      packetId,
      recipient,
      nonce,
      validUntil,
      requestId: id
    }));
  } catch (error) {
    return fail(res, Number(error?.status) || 400, error?.code || "wallet_challenge_failed", id);
  }
});

app.post("/v1/packet/claim-wallet", walletClaimLimiter, async (req, res) => {
  const id = req.requestId;
  if (!walletClaimsEnabled) return fail(res, 503, "wallet_claims_disabled", id);
  try {
    const packetId = parsePacketId(req.body?.packetId);
    const rawRecipient = String(req.body?.recipient || "");
    const nonce = parseBytes32(req.body?.nonce, "invalid_wallet_challenge").toLowerCase();
    const signature = String(req.body?.signature || "");
    if (!isAddress(rawRecipient)) throw apiError(400, "invalid_recipient");
    if (!/^0x[0-9a-fA-F]{130}$/.test(signature)) throw apiError(400, "invalid_wallet_signature");
    const recipient = getAddress(rawRecipient);
    pruneWalletChallenges();
    const challenge = walletChallenges.get(nonce);
    if (!challenge) throw apiError(400, "wallet_challenge_missing_or_expired");
    if (challenge.packetId !== packetId || challenge.recipient.toLowerCase() !== recipient.toLowerCase()) {
      throw apiError(400, "wallet_challenge_mismatch");
    }
    if (challenge.validUntil < Math.floor(Date.now() / 1000)) {
      walletChallenges.delete(nonce);
      throw apiError(400, "wallet_challenge_missing_or_expired");
    }
    const signatureValid = await verifyTypedData({
      address: recipient,
      domain: walletClaimDomain,
      types: walletClaimTypes,
      primaryType: "WalletClaim",
      message: { packetId, recipient, nonce, validUntil: BigInt(challenge.validUntil) },
      signature
    });
    if (!signatureValid) throw apiError(401, "invalid_wallet_signature");
    walletChallenges.delete(nonce);

    const identity = walletIdentityNullifier(recipient, packetId);
    const idempotencyKey = `wallet:${packetId}:${identity}`;
    pruneSuccesses();
    const previous = recentSuccess.get(idempotencyKey);
    if (previous) return res.json({ ...previous.response, replayed: true, requestId: id });

    const response = await serializedSubmission(async () => {
      const raced = recentSuccess.get(idempotencyKey);
      if (raced) return { ...raced.response, replayed: true };
      const result = await submitClaim({
        packetId,
        recipient,
        passwordDigest: req.body?.passwordDigest,
        identity,
        allowSelfPaid: true
      });
      if (result.delivery !== "self-paid") recentSuccess.set(idempotencyKey, { response: result, recipient, savedAt: Date.now() });
      return result;
    });
    console.log(JSON.stringify({
      level: "info",
      event: "wallet_claim_submitted",
      requestId: id,
      packetId: packetId.toString(),
      recipient,
      transactionHash: response.hash,
      replayed: Boolean(response.replayed)
    }));
    return res.json({ ...jsonSafe(response), requestId: id });
  } catch (error) {
    const status = Number(error?.status) || 400;
    const code = error?.code || "wallet_claim_failed";
    if (!error?.code) console.error(JSON.stringify({ level: "error", event: "wallet_claim_failed", requestId: id, name: error?.name || "Error" }));
    return fail(res, status, code, id, error.transactionHash ? { transactionHash: error.transactionHash } : {});
  }
});

async function submitClaim({ packetId, recipient, passwordDigest, login, identity: suppliedIdentity, allowSelfPaid = false }) {
  const packet = await publicClient.readContract({ address: packetHub, abi, functionName: "packets", args: [packetId] });
  const kind = Number(packet[9]);
  if (!packet[0] || packet[0].toLowerCase() === ZERO) throw apiError(404, "packet_not_found");
  if (Number(packet[5]) < Math.floor(Date.now() / 1000)) throw apiError(409, "packet_expired");
  if (Number(packet[8]) >= Number(packet[7]) || packet[3] === 0n) throw apiError(409, "packet_fully_claimed");
  const directedFunction = kind === 1 ? await directedClaimPolicy({version:packetHubVersion,packetId,packet,recipient,
    readContract:request=>publicClient.readContract(request),abi,hub:packetHub}) : null;
  if (kind === 2 && packet[11] === `0x${"0".repeat(64)}`) throw apiError(409, "lucky_packet_not_revealed");

  let functionName;
  let args;
  let identity;
  if (kind === 1) {
    const alreadyClaimed = await publicClient.readContract({ address: packetHub, abi, functionName: "claimedAddress", args: [packetId, recipient] });
    if (alreadyClaimed) throw apiError(409, "recipient_already_claimed");
    if (voucherOnlyClaims) {
      identity = suppliedIdentity || identityNullifier(login, packetId);
      const voucher = {
        packetId,
        recipient,
        identityNullifier: identity,
        voucherNonce: randomVoucherNonce(),
        validUntil: Math.floor(Date.now() / 1000) + voucherTtlSeconds
      };
      const signature = await authorizerAccount.signTypedData({ domain, types, primaryType: "ClaimVoucher", message: voucher });
      functionName = directedFunction;
      args = [voucher, signature];
    } else {
      functionName = "claimDirected";
      args = [packetId];
    }
  } else {
    identity = suppliedIdentity || identityNullifier(login, packetId);
    const [addressClaimed, identityClaimed] = await Promise.all([
      publicClient.readContract({ address: packetHub, abi, functionName: "claimedAddress", args: [packetId, recipient] }),
      publicClient.readContract({ address: packetHub, abi, functionName: "claimedIdentity", args: [packetId, identity] })
    ]);
    if (addressClaimed) throw apiError(409, "recipient_already_claimed");
    if (identityClaimed) throw apiError(409, "login_already_claimed");

    if (kind === 3) {
      if (!/^0x[0-9a-fA-F]{64}$/.test(passwordDigest || "")) throw apiError(400, "password_digest_required");
      const commitment = keccak256(`${passwordDigest}${String(packet[12]).slice(2)}`);
      if (commitment.toLowerCase() !== String(packet[10]).toLowerCase()) throw apiError(409, "password_incorrect");
    }

    const voucher = {
      packetId,
      recipient,
      identityNullifier: identity,
      voucherNonce: randomVoucherNonce(),
      validUntil: Math.floor(Date.now() / 1000) + voucherTtlSeconds
    };
    const signature = await authorizerAccount.signTypedData({ domain, types, primaryType: "ClaimVoucher", message: voucher });
    if (kind === 0) {
      functionName = "claimEqualTo";
      args = [voucher, signature];
    } else if (kind === 2) {
      functionName = "claimLuckyTo";
      args = [voucher, signature];
    } else if (kind === 3) {
      functionName = "claimPasswordTo";
      args = [voucher, passwordDigest, signature];
    } else {
      throw apiError(400, "unsupported_packet_kind");
    }
  }

  await publicClient.simulateContract({
    account: recipient,
    address: packetHub,
    abi,
    functionName,
    args
  });
  return jsonSafe(await claimDelivery.deliver({ functionName, args, packetId, recipient, allowSelfPaid }));
}

app.post("/v1/packet/claim", authenticate, identityLimiter, async (req, res) => {
  const id = req.requestId;
  try {
    const packetId = parsePacketId(req.body?.packetId);
    const destination = await resolveRecipient(req.body?.recipient ?? req.body?.destination);
    const identity = identityNullifier(req.login, packetId);
    const idempotencyKey = `${packetId}:${identity}`;
    pruneSuccesses();
    const previous = recentSuccess.get(idempotencyKey);
    if (previous) {
      if (previous.recipient.toLowerCase() !== destination.address.toLowerCase()) return fail(res, 409, "login_already_claimed", id);
      return res.json({ ...previous.response, destination: previous.destination, replayed: true, requestId: id });
    }

    const response = await serializedSubmission(async () => {
      const raced = recentSuccess.get(idempotencyKey);
      if (raced) return { ...raced.response, destination: raced.destination, replayed: true };
      const result = await submitClaim({
        packetId,
        recipient: destination.address,
        passwordDigest: req.body?.passwordDigest,
        login: req.login
      });
      recentSuccess.set(idempotencyKey, { response: result, recipient: destination.address, destination, savedAt: Date.now() });
      return { ...result, destination };
    });
    return res.json({ ...response, requestId: id });
  } catch (error) {
    const status = Number(error?.status) || 400;
    const code = error?.code || "claim_failed";
    if (!error?.code) console.error(JSON.stringify({ level: "error", event: "claim_failed", requestId: id, name: error?.name || "Error" }));
    return fail(res, status, code, id);
  }
});

app.use((error, req, res, _next) => {
  const code = error?.code === "origin_not_allowed" ? "origin_not_allowed" : "invalid_request";
  const status = code === "origin_not_allowed" ? 403 : 400;
  return fail(res, status, code, req.requestId || crypto.randomUUID());
});

const port = boundedInteger(process.env.PORT || "8787", 1, 65535, "PORT");
const host = process.env.HOST || "0.0.0.0";
if (!/^(?:127\.0\.0\.1|0\.0\.0\.0|::1|::)$/.test(host)) {
  throw new Error("HOST must be a local or wildcard listen address");
}
const server = app.listen(port, host, () => {
  console.log(JSON.stringify({
    level: "info",
    event: "relayer_started",
    host,
    port,
    chainId,
    packetHub,
    walletClaimsEnabled,
    walletlessClaimsEnabled,
    autoRefundsEnabled,
    pricePublisherEnabled: pricePublisher.enabled,
    tapeOutResolution: enableTapeOutResolution
  }));
  pricePublisher.start();
  if (autoRefundsEnabled) {
    setTimeout(runExpiredRefundSweep, 5_000).unref();
    refundTimer = setInterval(runExpiredRefundSweep, autoRefundIntervalSeconds * 1_000);
    refundTimer.unref();
  }
});

function shutdown(signal) {
  console.log(JSON.stringify({ level: "info", event: "relayer_stopping", signal }));
  pricePublisher.stop();
  if (refundTimer) clearInterval(refundTimer);
  server.close((error) => process.exit(error ? 1 : 0));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.once("SIGTERM", () => shutdown("SIGTERM"));
process.once("SIGINT", () => shutdown("SIGINT"));
