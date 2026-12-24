// Legal ways to a paper: a free copy, the university library, the author. Nothing here goes around a paywall.
import { h, add, btn, dialog, toast, safeUrl } from './util.js';
import { get, put, settings } from './store.js';
import { authors } from './refs.js';
import { copy } from './chart.js';
import { freeCopy } from './live.js';

export const doiOf = r => (r.doi || '').trim().replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, '');
const out = (label, href, cls = 'btn') => h('a', { class: cls, href, target: '_blank', rel: 'noopener' }, label);
/** The university's own link: "%s" is replaced by the address of the article, otherwise the address is put at the end. */
export const viaLibrary = (base, url) => base.includes('%s') ? base.replace('%s', encodeURIComponent(url)) : base + url;
export function askAuthor(r) {
  const a = authors(r)[0], name = a?.n || [a?.f, a?.l].filter(Boolean).join(' '), me = settings().name || '[your name]', title = (r.title || '').replace(/\.$/, '');
  return `Subject: Request for a copy of your paper\n\nDear ${name || 'author'},\n\nI am a PhD student, and your paper "${title}"${r.year ? ` (${r.year})` : ''} is important for my work. I have no access to it through my library.\n\nCould you please send me a copy for my personal research?\n\nThank you very much for your help.\n\nKind regards,\n${me}`;
}
export async function getPaper(r) {
  const doi = doiOf(r), page = doi ? 'https://doi.org/' + doi : safeUrl(r.url || ''), found = h('p.small', { 'aria-live': 'polite' }), lib = () => get('work', 'pref:library')?.url || '', box = h('div'), url = h('input', { value: lib(), placeholder: 'https://proxy.university.edu/login?url=' });
  const drawLib = () => { box.replaceChildren(); add(box, lib() && page ? [h('div.row.wrap', out('Open through my library', viaLibrary(lib(), page)), btn('Change', () => edit(), { cls: 'small' }))] : [h('p.small', page ? 'Many university libraries have a link that opens articles after you sign in. Ask your library for its "proxy" or "off-campus access" link and save it once.' : 'This source has no DOI or web address, so search for its title in your library.'), page && edit(true)]); };
  const edit = inline => { const f = h('form.row.wrap', { onsubmit: async e => { e.preventDefault(); const v = url.value.trim(); if (v && !(/^https?:\/\//i.test(v) && safeUrl(v.replace('%s', 'x')))) { toast('The link must start with https://', { bad: true }); return; } await put('work', { id: 'pref:library', kind: 'pref', url: v }); drawLib(); } }, h('span.grow', url), h('button.btn', { type: 'submit' }, 'Save')); if (inline) return f; box.replaceChildren(f); };
  drawLib();
  if (r.free && safeUrl(r.free)) add(found, out('Read the free copy', safeUrl(r.free))); else if (doi) { found.textContent = 'Looking for a free copy…'; freeCopy(doi).then(u => { found.replaceChildren(); add(found, safeUrl(u || '') ? out('Read the free copy', safeUrl(u)) : 'OpenAlex knows no free copy. Google Scholar sometimes finds one on the author\'s page.'); }, () => { found.textContent = 'The search for a free copy did not work right now.'; }); } else found.textContent = 'Without a DOI, search by title on Google Scholar.';
  await dialog('Get the paper', () => h('div.stack', h('h3', '1. A free copy'), found, h('div.row', out('Search on Google Scholar', 'https://scholar.google.com/scholar?q=' + encodeURIComponent(`"${r.title || ''}"`))), h('h3', '2. Your university library'), box, h('h3', '3. Ask the author'), h('p.small', 'Authors may usually share a copy, and many answer within days. You find the address on the article page.'), h('div.row', btn('Copy the email text', () => copy(askAuthor(r), 'Copied. Check it and send it from your own mail.')))));
}
