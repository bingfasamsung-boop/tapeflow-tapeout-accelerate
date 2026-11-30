const {expect}=require('chai');
const {ethers,network}=require('hardhat');

(process.env.RUN_TAPESEND_MAINNET_FORK==='1'?describe:describe.skip)('Universal TapeSend setup + user-funded no-popup sending on LOCAL mainnet fork',function(){
  this.timeout(300000);
  it('uses explicit root approval/funding, actual setup receipts and only auxiliary signatures for messages',async()=>{
    const chainId=Number(process.env.TAPESEND_FORK_CHAIN_ID||196),sourceBlock=chainId===196?72931847:126975257;
    expect(network.name).to.equal('hardhat');expect((await ethers.provider.getNetwork()).chainId).to.equal(BigInt(chainId));
    await network.provider.send('hardhat_reset',[{forking:{jsonRpcUrl:chainId===196?'https://rpc.xlayer.tech':'https://bsc-mainnet.public.blastapi.io',blockNumber:sourceBlock}}]);
    await network.provider.send('hardhat_mine',['0x3']);
    const P=await import('../../dev/escrow-negotiation/public/tapesend-mainnet-protocol.mjs'),A=await import('../../dev/escrow-negotiation/public/chat-account-protocol.mjs'),S=await import('../../dev/escrow-negotiation/public/tapesend-account-setup.mjs');
    const {TapeSendMainnetRuntime}=await import('../../dev/escrow-negotiation/src/tapesend-mainnet-runtime.mjs'),{MainnetChatRail}=await import('../../dev/escrow-negotiation/src/mainnet-chat-rail.mjs'),{runTapeSendSetup}=await import('../../dev/escrow-negotiation/public/tapesend-mainnet-browser.mjs');
    const cryptoApi=await import('../../vendor/TapeKit/send/module/src/keys.js'),{seal,openPayload}=await import('../../vendor/TapeKit/send/module/src/payload.js');
    const c=P.MAINNET_TAPESEND[chainId],cpuIndex=chainId===196?2:24,p=ethers.provider;
    const factory=new ethers.Contract(c.factory,P.setupABI.factory,p),cpuAddress=await factory.cpuAt(cpuIndex),cpu=new ethers.Contract(cpuAddress,P.setupABI.circuit,p),resource=new ethers.Contract(await cpu.transistors(),P.setupABI.resource,p),hub=new ethers.Contract(c.hub,P.setupABI.hub,p),opener=new ethers.Contract(c.opener,P.setupABI.opener,p);
    expect(ethers.keccak256(await p.getCode(cpuAddress))).to.equal(c.circuitCodehash);expect((await cpu.factory()).toLowerCase()).to.equal(c.factory);
    // This is a small pinned CPU sample, NOT a cheapest-price scan. Readers
    // use the SAME local EVM through different adapters, not independent
    // mainnet operators. Full catalog/independent RPC checks are separate.
    const witness=Object.fromEntries(['send','getBalance','getTransactionCount','getTransactionReceipt','getTransaction','getBlockNumber','getBlock','getCode','getStorage','estimateGas'].map(name=>[name,(...args)=>p[name](...args)]));
    const realCatalog=new P.TapeSendMainnetCatalog(ethers,{provider:p,chainId});
    const reader=()=>({snapshot:(...args)=>realCatalog.snapshot(...args),call:(...args)=>realCatalog.call(...args),verifyCreationQuote:async q=>{
      expect(q.candidate.circuits).to.equal(cpuAddress);expect(q.candidate.cpuIndex).to.equal(cpuIndex);expect(await resource.supplyCap()>await resource.minted()).to.equal(true);expect(String(await resource.mintPrice()+await resource.protocolFee())).to.equal(q.candidate.mintWei);return {verified:true};
    },ownedStatus:async(holder,known=[])=>{
      const s=await realCatalog.snapshot(),balance=await cpu.balanceOf(holder),tokens=[];
      for(const t of known){const v=await hub.keyFor(t.circuits,t.tokenId);tokens.push({...t,cpuIndex,hub:c.hub,current:v.current,container:v.container,endpoint:v.endpoint,opened:v.opened,usable:v.usable,key:v.key,keyIndex:Number(v.keyIndex),keyVersion:Number(v.version),suite:Number(v.suite),chains:String(v.chains)})}
      return {...P.classifyOwnedContainers({complete:true,balance,checkedTokens:tokens,holder}),...s,chainId,holder};
    }});
    let data={profiles:{},orders:{}},queue=Promise.resolve(),broadcasts=0;const store={get data(){return data},mutate(fn){const job=queue.then(()=>{const next=structuredClone(data),v=fn(next);data=next;return v});queue=job.catch(()=>{});return job}};
    const runtime=new TapeSendMainnetRuntime(ethers,{chainId,primary:p,witness,store,enabled:true,catalog:reader(),witnessCatalog:reader(),broadcast:async raw=>{broadcasts++;return p.send('eth_sendRawTransaction',[raw])}}),accounts=[],roots=[];
    for(const role of ['buyer','seller']){
      const root=new ethers.Wallet(ethers.id('LOCAL universal TapeSend root fixture '+role),p);roots.push(root);expect(await p.getCode(root.address)).to.equal('0x');await network.provider.send('hardhat_setBalance',[root.address,ethers.toQuantity(ethers.parseEther('100'))]);
      const account=await A.createUniversalChatAccount(ethers,{secretKey:ethers.id('LOCAL inbox fixture '+role),wallet:root.address,chainId}),address=account.metadata().address;expect(await p.getCode(address)).to.equal('0x');
      const snap=await realCatalog.snapshot(),mintWei=String(await resource.mintPrice()+await resource.protocolFee()),tapeoutWei=String(await cpu.TAPEOUT_FEE()),openWei=String(await opener.FEE()),price=BigInt(await p.send('eth_gasPrice',[]))*2n;
      const q={...snap,id:ethers.id('LOCAL quote '+role),checked:true,rpcChainId:chainId,chainId,wallet:root.address,holder:address,account:address,kind:'create',expiresAt:Date.now()+60000,purchaseWei:String(BigInt(mintWei)+BigInt(tapeoutWei)),openWei,candidate:{cpuIndex,circuits:cpuAddress,transistors:resource.target,hub:c.hub,genuine:true,needMint:true,mintWei,tapeoutWei,openWei},maxGasPrice:String(price),maxGasUnits:600000,setupGasBudget:String(price*600000n*4n),chatGasBudget:String(price*250000n*20n)};
      runtime.quotes.set(q.id,q);const grant={wallet:root.address,chatAccount:address,chainId,quoteHash:S.setupQuoteHash(ethers,q),expiresAt:Math.floor(Date.now()/1000)+1800,maxGasPrice:q.maxGasPrice,maxGasUnits:q.maxGasUnits,setupGasBudget:q.setupGasBudget,chatGasBudget:q.chatGasBudget,salt:ethers.id('LOCAL setup scope '+role)},typed=S.setupAccountTyped(grant),signature=await root.signTypedData(typed.domain,typed.types,typed.value),operation=await runtime.authorize(root.address,{quoteId:q.id,grant,signature});
      const funding=await runtime.funding(root.address,operation.id);expect(funding.canConfirm).to.equal(true);
      const funded=await root.sendTransaction({to:funding.to,value:BigInt(funding.value),data:'0x',nonce:funding.nonce});await funded.wait();await network.provider.send('hardhat_mine',['0x2']);expect((await runtime.fundingHash(root.address,operation.id,funded.hash)).ready).to.equal(true);
      const api=async(route,body)=>{const method=route.split('/').at(-1);if(method==='operation')return runtime.operationStatus(root.address,body.operationId);if(method==='step-context')return runtime.stepContext(root.address,body.operationId,body.step);if(method==='step')return runtime.submitStep(root.address,body.operationId,body);if(method==='resume')return runtime.resumeStep(root.address,body.operationId,body.step);throw Error('unknown local fixture API')};
      const finished=await runTapeSendSetup({E:ethers,account,operation,api,cryptoApi,wait:()=>network.provider.send('hardhat_mine',['0x2']),maxPolls:3});
      expect(finished.status).to.equal('ready');expect(finished.endpoint.current).to.equal(address);expect(await cpu.ownerOf(finished.tokenId)).to.equal(address);expect((await account.loadJournal()).length).to.equal(4);
      const keys=await account.tapeSendKeys({endpoint:finished.endpoint,cpuIndex,cryptoApi});expect(ethers.hexlify(keys.publicKey)).to.equal(finished.endpoint.key);accounts.push({account,root,endpoint:finished.endpoint,keys});
    }
    const [from,to]=accounts,order={id:'TF-0000000000000ABC',chainId,buyer:from.root.address,seller:to.root.address,joined:true,cancelled:false,messages:[],chatPermissions:{}};await store.mutate(data=>{data.orders[order.id]=order});
    const rail=new MainnetChatRail(ethers,{runtimes:{[chainId]:runtime},store}),ctx=await rail.context(order,from.root.address),scope={orderKey:ethers.id(order.id),wallet:from.root.address,chatAccount:from.account.metadata().address,peer:to.root.address,chainId,expiresAt:Math.floor(Date.now()/1000)+1000,maxMessages:100,gasBudget:ctx.gas.gasBudget,maxGasPrice:ctx.gas.maxGasPrice,maxGasUnits:ctx.gas.maxGasUnits,encryptedChat:ethers.ZeroAddress,sendHub:c.hub,circuits:cpuAddress,tokenId:from.endpoint.tokenId,endpoint:to.endpoint.endpoint},typed=A.accountScopeTyped(scope),ownerSignature=await from.root.signTypedData(typed.domain,typed.types,typed.value),permission=await rail.authorize(order,from.root.address,scope,ownerSignature);
    await store.mutate(data=>{data.orders[order.id].chatPermissions[from.root.address.toLowerCase()]=permission});
    const rootNonces=await Promise.all(roots.map(w=>p.getTransactionCount(w.address))),rootBalances=await Promise.all(roots.map(w=>p.getBalance(w.address)));let totalMessageGas=0n;
    for(let i=0;i<2;i++){
      const id=crypto.randomUUID(),ref=ethers.id(id),content=new TextEncoder().encode('LOCAL universal no-popup encrypted message '+i),cipher='0x01'+'ab'.repeat(100),payload=ethers.hexlify(seal({content,recipients:[to.keys.publicKey,from.keys.publicKey],from:from.endpoint.endpoint,to:to.endpoint.endpoint,hub:c.hub,ref,chainId})),value={messageKey:ref,savedHash:ethers.keccak256(cipher),payloadHash:ethers.keccak256(payload),nonce:i,mode:2},signature=await from.account.signAccountMessage({scope,ownerSignature,value}),m={id,sender:from.root.address,cipher,time:Date.now()},live=store.data.orders[order.id];
      m.transport=rail.validateRequest(live,from.root.address,m,{mode:'tapesend',payload,signature,tapeSend:ctx.tapeSend},ctx);expect(m.transport.status).to.equal('queued');
      await store.mutate(data=>{const o=data.orders[order.id];o.messages.push(m);o.chatPermissions[from.root.address.toLowerCase()].used++});
      const messageContext=await rail.messageContext(store.data.orders[order.id],from.root.address,id),entry=await from.account.prepare(messageContext),before=await p.getBalance(from.account.metadata().address);
      await rail.submit(store.data.orders[order.id],from.root.address,id,entry.rawTransaction);expect(store.data.orders[order.id].messages.at(-1).transport.status).to.equal('pending');await network.provider.send('hardhat_mine',['0x2']);
      const receipt=await p.getTransactionReceipt(entry.transactionHash),proof=await rail.reconcile(store.data.orders[order.id],store.data.orders[order.id].messages.at(-1));expect(proof.status).to.equal('confirmed');expect(await p.getBalance(from.account.metadata().address)).to.equal(before-receipt.fee);totalMessageGas+=receipt.gasUsed;
      const count=broadcasts;await rail.submit(store.data.orders[order.id],from.root.address,id,entry.rawTransaction);expect(broadcasts).to.equal(count);
      expect(new TextDecoder().decode(openPayload({payload:ethers.getBytes(payload),secretKey:to.keys.secretKey,from:from.endpoint.endpoint,to:to.endpoint.endpoint,hub:c.hub,ref,chainId}).content)).to.equal(new TextDecoder().decode(content));
    }
    expect(await Promise.all(roots.map(w=>p.getTransactionCount(w.address)))).to.deep.equal(rootNonces);expect(await Promise.all(roots.map(w=>p.getBalance(w.address)))).to.deep.equal(rootBalances);
    console.log(JSON.stringify({passed:true,localForkOnly:true,sourceChainId:chainId,sourceBlock,mainnetTransactions:0,explicitSetupApprovals:2,explicitRootFundingTransactions:2,setupTransactions:8,noMainWalletTransactionsForTwoMessages:true,auxiliaryPaysMessageGas:true,totalMessageGas:String(totalMessageGas),catalogSampleOnly:true}));
  });
});
