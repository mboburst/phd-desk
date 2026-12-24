// Start dates and holds: move a plan, or pause it so that the later days follow after the break.
import { h, add, btn, clear, dialog, toast, today, addDays, weekday, fmt, plural, uid } from '../util.js';
import { put, get } from '../store.js';
import { active, status, color, resume, onHold } from '../plans.js';

const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], long = d => fmt(d, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
export const weekdayPicker = sel => { const box = h('div.wdpick', WD.map((n, i) => h('label', h('input', { type: 'checkbox', checked: sel.includes(i + 1), value: i + 1 }), h('span', n)))); box.value = () => [...box.querySelectorAll('input:checked')].map(x => +x.value); return box; };
export const holdText = x => (x.to ? (x.from === x.to ? long(x.from) : `${long(x.from)} to ${long(x.to)}`) : `From ${long(x.from)} until you resume`) + (x.note ? `: ${x.note}` : '');
export const untilText = x => x.to ? `On hold until ${long(x.to)}` : 'On hold until you resume';

function holdFields() {
  const from = h('input', { type: 'date' }), to = h('input', { type: 'date' }), note = h('input', { placeholder: 'Holiday, exams, travel…', maxLength: 80 });
  const read = () => {
    if (!from.value) throw new Error('Choose the first day of the hold.'); if (to.value && to.value < from.value) throw new Error('The last day of the hold is before its first day.');
    const x = { id: uid(), from: from.value, to: to.value, note: note.value.trim() }; from.value = to.value = note.value = ''; return x;
  };
  return { from, used: () => !!(from.value || to.value || note.value.trim()), read, el: [h('div.two', h('label', 'First day off', from), h('label', 'Last day off', to)), h('label', 'Reason (optional)', note), h('p.small', 'Leave the last day empty to pause until you press "Resume". A first day in the past works too, for example after an illness.')] };
}

/** Returns true when something was saved. */
export async function datesDialog(plan) {
  const p = structuredClone(get('plans', plan.id) || plan), st = status(p), next = st.next, shown = st.date || (st.late ? '' : today()), box = h('div'), view = h('p.found', { 'aria-live': 'polite' }), f = holdFields(); p.holds ||= [];
  const date = h('input', { type: 'date', value: shown || today() }), wd = weekdayPicker(p.weekdays?.length ? p.weekdays : [1, 2, 3, 4, 5, 6, 7]); let moved = false;
  const same = (a, b) => a.join() === [...b].sort().join(), result = () => {
    const w = wd.value(), out = { ...p, holds: p.holds, weekdays: w }, old = p.weekdays?.length ? p.weekdays : [1, 2, 3, 4, 5, 6, 7];
    if (next && moved && date.value) out.anchor = { day: next.n, date: date.value, exact: true }; else if (next && !same(w, old)) out.anchor = { day: next.n, date: st.date || p.anchor.date }; return out;
  };
  const show = () => {
    if (!wd.value().length) { view.textContent = 'Choose at least one study day.'; return; } const s = status(result());
    view.textContent = !next ? 'All days are finished.' : !s.date ? 'No dates until you resume the plan.' : `Day ${next.n}: ${long(s.date)}.${s.end ? ` Last day: ${long(s.end)}.` : ' The later days get their dates when you resume.'}${s.late ? ` ${plural(s.late, 'session')} behind.` : ''}`;
  };
  const quick = (l, d) => h('button.chip', { type: 'button', onclick: () => { date.value = d; moved = true; show(); } }, l), t = today();
  const draw = () => { clear(box); const l = p.holds.filter(x => !x.to || x.to >= p.anchor.date || x.to >= t).sort((a, b) => a.from < b.from ? -1 : 1); if (l.length) add(box, h('ul.plain', l.map(x => h('li.srcrow', h('span.grow', holdText(x)), btn('Remove', () => { p.holds = p.holds.filter(y => y !== x); draw(); }, { cls: 'small' }))))); show(); };
  const take = () => { try { p.holds.push(f.read()); draw(); return true; } catch (e) { toast(e.message, { bad: true }); return false; } };
  date.addEventListener('input', () => { moved = true; show(); }); wd.addEventListener('change', show); draw();
  const ok = await dialog(`Dates and holds: ${p.title}`, close => h('form.stack', { onsubmit: e => { e.preventDefault(); if (!wd.value().length) { toast('Choose at least one study day.', { bad: true }); return; } if (f.used() && !take()) return; close(true); } },
    next && h('label', st.done ? `Day ${next.n}, your next one, is on` : `Start date (Day ${next.n})`, date), next && h('div.chips', quick('Today', t), quick('Tomorrow', addDays(t, 1)), quick('Next Monday', addDays(t, 8 - weekday(t))), quick('One week later', addDays(st.date || t, 7))),
    h('div', h('span.lab', 'Study days'), wd), h('h3', 'Holds'), h('p.small', 'During a hold there are no sessions and no reminders. The later days move back.'), box, f.el, h('div.row', btn('Add this hold', take, { ico: 'plus', cls: 'small' })),
    h('p.small', 'Did you put the plan in your calendar? Download the calendar file again after a change.'), h('div.datefoot', view, h('button.btn.primary', { type: 'submit' }, 'Save'))));
  if (!ok) return false; const r = result(); await put('plans', r); const s = status(r); toast(s.hold ? `${untilText(s.hold)}.` : s.date ? `Saved. Next session: ${long(s.date)}.` : 'Saved.'); return true;
}

/** One hold for several plans, for example a holiday. */
export async function holdMany() {
  const plans = active().filter(p => status(p).next); if (!plans.length) { toast('You have no open plans.'); return false; }
  const f = holdFields(), on = new Set(plans.map(p => p.id)); f.from.value = today(); let x;
  const ok = await dialog('Put plans on hold', close => h('form.stack', { onsubmit: e => { e.preventDefault(); if (!on.size) { toast('Choose at least one plan.', { bad: true }); return; } try { x = f.read(); close(true); } catch (y) { toast(y.message, { bad: true }); } } },
    h('div', plans.map(p => h('label.check', h('input', { type: 'checkbox', checked: true, onchange: e => { e.target.checked ? on.add(p.id) : on.delete(p.id); } }), h('span', p.title)))), f.el, h('div.row.end', h('button.btn.primary', { type: 'submit' }, 'Put on hold'))));
  if (!ok) return false; for (const p of plans) if (on.has(p.id)) await put('plans', { ...p, holds: [...(p.holds || []), { ...x, id: uid() }] }); toast(`${plural(on.size, 'plan')} on hold.`); return true;
}

export const holdBar = (p, redraw) => { const x = onHold(p); return x && h('div.nudge', { css: { '--c': color(p) } }, h('span.grow', `${p.title}: ${untilText(x)}${x.note ? ` (${x.note})` : ''}.`), btn('Resume now', async () => { const r = await resume(p), s = status(r); toast(s.date ? `Resumed. Next session: ${long(s.date)}.` : 'Resumed.'); redraw(); }, { cls: 'small' })); };
