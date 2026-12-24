// Finds a day-by-day plan inside a document. Two layouts are understood, and the richer result wins:
//   1. tables with a "Day" column (one row per day)
//   2. "Day N" headings, boxes or lines, followed by that day's content
import { txt } from './docs.js';
import { strip } from './util.js';

const DAYWORD = '(?:day|dzień|dzien|kun|день|tag)';
const MARK = new RegExp(`^[▶■►●•\\s]*${DAYWORD}\\s+(\\d{1,3})\\b(?!\\s*(?:[–—-]|to|and|do)\\s*\\d)[\\s·:.|–—-]*(.*)$`, 'i');
const TIMED = /^(.{2,60}?)\s*\(\s*(?:≈|~|about)?\s*(\d+)(?:\s*[–-]\s*(\d+))?\s*(min|h)?[^)]{0,12}\)\s*$/i;
const BOX = /^[☐☒☑✓✔□■▢]\s*/, DONE = /^[☒☑]/;
const clean = s => s.replace(/\s+/g, ' ').trim();
const cellText = c => c.map(txt).filter(Boolean).join('\n');

/* ---------- videos ---------- */
const secs = s => s.split(':').reduce((a, x) => a * 60 + +x, 0);
export function videosIn(text) {
  const out = [];
  for (const m of text.matchAll(/\[([^\]]*)\]\((https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?[^)\s]*?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})[^)]*)\)/g)) {
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 60).split('[')[0], v = { id: m[3], title: m[1] || 'Video', url: m[2] };
    const r = after.match(/^\s*,?\s*(\d+:\d\d(?::\d\d)?)\s*[–-]\s*(\d+:\d\d(?::\d\d)?|end)/), from = after.match(/^\s*(?:from)\s+(\d+:\d\d)/), first = after.match(/first\s+(\d+)\s*min/i);
    if (r) { v.start = secs(r[1]); if (r[2] !== 'end') v.end = secs(r[2]); } else if (from) v.start = secs(from[1]); else if (first) v.end = first[1] * 60;
    const look = after.match(/look for:?\s*(.*)/i); if (look) v.hint = look[1];
    out.push(v);
  }
  return out;
}
export const isWriting = t => /^(?:write(?!\s+(?:down|the\s+first|the\s+\d))|draft|summari[sz]e|describe|explain|compose|napisz|opisz|streść)\b/i.test(strip(t)) || /\b(?:one page|essay|paragraph|motivation note|abstract|memo|cover letter)\b.*$/i.test(strip(t)) && /\bwrite|draft\b/i.test(t);

/* ---------- layout 1: tables with a Day column ---------- */
function fromTables(blocks) {
  const days = []; let phase = '', goal = '';
  for (const b of blocks) {
    if (b.k === 'p') {
      const t = txt(b); if (!t || b.toc) continue;
      if (b.level > 0) { phase = strip(t); goal = ''; } else if (/^goal\s*:/i.test(t)) goal = strip(t.replace(/^goal\s*:\s*/i, ''));
      continue;
    }
    const head = b.rows[0]?.map(c => strip(cellText(c)).trim()) || [];
    const col = head.findIndex(x => new RegExp(`^(${DAYWORD}s?|nr|no\\.?|#)$`, 'i').test(x)); if (col < 0 || b.rows.length < 2) continue;
    for (const r of b.rows.slice(1)) {
      const n = +(cellText(r[col] || []).match(/^\D{0,6}(\d{1,3})$/)?.[1]); if (!n) continue;
      const day = { n, title: '', phase, goal, sections: [], notes: [], minutes: 0 };
      head.forEach((name, i) => {
        if (i === col || !r[i]) return; const cell = cellText(r[i]);
        if (!name || /^(✓|✔|☐|done|status|tick)$/i.test(name)) { if (/[☒☑✓✔]|^(x|done|yes)$/i.test(cell)) day.done = true; return; }
        if (/^(date|data)$/i.test(name)) return;
        if (!day.title && /^(focus|topic|title|theme|temat|subject|mavzu)$/i.test(name)) { day.title = strip(cell); return; }
        const names = name.split(' · '), parts = cell.split(' · ');
        const chunks = names.length > 1 && parts.length >= names.length ? [parts.slice(0, parts.length - names.length + 1).join(' · '), ...parts.slice(1 - names.length)] : [cell];
        chunks.forEach((c, j) => {
          const items = c.split('\n').map(clean).filter(x => strip(x)); if (!items.length) return;
          const m = names[chunks.length > 1 ? j : 0].match(TIMED), full = chunks.length > 1 ? names[j] : name;
          day.sections.push({ title: m ? clean(m[1]) : full, min: m ? +m[2] : 0, items: items.map(t => ({ text: t.replace(BOX, ''), done: DONE.test(t) || undefined })) });
        });
      });
      days.push(day);
    }
  }
  return days;
}

