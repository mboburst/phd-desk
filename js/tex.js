// Formulas written in LaTeX. In a draft a formula is <span class="math" data-tex="…">$…$</span>:
// the text inside is the LaTeX code, and the typeset version is drawn over it in a shadow root,
// so saving, checking and copying only ever see the code. KaTeX loads the first time a formula appears.
const CDN = 'https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/';
const SRI = { 'katex.min.mjs': 'sha384-xg7l4HBZhwWG7Q8rzvkRn54FpcFwa+9/AyMV4rXFRWgJJlaL1gj5A+XUpJxgyQeD', 'katex.min.css': 'sha384-WwGtaC6ywCHxA5cstpj/3+xIZvTez8dq2IcBQaXRkenHZ7FVVq1ZROtURwfbtTlG' };
let lib, K, css;
export function loadTex() {
  return lib ||= (async () => {
    const [js, style] = await Promise.all(Object.keys(SRI).map(async f => (await fetch(CDN + f, { integrity: SRI[f] })).text()));
    const m = await import(URL.createObjectURL(new Blob([js], { type: 'text/javascript' })));
    css = new CSSStyleSheet(); css.replaceSync(style.replace(/url\(fonts\//g, `url(${CDN}fonts/`) + '.katex-display { margin: 0; }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, css]; K = m.default; // the page itself needs the fonts
  })().catch(e => { lib = null; throw new Error('Formulas could not be drawn. Check your internet connection. (' + e.message + ')'); });
}
const OPT = { trust: false, strict: 'ignore', maxSize: 30, maxExpand: 500 };
/** The reason a formula cannot be read, or '' when it is fine. */
export function texError(tex) { try { K.renderToString(tex, { ...OPT, output: 'mathml', throwOnError: true }); return ''; } catch (e) { return e.message.replace(/^KaTeX parse error:\s*/, ''); } }
export function draw(host, tex, display) {
  const root = host.shadowRoot || host.attachShadow({ mode: 'open' }); root.adoptedStyleSheets = [css]; const box = document.createElement('span');
  K.render(tex, box, { ...OPT, displayMode: display, throwOnError: false, errorColor: '#c2410c' }); root.replaceChildren(box);
}
export const isMoney = t => /^\s|\s$/.test(t) || (/^\d/.test(t) && !/[\\^_=]/.test(t));
export function mathSpan(tex, display, num) {
  const s = document.createElement('span'); s.className = 'math'; s.contentEditable = 'false'; tex = tex.replace(/\u200b/g, '').replace(/\s+/g, ' ').trim().slice(0, 5000);
  s.dataset.tex = tex; if (display) s.dataset.display = '1'; if (display && num) s.dataset.num = '1'; s.textContent = display ? `$$${tex}$$` : `$${tex}$`; return s;
}
/** Draws every formula that is new or changed. Without a connection the code stays visible. */
export async function paintMath(root) {
  const todo = [...root.querySelectorAll('span.math')].filter(s => !s.shadowRoot || s.drawn !== s.dataset.tex + !!s.dataset.display); if (!todo.length) return;
  await loadTex(); for (const s of todo) { draw(s, s.dataset.tex, !!s.dataset.display); s.drawn = s.dataset.tex + !!s.dataset.display; }
}
/** Splits text into [{t}] and [{tex, display}] at $…$, $$…$$, \(…\) and \[…\]. */
export function splitTex(text) {
  const out = [], re = /\$\$([^$]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<![\\$])\$([^$\n]+?)\$(?!\d)/g; let i = 0;
  for (const m of text.matchAll(re)) { if (m[4] && isMoney(m[4])) continue; if (m.index > i) out.push({ t: text.slice(i, m.index) }); out.push({ tex: m[1] || m[2] || m[3] || m[4], display: !!(m[1] || m[2]) }); i = m.index + m[0].length; }
  if (i < text.length) out.push({ t: text.slice(i) }); return out;
}

/* ---------- Word formulas (OMML), converted from the MathML that KaTeX produces ---------- */
const x = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const FONT = '<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr>';
const run = (t, sty, scr) => t ? `<m:r>${sty || scr ? `<m:rPr>${scr ? `<m:scr m:val="${scr}"/>` : ''}${sty ? `<m:sty m:val="${sty}"/>` : ''}</m:rPr>` : ''}${FONT}<m:t xml:space="preserve">${x(t)}</m:t></m:r>` : '';
const ACC = { '^': '\u0302', '~': '\u0303', 'ˉ': '\u0305', '‾': '\u0305', '˙': '\u0307', '¨': '\u0308', '⃗': '\u20d7', 'ˇ': '\u030c', '˘': '\u0306', 'ˊ': '\u0301', 'ˋ': '\u0300' };
const SCR = { 'double-struck': 'double-struck', script: 'script', fraktur: 'fraktur', 'sans-serif': 'sans-serif', monospace: 'monospace' };
const kids = n => [...n.children], name = n => n.localName, BIG = /^[∑∏∐∫∬∭∮⋃⋂⋁⋀⨁⨂]$/, STOP = /^[=<>≤≥≈≡∼≠→⇒,;+−-]$/;
const only = n => { while (n && (name(n) === 'mrow' || name(n) === 'mstyle') && n.children.length === 1) n = n.children[0]; return n; };
const e = (tag, s) => `<m:${tag}>${s}</m:${tag}>`, seq = l => { let s = ''; for (let i = 0; i < l.length; i++) { const nary = big(l[i]); if (nary) { let j = i + 1, body = []; while (j < l.length && !(name(l[j]) === 'mo' && STOP.test(l[j].textContent))) body.push(l[j++]); s += nary(seq(body)); i = j - 1; } else s += om(l[i]); } return s; };
const arg = n => seq(!n ? [] : ['mrow', 'mstyle', 'mpadded', 'math', 'semantics', 'mtd'].includes(name(n)) && !fence(n) ? kids(n) : [n]);
function fence(n) { const k = name(n) === 'mrow' ? kids(n) : []; return k.length > 1 && k[0].getAttribute('fence') === 'true' && name(k[0]) === 'mo' ? k : null; }
/** Sums, products and integrals: Word keeps the expression that follows inside the symbol's own box. */
function big(n) {
  const t = name(n), k = kids(n), b = /^(munderover|munder|mover|msubsup|msub|msup)$/.test(t) ? only(k[0]) : n; if (!b || name(b) !== 'mo' || !BIG.test(b.textContent)) return null;
  const lo = /^(munderover|munder|msubsup|msub)$/.test(t) ? k[1] : null, up = /^(munderover|msubsup)$/.test(t) ? k[2] : /^(mover|msup)$/.test(t) ? k[1] : null;
  return body => `<m:nary><m:naryPr><m:chr m:val="${b.textContent}"/><m:limLoc m:val="${/^mu|^mo/.test(t) ? 'undOvr' : 'subSup'}"/>${lo ? '' : '<m:subHide m:val="1"/>'}${up ? '' : '<m:supHide m:val="1"/>'}</m:naryPr>${e('sub', arg(lo))}${e('sup', arg(up))}${e('e', body)}</m:nary>`;
}
function om(n) {
  const t = name(n), k = kids(n), txt = n.textContent, v = n.getAttribute('mathvariant') || '';
  switch (t) {
    case 'annotation': return '';
    case 'mi': return run(txt, v.includes('bold') ? (v.includes('italic') ? 'bi' : 'b') : v === 'normal' || v in SCR || txt.length > 1 ? 'p' : '', SCR[v]);
    case 'mn': return run(txt, v.includes('bold') ? 'b' : 'p');
    case 'mo': return run(txt.replace(/[\u2061-\u2064]/g, ''), 'p');
    case 'mtext': case 'ms': return run(txt, v.includes('bold') ? 'b' : 'p');
    case 'mspace': return parseFloat(n.getAttribute('width')) > 0 ? run(parseFloat(n.getAttribute('width')) >= 1 ? '\u2003' : '\u2009', 'p') : '';
    case 'mfrac': return `<m:f>${n.getAttribute('linethickness')?.startsWith('0') ? '<m:fPr><m:type m:val="noBar"/></m:fPr>' : ''}${e('num', arg(k[0]))}${e('den', arg(k[1]))}</m:f>`;
    case 'msqrt': return `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/>${e('e', seq(k))}</m:rad>`;
    case 'mroot': return `<m:rad>${e('deg', arg(k[1]))}${e('e', arg(k[0]))}</m:rad>`;
    case 'msub': return e('sSub', e('e', arg(k[0])) + e('sub', arg(k[1])));
    case 'msup': return e('sSup', e('e', arg(k[0])) + e('sup', arg(k[1])));
    case 'msubsup': return e('sSubSup', e('e', arg(k[0])) + e('sub', arg(k[1])) + e('sup', arg(k[2])));
    case 'munder': case 'mover': {
      const m = k[1].textContent, low = t === 'munder';
      if (!low && ACC[m]) return `<m:acc><m:accPr><m:chr m:val="${ACC[m]}"/></m:accPr>${e('e', arg(k[0]))}</m:acc>`;
      if (/^[⏟⏞]$/.test(m)) return `<m:groupChr><m:groupChrPr><m:chr m:val="${m}"/><m:pos m:val="${low ? 'bot' : 'top'}"/><m:vertJc m:val="${low ? 'top' : 'bot'}"/></m:groupChrPr>${e('e', arg(k[0]))}</m:groupChr>`;
      return e(low ? 'limLow' : 'limUpp', e('e', arg(k[0])) + e('lim', arg(k[1])));
    }
    case 'munderover': return e('limUpp', e('e', e('limLow', e('e', arg(k[0])) + e('lim', arg(k[1])))) + e('lim', arg(k[2])));
    case 'mtable': { const rows = kids(n).map(r => kids(r)), cols = Math.max(...rows.map(r => r.length)), al = (n.getAttribute('columnalign') || '').split(' ');
      return `<m:m><m:mPr><m:mcs>${Array.from({ length: cols }, (_, i) => `<m:mc><m:mcPr><m:count m:val="1"/><m:mcJc m:val="${al[i] || 'center'}"/></m:mcPr></m:mc>`).join('')}</m:mcs></m:mPr>${rows.map(r => e('mr', Array.from({ length: cols }, (_, i) => e('e', arg(r[i]))).join(''))).join('')}</m:m>`; }
    default: { const f = fence(n); if (!f) return seq(k); const end = f.at(-1).getAttribute('fence') === 'true' ? f.at(-1) : null, q = s => x(s).replace(/"/g, '&quot;');
      return `<m:d><m:dPr><m:begChr m:val="${q(f[0].textContent)}"/><m:endChr m:val="${q(end?.textContent || '')}"/></m:dPr>${e('e', seq(f.slice(1, end ? -1 : undefined)))}</m:d>`; }
  }
}
/** Word XML for a formula, or null when KaTeX is not loaded or cannot read it. */
export function omml(tex, display) {
  if (!K || texError(tex)) return null;
  const math = new DOMParser().parseFromString(K.renderToString(tex, { ...OPT, output: 'mathml', displayMode: display }).replace(/ style="[^"]*"/g, ''), 'text/html').querySelector('math'); return arg(math.querySelector('semantics > :first-child') || math);
}
