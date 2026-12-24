import { h, add, today, addDays, weekday, fmt, mins, plural, toDate } from '../util.js';
import { all, settings } from '../store.js';
import { active, status, activity, streak, color, wordsOn } from '../plans.js';
import { CATS } from '../check.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (t, a, ...k) => { const e = document.createElementNS(NS, t); for (const [x, v] of Object.entries(a || {})) if (v != null) e.setAttribute(x, v); e.append(...k); return e; };
let tip; const showTip = (e, text) => { tip ||= document.body.appendChild(h('div.tip')); tip.textContent = text; tip.hidden = false; const b = e.target.getBoundingClientRect(); tip.style.left = Math.min(innerWidth - 190, Math.max(8, b.left + b.width / 2 - 90)) + 'px'; tip.style.top = (b.top > 60 ? b.top - tip.offsetHeight - 6 : b.bottom + 6) + 'px'; }, hideTip = () => { if (tip) tip.hidden = true; };
const hover = (el, text) => { el.setAttribute('tabindex', '0'); el.setAttribute('aria-label', text); for (const ev of ['pointerenter', 'focus']) el.addEventListener(ev, e => showTip(e, text)); for (const ev of ['pointerleave', 'blur']) el.addEventListener(ev, hideTip); return el; };
const nice = m => { if (m <= 4) return 4; const p = 10 ** Math.floor(Math.log10(m)); return [1, 2, 4, 5, 10].map(k => k * p).find(v => v >= m); };

