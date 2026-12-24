// References: APA 7 formatting, CSL conversion, Zotero Web API, and links between notes and drafts.
import { all, get, put, putMany, settings, saveSettings, secrets } from './store.js';
import { sanitize, words } from './util.js';

/* ---------- formatting ---------- */
const initials = f => (f || '').split(/[\s.]+/).filter(Boolean).map(x => x.split('-').map(y => y[0].toUpperCase() + '.').join('-')).join(' ');
const last = c => c.n || c.l || c.f || '';
export const authors = r => { const a = (r.creators || []).filter(c => c.t === 'author'); return a.length ? a : (r.creators || []).filter(c => c.t !== 'contributor').slice(0, 3); };
export const year = r => r.year || 'n.d.';
const shortTitle = r => { const w = (r.title || 'Untitled').split(/\s+/); return w.length > 7 ? w.slice(0, 6).join(' ') + '…' : w.join(' '); };
export function who(r, and = '&') {
  const a = authors(r).map(last);
  return !a.length ? shortTitle(r) : a.length === 1 ? a[0] : a.length === 2 ? `${a[0]} ${and} ${a[1]}` : `${a[0]} et al.`;
}
const fullNames = r => {
  const a = authors(r).map(c => c.n || !c.f ? last(c) : `${c.l}, ${initials(c.f)}`);
  if (a.length > 20) return a.slice(0, 19).join(', ') + ', … ' + a.at(-1);
  return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ', & ' + a.at(-1);
};
const dot = s => !s ? '' : /[.?!…]$/.test(s) ? s : s + '.';
const doiUrl = r => r.doi ? 'https://doi.org/' + r.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//, '') : r.url || '';

/** Letters for sources with the same author and year (2020a, 2020b). */
export function suffixes(refs) {
  const by = {}, out = {}; for (const r of refs) (by[who(r) + year(r)] ||= []).push(r);
  for (const g of Object.values(by)) if (g.length > 1) g.sort((a, b) => (a.title || '').localeCompare(b.title || '')).forEach((r, i) => { out[r.id] = (r.year ? '' : '-') + String.fromCharCode(97 + i); });
  return out;
}
export const sortKey = r => `${authors(r).map(last).join(' ') || r.title} ${r.year || ''} ${r.title}`.toLowerCase();

/** APA reference as [{t, i}] parts, so it can become HTML, plain text or Word. */
export function apaParts(r, sfx = '') {
  const names = fullNames(r), date = `(${year(r)}${sfx}).`, out = [], push = (t, i) => t && out.push({ t, i }), link = doiUrl(r);
  const journal = /journalArticle|magazineArticle|newspaperArticle/.test(r.type), chapter = /bookSection|conferencePaper/.test(r.type);
  const standalone = !journal && !chapter;
  if (names) push(dot(names) + ' ' + date + ' '); 
  push(names ? dot(r.title) : dot(r.title).replace(/\.$/, ''), standalone);
  push(names ? ' ' : `. ${date} `);
  if (journal && r.venue) { push(r.venue, true); if (r.volume) { push(', '); push(r.volume, true); } if (r.issue) push(`(${r.issue})`); if (r.pages) push(`, ${r.pages.replace(/-+/g, '–')}`); push('. '); }
  else if (chapter && r.venue) { push('In '); push(r.venue, true); if (r.pages) push(` (pp. ${r.pages.replace(/-+/g, '–')})`); push('. '); if (r.publisher) push(dot(r.publisher) + ' '); }
  else { const v = r.publisher || r.venue; if (v && v !== names.replace(/\.$/, '')) push(dot(v) + ' '); }
  push(link); return out;
}
export const apaText = (r, s) => apaParts(r, s).map(p => p.t).join('').trim();
export const label = r => `${who(r)}, ${year(r)}`;

/** In-text citation. mode 'n' = Balassa (1965), otherwise (Balassa, 1965). */
export function citeText(refs, mode, loc, sfx = {}) {
  if (!refs.length) return '(missing source)';
  const l = loc ? `, ${loc}` : '';
  if (mode === 'n') return refs.map((r, i) => `${who(r, 'and')} (${year(r)}${sfx[r.id] || ''}${i === refs.length - 1 ? l : ''})`).join('; ');
  return '(' + [...refs].sort((a, b) => sortKey(a).localeCompare(sortKey(b))).map(r => `${who(r)}, ${year(r)}${sfx[r.id] || ''}`).join('; ') + l + ')';
}

