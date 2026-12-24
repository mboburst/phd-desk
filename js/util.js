// Small helpers shared by every view. No framework, no build step.
import { mathSpan } from './tex.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/** h('div.card', {onclick, title}, ...children). Strings become text nodes, never HTML. */
export function h(spec, props, ...kids) {
  const [tag, ...cls] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (props && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) { kids.unshift(props); props = null; }
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k === 'data') Object.assign(el.dataset, v);
    else if (k === 'css') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k in el && !['list', 'form', 'type', 'role'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}
export function add(el, kids) {
  for (const k of [kids].flat(Infinity)) if (k != null && k !== false && k !== '') el.append(k instanceof Node ? k : String(k));
  return el;
}
export const clear = el => { el.replaceChildren(); return el; };

const ICONS = {
  research: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3c3 3 3.5 6 3.5 9S15 18 12 21c-3-3-3.5-6-3.5-9S9 6 12 3Z',
  tex: 'M18 5H6l6 7-6 7h12M18 5v2M18 17v2',
  lock: 'M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1ZM8 11V7a4 4 0 0 1 8 0v4',
  today: 'M8 2v4M16 2v4M3 9h18M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM9 15l2 2 4-4',
  plans: 'M4 6h2M4 12h2M4 18h2M10 6h10M10 12h10M10 18h10',
  library: 'M4 4h4v16H4zM8 4h4v16H8zM13.5 5l4-1 3 15.5-4 .8z',
  writing: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  stats: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 7a2 2 0 1 0 4 0 2 2 0 0 0-4 0ZM6 17a2 2 0 1 0 4 0 2 2 0 0 0-4 0Z',
  play: 'M7 4v16l13-8z', check: 'M5 12l5 5L20 7', plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18',
  clock: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', upload: 'M12 16V4M7 9l5-5 5 5M4 20h16', download: 'M12 4v12M7 11l5 5 5-5M4 20h16',
  link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 6 6l1-1',
  note: 'M5 3h10l4 4v14H5zM15 3v4h4M8 12h8M8 16h5', quote: 'M5 7h5v5c0 3-2 5-4 5M14 7h5v5c0 3-2 5-4 5', bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4',
  back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', sync: 'M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5',
  spark: 'M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z', book: 'M12 6c-2-2-5-2-9-2v14c4 0 7 0 9 2 2-2 5-2 9-2V4c-4 0-7 0-9 2ZM12 6v14', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM16 16l5 5',
};
export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ico'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', ICONS[name] || ''); s.append(p);
  return s;
}
export const btn = (label, onclick, { ico, cls = '', ...rest } = {}) =>
  h('button.btn', { type: 'button', class: cls, onclick, ...rest }, ico && icon(ico), label && h('span', label));

