// Turns .docx, .pdf, .md and .txt files into one simple block list:
//   {k:'p', level: 0 text | 1-6 heading | -1 title, toc, li:'ul'|'ol', bold, nodes:[{t,b,i,href,cite,img}]}
//   {k:'t', rows:[[ [p, p, ...], ... ]]}
import { safeUrl } from './util.js';

/* ---------- plain text and HTML views of blocks ---------- */
const mdLink = (t, u) => `[${t.replace(/[\[\]]/g, '')}](${u.replace(/\(/g, '%28').replace(/\)/g, '%29')})`;
export const txt = p => {
  let out = '';
  for (let i = 0; i < p.nodes.length; i++) {
    const n = p.nodes[i];
    if (n.href && n.t.trim()) { let t = n.t; while (p.nodes[i + 1]?.href === n.href) t += p.nodes[++i].t; out += mdLink(t, n.href); }
    else out += n.t || '';
  }
  return out.replace(/[ \t\u00a0]+/g, ' ').trim();
};
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nodeHtml = n => {
  if (n.img) return `<img src="${n.img}" alt="">`;
  if (n.cite) return `<span class="cite" data-raw="${esc(JSON.stringify(n.cite))}">${esc(n.t)}</span>`;
  let s = esc(n.t || '').replace(/\n/g, '<br>');
  if (n.b) s = `<b>${s}</b>`; if (n.i) s = `<i>${s}</i>`;
  return n.href ? `<a href="${esc(n.href)}">${s}</a>` : s;
};
const pHtml = p => p.nodes.map(nodeHtml).join('');
export function toHtml(blocks) {
  let out = '', list = '';
  for (const b of blocks) {
    const l = b.k === 'p' && !b.level ? b.li || '' : '';
    if (l !== list) { if (list) out += `</${list}>`; if (l) out += `<${l}>`; list = l; }
    if (b.k === 't') { out += '<table>' + b.rows.map(r => '<tr>' + r.map(c => `<td>${c.map(pHtml).join('<br>')}</td>`).join('') + '</tr>').join('') + '</table>'; continue; }
    if (b.toc) continue;
    const inner = pHtml(b); if (!inner.trim()) continue;
    const tag = l ? 'li' : b.level === -1 ? 'h1' : b.level ? 'h' + Math.min(b.level, 4) : 'p';
    out += `<${tag}>${inner}</${tag}>`;
  }
  return out + (list ? `</${list}>` : '');
}

/* ---------- zip ---------- */
export async function unzip(buf) {
  const v = new DataView(buf); let e = buf.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('This file is not a valid Word document. If it is an old .doc file, open it in Word and save it as .docx first.');
  const files = {}; let p = v.getUint32(e + 16, true); const dec = new TextDecoder();
  for (let n = v.getUint16(e + 10, true); n--;) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
    files[dec.decode(new Uint8Array(buf, p + 46, nl))] = async () => {
      const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), raw = new Uint8Array(buf, start, size);
      if (!method) return raw;
      return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    };
    p += 46 + nl + xl + cl;
  }
  return files;
}

/* ---------- Word ---------- */
const kids = (n, name) => [...(n?.children || [])].filter(c => c.localName === name);
const kid = (n, ...path) => path.reduce((x, name) => x && [...x.children].find(c => c.localName === name), n);
const val = n => n && [...n.attributes].find(a => a.localName === 'val')?.value;
const on = n => !!n && !['0', 'false', 'none'].includes(val(n));

