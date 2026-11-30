import {
  createPublicClient,
  defineChain,
  formatEther,
  getAddress,
  http,
  parseAbi,
  parseAbiItem
} from "viem";

const packetId = BigInt(process.argv[2] || "0");
if (packetId <= 0n) throw new Error("Usage: node scripts/inspect-packet-claims.mjs <packet-id>");

const rpcUrl = process.env.RPC_URL || "https://rpc.xlayer.tech";
const packetHub = getAddress(
  process.env.PACKET_HUB_ADDRESS || "0x835013abde483776e80B8D1100935399b5DE7c0a"
);
const chain = defineChain({
  id: 196,
  name: "X Layer",
  nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 },
  rpcUrls: { default: { http: [rpcUrl] } }
});
const client = createPublicClient({ chain, transport: http(rpcUrl) });
const packetAbi = parseAbi([
  "function packets(uint256) view returns(address creator,address token,address directedTo,uint128 remaining,uint96 amountPerClaim,uint64 deadline,uint64 createdBlock,uint32 maxClaims,uint32 claimCount,uint8 kind,bytes32 secretHash,bytes32 randomSeed,bytes32 passwordSalt,bytes32 metadataHash)"
]);
const claimedEvent = parseAbiItem(
  "event PacketClaimed(uint256 indexed packetId,address indexed recipient,address indexed relayer,bytes32 identityNullifier,uint256 amount)"
);

async function getLogsInChunks(parameters) {
  const logs = [];
  for (let start = parameters.fromBlock; start <= parameters.toBlock; start += 100n) {
    const end = start + 99n < parameters.toBlock ? start + 99n : parameters.toBlock;
    logs.push(...await client.getLogs({ ...parameters, fromBlock: start, toBlock: end }));
  }
  return logs;
}

const packet = await client.readContract({ address: packetHub, abi: packetAbi, functionName: "packets", args: [packetId] });
const latest = await client.getBlockNumber();
const claims = await getLogsInChunks({
  address: packetHub,
  event: claimedEvent,
  args: { packetId },
  fromBlock: packet[6],
  toBlock: latest
});

console.log(JSON.stringify({
  chainId: 196,
  packetHub,
  packetId: packetId.toString(),
  token: packet[1],
  remainingWei: packet[3].toString(),
  remainingOkb: packet[1] === "0x0000000000000000000000000000000000000000" ? formatEther(packet[3]) : null,
  maxClaims: Number(packet[7]),
  claimCount: Number(packet[8]),
  kind: Number(packet[9]),
  claims: claims.map((log) => ({
    recipient: log.args.recipient,
    relayer: log.args.relayer,
    amountWei: log.args.amount.toString(),
    amountOkb: packet[1] === "0x0000000000000000000000000000000000000000" ? formatEther(log.args.amount) : null,
    transactionHash: log.transactionHash,
    blockNumber: log.blockNumber.toString()
  }))
}, null, 2));