/* ---------- dates: always local calendar days as YYYY-MM-DD ---------- */
export const iso = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => iso();
export const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d); };
export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);
export const weekday = s => toDate(s).getDay() || 7; // 1 = Monday
export const fmt = (s, o = { weekday: 'short', day: 'numeric', month: 'short' }) => toDate(s).toLocaleDateString('en-GB', o);
export const relDay = s => { const n = daysBetween(today(), s); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : fmt(s); };
export const mins = m => m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ' ' + Math.round(m % 60) + ' min' : ''}` : `${Math.round(m)} min`;

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const plural = (n, w, p = w + 's') => `${n.toLocaleString('en-GB')} ${n === 1 ? w : p}`;
export const debounce = (f, ms) => { let t; const g = (...a) => { clearTimeout(t); t = setTimeout(() => { t = 0; f(...a); }, ms); }; g.flush = (...a) => { if (t) { clearTimeout(t); t = 0; f(...a); } }; return g; };
export const words = t => (t.match(/[\p{L}\p{N}][\p{L}\p{N}'’\-–/.]*/gu) || []).length;
export const strip = s => s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');

/** CEPII moved its database pages, so older plans point to addresses that no longer exist. */
const moved = u => u.replace(/(cepii\.fr\/CEPII\/en\/bdd_modele\/)presentation\.asp/i, '$1bdd_modele_item.asp');
export const safeUrl = u => { try { const x = new URL(moved(u)); return ['http:', 'https:', 'zotero:', 'mailto:'].includes(x.protocol) ? x.href : null; } catch { return null; } };

/** Renders the plan text format: plain text with [label](url) links. */
export function inline(text) {
  const out = document.createDocumentFragment(); let i = 0;
  const re = /\[((?:[^\[\]]|\[[^\]]*\])*)\]\(([^()\s]*(?:\([^()\s]*\)[^()\s]*)*)\)/g;
  for (let m; (m = re.exec(text));) {
    out.append(text.slice(i, m.index));
    const u = safeUrl(m[2]);
    out.append(u ? h('a', { href: u, target: '_blank', rel: 'noopener' }, m[1]) : m[1]);
    i = m.index + m[0].length;
  }
  out.append(text.slice(i));
  return out;
}

const OK_TAGS = new Set('P H1 H2 H3 H4 UL OL LI B STRONG I EM U SUB SUP BR BLOCKQUOTE TABLE THEAD TBODY TR TD TH A IMG SPAN'.split(' '));
/** Whitelist sanitiser for pasted, imported and synced HTML. */
export function sanitize(html) {
  const src = new DOMParser().parseFromString(html, 'text/html').body;
  const walk = (from, to) => {
    for (const n of from.childNodes) {
      if (n.nodeType === 3) { to.append(n.data); continue; }
      const own = n.nodeType === 1 && n.matches('span.math[data-tex]'), web = !own && n.nodeType === 1 && n.matches('.katex, math') && n.querySelector('annotation[encoding="application/x-tex"]');
      if (own || web) { to.append(mathSpan(own ? n.dataset.tex : web.textContent, own ? n.dataset.display : n.closest('.katex-display, [display=block]'), n.dataset?.num)); continue; }
      if (n.nodeType !== 1 || ['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT', 'SVG', 'MATH', 'HEAD', 'TITLE'].includes(n.tagName.toUpperCase())) continue;
      const tag = n.tagName === 'DIV' ? 'P' : n.tagName;
      const isCite = n.tagName === 'SPAN' && n.classList.contains('cite');
      if (!OK_TAGS.has(tag) || (tag === 'SPAN' && !isCite) || (n.tagName === 'DIV' && n.querySelector('p,div,ul,ol,table,h1,h2,h3'))) { walk(n, to); continue; }
      const el = document.createElement(tag);
      if (isCite) {
        el.className = 'cite'; el.contentEditable = 'false';
        for (const k of ['refs', 'mode', 'loc', 'raw']) if (n.dataset[k]) el.dataset[k] = n.dataset[k];
        el.textContent = n.textContent; to.append(el); continue;
      }
      if (tag === 'A') { const u = safeUrl(n.getAttribute('href') || ''); if (!u) { walk(n, to); continue; } el.href = u; el.target = '_blank'; el.rel = 'noopener'; }
      if (tag === 'IMG') { const s = n.getAttribute('src') || ''; if (!/^data:image\/(png|jpeg|gif|webp);base64,/.test(s)) continue; el.src = s; el.alt = n.getAttribute('alt') || ''; }
      if (tag === 'TD' || tag === 'TH') for (const a of ['colspan', 'rowspan']) if (/^\d+$/.test(n.getAttribute(a) || '')) el.setAttribute(a, n.getAttribute(a));
      walk(n, el); to.append(el);
    }
  };
  const out = document.createElement('div'); walk(src, out);
  return out;
}

export function toast(msg, { action, onaction, bad } = {}) {
  const t = h('div.toast', { class: bad ? 'bad' : '' }, h('span', msg), action && h('button', { type: 'button', onclick: () => { t.remove(); onaction(); } }, action));
  $('#toasts').append(t); setTimeout(() => t.remove(), action ? 9000 : 5000);
}

/** Opens a dialog. build(close) returns the body. Resolves with the value given to close(). */
export function dialog(title, build, { wide } = {}) {
  return new Promise(resolve => {
    let value;
    const close = v => { value = v; d.close(); };
    const d = h('dialog', { class: wide ? 'wide' : '' },
      h('header', h('h2', title), h('button.icon-btn', { type: 'button', title: 'Close', 'aria-label': 'Close', onclick: () => close() }, icon('x'))));
    d.append(h('div.dlg-body', build(close)));
    d.addEventListener('close', () => { d.remove(); resolve(value); });
    d.addEventListener('mousedown', e => { if (e.target === d) close(); });
    document.body.append(d); d.showModal();
  });
}
export const confirmBox = (title, text, yes = 'Yes', danger) => dialog(title, close => [
  h('p', text), h('div.row.end', btn('Cancel', () => close(false)), btn(yes, () => close(true), { cls: danger ? 'danger' : 'primary' }))]);

export function saveFile(name, data, type = 'application/octet-stream') {
  const a = h('a', { href: URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export function pickFile(accept, multiple) {
  return new Promise(res => { const i = h('input', { type: 'file', accept, multiple, onchange: () => res([...i.files]), oncancel: () => res([]) }); i.click(); });
}
export function dropzone(el, onfiles) {
  el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('over'); });
  el.addEventListener('dragleave', () => el.classList.remove('over'));
  el.addEventListener('drop', e => { e.preventDefault(); el.classList.remove('over'); if (e.dataTransfer.files.length) onfiles([...e.dataTransfer.files]); });
  return el;
}
export const slug = s => s.normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'file';
