// All data lives in this browser (IndexedDB). Every record is {id, u: last change, ...}.
// Deleting leaves a small {id, u, del:1} marker so that sync between devices can agree.
import { today, uid } from './util.js';

export const COLS = ['plans', 'progress', 'sessions', 'refs', 'notes', 'docs', 'corrections', 'checks', 'wlog', 'settings'];
const mem = Object.fromEntries(COLS.map(c => [c, new Map()]));
export const bus = new EventTarget();
const emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));
let idb, chan;

const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

export async function open() {
  const o = indexedDB.open('phddesk', 1);
  o.onupgradeneeded = () => { o.result.createObjectStore('records', { keyPath: ['c', 'id'] }); o.result.createObjectStore('files', { keyPath: 'id' }); };
  idb = await req(o);
  for (const r of await req(idb.transaction('records').objectStore('records').getAll())) mem[r.c]?.set(r.id, r.v);
  chan = new BroadcastChannel('phddesk');
  chan.onmessage = e => { for (const [c, v] of e.data) mem[c].set(v.id, v); emit('remote'); };
  navigator.storage?.persist?.();
}

function write(pairs) {
  const t = idb.transaction('records', 'readwrite'), s = t.objectStore('records');
  for (const [c, v] of pairs) s.put({ c, id: v.id, v });
  t.onerror = () => emit('error', t.error);
  chan.postMessage(pairs);
  return new Promise((ok, no) => { t.oncomplete = ok; t.onabort = () => no(t.error); });
}

export const get = (c, id) => { const r = mem[c].get(id); return r && !r.del ? r : undefined; };
export const all = c => [...mem[c].values()].filter(r => !r.del);
export function put(c, rec) {
  rec.id ||= uid(); rec.u = Date.now(); mem[c].set(rec.id, rec);
  const p = write([[c, rec]]); emit('change', { c, id: rec.id }); return p.then(() => rec);
}
export function putMany(c, recs) {
  const u = Date.now(); for (const r of recs) { r.id ||= uid(); r.u = u; mem[c].set(r.id, r); }
  const p = write(recs.map(r => [c, r])); emit('change', { c }); return p;
}
export function del(c, id) {
  const rec = { id, u: Date.now(), del: 1 }; mem[c].set(id, rec);
  const p = write([[c, rec]]); emit('change', { c, id }); return p;
}

/* ---------- settings (synced) and secrets (this device only) ---------- */
export const DEFAULTS = { id: 'main', name: '', wordGoal: 200, lang: 'en-GB', liveCheck: true, ltAuto: false, ltConsent: false, aiConsent: false, notify: false, notifyAt: '09:00', zuid: '', zver: 0 };
export const settings = () => ({ ...DEFAULTS, ...get('settings', 'main') });
export const saveSettings = patch => put('settings', { ...settings(), ...patch });

const SK = 'phddesk.secrets';
export const secrets = () => { try { return JSON.parse(localStorage.getItem(SK)) || {}; } catch { return {}; } };
export const saveSecrets = patch => { const s = { ...secrets(), ...patch }; for (const k in s) if (!s[k]) delete s[k]; localStorage.setItem(SK, JSON.stringify(s)); };

/* ---------- files: PDFs and original plan documents ---------- */
export async function putFile(blob, name, id = uid()) {
  const t = idb.transaction('files', 'readwrite');
  t.objectStore('files').put({ id, name, type: blob.type, blob, at: Date.now() });
  await new Promise((ok, no) => { t.oncomplete = ok; t.onabort = () => no(t.error); });
  emit('change', { c: 'files', id }); return id;
}
export const getFile = id => req(idb.transaction('files').objectStore('files').get(id));
export const fileIds = () => req(idb.transaction('files').objectStore('files').getAllKeys());
export function delFile(id) { idb.transaction('files', 'readwrite').objectStore('files').delete(id); }
/** File ids that some record still points to. */
export const usedFiles = () => new Set([...all('plans'), ...all('refs')].map(r => r.fileId).filter(Boolean));

/* ---------- merge, backup, restore ---------- */
export const snapshot = () => ({ app: 'phd-desk', v: 1, data: Object.fromEntries(COLS.map(c => [c, [...mem[c].values()]])) });

/** Newest version of each record wins. Returns how many records were taken. */
export async function merge(snap) {
  if (snap?.app !== 'phd-desk' || !snap.data) throw new Error('This is not a PhD Desk backup file.');
  const pairs = [];
  for (const c of COLS) for (const r of snap.data[c] || []) {
    if (!r || typeof r.id !== 'string') continue;
    const mine = mem[c].get(r.id);
    if (!mine || (r.u || 0) > mine.u) { mem[c].set(r.id, r); pairs.push([c, r]); }
  }
  if (pairs.length) { await write(pairs); emit('remote'); }
  return pairs.length;
}

export const toB64 = blob => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result.slice(f.result.indexOf(',') + 1)); f.onerror = () => no(f.error); f.readAsDataURL(blob); });
export const fromB64 = (b64, type) => new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type });

export async function backup(withFiles) {
  const snap = snapshot(); snap.exported = today();
  if (withFiles) { snap.files = []; const used = usedFiles(); for (const id of await fileIds()) if (used.has(id)) { const f = await getFile(id); snap.files.push({ id, name: f.name, type: f.type, b64: await toB64(f.blob) }); } }
  return JSON.stringify(snap);
}
export async function restore(text) {
  const snap = JSON.parse(text), n = await merge(snap);
  const have = new Set(await fileIds());
  for (const f of snap.files || []) if (!have.has(f.id)) await putFile(fromB64(f.b64, f.type), f.name, f.id);
  return n;
}
export async function wipe() {
  const t = idb.transaction(['records', 'files'], 'readwrite'); t.objectStore('records').clear(); t.objectStore('files').clear();
  await new Promise(ok => { t.oncomplete = ok; }); localStorage.removeItem(SK); localStorage.removeItem('phddesk.timer'); localStorage.removeItem('phddesk.sync');
}
