import {
  createPublicClient,
  defineChain,
  getAddress,
  http,
  parseAbi,
  parseAbiItem
} from "viem";

const rpcUrl = process.env.RPC_URL || "https://rpc.xlayer.tech";
const packetHub = getAddress(
  process.env.PACKET_HUB_ADDRESS || "0x835013abde483776e80B8D1100935399b5DE7c0a"
);
const prefix = String(process.argv[2] || "").toLowerCase().replace(/^0x/, "");
const suffix = String(process.argv[3] || "").toLowerCase().replace(/^0x/, "");
const lookback = BigInt(process.argv[4] || "5000");

if (!prefix || !suffix) {
  throw new Error("Usage: node scripts/inspect-recent-packets.mjs <tx-prefix> <tx-suffix> [lookback-blocks]");
}

const chain = defineChain({
  id: 196,
  name: "X Layer",
  nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 },
  rpcUrls: { default: { http: [rpcUrl] } }
});
const client = createPublicClient({ chain, transport: http(rpcUrl) });
const latest = await client.getBlockNumber();
const fromBlock = latest > lookback ? latest - lookback : 0n;
const luckyEvent = parseAbiItem("event LuckyRevealed(uint256 indexed packetId, bytes32 seed)");
const createdEvent = parseAbiItem(
  "event PacketCreated(uint256 indexed packetId,address indexed creator,address indexed token,uint8 kind,uint256 total,uint256 serviceFee,uint32 maxClaims,uint64 deadline,bytes32 metadataHash)"
);
const packetAbi = parseAbi([
  "function packets(uint256) view returns(address creator,address token,address directedTo,uint128 remaining,uint96 amountPerClaim,uint64 deadline,uint64 createdBlock,uint32 maxClaims,uint32 claimCount,uint8 kind,bytes32 secretHash,bytes32 randomSeed,bytes32 passwordSalt,bytes32 metadataHash)"
]);

async function getLogsInChunks(parameters) {
  const logs = [];
  for (let start = parameters.fromBlock; start <= parameters.toBlock; start += 100n) {
    const end = start + 99n < parameters.toBlock ? start + 99n : parameters.toBlock;
    logs.push(...await client.getLogs({ ...parameters, fromBlock: start, toBlock: end }));
  }
  return logs;
}

const created = await getLogsInChunks({ address: packetHub, event: createdEvent, fromBlock, toBlock: latest });
const creation = [...created].reverse().find((log) => {
  const hash = String(log.transactionHash || "").toLowerCase().replace(/^0x/, "");
  return hash.startsWith(prefix) && hash.endsWith(suffix);
});
if (!creation) throw new Error(`No matching PacketCreated transaction in blocks ${fromBlock}-${latest}`);

const packetId = creation.args.packetId;
const revealed = await getLogsInChunks({ address: packetHub, event: luckyEvent, args: { packetId }, fromBlock: creation.blockNumber, toBlock: latest });
const activation = revealed.at(-1) || null;

const packet = await client.readContract({ address: packetHub, abi: packetAbi, functionName: "packets", args: [packetId] });
console.log(JSON.stringify({
  chainId: 196,
  packetHub,
  packetId: packetId.toString(),
  kind: Number(creation.args.kind),
  creator: creation.args.creator,
  token: creation.args.token,
  directedTo: packet[2],
  total: creation.args.total.toString(),
  serviceFee: creation.args.serviceFee.toString(),
  maxClaims: Number(creation.args.maxClaims),
  deadline: Number(creation.args.deadline),
  creationTransactionHash: creation.transactionHash,
  creationBlockNumber: creation.blockNumber.toString(),
  activationTransactionHash: activation?.transactionHash || null,
  activationBlockNumber: activation?.blockNumber?.toString() || null,
  activated: packet[11] !== `0x${"00".repeat(32)}`,
  remaining: packet[3].toString(),
  claimCount: Number(packet[8])
}, null, 2));
