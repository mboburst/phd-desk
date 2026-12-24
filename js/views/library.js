import { h, add, btn, icon, dialog, confirmBox, toast, pickFile, dropzone, plural, saveFile, today, debounce, fmt, clear } from '../util.js';
import { all, get, put, del, putFile, getFile, delFile, secrets } from '../store.js';
import { who, year, apaParts, apaText, notesOf, usesOf, KINDS, STATUS, LIT, search, pullZotero, pushNote, byDoi, upsertRefs, fromCsl } from '../refs.js';
import { openPdf } from '../docs.js';
import { getPaper } from '../access.js';
import { timerBtn } from './day.js';

const F = { q: '', col: '', status: '', tab: 'sources', sort: 'added', limit: 60 };
const go = (id, what = 'ref') => { location.hash = `#/${what}/${id}`; };

export default function (root) {
  const refs = all('refs'), cols = [...new Set(refs.flatMap(r => r.cols || []))].sort((a, b) => a.localeCompare(b)), body = h('div');
  const tab = (k, l) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(F.tab === k), onclick: e => { F.tab = k; for (const b of e.currentTarget.parentNode.children) b.setAttribute('aria-selected', String(b === e.currentTarget)); draw(); } }, l);
  add(root, [h('header.page', h('h1', 'Library'), h('div.row', btn('Update from Zotero', async e => { const b = e.currentTarget; b.disabled = true; try { const n = await pullZotero((a, t) => { b.lastChild.textContent = `${a} of ${t}`; }); toast(n ? `${plural(n, 'source')} added or updated.` : 'Your library is up to date.'); root.replaceChildren(); (await import('./library.js')).default(root); } catch (x) { toast(x.message, { bad: true, action: secrets().zotero ? '' : 'Settings', onaction: () => { location.hash = '#/settings'; } }); b.disabled = false; b.lastChild.textContent = 'Update from Zotero'; } }, { ico: 'sync' }), btn('Add a source', addSource, { ico: 'plus', cls: 'primary' }))),
    h('div.tabs', { role: 'tablist' }, tab('sources', `Sources (${refs.length})`), tab('notes', `Notes (${all('notes').length})`), tab('matrix', 'Literature matrix')),
    h('div.filters', h('label.searchbox', icon('search'), h('input', { type: 'search', placeholder: 'Author, title, year, note…', value: F.q, 'aria-label': 'Search', oninput: debounce(e => { F.q = e.target.value; F.limit = 60; draw(); }, 150) })),
      h('select', { 'aria-label': 'Collection', onchange: e => { F.col = e.target.value; draw(); } }, h('option', { value: '' }, 'All collections'), cols.map(c => h('option', { value: c, selected: c === F.col }, c))),
      h('select', { 'aria-label': 'Reading status', onchange: e => { F.status = e.target.value; draw(); } }, h('option', { value: '' }, 'Any status'), Object.entries(STATUS).map(([k, v]) => h('option', { value: k, selected: k === F.status }, v))),
      h('select', { 'aria-label': 'Sort', onchange: e => { F.sort = e.target.value; draw(); } }, [['added', 'Newest first'], ['author', 'By author'], ['year', 'By year']].map(([k, v]) => h('option', { value: k, selected: k === F.sort }, v)))), body]);
  const inFilter = r => r && (!F.col || r.cols?.includes(F.col)) && (!F.status || r.status === F.status);
  function draw() {
    clear(body); const nn = {}; for (const n of all('notes')) nn[n.refId] = (nn[n.refId] || 0) + 1;
    if (F.tab === 'notes') return notesTab();
    let list = search(F.q, refs.filter(inFilter));
    list.sort(F.sort === 'author' ? (a, b) => who(a).localeCompare(who(b)) : F.sort === 'year' ? (a, b) => (b.year || '').localeCompare(a.year || '') : (a, b) => (b.zadd || '').localeCompare(a.zadd || '') || b.added - a.added);
    if (F.tab === 'matrix') return matrix(list);
    if (!list.length) { add(body, h('div.empty', h('h2', refs.length ? 'Nothing matches' : 'Your library is empty'), h('p', refs.length ? 'Try fewer words or another collection.' : 'Connect Zotero in Settings, or add a source by DOI.'))); return; }
    add(body, h('div.reflist', list.slice(0, F.limit).map(r => h('a.refrow', { href: '#/ref/' + r.id }, h('span.st', { class: r.status, title: STATUS[r.status] }), h('span.grow', r.creators?.length ? [h('strong', `${who(r)} (${year(r)})`), h('span.t', r.title)] : h('strong', `${r.title} (${year(r)})`), h('span.small', [r.venue, (r.cols || []).join(', ')].filter(Boolean).join(' · '))), r.fileId && h('span.tag', 'PDF'), nn[r.id] && h('span.tag', plural(nn[r.id], 'note'))))),
      list.length > F.limit && btn(`Show more (${list.length - F.limit})`, () => { F.limit += 100; draw(); }));
  }
  function notesTab() {
    const t = F.q.toLowerCase().split(/\s+/).filter(Boolean), list = all('notes').filter(n => { const r = get('refs', n.refId); if ((F.col || F.status) && !inFilter(r)) return false; const s = `${n.text} ${(n.tags || []).join(' ')} ${r ? who(r) + ' ' + r.title : ''}`.toLowerCase(); return t.every(w => s.includes(w)); }).sort((a, b) => b.created - a.created);
    add(body, list.length ? h('div.notes', list.map(n => noteCard(n, draw, true))) : h('div.empty', h('h2', 'No notes here yet'), h('p', 'Open a source and write your first note, or select text in a PDF to save a quote.')));
  }
  function matrix(list) {
    const rows = list.filter(r => r.lit && Object.values(r.lit).some(Boolean));
    add(body, h('div.row', h('p.small.grow', 'Ten questions for every paper, from the guide in your article draft. Fill them in on each source page.'), rows.length > 0 && btn('Download as CSV', () => { const q = s => `"${String(s || '').replace(/"/g, '""')}"`; saveFile('literature_matrix.csv', '\ufeff' + [['Source', 'Title', ...LIT.map(l => l[1])], ...rows.map(r => [`${who(r)} (${year(r)})`, r.title, ...LIT.map(l => r.lit[l[0]])])].map(r => r.map(q).join(',')).join('\r\n'), 'text/csv'); }, { ico: 'download', cls: 'small' })),
      rows.length ? h('div.scroll', h('table.matrix', h('thead', h('tr', h('th', 'Source'), LIT.map(l => h('th', l[1])))), h('tbody', rows.map(r => h('tr', h('th', h('a', { href: '#/ref/' + r.id }, `${who(r)} (${year(r)})`)), LIT.map(l => h('td', r.lit[l[0]] || ''))))))) : h('div.empty', h('h2', 'The matrix is empty'), h('p', 'Open a source and answer a few of the questions under "Literature matrix".')));
  }
  draw();
}

