import { $, h, add, btn, clear, dialog, confirmBox, toast, saveFile, today } from '../util.js';
import { unlock, wipe, hasLock, setCode, changeCode, removeCode, backup } from '../store.js';

const IDLE = 'phddesk.idle', MIN = 6;
export const idleMinutes = () => +(localStorage.getItem(IDLE) ?? 15);
const field = (label, auto) => { const i = h('input', { type: 'password', autocomplete: auto, spellcheck: false }); return { i, el: h('label', label, i) }; };

/** Shown instead of the desk until the right code is entered. */
export function lockScreen() {
  return new Promise(ok => {
    const main = $('#main'), code = h('input', { type: 'password', autocomplete: 'current-password', 'aria-label': 'Your code', required: true }), msg = h('p.lockmsg', { role: 'alert' }), go = h('button.btn.primary', { type: 'submit' }, 'Open my desk'); let tries = 0;
    document.body.classList.add('locked');
    add(clear(main), h('form.lockbox', { onsubmit: async e => {
      e.preventDefault(); if (go.disabled) return; go.disabled = true; msg.textContent = 'Checking…';
      try {
        if (await unlock(code.value)) { document.body.classList.remove('locked'); code.value = ''; clear(main); ok(); return; }
        tries++; msg.textContent = 'That code is not right.'; code.select(); if (tries > 4) await new Promise(r => setTimeout(r, 3000));
      } catch (x) { console.error(x); msg.textContent = 'Your saved data could not be opened: ' + x.message; }
      go.disabled = false; code.focus();
    } }, h('img', { src: 'icon.svg', alt: '', width: 56, height: 56 }), h('h1', 'PhD Desk'), h('p', 'Enter your code to open your desk.'), code, msg, go, h('button.link.small', { type: 'button', onclick: forgot }, 'I forgot my code')));
    code.focus();
  });
}
async function forgot() {
  if (!await confirmBox('Forgot your code?', 'Your code is not stored anywhere, so it cannot be recovered. You can erase the desk in this browser and start again, then load a backup file or turn on sync to get your data back. Anything that is not in a backup or in sync will be lost for good.', 'Erase this desk', true)) return;
  if (await confirmBox('Erase everything in this browser?', 'This cannot be undone.', 'Yes, erase it', true)) { await wipe(); location.reload(); }
}

/** The part of the Settings page about the login code. */
export function lockCard(redraw) {
  const changed = () => { dispatchEvent(new Event('lockchange')); redraw(); };
  const valid = (a, b) => { if (a.length < MIN) throw new Error(`Use at least ${MIN} characters.`); if (a !== b) throw new Error('The two codes are not the same.'); };
  const form = (title, fields, yes, act, extra) => dialog(title, close => { const b = h('button.btn.primary', { type: 'submit' }, yes); return h('form.stack', { onsubmit: async e => { e.preventDefault(); b.disabled = true; try { await act(); close(true); changed(); } catch (x) { toast(x.message, { bad: true }); b.disabled = false; } } }, extra, fields.map(f => f.el), h('div.row.end', b)); });
  const wrong = () => { throw new Error('The current code is not right.'); };
  const on = () => { const a = field('New code', 'new-password'), b = field('Repeat the code', 'new-password');
    form('Turn on a login code', [a, b], 'Turn on', async () => { valid(a.i.value, b.i.value); await setCode(a.i.value); toast('Your desk is protected by your code.'); }, [
      h('p', `At least ${MIN} characters. A few words are safer than a short number.`), h('div.nudge', h('span', h('strong', 'A forgotten code cannot be recovered.'), ' Download a backup first and keep it somewhere safe. The backup itself is not encrypted.'), btn('Download backup', async () => saveFile(`phd-desk-full-${today()}.json`, await backup(true), 'application/json'), { ico: 'download', cls: 'small' }))]); };
  const change = () => { const o = field('Current code', 'current-password'), a = field('New code', 'new-password'), b = field('Repeat the new code', 'new-password'); form('Change your code', [o, a, b], 'Change', async () => { valid(a.i.value, b.i.value); if (!await changeCode(o.i.value, a.i.value)) wrong(); toast('Your code is changed.'); }); };
  const off = () => { const o = field('Current code', 'current-password'); form('Turn off the login code', [o], 'Turn off', async () => { if (!await removeCode(o.i.value)) wrong(); toast('The login code is off.'); }, h('p', 'Anyone who uses this browser will be able to open your desk.')); };
  return h('section.card', h('h2', 'Login code'), hasLock()
    ? [h('p.small', 'On for this browser. Plans, notes, drafts, PDFs and keys are saved encrypted.'), h('label', 'Lock when not used for', h('select', { onchange: e => localStorage.setItem(IDLE, e.target.value) }, [[5, '5 minutes'], [15, '15 minutes'], [60, '1 hour'], [0, 'Never, only when I close the page']].map(([v, l]) => h('option', { value: v, selected: v === idleMinutes() }, l)))),
      h('div.row.wrap', btn('Lock now', () => dispatchEvent(new Event('locknow')), { ico: 'lock', cls: 'primary' }), btn('Change code', change), btn('Turn off', off))]
    : [h('p.small', 'Asks for a code when the page opens and saves your data encrypted, so other people who use this computer cannot read it. Each device has its own code.'), h('div.row', btn('Turn on a login code', on, { ico: 'lock', cls: 'primary' }))]);
}
