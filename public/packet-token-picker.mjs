// Display-only enhancement. The existing select remains the form's source of truth.
const ZERO='0x0000000000000000000000000000000000000000';
const LOGOS={
  56:{[ZERO]:['BNB','BNB','./assets/token-bnb.png'],'0x5ce033b2bfca3af30b3e8c8457deaf776a8b695a':['BEM','BEM','./assets/bem-token.png'],'0x55d398326f99059ff775485246999027b3197955':['USDT','Tether USD','./assets/token-usdt.png']},
  196:{[ZERO]:['OKB','OKB','./assets/token-okb.png'],'0x60e62efa9405d6873c5deabd4e6cc91c25363952':['BEM','BEM','./assets/bem-token.png'],'0x1e4a5963abfd975d8c9021ce480b42188849d41d':['USDT','Tether USD','./assets/token-usdt.png']}
};
const TEXT={
  'zh-CN':{label:'红包币种',choose:'选择红包币种',native:'原生币',custom:'自定义代币',selected:'已选择'},
  en:{label:'Packet currency',choose:'Choose packet currency',native:'Native coin',custom:'Custom token',selected:'Selected'},
  ko:{label:'선물 토큰',choose:'선물 토큰 선택',native:'네이티브 코인',custom:'사용자 지정 토큰',selected:'선택됨'}
};
export function packetTokenIdentity(chainId,value,label='TOKEN') {
  const address=String(value).toLowerCase(),known=LOGOS[chainId]?.[address];
  return known?{address,symbol:known[0],name:known[1],logo:known[2],native:address===ZERO,known:true}:{address,symbol:String(label).split(' · ')[0].slice(0,48),name:'',logo:null,native:false,known:false};
}
export function enhancePacketTokenPicker({select=document.getElementById('packet-token'),config=window.TAPEFLOW_X_CONFIG}={}){
  if(!select||select.dataset.tokenPicker==='ready')return;
  const root=document.createElement('div');root.className='packet-token-picker';root.setAttribute('data-i18n-skip','');
  const trigger=document.createElement('button');trigger.type='button';trigger.className='packet-token-trigger';trigger.id='packet-token-picker-trigger';
  trigger.setAttribute('role','combobox');trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls','packet-token-picker-list');trigger.setAttribute('aria-autocomplete','none');
  const popup=document.createElement('div');popup.id='packet-token-picker-list';popup.className='packet-token-menu';popup.setAttribute('role','listbox');popup.hidden=true;
  select.before(root);root.append(select,trigger,popup);select.classList.add('packet-token-native');select.tabIndex=-1;select.setAttribute('aria-hidden','true');select.dataset.tokenPicker='ready';
  const label=select.closest('label');if(label)label.htmlFor=trigger.id;
  let open=false,active=-1,search='',searchTime=0,selectedValue=select.value;
  const words=()=>TEXT[document.documentElement.lang]||TEXT['zh-CN'];
  function node(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
  function identity(option){return packetTokenIdentity(config.chainId,option.value,option.textContent);}
  function icon(asset){const holder=node('span',undefined,'packet-token-icon');holder.setAttribute('aria-hidden','true');
    const fallback=node('span',asset.symbol.slice(0,1).toUpperCase()||'?', 'packet-token-fallback');holder.append(fallback);
    if(asset.logo){const img=node('img');img.src=asset.logo;img.alt='';img.width=32;img.height=32;img.decoding='async';img.onload=()=>holder.classList.add('has-logo');img.onerror=()=>{img.remove();holder.classList.remove('has-logo');};holder.append(img);}return holder;
  }
  function rows(){return [...popup.querySelectorAll('[role="option"]')];}
  function position(){if(!open)return;const rect=root.getBoundingClientRect(),height=Math.min(popup.scrollHeight,300),below=innerHeight-rect.bottom-80;root.classList.toggle('opens-up',below<height&&rect.top>below);}
  function focusActive(index){const list=rows();if(!list.length)return;active=Math.max(0,Math.min(index,list.length-1));list.forEach((row,i)=>row.classList.toggle('keyboard-active',i===active));trigger.setAttribute('aria-activedescendant',list[active].id);if(open)list[active].scrollIntoView({block:'nearest'});}
  function close(focus=false){open=false;popup.hidden=true;root.classList.remove('is-open','opens-up');trigger.setAttribute('aria-expanded','false');trigger.removeAttribute('aria-activedescendant');if(focus)trigger.focus({preventScroll:true});}
  function show(){if(select.disabled||!select.options.length)return;sync();open=true;popup.hidden=false;root.classList.add('is-open');trigger.setAttribute('aria-expanded','true');position();focusActive(select.selectedIndex);}
  function choose(index){const option=select.options[index];if(!option||option.disabled||select.disabled)return;
    select.value=option.value;selectedValue=select.value;
    // Preserve the existing amount/fee calculation and custom-token handling.
    select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));sync();close(true);
  }
  function sync(){const w=words(),options=[...select.options],selected=select.selectedOptions[0];
    trigger.disabled=select.disabled||!selected;trigger.setAttribute('aria-label',w.label+(selected?': '+identity(selected).symbol:''));popup.setAttribute('aria-label',w.choose);
    if(select.disabled)close();
    trigger.replaceChildren();
    if(selected){const asset=identity(selected),copy=node('span',undefined,'packet-token-selected-copy');copy.append(node('b',asset.symbol));
      const chain=config.chainId===56?'BSC':'X Layer';copy.append(node('small',asset.native?chain+' · '+w.native:chain));trigger.append(icon(asset),copy,node('span','⌄','packet-token-chevron'));
    }else trigger.append(node('span',w.choose));
    popup.replaceChildren();
    options.forEach((option,index)=>{const asset=identity(option),row=node('button',undefined,'packet-token-option');row.type='button';row.id='packet-token-option-'+index;row.tabIndex=-1;row.setAttribute('role','option');row.setAttribute('aria-selected',String(option.value===select.value));row.dataset.value=option.value;row.disabled=select.disabled||option.disabled;
      const copy=node('span',undefined,'packet-token-option-copy');copy.append(node('b',asset.symbol),node('small',asset.native?w.native:asset.known?asset.name:w.custom+' · '+asset.address.slice(0,6)+'…'+asset.address.slice(-4)));
      const check=node('span',option.value===select.value?'✓':'','packet-token-check');check.setAttribute('aria-hidden','true');row.append(icon(asset),copy,check);row.addEventListener('pointerdown',event=>event.preventDefault());row.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();choose(index);});popup.append(row);
    });
    selectedValue=select.value;if(open){position();focusActive(active<0?select.selectedIndex:active);}
  }
  trigger.addEventListener('click',event=>{event.preventDefault();open?close():show();});
  trigger.addEventListener('keydown',event=>{
    const key=event.key;
    if(key==='Escape'){if(open){event.preventDefault();event.stopPropagation();close();}return;}
    if(key==='Tab'){close();return;}
    if(['ArrowDown','ArrowUp','Home','End'].includes(key)){event.preventDefault();const wasOpen=open;if(!open)show();if(!open)return;focusActive(key==='Home'?0:key==='End'?select.options.length-1:wasOpen?active+(key==='ArrowDown'?1:-1):select.selectedIndex);return;}
    if(key==='Enter'||key===' '){event.preventDefault();open?choose(active):show();return;}
    if(key.length===1&&!event.ctrlKey&&!event.altKey&&!event.metaKey){event.preventDefault();search=Date.now()-searchTime>700?key:search+key;searchTime=Date.now();if(!open)show();const index=[...select.options].findIndex(option=>identity(option).symbol.toLowerCase().startsWith(search.toLowerCase()));if(index>=0)focusActive(index);}
  });
  root.addEventListener('focusout',()=>queueMicrotask(()=>{if(open&&!root.contains(document.activeElement))close();}));
  document.addEventListener('pointerdown',event=>{if(open&&!root.contains(event.target))close();});
  select.addEventListener('change',sync);select.addEventListener('input',sync);
  select.form?.addEventListener('reset',()=>setTimeout(()=>{close();sync();},0));
  new MutationObserver(sync).observe(select,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','selected','value','label']});
  new MutationObserver(sync).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  new MutationObserver(()=>{if(select.closest('.page')&&!select.closest('.page').classList.contains('active'))close();else if(selectedValue!==select.value)sync();}).observe(select.closest('.page')||root,{attributes:true,attributeFilter:['class']});
  window.addEventListener('resize',position);sync();return Object.freeze({sync,close});
}
if(typeof document!=='undefined')enhancePacketTokenPicker();