async function addSource() {
  const doi = h('input', { placeholder: '10.1111/…' }), title = h('input'), au = h('input', { placeholder: 'Balassa, Bela; Bauwens, Luc' }), yr = h('input'), ven = h('input');
  const r = await dialog('Add a source', close => [h('form.stack', { onsubmit: async e => { e.preventDefault(); try { close(await byDoi(doi.value)); } catch (x) { toast(x.message, { bad: true }); } } }, h('label', 'DOI (the details are filled in for you)', doi), h('div.row.end', h('button.btn.primary', { type: 'submit' }, 'Find by DOI'))),
    h('details', h('summary', 'Enter by hand'), h('form.stack', { onsubmit: e => { e.preventDefault(); if (title.value.trim()) close({ ...fromCsl({ type: 'article-journal', title: title.value.trim(), 'container-title': ven.value }), year: yr.value.trim(), creators: au.value.split(';').map(a => a.trim()).filter(Boolean).map(a => { const [l, f] = a.split(',').map(x => x.trim()); return { t: 'author', l, f: f || '' }; }) }); } }, h('label', 'Title', title), h('label', 'Authors', au), h('div.two', h('label', 'Year', yr), h('label', 'Journal or publisher', ven)), h('div.row.end', h('button.btn', { type: 'submit' }, 'Add'))))]);
  if (!r) return; r.id ||= 'm_' + Date.now().toString(36); await upsertRefs([r]); go(r.id);
}

