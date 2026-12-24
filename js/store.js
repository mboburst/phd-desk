// All data lives in this browser (IndexedDB). Every record is {id, u: last change, ...}.
// Deleting leaves a small {id, u, del:1} marker so that sync between devices can agree.
// With a login code, everything is stored encrypted and is readable only in memory after unlocking (see lock.js).
import { today, uid } from './util.js';
import * as L from './lock.js';

export const COLS = ['plans', 'progress', 'sessions', 'refs', 'notes', 'docs', 'corrections', 'checks', 'wlog', 'settings', 'work'];
const mem = Object.fromEntries(COLS.map(c => [c, new Map()]));
export const bus = new EventTarget();
const emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));
let idb, chan, key = null, lock = null; // key and lock are set only while a login code protects this browser
let queue = Promise.resolve();
/** One storage job at a time, so that an older version can never overwrite a newer one. */
const serial = f => { const p = queue.then(f); queue = p.catch(() => {}); return p; };
export const flush = () => queue;

const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const done = t => new Promise((ok, no) => { t.oncomplete = ok; t.onabort = () => no(t.error); });
const LOCK = ['_', 'lock'], sealed = async (k, c, v) => ({ c, id: v.id, x: await L.encJson(k, v, c + ':' + v.id) });
const sealFile = async (k, f) => ({ id: f.id, at: f.at, m: await L.encJson(k, { name: f.name, type: f.type }, 'file:' + f.id), x: await L.encBytes(k, await f.blob.arrayBuffer(), 'bytes:' + f.id) });
const openFile = async f => { if (!f?.x) return f; const m = await L.decJson(key, f.m, 'file:' + f.id); return { id: f.id, at: f.at, ...m, blob: new Blob([await L.decBytes(key, f.x, 'bytes:' + f.id)], { type: m.type }) }; };

/** Opens the storage. Returns true when a login code is needed first; then call unlock(). */
export async function open() {
  const o = indexedDB.open('phddesk', 1);
  o.onupgradeneeded = () => { o.result.createObjectStore('records', { keyPath: ['c', 'id'] }); o.result.createObjectStore('files', { keyPath: 'id' }); };
  idb = await req(o); await readLock();
  if (lock) return true;
  await load(); return false;
}
const readLock = async () => { lock = (await req(idb.transaction('records').objectStore('records').get(LOCK)))?.v || null; };
export async function unlock(code) { await readLock(); if (!lock) { await load(); return true; } /* turned off in another tab */ const k = await L.openKey(lock, code); if (!k) return false; key = k; await load(); return true; }

async function load() {
  const plain = [];
  for (const r of await req(idb.transaction('records').objectStore('records').getAll())) { if (!mem[r.c]) continue; if (!r.x && key) plain.push([r.c, r.v]); mem[r.c].set(r.id, r.x ? await L.decJson(key, r.x, r.c + ':' + r.id) : r.v); }
  const s = localStorage.getItem(SK); sec = {}; try { sec = s?.startsWith('enc:') ? (key ? await L.unseal(key, s, 'secrets') : {}) : JSON.parse(s) || {}; } catch { /* unreadable keys are asked for again */ }
  chan = new BroadcastChannel('phddesk');
  chan.onmessage = e => { if (e.data.reload) { emit('reload'); return; } if (e.data.sec) { sec = e.data.sec; return; } for (const [c, v] of e.data) mem[c].set(v.id, v); emit('remote'); };
  navigator.storage?.persist?.();
  if (key) { // anything an older tab still saved without protection
    if (plain.length) write(plain); if (s && !s.startsWith('enc:')) keepSecrets();
    for (const id of await fileIds()) { const f = await req(idb.transaction('files').objectStore('files').get(id)); if (!f.x) await writeFile(f); }
  }
}