/** Columns over time with one optional target line. rows: [{x label, v, tip}] */
function columns(rows, { target, unit = '', W = 640 } = {}) {
  const  H = 190, L = 40, B = 22, T = 14, max = nice(Math.max(...rows.map(r => r.v), target || 0)), bw = (W - L) / rows.length, w = Math.min(24, bw - 2), y = v => T + (H - T - B) * (1 - v / max), g = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'group' });
  for (const v of [0, max / 2, max]) g.append(s('line', { x1: L, x2: W, y1: y(v), y2: y(v), class: v ? 'grid' : 'axis' }), s('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }, String(Math.round(v))));
  rows.forEach((r, i) => { const x = L + i * bw + (bw - w) / 2, top = y(r.v), hh = y(0) - top, k = Math.min(4, hh, w / 2); if (r.v > 0) g.append(s('path', { d: `M${x},${y(0)}V${top + k}Q${x},${top} ${x + k},${top}H${x + w - k}Q${x + w},${top} ${x + w},${top + k}V${y(0)}Z`, class: 'bar' })); if (r.x) g.append(s('text', { x: x + w / 2, y: H - 6, 'text-anchor': 'middle' }, r.x)); g.append(hover(s('rect', { x: L + i * bw, y: T, width: bw, height: H - T - B, class: 'hit' }), r.tip)); });
  if (target) g.append(s('line', { x1: L, x2: W, y1: y(target), y2: y(target), class: 'target' }), s('text', { x: W, y: y(target) - 5, 'text-anchor': 'end' }, `Goal ${target}${unit}`));
  return g;
}
const table = (head, rows) => h('details.tbl', h('summary', 'Show as table'), h('div.scroll', h('table', h('thead', h('tr', head.map(x => h('th', x)))), h('tbody', rows.map(r => h('tr', r.map(x => h('td', String(x)))))))));

export default function (root) {
  const act = activity(), t = today(), S = settings(), mon = addDays(t, 1 - weekday(t)), sum = (from, n, k) => Array.from({ length: n }, (_, i) => act.get(addDays(from, i))?.[k] || 0).reduce((a, b) => a + b, 0);
  const wkMin = sum(mon, 7, 'min'), wkWords = sum(mon, 7, 'words'), lastMin = sum(addDays(mon, -7), weekday(t), 'min'), read = all('refs').filter(r => r.status === 'read').length, notes = all('notes').length;
  const tile = (l, v, d) => h('div.stat', h('span.small', l), h('strong', v), d && h('span.small', d));
  add(root, [h('header.page', h('h1', 'Progress')),
    h('div.stats', tile('Streak', plural(streak(act), 'day')), tile('Studied this week', mins(wkMin), `${mins(lastMin)} by this day last week`), tile('Words this week', wkWords.toLocaleString('en-GB')), tile('Sources read', String(read), `${plural(notes, 'note')} written`))]);

  /* activity: 26 weeks */
  const start = addDays(mon, -25 * 7), C = 15, g = s('svg', { viewBox: `0 0 ${26 * C + 34} ${7 * C + 20}`, class: 'chart heat', role: 'group' }), months = [];
  ['Mon', 'Wed', 'Fri'].forEach((d, i) => g.append(s('text', { x: 0, y: 18 + (i * 2 + 1) * C - 4 }, d)));
  for (let i = 0; i < 182; i++) { const d = addDays(start, i); if (d > t) break; const a = act.get(d), m = a ? a.min + a.words / 10 + a.days * 10 + a.notes * 3 : 0, l = !m ? 0 : m < 20 ? 1 : m < 60 ? 2 : m < 120 ? 3 : 4, x = 30 + Math.floor(i / 7) * C, dn = +d.slice(8);
    if (dn <= 7 && i % 7 === 0) g.append(s('text', { x, y: 11 }, fmt(d, { month: 'short' })));
    g.append(hover(s('rect', { x, y: 17 + (i % 7) * C, width: C - 2, height: C - 2, rx: 3, class: 'h' + l }), `${fmt(d)}: ${a ? [a.min && mins(a.min), a.days && plural(a.days, 'plan day'), a.words && plural(a.words, 'word'), a.notes && plural(a.notes, 'note')].filter(Boolean).join(', ') || 'no activity' : 'no activity'}`)); }
  add(root, h('section.card', h('h2', 'Activity in the last 26 weeks'), h('div.scroll', g), h('p.legend.small', 'Less', [0, 1, 2, 3, 4].map(l => h('i.sw', { class: 'h' + l })), 'More')));

  /* plans against schedule */
  const plans = active(); if (plans.length) add(root, h('section.card', h('h2', 'Plans'), plans.map(p => { const st = status(p), should = p.days.filter(d => d.n < p.anchor.day || (st.sch.get(d.n) && st.sch.get(d.n) < t)).length / st.total, m = all('sessions').filter(x => x.ref === p.id).reduce((a, x) => a + x.minutes, 0); return h('div.planbar', { css: { '--c': color(p) } }, h('div.row', h('a.grow', { href: '#/plan/' + p.id }, p.title), h('span.small', `${st.done} of ${st.total} days · ${mins(m)} · ${st.late ? st.late + ' behind' : 'on schedule'}`)), h('div.meter', { title: `${Math.round(st.pct * 100)}% finished, ${Math.round(should * 100)}% planned by today` }, h('span', { css: { width: st.pct * 100 + '%' } }), h('i', { css: { left: Math.min(100, should * 100) + '%' } }))); }), h('p.small', 'The small line shows where the schedule expects you to be today.')));

  /* words per day */
  const days = Array.from({ length: 30 }, (_, i) => addDays(t, i - 29)), wr = days.map((d, i) => ({ d, v: act.get(d)?.words || 0, x: i % 7 === 1 ? fmt(d, { day: 'numeric', month: 'short' }) : '' }));
  add(root, h('section.card', h('h2', 'Words written per day'), wr.some(r => r.v) ? [columns(wr.map(r => ({ ...r, tip: `${fmt(r.d)}: ${plural(r.v, 'word')}` })), { target: S.wordGoal }), table(['Date', 'Words'], wr.filter(r => r.v).map(r => [fmt(r.d), r.v]))] : h('p.small', 'Write your first paragraph and this chart starts to grow.')));

  /* writing quality */
  const by = {}; for (const c of all('checks')) { const wk = addDays(c.date, 1 - weekday(c.date)), x = by[wk] ||= { w: 0, n: 0 }; x.w += c.words; x.n += Object.values(c.n).reduce((a, b) => a + b, 0); }
  const wk = Object.entries(by).sort().slice(-16).map(([d, x]) => ({ d, v: x.w ? Math.round(x.n / x.w * 10000) / 10 : 0 })), fx = all('corrections'), cat = Object.keys(CATS).map(c => [c, fx.filter(x => x.cat === c).length]).filter(x => x[1]).sort((a, b) => b[1] - a[1]), top = cat[0]?.[1] || 1;
  add(root, h('div.two', h('section.card', h('h2', 'Suggestions per 1,000 words, by week'), wk.length ? [columns(wk.map(r => ({ v: r.v, x: wk.length < 9 || r === wk.at(-1) || r === wk[0] ? fmt(r.d, { day: 'numeric', month: 'short' }) : '', tip: `Week of ${fmt(r.d)}: ${r.v} per 1,000 words` })), { W: 380 }), h('p.small', 'Lower is better. It compares your own drafts over time.'), table(['Week of', 'Per 1,000 words'], wk.map(r => [fmt(r.d), r.v]))] : h('p.small', 'Appears after you check a draft.')),
    h('section.card', h('h2', 'What you correct most'), cat.length ? h('div.hbars', cat.map(([c, n]) => h('div', h('span', CATS[c].name), h('span.track', h('i', { css: { width: n / top * 100 + '%' } })), h('span', String(n))))) : h('p.small', 'Accept a suggestion in a draft and it is counted here.'))));
  return hideTip;
}
