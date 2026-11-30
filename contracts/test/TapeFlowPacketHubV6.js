const { expect } = require('chai');
const { ethers } = require('hardhat');
async function rejects(promise, text) {
  let caught; try { await promise; } catch (e) { caught = e; }
  expect(String(caught?.message)).to.include(text);
}
describe('V6 multi-directed voucher-only packets', function () {
  async function setup() {
    const [authorizer, fee, relayer, ...users] = await ethers.getSigners();
    const hub = await (await ethers.getContractFactory('TapeFlowPacketHubV6')).deploy(authorizer.address, fee.address);
    const recipients = users.slice(0,3).map(u=>u.address).sort((a,b)=>a.toLowerCase().localeCompare(b.toLowerCase()));
    const now = (await ethers.provider.getBlock('latest')).timestamp;
    const voucher = async (recipient, nonce, validUntil=now+600, packetId=1n) => {
      const v={packetId,recipient,identityNullifier:ethers.id('identity-'+nonce),voucherNonce:nonce,validUntil};
      const signature=await authorizer.signTypedData({name:'TapeFlow Packet Hub',version:'2',chainId:(await ethers.provider.getNetwork()).chainId,verifyingContract:await hub.getAddress()},
        {ClaimVoucher:[{name:'packetId',type:'uint256'},{name:'recipient',type:'address'},{name:'identityNullifier',type:'bytes32'},{name:'voucherNonce',type:'uint256'},{name:'validUntil',type:'uint64'}]},v);
      return [v,signature];
    };
    return {hub,authorizer,fee,relayer,users,recipients,now,voucher};
  }
  it('one packet, three equal native payouts, one fee; rejects outsider and replay', async function () {
    const {hub,fee,relayer,users,recipients,now,voucher}=await setup();
    const feeBefore=await ethers.provider.getBalance(fee.address);
    await hub.createDirectedManyPacket(ethers.ZeroAddress,recipients,3000n,now+3600,ethers.id('multi'),{value:3003n});
    expect(await ethers.provider.getBalance(fee.address)).to.equal(feeBefore+3n);
    expect((await hub.packets(1)).maxClaims).to.equal(3n);
    expect(await hub.directedRecipientAllowed(1,users[4].address)).to.equal(false);
    await rejects(hub.connect(relayer).claimDirectedManyTo(...await voucher(users[4].address,99n)),'InvalidVoucher');
    const first=await voucher(recipients[0],1n);
    const balances=await Promise.all(recipients.map(a=>ethers.provider.getBalance(a)));
    await hub.connect(relayer).claimDirectedManyTo(...first);
    await rejects(hub.connect(relayer).claimDirectedManyTo(...first),'InvalidVoucher');
    await rejects(hub.connect(relayer).claimDirectedManyTo(...await voucher(recipients[0],4n)),'AlreadyClaimed');
    for(let i=1;i<3;i++)await hub.connect(relayer).claimDirectedManyTo(...await voucher(recipients[i],BigInt(i+1)));
    for(let i=0;i<3;i++)expect(await ethers.provider.getBalance(recipients[i])).to.equal(balances[i]+1000n);
    expect((await hub.packets(1)).remaining).to.equal(0n);
    expect(await ethers.provider.getBalance(await hub.getAddress())).to.equal(0n);
  });
  it('rejects invalid list/rounding/value/deadline before locking funds', async function () {
    const {hub,recipients,now}=await setup();
    const create=(rs,total=3000n,deadline=now+3600,value=3003n)=>hub.createDirectedManyPacket(ethers.ZeroAddress,rs,total,deadline,ethers.ZeroHash,{value});
    await rejects(create([recipients[0]]),'InvalidCount');
    await rejects(create(Array(101).fill(recipients[0])),'InvalidCount');
    await rejects(create([recipients[0],recipients[0],recipients[1]]),'RecipientsNotSorted');
    await rejects(create([...recipients].reverse()),'RecipientsNotSorted');
    await rejects(create([ethers.ZeroAddress,...recipients.slice(0,2)]),'RecipientsNotSorted');
    await rejects(create(recipients,3001n),'UnequalDivision');
    await rejects(create(recipients,0n),'UnequalDivision');
    await rejects(create(recipients,3000n,now+30),'InvalidDeadline');
    await rejects(create(recipients,3000n,now+3600,3000n),'InvalidAmount');
    expect(await hub.nextPacketId()).to.equal(1n);
  });
  it('cannot bypass voucher, change recipient or reuse identity; expired remainder returns to creator', async function () {
    const {hub,authorizer,relayer,recipients,now,voucher}=await setup();
    await hub.createDirectedManyPacket(ethers.ZeroAddress,recipients,3000n,now+3600,ethers.ZeroHash,{value:3003n});
    await rejects(hub.claimDirected(1),'VoucherRequired');
    await rejects(hub.claimEqual(1),'VoucherRequired');
    const first=await voucher(recipients[0],1n);
    await rejects(hub.connect(relayer).claimDirectedTo(...first),'InvalidVoucher');
    await rejects(hub.connect(relayer).claimEqualTo(...first),'WrongKind');
    await rejects(hub.connect(relayer).claimDirectedManyTo({...first[0],recipient:recipients[1]},first[1]),'InvalidVoucher');
    await hub.connect(relayer).claimDirectedManyTo(...first);
    await rejects(hub.connect(relayer).claimDirectedManyTo(...await voucher(recipients[1],1n)),'AlreadyClaimed');
    await ethers.provider.send('evm_setNextBlockTimestamp',[now+3601]);
    const before=await ethers.provider.getBalance(authorizer.address);
    await hub.connect(relayer).refundExpiredPacket(1);
    expect(await ethers.provider.getBalance(authorizer.address)).to.equal(before+2000n);
    await rejects(hub.connect(relayer).claimDirectedManyTo(...await voucher(recipients[1],5n,now+5000)),'Expired');
  });
  it('keeps legacy single-recipient creation and claim', async function () {
    const {hub,relayer,recipients,now,voucher}=await setup();
    await hub.createDirectedPacket(ethers.ZeroAddress,recipients[0],1000n,now+3600,ethers.ZeroHash,{value:1001n});
    expect(await hub.directedRecipientAllowed(1,recipients[0])).to.equal(true);
    await hub.connect(relayer).claimDirectedTo(...await voucher(recipients[0],1n));
    expect((await hub.packets(1)).remaining).to.equal(0n);
  });
  it('escrows ERC20 exact amounts, pays one fee and refunds only the unclaimed principal',async function(){
    const {hub,authorizer,fee,relayer,recipients,now,voucher}=await setup();
    const token=await (await ethers.getContractFactory('MockToken')).deploy(),total=300000000n;
    await token.approve(await hub.getAddress(),total+300000n);
    await hub.createDirectedManyPacket(await token.getAddress(),recipients,total,now+3600,ethers.ZeroHash);
    expect(await token.balanceOf(fee.address)).to.equal(300000n);
    await hub.connect(relayer).claimDirectedManyTo(...await voucher(recipients[0],1n));
    expect(await token.balanceOf(recipients[0])).to.equal(100000000n);
    const before=await token.balanceOf(authorizer.address);await ethers.provider.send('evm_setNextBlockTimestamp',[now+3601]);
    await hub.connect(relayer).refundExpiredPacket(1);
    expect(await token.balanceOf(authorizer.address)).to.equal(before+200000000n);
    expect(await token.balanceOf(await hub.getAddress())).to.equal(0n);
  });
});
