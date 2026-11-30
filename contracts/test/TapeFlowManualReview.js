const {expect}=require('chai');
const {ethers,network}=require('hardhat');
async function fails(p,error){try{await p;expect.fail('expected revert')}catch(e){expect(String(e.message)).to.include(error)}}
for(const dual of [false,true])describe('Explicit buyer confirmation '+(dual?'double':'single'),function(){
  async function fixture({period=0,mode=0,native=false,fund=true}={}){
    const [buyer,seller,arbiter,platform,fee,outsider]=await ethers.getSigners();
    const ct=await(await ethers.getContractFactory(dual?'TapeFlowDoubleEscrowV4':'TapeFlowEscrowV3Partial')).deploy(platform.address,ethers.ZeroHash,fee.address);
    const token=await(await ethers.getContractFactory('MockToken')).deploy();await ct.waitForDeployment();await token.transfer(seller.address,100000n);
    for(const w of [buyer,seller])await token.connect(w).approve(await ct.getAddress(),1000000n);
    const types=(await import('../../dev/escrow-negotiation/public/funding-protocol.mjs'))[dual?'DOUBLE_AGREEMENT_TYPES':'AGREEMENT_TYPES'];
    const be='0x010203',se='0x040506',rules='0x112233',now=(await ethers.provider.getBlock('latest')).timestamp;
    const a={orderKey:ethers.id('manual-review'),version:1,rulesHash:ethers.id('manual-review-rules'),buyer:buyer.address,seller:seller.address,token:native?ethers.ZeroAddress:await token.getAddress(),amount:10001n,...(dual?{sellerDeposit:3000n,completionMode:mode}:{}),arbiterReward:200n,deliverySeconds:86400,reviewSeconds:period,arbiter:arbiter.address,paymentDeadline:now+3600,payloadHash:ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(['bytes','bytes','bytes'],[be,se,rules]))};
    const domain={name:'TapeFlow Escrow Agreement',version:dual?'4':'3',chainId:31337,verifyingContract:await ct.getAddress()},bs=await buyer.signTypedData(domain,types,a),ss=await seller.signTypedData(domain,types,a);
    const deposit=async(agreement=a)=>{await ct.fundAgreement(agreement,bs,ss,be,se,rules,{value:native?10302n:0n});if(dual)await ct.connect(seller).fundAgreement(agreement,bs,ss,be,se,rules,{value:native?3000n:0n})};
    if(fund)await deposit();return {buyer,seller,arbiter,outsider,ct,token,a,deposit};
  }
  it('signed no-period orders never release automatically, even after a year; explicit buyer release still works',async()=>{
    for(const native of [false,true]){
      const f=await fixture({native});await f.ct.connect(f.seller).markDelivered(1,ethers.ZeroHash,ethers.id('proof'));
      expect((await f.ct.escrows(1)).reviewPeriod).to.equal(0n);expect(await f.ct.reviewDeadline(1)).to.equal(0n);
      await network.provider.send('evm_increaseTime',[365*86400]);await network.provider.send('evm_mine');
      await fails(f.ct.connect(f.outsider).finalizeAfterReview(1),'InvalidState');await fails(f.ct.connect(f.seller).releaseEscrow(1),'NotAuthorized');
      expect((await f.ct.escrows(1)).status).to.equal(2n);await f.ct.releaseEscrow(1);expect((await f.ct.escrows(1)).status).to.equal(3n);
      expect(native?await ethers.provider.getBalance(await f.ct.getAddress()):await f.token.balanceOf(await f.ct.getAddress())).to.equal(0n);
    }
  });
  it('review mode is covered by both funding signatures and cannot be substituted',async()=>{
    for(const period of [0,5*86400]){const f=await fixture({period,fund:false});await fails(f.deposit({...f.a,reviewSeconds:period?0:5*86400}),'NotAuthorized');expect(await f.ct.nextEscrowId()).to.equal(1n)}
    for(const period of [1,1799,31*86400]){const f=await fixture({period,fund:false});await fails(f.deposit(),'InvalidDeadline')}
  });
  it('five-day review remains timed, no early settlement, disputed orders cannot finalize',async()=>{
    const f=await fixture({period:5*86400});await f.ct.connect(f.seller).markDelivered(1,ethers.ZeroHash,ethers.id('proof'));
    const e=await f.ct.escrows(1),deadline=await f.ct.reviewDeadline(1);expect(deadline-e.deliveredAt).to.equal(5n*86400n);
    await fails(f.ct.finalizeAfterReview(1),'TooEarly');await network.provider.send('evm_setNextBlockTimestamp',[Number(deadline)]);
    await f.ct.connect(f.outsider).finalizeAfterReview(1);expect((await f.ct.escrows(1)).status).to.equal(3n);
    const d=await fixture();await d.ct.connect(d.seller).markDelivered(1,ethers.ZeroHash,ethers.id('proof'));await d.ct.openDispute(1,ethers.ZeroHash,ethers.id('dispute'));
    await fails(d.ct.finalizeAfterReview(1),'InvalidState');await d.ct.connect(d.arbiter).resolveEscrow(1,0,dual?13001:10001,ethers.id('reason'));expect((await d.ct.escrows(1)).status).to.equal(6n);
  });
  it('manual review retains bilateral refunds and pre-delivery timeout rules',async()=>{
    const f=await fixture();await f.ct.connect(f.seller).markDelivered(1,ethers.ZeroHash,ethers.id('proof'));await f.ct.requestMutualRefund(1);await f.ct.connect(f.seller).respondMutualRefund(1,1,true);expect((await f.ct.escrows(1)).status).to.equal(4n);
    const t=await fixture();await network.provider.send('evm_setNextBlockTimestamp',[Number((await t.ct.escrows(1)).deliveryDeadline)+1]);await t.ct.refundUndelivered(1);expect((await t.ct.escrows(1)).status).to.equal(4n);
  });
  if(dual)it('buyer confirmation before seller delivery cannot strand a no-deadline order',async()=>{
    for(const mode of [1,3]){const f=await fixture({mode});await f.ct.releaseEscrow(1);await f.ct.connect(f.seller).markDelivered(1,ethers.ZeroHash,ethers.id('proof'));expect((await f.ct.escrows(1)).status).to.equal(2n);await f.ct.releaseEscrow(1);expect((await f.ct.escrows(1)).status).to.equal(3n);expect(await f.token.balanceOf(await f.ct.getAddress())).to.equal(0n);await fails(f.ct.releaseEscrow(1),'InvalidState')}
  });
  if(dual)it('all double-disposition modes require buyer consent or arbitration, never deadline settlement',async()=>{
    for(const mode of [1,2,3]){
      const f=await fixture({mode});if(mode!==2){await f.ct.connect(f.seller).releaseEscrow(1);expect((await f.ct.escrows(1)).status).to.equal(1n)}
      await f.ct.connect(f.seller).markDelivered(1,ethers.ZeroHash,ethers.id('proof'));await network.provider.send('evm_increaseTime',[40*86400]);await network.provider.send('evm_mine');
      await fails(f.ct.connect(f.outsider).finalizeAfterReview(1),'InvalidState');expect((await f.ct.escrows(1)).status).to.equal(2n);
      if(mode===2){await fails(f.ct.releaseEscrow(1),'InvalidState');await f.ct.connect(f.seller).requestSettlement(1,0,0,4000);await f.ct.respondSettlement(1,1,true)}else await f.ct.releaseEscrow(1);
      expect((await f.ct.escrows(1)).status).to.equal(3n);expect(await f.token.balanceOf(await f.ct.getAddress())).to.equal(0n);
    }
  });
});
