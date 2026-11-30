const { expect } = require("chai");
const { ethers } = require("hardhat");

async function expectCustomError(promise, name) {
  let rejected = false;
  try { await promise; }
  catch (error) {
    expect(String(error.message)).to.include(name);
    rejected = true;
  }
  expect(rejected, `Expected custom error ${name}`).to.equal(true);
}

async function voucherFor(hub, authorizer, packetId, recipient, nonce, deadline) {
  const network = await ethers.provider.getNetwork();
  const voucher = {
    packetId,
    recipient,
    identityNullifier: ethers.id(`identity-${nonce}`),
    voucherNonce: nonce,
    validUntil: deadline
  };
  const signature = await authorizer.signTypedData(
    { name: "TapeFlow Packet Hub", version: "2", chainId: network.chainId, verifyingContract: await hub.getAddress() },
    { ClaimVoucher: [
      { name: "packetId", type: "uint256" },
      { name: "recipient", type: "address" },
      { name: "identityNullifier", type: "bytes32" },
      { name: "voucherNonce", type: "uint256" },
      { name: "validUntil", type: "uint64" }
    ] },
    voucher
  );
  return { voucher, signature };
}

describe("TapeFlow Packet Hub V5 voucher-only claims", function () {
  async function fixture() {
    const [creator, first, second, relayer, feeRecipient] = await ethers.getSigners();
    const hub = await (await ethers.getContractFactory("TapeFlowPacketHubV5")).deploy(creator.address, feeRecipient.address);
    const now = (await ethers.provider.getBlock("latest")).timestamp;
    await hub.createEqualPacket(ethers.ZeroAddress, 10_000n, 3, now + 3600, ethers.id("paced"), { value: 30_030n });
    return { creator, first, second, relayer, hub, now };
  }

  it("rejects direct-contract mass claims even from fresh wallets", async function () {
    const { first, second, hub } = await fixture();
    await expectCustomError(hub.connect(first).claimEqual(1), "VoucherRequired");
    await expectCustomError(hub.connect(second).claimEqual(1), "VoucherRequired");
    await expectCustomError(hub.connect(first).claimDirected(1), "VoucherRequired");
    await expectCustomError(hub.connect(first).claimLucky(1), "VoucherRequired");
    await expectCustomError(hub.connect(first).claimPassword(1, ethers.ZeroHash), "VoucherRequired");
    expect((await hub.packets(1)).claimCount).to.equal(0n);
  });

  it("accepts consecutive authorized claims without delaying honest users", async function () {
    const { creator, first, second, relayer, hub, now } = await fixture();
    const a = await voucherFor(hub, creator, 1n, first.address, 1n, now + 600);
    const b = await voucherFor(hub, creator, 1n, second.address, 2n, now + 600);
    const before = await ethers.provider.getBalance(first.address);
    await hub.connect(relayer).claimEqualTo(a.voucher, a.signature);
    expect(await ethers.provider.getBalance(first.address)).to.equal(before + 10_000n);
    await hub.connect(relayer).claimEqualTo(b.voucher, b.signature);
    expect((await hub.packets(1)).claimCount).to.equal(2n);
    await expectCustomError(hub.connect(relayer).claimEqualTo(a.voucher, a.signature), "InvalidVoucher");
  });

  it("requires valid recipient-bound vouchers for lucky and password packets", async function () {
    const { creator, first, second, relayer, hub, now } = await fixture();
    const secret = ethers.id("lucky-reveal");
    await hub.createLuckyPacket(
      ethers.ZeroAddress, 1_000n, 2, now + 3600,
      ethers.keccak256(secret), ethers.id("lucky"), { value: 1_001n }
    );
    await ethers.provider.send("evm_mine", []);
    await ethers.provider.send("evm_mine", []);
    await hub.revealLucky(2, secret);
    const lucky = await voucherFor(hub, creator, 2n, first.address, 20n, now + 600);
    const firstBefore = await ethers.provider.getBalance(first.address);
    await hub.connect(relayer).claimLuckyTo(lucky.voucher, lucky.signature);
    expect(((await ethers.provider.getBalance(first.address)) - firstBefore) > 0n).to.equal(true);
    await expectCustomError(
      hub.connect(relayer).claimLuckyTo({ ...lucky.voucher, recipient: second.address }, lucky.signature),
      "InvalidVoucher"
    );

    const passwordDigest = ethers.id("secret-password");
    const salt = ethers.id("password-salt");
    const passwordHash = ethers.solidityPackedKeccak256(["bytes32", "bytes32"], [passwordDigest, salt]);
    await hub.createPasswordPacket(
      ethers.ZeroAddress, passwordHash, salt, 100n, 2, now + 3600,
      ethers.id("password"), { value: 201n }
    );
    const password = await voucherFor(hub, creator, 3n, second.address, 21n, now + 600);
    await expectCustomError(hub.connect(relayer).claimPasswordTo(password.voucher, ethers.id("wrong"), password.signature), "InvalidSecret");
    const secondBefore = await ethers.provider.getBalance(second.address);
    await hub.connect(relayer).claimPasswordTo(password.voucher, passwordDigest, password.signature);
    expect(await ethers.provider.getBalance(second.address)).to.equal(secondBefore + 100n);
    await expectCustomError(hub.connect(relayer).claimPasswordTo(password.voucher, passwordDigest, password.signature), "InvalidVoucher");
  });

  it("keeps directed payouts and expiry refunds available", async function () {
    const { creator, first, second, relayer, hub, now } = await fixture();
    await hub.createDirectedPacket(ethers.ZeroAddress, first.address, 100n, now + 3600, ethers.id("directed"), { value: 101n });
    await expectCustomError(hub.connect(first).claimDirected(2), "VoucherRequired");
    const wrong = await voucherFor(hub, creator, 2n, second.address, 10n, now + 600);
    await expectCustomError(hub.connect(relayer).claimDirectedTo(wrong.voucher, wrong.signature), "InvalidVoucher");
    const allowed = await voucherFor(hub, creator, 2n, first.address, 11n, now + 600);
    const before = await ethers.provider.getBalance(first.address);
    await hub.connect(relayer).claimDirectedTo(allowed.voucher, allowed.signature);
    expect(await ethers.provider.getBalance(first.address)).to.equal(before + 100n);
    await ethers.provider.send("evm_setNextBlockTimestamp", [now + 3601]);
    const creatorBefore = await ethers.provider.getBalance(creator.address);
    await hub.connect(relayer).refundExpiredPacket(1);
    expect(await ethers.provider.getBalance(creator.address)).to.equal(creatorBefore + 30_000n);
  });
});
