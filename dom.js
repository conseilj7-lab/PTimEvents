'use strict';
// ── Mini-DOM suffisant pour exécuter Tim Event hors navigateur ──────────────
const nodeCrypto = require('crypto');

const VOID = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);

function parseHTML(html, owner){
  const nodes = [];
  const stack = [];
  const re = /<!--[\s\S]*?-->|<(\/?)([A-Za-z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
  let last = 0, m;
  const push = n => { (stack.length ? stack[stack.length-1].childNodes : nodes).push(n); if(stack.length) n.parentNode = stack[stack.length-1]; };
  const text = t => { if(t) push(new TextNode(t, owner)); };
  while((m = re.exec(html))){
    text(html.slice(last, m.index));
    last = re.lastIndex;
    if(m[0].startsWith('<!--')) continue;
    const closing = m[1] === '/', tag = m[2].toLowerCase(), attrs = m[3] || '', self = m[4] === '/';
    if(closing){
      for(let i=stack.length-1;i>=0;i--){ if(stack[i].tagName===tag){ stack.length = i; break; } }
      continue;
    }
    const el = new Element(tag, owner);
    const ar = /([:@\w-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))|([:@\w-]+)/g;
    let a;
    while((a = ar.exec(attrs))){
      if(a[6]) el.setAttribute(a[6].toLowerCase(), '');
      else el.setAttribute(a[1].toLowerCase(), decodeEnt(a[3] !== undefined ? a[3] : a[4] !== undefined ? a[4] : a[5] || ''));
    }
    push(el);
    if(!self && !VOID.has(tag)) stack.push(el);
    if(tag === 'script' || tag === 'style'){
      const close = new RegExp('</' + tag + '\\s*>', 'i');
      const rest = html.slice(re.lastIndex);
      const mm = close.exec(rest);
      const inner = mm ? rest.slice(0, mm.index) : rest;
      el.childNodes.push(new TextNode(inner, owner));
      re.lastIndex = last = re.lastIndex + inner.length + (mm ? mm[0].length : 0);
      if(stack[stack.length-1] === el) stack.pop();
    }
  }
  text(html.slice(last));
  return nodes;
}
function decodeEnt(s){
  return String(s).replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&nbsp;/g,'\u00a0');
}
function escText(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

class TextNode {
  constructor(data, owner){ this.nodeType = 3; this.data = data; this.ownerDocument = owner; this.childNodes = []; this.parentNode = null; }
  get textContent(){ return decodeEnt(this.data); }
  get outerHTML(){ return this.data; }
}

class ClassList {
  constructor(el){ this.el = el; }
  get _l(){ return String(this.el.getAttribute('class')||'').split(/\s+/).filter(Boolean); }
  _set(l){ this.el.setAttribute('class', l.join(' ')); }
  add(...c){ const l=this._l; c.forEach(x=>{ if(x && !l.includes(x)) l.push(x); }); this._set(l); }
  remove(...c){ this._set(this._l.filter(x=>!c.includes(x))); }
  contains(c){ return this._l.includes(c); }
  toggle(c, f){ const has=this.contains(c); const on = f===undefined ? !has : !!f; on?this.add(c):this.remove(c); return on; }
  get value(){ return this._l.join(' '); }
}

function styleProxy(el){
  const store = {};
  const parse = () => {
    Object.keys(store).forEach(k=>delete store[k]);
    String(el.getAttribute('style')||'').split(';').forEach(d=>{
      const i = d.indexOf(':'); if(i<0) return;
      store[d.slice(0,i).trim().replace(/-([a-z])/g,(_,c)=>c.toUpperCase())] = d.slice(i+1).trim();
    });
  };
  parse();
  return new Proxy(store, {
    get(t,k){
      if(k==='setProperty') return (p,v)=>{ t[String(p).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())] = v; };
      if(k==='removeProperty') return p=>{ delete t[String(p).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]; };
      if(k==='cssText') return Object.keys(t).map(x=>x+':'+t[x]).join(';');
      return k in t ? t[k] : '';
    },
    set(t,k,v){ t[k] = String(v); return true; }
  });
}

class Element {
  constructor(tag, owner){
    this.nodeType = 1; this.tagName = String(tag).toLowerCase(); this.ownerDocument = owner;
    this.childNodes = []; this.parentNode = null; this.attributes = {};
    this.classList = new ClassList(this); this.style = styleProxy(this);
    this._listeners = {}; this._value = undefined; this._checked = undefined;
    this.dataset = {};
  }
  // ── attributs
  setAttribute(n,v){
    this.attributes[n] = String(v);
    if(n === 'id' && this.ownerDocument) this.ownerDocument._index(this);
    if(n.startsWith('data-')) this.dataset[n.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())] = String(v);
    if(n === 'value') this._value = String(v);
    if(n === 'checked') this._checked = true;
    if(n === 'style') this.style = styleProxy(this);
  }
  getAttribute(n){ return n in this.attributes ? this.attributes[n] : null; }
  removeAttribute(n){ delete this.attributes[n]; }
  hasAttribute(n){ return n in this.attributes; }
  get id(){ return this.getAttribute('id') || ''; }
  set id(v){ this.setAttribute('id', v); }
  get className(){ return this.getAttribute('class') || ''; }
  set className(v){ this.setAttribute('class', v); }
  get type(){ return this.getAttribute('type') || (this.tagName==='button'?'submit':'text'); }
  get name(){ return this.getAttribute('name') || ''; }
  get disabled(){ return this.hasAttribute('disabled'); }
  set disabled(v){ v ? this.setAttribute('disabled','') : this.removeAttribute('disabled'); }
  // ── valeurs de formulaire
  get value(){
    if(this._value !== undefined) return this._value;
    if(this.tagName === 'select'){
      const o = this.querySelectorAll('option').find(x=>x.hasAttribute('selected')) || this.querySelectorAll('option')[0];
      return o ? (o.hasAttribute('value') ? o.getAttribute('value') : o.textContent) : '';
    }
    if(this.tagName === 'textarea') return this.textContent;
    return '';
  }
  set value(v){ this._value = v == null ? '' : String(v); }
  get checked(){ return !!this._checked; }
  set checked(v){ this._checked = !!v; }
  get files(){ return this._files || []; }
  get options(){ return this.querySelectorAll('option'); }
  get selectedIndex(){ const o=this.options, v=this.value; const i=o.findIndex(x=>(x.hasAttribute('value')?x.getAttribute('value'):x.textContent)===v); return i; }
  // ── arbre
  get children(){ return this.childNodes.filter(n=>n.nodeType===1); }
  get firstChild(){ return this.childNodes[0]||null; }
  get lastElementChild(){ const c=this.children; return c[c.length-1]||null; }
  get nextElementSibling(){ if(!this.parentNode) return null; const c=this.parentNode.children, i=c.indexOf(this); return c[i+1]||null; }
  get previousElementSibling(){ if(!this.parentNode) return null; const c=this.parentNode.children, i=c.indexOf(this); return c[i-1]||null; }
  appendChild(n){ n.parentNode = this; this.childNodes.push(n); if(this.ownerDocument) this.ownerDocument._reindex(n); return n; }
  append(...n){ n.forEach(x=>this.appendChild(typeof x==='string'? new TextNode(x,this.ownerDocument) : x)); }
  removeChild(n){ const i=this.childNodes.indexOf(n); if(i>=0) this.childNodes.splice(i,1); n.parentNode=null; return n; }
  remove(){ if(this.parentNode) this.parentNode.removeChild(this); }
  insertBefore(n, ref){ const i=this.childNodes.indexOf(ref); this.childNodes.splice(i<0?this.childNodes.length:i,0,n); n.parentNode=this; if(this.ownerDocument) this.ownerDocument._reindex(n); return n; }
  closest(sel){ let n=this; while(n && n.nodeType===1){ if(n.matches(sel)) return n; n=n.parentNode; } return null; }
  contains(n){ while(n){ if(n===this) return true; n=n.parentNode; } return false; }
  // ── contenu
  get innerHTML(){ return this.childNodes.map(n=>n.nodeType===3?n.data:n.outerHTML).join(''); }
  set innerHTML(html){
    this.childNodes.forEach(n=>{ if(this.ownerDocument) this.ownerDocument._deindex(n); });
    this.childNodes = parseHTML(String(html==null?'':html), this.ownerDocument);
    this.childNodes.forEach(n=>{ n.parentNode = this; if(this.ownerDocument) this.ownerDocument._reindex(n); });
  }
  get outerHTML(){
    const a = Object.keys(this.attributes).map(k=>` ${k}="${String(this.attributes[k]).replace(/"/g,'&quot;')}"`).join('');
    if(VOID.has(this.tagName)) return `<${this.tagName}${a}>`;
    return `<${this.tagName}${a}>${this.innerHTML}</${this.tagName}>`;
  }
  get textContent(){ return this.childNodes.map(n=>n.nodeType===3?n.textContent:n.textContent).join(''); }
  set textContent(t){
    this.childNodes.forEach(n=>{ if(this.ownerDocument) this.ownerDocument._deindex(n); });
    this.childNodes = t === '' || t == null ? [] : [new TextNode(escText(t), this.ownerDocument)];
    this.childNodes.forEach(n=>n.parentNode=this);
  }
  get innerText(){ return this.textContent; }
  insertAdjacentHTML(pos, html){
    const nodes = parseHTML(String(html), this.ownerDocument);
    nodes.forEach(n=>{ if(this.ownerDocument) this.ownerDocument._reindex(n); });
    if(pos === 'beforeend'){ nodes.forEach(n=>{ n.parentNode=this; this.childNodes.push(n); }); }
    else if(pos === 'afterbegin'){ nodes.reverse().forEach(n=>{ n.parentNode=this; this.childNodes.unshift(n); }); }
    else if(pos === 'beforebegin' && this.parentNode){ const p=this.parentNode, i=p.childNodes.indexOf(this); p.childNodes.splice(i,0,...nodes); nodes.forEach(n=>n.parentNode=p); }
    else if(pos === 'afterend' && this.parentNode){ const p=this.parentNode, i=p.childNodes.indexOf(this); p.childNodes.splice(i+1,0,...nodes); nodes.forEach(n=>n.parentNode=p); }
  }
  // ── sélecteurs (sous-ensemble suffisant)
  matches(sel){
    return String(sel).split(',').some(s=>{
      s = s.trim(); if(!s) return false;
      const parts = s.match(/^([a-zA-Z][\w-]*)?((?:[.#][\w-]+|\[[^\]]+\]|:not\([^)]+\))*)$/);
      if(!parts) return false;
      if(parts[1] && parts[1].toLowerCase() !== this.tagName) return false;
      const rest = parts[2] || '';
      const rr = /[.#][\w-]+|\[[^\]]+\]|:not\([^)]+\)/g; let m;
      while((m = rr.exec(rest))){
        const t = m[0];
        if(t[0] === '.'){ if(!this.classList.contains(t.slice(1))) return false; }
        else if(t[0] === '#'){ if(this.id !== t.slice(1)) return false; }
        else if(t[0] === '['){
          const am = /^\[([\w-]+)(?:([~^$*|]?=)"?([^\]"]*)"?)?\]$/.exec(t);
          if(!am) return false;
          const v = this.getAttribute(am[1]);
          if(v === null) return false;
          if(am[2] === '=' && v !== am[3]) return false;
        } else if(t.startsWith(':not(')){
          if(this.matches(t.slice(5,-1))) return false;
        }
      }
      return true;
    });
  }
  _walk(fn){ this.children.forEach(c=>{ fn(c); c._walk(fn); }); }
  querySelectorAll(sel){
    const out = [];
    const groups = String(sel).split(',').map(s=>s.trim()).filter(Boolean);
    groups.forEach(g=>{
      const chain = g.split(/\s+/).filter(x=>x !== '>');
      const last = chain[chain.length-1];
      this._walk(el=>{
        if(!el.matches(last)) return;
        let n = el.parentNode, ok = true;
        for(let i = chain.length-2; i >= 0; i--){
          let found = false;
          while(n && n.nodeType === 1){ if(n.matches(chain[i])){ found = true; n = n.parentNode; break; } n = n.parentNode; }
          if(!found){ ok = false; break; }
        }
        if(ok && !out.includes(el)) out.push(el);
      });
    });
    return out;
  }
  querySelector(sel){ return this.querySelectorAll(sel)[0] || null; }
  getElementsByTagName(t){ return this.querySelectorAll(t); }
  // ── événements
  addEventListener(t, fn){ (this._listeners[t] = this._listeners[t] || []).push(fn); }
  removeEventListener(t, fn){ if(this._listeners[t]) this._listeners[t] = this._listeners[t].filter(f=>f!==fn); }
  dispatchEvent(ev){
    ev.target = ev.target || this; ev.currentTarget = this;
    (this._listeners[ev.type]||[]).forEach(f=>f.call(this, ev));
    const inline = this.getAttribute('on'+ev.type);
    if(inline && this.ownerDocument && this.ownerDocument.defaultView) this.ownerDocument.defaultView._runInline(inline, this, ev);
    let p = this.parentNode;
    while(p && !ev._stop){ (p._listeners && p._listeners[ev.type]||[]).forEach(f=>{ ev.currentTarget=p; f.call(p, ev); }); p = p.parentNode; }
    return true;
  }
  click(){ this.dispatchEvent({ type:'click', target:this, preventDefault(){}, stopPropagation(){ this._stop=true; } }); }
  focus(){} blur(){} scrollIntoView(){} setSelectionRange(){}
  getBoundingClientRect(){ return { top:0,left:0,right:300,bottom:150,width:300,height:150,x:0,y:0 }; }
  getContext(){ return canvasCtx(); }
  toDataURL(){ return 'data:image/png;base64,AAA'; }
  get offsetWidth(){ return 300; } get offsetHeight(){ return 150; }
  get scrollTop(){ return this._scrollTop || 0; } set scrollTop(v){ this._scrollTop = Number(v) || 0; }
  get scrollHeight(){ return 500; } get clientHeight(){ return 400; }
  setPointerCapture(){} releasePointerCapture(){}
}

function canvasCtx(){
  const noop = ()=>{};
  return { beginPath:noop, moveTo:noop, lineTo:noop, stroke:noop, clearRect:noop, fillRect:noop, closePath:noop, arc:noop,
    scale:noop, save:noop, restore:noop, drawImage:noop, fillText:noop, setTransform:noop,
    set lineWidth(v){}, set strokeStyle(v){}, set fillStyle(v){}, set lineCap(v){}, set lineJoin(v){}, set font(v){} };
}

class Document {
  constructor(){
    this.nodeType = 9; this._ids = new Map(); this.defaultView = null;
    this.documentElement = new Element('html', this);
    this.head = new Element('head', this); this.body = new Element('body', this);
    this.documentElement.appendChild(this.head); this.documentElement.appendChild(this.body);
    this.readyState = 'complete'; this._listeners = {}; this.title = '';
  }
  _index(el){ if(el.id) this._ids.set(el.id, el); }
  _reindex(n){ if(n.nodeType!==1) return; this._index(n); n._walk(c=>this._index(c)); }
  _deindex(n){ if(n.nodeType!==1) return; if(n.id && this._ids.get(n.id)===n) this._ids.delete(n.id); n._walk(c=>{ if(c.id && this._ids.get(c.id)===c) this._ids.delete(c.id); }); }
  getElementById(id){
    const el = this._ids.get(id);
    if(el && this.body.contains(el)) return el;
    if(el) { // encore rattaché à un fragment vivant ?
      let n = el; while(n.parentNode) n = n.parentNode;
      if(n === this.documentElement || n === this.body) return el;
      this._ids.delete(id); return null;
    }
    return null;
  }
  querySelector(s){ return this.documentElement.querySelector(s); }
  querySelectorAll(s){ return this.documentElement.querySelectorAll(s); }
  createElement(t){ return new Element(t, this); }
  createTextNode(t){ return new TextNode(escText(t), this); }
  createDocumentFragment(){ return new Element('#fragment', this); }
  addEventListener(t, fn){ (this._listeners[t] = this._listeners[t] || []).push(fn); }
  removeEventListener(t, fn){ if(this._listeners[t]) this._listeners[t] = this._listeners[t].filter(f=>f!==fn); }
  dispatchEvent(ev){ (this._listeners[ev.type]||[]).forEach(f=>f(ev)); return true; }
  write(){} close(){} execCommand(){ return true; }
  get activeElement(){ return this.body; }
  get hidden(){ return false; }
}

function makeStorage(){
  const m = new Map();
  return {
    getItem: k => (m.has(String(k)) ? m.get(String(k)) : null),
    setItem: (k,v) => { m.set(String(k), String(v)); },
    removeItem: k => { m.delete(String(k)); },
    clear: () => m.clear(),
    key: i => Array.from(m.keys())[i] || null,
    get length(){ return m.size; },
    _map: m
  };
}

function createWindow(opts = {}){
  const document = new Document();
  const calls = { fetch: [], open: [], print: 0, share: [], toasts: [], alerts: [], confirms: [], downloads: [] };
  const win = {
    document, calls,
    location: { href: 'https://timevent.pages.dev/', origin: 'https://timevent.pages.dev', pathname: '/', hash: opts.hash || '', search: '', reload(){ calls.reload = (calls.reload||0)+1; }, assign(u){ calls.assign = u; }, replace(u){ calls.replace = u; } },
    history: { replaceState(){}, pushState(){}, back(){} },
    navigator: { userAgent: opts.ua || 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1',
      share: async o => { calls.share.push(o); }, clipboard: { writeText: async t => { calls.clip = t; } }, standalone: !!opts.standalone, onLine: true, serviceWorker: undefined },
    localStorage: makeStorage(), sessionStorage: makeStorage(),
    innerWidth: opts.width || 1280, innerHeight: 800, devicePixelRatio: 2,
    scrollTo(){}, scrollBy(){}, print(){ calls.print++; },
    open(...a){ calls.open.push(a); return opts.popup === false ? null : fakePopup(calls); },
    close(){}, focus(){}, blur(){},
    alert(m){ calls.alerts.push(m); }, confirm(m){ calls.confirms.push(m); return opts.confirm !== false; }, prompt(m,d){ return opts.promptValue !== undefined ? opts.promptValue : d; },
    setTimeout, clearTimeout, setInterval: () => 0, clearInterval, requestAnimationFrame: fn => setTimeout(()=>fn(Date.now()), 0), cancelAnimationFrame: () => {},
    matchMedia: q => ({ matches:false, media:q, addListener(){}, removeListener(){}, addEventListener(){}, removeEventListener(){} }),
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    crypto: { subtle: { async digest(alg, data){ const h = nodeCrypto.createHash('sha256').update(Buffer.from(data)).digest(); return h.buffer.slice(h.byteOffset, h.byteOffset + h.byteLength); } },
      getRandomValues: a => { nodeCrypto.randomFillSync(Buffer.from(a.buffer)); return a; }, randomUUID: () => nodeCrypto.randomUUID() },
    fetch: async (url, init) => { calls.fetch.push({ url: String(url), init }); return (opts.fetch ? opts.fetch(String(url), init) : { ok:false, status:0, async json(){ throw new Error('offline'); }, async text(){ return ''; } }); },
    Blob: class Blob { constructor(p, o){ this.parts = p; this.type = (o&&o.type)||''; this.size = String(p&&p[0]||'').length; } async text(){ return String(this.parts.join('')); } },
    File: class File { constructor(p,n){ this.parts=p; this.name=n; } },
    FileReader: class FileReader {
      readAsText(f){ this.result = String((f && f.parts ? f.parts.join('') : f && f._text) || ''); setTimeout(()=>this.onload && this.onload({ target:this }), 0); }
      readAsDataURL(f){ this.result = 'data:image/jpeg;base64,' + Buffer.from(String((f&&f._text)||'img')).toString('base64'); setTimeout(()=>this.onload && this.onload({ target:this }), 0); }
    },
    URL: Object.assign(function(u, b){ return new (require('url').URL)(u, b); }, { createObjectURL: () => 'blob:mock', revokeObjectURL: () => {} }),
    URLSearchParams: require('url').URLSearchParams,
    Image: class Image { set src(v){ setTimeout(()=>this.onload && this.onload(), 0); } },
    btoa: s => Buffer.from(String(s), 'binary').toString('base64'),
    atob: s => Buffer.from(String(s), 'base64').toString('binary'),
    TextEncoder, TextDecoder, console,
    _listeners: {},
    addEventListener(t, fn){ (this._listeners[t] = this._listeners[t] || []).push(fn); },
    removeEventListener(t, fn){ if(this._listeners[t]) this._listeners[t] = this._listeners[t].filter(f=>f!==fn); },
    dispatchEvent(ev){ (this._listeners[ev.type]||[]).forEach(f=>f(ev)); return true; },
    _runInline(code, el, ev){ try { new Function('event', 'with(this.__win){' + code + '}').call({ __win: win, ...{} }, ev); } catch(e){ calls.inlineErrors = calls.inlineErrors || []; calls.inlineErrors.push(String(e)); } }
  };
  win.window = win; win.self = win; win.globalThis = win; win.top = win; win.parent = win;
  document.defaultView = win;
  // <a download> simulé
  const origCreate = document.createElement.bind(document);
  document.createElement = t => { const el = origCreate(t); if(String(t).toLowerCase()==='a'){ const c = el.click.bind(el); el.click = () => { calls.downloads.push({ href: el.getAttribute('href'), name: el.getAttribute('download') }); c(); }; } return el; };
  return win;
}

function fakePopup(calls){
  const doc = { _html: '', write(h){ this._html += h; }, close(){}, title:'' };
  return { document: doc, focus(){}, close(){}, print(){ calls.print++; }, closed:false, onload:null };
}

module.exports = { createWindow, Element, Document, parseHTML };
