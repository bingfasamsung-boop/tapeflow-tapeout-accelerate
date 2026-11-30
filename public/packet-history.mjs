// Read-only on-chain history. No wallet RPC, signatures, secrets or persistent index.
export const HISTORY_ABI = [
  'function nextPacketId() view returns(uint256)',
  'function packets(uint256) view returns(address creator,address token,address directedTo,uint128 remaining,uint96 amountPerClaim,uint64 deadline,uint64 createdBlock,uint32 maxClaims,uint32 claimCount,uint8 kind,bytes32 secretHash,bytes32 randomSeed,bytes32 passwordSalt,bytes32 metadataHash)',
  'event PacketCreated(uint256 indexed packetId,address indexed creator,address indexed token,uint8 kind,uint256 total,uint256 serviceFee,uint32 maxClaims,uint64 deadline,bytes32 metadataHash)'
];
const generations = [['v6','packetV6'],['v5','packetV5'],['v4','packetV2'],['v3','packetLegacyV3']];
const lower = value => String(value).toLowerCase();
export function packetHistoryStatus(p, now) {
  if (p.remaining === 0n) return Number(p.claimCount) >= Number(p.maxClaims) ? 'full' : 'refunded';
  if (Number(p.deadline) < now) return 'expired';
  if (Number(p.kind) === 2 && /^0x0{64}$/.test(p.randomSeed)) return 'pending';
  return 'active';
}
export class PacketHistoryReader {
  constructor({ethers, config, getTokens = () => config.tokens || [], providers}) {
    this.E = ethers; this.cfg = config; this.getTokens = getTokens;
    this.iface = new ethers.Interface(HISTORY_ABI); this.tokens = new Map();this.blocks=new Map();this.receipts=new Map();
    const urls = [...new Set(config.rpcUrls)];
    this.providers = providers || urls.map(url => {
      const request = new ethers.FetchRequest(url); request.timeout = 8000;
      // BSC public RPC rejects eth_getLogs inside a JSON-RPC batch.
      return new ethers.JsonRpcProvider(request, config.chainId, {batchMaxCount:1});
    });
  }
  async read(operation) {
    let last;
    for (const provider of this.providers) {
      try {
        const network = await provider.getNetwork();
        if (Number(network.chainId) !== this.cfg.chainId) throw Error('Wrong chain');
        return await operation(provider);
      } catch (error) { last = error; }
    }
    throw last || Error('RPC unavailable');
  }
  async call(address, name, args, blockTag) {
    const data = this.iface.encodeFunctionData(name,args);
    const raw = await this.read(p => p.call({to:address,data,blockTag}));
    return this.iface.decodeFunctionResult(name,raw);
  }
  async start(wallet) {
    if (!this.E.isAddress(wallet)) throw Error('Invalid wallet');
    const block = await this.read(async p => p.getBlock(await p.getBlockNumber()));
    if (!block) throw Error('Block unavailable');
    const seen = new Set(), sources = [];
    for (const [generation,key] of generations) {
      const address = this.cfg.contracts[key];
      if (!this.E.isAddress(address || '') || address === this.E.ZeroAddress || seen.has(lower(address))) continue;
      seen.add(lower(address));
      const [next] = await this.call(address,'nextPacketId',[],block.number);
      if (next < 1n) throw Error('Invalid packet counter');
      sources.push({generation,address,cursor:next-1n});
    }
    if (!sources.length) throw Error('No packet contracts');
    return {wallet:lower(wallet),block:block.number,now:block.timestamp,sources,records:[],scanned:0};
  }
  async asset(address) {
    const known = [{address:this.E.ZeroAddress,symbol:this.cfg.nativeCurrency.symbol,decimals:18},...this.getTokens()].find(t=>lower(t.address)===lower(address));
    if (known) return known;
    if (!this.tokens.has(lower(address))) this.tokens.set(lower(address),(async()=>{
      try {
        const info = await this.read(async provider => {
          const token = new this.E.Contract(address,['function decimals() view returns(uint8)','function symbol() view returns(string)'],provider);
          const [decimals,symbol] = await Promise.all([token.decimals(),token.symbol()]);
          if (decimals > 255n || !symbol || symbol.length > 48) throw Error('Invalid metadata');
          return {address,decimals:Number(decimals),symbol};
        });
        return info;
      } catch { return {address,decimals:null,symbol:address.slice(0,6)+'…'+address.slice(-4)}; }
    })());
    return this.tokens.get(lower(address));
  }
  async record(state,source,id,p) {
    // Equal/password and V6 multi-directed totals are exact immutable products.
    let total = [0,3].includes(Number(p.kind)) || Number(p.kind)===1&&p.amountPerClaim>0n ? p.amountPerClaim*p.maxClaims : null;
    const parseTotal=logs=>{
      const event=logs.filter(log=>lower(log.address)===lower(source.address)).map(log=>{try{return this.iface.parseLog(log)}catch{return null}}).find(log=>log&&log.args.packetId===id&&lower(log.args.creator)===state.wallet&&lower(log.args.token)===lower(p.token));
      if(!event)throw Error('Creation event unavailable');return event.args.total;
    };
    // BSC's default RPC disables eth_getLogs. Read the creation block's matching
    // transaction receipts instead, verifying the same on-chain creation event.
    if(this.cfg.chainId===56&&total===null)try{
      const blockNumber=Number(p.createdBlock);
      if(!this.blocks.has(blockNumber))this.blocks.set(blockNumber,this.read(provider=>provider.getBlock(blockNumber,true)));
      const block=await this.blocks.get(blockNumber);if(!block||block.number!==blockNumber)throw Error('Creation block unavailable');
      const candidates=block.prefetchedTransactions.filter(tx=>lower(tx.to)===lower(source.address)||lower(tx.from)===state.wallet);
      for(const tx of candidates){
        if(!this.receipts.has(tx.hash))this.receipts.set(tx.hash,this.read(provider=>provider.getTransactionReceipt(tx.hash)));
        const receipt=await this.receipts.get(tx.hash);if(!receipt||receipt.blockNumber!==blockNumber)continue;
        try{total=parseTotal(receipt.logs);break;}catch{/* This transaction created a different packet. */}
      }
    }catch{/* Log query below may still be available on another configured RPC. */}
    // Exact one-block log query: never a large eth_getLogs range.
    if(total===null)
    try {
      const topic = this.iface.getEvent('PacketCreated').topicHash;
      total = await this.read(async provider=>{
        const logs=await provider.getLogs({address:source.address,fromBlock:Number(p.createdBlock),toBlock:Number(p.createdBlock),topics:[topic,this.E.zeroPadValue(this.E.toBeHex(id),32),this.E.zeroPadValue(state.wallet,32)]});
        return parseTotal(logs);
      });
    } catch { /* Do not invent a total when a node cannot serve historical logs. */ }
    if (total === null && [0,3].includes(Number(p.kind))) total = p.amountPerClaim * p.maxClaims;
    return {id:String(id),generation:source.generation,address:source.address,p,total,asset:await this.asset(p.token),status:packetHistoryStatus(p,state.now)};
  }
  async next(state,target=10) {
    const stop = state.records.length + target; let budget = 192;
    while (budget > 0 && state.sources.some(s=>s.cursor>0n)) {
      for (const source of state.sources) {
        if (source.cursor <= 0n) continue;
        const ids = Array.from({length:Number(source.cursor<8n?source.cursor:8n)},(_,i)=>source.cursor-BigInt(i));
        // Commit a complete batch only; failed reads never skip IDs or imply empty history.
        const packets = await Promise.all(ids.map(async id=>({id,p:await this.call(source.address,'packets',[id],state.block)})));
        const mine = packets.filter(row=>lower(row.p.creator)===state.wallet);
        const rows = await Promise.all(mine.map(row=>this.record(state,source,row.id,row.p)));
        state.records.push(...rows); source.cursor -= BigInt(ids.length); state.scanned += ids.length; budget -= ids.length;
      }
      if (state.records.length >= stop) break;
    }
    state.records.sort((a,b)=>Number(b.p.createdBlock-a.p.createdBlock)||b.generation.localeCompare(a.generation)||Number(BigInt(b.id)-BigInt(a.id)));
    return state;
  }
  destroy() { for (const p of this.providers) p.destroy?.(); }
}
const WORDS = {
  'zh-CN':{title:'我发过的红包',open:'查看',close:'收起',subtitle:'当前钱包 · 当前网络 · 链上记录',refresh:'刷新',connect:'连接钱包后，查看你发过的红包',empty:'你在当前链还没有发过红包',loading:'正在查询链上红包记录…',error:'部分记录查询失败，请重试；已显示的记录不会丢失。',retry:'重试',partial:'正在分批查询；尚未加载的记录不代表不存在。',found:'已找到',records:'条记录',more:'查看更多',scan:'继续查询更早记录',details:'查看详情',share:'复制分享链接',copied:'分享链接已复制',copyError:'复制失败，请使用详情中的分享入口',remaining:'剩余',total:'红包总额',progress:'已领取',deadline:'到期时间',block:'创建区块',readonly:'仅查询公开记录，不签名、不收取 Gas；口令不会在此展示。',metadata:'部分金额暂未读全，请刷新重试',active:'进行中',pending:'待激活',expired:'已到期',full:'已领完',refunded:'已退款',kinds:['普通红包','指定红包','随机红包','口令红包'],passwordHint:'分享链接不包含口令，请另行告知收款人。'},
  en:{title:'Packets I sent',open:'View',close:'Collapse',subtitle:'Current wallet · Current network · On-chain records',refresh:'Refresh',connect:'Connect your wallet to see packets you sent',empty:'No packets sent by this wallet on this network',loading:'Loading on-chain packets…',error:'Some records could not be loaded. Retry; displayed records are kept.',retry:'Retry',partial:'History is loaded in batches; older records may not be loaded yet.',found:'Found',records:'records',more:'Show more',scan:'Load earlier records',details:'View details',share:'Copy share link',copied:'Share link copied',copyError:'Copy failed. Open details to share.',remaining:'Remaining',total:'Packet total',progress:'Claimed',deadline:'Expires',block:'Created at block',readonly:'Public read-only lookup. No signatures or Gas. Passwords are never shown here.',metadata:'Some amounts are unavailable. Refresh to retry.',active:'Active',pending:'Awaiting activation',expired:'Expired',full:'Fully claimed',refunded:'Refunded',kinds:['Equal packet','Directed packet','Lucky packet','Password packet'],passwordHint:'This link contains no password. Send it separately.'},
  ko:{title:'내가 보낸 토큰 선물',open:'보기',close:'접기',subtitle:'현재 지갑 · 현재 네트워크 · 온체인 기록',refresh:'새로고침',connect:'지갑을 연결하면 보낸 토큰 선물을 볼 수 있습니다',empty:'현재 네트워크에서 이 지갑이 보낸 선물이 없습니다',loading:'온체인 선물 기록 조회 중…',error:'일부 기록을 조회하지 못했습니다. 다시 시도하세요. 표시된 기록은 유지됩니다.',retry:'다시 시도',partial:'기록을 나누어 조회합니다. 아직 표시되지 않은 이전 기록이 있을 수 있습니다.',found:'조회된',records:'개 기록',more:'더 보기',scan:'이전 기록 조회',details:'상세 보기',share:'공유 링크 복사',copied:'공유 링크가 복사되었습니다',copyError:'복사하지 못했습니다. 상세 화면에서 공유하세요.',remaining:'남은 금액',total:'선물 총액',progress:'수령',deadline:'만료 시간',block:'생성 블록',readonly:'공개 기록 조회만 합니다. 서명과 Gas가 필요 없으며 비밀번호는 표시하지 않습니다.',metadata:'일부 금액을 읽지 못했습니다. 새로고침하세요.',active:'진행 중',pending:'활성화 대기',expired:'만료됨',full:'모두 수령됨',refunded:'환불됨',kinds:['균등 선물','지정 선물','랜덤 선물','비밀번호 선물'],passwordHint:'링크에는 비밀번호가 없습니다. 별도로 전달하세요.'}
};
export function createPacketHistory({ethers:E,config,getWallet,getTokens,code,shareLink,openDetails,root=document.getElementById('packet-history')}) {
  const reader = new PacketHistoryReader({ethers:E,config,getTokens});
  let wallet='',state=null,epoch=0,busy=false,error=false,retryReset=false,visible=10,expanded=false,copyStatus='';
  const words=()=>WORDS[document.documentElement.lang]||WORDS['zh-CN'];
  function node(tag,text,cls) { const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n; }
  function button(text,action,cls) { const b=node('button',text,cls);b.type='button';b.onclick=action;return b; }
  function visiblePage(){return !!root.closest('[data-page="packet"].active');}
  function amount(value,asset){return value===null||asset.decimals===null?'—':E.formatUnits(value,asset.decimals)+' '+asset.symbol;}
  function complete(){return state&&state.sources.every(s=>s.cursor===0n);}
  function render() {
    const w=words();root.replaceChildren();root.setAttribute('aria-label',w.title);
    const head=node('div',undefined,'packet-history-head'),title=node('div');title.append(node('h2',w.title));
    if(expanded)title.append(node('p',w.subtitle));
    const tools=node('div',undefined,'packet-history-tools');
    if(expanded){const refresh=button(w.refresh,()=>load(true),'secondary packet-history-refresh');refresh.disabled=busy||!wallet;tools.append(refresh);}
    const toggle=button(expanded?w.close:w.open,()=>{expanded=!expanded;render();if(expanded)sync();},'secondary packet-history-toggle');
    toggle.setAttribute('aria-expanded',String(expanded));toggle.setAttribute('aria-controls','packet-history-content');tools.append(toggle);head.append(title,tools);root.append(head);
    root.setAttribute('aria-busy',String(expanded&&busy));root.classList.toggle('packet-history-collapsed',!expanded);
    if(!expanded)return;
    const content=node('div');content.id='packet-history-content';root.append(content);
    content.append(node('small',config.chainName+(wallet?' · '+wallet.slice(0,6)+'…'+wallet.slice(-4):''),'packet-history-wallet'));
    const status=node('p',undefined,'packet-history-message');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    status.textContent=!wallet?w.connect:busy?w.loading:error?w.error:!state?.records.length&&complete()?w.empty:state?w.found+' '+state.records.length+' '+w.records:'';
    if(error)status.classList.add('error');content.append(status);
    const list=node('div',undefined,'packet-history-list');
    for(const row of state?.records.slice(0,visible)||[]) {
      const card=node('article',undefined,'packet-history-item');card.dataset.packetRef=row.generation+':'+row.id;
      const top=node('div',undefined,'packet-history-item-head'),label=node('div');
      label.append(node('b',w.kinds[Number(row.p.kind)]||'TapeFlow'),node('small',code(row.id,row.generation)));
      const badge=node('span',w[row.status],'packet-history-badge '+row.status);top.append(label,badge);card.append(top);
      const stats=node('dl',undefined,'packet-history-stats');
      for(const [name,value] of [[w.total,amount(row.total,row.asset)],[w.remaining,amount(row.p.remaining,row.asset)],[w.progress,String(row.p.claimCount)+' / '+String(row.p.maxClaims)]]){const field=node('div');field.append(node('dt',name),node('dd',value));stats.append(field);}card.append(stats);
      const locale=document.documentElement.lang==='zh-CN'?'zh-CN':document.documentElement.lang==='ko'?'ko-KR':'en';
      card.append(node('small',w.deadline+' · '+new Date(Number(row.p.deadline)*1000).toLocaleString(locale),'packet-history-deadline'));
      const actions=node('div',undefined,'packet-history-actions');
      actions.append(button(w.details,()=>openDetails(row),'secondary'));
      const share=button(w.share,async()=>{try{await navigator.clipboard.writeText(shareLink(row));copyStatus='copied';}catch{copyStatus='copyError';}render();},'ghost');
      share.disabled=['refunded','full','expired','pending'].includes(row.status);actions.append(share);card.append(actions);
      if(Number(row.p.kind)===3)card.append(node('small',w.passwordHint,'packet-history-note'));
      if(row.total===null||row.asset.decimals===null)card.append(node('small',w.metadata,'packet-history-note'));
      list.append(card);
    }
    content.append(list);
    if(wallet&&!busy&&error)content.append(button(w.retry,()=>load(retryReset||!state),'secondary'));
    if(state)content.append(node('small',(document.documentElement.lang==='en'?'Snapshot block':document.documentElement.lang==='ko'?'조회 블록':'查询区块')+' · '+state.block,'packet-history-note'));
    if(state&&!complete())content.append(node('small',w.partial,'packet-history-note'));
    const hasHidden=(state?.records.length||0)>visible;
    if(wallet&&(hasHidden||state&&!complete())){const more=button(hasHidden?w.more:w.scan,()=>{if(hasHidden){visible+=10;render();}else load(false);},'packet-history-more secondary');more.disabled=busy;content.append(more);}
    if(copyStatus)content.append(node('p',w[copyStatus],'packet-history-message'));
    content.append(node('small',w.readonly,'packet-history-note'));
    root.setAttribute('aria-busy',String(busy));
  }
  async function load(reset) {
    if(busy||!wallet||!expanded)return;
    const run=++epoch,current=wallet;busy=true;error=false;retryReset=reset;copyStatus='';if(reset){reader.tokens.clear();reader.blocks.clear();reader.receipts.clear();}render();
    try {
      const next=(!reset&&state)||await reader.start(current);
      if(run!==epoch||wallet!==current)return;
      await reader.next(next,10);
      if(run!==epoch||wallet!==current)return;
      state=next;visible=reset?10:Math.max(visible,Math.min(next.records.length,visible+10));
    }catch{if(run===epoch&&wallet===current)error=true;}
    finally{if(run===epoch&&wallet===current){busy=false;render();}}
  }
  function sync() {
    const current=getWallet()||'',next=E.isAddress(current)?lower(current):'';
    if(next!==wallet){const hadWallet=Boolean(wallet);epoch++;wallet=next;state=null;busy=false;error=false;copyStatus='';visible=10;if(hadWallet)expanded=false;render();}
    if(expanded&&wallet&&!state&&!busy&&visiblePage())load(true);
  }
  new MutationObserver(()=>render()).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  render();return Object.freeze({sync,refresh:()=>{sync();if(expanded&&wallet&&!busy&&visiblePage())load(true);}});
}
