import { $, h, add, btn, icon, clear, toast, today, dialog } from './util.js';
import { open, bus, settings, hasLock, flush, keepUnsaved, takeUnsaved } from './store.js';
import { lockScreen, idleMinutes } from './views/lock.js';
import { reminders, timer, stopTimer } from './plans.js';
import { autoSync } from './sync.js';
import todayView from './views/today.js';
import plansView, { planPage } from './views/plans.js';
import libraryView, { refPage, readPage } from './views/library.js';
import writingView, { docPage } from './views/writing.js';
import researchView from './views/research.js';
import statsView from './views/stats.js';
import settingsView from './views/settings.js';

const NAV = [['', 'Today', 'today'], ['plans', 'Plans', 'plans'], ['library', 'Library', 'library'], ['writing', 'Writing', 'writing'], ['research', 'Research', 'research'], ['progress', 'Progress', 'stats'], ['settings', 'Settings', 'settings']];
const ROUTES = { '': todayView, plans: plansView, plan: planPage, library: libraryView, ref: refPage, read: readPage, writing: writingView, doc: docPage, research: researchView, progress: statsView, settings: settingsView };
const PARENT = { plan: 'plans', ref: 'library', read: 'library', doc: 'writing' };
const main = $('#main'), nav = $('#nav'), pill = h('div.timerpill', { hidden: true }); let leave;

add(nav, [h('a.brand', { href: '#/' }, h('img', { src: 'icon.svg', alt: '', width: 28, height: 28 }), h('span', 'PhD Desk')), NAV.map(([r, l, i]) => h('a.navlink', { href: '#/' + r, data: { r } }, icon(i), h('span', l))), h('button.navlink.locknow', { type: 'button', hidden: true, onclick: () => lockNow() }, icon('lock'), h('span', 'Lock')), pill]);

function route(keep) {
  const [name = '', ...args] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent), view = ROUTES[name] || todayView, y = scrollY;
  leave?.(); leave = null; clear(main); main.className = 'v-' + (name || 'today');
  try { leave = view(main, ...args); if (typeof leave !== 'function') leave = null; } catch (e) { console.error(e); add(clear(main), h('div.empty', h('h2', 'This page could not open'), h('p', e.message), h('a.btn', { href: '#/' }, 'Go to Today'))); }
  for (const a of nav.querySelectorAll('.navlink')) a.dataset.r === (PARENT[name] || name) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  document.title = (NAV.find(n => n[0] === (PARENT[name] || name))?.[1] || 'Today') + ' · PhD Desk'; if (keep === true) scrollTo(0, y); else { scrollTo(0, 0); }
}
function tickTimer() { const t = timer(); pill.hidden = !t; if (!t) return; const m = Math.floor((Date.now() - t.at) / 60000); clear(pill); add(pill, [icon('clock'), h('span', { title: t.label }, `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`), h('button', { type: 'button', onclick: () => { const x = Math.round(stopTimer()); toast(x ? `${x} min saved.` : 'Less than a minute, so nothing was saved.'); tickTimer(); route(true); } }, 'Stop')]); }
function remind() {
  const s = settings(); if (!s.notify || window.Notification?.permission !== 'granted') return; const now = new Date().toTimeString().slice(0, 5); if (now < s.notifyAt || localStorage.getItem('phddesk.reminded') === today()) return;
  const r = reminders(); localStorage.setItem('phddesk.reminded', today()); if (r.length) { const n = new Notification('PhD Desk', { body: r.map(x => x.text).join('\n'), icon: 'icon.svg', tag: 'phddesk' }); n.onclick = () => { focus(); location.hash = '#/'; }; }
}

/** Saves the open work, then starts the page again, which clears the data from memory. */
let locking;
async function lockNow() {
  if (locking) return; locking = true;
  const typed = [...document.querySelectorAll('.noteform textarea, dialog textarea')].map(t => t.value.trim()).filter(Boolean).join('\n\n');
  try { leave?.(); leave = null; await flush(); if (typed) await keepUnsaved(typed); await flush(); } finally { location.reload(); }
}
let active = Date.now(); for (const ev of ['pointerdown', 'pointermove', 'keydown', 'scroll', 'input']) addEventListener(ev, () => { active = Date.now(); }, { passive: true, capture: true });
function idle() {
  if (!hasLock() || !idleMinutes()) return; if (document.visibilityState === 'visible' && document.activeElement?.tagName === 'IFRAME') { active = Date.now(); return; } // a video is open
  if (Date.now() - active > idleMinutes() * 60000) lockNow();
}
const showLockButton = () => { $('.locknow').hidden = !hasLock(); };

try {
  if (await open()) await lockScreen();
  showLockButton(); addEventListener('lockchange', showLockButton); addEventListener('locknow', lockNow); bus.addEventListener('reload', lockNow); active = Date.now();
  addEventListener('hashchange', route); addEventListener('timer', tickTimer); route(); tickTimer(); remind();
  setInterval(() => { tickTimer(); remind(); idle(); }, 20000); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') idle(); });
  let day = today(); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && today() !== day) { day = today(); route(true); } });
  const busy = () => /^#\/(doc|read)\//.test(location.hash) || document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
  bus.addEventListener('remote', () => { if (!busy()) route(true); }); bus.addEventListener('error', () => toast('Your browser could not save the last change. Check the free space on this device.', { bad: true }));
  autoSync();
  const typed = await takeUnsaved(); if (typed) dialog('You had unsaved text', close => [h('p', 'The page locked while this was not saved yet.'), h('textarea', { rows: 6, value: typed }), h('div.row.end', btn('Copy and close', () => { navigator.clipboard.writeText(typed); close(); }, { cls: 'primary' }))]);
} catch (e) { console.error(e); add(clear(main), h('div.empty', h('h2', 'Your desk could not open'), h('p', 'This browser blocks local storage, for example in a private window. Open the site in a normal window.'), h('p.small', e.message))); }
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {}); // only adds offline use
