// Cryptography for the login code. The code itself is never stored.
// code --PBKDF2--> wrapping key --opens--> random data key --AES-GCM--> every record, file and API key.
// Changing the code only wraps the same data key again.
const ITER = 600000, te = new TextEncoder(), td = new TextDecoder();
const rnd = n => crypto.getRandomValues(new Uint8Array(n));
const wrapKey = async (code, salt, iter) => crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter },
  await crypto.subtle.importKey('raw', te.encode(code.normalize('NFC')), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
const importData = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function encBytes(key, bytes, label) { const iv = rnd(12); return { iv, ct: await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(label) }, key, bytes) }; }
export const decBytes = (key, x, label) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: x.iv, additionalData: te.encode(label) }, key, x.ct);
export const encJson = (key, v, label) => encBytes(key, te.encode(JSON.stringify(v)), label);
export const decJson = async (key, x, label) => JSON.parse(td.decode(await decBytes(key, x, label)));

const b64 = u => { let s = ''; for (const c of new Uint8Array(u)) s += String.fromCharCode(c); return btoa(s); }, un = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
/** Text form, for localStorage and sessionStorage. */
export const seal = async (key, v, label) => { const x = await encJson(key, v, label); return `enc:${b64(x.iv)}:${b64(x.ct)}`; };
export const unseal = (key, s, label) => { const [, iv, ct] = s.split(':'); return decJson(key, { iv: un(iv), ct: un(ct) }, label); };

async function wrap(raw, code, kid) { const salt = rnd(16); return { v: 1, kid, salt, iter: ITER, k: await encBytes(await wrapKey(code, salt, ITER), raw, 'key') }; }
/** Returns the raw data key, or null when the code is wrong. */
async function unwrap(meta, code) { try { return await decBytes(await wrapKey(code, meta.salt, meta.iter), meta.k, 'key'); } catch (e) { if (e.name === 'OperationError') return null; throw e; } }

export async function create(code) { const raw = rnd(32), meta = await wrap(raw, code, b64(rnd(9))); return { meta, key: await importData(raw) }; }
export async function openKey(meta, code) { const raw = await unwrap(meta, code); return raw && importData(raw); }
export async function rewrap(meta, code, next) { const raw = await unwrap(meta, code); return raw && wrap(raw, next, meta.kid); }
