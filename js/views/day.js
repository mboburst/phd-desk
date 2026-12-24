// One study day: tasks to tick, videos that play in place, notes, timer, and the closing log.
import { h, add, btn, icon, inline, dialog, toast, today, mins, fmt, strip, relDay, uid } from '../util.js';
import { put, all, get } from '../store.js';
import { color, prog, tick, patchDay, status, isDone, timer, startTimer, stopTimer, logTime } from '../plans.js';
import { videosIn, isWriting } from '../planparse.js';

export function video(v) {
  const box = h('div.video'), t = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const span = v.start || v.end ? `${t(v.start || 0)} to ${v.end ? t(v.end) : 'end'}` : '';
  const play = () => {
    const q = new URLSearchParams({ autoplay: 1, rel: 0 }); if (v.start) q.set('start', v.start); if (v.end) q.set('end', v.end);
    box.replaceChildren(h('iframe', { src: `https://www.youtube-nocookie.com/embed/${v.id}?${q}`, title: v.title, allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', allowFullscreen: true, referrerPolicy: 'strict-origin-when-cross-origin' }),
      h('p.small', h('a', { href: v.url, target: '_blank', rel: 'noopener' }, 'Open on YouTube')));
    box.classList.add('on');
  };
  return add(box, [h('button.thumb', { type: 'button', onclick: play, 'aria-label': 'Play video: ' + v.title }, h('img', { src: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`, alt: '', loading: 'lazy' }), h('span.playico', icon('play'))),
    h('div.vmeta', h('strong', v.title), span && h('span.small', icon('clock'), ' ' + span), v.hint && h('span.small', 'Look for: ' + v.hint))]);
}

/** Opens (or creates) the draft that belongs to a task. */
export function writeFor(plan, n, item, text = '') {
  const id = `w_${plan.id}_${n}_${item.id}`;
  if (!get('docs', id)) put('docs', { id, title: strip(item.text).slice(0, 90), html: text ? text.split('\n\n').map(p => { const e = h('p', p); return e.outerHTML; }).join('') : '', kind: 'task', planId: plan.id, day: n, prompt: strip(item.text), created: Date.now() });
  location.hash = '#/doc/' + id;
}

function noteBox(x) {
  return h('details.pnote', h('summary', x.title), x.rows ? h('div.scroll', h('table', x.rows.map((r, i) => h('tr', r.map(c => h(i ? 'td' : 'th', inline(c))))))) : x.text.split('\n').map(l => h('p', inline(l))));
}

export function dayView(plan, day, { onchange = () => {}, head = true } = {}) {
  const root = h('article.day', { css: { '--c': color(plan) } });
  function draw() {
    const p = prog(plan, day.n), items = day.sections.flatMap(s => s.items), done = items.filter(i => p.items?.[i.id]).length, st = status(plan), date = st.sch.get(day.n);
    root.replaceChildren(); root.classList.toggle('finished', !!p.at);
    add(root, [
      head && h('header.dayhead', h('p.eyebrow', h('span.dot'), h('a', { href: '#/plan/' + plan.id }, plan.title), ` · Day ${day.n} of ${plan.days.at(-1).n}`, date && !p.at && ` · ${relDay(date)}`), h('h2', day.title), day.phase && h('p.small', day.phase)),
      day.goal && h('p.goal', h('strong', 'Goal: '), day.goal),
      day.sections.map(s => {
        const min = s.min ? h('span.small', mins(s.min)) : '';
        return h('section.sec', h('h3', s.title, ' ', min), h('ul.tasks', s.items.map(i => {
          const cb = h('input', { type: 'checkbox', checked: !!p.items?.[i.id], onchange: async e => { await tick(plan, day.n, i.id, e.target.checked); draw(); onchange(); } });
          const vids = videosIn(i.text), ans = p.answers?.[i.id], draft = get('docs', `w_${plan.id}_${day.n}_${i.id}`);
          return h('li', { class: p.items?.[i.id] ? 'ticked' : '' }, h('label', cb, h('span', inline(i.text))),
            vids.length > 0 && h('div.videos', vids.map(video)),
            (isWriting(i.text) || ans || draft) && h('div.row.wr', btn(draft ? 'Continue writing' : ans ? 'Open your text as a draft' : 'Write it here', () => writeFor(plan, day.n, i, ans), { ico: 'writing', cls: 'small' }), ans && !draft && h('span.small', 'You already wrote this in your Word plan.')));
        })));
      }),
      day.notes.length > 0 && h('section.sec', h('h3', 'Theory and notes'), day.notes.map(noteBox)),
      day.output && h('p.goal', h('strong', 'You should end with: '), day.output),
      p.at && (p.learned || p.question) && h('div.logbox', p.learned && h('p', h('strong', 'Learned: '), p.learned), p.question && h('p', h('strong', 'Open question: '), p.question)),
      h('footer.dayfoot', items.length > 0 && h('div.meter', { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': items.length, 'aria-valuenow': done, 'aria-label': 'Tasks done' }, h('span', { css: { width: `${done / items.length * 100}%` } })), h('span.small', `${done} of ${items.length} done`), h('span.grow'),
        p.at ? [h('span.okmark', icon('check'), p.at === 'before' ? 'Finished earlier' : 'Finished ' + relDay(p.at)), btn('Reopen', async () => { await patchDay(plan, day.n, { at: null }); draw(); onchange(); }, { cls: 'quiet small' })]
          : [timerBtn('plan', plan.id, `${plan.title}, Day ${day.n}`, draw), btn('Finish day', finish, { ico: 'check', cls: 'primary' })]),
    ]);
  }
  async function finish() {
    const t = timer(), run = t?.ref === plan.id ? Math.round((Date.now() - t.at) / 60000) : 0, p = prog(plan, day.n);
    const learned = h('textarea', { rows: 2, value: p.learned || '' }), question = h('textarea', { rows: 2, value: p.question || '' }), m = h('input', { type: 'number', min: 0, max: 600, value: run || plan.minutes || day.minutes || 60 });
    const ok = await dialog(`Finish Day ${day.n}`, close => h('form.stack', { onsubmit: e => { e.preventDefault(); close(true); } },
      h('label', 'One thing you learned', learned), h('label', 'One open question', question), h('label', 'Minutes you studied', m), h('p.small', 'Writing one sentence from memory is the quickest way to remember today.'), h('div.row.end', h('button.btn.primary', { type: 'submit' }, 'Save and finish'))));
    if (!ok) return;
    if (run) localStorage.removeItem('phddesk.timer'); logTime(+m.value, 'plan', plan.id);
    await patchDay(plan, day.n, { at: today(), learned: learned.value.trim(), question: question.value.trim() });
    const next = status(plan).next; toast(next ? `Day ${day.n} finished. Next: Day ${next.n}, ${next.title}` : `You finished ${plan.title}!`);
    draw(); onchange();
  }
  draw(); return root;
}

export function timerBtn(kind, ref, label, redraw) {
  const t = timer(), mine = t?.ref === ref;
  return btn(mine ? 'Stop timer' : 'Start timer', () => {
    if (mine) { const m = stopTimer(); toast(m >= 1 ? `${mins(m)} saved.` : 'Less than a minute, so nothing was saved.'); }
    else { if (t) stopTimer(); startTimer(kind, ref, label); }
    redraw(); dispatchEvent(new Event('timer'));
  }, { ico: 'clock', cls: mine ? 'on' : '' });
}

/** The plan as a mosaic: one tile per day. */
export function mosaic(plan, { link = true, big } = {}) {
  const st = status(plan), t = today();
  return h('div.mosaic', { class: big ? 'big' : '', css: { '--c': color(plan) } }, plan.days.map(d => {
    const done = isDone(plan, d.n), date = st.sch.get(d.n), late = !done && date && date < t, next = st.next?.n === d.n;
    const tip = `Day ${d.n}: ${d.title}${done ? ' (finished)' : date ? ` (${fmt(date)}${late ? ', behind' : ''})` : ''}`;
    return h(link ? 'a' : 'span', { class: 'tile' + (done ? ' done' : late ? ' late' : '') + (next ? ' next' : ''), title: tip, 'aria-label': tip, href: link ? `#/plan/${plan.id}/${d.n}` : undefined }, big ? d.n : '');
  }));
}
