import {archiveProvider} from './archive-provider.mjs';
const E=window.ethers,el=id=>document.getElementById(id),same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
const plan=await(await fetch('./plan.json',{cache:'no-store'})).json();
const expectedAddress='0x382e86E61b8C3aD6c32b8EEfdF81C5E9819703e6',key='tapeflow.escrow-deploy.20261010.',records=new Map();let busy=false;
if(plan.schema!=='tapeflow.escrow-deployment-plan.v1'||!same(plan.defaultArbiter,expectedAddress)||!same(plan.feeRecipient,expectedAddress))throw new Error('部署计划中的已确认地址不匹配');
el('approved-address').textContent=expectedAddress;
function create(tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n}
function data(mode){const p=plan.packages[mode];if(!p||E.keccak256(p.bytecode)!==p.creationHash||p.runtimeBytes>24576)throw new Error('部署包摘要或合约大小不匹配');return p.bytecode+new E.Interface(p.abi).encodeDeploy([plan.defaultArbiter,E.ZeroHash,plan.feeRecipient]).slice(2)}
function save(id,r){localStorage.setItem(key+id,JSON.stringify(r));records.set(id,r);renderSummary()}
function renderSummary(){const all=[...records.values()].filter(r=>r.status==='verified');el('download').disabled=all.length!==4;el('summary').textContent=all.length+' / 4 个合约已通过双节点核验。'+(all.length===4?' 请下载凭证交回，不要自行改写配置。':'')}
async function verify(chainId,mode,r){
  if(!r?.transactionHash)throw new Error('没有交易哈希。请从钱包活动记录复制哈希后查询；不会再次部署。');
  let result;for(const url of plan.chains[chainId].rpcUrls){const p=archiveProvider(E,url);try{
    if(Number((await p.getNetwork()).chainId)!==chainId)throw new Error('核验节点网络不匹配');
    const tx=await p.getTransaction(r.transactionHash),receipt=await p.getTransactionReceipt(r.transactionHash);
    if(!tx||!receipt)throw new Error('交易仍待确认或节点尚未同步，请稍后查询。');
    if(receipt.status!==1)throw new Error('部署交易失败；保留凭证供核对，不自动重发。');
    if(await receipt.confirmations()<3)throw new Error('还需等待至少 3 个区块确认。');
    if(tx.to!==null||!same(tx.data,data(mode))||!same(tx.from,r.deployer)||tx.nonce!==r.nonce||!same(receipt.contractAddress,r.address))throw new Error('部署交易身份、创建字节码、nonce 或地址不匹配');
    const block=await p.getBlock(receipt.blockNumber),code=await p.getCode(r.address,receipt.blockNumber),c=new E.Contract(r.address,plan.packages[mode].abi,p),opts={blockTag:receipt.blockNumber};
    if(!block||block.hash!==receipt.blockHash||code==='0x'||!same(await c.defaultArbiter(opts),plan.defaultArbiter)||!same(await c.FEE_RECIPIENT(opts),plan.feeRecipient))throw new Error('部署区块、代码或不可变地址不匹配');
    for(const capability of ['supportsMutualRefund','supportsPartialRefund','supportsMutualSettlement',...(mode==='double'?['supportsDoubleEscrow']:[])])if(!await c[capability](opts))throw new Error('合约缺少完整担保能力');
    const proof={codeHash:E.keccak256(code),deploymentBlock:receipt.blockNumber,deploymentBlockHash:receipt.blockHash};
    if(result&&(result.codeHash!==proof.codeHash||result.deploymentBlockHash!==proof.deploymentBlockHash))throw new Error('两个节点的部署区块或代码不一致');result=proof;
  }finally{await p.destroy()}}
  return {...r,...result,status:'verified',verifiedAt:new Date().toISOString()};
}
function action(fn,status){return async()=>{if(busy)return;busy=true;document.querySelectorAll('button').forEach(b=>b.disabled=true);try{await fn()}catch(e){status.textContent=e.shortMessage||e.message||'操作未完成'}finally{busy=false;document.querySelectorAll('button').forEach(b=>b.disabled=false);renderSummary()}}}
for(const chainId of [56,196])for(const mode of ['single','double']){
  const id=chainId+':'+mode,section=create('section'),title=create('h2',plan.chains[chainId].name+' · '+(mode==='single'?'单压担保':'双压担保')),status=create('p');status.className='status';
  try{const old=JSON.parse(localStorage.getItem(key+id)||'null');if(old){if(old.chainId!==chainId||old.mode!==mode||old.contract!==plan.packages[mode].contract||!same(old.defaultArbiter,plan.defaultArbiter)||!same(old.feeRecipient,plan.feeRecipient))throw new Error('本浏览器旧凭证与当前计划不匹配');records.set(id,{...old,status:old.status==='verified'?'needs-verification':old.status});status.textContent=old.status==='verified'?'已有核验记录，请再查询确认：'+old.address:'有待恢复的部署记录，请先查询，不要重复部署。'}}catch(e){status.textContent=e.message;records.set(id,{status:'blocked'})}
  const published=plan.deployments?.find(r=>r.chainId===chainId&&r.mode===mode);
  if(published){if(published.contract!==plan.packages[mode].contract||!same(published.defaultArbiter,expectedAddress)||!same(published.feeRecipient,expectedAddress))throw Error('公开部署凭证不匹配');const old=records.get(id);if(old?.address&&!same(old.address,published.address))throw Error('浏览器部署凭证与已发布合约冲突，请核对，禁止重复部署');records.set(id,{...published,status:'published'});status.textContent='已部署：'+published.address+'。无需再次部署；可重新做只读核验。';status.classList.add('ready')}
  const label=create('label'),check=create('input');check.type='checkbox';label.append(check,document.createTextNode(' 我确认在 '+plan.chains[chainId].name+' 部署新合约，并已核对默认仲裁／收款地址和钱包交易费用。'));
  const deploy=create('button','连接钱包并确认部署');deploy.className='primary';
  deploy.onclick=action(async()=>{
    if(records.has(id))throw new Error('已有部署记录或不确定的交易，请先查询恢复；不会重复部署。');
    if(!check.checked)throw new Error('请先勾选本步确认项。');if(!window.ethereum)throw new Error('请在安装了真实钱包扩展的浏览器打开此页面。');
    const p=new E.BrowserProvider(window.ethereum);await p.send('eth_requestAccounts',[]);if(Number((await p.getNetwork()).chainId)!==chainId)throw new Error('请在钱包中切换到 '+plan.chains[chainId].name+'，再点击部署。');
    const signer=await p.getSigner(),deployer=await signer.getAddress(),nonce=await p.getTransactionCount(deployer,'pending');if(nonce!==await p.getTransactionCount(deployer,'latest'))throw new Error('当前钱包已有待确认交易，请先处理，避免 nonce 冲突。');
    const creation=data(mode),gas=await signer.estimateGas({data:creation}),fees=await p.getFeeData(),price=fees.maxFeePerGas||fees.gasPrice;if(!price)throw new Error('无法核对 Gas 费用。');
    const gasLimit=gas*120n/100n,maximum=gasLimit*price;if(await p.getBalance(deployer)<maximum)throw new Error('对应链原生币不足以支付部署 Gas。');
    status.textContent='预估 Gas 上限：'+E.formatEther(maximum)+' '+plan.chains[chainId].symbol+'。请核对钱包弹窗中的实际费用。';
    const r={chainId,mode,contract:plan.packages[mode].contract,defaultArbiter:plan.defaultArbiter,feeRecipient:plan.feeRecipient,deployer,nonce,address:E.getCreateAddress({from:deployer,nonce}),status:'unknown',startedAt:new Date().toISOString()};save(id,r);
    let tx;try{tx=await signer.sendTransaction({data:creation,nonce,gasLimit})}catch(e){if(e.code==='ACTION_REJECTED'||e.code===4001){localStorage.removeItem(key+id);records.delete(id)}throw e}
    r.transactionHash=tx.hash;r.status='pending';save(id,r);status.textContent='已提交：'+tx.hash+'。等待 3 个确认，可关闭后回来查询。';
    await tx.wait(3);const v=await verify(chainId,mode,r);save(id,v);status.textContent='已通过双节点核验：'+v.address;status.classList.add('ready');
  },status);
  const hashLabel=create('label','恢复交易哈希（仅结果不明或需要查询时填写）'),hash=create('input');hash.type='text';hash.placeholder='0x…';hashLabel.append(hash);
  const resume=create('button','查询／恢复已提交交易');resume.onclick=action(async()=>{const r=records.get(id);if(!r||!r.deployer)throw new Error('本浏览器没有此步的完整部署记录，请使用原浏览器。');if(hash.value.trim()){if(!/^0x[0-9a-f]{64}$/i.test(hash.value.trim()))throw new Error('无效交易哈希');r.transactionHash=hash.value.trim();save(id,r)}const v=await verify(chainId,mode,r);save(id,v);status.textContent='已通过双节点核验：'+v.address;status.classList.add('ready')},status);
  if(published){deploy.hidden=true;label.hidden=true;hashLabel.hidden=true;resume.textContent='重新核验已部署合约（只读）'}
  section.append(title,create('small',plan.packages[mode].contract+' · 运行时代码 '+plan.packages[mode].runtimeBytes+' 字节'),label,deploy,resume,hashLabel,status);el('steps').append(section);
}
el('download').onclick=()=>{const deployments=[...records.values()].filter(r=>r.status==='verified');if(deployments.length!==4)return;const manifest={schema:'tapeflow.escrow-mainnet-release.v1',release:plan.release,deployments},url=URL.createObjectURL(new Blob([JSON.stringify(manifest,null,2)],{type:'application/json'})),a=create('a');a.href=url;a.download='tapeflow-single-double-mainnet-deployment.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
el('global-status').textContent=plan.deployments?'四份公开部署凭证已加载。请勿重复部署；下一步进入验收页登记仲裁公钥。':'部署计划已读取。每一步均需你主动点击并在钱包里确认。';renderSummary();
