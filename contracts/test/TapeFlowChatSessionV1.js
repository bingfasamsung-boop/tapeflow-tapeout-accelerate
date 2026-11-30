const {expect}=require('chai');
const {ethers,network}=require('hardhat');
const sealedPayload=require('./helpers/tapesend-payload');
const CALL_TYPES={Call:[{name:'target',type:'address'},{name:'value',type:'uint256'},{name:'data',type:'bytes'}],BatchedCall:[{name:'calls',type:'Call[]'},{name:'nonce',type:'uint256'},{name:'validUntil',type:'uint48'},{name:'walletImpl',type:'address'}]};
describe('TapeFlowChatSessionV1 user-paid restricted chat preparation',function(){
  let root,peer,session,other,hub,chat,guard,wallet,implementation,p,key,call,chainId;
  const reject=async(fn)=>{let failed=false;try{const t=await fn();if(t?.wait)await t.wait()}catch{failed=true}expect(failed).to.equal(true)};
  beforeEach(async()=>{
    [root,peer,session,other]=await ethers.getSigners();chainId=(await ethers.provider.getNetwork()).chainId;
    implementation=await(await ethers.getContractFactory('NegotiationChatHubFixture')).deploy();
    hub=await(await ethers.getContractFactory('NegotiationChatHubFixture')).deploy();
    chat=await(await ethers.getContractFactory('TapeFlowOrderChatV1')).deploy();
    guard=await(await ethers.getContractFactory('TapeFlowChatSessionV1')).deploy(await implementation.getAddress(),ethers.keccak256(await ethers.provider.getCode(await implementation.getAddress())),await hub.getAddress(),await chat.getAddress());
    wallet=await(await ethers.getContractFactory('NegotiationChatWalletFixture')).deploy(root.address,await implementation.getAddress());
    p={orderKey:ethers.id('TF-scoped-order'),peer:peer.address,sessionKey:session.address,circuits:other.address,tokenId:7,endpoint:ethers.zeroPadValue(peer.address,32),expiresAt:(await ethers.provider.getBlock('latest')).timestamp+1000,maxMessages:3,maxGasPrice:ethers.parseUnits('10','gwei'),maxGasUnits:1000000,gasBudget:ethers.parseEther('0.03')};
    await(await wallet.install(await guard.getAddress(),p,false)).wait();key=await guard.keyHash(session.address);
    call=async(ref=ethers.id('message-1'),changes={})=>({target:await hub.getAddress(),value:0,data:hub.interface.encodeFunctionData('send',[p.circuits,p.tokenId,p.endpoint,ref,await sealedPayload(ethers,{ref})]),...changes});
  });
  it('sends ciphertext with the chat key while the primary wallet keeps its funds',async()=>{
    await(await root.sendTransaction({to:await wallet.getAddress(),value:ethers.parseEther('1')})).wait();
    const before=await ethers.provider.getBalance(await wallet.getAddress());
    await(await wallet.connect(session).execute([await call()])).wait();
    expect(await hub.messages()).to.equal(1n);expect(await ethers.provider.getBalance(await wallet.getAddress())).to.equal(before);
    const u=await guard.usage(await wallet.getAddress(),key);expect(u.messages).to.equal(1n);expect(u.reservedGas).to.equal(ethers.parseEther('0.01'));expect(u.busy).to.equal(false);
  });
  it('rejects ETH transfer, ERC20 approve, funding release/refund, wallet settings and arbitrary targets',async()=>{
    for(const c of [await call(undefined,{target:other.address,value:1}),await call(undefined,{value:1}),await call(undefined,{target:other.address,data:'0x095ea7b3'+'00'.repeat(64)}),await call(undefined,{target:await chat.getAddress(),data:'0x'+'aa'.repeat(4)}),await call(undefined,{target:await wallet.getAddress(),data:'0x'}),await call(undefined,{target:await guard.getAddress(),data:guard.interface.encodeFunctionData('revoke',[key])})])await reject(()=>wallet.connect(session).execute([c]));
    expect((await guard.usage(await wallet.getAddress(),key)).messages).to.equal(0n);
  });
  it('rejects additional batch calls, a changed recipient, container, plaintext or message replay',async()=>{
    await reject(async()=>wallet.connect(session).execute([await call(),await call(ethers.id('second'))]));
    const payload=await sealedPayload(ethers);
    for(const args of [[p.circuits,8,p.endpoint,ethers.id('wrong-container'),payload],[p.circuits,7,ethers.zeroPadValue(root.address,32),ethers.id('wrong-peer'),payload],[p.circuits,7,p.endpoint,ethers.id('plain'),'0x54530200'+'ab'.repeat(180)],[p.circuits,7,p.endpoint,ethers.id('bad-old-shape'),'0x02'+'ab'.repeat(90)],[p.circuits,7,p.endpoint,ethers.id('truncated'),payload.slice(0,100)]])await reject(async()=>wallet.connect(session).execute([{target:await hub.getAddress(),value:0,data:hub.interface.encodeFunctionData('send',args)}]));
    await(await wallet.connect(session).execute([await call()])).wait();await reject(async()=>wallet.connect(session).execute([await call()]));
  });
  it('cannot use a different executor, removed key, admin key or mismatched hook',async()=>{
    await reject(async()=>wallet.connect(other).execute([await call()]));
    await(await wallet.alter(false,false)).wait();await reject(async()=>wallet.connect(session).execute([await call()]));
    await(await wallet.alter(true,true)).wait();await reject(async()=>wallet.connect(session).execute([await call()]));
  });
  it('enforces message count, conservative cumulative Gas reservation, Gas price and expiry',async()=>{
    await reject(async()=>wallet.connect(session).execute([await call()],{gasPrice:p.maxGasPrice+1n}));
    for(let i=0;i<3;i++)await(await wallet.connect(session).execute([await call(ethers.id('message-'+i))])).wait();
    await reject(async()=>wallet.connect(session).execute([await call(ethers.id('fourth'))]));
    await network.provider.send('evm_setNextBlockTimestamp',[p.expiresAt+1]);await network.provider.send('evm_mine');
    await reject(async()=>wallet.connect(session).execute([await call(ethers.id('expired'))]));
  });
  it('rolls back all counters when Hub execution fails and permits an explicit retry',async()=>{
    await(await hub.setFail(true)).wait();await reject(async()=>wallet.connect(session).execute([await call()]));
    const u=await guard.usage(await wallet.getAddress(),key);expect(u.messages).to.equal(0n);expect(u.reservedGas).to.equal(0n);expect(u.busy).to.equal(false);
    await(await hub.setFail(false)).wait();await(await wallet.connect(session).execute([await call()])).wait();
  });
  it('lets only the primary wallet revoke, and prevents session replacement/reset',async()=>{
    await reject(()=>wallet.connect(session).revoke(key));
    await reject(async()=>wallet.install(await guard.getAddress(),p,false));
    await(await wallet.revoke(key)).wait();await reject(async()=>wallet.connect(session).execute([await call()]));
  });
  it('rejects arbitrary EIP1271, transfer authorization and ERC4337 hashes',async()=>{
    const batch={calls:[await call()],nonce:0},until=p.expiresAt;
    const domain={name:'SmartWallet',version:'2.0.0',chainId,verifyingContract:await wallet.getAddress()},value={...batch,validUntil:until,walletImpl:await implementation.getAddress()};
    const hash=ethers.TypedDataEncoder.hash(domain,CALL_TYPES,value),sig=await session.signTypedData(domain,CALL_TYPES,value);
    const data=ethers.AbiCoder.defaultAbiCoder().encode(['tuple(tuple(address target,uint256 value,bytes data)[] calls,uint256 nonce)','uint48','bytes'],[batch,until,sig]);
    expect(await wallet.validate(key,hash,data)).to.equal(true);
    for(const hash of [ethers.id('ERC4337/UserOperation'),ethers.id('Permit'),ethers.id('TransferWithAuthorization'),ethers.id('funding'),ethers.id('rules')])expect(await wallet.validate(key,hash,data)).to.equal(false);
    expect(await guard.isValidSignatureCheck(root.address,hash,data)).to.equal(false);
    const otherDomain={...domain,chainId:chainId+1n};expect(await wallet.validate(key,ethers.TypedDataEncoder.hash(otherDomain,CALL_TYPES,value),data)).to.equal(false);
  });
  it('accepts the exact encrypted order channel but rejects a foreign order/chain or receiver',async()=>{
    const types={ChatPermission:[['orderKey','bytes32'],['logicalChainId','uint64'],['wallet','address'],['peer','address'],['sessionKey','address'],['expiresAt','uint64'],['maxMessages','uint32'],['salt','bytes32']].map(([name,type])=>({name,type}))};
    const cp={orderKey:p.orderKey,logicalChainId:chainId,wallet:await wallet.getAddress(),peer:p.peer,sessionKey:p.sessionKey,expiresAt:p.expiresAt,maxMessages:p.maxMessages,salt:ethers.id('salt')};
    const cipher='0x01'+'ab'.repeat(90),m={messageKey:ethers.id('encrypted'),savedHash:ethers.id('saved'),payloadHash:ethers.keccak256(cipher),nonce:0,mode:1};
    const make=c=>({target:chat.target,value:0,data:chat.interface.encodeFunctionData('post',[c,'0x'+'aa'.repeat(65),m,'0x'+'bb'.repeat(65),cipher])});
    // Invalid signatures still fail at the actual chat contract, after passing
    // the policy shape. Correct shape is independently inspected by validator.
    const domain={name:'SmartWallet',version:'2.0.0',chainId,verifyingContract:await wallet.getAddress()};
    for(const c of [{...cp,orderKey:ethers.id('other-order')},{...cp,logicalChainId:chainId+1n},{...cp,peer:other.address}])await reject(()=>wallet.connect(session).execute([make(c)]));
    const batch={calls:[make(cp)],nonce:0},value={...batch,validUntil:p.expiresAt,walletImpl:await implementation.getAddress()},hash=ethers.TypedDataEncoder.hash(domain,CALL_TYPES,value),sig=await session.signTypedData(domain,CALL_TYPES,value);
    const proof=ethers.AbiCoder.defaultAbiCoder().encode(['tuple(tuple(address target,uint256 value,bytes data)[] calls,uint256 nonce)','uint48','bytes'],[batch,p.expiresAt,sig]);expect(await wallet.validate(key,hash,proof)).to.equal(true);
    await reject(()=>wallet.connect(session).execute([make(cp)]));expect((await guard.usage(await wallet.getAddress(),key)).messages).to.equal(0n);
  });
  it('browser protocol packs non-admin scope and signs the wallet intent identically',async()=>{
    const P=await import('../../dev/escrow-negotiation/public/chat-session-protocol.mjs');
    const config={wallet:await wallet.getAddress(),chainId:Number(chainId),implementation:await implementation.getAddress(),guard:await guard.getAddress(),sessionKey:session.address};
    const batch={calls:[await call()],nonce:0},typed=P.chatWalletTyped(config,batch,p.expiresAt),data=await P.chatWalletValidationData(ethers,config,batch,p.expiresAt,session);
    const bytes=ethers.getBytes(data);expect(ethers.hexlify(bytes.slice(0,32))).to.equal(key);expect(BigInt(ethers.hexlify(bytes.slice(32,38)))).to.equal(BigInt(p.expiresAt));
    expect(await wallet.validate(key,ethers.TypedDataEncoder.hash(typed.domain,typed.types,typed.value),ethers.hexlify(bytes.slice(38)))).to.equal(true);
    const settings=P.chatSessionOwnerSettings(ethers,{expiresAt:p.expiresAt,guard:await guard.getAddress()});expect(settings>>200n).to.equal(0n);
    const tx=P.boundedChatTransaction(ethers,config,p,await call(),p.maxGasPrice);expect(tx.to).to.equal(wallet.target);expect(tx.value).to.equal(0n);expect(tx.gasLimit).to.equal(1000000n);
    expect(P.delegatedChatWallet(ethers,'0xef0100'+config.implementation.slice(2),config.implementation)).to.equal(true);expect(P.delegatedChatWallet(ethers,'0x',config.implementation)).to.equal(false);
    expect(()=>P.boundedChatTransaction(ethers,config,p,{target:wallet.target,value:1,data:'0x'},p.maxGasPrice)).to.throw();
    expect(()=>P.boundedChatTransaction(ethers,config,p,{},p.maxGasPrice+1n)).to.throw();
  });
  it('preserves the primary EOA signature and posts real encrypted chat in an isolated code fixture',async()=>{
    // Test-only code installation exercises EOA-address identity preservation;
    // it is NOT a real 7702 transaction and is never performed on mainnet.
    const original=await ethers.provider.getCode(root.address);
    await network.provider.send('hardhat_setCode',[root.address,await ethers.provider.getCode(wallet.target)]);
    try{
      const scoped=await ethers.getContractAt('NegotiationChatWalletFixture',root.address);
      await(await scoped.install(guard.target,p,false)).wait();
      const permissions={ChatPermission:[['orderKey','bytes32'],['logicalChainId','uint64'],['wallet','address'],['peer','address'],['sessionKey','address'],['expiresAt','uint64'],['maxMessages','uint32'],['salt','bytes32']].map(([name,type])=>({name,type}))};
      const messages={ChatMessage:[['permissionId','bytes32'],['messageKey','bytes32'],['savedHash','bytes32'],['payloadHash','bytes32'],['nonce','uint32'],['mode','uint8']].map(([name,type])=>({name,type}))};
      const domain={name:'TapeFlow Order Chat',version:'1',chainId,verifyingContract:chat.target};
      const cp={orderKey:p.orderKey,logicalChainId:chainId,wallet:root.address,peer:p.peer,sessionKey:session.address,expiresAt:p.expiresAt,maxMessages:p.maxMessages,salt:ethers.id('real-cipher')};
      const ownerSig=await root.signTypedData(domain,permissions,cp),permissionId=ethers.TypedDataEncoder.hash(domain,permissions,cp);
      expect(await scoped.isValidSignature(permissionId,ownerSig)).to.equal('0x1626ba7e');
      const cipher='0x01'+'ab'.repeat(1024),m={messageKey:ethers.id('scoped-real-cipher'),savedHash:ethers.id('saved'),payloadHash:ethers.keccak256(cipher),nonce:0,mode:1};
      const sig=await session.signTypedData(domain,messages,{permissionId,...m});
      const receipt=await(await scoped.connect(session).execute([{target:chat.target,value:0,data:chat.interface.encodeFunctionData('post',[cp,ownerSig,m,sig,cipher])}])).wait();
      expect(await chat.posted(permissionId,m.messageKey)).to.equal(m.payloadHash);expect(receipt.gasUsed<1000000n).to.equal(true);
    }finally{await network.provider.send('hardhat_setCode',[root.address,original]);}
  });
});