/* ---------- CSL (the format inside Zotero's Word citations) ---------- */
const TO_CSL = { journalArticle: 'article-journal', book: 'book', bookSection: 'chapter', report: 'report', webpage: 'webpage', conferencePaper: 'paper-conference', thesis: 'thesis', statute: 'legislation', bill: 'bill', case: 'legal_case', preprint: 'article', dataset: 'dataset', presentation: 'speech', document: 'document', newspaperArticle: 'article-newspaper', magazineArticle: 'article-magazine' };
const FROM_CSL = Object.fromEntries(Object.entries(TO_CSL).map(([a, b]) => [b, a]));
export function toCsl(r) {
  const o = { id: r.zk || r.id, type: TO_CSL[r.type] || 'document', title: r.title };
  const set = (k, v) => { if (v) o[k] = v; };
  set('container-title', r.venue); set('volume', r.volume); set('issue', r.issue); set('page', r.pages); set('publisher', r.publisher); set('DOI', r.doi); set('URL', r.url); set('abstract', r.abstract);
  const a = authors(r); if (a.length) o.author = a.map(c => c.n ? { literal: c.n } : { family: c.l, given: c.f });
  if (/^\d{4}$/.test(r.year)) o.issued = { 'date-parts': [[+r.year]] };
  return o;
}
export function fromCsl(c, zk) {
  return { id: zk ? 'z_' + zk : undefined, zk, type: FROM_CSL[c.type] || 'document', title: c.title || 'Untitled', creators: (c.author || []).map(a => a.literal ? { t: 'author', n: a.literal } : { t: 'author', f: a.given || '', l: a.family || '' }),
    year: String(c.issued?.['date-parts']?.[0]?.[0] || c.issued?.literal?.match(/\d{4}/)?.[0] || ''), venue: c['container-title'] || '', volume: String(c.volume || ''), issue: String(c.issue || ''), pages: c.page || '', publisher: c.publisher || '', doi: c.DOI || '', url: c.URL || '', abstract: (c.abstract || '').replace(/<[^>]+>/g, ''), tags: [], cols: [], status: 'todo', added: Date.now() };
}

