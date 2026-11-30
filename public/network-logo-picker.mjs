// Header display only. The existing select/change handler still performs switching.
const CHAINS={bsc:{name:'BSC',detail:'BNB Smart Chain · 56',logo:'./assets/chain-bsc.png'},xlayer:{name:'X Layer',detail:'X Layer Mainnet · 196',logo:'./assets/chain-xlayer.svg'}};
const LABELS={'zh-CN':'选择网络',en:'Select network',ko:'네트워크 선택'};
export function enhanceNetworkPicker(select=document.getElementById('network-select')){
  if(!select||select.dataset.logoPicker==='ready')return;
  const root=document.createElement('div');root.className='network-logo-picker';root.setAttribute('data-i18n-skip','');
  const trigger=document.createElement('button');trigger.type='button';trigger.id='network-logo-trigger';trigger.className='network-logo-trigger';trigger.setAttribute('role','combobox');trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls','network-logo-list');
  const popup=document.createElement('div');popup.id='network-logo-list';popup.className='network-logo-menu';popup.setAttribute('role','listbox');popup.hidden=true;
  select.before(root);root.append(select,trigger,popup);select.classList.add('network-logo-native');select.tabIndex=-1;select.setAttribute('aria-hidden','true');select.dataset.logoPicker='ready';
  document.querySelector('label[for="network-select"]')?.setAttribute('for',trigger.id);
  let open=false,active=0;
  const label=()=>LABELS[document.documentElement.lang]||LABELS['zh-CN'];
  function node(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
  function logo(chain){const n=node('span',undefined,'network-logo-icon');n.setAttribute('aria-hidden','true');const fallback=node('span',chain.name.slice(0,1),'network-logo-fallback');n.append(fallback);const img=node('img');img.src=chain.logo;img.alt='';img.width=22;img.height=22;img.onload=()=>n.classList.add('loaded');img.onerror=()=>img.remove();n.append(img);return n;}
  function close(focus=false){open=false;popup.hidden=true;trigger.setAttribute('aria-expanded','false');trigger.removeAttribute('aria-activedescendant');root.classList.remove('is-open');if(focus)trigger.focus({preventScroll:true});}
  function mark(index){const rows=[...popup.children];if(!rows.length)return;active=Math.max(0,Math.min(index,rows.length-1));rows.forEach((row,i)=>row.classList.toggle('keyboard-active',i===active));trigger.setAttribute('aria-activedescendant',rows[active].id);}
  function show(){if(select.disabled)return;sync();open=true;popup.hidden=false;root.classList.add('is-open');trigger.setAttribute('aria-expanded','true');mark(select.selectedIndex);}
  function choose(index){const option=select.options[index];if(!option||option.disabled||select.disabled)return;const previous=select.value;select.value=option.value;close(true);sync();if(previous!==select.value){select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));}}
  function sync(){const current=CHAINS[select.value];trigger.disabled=select.disabled||!current;trigger.setAttribute('aria-label',label()+(current?': '+current.name:''));popup.setAttribute('aria-label',label());if(select.disabled)close();trigger.replaceChildren();
    if(current)trigger.append(logo(current),node('b',current.name),node('span','⌄','network-logo-chevron'));popup.replaceChildren();
    [...select.options].forEach((option,index)=>{const chain=CHAINS[option.value];if(!chain)return;const row=node('button',undefined,'network-logo-option');row.type='button';row.tabIndex=-1;row.id='network-logo-option-'+index;row.dataset.value=option.value;row.setAttribute('role','option');row.setAttribute('aria-selected',String(option.value===select.value));row.disabled=select.disabled||option.disabled;
      const copy=node('span',undefined,'network-logo-copy');copy.append(node('b',chain.name),node('small',chain.detail));const check=node('span',option.value===select.value?'✓':'','network-logo-check');check.setAttribute('aria-hidden','true');row.append(logo(chain),copy,check);row.addEventListener('pointerdown',e=>e.preventDefault());row.addEventListener('click',e=>{e.preventDefault();choose(index);});popup.append(row);
    });if(open)mark(active);
  }
  trigger.addEventListener('click',()=>open?close():show());
  trigger.addEventListener('keydown',event=>{const key=event.key;if(key==='Tab'){close();return;}if(key==='Escape'){if(open){event.preventDefault();event.stopPropagation();close();}return;}if(['ArrowDown','ArrowUp','Home','End'].includes(key)){event.preventDefault();const wasOpen=open;if(!open)show();if(!open)return;mark(key==='Home'?0:key==='End'?select.options.length-1:wasOpen?active+(key==='ArrowDown'?1:-1):select.selectedIndex);return;}if(key==='Enter'||key===' '){event.preventDefault();open?choose(active):show();}else if(key.toLowerCase()==='b'||key.toLowerCase()==='x'){event.preventDefault();if(!open)show();const i=[...select.options].findIndex(o=>o.value.startsWith(key.toLowerCase()));if(i>=0)mark(i);}});
  document.addEventListener('pointerdown',event=>{if(open&&!root.contains(event.target))close();});root.addEventListener('focusout',()=>queueMicrotask(()=>{if(open&&!root.contains(document.activeElement))close();}));
  select.addEventListener('input',sync);select.addEventListener('change',sync);new MutationObserver(sync).observe(select,{attributes:true,childList:true,subtree:true,attributeFilter:['disabled','selected','value']});new MutationObserver(sync).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});sync();return Object.freeze({sync,close});
}
if(typeof document!=='undefined'){
  // Wait until the application has installed the original wallet-aware handler.
  const splash=document.getElementById('splash');
  if(splash&&!splash.classList.contains('hide')){const observer=new MutationObserver(()=>{if(splash.classList.contains('hide')){observer.disconnect();enhanceNetworkPicker();}});observer.observe(splash,{attributes:true,attributeFilter:['class']});}else enhanceNetworkPicker();
}
