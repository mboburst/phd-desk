import { $, h, add, icon, clear, toast, today } from './util.js';
import { open, bus, settings } from './store.js';
import { reminders, timer, stopTimer } from './plans.js';
import { autoSync } from './sync.js';
import todayView from './views/today.js';
import plansView, { planPage } from './views/plans.js';
import libraryView, { refPage, readPage } from './views/library.js';
import writingView, { docPage } from './views/writing.js';
import statsView from './views/stats.js';
import settingsView from './views/settings.js';

const NAV = [['', 'Today', 'today'], ['plans', 'Plans', 'plans'], ['library', 'Library', 'library'], ['writing', 'Writing', 'writing'], ['progress', 'Progress', 'stats'], ['settings', 'Settings', 'settings']];
const ROUTES = { '': todayView, plans: plansView, plan: planPage, library: libraryView, ref: refPage, read: readPage, writing: writingView, doc: docPage, progress: statsView, settings: settingsView };
const PARENT = { plan: 'plans', ref: 'library', read: 'library', doc: 'writing' };
const main = $('#main'), nav = $('#nav'), pill = h('div.timerpill', { hidden: true }); let leave;

add(nav, [h('a.brand', { href: '#/' }, h('img', { src: 'icon.svg', alt: '', width: 28, height: 28 }), h('span', 'PhD Desk')), NAV.map(([r, l, i]) => h('a.navlink', { href: '#/' + r, data: { r } }, icon(i), h('span', l))), pill]);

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

try {
  await open(); addEventListener('hashchange', route); addEventListener('timer', tickTimer); route(); tickTimer(); remind();
  setInterval(() => { tickTimer(); remind(); }, 20000);
  let day = today(); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && today() !== day) { day = today(); route(true); } });
  const busy = () => /^#\/(doc|read)\//.test(location.hash) || document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
  bus.addEventListener('remote', () => { if (!busy()) route(true); }); bus.addEventListener('error', () => toast('Your browser could not save the last change. Check the free space on this device.', { bad: true }));
  autoSync();
} catch (e) { console.error(e); add(clear(main), h('div.empty', h('h2', 'Your desk could not open'), h('p', 'This browser blocks local storage, for example in a private window. Open the site in a normal window.'), h('p.small', e.message))); }
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {}); // only adds offline use