/* ---------- Zotero Web API ---------- */
export async function zot(path, opt = {}) {
  const key = opt.key || secrets().zotero; if (!key) throw new Error('Zotero is not connected yet. Add your key in Settings.');
  const res = await fetch('https://api.zotero.org' + path, { ...opt, headers: { 'Zotero-API-Version': '3', 'Zotero-API-Key': key, ...opt.headers } });
  if (res.status === 403 || res.status === 401) throw new Error('Zotero refused the key. Check that it allows library access.');
  if (res.status === 429) throw new Error('Zotero asks to slow down. Try again in a minute.');
  if (!res.ok) throw new Error(`Zotero answered with error ${res.status}.`);
  return res;
}
export async function connectZotero(key) {
  const r = await (await zot('/keys/current', { key })).json();
  if (!r.access?.user?.library) throw new Error('This key has no access to your personal library.');
  await saveSettings({ zuid: String(r.userID), zver: 0 }); return { name: r.username, write: !!r.access.user.write };
}
const venueOf = d => d.publicationTitle || d.bookTitle || d.proceedingsTitle || d.websiteTitle || d.code || '';
export function fromZotero(d, cols = {}) {
  return { id: 'z_' + d.key, zk: d.key, type: d.itemType, title: d.title || d.caseName || d.nameOfAct || d.shortTitle || 'Untitled',
    creators: (d.creators || []).map(c => c.name ? { t: c.creatorType, n: c.name } : { t: c.creatorType, f: c.firstName, l: c.lastName }),
    year: (d.date || d.dateEnacted || d.dateDecided || '').match(/\b(1[5-9]|20)\d\d\b/)?.[0] || '', venue: venueOf(d), volume: d.volume || d.codeNumber || '', issue: d.issue || '', pages: d.pages || '',
    publisher: d.publisher || d.institution || d.university || d.repository || '', doi: d.DOI || '', url: d.url || '', abstract: d.abstractNote || '', tags: (d.tags || []).map(t => t.tag), cols: (d.collections || []).map(k => cols[k]).filter(Boolean), zadd: d.dateAdded || '' };
}
const KEEP = ['status', 'fileId', 'lit', 'added', 'prio'];
/** Adds or refreshes references while keeping your reading status, PDF and answers. */
export function upsertRefs(list) {
  const recs = list.map(r => { const old = get('refs', r.id); const n = { status: 'todo', added: Date.now(), ...r }; if (old) for (const k of KEEP) if (old[k] !== undefined) n[k] = old[k]; return n; })
    .filter(n => { const old = get('refs', n.id); return !old || JSON.stringify({ ...old, u: 0 }) !== JSON.stringify({ ...n, u: 0 }); });
  return putMany('refs', recs).then(() => recs.length);
}
export async function pullZotero(onprogress = () => {}) {
  const s = settings(); if (!s.zuid) throw new Error('Zotero is not connected yet. Add your key in Settings.');
  const base = `/users/${s.zuid}`, cols = {}; let version = s.zver || 0;
  for (let start = 0; ;) { const r = await zot(`${base}/collections?limit=100&start=${start}`), j = await r.json(); for (const c of j) cols[c.key] = c.data.name; start += 100; if (start >= +r.headers.get('Total-Results')) break; }
  const items = [];
  for (let start = 0; ;) {
    const r = await zot(`${base}/items/top?limit=100&start=${start}&since=${s.zver || 0}`), j = await r.json(), total = +r.headers.get('Total-Results');
    version = +r.headers.get('Last-Modified-Version') || version;
    items.push(...j.map(x => x.data).filter(d => !['note', 'attachment', 'annotation'].includes(d.itemType))); start += 100; onprogress(Math.min(start, total), total); if (start >= total) break;
  }
  const n = await upsertRefs(items.map(d => fromZotero(d, cols)));
  await saveSettings({ zver: version, zlast: Date.now() }); return n;
}
const escH = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
/** Saves one note under its source in Zotero. */
export async function pushNote(note) {
  const ref = get('refs', note.refId); if (!ref?.zk) throw new Error('This source is not in Zotero, so the note cannot be sent there.');
  const body = { itemType: 'note', parentItem: ref.zk, tags: (note.tags || []).concat('PhD Desk').map(tag => ({ tag })), note: `<p><strong>${escH(KINDS[note.kind] || 'Note')}${note.page ? ', p. ' + escH(note.page) : ''}</strong></p>` + note.text.split('\n').map(l => `<p>${escH(l)}</p>`).join('') };
  const u = `/users/${settings().zuid}/items`;
  if (note.zk) {
    const cur = await (await zot(`${u}/${note.zk}`)).json();
    await zot(`${u}/${note.zk}`, { method: 'PATCH', body: JSON.stringify({ note: body.note, tags: body.tags }), headers: { 'Content-Type': 'application/json', 'If-Unmodified-Since-Version': String(cur.version) } });
  } else {
    const r = await (await zot(u, { method: 'POST', body: JSON.stringify([body]), headers: { 'Content-Type': 'application/json' } })).json();
    if (!r.success?.[0]) throw new Error(r.failed?.[0]?.message || 'Zotero did not accept the note. Does the key allow write access?');
    note = { ...note, zk: r.success[0] };
  }
  return put('notes', { ...note, zat: Date.now() });
}
/** Adds a reference from a DOI using Crossref. */
export async function byDoi(doi) {
  doi = doi.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//, '').replace(/^doi:\s*/i, '');
  const r = await fetch('https://api.crossref.org/works/' + encodeURIComponent(doi)); if (!r.ok) throw new Error('No publication found for this DOI.');
  const m = (await r.json()).message, c = fromCsl({ ...m, type: m.type === 'journal-article' ? 'article-journal' : m.type === 'book-chapter' ? 'chapter' : m.type, title: m.title?.[0], 'container-title': m['container-title']?.[0] });
  c.id = 'd_' + doi.toLowerCase().replace(/\W+/g, '_'); return c;
}