function write(pairs) {
  chan.postMessage(pairs); const copy = structuredClone(pairs);
  return serial(async () => {
    const k = key, kid = lock?.kid, enc = k && await Promise.all(copy.map(([c, v]) => sealed(k, c, v)));
    const t = idb.transaction('records', 'readwrite'), s = t.objectStore('records');
    // another tab may have changed the protection meanwhile, so decide inside the transaction
    s.get(LOCK).onsuccess = e => { const same = k && e.target.result?.v.kid === kid; copy.forEach(([c, v], i) => s.put(same ? enc[i] : { c, id: v.id, v })); };
    try { await done(t); } catch (e) { emit('error', e); throw e; }
  });
}
const writeFile = f => serial(async () => {
  const k = key, kid = lock?.kid, enc = k && await sealFile(k, f), t = idb.transaction(['records', 'files'], 'readwrite');
  t.objectStore('records').get(LOCK).onsuccess = e => t.objectStore('files').put(k && e.target.result?.v.kid === kid ? enc : f);
  await done(t);
});

/* ---------- login code ---------- */
export const hasLock = () => !!lock;
export const checkCode = async code => !!(await L.openKey(lock, code));
/** Rewrites everything in one transaction: it either happens completely or not at all. */
async function convert(meta, k) {
  chan.postMessage({ reload: 1 }); await new Promise(r => setTimeout(r, 400)); // other tabs save and start again
  await serial(async () => {
    const recs = [], files = [];
    for (const c of COLS) for (const v of mem[c].values()) recs.push(k ? await sealed(k, c, v) : { c, id: v.id, v });
    for (const id of await fileIds()) { const f = await getFile(id); files.push(k ? await sealFile(k, f) : f); }
    const t = idb.transaction(['records', 'files'], 'readwrite'), s = t.objectStore('records'), fs = t.objectStore('files');
    s.clear(); fs.clear(); for (const r of recs) s.put(r); for (const f of files) fs.put(f); if (meta) s.put({ c: LOCK[0], id: LOCK[1], v: meta });
    await done(t); key = k; lock = meta;
  });
  chan.postMessage({ reload: 1 }); // for a tab that started again while this was running
}
export async function setCode(code) { const n = await L.create(code); await convert(n.meta, n.key); await keepSecrets(); }
export async function changeCode(code, next) {
  const meta = await L.rewrap(lock, code, next); if (!meta) return false;
  await serial(async () => { const t = idb.transaction('records', 'readwrite'); t.objectStore('records').put({ c: LOCK[0], id: LOCK[1], v: meta }); await done(t); lock = meta; }); return true;
}
export async function removeCode(code) { if (!await checkCode(code)) return false; localStorage.setItem(SK, JSON.stringify(sec)); await convert(null, null); return true; }
/** Text that was typed but not saved when the page locked itself. */
export const keepUnsaved = async text => { if (key) sessionStorage.setItem('phddesk.unsaved', await L.seal(key, text, 'unsaved')); };
export async function takeUnsaved() { const s = sessionStorage.getItem('phddesk.unsaved'); sessionStorage.removeItem('phddesk.unsaved'); try { return s && key ? await L.unseal(key, s, 'unsaved') : null; } catch { return null; } }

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

const SK = 'phddesk.secrets'; let sec = {};
const keepSecrets = () => serial(async () => { const s = JSON.stringify(sec); localStorage.setItem(SK, key ? await L.seal(key, sec, 'secrets') : s); });
export const secrets = () => ({ ...sec });
export const saveSecrets = patch => { const s = { ...secrets(), ...patch }; for (const k in s) if (!s[k]) delete s[k]; sec = s; chan.postMessage({ sec }); return keepSecrets(); };

/* ---------- files: PDFs and original plan documents ---------- */
export async function putFile(blob, name, id = uid()) {
  await writeFile({ id, name, type: blob.type, blob, at: Date.now() });
  emit('change', { c: 'files', id }); return id;
}
export const getFile = async id => openFile(await req(idb.transaction('files').objectStore('files').get(id)));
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
  await done(t); sessionStorage.removeItem('phddesk.unsaved'); localStorage.removeItem(SK); localStorage.removeItem('phddesk.timer'); localStorage.removeItem('phddesk.sync');
}
