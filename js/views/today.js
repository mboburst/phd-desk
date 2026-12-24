import { h, add, btn, icon, today, addDays, weekday, fmt, toDate, relDay, mins, plural, toast, pickFile } from '../util.js';
import { all, get, put, settings, restore } from '../store.js';
import { active, status, reminders, reschedule, streak, activity, color, isDone, wordsOn } from '../plans.js';
import { who, year, notesOf } from '../refs.js';
import { dayView } from './day.js';
import { datesDialog, holdBar } from './dates.js';

// A short writing exercise for every day. Prompts with a source use your own library.
const PROMPTS = [
  r => [`Summarise ${r} in three sentences`, 'Sentence 1: aim. Sentence 2: method and data. Sentence 3: main finding. Use your own words and cite the source.', 1],
  () => ['Defend one method choice', 'Write one paragraph (100 to 150 words): the choice, two alternatives, and why yours fits the data better.'],
  (a, b) => [`Compare ${a} and ${b}`, 'One paragraph: where do they agree, where do they differ, and what could explain the difference?', 2],
  () => ['Describe one table or figure', 'Four to six sentences: what it shows, the main pattern, one exception, and what it means. Do not list every number.'],
  r => [`Write one critical paragraph about ${r}`, 'What does the study do well, what can it not show, and what does that mean for your own work?', 1],
  () => ['Rewrite an old paragraph', 'Take a paragraph from your draft. Make it 25% shorter without losing any idea.'],
  () => ['Explain your research to a new colleague', 'One paragraph without jargon: the problem, the gap, what you do, and why it matters.'],
];
function todaysPrompt() {
  const n = Math.floor(toDate(today()) / 864e5), refs = all('refs').filter(r => r.year && r.type === 'journalArticle').sort((a, b) => a.id < b.id ? -1 : 1), pick = k => refs[(n * 7 + k * 13) % refs.length];
  const f = PROMPTS[n % PROMPTS.length], need = f({}, {})[2] || 0, use = refs.length >= 2 ? [pick(0), pick(1)] : [], nm = r => `${who(r, 'and')} (${year(r)})`;
  if (need && !use.length) return { title: PROMPTS[6]()[0], text: PROMPTS[6]()[1], refs: [] };
  const [title, text] = f(use[0] && nm(use[0]), use[1] && nm(use[1])); return { title, text, refs: use.slice(0, need) };
}
export function openPrompt() {
  const id = 'p_' + today(), p = todaysPrompt();
  if (!get('docs', id)) put('docs', { id, title: p.title, html: '', kind: 'practice', prompt: p.text, refs: p.refs.map(r => r.id), created: Date.now() });
  location.hash = '#/doc/' + id;
}

