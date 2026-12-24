// Optional sync through a PRIVATE GitHub repository that belongs to you.
// desk.json holds all records; files/<id>.json holds PDFs and plan documents. Keys and passwords are never sent.
import { secrets, snapshot, merge, bus, fileIds, getFile, putFile, usedFiles, toB64, fromB64 } from './store.js';

const API = 'https://api.github.com/repos/', META = 'phddesk.sync';
export const meta = () => { try { return JSON.parse(localStorage.getItem(META)) || {}; } catch { return {}; } };
const setMeta = p => localStorage.setItem(META, JSON.stringify({ ...meta(), ...p }));
export const ready = () => { const s = secrets(); return !!(s.github && s.repo); };

async function gh(path, opt = {}) {
  const { github, repo } = secrets();
  const r = await fetch(API + repo + path, { cache: 'no-store', ...opt, headers: { Authorization: 'Bearer ' + github, 'X-GitHub-Api-Version': '2022-11-28', Accept: 'application/vnd.github+json', ...opt.headers } });
  if (r.status === 401) throw new Error('GitHub did not accept the token. It may have expired.');
  if (r.status === 403) throw new Error('The token has no permission for this repository. It needs "Contents: read and write".');
  return r;
}
const b64text = s => { const b = new TextEncoder().encode(s); let o = ''; for (let i = 0; i < b.length; i += 32768) o += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(o); };

/** Refuses public repositories, because this data is private. */
export async function test() {
  const r = await gh(''); if (r.status === 404) throw new Error('Repository not found. Check the name, and that the token may access it.');
  const j = await r.json(); if (!j.private) throw new Error('This repository is public. Your notes and drafts would be visible to everyone, so please use a private one.');
  return j.full_name;
}
async function list(dir) { const r = await gh('/contents/' + dir); if (r.status === 404) return {}; if (!r.ok) throw new Error('GitHub answered with error ' + r.status); return Object.fromEntries((await r.json()).map(f => [f.name, f.sha])); }
const raw = async path => { const r = await gh('/contents/' + path, { headers: { Accept: 'application/vnd.github.raw+json' } }); if (!r.ok) throw new Error('GitHub answered with error ' + r.status); return r.json(); };
const send = (path, obj, sha) => gh('/contents/' + path, { method: 'PUT', body: JSON.stringify({ message: 'Sync ' + new Date().toISOString().slice(0, 16).replace('T', ' '), content: b64text(JSON.stringify(obj)), ...(sha && { sha }) }) });

let running;
export const syncNow = () => running ||= run().finally(() => { running = null; });
async function run() {
  await test();
  let taken = 0;
  for (let attempt = 0; ; attempt++) {
    const sha = (await list(''))['desk.json'];
    if (sha && sha !== meta().sha) { taken += await merge(await raw('desk.json')); setMeta({ sha }); }
    if (sha && meta().dirty === false) break; // nothing of ours to save
    const seen = changes;
    const r = await send('desk.json', snapshot(), sha);
    if ((r.status === 409 || r.status === 422) && attempt < 3) continue; // another device was faster: merge again
    if (!r.ok) throw new Error('GitHub could not save (error ' + r.status + ').');
    setMeta({ sha: (await r.json()).content.sha, dirty: changes !== seen }); break;
  }
  const remote = await list('files'), local = new Set(await fileIds()), used = usedFiles();
  for (const id of local) if (used.has(id) && !remote[id + '.json']) { const f = await getFile(id); if (f.blob.size < 3e7) await send(`files/${id}.json`, { id, name: f.name, type: f.type, b64: await toB64(f.blob) }); }
  for (const id of used) if (!local.has(id) && remote[id + '.json']) { const f = await raw(`files/${id}.json`); await putFile(fromB64(f.b64, f.type), f.name, id); }
  setMeta({ at: Date.now(), error: null }); bus.dispatchEvent(new CustomEvent('synced')); return taken;
}

let changes = 0, t;
/** Syncs shortly after changes and whenever you come back to the page. */
export function autoSync() {
  const go = () => { if (ready() && navigator.onLine) syncNow().catch(e => { setMeta({ error: e.message }); bus.dispatchEvent(new CustomEvent('synced')); }); };
  bus.addEventListener('change', () => { changes++; setMeta({ dirty: true }); clearTimeout(t); t = setTimeout(go, 45000); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' ? Date.now() - (meta().at || 0) > 120000 : meta().dirty !== false) go(); });
  go();
}
