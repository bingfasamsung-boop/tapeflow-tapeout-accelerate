const {expect}=require('chai');
const {ethers,network}=require('hardhat');

// Optional source-state download + LOCAL fork execution only. The network
// target must be Hardhat, with LOCAL_CHAIN_ID=196. Never runs on a live network.
(process.env.RUN_TAPESEND_MAINNET_FORK==='1'||process.env.RUN_TAPESEND_XLAYER_FORK==='1'?describe:describe.skip)('Deployed TapeSend creation/open/send on isolated local mainnet fork',function(){
  this.timeout(240000);
  it('creates a single genuine circuit, opens its container, publishes a key and sends/decrypts actual TAP-10 v2',async()=>{
    const chainId=Number(process.env.TAPESEND_FORK_CHAIN_ID||196);expect(network.name).to.equal('hardhat');expect((await ethers.provider.getNetwork()).chainId).to.equal(BigInt(chainId));
    const sourceBlock=chainId===196?72931847:126975257;
    await network.provider.send('hardhat_reset',[{forking:{jsonRpcUrl:chainId===196?'https://rpc.xlayer.tech':'https://bsc-mainnet.public.blastapi.io',blockNumber:sourceBlock}}]);
    const {MAINNET_TAPESEND,setupABI,circuitFromCreationReceipt,confirmTapeSendMessage}=await import('../../dev/escrow-negotiation/src/tapesend-mainnet.mjs'),c=MAINNET_TAPESEND[chainId];
    const {keyDerivationText,deriveKeyPair}=await import('../../vendor/TapeKit/send/module/src/keys.js');
    const {seal,openPayload}=await import('../../vendor/TapeKit/send/module/src/payload.js');
    // Publicly labeled fixture keys, with balances set ONLY on Hardhat. The
    // usual Hardhat addresses have unrelated live code on X Layer; do not
    // assume they are clean EOAs when forking a public network.
    const [a,b]=['a','b'].map(id=>new ethers.Wallet(ethers.id('LOCAL TapeSend fork fixture '+id),ethers.provider));
    for(const signer of [a,b]){
      expect(await ethers.provider.getCode(signer.address)).to.equal('0x');
      await network.provider.send('hardhat_setBalance',[signer.address,ethers.toQuantity(ethers.parseEther('100'))]);
    }
    // This fixture selects an available CPU from a small pinned sample; it
    // is not a production cheapest-price scan. The first two CPUs are sold
    // out at this block, so using Genesis would fail with "supply cap".
    const factory=new ethers.Contract(c.factory,setupABI.factory,a);let cpuAddress,cpuIndex;
    const sample=chainId===196?[0,1,2,4,5]:[24];
    for(const i of sample){
      const candidate=await factory.cpuAt(i),candidateCPU=new ethers.Contract(candidate,setupABI.circuit,a);
      const resource=new ethers.Contract(await candidateCPU.transistors(),setupABI.resource,a);
      if((await resource.supplyCap())-(await resource.minted())>=2n){cpuAddress=candidate;cpuIndex=i;break}
    }
    expect(cpuAddress,'no available CPU in this pinned local-fork sample').not.to.equal(undefined);
    expect(ethers.keccak256(await ethers.provider.getCode(cpuAddress))).to.equal(c.circuitCodehash);
    const cpuABI=[...setupABI.circuit,'function transistors() view returns(address)','function factory() view returns(address)','function TAPEOUT_FEE() view returns(uint256)','function tapeout(bytes,uint32,uint32) payable returns(uint256)',
      'event TapedOut(uint256 indexed circuitId,address indexed author,uint32 gateCount,uint32 nState)','event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)'];
    const cpu=new ethers.Contract(cpuAddress,cpuABI,a),token=new ethers.Contract(await cpu.transistors(),[
      'function mintPrice() view returns(uint256)','function protocolFee() view returns(uint256)','function mint(uint256,uint256) payable','function balanceOf(address,uint256) view returns(uint256)'
    ],a);
    expect((await cpu.factory()).toLowerCase()).to.equal(c.factory);
    const hub=new ethers.Contract(c.hub,[...setupABI.hub,'function send(address,uint256,bytes32,bytes32,bytes)','event Sent(bytes32 indexed to,address indexed from,bytes32 indexed ref,uint256 inboxIndex,uint256 outboxIndex,bytes payload)'],a);
    const opener=new ethers.Contract(c.opener,setupABI.opener,a),mintCost=await token.mintPrice()+await token.protocolFee(),tapeoutFee=await cpu.TAPEOUT_FEE(),openFee=await opener.FEE();
    const results=[];
    for(const signer of [a,b]){
      const purchase=await(await token.connect(signer).mint(0,1,{value:mintCost})).wait();expect(purchase.status).to.equal(1);
      expect(await token.balanceOf(signer.address,0)).to.equal(1n);
      const created=await(await cpu.connect(signer).tapeout('0x00000000000000',0,1,{value:tapeoutFee})).wait();
      const events=created.logs.filter(l=>l.address.toLowerCase()===cpuAddress.toLowerCase()).map(l=>{try{return cpu.interface.parseLog(l)}catch{return null}});
      const mintEvent=events.find(l=>l?.name==='TapedOut'&&l.args.author===signer.address);expect(mintEvent).not.to.equal(undefined);
      const id=mintEvent.args.circuitId,actual=circuitFromCreationReceipt(ethers,{receipt:created,transaction:await ethers.provider.getTransaction(created.hash),canonicalBlockHash:(await ethers.provider.getBlock(created.blockNumber)).hash,circuits:cpuAddress,holder:signer.address});expect(actual.tokenId).to.equal(String(id));expect(await cpu.ownerOf(id)).to.equal(signer.address);expect(await token.balanceOf(signer.address,0)).to.equal(0n);
      expect(events.some(l=>l?.name==='Transfer'&&l.args.from===ethers.ZeroAddress&&l.args.to===signer.address&&l.args.tokenId===id)).to.equal(true);
      await(await opener.connect(signer).open(cpuAddress,id,{value:openFee})).wait();
      let view=(await hub.keyFor(cpuAddress,id));expect(view.current).to.equal(signer.address);expect(view.opened).to.equal(true);
      const params={tokenId:String(id),cpuIndex,container:view.container,holder:signer.address,hub:c.hub,chainId,keyIndex:0};
      const keys=deriveKeyPair({...params,signature:await signer.signMessage(keyDerivationText(params))});
      await(await hub.connect(signer).publishKey(cpuAddress,id,1,0,ethers.hexlify(keys.publicKey),chainId===196?4:1)).wait();
      view=await hub.keyFor(cpuAddress,id);expect(view.opened&&view.usable).to.equal(true);expect(view.key).to.equal(ethers.hexlify(keys.publicKey));
      results.push({signer,id,view,keys});
    }
    const [from,to]=results,ref=ethers.id('tapeflow-xlayer-fork-cipher'),content=new TextEncoder().encode('LOCAL fork encrypted TapeFlow order evidence; attachments offchain');
    const payload=seal({content,recipients:[to.keys.publicKey,from.keys.publicKey],from:from.view.endpoint,to:to.view.endpoint,hub:c.hub,ref,chainId});
    const beforeB=await ethers.provider.getBalance(b.address),beforeA=await ethers.provider.getBalance(a.address);
    const receipt=await(await hub.send(cpuAddress,from.id,to.view.endpoint,ref,ethers.hexlify(payload))).wait();expect(receipt.status).to.equal(1);
    const sent=receipt.logs.filter(l=>l.address.toLowerCase()===c.hub).map(l=>{try{return hub.interface.parseLog(l)}catch{return null}}).find(l=>l?.name==='Sent'&&l.args.ref===ref);
    expect(sent.args.from).to.equal(from.view.container);expect(sent.args.to).to.equal(to.view.endpoint);expect(sent.args.payload).to.equal(ethers.hexlify(payload));
    expect(confirmTapeSendMessage(ethers,{receipt,transaction:await ethers.provider.getTransaction(receipt.hash),canonicalBlockHash:(await ethers.provider.getBlock(receipt.blockNumber)).hash,hub:c.hub,sender:from.view.container,recipient:to.view.endpoint,reference:ref,payload:ethers.hexlify(payload)}).status).to.equal('confirmed');
    const opened=openPayload({payload,secretKey:to.keys.secretKey,publicKey:to.keys.publicKey,from:from.view.endpoint,to:to.view.endpoint,hub:c.hub,ref,chainId});
    expect(new TextDecoder().decode(opened.content)).to.equal(new TextDecoder().decode(content));
    expect(await ethers.provider.getBalance(b.address)).to.equal(beforeB);expect(await ethers.provider.getBalance(a.address)).to.equal(beforeA-receipt.fee);
    console.log(JSON.stringify({localForkOnly:true,sourceChainId:chainId,sourceBlock,mainnetTransactions:0,cpuIndex,circuits:cpuAddress,mintCost:String(mintCost),tapeoutFee:String(tapeoutFee),openFee:String(openFee),sendGas:String(receipt.gasUsed),hubSealed:await hub.isSealed()}));
  });
});
