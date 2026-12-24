// Writes a draft as a LaTeX project: main.tex, references.bib and the pictures.
import { get, settings } from './store.js';
import { authors, year, who } from './refs.js';
import { sanitize } from './util.js';
import { zip } from './docxout.js';

const M = s => `\\ensuremath{${s}}`, GREEK = 'α alpha β beta γ gamma δ delta ε varepsilon ζ zeta η eta θ theta ι iota κ kappa λ lambda μ mu ν nu ξ xi π pi ρ rho σ sigma τ tau υ upsilon φ varphi χ chi ψ psi ω omega Γ Gamma Δ Delta Θ Theta Λ Lambda Ξ Xi Π Pi Σ Sigma Φ Phi Ψ Psi Ω Omega'.split(' ');
const CH = { '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', '$': '\\$', '&': '\\&', '#': '\\#', '%': '\\%', _: '\\_', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}', '\u00a0': '~', '\u202f': '\\,', '\u2009': '\\,', '\u200b': '', '\u00ad': '\\-', '\u2011': '-', '\ufeff': '', '−': M('-'), '×': M('\\times'), '÷': M('\\div'), '±': M('\\pm'), '≤': M('\\leq'), '≥': M('\\geq'), '≠': M('\\neq'), '≈': M('\\approx'), '→': M('\\rightarrow'), '←': M('\\leftarrow'), '↔': M('\\leftrightarrow'), '⇒': M('\\Rightarrow'), '∑': M('\\sum'), '∏': M('\\prod'), '√': M('\\surd'), '∞': M('\\infty'), '∈': M('\\in'), '·': M('\\cdot'), '°': '\\textdegree{}', '€': '\\texteuro{}', '•': '\\textbullet{}', '…': '\\ldots{}', '²': '\\textsuperscript{2}', '³': '\\textsuperscript{3}', '¹': '\\textsuperscript{1}', 'µ': M('\\mu') };
for (let i = 0; i < GREEK.length; i += 2) CH[GREEK[i]] = M('\\' + GREEK[i + 1]);
for (let i = 0; i < 10; i++) CH[String.fromCharCode(0x2080 + i)] = `\\textsubscript{${i}}`; for (const i of [0, 4, 5, 6, 7, 8, 9]) CH[String.fromCharCode(0x2070 + i)] = `\\textsuperscript{${i}}`;
const CYR = /[\u0400-\u04ff]+(?:[\s-]+[\u0400-\u04ff]+)*/g;
const LANG = { 'en-GB': 'british', 'en-US': 'american', pl: 'polish', 'pl-PL': 'polish' };