export default function (root) {
  const redraw = () => { root.replaceChildren(); draw(); };
  function draw() {
    const s = settings(), t = today(), plans = active(), act = activity(), mon = addDays(t, 1 - weekday(t)), week = Array.from({ length: 7 }, (_, i) => addDays(mon, i)), wk = week.reduce((a, d) => a + (act.get(d)?.min || 0), 0), days = streak(act);
    add(root, h('header.page', h('div', h('p.eyebrow', toDate(t).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })), h('h1', s.name ? `Today, ${s.name}` : 'Today')),
      h('div.facts', h('div', h('strong', String(days)), h('span', days === 1 ? 'day in a row' : 'days in a row')), h('div', h('strong', wk ? mins(wk) : '0 min'), h('span', 'studied this week')))));
    if (!plans.length && !all('refs').length) { add(root, welcome(redraw)); return; }

    const stats = plans.map(p => [p, status(p)]);
    add(root, h('ol.week', { 'aria-label': 'This week' }, week.map(d => h('li', { class: d === t ? 'now' : d < t ? 'past' : '' }, h('span.wd', fmt(d, { weekday: 'short' })), h('span.dn', fmt(d, { day: 'numeric' })),
      h('span.dots', stats.map(([p, st]) => { const x = p.days.find(k => st.sch.get(k.n) === d), fin = p.days.some(k => get('progress', `${p.id}:${k.n}`)?.at === d); return (x || fin) && h('i', { class: fin || (x && isDone(p, x.n)) ? 'full' : '', css: { '--c': color(p) }, title: `${p.title}${x ? `: Day ${x.n}, ${x.title}` : ''}` }); }))))));

    const main = h('div.col-main'), side = h('aside.col-side');
    const due = stats.filter(([, st]) => st.doneToday.length || !st.hold && (st.next && st.date <= t)), later = stats.filter(([, st]) => !st.hold && !st.doneToday.length && st.next && st.date > t);
    for (const [p, st] of due) {
      if (st.late > 1 && !st.doneToday.length) add(main, h('div.nudge', icon('bell'), h('span', `${p.title} is ${plural(st.late, 'session')} behind. That happens. You can continue from today and the rest will follow.`), btn('Move plan to today', async () => { await reschedule(p); toast('Plan moved. The next session is today.'); redraw(); }, { cls: 'small' })));
      const d = st.doneToday[0]; add(main, dayView(p, d || st.next, { onchange: () => dispatchEvent(new Event('timer')) }));
      if (d && st.next) add(main, h('p.small.after', 'Want more? ', h('a', { href: `#/plan/${p.id}/${st.next.n}` }, `Open Day ${st.next.n}: ${st.next.title}`)));
    }
    for (const [p, st] of stats) if (st.hold) add(main, holdBar(p, redraw));
    for (const [p, st] of later) add(main, h('div.later', { css: { '--c': color(p) } }, h('span.dot'), h('div.grow', h('strong', p.title), h('p.small', `Next: Day ${st.next.n}, ${st.next.title}, ${relDay(st.date)}`)), btn('Start today instead', async () => { await reschedule(p); redraw(); }, { cls: 'small' }), btn('Dates and holds', async () => { if (await datesDialog(p)) redraw(); }, { cls: 'small' }), h('a.btn.small', { href: `#/plan/${p.id}/${st.next.n}` }, 'Look ahead')));
    if (!plans.length) add(main, h('div.empty', h('h2', 'No study plan yet'), h('p', 'Add a plan and its tasks and videos will appear here day by day.'), h('a.btn.primary', { href: '#/plans' }, 'Add a plan')));

    const w = wordsOn(get('wlog', t)), last = all('docs').sort((a, b) => b.u - a.u)[0], pr = todaysPrompt();
    add(side, h('section.card', h('h2', 'Writing'), h('div.meter', { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': s.wordGoal, 'aria-valuenow': w, 'aria-label': 'Words today' }, h('span', { css: { width: Math.min(100, w / (s.wordGoal || 1) * 100) + '%' } })), h('p.small', `${w} of ${s.wordGoal} words today`),
      h('div.prompt', h('p.eyebrow', "Today's paragraph, 15 minutes"), h('p', h('strong', pr.title)), h('p.small', pr.text), btn(get('docs', 'p_' + t) ? 'Continue' : 'Start writing', openPrompt, { ico: 'writing', cls: 'primary small' })),
      last && h('p.small', 'Last draft: ', h('a', { href: '#/doc/' + last.id }, last.title))));

    const reading = all('refs').filter(r => r.status === 'reading' || r.prio).sort((a, b) => (b.status === 'reading') - (a.status === 'reading') || b.u - a.u).slice(0, 5);
    add(side, h('section.card', h('h2', 'Reading'), reading.length ? h('ul.plain', reading.map(r => h('li', h('a', { href: '#/ref/' + r.id }, `${who(r)} (${year(r)})`), h('p.small', r.title), h('p.small', r.status === 'reading' ? 'Reading now' : 'Up next', ' · ', plural(notesOf(r.id).length, 'note')))))
      : h('p.small', 'Nothing in your reading list. Open a source in the ', h('a', { href: '#/library' }, 'Library'), ' and choose "Read next".')));
    const rem = reminders(); if (rem.length) add(side, h('section.card', h('h2', 'Still open today'), h('ul.plain', rem.map(r => h('li.small', r.text)))));
    add(root, h('div.cols', main, side));
  }
  draw();
}

function welcome(redraw) {
  const load = async files => { if (!files[0]) return; try { const n = await restore(await files[0].text()); toast(`Loaded ${plural(n, 'record')}. Welcome to your desk.`); redraw(); } catch (e) { toast(e.message.includes('JSON') ? 'This file is not a PhD Desk backup.' : e.message, { bad: true }); } };
  return h('div.welcome', h('h2', 'Set up your desk'), h('p', 'Everything you add stays in this browser. Nothing is uploaded unless you turn on sync.'),
    h('ol.steps',
      h('li', h('strong', 'Have a starter pack or a backup file?'), h('p', 'It brings in your plans, sources and drafts in one step.'), btn('Choose the file', async () => load(await pickFile('.json,application/json')), { ico: 'upload', cls: 'primary' })),
      h('li', h('strong', 'Add a study plan'), h('p', 'A Word or PDF file with "Day 1, Day 2 …" becomes a daily schedule with its tasks and videos.'), h('a.btn', { href: '#/plans' }, 'Go to Plans')),
      h('li', h('strong', 'Connect Zotero'), h('p', 'Your references become citations you can insert while you write.'), h('a.btn', { href: '#/settings' }, 'Go to Settings'))));
}