/* ---------- notes and links between reading and writing ---------- */
export const KINDS = { note: 'Note', quote: 'Quote', finding: 'Finding', method: 'Method', idea: 'My idea', critique: 'Critique' };
export const STATUS = { todo: 'To read', reading: 'Reading', read: 'Read' };
// The ten questions from "how to read a paper" in your article draft (literature matrix).
export const LIT = [['aim', 'Research question or aim'], ['scope', 'Countries, partners and years'], ['data', 'Data source and product level'], ['method', 'Indicators and benchmark'], ['dynamics', 'How change over time is treated'], ['thresholds', 'Thresholds or classes'], ['findings', 'Main findings in two or three lines'], ['limits', 'Limitations: theirs and the ones you see'], ['relation', 'Agrees with, differs from or extends my approach'], ['where', 'Where I will cite it']];
export const notesOf = id => all('notes').filter(n => n.refId === id).sort((a, b) => (+a.page || 1e6) - (+b.page || 1e6) || a.created - b.created);

/** Every sentence in your drafts that cites a source: [{doc, text}]. */
export function usesOf(refId) {
  const out = [];
  for (const doc of all('docs')) {
    if (!doc.html?.includes(refId)) continue;
    const el = sanitize(doc.html);
    for (const c of el.querySelectorAll('span.cite')) {
      if (!(c.dataset.refs || '').split(' ').includes(refId)) continue;
      const block = c.closest('p,li,td,blockquote,h1,h2,h3,h4') || el, m = '\u0001'; c.prepend(m);
      const s = block.textContent.split(/(?<=[.!?])\s+(?=[A-ZŁŚŻ"“(])/).find(x => x.includes(m)) || block.textContent; c.firstChild.remove();
      out.push({ doc, text: s.replace(m, '').trim() });
    }
  }
  return out;
}

const STOP = new Set('about above after again also among and are because been before being between both but can could did does during each for from had has have here how into its more most not now only other our out over own same she should some such than that the their them then there these they this those through too under until very was were what when where which while who will with would you your paper study article using used use based results show shows data analysis'.split(' '));
const terms = t => (t.toLowerCase().match(/[a-ząćęłńóśźż]{4,}/g) || []).filter(w => !STOP.has(w)).map(w => w.replace(/(ies)$/, 'y').replace(/s$/, ''));
/** Sources and notes that share the most distinctive words with a passage. */
export function related(text, exclude = new Set(), limit = 6) {
  const q = new Set(terms(text)); if (q.size < 4) return [];
  const notes = {}; for (const n of all('notes')) (notes[n.refId] ||= []).push(n.text);
  const docs = all('refs').map(r => ({ r, w: new Set(terms(`${r.title} ${r.abstract || ''} ${(r.tags || []).join(' ')} ${(notes[r.id] || []).join(' ')}`)), has: !!notes[r.id] }));
  const df = {}; for (const d of docs) for (const w of d.w) if (q.has(w)) df[w] = (df[w] || 0) + 1;
  return docs.filter(d => !exclude.has(d.r.id)).map(d => { const hit = [...d.w].filter(w => q.has(w)); return { ref: d.r, hit, score: hit.reduce((a, w) => a + Math.log(1 + docs.length / df[w]), 0) / Math.sqrt(8 + d.w.size) * (d.has ? 1.3 : 1) }; })
    .filter(x => x.hit.length >= 2).sort((a, b) => b.score - a.score).slice(0, limit);
}
export const search = (q, list = all('refs')) => { const t = q.toLowerCase().split(/\s+/).filter(Boolean); return !t.length ? list : list.filter(r => { const s = `${(r.creators || []).map(c => `${c.f || ''} ${last(c)}`).join(' ')} ${r.year} ${r.title} ${r.venue} ${(r.tags || []).join(' ')}`.toLowerCase(); return t.every(w => s.includes(w)); }); };
export const wordCount = html => { const el = sanitize(html || ''); for (const m of el.querySelectorAll('.math')) m.remove(); for (const b of el.querySelectorAll('p,li,td,h1,h2,h3,h4')) b.append(' '); return words(el.textContent); };