/** Returns {tex, bib, images, odd}; odd lists characters that a standard LaTeX setup may not know. */
export function buildLatex(title, html) {
  const root = sanitize(html), cited = new Map(), images = [], odd = new Set(); let cyr = false, comments = 0;
  const esc = s => { s = s.normalize('NFC').replace(/[\u1d62-\u1d6a\u2090-\u209c\u2c7c]+/g, c => `\u0002${c.normalize('NFKD')}\u0003`).replace(/[\u02b0-\u02b8\u1d2c-\u1d61\u2071\u207f]+/g, c => `\u0001${c.normalize('NFKD')}\u0003`).replace(/[\\{}$&#%_~^\u00a0\u00ad\u00b0-\u00b9\u00d7\u00f7\u0370-\u03ff\u2009\u200b\u2011\u2022\u2026\u202f\u2070-\u209f\u20ac\u2190-\u22ff\ufeff]/g, c => { if (c in CH) return CH[c]; if (c.charCodeAt(0) > 0x2ff) odd.add(c); return c; }).replace(/[\u0400-\u04ff]+(?:[\s-]+[\u0400-\u04ff]+)*/g, c => { cyr = true; return `{\\fontencoding{T2A}\\selectfont ${c}}`; }).replace(/\u0002/g, '\\textsubscript{').replace(/\u0001/g, '\\textsuperscript{').replace(/\u0003/g, '}'); for (const c of s) if (c.codePointAt(0) > 0x24f && !/[\u0400-\u04ff\u2013\u2014\u2018-\u201e]/.test(c)) odd.add(c); return s; };
  const url = u => u.replace(/[%#&{}\\]/g, c => '\\' + c).replace(/~/g, '\\string~');

  /* keys such as Balassa1965Trade */
  const used = new Set(), keyOf = r => { if (cited.has(r.id)) return cited.get(r.id); const asc = s => s.normalize('NFD').replace(/ł/g, 'l').replace(/Ł/g, 'L').replace(/[^A-Za-z0-9]/g, ''), a = authors(r)[0], base = (asc(a?.l || a?.n || '').slice(0, 20) || 'Source') + (r.year || '') + asc((r.title || '').split(/\s+/).find(w => asc(w).length > 3) || '').slice(0, 14); let k = base, i = 1; while (used.has(k.toLowerCase())) k = base + String.fromCharCode(97 + i++); used.add(k.toLowerCase()); cited.set(r.id, k); return k; };
  const cite = c => {
    const refs = (c.dataset.refs || '').split(' ').map(i => get('refs', i)).filter(Boolean); if (!refs.length) return esc(c.textContent);
    const cmd = { n: 'citet', y: 'citeyearpar' }[c.dataset.mode] || 'citep'; return `\\${cmd}${c.dataset.loc ? `[${esc(c.dataset.loc).replace(/(pp?\.)\s+/, '$1~')}]` : ''}{${refs.map(keyOf).join(',')}}`;
  };
  const inl = n => [...n.childNodes].map(c => {
    if (c.nodeType === 3) return esc(c.data.replace(/\s*\n\s*/g, ' ')); const t = c.tagName;
    if (c.classList.contains('cite')) return cite(c); if (c.classList.contains('math')) return math(c);
    if (t === 'BR') return '\\newline\n'; if (t === 'IMG') return image(c); const s = inl(c); if (!s.trim()) return s;
    const wrap = cmd => s.replace(/^(\s*)([\s\S]*?)(\s*)$/, (_, a, b, z) => `${a}\\${cmd}{${b}}${z}`);
    return { B: 'textbf', STRONG: 'textbf', I: 'emph', EM: 'emph', U: 'underline', SUP: 'textsuperscript', SUB: 'textsubscript' }[t] ? wrap({ B: 'textbf', STRONG: 'textbf', I: 'emph', EM: 'emph', U: 'underline', SUP: 'textsuperscript', SUB: 'textsubscript' }[t]) : t === 'A' ? `\\href{${url(c.href)}}{${s}}` : s;
  }).join('');
  const math = c => { const t = c.dataset.tex; if (!c.dataset.display) return `$${t}$`; const env = c.dataset.num ? 'equation' : 'equation*'; return `\n\\begin{${env}}\n  ${t}\n\\end{${env}}\n`; };
  function image(im) { const m = im.src.match(/^data:image\/(png|jpeg);base64,(.*)$/); if (!m) { comments++; return '\n% A picture in a format LaTeX cannot read was left out here.\n'; } const f = `figure${images.length + 1}.${m[1] === 'png' ? 'png' : 'jpg'}`; images.push([f, Uint8Array.from(atob(m[2]), c => c.charCodeAt(0))]); return `\n\\begin{center}\n  \\includegraphics[width=\\linewidth,height=0.8\\textheight,keepaspectratio]{${f}}\n\\end{center}\n`; }

  /* headings numbered by hand become real numbered sections, but only if LaTeX would give the same numbers */
  const heads = [...root.querySelectorAll('h1,h2,h3,h4')], NUM = /^\s*(\d+(?:\.\d+)*)\.?\s+(?=\S)/, cnt = [0, 0, 0, 0], manual = heads.filter(x => NUM.test(x.textContent));
  const agree = manual.every(x => { const l = +x.tagName[1] - 1; cnt[l]++; cnt.fill(0, l + 1); return cnt.slice(0, l + 1).join('.') === x.textContent.match(NUM)[1]; });
  const SEC = ['section', 'subsection', 'subsubsection', 'paragraph'];
  const heading = x => { const own = NUM.test(x.textContent), star = manual.length && !(own && agree); let s = inl(x).trim(); if (own && agree) s = s.replace(NUM, ''); return s ? `\\${SEC[x.tagName[1] - 1]}${star ? '*' : ''}{${s}}` : ''; };
  function table(t) {
    const rows = [...t.querySelectorAll('tr')], grid = []; rows.forEach((r, i) => { grid[i] ||= []; let j = 0; for (const c of r.children) { while (grid[i][j]) j++; const w = c.colSpan || 1; for (let a = 0; a < (c.rowSpan || 1) && i + a < rows.length; a++) for (let b = 0; b < w; b++) (grid[i + a] ||= [])[j + b] = { c: a || b ? null : c, w: b ? 0 : w }; j += w; } });
    const n = Math.max(1, ...grid.map(r => r.length)), p = w => `p{\\dimexpr ${(w / n).toFixed(4)}\\linewidth-2\\tabcolsep\\relax}`;
    const line = r => Array.from({ length: n }, (_, j) => r[j]).map(g => !g ? '' : g.w === 0 ? null : g.w > 1 ? `\\multicolumn{${g.w}}{>{\\raggedright\\arraybackslash}${p(g.w)}}{${g.c ? inl(g.c).trim() : ''}}` : g.c ? inl(g.c).trim() : '').filter(s => s !== null).join(' & ') + ' \\\\';
    const [first, ...rest] = grid.map(line); return `{\\small\\singlespacing\n\\begin{longtable}{@{}*{${n}}{>{\\raggedright\\arraybackslash}${p(1)}}@{}}\n\\toprule\n${rest.length ? `${first}\n\\midrule\n\\endhead\n${rest.join('\n')}` : first}\n\\bottomrule\n\\end{longtable}}`;
  }
  const tidy = s => s.replace(/(?:\\newline\n)+$/, '').replace(/^\s+|\s+$/g, '').replace(/\n{2,}/g, '\n');
  const block = n => {
    if (n.nodeType === 3) return tidy(esc(n.data)); const t = n.tagName;
    if (/^H[1-4]$/.test(t)) return heading(n); if (t === 'TABLE') return table(n);
    if (t === 'UL' || t === 'OL') { const env = t === 'UL' ? 'itemize' : 'enumerate', it = [...n.children].map(li => { const sub = [...li.children].filter(c => /^[UO]L$/.test(c.tagName)); sub.forEach(s => s.remove()); return `  \\item ${tidy(inl(li)).replace(/^\[/, '{[}')}` + sub.map(s => '\n' + block(s)).join(''); }); return it.length ? `\\begin{${env}}\n${it.join('\n')}\n\\end{${env}}` : ''; }
    if (t === 'BLOCKQUOTE') return `\\begin{quote}\n${tidy(inl(n))}\n\\end{quote}`; return tidy(inl(n));
  };
  const body = [...root.childNodes].map(block).filter(Boolean).join('\n\n'), ttl = esc(title || 'Untitled'), me = esc(settings().name || ''), entries = [...cited].map(([id, k]) => bibEntry(get('refs', id), k)), lang = LANG[settings().lang] || 'british'; if (/[\u0400-\u04ff]/.test(entries.join(''))) cyr = true;
  const tex = `\\documentclass[12pt,a4paper]{article}
\\usepackage{iftex}
\\ifPDFTeX
  \\usepackage[${cyr ? 'T2A,' : ''}T1]{fontenc}
  \\usepackage[utf8]{inputenc}
  \\usepackage{lmodern,textcomp}
\\else
  \\usepackage{fontspec}
\\fi
\\usepackage[${lang}]{babel}
\\usepackage{csquotes}
\\usepackage[margin=2.5cm]{geometry}
\\usepackage${cyr ? '[expansion=false]' : ''}{microtype}
\\usepackage{setspace,graphicx,array,booktabs,longtable}
\\usepackage{amsmath,amssymb}
${entries.length ? `\\usepackage[backend=biber,style=apa,natbib=true]{biblatex}\n\\addbibresource{references.bib}\n` : ''}\\usepackage[hidelinks]{hyperref}
\\onehalfspacing

\\title{${ttl}}
\\author{${me}}
\\date{}

\\begin{document}
\\maketitle

${body}
${entries.length ? '\n\\printbibliography\n' : ''}
\\end{document}
`;
  return { tex, bib: entries.join('\n\n') + '\n', images, odd: [...odd], lost: comments };
}

const TYPE = { journalArticle: 'article', magazineArticle: 'article', newspaperArticle: 'article', book: 'book', bookSection: 'incollection', conferencePaper: 'inproceedings', thesis: 'thesis', report: 'report', webpage: 'online', dataset: 'dataset', preprint: 'online' };
function bibEntry(r, key) {
  // biber reads UTF-8, so only characters with a meaning in BibTeX or LaTeX are changed
  const v = s => String(s).normalize('NFC').replace(/\s+/g, ' ').replace(/\\/g, '\\textbackslash ').replace(/[{}]/g, '').replace(/[&%$#_]/g, '\\$&').replace(/~/g, '\\textasciitilde{}').replace(/\^/g, '\\textasciicircum{}').replace(/[−\u2011]/g, '-').replace(/[\u200b\ufeff]/g, '').replace(CYR, c => `{\\fontencoding{T2A}\\selectfont ${c}}`).trim();
  const t = TYPE[r.type] || (r.url ? 'online' : 'misc'), f = [], set = (k, s) => { if (s) f.push(`  ${k} = {${s}}`); }, a = authors(r);
  set('author', a.map(c => c.n || !c.f || !c.l || /,/.test(c.l + c.f) ? `{${v(c.n || [c.f, c.l].filter(Boolean).join(' ')).replace(/^[\s,]+/, '')}}` : `${v(c.l)}, ${v(c.f)}`).join(' and ')); set('title', `{${v(r.title || 'Untitled')}}`); if (!a.length) set('shorttitle', `{${v(who(r))}}`);
  if (/^\d{4}$/.test(year(r))) set('date', r.year);
  if (r.venue) set(t === 'article' ? 'journaltitle' : /^in/.test(t) ? 'booktitle' : t === 'online' ? 'organization' : 'note', `{${v(r.venue)}}`);
  set('volume', r.volume && v(r.volume)); set('number', r.issue && v(r.issue)); set('pages', r.pages && v(r.pages).replace(/\s*[-–—]+\s*/g, '--'));
  if (r.publisher && t !== 'article') set(t === 'thesis' || t === 'report' ? 'institution' : t === 'online' && r.venue ? 'note' : t === 'online' ? 'organization' : 'publisher', `{${v(r.publisher)}}`);
  if (t === 'thesis') set('type', 'thesis'); if (t === 'report') set('type', 'Report');
  if (r.doi) set('doi', r.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//, '')); else set('url', r.url && r.url.replace(/[{}\s]/g, ''));
  return `@${t}{${key},\n${f.join(',\n')}\n}`;
}
export const latexZip = p => zip([['main.tex', p.tex], ...(p.bib.trim() ? [['references.bib', p.bib]] : []), ...p.images], 'application/zip');
