const { expect } = require("chai");
const { ethers } = require("hardhat");
async function rejects(p, name) { try { await p; expect.fail("accepted"); } catch (e) { expect(e.message).to.include(name); } }
describe("BSC advanced local flows", function () {
  it("prevents the same destination transaction from settling multiple V2 intents", async function () {
    const [payer, solver, stranger] = await ethers.getSigners();
    const c=await(await ethers.getContractFactory("TapeFlowCrossChainIntentV2")).deploy(),now=(await ethers.provider.getBlock("latest")).timestamp;
    for(let n=0;n<2;n++)await c.createIntent(ethers.ZeroAddress,10n,56,payer.address,ethers.ZeroAddress,1n,now+3600,{value:10n});
    const proof=ethers.id("unique-destination-transfer");
    await rejects(c.connect(stranger).confirmSettlement(1,solver.address,proof),"NotAuthorized");
    expect(await c.usedDestinationProof(56,proof)).to.equal(false);
    await c.confirmSettlement(1,solver.address,proof);
    await rejects(c.confirmSettlement(2,solver.address,proof),"DestinationProofAlreadyUsed");
    expect((await c.intents(2)).status).to.equal(1n);
    await ethers.provider.send("evm_increaseTime",[3601]);await ethers.provider.send("evm_mine");await c.refund(2);
    expect((await c.intents(2)).status).to.equal(3n);
  });
  it("keeps budgets per token, blocks bypass callers, preserves spend on edits and rolls days", async function () {
    const [payer, recipient, attacker] = await ethers.getSigners();
    const hub = await (await ethers.getContractFactory("TapeFlowXHubV1")).deploy(payer.address);
    const policy = await (await ethers.getContractFactory("TapeFlowBudgetPolicyV2")).deploy(await hub.getAddress());
    const token = await (await ethers.getContractFactory("LocalBEM")).deploy();
    const asset = await token.getAddress(), guard = await policy.getAddress();
    await token.approve(await hub.getAddress(), ethers.MaxUint256);
    await policy.setBudget(asset, 100n, 150n, true);
    await policy.setRecipient(asset, recipient.address, true);
    await hub.payToken(asset, recipient.address, 100n, ethers.ZeroHash, guard, "0x");
    await policy.setBudget(asset, 100n, 150n, true);
    expect((await policy.budgets(payer.address, asset)).spentToday).to.equal(100n);
    await rejects(hub.payToken(asset, recipient.address, 51n, ethers.ZeroHash, guard, "0x"), "PaymentDenied");
    await rejects(policy.connect(attacker).validate(payer.address, asset, recipient.address, 1n, ethers.ZeroHash, "0x"), "NotHub");
    await rejects(hub.payToken(asset, attacker.address, 1n, ethers.ZeroHash, guard, "0x"), "PaymentDenied");
    await hub.payNative(recipient.address, ethers.ZeroHash, guard, "0x", {value: 1n});
    expect((await policy.budgets(payer.address, asset)).spentToday).to.equal(100n);
    await policy.setFrozen(asset, true);
    await rejects(hub.payToken(asset, recipient.address, 1n, ethers.ZeroHash, guard, "0x"), "PaymentDenied");
    await policy.setFrozen(asset, false);
    await ethers.provider.send("evm_increaseTime", [86400]); await ethers.provider.send("evm_mine");
    await hub.payToken(asset, recipient.address, 100n, ethers.ZeroHash, guard, "0x");
    expect((await policy.budgets(payer.address, asset)).spentToday).to.equal(100n);
  });
  it("allows OR time unlocking when the price oracle has stopped", async function () {
    const [admin, publisher, beneficiary] = await ethers.getSigners();
    const oracle = await (await ethers.getContractFactory("TapeFlowPriceOracleV1")).deploy(admin.address, publisher.address);
    const lock = await (await ethers.getContractFactory("TapeLockV2")).deploy(await oracle.getAddress());
    const now = (await ethers.provider.getBlock("latest")).timestamp;
    const price = ethers.parseEther("1"), sig = await publisher.signMessage(ethers.getBytes(await oracle.priceDigest(ethers.ZeroAddress, price, now, now + 3000, 1)));
    await oracle.submitPrice(ethers.ZeroAddress, price, now, now + 3000, 1, sig);
    await lock.createLock(ethers.ZeroAddress, beneficiary.address, 123n, now + 4000, now + 8000, 3, 0, ethers.parseEther("9"), 300, ethers.ZeroHash, {value:123n});
    await ethers.provider.send("evm_setNextBlockTimestamp", [now + 4001]); await ethers.provider.send("evm_mine");
    expect((await lock.status(1)).claimable).to.equal(true);
    const before = await ethers.provider.getBalance(beneficiary.address);
    await lock.claim(1); expect(await ethers.provider.getBalance(beneficiary.address)).to.equal(before + 123n);
  });
  it("cannot cancel a schedule after maturity and anyone can execute to the fixed recipient", async function () {
    const [payer, recipient, keeper] = await ethers.getSigners();
    const hub = await (await ethers.getContractFactory("TapeFlowXHubV1")).deploy(payer.address);
    const now = (await ethers.provider.getBlock("latest")).timestamp;
    await hub.createSchedule(ethers.ZeroAddress, recipient.address, 321n, now + 180, true, ethers.ZeroHash, {value:321n});
    await rejects(hub.connect(keeper).cancelSchedule(1), "NotAuthorized");
    await ethers.provider.send("evm_setNextBlockTimestamp", [now + 181]); await ethers.provider.send("evm_mine");
    await rejects(hub.cancelSchedule(1), "InvalidState");
    const before = await ethers.provider.getBalance(recipient.address);
    await hub.connect(keeper).claimSchedule(1);
    expect(await ethers.provider.getBalance(recipient.address)).to.equal(before + 321n);
    await rejects(hub.claimSchedule(1), "InvalidState");
  });
});
