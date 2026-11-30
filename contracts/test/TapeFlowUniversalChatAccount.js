const {expect}=require('chai');
const {ethers}=require('hardhat');
const sealedPayload=require('./helpers/tapesend-payload');
const fail=async fn=>{let failed=false;try{await fn()}catch{failed=true}expect(failed).to.equal(true)};
describe('Universal isolated chat account preparation - local only',function(){
  let P,owner,peer,other,chat,hub,account,scope,signature,now,permission,ownerSig,cipher;
  beforeEach(async()=>{
    P=await import('../../dev/escrow-negotiation/public/chat-account-protocol.mjs');[owner,peer,other]=await ethers.getSigners();
    chat=await(await ethers.getContractFactory('TapeFlowOrderChatV1')).deploy();hub=await(await ethers.getContractFactory('NegotiationChatHubFixture')).deploy();
    account=await P.createUniversalChatAccount(ethers,{secretKey:'0x'+'13'.repeat(32),wallet:owner.address,chainId:31337});now=(await ethers.provider.getBlock('latest')).timestamp;
    scope={orderKey:ethers.id('universal-order'),wallet:owner.address,chatAccount:account.metadata().address,peer:peer.address,chainId:31337,expiresAt:now+1000,maxMessages:10,gasBudget:ethers.parseEther('0.02'),maxGasPrice:ethers.parseUnits('10','gwei'),maxGasUnits:500000,encryptedChat:chat.target,sendHub:hub.target,circuits:other.address,tokenId:7,endpoint:ethers.zeroPadValue(peer.address,32)};
    const typed=P.accountScopeTyped(scope);signature=await owner.signTypedData(typed.domain,typed.types,typed.value);
    const Q=await import('../../dev/escrow-negotiation/public/chat-protocol.mjs');permission={orderKey:scope.orderKey,logicalChainId:31337,wallet:owner.address,peer:peer.address,sessionKey:scope.chatAccount,expiresAt:scope.expiresAt,maxMessages:scope.maxMessages,salt:ethers.id('session')};
    ownerSig=await owner.signTypedData(Q.chatDomain({rpcChainId:31337,contract:chat.target}),Q.permissionTypes,permission);cipher='0x01'+'ab'.repeat(1024);
  });
  async function prepare({nonce=0,key=ethers.id('message-1'),call,changes={},scope:override}={}){
    if(!call){const m={messageKey:key,savedHash:ethers.id('saved'),payloadHash:ethers.keccak256(cipher),nonce,mode:1};const sig=await account.signMessage(permission,{contract:chat.target,value:m});call={target:chat.target,value:0,data:chat.interface.encodeFunctionData('post',[permission,ownerSig,m,sig,cipher])}}
    return account.prepare({scope:override||scope,ownerSignature:signature,messageKey:key,call,nonce,gasPrice:ethers.parseUnits('1','gwei'),gasLimit:300000,now,...changes});
  }
  it('separates user-paid chat budget and identity from the primary wallet on both supported networks',async()=>{
    const metadata=account.metadata();expect(metadata.address).not.to.equal(owner.address);
    expect(Object.keys(metadata)).not.to.include('privateKey');expect(Object.keys(account)).not.to.include('privateKey');
    const allocation=account.allocation(scope,signature,{now});expect(allocation.from).to.equal(owner.address);expect(allocation.to).to.equal(metadata.address);expect(allocation.value).to.equal(scope.gasBudget);expect(allocation.data).to.equal('0x');
    const same=await P.createUniversalChatAccount(ethers,{secretKey:'0x'+'13'.repeat(32),wallet:owner.address,chainId:31337});expect(same.metadata().address).to.equal(metadata.address);
    const bsc=await P.createUniversalChatAccount(ethers,{secretKey:'0x'+'13'.repeat(32),wallet:owner.address,chainId:56}),x=await P.createUniversalChatAccount(ethers,{secretKey:'0x'+'13'.repeat(32),wallet:owner.address,chainId:196});expect(bsc.metadata().address).not.to.equal(x.metadata().address);
  });
  it('posts an actual locally signed encrypted message without primary-wallet delegation or a platform Gas payer',async()=>{
    const allocation=account.allocation(scope,signature,{now});await(await owner.sendTransaction({to:allocation.to,value:allocation.value})).wait();
    const before=await ethers.provider.getBalance(owner.address),entry=await prepare();expect(ethers.Transaction.from(entry.rawTransaction).from).to.equal(scope.chatAccount);
    const receipt=await(await ethers.provider.broadcastTransaction(entry.rawTransaction)).wait();expect(receipt.status).to.equal(1);expect(await ethers.provider.getBalance(owner.address)).to.equal(before);
    expect((await ethers.provider.getTransaction(entry.transactionHash)).to).to.equal(chat.target);expect(receipt.logs.some(x=>x.address===chat.target)).to.equal(true);
    expect(await ethers.provider.getCode(owner.address)).to.equal('0x');
  });
  it('accepts only the pinned TapeSend recipient and holder container, not arbitrary spending or escrow calls',async()=>{
    const key=ethers.id('tapesend'),payload=await sealedPayload(ethers,{ref:key}),call={target:hub.target,value:0,data:hub.interface.encodeFunctionData('send',[scope.circuits,7,scope.endpoint,key,payload])};
    expect((await prepare({key,call})).transactionHash).to.match(/^0x[0-9a-f]{64}$/);
    for(const c of [{...call,value:1},{...call,target:owner.address},{...call,target:other.address},{...call,data:'0x095ea7b3'+'00'.repeat(64)},{...call,data:hub.interface.encodeFunctionData('send',[scope.circuits,8,scope.endpoint,ethers.id('wrong'),'0x02'+'ab'.repeat(90)])}])await fail(()=>prepare({key:ethers.id('bad'),call:c,nonce:1}));
    for(const body of ['0x02'+'ab'.repeat(90),'0x54530200'+'ab'.repeat(180),payload.slice(0,80)])await fail(()=>prepare({key:ethers.id('invalid-payload'),call:{...call,data:hub.interface.encodeFunctionData('send',[scope.circuits,7,scope.endpoint,ethers.id('invalid-payload'),body])},nonce:1}));
  });
  it('requires an explicit primary-wallet scope; changed Gas, chain, peer, account, scope and expired permission fail',async()=>{
    for(const modified of [{...scope,gasBudget:scope.gasBudget*2n},{...scope,chainId:56},{...scope,peer:other.address},{...scope,chatAccount:other.address},{...scope,expiresAt:now-1}])await fail(()=>prepare({scope:modified}));
    await fail(()=>prepare({changes:{gasPrice:scope.maxGasPrice+1n}}));await fail(()=>prepare({changes:{gasLimit:scope.maxGasUnits+1}}));await fail(()=>prepare({changes:{now:scope.expiresAt+1}}));
  });
  it('journals before submission; uncertain broadcasts reuse exactly the same hash instead of signing another transaction',async()=>{
    const a=await prepare(),b=await prepare();expect(b.rawTransaction).to.equal(a.rawTransaction);expect(b.transactionHash).to.equal(a.transactionHash);expect(account.journal().length).to.equal(1);
    await fail(()=>prepare({changes:{gasPrice:ethers.parseUnits('2','gwei')}}));await fail(()=>prepare({key:ethers.id('another')}));
    expect(JSON.stringify(account.journal())).not.to.include('privateKey');
  });
  it('enforces cumulative conservative cost/message count and can lock local signing',async()=>{
    scope={...scope,gasBudget:scope.maxGasPrice*BigInt(scope.maxGasUnits),maxMessages:1};const typed=P.accountScopeTyped(scope);signature=await owner.signTypedData(typed.domain,typed.types,typed.value);permission={...permission,maxMessages:1};
    const Q=await import('../../dev/escrow-negotiation/public/chat-protocol.mjs');ownerSig=await owner.signTypedData(Q.chatDomain({rpcChainId:31337,contract:chat.target}),Q.permissionTypes,permission);
    await prepare();await fail(()=>prepare({nonce:1,key:ethers.id('second')}));account.lock();await fail(()=>prepare());
  });
  it('recovers the same signed transaction after recreating the account and keeps the original budget and nonce reserved',async()=>{
    const {memoryIntentStore}=await import('../../dev/escrow-negotiation/public/chat-intent-store.mjs'),store=memoryIntentStore();
    const reopen=()=>P.createUniversalChatAccount(ethers,{secretKey:'0x'+'13'.repeat(32),wallet:owner.address,chainId:31337,intentStore:store});
    account=await reopen();const first=await prepare();account.lock();account=await reopen();
    expect((await account.loadJournal())[0].transactionHash).to.equal(first.transactionHash);
    const retry=await prepare();expect(retry.rawTransaction).to.equal(first.rawTransaction);expect(account.journal().length).to.equal(1);
    await fail(()=>prepare({key:ethers.id('same-nonce-other-message')}));
  });
  it('atomically blocks conflicting intents from two account instances sharing the same journal',async()=>{
    const {memoryIntentStore}=await import('../../dev/escrow-negotiation/public/chat-intent-store.mjs'),store=memoryIntentStore();
    const instances=await Promise.all([1,2].map(()=>P.createUniversalChatAccount(ethers,{secretKey:'0x'+'13'.repeat(32),wallet:owner.address,chainId:31337,intentStore:store})));
    const calls=await Promise.all(instances.map(async(instance,i)=>{
      const m={messageKey:ethers.id('tab-'+i),savedHash:ethers.id('saved'),payloadHash:ethers.keccak256(cipher),nonce:0,mode:1};
      const sig=await instance.signMessage(permission,{contract:chat.target,value:m});
      return {scope,ownerSignature:signature,messageKey:m.messageKey,call:{target:chat.target,value:0,data:chat.interface.encodeFunctionData('post',[permission,ownerSig,m,sig,cipher])},nonce:0,gasPrice:ethers.parseUnits('1','gwei'),gasLimit:300000,now};
    }));
    const result=await Promise.allSettled(instances.map((instance,i)=>instance.prepare(calls[i])));
    expect(result.filter(x=>x.status==='fulfilled').length).to.equal(1);expect((await store.read()).length).to.equal(1);
  });
  it('does not return a broadcastable transaction when durable commit fails and rejects tampered recovery records',async()=>{
    const broken={durable:true,read:async()=>[],mutate:async()=>{throw Error('quota/full')}};
    account=await P.createUniversalChatAccount(ethers,{secretKey:'0x'+'13'.repeat(32),wallet:owner.address,chainId:31337,intentStore:broken});
    await fail(()=>prepare());expect(account.journal()).to.deep.equal([]);
    const {memoryIntentStore}=await import('../../dev/escrow-negotiation/public/chat-intent-store.mjs'),store=memoryIntentStore();
    account=await P.createUniversalChatAccount(ethers,{secretKey:'0x'+'13'.repeat(32),wallet:owner.address,chainId:31337,intentStore:store});await prepare();
    await store.mutate(rows=>({rows:rows.map(x=>({...x,maxCost:'1'})),result:null}));await fail(()=>account.loadJournal());await fail(()=>prepare({nonce:1,key:ethers.id('after-tamper')}));
  });
});
