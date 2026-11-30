import crypto from "node:crypto";
import { getAddress, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const ZERO = "0x0000000000000000000000000000000000000000";
const E18 = 10n ** 18n;

function normalizeAddress(raw, name) {
  const value = String(raw ?? "").trim().replace(/^(['"])(.*)\1$/, "$2");
  if (!/^0x[0-9a-fA-F]{40}$/.test(value)) throw new Error(`${name} is invalid (${value.length} characters)`);
  return getAddress(value.toLowerCase());
}

export const PRICE_ORACLE_ABI = parseAbi([
  "function isSigner(address) view returns(bool)",
  "function readPrice(address asset) view returns(uint256 priceE18,uint256 updatedAt)",
  "function priceDigest(address asset,uint192 priceE18,uint64 observedAt,uint64 validUntil,uint256 nonce) view returns(bytes32)",
  "function submitPrice(address asset,uint192 priceE18,uint64 observedAt,uint64 validUntil,uint256 nonce,bytes signature)"
]);

function integer(raw, fallback, min, max, name) {
  const value = Number(raw ?? fallback);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer from ${min} to ${max}`);
  }
  return value;
}

export function decimalToE18(raw, name = "price") {
  const value = String(raw ?? "").trim();
  if (!/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(value)) throw new Error(`${name} is invalid`);
  const [whole, fraction = ""] = value.split(".");
  const normalized = `${whole}${fraction.padEnd(18, "0").slice(0, 18)}`;
  const result = BigInt(normalized);
  if (result <= 0n) throw new Error(`${name} must be positive`);
  return result;
}

export function midpointE18(bid, ask, name) {
  const bidE18 = decimalToE18(bid, `${name} bid`);
  const askE18 = decimalToE18(ask, `${name} ask`);
  if (askE18 < bidE18) throw new Error(`${name} crossed market`);
  return (bidE18 + askE18) / 2n;
}

export function deviationBps(first, second) {
  const sum = first + second;
  const difference = first > second ? first - second : second - first;
  return sum === 0n ? 10_000n : difference * 20_000n / sum;
}

function formatE18(value) {
  const whole = value / E18;
  const fraction = String(value % E18).padStart(18, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : `${whole}`;
}

function parseAssets(raw) {
  let assets;
  try {
    assets = JSON.parse(raw || "[]");
  } catch {
    throw new Error("PRICE_ASSETS_JSON must be valid JSON");
  }
  if (!Array.isArray(assets) || assets.length === 0 || assets.length > 25) {
    throw new Error("PRICE_ASSETS_JSON must contain 1 to 25 assets");
  }
  const seen = new Set();
  return assets.map((entry, index) => {
    const asset = String(entry?.asset || "");
    const symbol = String(entry?.symbol || "").trim().toUpperCase();
    const okxInstrument = String(entry?.okxInstrument || "").trim().toUpperCase();
    const gatePair = String(entry?.gatePair || "").trim().toUpperCase();
    if (!/^[A-Z0-9._-]{2,20}$/.test(symbol)) throw new Error(`PRICE_ASSETS_JSON[${index}].symbol is invalid`);
    if (!/^[A-Z0-9-]{3,40}$/.test(okxInstrument)) throw new Error(`PRICE_ASSETS_JSON[${index}].okxInstrument is invalid`);
    if (!/^[A-Z0-9_]{3,40}$/.test(gatePair)) throw new Error(`PRICE_ASSETS_JSON[${index}].gatePair is invalid`);
    const normalized = normalizeAddress(asset, `PRICE_ASSETS_JSON[${index}].asset`);
    if (seen.has(normalized.toLowerCase())) throw new Error(`Duplicate price asset: ${normalized}`);
    seen.add(normalized.toLowerCase());
    return { asset: normalized, symbol, okxInstrument, gatePair };
  });
}

async function fetchJson(fetchImpl, url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      signal: controller.signal,
      headers: { accept: "application/json", "user-agent": "TapeFlow-Price-Publisher/1.0" }
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchOkx(fetchImpl, asset, timeoutMs, maxSourceAgeSeconds, minQuoteVolumeE18) {
  const payload = await fetchJson(fetchImpl, `https://www.okx.com/api/v5/market/ticker?instId=${encodeURIComponent(asset.okxInstrument)}`, timeoutMs);
  const ticker = payload?.code === "0" && Array.isArray(payload.data) ? payload.data[0] : null;
  if (!ticker) throw new Error("OKX ticker unavailable");
  const timestamp = Math.floor(Number(ticker.ts) / 1000);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(timestamp) || timestamp > now + 30 || now - timestamp > maxSourceAgeSeconds) {
    throw new Error("OKX ticker is stale");
  }
  const quoteVolumeE18 = decimalToE18(ticker.volCcy24h, "OKX quote volume");
  if (quoteVolumeE18 < minQuoteVolumeE18) throw new Error("OKX quote volume below minimum");
  return {
    source: "okx",
    priceE18: midpointE18(ticker.bidPx, ticker.askPx, "OKX"),
    timestamp,
    quoteVolumeE18
  };
}

async function fetchGate(fetchImpl, asset, timeoutMs, minQuoteVolumeE18) {
  const payload = await fetchJson(fetchImpl, `https://api.gateio.ws/api/v4/spot/tickers?currency_pair=${encodeURIComponent(asset.gatePair)}`, timeoutMs);
  const ticker = Array.isArray(payload) ? payload[0] : null;
  if (!ticker || ticker.currency_pair !== asset.gatePair) throw new Error("Gate ticker unavailable");
  const quoteVolumeE18 = decimalToE18(ticker.quote_volume, "Gate quote volume");
  if (quoteVolumeE18 < minQuoteVolumeE18) throw new Error("Gate quote volume below minimum");
  return {
    source: "gate",
    priceE18: midpointE18(ticker.highest_bid, ticker.lowest_ask, "Gate"),
    timestamp: Math.floor(Date.now() / 1000),
    quoteVolumeE18
  };
}

export async function fetchDualSourceQuote({
  fetchImpl = globalThis.fetch,
  asset,
  timeoutMs = 10_000,
  maxSourceAgeSeconds = 120,
  minQuoteVolumeE18 = decimalToE18("100000"),
  maxDeviationBps = 150n
}) {
  const [okx, gate] = await Promise.all([
    fetchOkx(fetchImpl, asset, timeoutMs, maxSourceAgeSeconds, minQuoteVolumeE18),
    fetchGate(fetchImpl, asset, timeoutMs, minQuoteVolumeE18)
  ]);
  const deviation = deviationBps(okx.priceE18, gate.priceE18);
  if (deviation > maxDeviationBps) throw new Error(`source deviation ${deviation} bps exceeds limit`);
  return { priceE18: (okx.priceE18 + gate.priceE18) / 2n, deviationBps: deviation, sources: [okx, gate] };
}

export function createPricePublisher({
  env = process.env,
  fetchImpl = globalThis.fetch,
  publicClient,
  walletClient,
  relayerAccount,
  serializedSubmission,
  logger = console
}) {
  const enabled = env.PRICE_PUBLISHER_ENABLED === "true";
  if (!enabled) {
    return {
      enabled: false,
      signerAddress: null,
      oracleAddress: null,
      start() {},
      stop() {},
      async readiness() { return { enabled: false }; },
      status() { return { enabled: false, assets: [] }; }
    };
  }

  if (typeof fetchImpl !== "function") throw new Error("Global fetch is unavailable");
  if (!/^0x[0-9a-fA-F]{64}$/.test(env.ORACLE_SIGNER_PRIVATE_KEY || "")) {
    throw new Error("ORACLE_SIGNER_PRIVATE_KEY must be a 32-byte hex private key");
  }
  const oracleAddress = normalizeAddress(env.PRICE_ORACLE_ADDRESS, "PRICE_ORACLE_ADDRESS");
  const signer = privateKeyToAccount(env.ORACLE_SIGNER_PRIVATE_KEY);
  if (normalizeAddress(env.EXPECTED_ORACLE_SIGNER_ADDRESS, "EXPECTED_ORACLE_SIGNER_ADDRESS") !== signer.address) {
    throw new Error("ORACLE_SIGNER_PRIVATE_KEY does not match EXPECTED_ORACLE_SIGNER_ADDRESS");
  }
  if (signer.address.toLowerCase() === relayerAccount.address.toLowerCase()) {
    throw new Error("Price signer and transaction submitter must be separate accounts");
  }

  const assets = parseAssets(env.PRICE_ASSETS_JSON);
  const intervalSeconds = integer(env.PRICE_PUBLISH_INTERVAL_SECONDS, "300", 60, 3600, "PRICE_PUBLISH_INTERVAL_SECONDS");
  const validitySeconds = integer(env.PRICE_VALIDITY_SECONDS, "600", 60, 3600, "PRICE_VALIDITY_SECONDS");
  const maxDeviationBps = BigInt(integer(env.PRICE_MAX_DEVIATION_BPS, "150", 1, 2000, "PRICE_MAX_DEVIATION_BPS"));
  const maxSourceAgeSeconds = integer(env.PRICE_MAX_SOURCE_AGE_SECONDS, "120", 10, 900, "PRICE_MAX_SOURCE_AGE_SECONDS");
  const requestTimeoutMs = integer(env.PRICE_REQUEST_TIMEOUT_MS, "10000", 1000, 30000, "PRICE_REQUEST_TIMEOUT_MS");
  const minQuoteVolumeE18 = decimalToE18(env.PRICE_MIN_QUOTE_VOLUME_USD || "100000", "PRICE_MIN_QUOTE_VOLUME_USD");
  const states = new Map(assets.map((asset) => [asset.asset.toLowerCase(), {
    asset: asset.asset,
    symbol: asset.symbol,
    priceE18: 0n,
    updatedAt: 0,
    lastAttemptAt: 0,
    lastSuccessAt: 0,
    lastTransactionHash: null,
    error: "not_published"
  }]));
  let timer;
  let running = false;

  async function quote(asset) {
    return fetchDualSourceQuote({
      fetchImpl,
      asset,
      timeoutMs: requestTimeoutMs,
      maxSourceAgeSeconds,
      minQuoteVolumeE18,
      maxDeviationBps
    });
  }

  async function publish(asset) {
    const state = states.get(asset.asset.toLowerCase());
    state.lastAttemptAt = Math.floor(Date.now() / 1000);
    const authorized = await publicClient.readContract({ address: oracleAddress, abi: PRICE_ORACLE_ABI, functionName: "isSigner", args: [signer.address] });
    if (!authorized) throw new Error("oracle signer is not authorized");
    const [currentPrice, currentUpdatedAt] = await publicClient.readContract({ address: oracleAddress, abi: PRICE_ORACLE_ABI, functionName: "readPrice", args: [asset.asset] });
    const now = Math.floor(Date.now() / 1000);
    if (Number(currentUpdatedAt) > now + 30) throw new Error("onchain price timestamp is in the future");
    if (Number(currentUpdatedAt) > 0 && now - Number(currentUpdatedAt) < Math.max(30, intervalSeconds - 15)) {
      state.priceE18 = currentPrice;
      state.updatedAt = Number(currentUpdatedAt);
      state.error = null;
      return;
    }

    const result = await quote(asset);
    const observedAt = Math.max(now, Number(currentUpdatedAt) + 1);
    const validUntil = observedAt + validitySeconds;
    const nonce = BigInt(`0x${crypto.randomBytes(24).toString("hex")}`);
    const digest = await publicClient.readContract({
      address: oracleAddress,
      abi: PRICE_ORACLE_ABI,
      functionName: "priceDigest",
      args: [asset.asset, result.priceE18, observedAt, validUntil, nonce]
    });
    const signature = await signer.signMessage({ message: { raw: digest } });
    const transactionHash = await serializedSubmission(async () => {
      const { request } = await publicClient.simulateContract({
        account: relayerAccount,
        address: oracleAddress,
        abi: PRICE_ORACLE_ABI,
        functionName: "submitPrice",
        args: [asset.asset, result.priceE18, observedAt, validUntil, nonce, signature]
      });
      const hash = await walletClient.writeContract(request);
      const receipt = await publicClient.waitForTransactionReceipt({ hash, confirmations: 1, timeout: 90_000 });
      if (receipt.status !== "success") throw new Error("price transaction reverted");
      return hash;
    });
    state.priceE18 = result.priceE18;
    state.updatedAt = observedAt;
    state.lastSuccessAt = Math.floor(Date.now() / 1000);
    state.lastTransactionHash = transactionHash;
    state.error = null;
    logger.log(JSON.stringify({
      level: "info",
      event: "oracle_price_published",
      asset: asset.asset,
      symbol: asset.symbol,
      price: formatE18(result.priceE18),
      deviationBps: result.deviationBps.toString(),
      transactionHash
    }));
  }

  async function run() {
    if (running) return;
    running = true;
    try {
      for (const asset of assets) {
        try {
          await publish(asset);
        } catch (error) {
          const state = states.get(asset.asset.toLowerCase());
          state.error = String(error?.message || "price publication failed").slice(0, 160);
          logger.error(JSON.stringify({ level: "error", event: "oracle_price_publish_failed", asset: asset.asset, symbol: asset.symbol, reason: state.error }));
        }
      }
    } finally {
      running = false;
    }
  }

  function status() {
    return {
      enabled: true,
      oracleAddress,
      signerAddress: signer.address,
      submitterAddress: relayerAccount.address,
      intervalSeconds,
      maxDeviationBps: Number(maxDeviationBps),
      assets: [...states.values()].map((state) => ({
        ...state,
        priceE18: state.priceE18.toString(),
        price: state.priceE18 > 0n ? formatE18(state.priceE18) : null
      }))
    };
  }

  return {
    enabled: true,
    signerAddress: signer.address,
    oracleAddress,
    start() {
      if (timer) return;
      setTimeout(run, 1_000).unref();
      timer = setInterval(run, intervalSeconds * 1_000);
      timer.unref();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = undefined;
    },
    async readiness() {
      const [code, authorized, block] = await Promise.all([
        publicClient.getBytecode({ address: oracleAddress }),
        publicClient.readContract({ address: oracleAddress, abi: PRICE_ORACLE_ABI, functionName: "isSigner", args: [signer.address] }),
        publicClient.getBlock({ blockTag: "latest" })
      ]);
      const records = await Promise.all(assets.map(async (asset) => {
        const [priceE18, updatedAt] = await publicClient.readContract({ address: oracleAddress, abi: PRICE_ORACLE_ABI, functionName: "readPrice", args: [asset.asset] });
        return { symbol: asset.symbol, priceE18, updatedAt: Number(updatedAt) };
      }));
      const fresh = records.every((record) => record.priceE18 > 0n && record.updatedAt > 0 && Number(block.timestamp) - record.updatedAt <= 3600);
      return { enabled: true, oracleCode: Boolean(code && code !== "0x"), signerAuthorized: authorized, fresh };
    },
    status
  };
}

export { ZERO };