/* ---------- layout 2: "Day N" markers ---------- */
function fromMarkers(blocks) {
  const marks = []; let phase = '';
  blocks.forEach((b, i) => {
    let t, sub = '', level = 0;
    if (b.k === 't') { if (b.rows.length !== 1 || b.rows[0].length !== 1) return; const ps = b.rows[0][0].map(txt).filter(Boolean); t = ps[0] || ''; sub = ps.slice(1).join(' '); }
    else { t = txt(b); level = b.level; if (b.toc || !t) return; }
    t = strip(t); const m = t.match(MARK);
    if (m && t.length < 160 && !BOX.test(txt(b.k === 'p' ? b : { nodes: [] }))) marks.push({ i, n: +m[1], level, title: strip(sub) || clean(m[2]), phase: sub ? clean(m[2]) : phase });
    else if (b.k === 'p' && level > 0) phase = t;
  });
  const best = new Map();
  marks.forEach((m, j) => {
    let end = marks[j + 1]?.i ?? blocks.length; const stop = Math.max(m.level, 2);
    for (let i = m.i + 1; i < end; i++) if (blocks[i].k === 'p' && blocks[i].level > 0 && blocks[i].level <= (m.level === 1 ? 1 : stop) && txt(blocks[i])) { end = i; break; }
    const body = blocks.slice(m.i + 1, end), size = body.reduce((a, b) => a + (b.k === 'p' ? txt(b).length : 80), 0);
    if (size > (best.get(m.n)?.size ?? -1)) best.set(m.n, { ...m, body, size });
  });
  return [...best.values()].sort((a, b) => a.n - b.n).map(readDay);
}

