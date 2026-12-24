// Plan logic: which day falls on which date, what is next, streaks, minutes, reminders.
import { all, get, put, settings, hasLock } from './store.js';
import { addDays, today, weekday, daysBetween, strip, uid } from './util.js';

export const active = () => all('plans').filter(p => !p.archived).sort((a, b) => a.order - b.order || a.created - b.created);
export const pid = (plan, n) => `${plan.id}:${n}`;
export const prog = (plan, n) => get('progress', pid(plan, n)) || { id: pid(plan, n), items: {} };
export const isDone = (plan, n) => !!prog(plan, n).at;
export const color = plan => `var(--s${(plan.color || 0) % 8 + 1})`;

const covers = (x, d) => x.from <= d && (!x.to || x.to >= d);
/** The hold a plan is in on a date, if any. A hold without a last day runs until the plan is resumed. */
export const onHold = (plan, d = today()) => (plan.holds || []).find(x => covers(x, d));
/** First study day on or after a date, or null when an open hold is in the way. */
function nextAllowed(plan, d, exact) {
  const w = plan.weekdays?.length ? plan.weekdays : [1, 2, 3, 4, 5, 6, 7];
  for (;;) { const x = onHold(plan, d); if (x) { if (!x.to) return null; d = addDays(x.to, 1); exact = false; } else if (exact || w.includes(weekday(d))) return d; else d = addDays(d, 1); }
}

/** Map of day number -> planned date, starting from the anchor. Finished days before it have no planned date. */
export function schedule(plan) {
  const m = new Map(); let d = plan.anchor.date, first = !!plan.anchor.exact;
  for (const x of plan.days) { if (x.n < plan.anchor.day) continue; d = nextAllowed(plan, d, first); if (!d) break; first = false; m.set(x.n, d); d = addDays(d, 1); }
  return m;
}
export function status(plan) {
  const sch = schedule(plan), t = today(), next = plan.days.find(d => !isDone(plan, d.n)), done = plan.days.filter(d => isDone(plan, d.n)).length;
  const late = plan.days.filter(d => !isDone(plan, d.n) && sch.get(d.n) && sch.get(d.n) < t).length;
  const doneToday = plan.days.filter(d => prog(plan, d.n).at === t);
  const end = sch.get(plan.days.at(-1)?.n), hold = next && onHold(plan, t);
  return { sch, next, done, total: plan.days.length, late, doneToday, hold, date: next && sch.get(next.n), end, pct: plan.days.length ? done / plan.days.length : 0 };
}
/** Puts the next unfinished day on the given date and lets the rest follow. */
export function reschedule(plan, date = today(), weekdays = plan.weekdays) {
  const next = plan.days.find(d => !isDone(plan, d.n)) || plan.days.at(-1);
  return put('plans', { ...plan, weekdays, anchor: { day: next.n, date, exact: true } });
}
/** Ends the current hold: the later days follow from today. */
export function resume(plan, t = today()) {
  const holds = (plan.holds || []).flatMap(x => !covers(x, t) ? [x] : x.from < t ? [{ ...x, to: addDays(t, -1) }] : []);
  const p = { ...plan, holds }, st = status(p); if (st.next && st.date < t) p.anchor = { day: st.next.n, date: t };
  return put('plans', p);
}
export function tick(plan, n, itemId, on) {
  const p = structuredClone(prog(plan, n)); p.items ||= {};
  if (on) p.items[itemId] = Date.now(); else delete p.items[itemId];
  return put('progress', p);
}
export const patchDay = (plan, n, patch) => put('progress', { ...prog(plan, n), ...patch });

export function addPlan(parsed, { color: c, date = today(), weekdays, fileId, minutes, desc = '' } = {}) {
  const order = all('plans').length, plan = { id: uid(), title: parsed.title, desc, color: c ?? order, order, created: Date.now(), minutes: minutes || 0, weekdays: weekdays || parsed.weekdays || [1, 2, 3, 4, 5, 6, 7], fileId };
  const t = today();
  plan.days = parsed.days.map(({ done, ...d }) => {
    const items = {}; d = structuredClone(d);
    for (const s of d.sections) for (const i of s.items) { if (i.done || done) items[i.id] = 1; delete i.done; }
    const answers = d.sections.flatMap(s => s.items).filter(i => i.answer);
    const rec = { id: `${plan.id}:${d.n}`, items };
    if (done) rec.at = 'before'; if (answers.length) rec.answers = Object.fromEntries(answers.map(i => [i.id, i.answer]));
    for (const i of answers) delete i.answer;
    if (done || Object.keys(items).length || rec.answers) put('progress', rec);
    return d;
  });
  plan.anchor = { day: (parsed.days.find(d => !d.done) || parsed.days[0]).n, date: date || t };
  return put('plans', plan);
}