export async function readDocx(buf) {
  const zip = await unzip(buf), dec = new TextDecoder();
  const xml = async n => zip[n] && new DOMParser().parseFromString(dec.decode(await zip[n]()), 'application/xml');
  const doc = await xml('word/document.xml'); if (!doc) throw new Error('No text found in this Word file.');
  const rels = {}, media = {}, styles = {}, nums = {};
  for (const r of (await xml('word/_rels/document.xml.rels'))?.documentElement.children || []) {
    const t = r.getAttribute('Target');
    if (/\/hyperlink$/.test(r.getAttribute('Type'))) rels[r.getAttribute('Id')] = t; else media[r.getAttribute('Id')] = 'word/' + t.replace(/^\/word\//, '');
  }
  for (const s of (await xml('word/styles.xml'))?.documentElement.children || []) if (s.localName === 'style') {
    const id = [...s.attributes].find(a => a.localName === 'styleId')?.value, name = (val(kid(s, 'name')) || '').toLowerCase();
    styles[id] = { level: name === 'title' ? -1 : +(name.match(/^heading (\d)/)?.[1] || 0), toc: /^toc/.test(name) };
  }
  const nx = await xml('word/numbering.xml');
  if (nx) { const abs = {}; for (const n of nx.documentElement.children) { const id = k => [...n.attributes].find(a => a.localName === k)?.value;
    if (n.localName === 'abstractNum') abs[id('abstractNumId')] = val(kid(n, 'lvl', 'numFmt')); if (n.localName === 'num') nums[id('numId')] = abs[val(kid(n, 'abstractNumId'))] === 'bullet' ? 'ul' : 'ol'; } }

  const imgs = {};
  for (const [id, path] of Object.entries(media)) {
    const type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif' }[path.split('.').pop().toLowerCase()];
    if (!type || !zip[path]) continue;
    const b = await zip[path](); if (b.length > 3e6) continue;
    let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
    imgs[id] = `data:${type};base64,${btoa(s)}`;
  }

  const stack = []; // open Word fields; they may span runs and paragraphs
  const fieldOf = () => { for (let i = stack.length - 1; i >= 0; i--) if (stack[i].cite || stack[i].href) return stack[i]; };
  const readInstr = f => {
    const z = f.instr.match(/ZOTERO_ITEM\s+CSL_CITATION\s+({[\s\S]*})/);
    if (z) try { f.cite = JSON.parse(z[1]); } catch { /* unreadable field: keep the visible text */ }
    const l = f.instr.match(/HYPERLINK\s+"([^"]+)"/); if (l && !/\\l/.test(f.instr)) f.href = safeUrl(l[1]);
  };
  function runs(n, out, href) {
    for (const c of n.children) switch (c.localName) {
      case 'r': {
        const pr = kid(c, 'rPr'), b = on(kid(pr, 'b')), i = on(kid(pr, 'i'));
        for (const x of c.children) {
          const push = t => { if (stack.some(f => !f.res)) return; const f = fieldOf(); out.push({ t, b, i, href: href || f?.href, f }); };
          if (x.localName === 't') push(x.textContent);
          else if (x.localName === 'tab') push(' ');
          else if (x.localName === 'br' || x.localName === 'cr') { if (![...x.attributes].some(a => a.localName === 'type' && a.value === 'page')) push('\n'); }
          else if (x.localName === 'noBreakHyphen') push('‑');
          else if (x.localName === 'instrText' && stack.length) stack.at(-1).instr += x.textContent;
          else if (x.localName === 'fldChar') {
            const t = [...x.attributes].find(a => a.localName === 'fldCharType')?.value;
            if (t === 'begin') stack.push({ instr: '' }); else if (t === 'separate' && stack.length) { stack.at(-1).res = true; readInstr(stack.at(-1)); } else if (t === 'end') stack.pop();
          } else if (['drawing', 'pict', 'AlternateContent'].includes(x.localName)) pics(x, out);
        }
        break;
      }
      case 'hyperlink': runs(c, out, safeUrl(rels[[...c.attributes].find(a => a.localName === 'id')?.value] || '') || undefined); break;
      case 'oMath': case 'oMathPara': out.push({ t: [...c.getElementsByTagName('*')].filter(x => x.localName === 't').map(x => x.textContent).join('') }); break;
      case 'del': case 'pPr': case 'moveFrom': break;
      default: if (c.children.length) runs(c, out, href);
    }
  }
  function pics(x, out) { const b = [...x.getElementsByTagName('*')].find(e => e.localName === 'blip'); const id = b && [...b.attributes].find(a => a.localName === 'embed')?.value; if (imgs[id]) out.push({ t: '', img: imgs[id] }); else if ([...x.getElementsByTagName('*')].some(e => e.localName === 'chart')) out.push({ t: '[Word chart: it stays in your original Word file]', i: true }); }
  function para(p) {
    const raw = [], nodes = []; runs(p, raw);
    for (const n of raw) { // several runs of one Zotero field become one citation
      const last = nodes.at(-1);
      if (n.f?.cite) { if (last?.f === n.f) last.t += n.t; else nodes.push({ t: n.t, cite: n.f.cite, f: n.f }); }
      else if (last && !last.cite && !last.img && !n.img && !!last.b === !!n.b && !!last.i === !!n.i && last.href === n.href) last.t += n.t;
      else nodes.push({ t: n.t, b: n.b, i: n.i, href: n.href, img: n.img });
    }
    for (const n of nodes) delete n.f;
    const pr = kid(p, 'pPr'), st = styles[val(kid(pr, 'pStyle'))] || {}, num = val(kid(pr, 'numPr', 'numId'));
    return { k: 'p', level: st.level || 0, toc: !!st.toc, li: num && num !== '0' ? nums[num] || 'ul' : '', nodes };
  }
  const paras = n => [...n.children].flatMap(c => c.localName === 'p' ? [para(c)] : c.localName === 'tbl' ? kids(c, 'tr').flatMap(r => kids(r, 'tc').flatMap(paras)) : c.localName === 'sdt' ? paras(kid(c, 'sdtContent')) : []);
  const blocks = [];
  (function walk(n) {
    for (const c of n.children) {
      if (c.localName === 'p') blocks.push(para(c));
      else if (c.localName === 'tbl') blocks.push({ k: 't', rows: kids(c, 'tr').map(r => [...r.children].flatMap(x => x.localName === 'tc' ? [x] : x.localName === 'sdt' ? kids(kid(x, 'sdtContent'), 'tc') : []).map(paras)) });
      else if (c.localName === 'sdt') walk(kid(c, 'sdtContent'));
    }
  })(doc.documentElement.children[0].localName === 'body' ? doc.documentElement.children[0] : kid(doc.documentElement, 'body'));
  return blocks;
}

