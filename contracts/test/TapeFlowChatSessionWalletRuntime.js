const {expect}=require('chai');
const {ethers,network}=require('hardhat');
const sealedPayload=require('./helpers/tapesend-payload');

// Optional READ-ONLY mainnet download, then LOCAL execution. No private key,
// broadcast, delegation or modification of a real wallet occurs in this test.
// This intentionally uses deployed runtime, not Git HEAD: their interfaces differ.
const IMPLEMENTATION='0xe40ccB2D94975c51bff0C004eFDfd9B3a5796fA4';
const sources=[
  {chainId:56,url:'https://bsc-rpc.publicnode.com',hash:'0xde2f1e39aa3e9a61b4d69bae16eb4f91533dad98589767e359fd1ec74f28f45f'},
  {chainId:196,url:'https://rpc.xlayer.tech',hash:'0xef2c339869b7f98f617866a7d78423c05e5f46795cce5dee5c9d3b91ca8733b0'}
];
const walletABI=[
  'function IMPLEMENTATION() view returns(address)',
  'function execute(tuple(address target,uint256 value,bytes data)[] calls)',
  'function executeWithRelayer(tuple(tuple(address target,uint256 value,bytes data)[] calls,uint256 nonce) batch,bytes validatorData)',
  'function getOwnerSettings(bytes32 keyHash) view returns(address validator,address hook,uint40 expiration,bool admin,bool expired)',
  'function addOwner(bytes32 keyHash,address validator,uint256 settings)',
  'function removeOwner(bytes32 keyHash)',
  'function getNonce(uint192) view returns(uint64)',
  'function isValidSignature(bytes32 hash,bytes signature) view returns(bytes4)'
];
const permissionTypes={ChatPermission:[['orderKey','bytes32'],['logicalChainId','uint64'],['wallet','address'],['peer','address'],['sessionKey','address'],['expiresAt','uint64'],['maxMessages','uint32'],['salt','bytes32']].map(([name,type])=>({name,type}))};
const messageTypes={ChatMessage:[['permissionId','bytes32'],['messageKey','bytes32'],['savedHash','bytes32'],['payloadHash','bytes32'],['nonce','uint32'],['mode','uint8']].map(([name,type])=>({name,type}))};
async function rpc(url,method,params){
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('Read-only RPC HTTP '+r.status);
  const j=await r.json();if(j.error)throw Error(j.error.message);return j.result;
}
async function reject(fn){let failed=false;try{const t=await fn();if(t?.wait)await t.wait()}catch{failed=true}expect(failed).to.equal(true)}