export function noteCard(n, redraw, withRef) {
  const r = get('refs', n.refId);
  return h('article.note', { class: n.kind }, h('header', h('span.kind', KINDS[n.kind] || 'Note'), n.page && h('span.small', 'p. ' + n.page), withRef && r && h('a.small', { href: '#/ref/' + r.id }, `${who(r)} (${year(r)})`), h('span.grow'),
    r?.zk && secrets().zotero && h('button.link.small', { type: 'button', title: n.zk ? 'Send your latest changes to Zotero' : 'Save this note under the source in Zotero', onclick: async e => { e.target.disabled = true; try { await pushNote(n); toast('Saved in Zotero.'); redraw(); } catch (x) { toast(x.message, { bad: true }); e.target.disabled = false; } } }, n.zk ? (n.u > (n.zat || 0) + 2000 ? 'Update in Zotero' : 'In Zotero') : 'Send to Zotero'),
    h('button.link.small', { type: 'button', onclick: async () => { const t = h('textarea', { rows: 6, value: n.text }), p = h('input', { value: n.page || '' }), k = kindPick(n.kind); if (await dialog('Edit note', close => [h('div.two', h('label', 'Type', k), h('label', 'Page', p)), t, h('div.row.end', btn('Save', () => close(true), { cls: 'primary' }))])) { await put('notes', { ...n, text: t.value.trim(), page: p.value.trim(), kind: k.value }); redraw(); } } }, 'Edit'),
    h('button.link.small', { type: 'button', onclick: async () => { await del('notes', n.id); redraw(); toast('Note deleted.', { action: 'Undo', onaction: async () => { await put('notes', n); redraw(); } }); } }, 'Delete')),
    n.text.split('\n').filter(Boolean).map(l => h('p', l)), n.tags?.length > 0 && h('p.small', n.tags.map(t => '#' + t).join(' ')));
}
const kindPick = v => h('select', { 'aria-label': 'Type of note' }, Object.entries(KINDS).map(([k, l]) => h('option', { value: k, selected: k === v }, l)));