/* ---------- PDF (Mozilla PDF.js, fixed version, checksum-verified before it runs) ---------- */
const PV = '6.5.438', CDN = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PV}/`;
const SRI = { 'pdf.min.mjs': 'sha384-6MTG6VynDVMfHzijur0VKc9BdrA6HaXHZd+pK6iGWh2acDj3CibR0CRwHizMoy1N', 'pdf.worker.min.mjs': 'sha384-/+r9qqXFj/8aZJ0d2yiuf6sqAR9T1UyN6NdZoI8cMvzccicdUNx62wDS8JsPedce' };
let lib;
export function pdfjs() {
  return lib ||= (async () => {
    const load = async f => { const r = await fetch(`${CDN}build/${f}`, { integrity: SRI[f] }); return URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'text/javascript' })); };
    const [main, worker] = await Promise.all(Object.keys(SRI).map(load));
    const m = await import(main); m.GlobalWorkerOptions.workerSrc = worker; return m;
  })().catch(e => { lib = null; throw new Error('The PDF reader could not load. Check your internet connection. (' + e.message + ')'); });
}
export async function openPdf(buf) {
  const m = await pdfjs();
  return m.getDocument({ data: buf, standardFontDataUrl: CDN + 'standard_fonts/', cMapUrl: CDN + 'cmaps/', cMapPacked: true, isEvalSupported: false }).promise;
}
export async function readPdf(buf) {
  const pdf = await openPdf(buf), lines = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n), tc = await page.getTextContent();
    const links = (await page.getAnnotations()).filter(a => a.subtype === 'Link' && a.url);
    let cur;
    for (const it of tc.items) {
      if (it.str === undefined) continue;
      const [, , , size, x, y] = it.transform;
      if (it.str) {
        const mx = x + it.width / 2, my = y + size / 3, a = links.find(l => mx >= l.rect[0] && mx <= l.rect[2] && my >= l.rect[1] - 1 && my <= l.rect[3] + 1);
        if (!cur || Math.abs(cur.y - y) > Math.max(2, size * .45)) { cur = { y, x, size: 0, nodes: [] }; lines.push(cur); }
        else if (cur.end != null && x - cur.end > size * .22) cur.nodes.push({ t: ' ' });
        cur.size = Math.max(cur.size, Math.abs(size)); cur.end = x + it.width;
        cur.nodes.push({ t: it.str, href: a ? safeUrl(a.url) || undefined : undefined });
      }
    }
  }
  const sizes = lines.filter(l => l.size).map(l => Math.round(l.size * 2) / 2).sort((a, b) => a - b), body = sizes[Math.floor(sizes.length / 2)] || 10;
  return lines.map(l => ({ k: 'p', level: l.size > body * 1.35 ? 1 : l.size > body * 1.12 ? 2 : 0, li: '', nodes: l.nodes }));
}

/* ---------- plain text and Markdown ---------- */
export function readText(s) {
  const out = []; let table;
  for (let line of s.split(/\r?\n/)) {
    if (/^\s*\|.*\|\s*$/.test(line)) {
      if (/^[\s|:\-]+$/.test(line)) continue;
      if (!table) out.push(table = { k: 't', rows: [] });
      table.rows.push(line.trim().slice(1, -1).split('|').map(c => [{ k: 'p', level: 0, nodes: mdNodes(c.trim()) }])); continue;
    }
    table = null; if (!line.trim()) continue;
    const head = line.match(/^(#{1,6})\s+(.*)/); let li = '';
    if (head) line = head[2];
    else line = line.trim().replace(/^[-*•]\s+(?=\[[ xX]\])/, '').replace(/^\[ \]\s*/, '☐ ').replace(/^\[[xX]\]\s*/, '☒ ').replace(/^([-*•]|\d+[.)])\s+/, (m, b) => { li = /\d/.test(b) ? 'ol' : 'ul'; return ''; });
    out.push({ k: 'p', level: head ? head[1].length : 0, li, nodes: mdNodes(line) });
  }
  return out;
}
function mdNodes(s) {
  const nodes = []; let i = 0;
  s = s.replace(/\*\*([^*]+)\*\*/g, '$1');
  for (const m of s.matchAll(/\[([^\]]+)\]\((https?:[^)\s]+)\)|https?:\/\/[^\s<>)"]+/g)) {
    nodes.push({ t: s.slice(i, m.index) }, { t: m[1] || m[0], href: safeUrl(m[2] || m[0]) || undefined }); i = m.index + m[0].length;
  }
  nodes.push({ t: s.slice(i) }); return nodes.filter(n => n.t);
}

export async function readFile(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'docx') return readDocx(await file.arrayBuffer());
  if (ext === 'pdf') return readPdf(await file.arrayBuffer());
  if (['txt', 'md', 'markdown'].includes(ext)) return readText(await file.text());
  throw new Error(ext === 'doc' ? 'Old .doc files cannot be read here. Open it in Word, choose Save as, and pick .docx.' : 'Please choose a .docx, .pdf, .md or .txt file.');
}