/* ---------- time and streaks ---------- */
export const logTime = (minutes, kind, ref, date = today()) => minutes >= 1 && put('sessions', { date, minutes: Math.round(minutes), kind, ref });
/** Everything that happened, per date: {min, days, words}. */
export function activity() {
  const m = new Map(), at = d => { if (!m.has(d)) m.set(d, { min: 0, days: 0, words: 0, notes: 0 }); return m.get(d); };
  for (const s of all('sessions')) at(s.date).min += s.minutes;
  for (const p of all('progress')) if (p.at && p.at !== 'before') at(p.at).days++;
  for (const w of all('wlog')) at(w.id).words += wordsOn(w);
  for (const n of all('notes')) if (n.date) at(n.date).notes++;
  return m;
}
export const wordsOn = w => Object.values(w?.docs || {}).reduce((a, d) => a + Math.max(0, d.e - d.s), 0);
export const counts = a => a && (a.min > 0 || a.days > 0 || a.words >= 50 || a.notes > 0);
export function streak(act = activity()) {
  let d = today(), n = 0; if (!counts(act.get(d))) d = addDays(d, -1);
  while (counts(act.get(d))) { n++; d = addDays(d, -1); }
  return n;
}

/* ---------- timer: survives reloads and closed tabs ---------- */
const TK = 'phddesk.timer';
export const timer = () => { try { return JSON.parse(localStorage.getItem(TK)); } catch { return null; } };
export const startTimer = (kind, ref, label) => localStorage.setItem(TK, JSON.stringify({ kind, ref, label: hasLock() ? '' : label, at: Date.now() }));
export function stopTimer() { const t = timer(); localStorage.removeItem(TK); if (!t) return 0; const m = Math.min(240, (Date.now() - t.at) / 60000); logTime(m, t.kind, t.ref); return m; }

/* ---------- reminders ---------- */
export function reminders() {
  const out = [], s = settings(), t = today();
  for (const p of active()) {
    const st = status(p); if (!st.next || st.doneToday.length || st.hold) continue;
    if (st.late) out.push({ kind: 'late', plan: p, text: `${p.title}: ${st.late === 1 ? '1 session is' : st.late + ' sessions are'} behind schedule.` });
    else if (st.date === t) out.push({ kind: 'due', plan: p, text: `${p.title}: Day ${st.next.n} is planned for today.` });
  }
  for (const m of all('work')) if (m.kind === 'mile' && !m.done && m.date) { const n = daysBetween(t, m.date); if (n <= 14) out.push({ kind: 'mile', text: `${m.title}: ${n === 0 ? 'today' : n > 0 ? `in ${n} day${n === 1 ? '' : 's'}` : `${-n} day${n === -1 ? '' : 's'} late`}.` }); }
  const w = wordsOn(get('wlog', t)); if (s.wordGoal && w < s.wordGoal) out.push({ kind: 'write', text: `${s.wordGoal - w} words left of today's writing goal.` });
  return out;
}

/** Calendar file with an alert for every remaining day, for Google, Outlook or phone calendars. */
export function ics(plan, time = '09:00') {
  const st = status(plan), e = s => s.replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n'), f = l => { const b = []; for (let i = 0; i < l.length; i += 60) b.push(l.slice(i, i + 60)); return b.join('\r\n '); };
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, ''), rows = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PhD Desk//EN', 'CALSCALE:GREGORIAN'];
  for (const d of plan.days) {
    const date = st.sch.get(d.n); if (!date || isDone(plan, d.n) || daysBetween(today(), date) < 0) continue;
    const mins = plan.minutes || d.minutes || 60;
    rows.push('BEGIN:VEVENT', `UID:${plan.id}-${d.n}@phd-desk`, `DTSTAMP:${stamp}`, `DTSTART:${date.replace(/-/g, '')}T${time.replace(':', '')}00`, `DURATION:PT${mins}M`,
      `SUMMARY:${e(`${plan.title} · Day ${d.n}: ${d.title}`)}`, `DESCRIPTION:${e([d.goal, ...d.sections.map(s => `${s.title}: ${s.items.map(i => strip(i.text)).join('; ')}`)].filter(Boolean).join('\n'))}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT10M', `DESCRIPTION:${e(plan.title)}`, 'END:VALARM', 'END:VEVENT');
  }
  return rows.concat('END:VCALENDAR', '').map(f).join('\r\n');
}
