const { expect } = require('chai');
const { ethers, network } = require('hardhat');
const http = require('node:http');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const claims = require('../../web/packet-claim-core.js');

// These are public, deterministic Hardhat TEST accounts. Never load a mainnet
// key or connect this fixture to an external RPC.
const phrase = 'test test test test test test test test test test test junk';
const testWallet = index => ethers.HDNodeWallet.fromPhrase(phrase, undefined, `m/44'/60'/0'/0/${index}`);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

describe('Website voucher + Gas fallback integration', function () {
  this.timeout(60000);
  let bridge, child, directory, base, hub, creator, first, second, relay;
  before(async function () {
    expect(network.name).to.equal('hardhat');
    // The API issues vouchers against wall-clock time. Earlier suites advance the local chain clock.
    await network.provider.send('hardhat_reset');
    [creator, first, second, relay] = await ethers.getSigners();
    expect(creator.address).to.equal(testWallet(0).address);
    expect(relay.address).to.equal(testWallet(3).address);
    hub = await (await ethers.getContractFactory('TapeFlowPacketHubV5')).deploy(creator.address, creator.address);
    const now = (await ethers.provider.getBlock('latest')).timestamp;
    await hub.createEqualPacket(ethers.ZeroAddress, 10000n, 3, now+3600, ethers.id('equal'), { value: 30030n });
    await hub.createDirectedPacket(ethers.ZeroAddress, second.address, 100n, now+3600, ethers.id('directed'), { value: 101n });
    const secret = ethers.id('lucky');
    await hub.createLuckyPacket(ethers.ZeroAddress, 1000n, 2, now+3600, ethers.keccak256(secret), ethers.id('lucky'), { value: 1001n });
    await network.provider.send('evm_mine'); await network.provider.send('evm_mine');
    await hub.revealLucky(3, secret);
    const digest=ethers.id('correct password'), salt=ethers.id('salt');
    await hub.createPasswordPacket(ethers.ZeroAddress, ethers.solidityPackedKeccak256(['bytes32','bytes32'],[digest,salt]), salt, 100n, 2, now+3600, ethers.id('password'), { value: 201n });
    directory = await fs.mkdtemp(path.join(os.tmpdir(), 'packet-api-test-'));
    bridge = http.createServer(async (req, res) => {
      let body=''; for await(const chunk of req)body+=chunk;
      const data=JSON.parse(body); let response;
      try { response={jsonrpc:'2.0',id:data.id,result:await network.provider.request({method:data.method,params:data.params||[]})}; }
      catch(error){response={jsonrpc:'2.0',id:data.id,error:{code:error.code||-32000,message:error.message}};}
      res.setHeader('content-type','application/json');res.end(JSON.stringify(response));
    });
    await new Promise(resolve=>bridge.listen(0,'127.0.0.1',resolve));
    const socket=http.createServer();await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));
    const port=socket.address().port;await new Promise(resolve=>socket.close(resolve));
    base=`http://127.0.0.1:${port}`;
    child=spawn(process.execPath,['src/server.js'],{
      cwd:path.resolve(__dirname,'../../services/claim-relayer'),stdio:'ignore',env:{
        PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,TEMP:process.env.TEMP,
        NODE_ENV:'development',RPC_URL:`http://127.0.0.1:${bridge.address().port}`,
        CHAIN_ID:String((await ethers.provider.getNetwork()).chainId),PACKET_HUB_ADDRESS:await hub.getAddress(),
        RELAYER_PRIVATE_KEY:testWallet(3).privateKey,CLAIM_AUTHORIZER_PRIVATE_KEY:testWallet(0).privateKey,
        IDENTITY_PEPPER:'public-hardhat-fixture-pepper-not-a-production-secret',
        WALLET_CLAIMS_ENABLED:'true',CLAIMS_ENABLED:'false',PACKET_HUB_VERSION:'5',
        SELF_PAID_VOUCHER_CLAIMS_ENABLED:'true',CLAIM_TRANSACTION_STATE_FILE:path.join(directory,'state.json'),
        MIN_RELAYER_BALANCE_WEI:'1000000000000000',HOST:'127.0.0.1',PORT:String(port),
        ALLOWED_ORIGINS:'http://127.0.0.1',API_RATE_LIMIT_PER_MINUTE:'1000',
        WALLET_CLAIM_RATE_LIMIT_PER_MINUTE:'100',AUTO_REFUNDS_ENABLED:'false',PRICE_PUBLISHER_ENABLED:'false'
      }});
    let ready=false;for(let i=0;i<100;i++){try{ready=(await fetch(base+'/health/live')).ok;}catch{}if(ready)break;if(child.exitCode!==null)break;await delay(100);}
    expect(ready,'local API should start without touching a mainnet RPC').to.equal(true);
  });
  after(async function () {
    if(child&&child.exitCode===null){child.kill();await Promise.race([new Promise(resolve=>child.once('exit',resolve)),delay(10000)]);}
    if(bridge)await new Promise(resolve=>bridge.close(resolve));
    if(directory)await fs.rm(directory,{recursive:true,force:true});
  });
  async function post(route, payload){const response=await fetch(base+route,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});return {status:response.status,body:await response.json()};}
  async function authorize(id,wallet,digest){
    const {body:challenge}=await post('/v1/packet/wallet-challenge',{packetId:String(id),recipient:wallet.address});
    const signature=await wallet.signTypedData({name:'TapeFlow Gasless Claim',version:'1',chainId:challenge.chainId,verifyingContract:challenge.packetHub},{WalletClaim:[{name:'packetId',type:'uint256'},{name:'recipient',type:'address'},{name:'nonce',type:'bytes32'},{name:'validUntil',type:'uint64'}]}, {packetId:id,recipient:wallet.address,nonce:challenge.nonce,validUntil:challenge.validUntil});
    return post('/v1/packet/claim-wallet',{packetId:String(id),recipient:wallet.address,nonce:challenge.nonce,signature,...(digest?{passwordDigest:digest}:{})});
  }
  it('funded platform pays Gas without opening a user transaction', async function () {
    const result=await authorize(1,first);expect(result.status).to.equal(200);
    expect(result.body.delivery).to.equal('sponsored');expect(result.body.hash).to.match(/^0x[0-9a-f]{64}$/i);
    expect(await hub.claimedAddress(1,first.address)).to.equal(true);
  });
  it('empty platform wallet still issues usable website vouchers for all four kinds', async function () {
    await network.provider.send('hardhat_setBalance',[relay.address,'0x0']);
    const health=await (await fetch(base+'/health/ready')).json();
    expect(health.ready).to.equal(false);expect(health.voucherReady).to.equal(true);
    for(const [id,kind,digest] of [[1,0,null],[2,1,null],[3,2,null],[4,3,ethers.id('correct password')]]){
      const result=await authorize(id,second,digest);expect(result.status).to.equal(200);expect(result.body.delivery).to.equal('self-paid');expect(result.body.hash).to.equal(undefined);
      expect(await hub.claimedAddress(id,second.address)).to.equal(false);
      const context={ethers,chainId:health.chainId,hub:await hub.getAddress(),packetId:id,recipient:second.address,kind,generation:'v5',passwordDigest:digest,authorizer:creator.address};
      expect(()=>claims.validateSelfPaidClaim({...result.body,recipient:first.address},context)).to.throw();
      expect(()=>claims.validateSelfPaidClaim({...result.body,transaction:{...result.body.transaction,value:'1'}},context)).to.throw();
      expect(()=>claims.validateSelfPaidClaim({...result.body,chainId:context.chainId+1},context)).to.throw();
      expect(()=>claims.validateSelfPaidClaim({...result.body,transaction:{...result.body.transaction,to:first.address}},context)).to.throw();
      expect(()=>claims.validateSelfPaidClaim({...result.body,functionName:'approve'},context)).to.throw();
      expect(()=>claims.validateSelfPaidClaim({...result.body,voucher:{...result.body.voucher,recipient:first.address}},context)).to.throw();
      const request=claims.validateSelfPaidClaim(result.body,context);
      await (await second.sendTransaction(request)).wait();
      expect(await hub.claimedAddress(id,second.address)).to.equal(true);
      let rejected=false;try{await (await second.sendTransaction(request)).wait();}catch{rejected=true;}
      expect(rejected,'used voucher must not pay twice').to.equal(true);
    }
  });
  it('wrong passwords and wrong directed recipients cannot obtain fallback vouchers', async function () {
    const password=await authorize(4,first,ethers.id('wrong password'));expect(password.status).to.equal(409);expect(password.body.error).to.equal('password_incorrect');
    const now=(await ethers.provider.getBlock('latest')).timestamp;
    await hub.createDirectedPacket(ethers.ZeroAddress,second.address,100n,now+3600,ethers.id('wrong recipient test'),{value:101n});
    const directed=await authorize(5,first);expect(directed.status).to.equal(409);expect(directed.body.error).to.equal('directed_recipient_mismatch');
  });
  it('replenishing the platform wallet restores sponsorship without a contract change', async function () {
    await network.provider.send('hardhat_setBalance',[relay.address,'0x8AC7230489E80000']);
    const result=await authorize(1,creator);expect(result.status).to.equal(200);expect(result.body.delivery).to.equal('sponsored');
  });
});
