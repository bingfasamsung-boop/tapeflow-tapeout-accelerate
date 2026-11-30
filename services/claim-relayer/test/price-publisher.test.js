import test from "node:test";
import assert from "node:assert/strict";
import { decimalToE18, deviationBps, fetchDualSourceQuote, midpointE18 } from "../src/price-publisher.js";

test("decimalToE18 normalizes USD prices without floating point", () => {
  assert.equal(decimalToE18("120.93"), 120_930000000000000000n);
  assert.equal(decimalToE18("1"), 1_000000000000000000n);
  assert.equal(decimalToE18("0.000001"), 1_000000000000n);
});

test("midpointE18 rejects crossed quotes", () => {
  assert.equal(midpointE18("120.90", "121.10", "test"), 121_000000000000000000n);
  assert.throws(() => midpointE18("121.10", "120.90", "test"), /crossed market/);
});

test("deviationBps measures symmetric source divergence", () => {
  const first = decimalToE18("120.93");
  const second = decimalToE18("120.79");
  assert.equal(deviationBps(first, second), 11n);
  assert.equal(deviationBps(second, first), 11n);
});

test("invalid and zero values are rejected", () => {
  assert.throws(() => decimalToE18("0"), /positive/);
  assert.throws(() => decimalToE18("1e3"), /invalid/);
  assert.throws(() => decimalToE18("-1"), /invalid/);
});

test("dual-source quote enforces volume and deviation", async () => {
  const now = Date.now();
  const responses = [
    { code: "0", data: [{ bidPx: "120.90", askPx: "121.00", volCcy24h: "2000000", ts: String(now) }] },
    [{ currency_pair: "OKB_USDT", highest_bid: "120.80", lowest_ask: "120.90", quote_volume: "1500000" }]
  ];
  const fetchImpl = async () => ({ ok: true, json: async () => responses.shift() });
  const quote = await fetchDualSourceQuote({
    fetchImpl,
    asset: { symbol: "OKB", okxInstrument: "OKB-USDT", gatePair: "OKB_USDT" },
    maxDeviationBps: 150n
  });
  assert.equal(quote.priceE18, 120_900000000000000000n);
  assert.equal(quote.sources.length, 2);
});