(process.env.RUN_CHAT_WALLET_RPC_FIXTURE==='1'?describe:describe.skip)('Pinned mainnet wallet runtime in isolated Hardhat state',function(){
  this.timeout(60000);
  for(const source of sources)it('checks direct chat and detects the incompatible signed-batch envelope on runtime '+source.chainId,async()=>{
    const head=Number(BigInt(await rpc(source.url,'eth_blockNumber',[]))),block='0x'+(head-3).toString(16);
    const code=await rpc(source.url,'eth_getCode',[IMPLEMENTATION,block]);
    expect(ethers.keccak256(code)).to.equal(source.hash);
    const [root,peer,session,other]=await ethers.getSigners();
    const snapshot=await network.provider.send('evm_snapshot');
    try{
      // Test-only installation preserves the EOA address without submitting a
      // 7702 transaction. Actual wallet upgrade/API remains a separate release gate.
      await network.provider.send('hardhat_setCode',[IMPLEMENTATION,code]);
      await network.provider.send('hardhat_setCode',[root.address,code]);
      const chainId=(await ethers.provider.getNetwork()).chainId;
      const hub=await(await ethers.getContractFactory('NegotiationChatHubFixture')).deploy();
      const chat=await(await ethers.getContractFactory('TapeFlowOrderChatV1')).deploy();
      const guard=await(await ethers.getContractFactory('TapeFlowChatSessionV1')).deploy(IMPLEMENTATION,source.hash,hub.target,chat.target);
      const P=await import('../../dev/escrow-negotiation/public/chat-session-protocol.mjs');
      const wallet=new ethers.Contract(root.address,walletABI,root),key=P.chatSessionKeyHash(ethers,session.address);
      expect(await wallet.IMPLEMENTATION()).to.equal(IMPLEMENTATION);
      const p={orderKey:ethers.id('runtime-order'),peer:peer.address,sessionKey:session.address,circuits:other.address,tokenId:7,endpoint:ethers.zeroPadValue(peer.address,32),expiresAt:(await ethers.provider.getBlock('latest')).timestamp+1000,maxMessages:10,maxGasPrice:ethers.parseUnits('10','gwei'),maxGasUnits:1000000,gasBudget:ethers.parseEther('0.1')};
      const settings=P.chatSessionOwnerSettings(ethers,{expiresAt:p.expiresAt,guard:guard.target});
      await(await wallet.execute([
        {target:root.address,value:0,data:wallet.interface.encodeFunctionData('addOwner',[key,guard.target,settings])},
        {target:guard.target,value:0,data:guard.interface.encodeFunctionData('configure',[p])}
      ])).wait();
      const state=await wallet.getOwnerSettings(key);expect(state.validator).to.equal(guard.target);expect(state.hook).to.equal(guard.target);expect(state.admin).to.equal(false);
      const sealed=await sealedPayload(ethers,{length:1024});
      const make=(ref)=>({target:hub.target,value:0,data:hub.interface.encodeFunctionData('send',[p.circuits,p.tokenId,p.endpoint,ref,sealed])});
      const direct=await(await wallet.connect(session).execute([make(ethers.id('direct'))])).wait();
      expect(direct.gasUsed<1000000n).to.equal(true);
      for(const call of [{target:other.address,value:1,data:'0x'},{target:other.address,value:0,data:'0x095ea7b3'+'00'.repeat(64)},{target:root.address,value:0,data:wallet.interface.encodeFunctionData('removeOwner',[key])}])await reject(()=>wallet.connect(session).execute([call]));
      const config={wallet:root.address,chainId:Number(chainId),implementation:IMPLEMENTATION};
      const batch={calls:[make(ethers.id('signed'))],nonce:await wallet.getNonce(0)};
      const validatorData=await P.chatWalletValidationData(ethers,config,batch,p.expiresAt,session);
      // The deployed runtime differs from Git HEAD and rejects this signed
      // envelope (InvalidSignature). Keep this path DISABLED; do not rewrite a
      // failing mainnet compatibility test into a claim of relayer support.
      await reject(()=>wallet.connect(session).executeWithRelayer(batch,validatorData));
      expect(await hub.messages()).to.equal(1n);
      // An unrelated payer cannot convert the session into platform-paid sending.
      const foreign={calls:[make(ethers.id('foreign-payer'))],nonce:await wallet.getNonce(0)};
      await reject(async()=>wallet.connect(other).executeWithRelayer(foreign,await P.chatWalletValidationData(ethers,config,foreign,p.expiresAt,session)));
      const domain={name:'TapeFlow Order Chat',version:'1',chainId,verifyingContract:chat.target};
      const cp={orderKey:p.orderKey,logicalChainId:chainId,wallet:root.address,peer:p.peer,sessionKey:session.address,expiresAt:p.expiresAt,maxMessages:p.maxMessages,salt:ethers.id('runtime-salt')};
      const ownerSig=await root.signTypedData(domain,permissionTypes,cp),permissionId=ethers.TypedDataEncoder.hash(domain,permissionTypes,cp);
      // If the deployed wallet does not preserve plain EOA signatures, do NOT
      // enable it: existing escrow and chat signatures would otherwise break.
      expect(await wallet.isValidSignature(permissionId,ownerSig)).to.equal('0x1626ba7e');
      const cipher='0x01'+'ab'.repeat(1024),m={messageKey:ethers.id('runtime-encrypted'),savedHash:ethers.id('saved'),payloadHash:ethers.keccak256(cipher),nonce:0,mode:1};
      const sessionSig=await session.signTypedData(domain,messageTypes,{permissionId,...m});
      await(await wallet.connect(session).execute([{target:chat.target,value:0,data:chat.interface.encodeFunctionData('post',[cp,ownerSig,m,sessionSig,cipher])}])).wait();
      expect(await chat.posted(permissionId,m.messageKey)).to.equal(m.payloadHash);
      expect((await guard.usage(root.address,key)).messages).to.equal(2n);
      console.log(JSON.stringify({readOnlySourceChain:source.chainId,sourceBlock:head-3,runtimeHash:source.hash,localDirectGas:direct.gasUsed.toString(),localOnly:true,signedBatchCompatible:false}));
    }finally{await network.provider.send('evm_revert',[snapshot]);}
  });
});
