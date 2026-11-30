// Display adapter only: original selects retain values, options and listeners.
import {packetTokenIdentity} from './packet-token-picker.mjs?release=20261015-token-logos';
const ZERO = '0x0000000000000000000000000000000000000000';
const NATIVE = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
const COPY = {
  'zh-CN': {label:'币种',choose:'选择',native:'原生币',custom:'自定义代币'},
  en: {label:'Currency',choose:'Choose',native:'Native coin',custom:'Custom token'},
  ko: {label:'토큰',choose:'선택',native:'네이티브 코인',custom:'사용자 지정 토큰'},
};
export function currencyIdentity(chainId, value, label, privacyAssets = []) {
  // Privacy selects use POOL addresses, not token addresses. Resolve the icon
  // from the existing configuration without ever changing the option value.
  const pool = privacyAssets.find(a => String(a.pool).toLowerCase() === String(value).toLowerCase());
  const address = pool ? String(pool.asset).toLowerCase() === NATIVE ? ZERO : pool.asset : value;
  return packetTokenIdentity(chainId,address,label);
}
export function enhanceCurrencyPicker(select) {
  if (!select || select.id === 'packet-token' || select.dataset.assetPicker === 'ready') return;
  const id = select.id;
  if (!id) return;
  const label = select.closest('label');
  const root = document.createElement('div');
  root.className = 'asset-token-picker';
  root.setAttribute('data-i18n-skip','');
  const trigger = document.createElement('button');
  trigger.type = 'button'; trigger.id = id + '-icon-trigger'; trigger.className = 'asset-token-trigger';
  trigger.setAttribute('role','combobox'); trigger.setAttribute('aria-haspopup','listbox');
  trigger.setAttribute('aria-expanded','false'); trigger.setAttribute('aria-autocomplete','none');
  const menu = document.createElement('div');
  menu.id = id + '-icon-list'; menu.className = 'asset-token-menu';
  menu.setAttribute('role','listbox'); menu.hidden = true;
  trigger.setAttribute('aria-controls',menu.id);
  select.before(root); root.append(select,trigger,menu);
  select.classList.add('asset-token-native'); select.tabIndex = -1;
  select.setAttribute('aria-hidden','true'); select.dataset.assetPicker = 'ready';
  if (label) label.htmlFor = trigger.id;
  let open = false, active = -1, search = '', searchTime = 0;
  const words = () => COPY[document.documentElement.lang] || COPY['zh-CN'];
  const chainId = () => Number(document.getElementById('chain')?.value || window.TAPEFLOW_X_CONFIG?.chainId || 0);
  const chainName = () => chainId() === 56 ? 'BSC' : chainId() === 196 ? 'X Layer' : String(chainId());
  const baseLabel = () => label?.querySelector(':scope > span')?.textContent.trim() || select.getAttribute('aria-label') || words().label;
  const options = () => [...select.options];
  const disabled = option => option.disabled || option.closest('optgroup')?.disabled;
  const identity = option => currencyIdentity(chainId(),option.value,option.label,
    id === 'privacy-asset-select' ? window.TAPEFLOW_X_CONFIG?.privacyAssets || [] : []);
  function node(tag, text, cls) {
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }
  function icon(asset) {
    const holder = node('span',undefined,'asset-token-icon'); holder.setAttribute('aria-hidden','true');
    holder.append(node('span',asset.symbol.slice(0,1).toUpperCase() || '?','asset-token-fallback'));
    if (asset.logo) {
      const img = node('img'); img.src = new URL(asset.logo,import.meta.url).href;
      img.alt = ''; img.width = 30; img.height = 30; img.decoding = 'async';
      img.onload = () => holder.classList.add('has-logo');
      img.onerror = () => {img.remove(); holder.classList.remove('has-logo');};
      holder.append(img);
    }
    return holder;
  }
  function description(asset,option) {
    if (!asset.known) return words().custom + ' · ' + asset.address.slice(0,6) + '…' + asset.address.slice(-4);
    // Preserve labels such as Binance-Peg, rather than hiding provenance.
    const suffix = option.label.split(' · ').slice(1).join(' · ');
    return asset.native ? chainName() + ' · ' + words().native : suffix ? chainName() + ' · ' + suffix : chainName();
  }
  function close(focus = false) {
    open = false; menu.hidden = true; root.classList.remove('is-open','opens-up');
    trigger.setAttribute('aria-expanded','false'); trigger.removeAttribute('aria-activedescendant');
    if (focus) trigger.focus({preventScroll:true});
  }
  function position() {
    if (!open) return;
    const rect = root.getBoundingClientRect(), dialog = root.closest('dialog[open]')?.getBoundingClientRect();
    const top = Math.max(8,dialog ? dialog.top + 8 : 8);
    const bottom = Math.min(innerHeight - 8,dialog ? dialog.bottom - 8 : innerHeight - 8);
    const below = bottom - rect.bottom - 8, above = rect.top - top - 8;
    const up = below < Math.min(menu.scrollHeight,300) && above > below;
    root.classList.toggle('opens-up',up);
    menu.style.maxHeight = Math.max(48,Math.min(300,up ? above : below)) + 'px';
  }
  function activate(index) {
    const option = select.options[index], rows = [...menu.children];
    if (!option || disabled(option)) return;
    active = index;
    rows.forEach((row,i) => row.classList.toggle('keyboard-active',i === active));
    trigger.setAttribute('aria-activedescendant',rows[active].id);
    // Scroll only the popup, never jump the business page or an open dialog.
    if (open) {
      const row = rows[active], bottom = row.offsetTop + row.offsetHeight;
      if (row.offsetTop < menu.scrollTop) menu.scrollTop = row.offsetTop;
      else if (bottom > menu.scrollTop + menu.clientHeight) menu.scrollTop = bottom - menu.clientHeight;
    }
  }
  function move(direction,edge) {
    const enabled = options().map((o,i) => disabled(o) ? -1 : i).filter(i => i >= 0);
    if (!enabled.length) return;
    let index = edge === 'first' ? 0 : edge === 'last' ? enabled.length - 1 : enabled.indexOf(active) + direction;
    index = Math.max(0,Math.min(enabled.length - 1,index)); activate(enabled[index]);
  }
  function choose(index) {
    const option = select.options[index];
    if (!option || disabled(option) || select.disabled) return;
    if (index === select.selectedIndex) {close(true); return;}
    // The transport value is ALWAYS the original option value, never an icon's
    // token address (particularly important for the privacy pool selector).
    select.value = option.value;
    select.dispatchEvent(new Event('input',{bubbles:true}));
    select.dispatchEvent(new Event('change',{bubbles:true}));
    sync(); close(true);
  }
  function sync() {
    const selected = select.selectedOptions[0];
    trigger.disabled = select.disabled || !selected;
    trigger.setAttribute('aria-label',baseLabel() + (selected ? ': ' + identity(selected).symbol : ''));
    menu.setAttribute('aria-label',words().choose + ' ' + baseLabel());
    if (select.disabled) close();
    trigger.replaceChildren();
    if (selected) {
      const asset = identity(selected), copy = node('span',undefined,'asset-token-copy');
      copy.append(node('b',asset.symbol),node('small',description(asset,selected)));
      trigger.append(icon(asset),copy,node('span','⌄','asset-token-chevron'));
    } else trigger.append(node('span',words().choose + ' ' + baseLabel()));
    menu.replaceChildren();
    options().forEach((option,index) => {
      const asset = identity(option), row = node('button',undefined,'asset-token-option');
      row.type = 'button'; row.id = id + '-icon-option-' + index; row.tabIndex = -1;
      row.setAttribute('role','option'); row.setAttribute('aria-selected',String(index === select.selectedIndex));
      row.disabled = select.disabled || disabled(option); row.dataset.value = option.value;
      const copy = node('span',undefined,'asset-token-copy');
      copy.append(node('b',asset.symbol),node('small',description(asset,option)));
      const check = node('span',index === select.selectedIndex ? '✓' : '','asset-token-check');
      check.setAttribute('aria-hidden','true'); row.append(icon(asset),copy,check);
      row.addEventListener('pointerdown',event => event.preventDefault());
      row.addEventListener('click',event => {event.preventDefault(); event.stopPropagation(); choose(index);});
      menu.append(row);
    });
    if (open) {position(); activate(active >= 0 ? active : select.selectedIndex);}
  }
  function show() {
    if (select.disabled || !select.options.length) return;
    sync(); open = true; menu.hidden = false; root.classList.add('is-open');
    trigger.setAttribute('aria-expanded','true'); position();
    active = select.selectedIndex; if (active < 0 || disabled(select.options[active])) move(0,'first'); else activate(active);
  }
  trigger.addEventListener('click',event => {event.preventDefault(); open ? close() : show();});
  trigger.addEventListener('keydown',event => {
    const key = event.key;
    if (key === 'Escape') {if (open) {event.preventDefault(); event.stopPropagation(); close();} return;}
    if (key === 'Tab') {close(); return;}
    if (['ArrowDown','ArrowUp','Home','End'].includes(key)) {
      event.preventDefault(); const wasOpen = open; if (!open) show(); if (!open) return;
      if (key === 'Home' || key === 'End') move(0,key === 'Home' ? 'first' : 'last');
      else if (wasOpen) move(key === 'ArrowDown' ? 1 : -1);
      return;
    }
    if (key === 'Enter' || key === ' ') {event.preventDefault(); open ? choose(active) : show(); return;}
    if (key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault(); search = Date.now() - searchTime > 700 ? key : search + key; searchTime = Date.now();
      if (!open) show();
      const index = options().findIndex(o => !disabled(o) && identity(o).symbol.toLowerCase().startsWith(search.toLowerCase()));
      if (index >= 0) activate(index);
    }
  });
  root.addEventListener('focusout',() => queueMicrotask(() => {if (open && !root.contains(document.activeElement)) close();}));
  document.addEventListener('pointerdown',event => {if (open && !root.contains(event.target)) close();});
  select.addEventListener('input',sync); select.addEventListener('change',sync);
  select.form?.addEventListener('reset',() => setTimeout(() => {close(); sync();},0));
  new MutationObserver(sync).observe(select,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['disabled','selected','value','label']});
  new MutationObserver(sync).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  const page = select.closest('.page');
  if (page) new MutationObserver(() => {if (!page.classList.contains('active')) close(); sync();}).observe(page,{attributes:true,attributeFilter:['class']});
  select.closest('dialog')?.addEventListener('close',() => close());
  document.getElementById('chain')?.addEventListener('change',() => {close(); sync();});
  window.addEventListener('resize',position); window.addEventListener('scroll',position,true);
  sync(); return Object.freeze({sync,close});
}
export function enhanceCurrencyPickers() {
  document.querySelectorAll('select[data-token-select],#privacy-asset-select,#rule-token').forEach(enhanceCurrencyPicker);
}
if (typeof document !== 'undefined') enhanceCurrencyPickers();