/** Form for a new note. Returns the element; .fill(text, page) prepares a quote. */
export function noteForm(ref, onsaved) {
  const kind = kindPick('note'), page = h('input.pno', { placeholder: 'Page', 'aria-label': 'Page' }), text = h('textarea', { rows: 3, placeholder: 'Write it in your own words. #tags work too.', 'aria-label': 'Note' });
  const save = async () => { const t = text.value.trim(); if (!t) return; await put('notes', { refId: ref.id, kind: kind.value, page: page.value.trim(), text: t, tags: [...t.matchAll(/#([\p{L}\d_-]+)/gu)].map(m => m[1]), created: Date.now(), date: today() }); if (ref.status === 'todo') await put('refs', { ...get('refs', ref.id), status: 'reading' }); text.value = ''; onsaved(); };
  const f = h('form.noteform', { onsubmit: e => { e.preventDefault(); save(); } }, h('div.row', kind, page, h('span.grow'), h('button.btn.small.primary', { type: 'submit' }, 'Save note')), text);
  text.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); } });
  f.fill = (t, p) => { text.value = t; page.value = p; kind.value = 'quote'; text.focus(); }; return f;
}

/* ---------- one source ---------- */
export function refPage(root, id) {
  const r = get('refs', id); if (!r) { add(root, h('p', 'This source is not in your library. ', h('a', { href: '#/library' }, 'Back to Library'))); return; }
  const save = patch => put('refs', { ...get('refs', id), ...patch }), notes = h('div.notes'), uses = usesOf(id);
  const drawNotes = () => { clear(notes); const l = notesOf(id); add(notes, l.length ? l.map(n => noteCard(n, drawNotes)) : h('p.small', 'No notes yet. What is the one thing you want to remember from this source?')); };
  const attach = async files => { const f = files.find(f => /\.pdf$/i.test(f.name)); if (!f) { toast('Please choose a PDF file.', { bad: true }); return; } const old = get('refs', id).fileId; await save({ fileId: await putFile(f, f.name), status: r.status === 'todo' ? 'reading' : r.status }); if (old) delFile(old); go(id, 'read'); };
  const link = r.doi ? 'https://doi.org/' + r.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//, '') : r.url, pdf = r.att?.find(a => a.ct === 'application/pdf');
  add(root, [h('div.crumbs', h('a', { href: '#/library' }, icon('back'), 'Library')),
    h('header.page', h('div', h('h1.ref', r.title), h('p', `${who(r, 'and')} (${year(r)})`, r.venue && [' · ', h('i', r.venue)]))),
    h('div.row.wrap', h('select', { 'aria-label': 'Reading status', onchange: e => save({ status: e.target.value }) }, Object.entries(STATUS).map(([k, v]) => h('option', { value: k, selected: k === r.status }, v))),
      btn(r.prio ? 'On reading list' : 'Read next', async e => { const p = !get('refs', id).prio; await save({ prio: p }); e.target.closest('button').lastChild.textContent = p ? 'On reading list' : 'Read next'; }, { ico: 'book' }),
      r.fileId ? h('a.btn.primary', { href: '#/read/' + id }, icon('book'), h('span', 'Read the PDF')) : btn('Attach the PDF', async () => attach(await pickFile('.pdf')), { ico: 'upload', cls: 'primary' }),
      !r.fileId && btn('Get the paper', () => getPaper(r)),
      link && h('a.btn', { href: link, target: '_blank', rel: 'noopener' }, icon('link'), h('span', 'Publisher page')), r.zk && h('a.btn', { href: `zotero://select/library/items/${r.zk}` }, 'Show in Zotero'), pdf && h('a.btn', { href: `zotero://open-pdf/library/items/${pdf.k}` }, 'Open PDF in Zotero'),
      btn('Copy APA reference', () => navigator.clipboard.writeText(apaText(r)).then(() => toast('Reference copied.')), {}), !r.zk && btn('Delete', async () => { if (await confirmBox('Delete this source?', 'Its notes will be deleted too. This cannot be undone.', 'Delete', true)) { for (const n of notesOf(id)) await del('notes', n.id); if (r.fileId) delFile(r.fileId); await del('refs', id); location.hash = '#/library'; } }, { ico: 'trash' })),
    h('div.cols', dropzone(h('div.col-main', h('section.sec', h('h2', 'Notes'), noteForm(r, drawNotes), notes),
      h('section.sec', h('h2', 'Where you use it'), uses.length ? h('ul.uses', uses.map(u => h('li', h('a', { href: '#/doc/' + u.doc.id }, u.doc.title), h('p', u.text)))) : h('p.small', 'You have not cited this source in a draft yet.'))), attach),
    h('aside.col-side', h('section.card', h('h2', 'Reference'), h('p.apa', apaParts(r).map(p => p.i ? h('i', p.t) : p.t)), (r.cols?.length > 0 || r.tags?.length > 0) && h('p.small', [...(r.cols || []), ...(r.tags || []).slice(0, 8).map(t => '#' + t)].join(' · '))),
      r.abstract && h('details.card', { open: r.abstract.length < 900 }, h('summary', 'Abstract'), h('p', r.abstract)),
      h('details.card', { open: !!r.lit }, h('summary', 'Literature matrix'), LIT.map(([k, l]) => h('label.lit', l, h('textarea', { rows: 2, value: r.lit?.[k] || '', onchange: e => save({ lit: { ...get('refs', id).lit, [k]: e.target.value.trim() } }) }))))))]);
  drawNotes();
}

/* ---------- PDF reader: select text to keep it as a quote with its page ---------- */
export function readPage(root, id) {
  const r = get('refs', id), pages = h('div.pages', { tabIndex: 0 }), notes = h('div.notes'), info = h('span.small', '1'), form = noteForm(r, () => drawNotes()), quote = btn('Save as quote', () => {}, { ico: 'quote', cls: 'primary small floatq' }); quote.hidden = true;
  let pdf, scale = 1.25, page = 1, obs, dead = false; const drawNotes = () => { clear(notes); add(notes, notesOf(id).map(n => noteCard(n, drawNotes))); };
  root.classList.add('full');
  const jump = n => pages.children[Math.min(Math.max(n, 1), pages.children.length) - 1]?.scrollIntoView();
  const tbtn = h('span'); const drawT = () => { clear(tbtn); add(tbtn, timerBtn('read', id, `Reading: ${who(r)}`, drawT)); }; drawT();
  add(root, [h('div.crumbs.reader', h('a', { href: '#/ref/' + id }, icon('back'), `${who(r)} (${year(r)})`), h('span.grow'), btn('', () => jump(page - 1), { ico: 'back', title: 'Previous page', 'aria-label': 'Previous page' }), info, btn('', () => jump(page + 1), { ico: 'next', title: 'Next page', 'aria-label': 'Next page' }), btn('−', () => zoom(.87), { title: 'Smaller', 'aria-label': 'Smaller' }), btn('+', () => zoom(1.15), { title: 'Larger', 'aria-label': 'Larger' }), tbtn),
    h('div.readcols', pages, h('aside.col-side', h('section.card', h('h2', 'Notes'), h('p.small', 'Select text in the PDF to save it as a quote.'), form), notes)), quote]);
  drawNotes();
  async function layout() {
    obs?.disconnect(); clear(pages); const first = (await pdf.getPage(1)).getViewport({ scale });
    for (let i = 1; i <= pdf.numPages; i++) add(pages, h('div.pg', { data: { n: i }, css: { width: first.width + 'px', height: first.height + 'px' } }));
    obs = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting && !e.target.firstChild) draw(e.target).catch(console.error); }, { root: pages, rootMargin: '600px' });
    for (const p of pages.children) obs.observe(p);
  }
  async function draw(el) {
    const m = await import('../docs.js').then(d => d.pdfjs()), pg = await pdf.getPage(+el.dataset.n), v = pg.getViewport({ scale }), dpr = Math.min(devicePixelRatio || 1, 2), c = h('canvas', { width: Math.floor(v.width * dpr), height: Math.floor(v.height * dpr) }), tl = h('div.textLayer');
    if (dead || el.firstChild) return; el.style.width = v.width + 'px'; el.style.height = v.height + 'px'; el.style.setProperty('--scale-factor', scale); el.style.setProperty('--total-scale-factor', scale); el.append(c, tl);
    await pg.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: v, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined }).promise;
    await new m.TextLayer({ textContentSource: pg.streamTextContent(), container: tl, viewport: v }).render();
  }
  const zoom = f => { const keep = page; scale = Math.min(3, Math.max(.5, scale * f)); layout().then(() => jump(keep)); };
  pages.addEventListener('scroll', () => { const mid = pages.scrollTop + pages.clientHeight / 3; const p = [...pages.children].findLast(x => x.offsetTop <= mid); page = +(p?.dataset.n || 1); info.textContent = `${page} of ${pdf?.numPages || '…'}`; quote.hidden = true; }, { passive: true });
  const onsel = () => {
    const s = getSelection(), t = s.toString().replace(/-\n(?=[a-z])/g, '').replace(/\s+/g, ' ').trim(), el = s.anchorNode?.parentElement?.closest('.pg'); if (!el || t.length < 3) { quote.hidden = true; return; }
    const b = s.getRangeAt(0).getBoundingClientRect(); quote.style.left = Math.max(8, Math.min(b.left, innerWidth - 180)) + 'px'; quote.style.top = Math.min(b.bottom + 8, innerHeight - 50) + 'px'; quote.hidden = false;
    quote.onclick = () => { form.fill(`“${t}”`, el.dataset.n); quote.hidden = true; s.removeAllRanges(); };
  };
  document.addEventListener('pointerup', onsel);
  (async () => { const f = await getFile(r.fileId); if (!f) { add(pages, h('p.pad', 'This PDF is not on this device yet. It arrives with the next sync, or attach it again on the source page.')); return; } add(pages, h('p.pad', 'Opening the PDF…')); pdf = await openPdf(await f.blob.arrayBuffer()); scale = Math.min(1.6, Math.max(.6, (pages.clientWidth - 62) / (await pdf.getPage(1)).getViewport({ scale: 1 }).width)); info.textContent = `1 of ${pdf.numPages}`; if (!dead) await layout(); })().catch(e => { clear(pages); add(pages, h('p.pad', e.message)); });
  return () => { dead = true; root.classList.remove('full'); document.removeEventListener('pointerup', onsel); obs?.disconnect(); pdf?.destroy?.(); };
}