function readDay({ n, title, phase, body }) {
  const day = { n, title: title.replace(/^[·:\s-]+/, ''), phase, goal: '', sections: [], notes: [], minutes: 0 };
  let sec, last;
  const section = (t, min = 0) => { sec = { title: t, min, items: [] }; day.sections.push(sec); last = null; };
  const item = (t, done) => { if (!sec) section('Tasks'); last = { text: t, done: done || undefined }; sec.items.push(last); };
  const boxed = body.some(b => b.k === 'p' && BOX.test(txt(b)));
  for (const b of body) {
    if (b.k === 't') {
      const rows = b.rows.map(r => r.map(cellText));
      if (rows.every(r => r.length === 1)) { const ls = rows.map(r => r[0]).join('\n').split('\n').filter(Boolean); if (ls.length) day.notes.push(ls.length > 1 && ls[0].length < 70 ? { title: strip(ls[0]), text: ls.slice(1).join('\n') } : { title: sec?.title && !sec.items.length ? sec.title : 'Note', text: ls.join('\n') }); }
      else if (rows.every(r => r.length === 2 && strip(r[0]).length < 30)) for (const [k, v] of rows) { section(strip(k)); for (const x of v.split('\n')) if (strip(x).trim()) item(x.replace(/^[▶■►]\s*/, '')); sec = null; }
      else day.notes.push({ title: sec?.title || 'Table', rows });
      last = null; continue;
    }
    const t = txt(b); if (!strip(t) || b.toc) continue; const plain = strip(t);
    if (/^goal\s*:/i.test(plain)) { day.goal = clean(plain.replace(/^goal\s*:\s*/i, '')); continue; }
    if (/^output( of the day)?\s*:/i.test(plain)) { day.output = clean(plain.replace(/^output[^:]*:\s*/i, '')); continue; }
    if (BOX.test(t)) {
      if (new RegExp(`^${DAYWORD}\\s+${n}\\s+(done|complete)`, 'i').test(plain.replace(BOX, ''))) { if (DONE.test(t)) day.done = true; continue; }
      item(clean(t.replace(BOX, '')), DONE.test(t)); continue;
    }
    const m = plain.match(TIMED);
    if (m && plain.length < 70) { section(clean(m[1]), +(m[3] || m[2]) * (m[4]?.toLowerCase() === 'h' ? 60 : 1)); continue; }
    const allBold = b.nodes.filter(x => x.t.trim()).every(x => x.b);
    if (b.level > 0 || (!b.li && plain.length < 42 && !/[.!?;,]$/.test(plain) && (allBold || boxed) && !/https?:/.test(t))) { section(plain.replace(/:$/, '')); continue; }
    if (b.li) { item(t); continue; }
    const lab = t.match(/^([A-Z][\w ’']{2,38}):\s+(.{8,})$/s);
    if (lab) { day.notes.push({ title: lab[1], text: lab[2] }); continue; }
    if (boxed && last) { last.answer = (last.answer ? last.answer + '\n\n' : '') + plain; continue; } // text the person typed under a task
    if (boxed || plain.length > 220) day.notes.push({ title: 'Note', text: t }); else item(t);
  }
  day.sections = day.sections.filter(s => s.items.length);
  return day;
}

const weight = days => days.reduce((a, d) => a + d.title.length + d.sections.reduce((x, s) => x + s.items.reduce((y, i) => y + i.text.length, 0), 0) + d.notes.length * 40, 0);

export function parsePlan(blocks, filename = '') {
  const a = fromTables(blocks), b = fromMarkers(blocks);
  let days = weight(a) >= weight(b) ? a : b;
  const seen = new Map(); for (const d of days) if (!seen.has(d.n)) seen.set(d.n, d);
  days = [...seen.values()].sort((x, y) => x.n - y.n);
  for (const d of days) {
    for (const x of d.sections) x.items = x.items.filter(i => /[\p{L}\d]/u.test(i.text)); d.sections = d.sections.filter(x => x.items.length); // cells with only a dash
    d.minutes = d.sections.reduce((s, x) => s + (x.min || 0), 0);
    d.sections.forEach((s, i) => s.items.forEach((x, j) => { x.id = `${i}.${j}`; }));
    if (!d.title) d.title = strip(d.sections[0]?.items[0]?.text || '').slice(0, 80) || `Day ${d.n}`;
  }
  const first = blocks.find(x => x.k === 'p' && x.level === -1 && txt(x)) || blocks.find(x => x.k === 'p' && !x.toc && txt(x) && txt(x).length < 120);
  let title = strip(first ? txt(first) : '') || filename.replace(/\.\w+$/, '').replace(/[_]+/g, ' ');
  if (title === title.toUpperCase()) title = title[0] + title.slice(1).toLowerCase().replace(/\bsam\b/g, 'SAM').replace(/\bphd\b/g, 'PhD');
  title = title.replace(/^Sam\b/, 'SAM');
  return { title, days };
}

/** A regular plan from a weekly pattern: tasks[weekday 1-7] = "line\nline". */
export function makePlan(title, weeks, tasks) {
  const days = [], active = [1, 2, 3, 4, 5, 6, 7].filter(d => (tasks[d] || '').trim());
  for (let w = 1, n = 1; w <= weeks; w++) for (const d of active) {
    const items = tasks[d].split('\n').map(clean).filter(Boolean).map((text, j) => ({ id: `0.${j}`, text: text.replace(/(^|\s)(https?:\/\/\S+)/g, (m, s, u) => `${s}[${/youtu/.test(u) ? 'Video' : new URL(u).hostname}](${u})`) }));
    days.push({ n: n++, title: strip(items[0].text).slice(0, 70), phase: `Week ${w}`, goal: '', sections: [{ title: 'Tasks', min: 0, items }], notes: [], minutes: 0 });
  }
  return { title, days, weekdays: active };
}
