// Live figures from official services that allow it: Eurostat Comext, the World Bank and OpenAlex. No account, nothing personal is sent.
const cache = new Map();
async function json(url) {
  if (cache.has(url)) return cache.get(url); let r;
  try { r = await fetch(url, { signal: AbortSignal.timeout(45000), referrerPolicy: 'no-referrer' }); } catch (e) { throw new Error(e.name === 'TimeoutError' ? 'The service is too slow right now. Try again in a few minutes.' : 'The service could not be reached. Check your internet connection.'); }
  if (r.status === 429) throw new Error('Too many requests for today or this minute. Try again later.'); if (!r.ok) throw new Error(`The service answered with error ${r.status}. It may have no data for this choice.`);
  const j = await r.json(); cache.set(url, j); return j;
}
const EU = 'https://ec.europa.eu/eurostat/api/comext/dissemination/statistics/1.0/data/DS-045409?format=JSON&freq=A';
/** EU trade by HS code. Returns {rows: [{code, label, year, imp, exp, impQ, expQ}], missing, updated}; quantities in tonnes. Long lists go out in parts. */
export async function comext(reporter, partner, codes, years) {
  const parts = []; for (let i = 0; i < codes.length; i += 25) parts.push(codes.slice(i, i + 25)); const res = [];
  for (let i = 0; i < parts.length; i += 3) res.push(...await Promise.all(parts.slice(i, i + 3).map(c => comextPart(reporter, partner, c, years)))); const got = new Set(res.flatMap(r => r.rows.map(x => x.code)));
  return { rows: res.flatMap(r => r.rows), missing: codes.filter(c => !got.has(c)), updated: res[0]?.updated || '' };
}
async function comextPart(reporter, partner, codes, years) {
  const q = [`reporter=${reporter}`, `partner=${partner}`, ...codes.map(c => 'product=' + c), 'indicators=VALUE_IN_EUROS', 'indicators=QUANTITY_IN_100KG', ...years.map(y => 'time=' + y)];
  const j = await json(`${EU}&${q.join('&')}`), at = {}, idx = k => j.dimension[k]?.category.index || {}, pos = Object.fromEntries(j.id.map((k, i) => [k, i])), step = j.size.map((_, i) => j.size.slice(i + 1).reduce((a, b) => a * b, 1));
  const val = o => { let n = 0; for (const [k, c] of Object.entries(o)) { const i = idx(k)[c]; if (i == null) return null; n += i * step[pos[k]]; } return j.value[n] ?? null; }, rows = [];
  for (const code of Object.keys(idx('product'))) for (const year of Object.keys(idx('time'))) { const g = (flow, indicators) => val({ product: code, time: year, flow, indicators }), t = v => v == null ? null : v / 10; rows.push({ code, label: j.dimension.product.category.label[code], year: +year, imp: g('1', 'VALUE_IN_EUROS'), exp: g('2', 'VALUE_IN_EUROS'), impQ: t(g('1', 'QUANTITY_IN_100KG')), expQ: t(g('2', 'QUANTITY_IN_100KG')) }); }
  return { rows, updated: (j.updated || '').slice(0, 10) };
}
export const WB_IND = [['NV.AGR.TOTL.ZS', 'Agriculture, share of GDP (%)', '%'], ['NV.AGR.TOTL.KD.ZG', 'Agriculture, yearly growth (%)', '%'], ['SL.AGR.EMPL.ZS', 'Employment in agriculture (%)', '%'], ['TX.VAL.FOOD.ZS.UN', 'Food, share of goods exports (%)', '%'], ['TM.VAL.FOOD.ZS.UN', 'Food, share of goods imports (%)', '%'], ['TM.TAX.MRCH.WM.AR.ZS', 'Applied tariff, weighted mean (%)', '%'], ['NE.EXP.GNFS.ZS', 'Exports of goods and services (% of GDP)', '%'], ['NE.IMP.GNFS.ZS', 'Imports of goods and services (% of GDP)', '%'], ['AG.YLD.CREL.KG', 'Cereal yield (kg per hectare)', ' kg'], ['AG.LND.AGRI.ZS', 'Agricultural land (% of land)', '%'], ['ER.H2O.FWAG.ZS', 'Water used by agriculture (% of withdrawals)', '%'], ['NY.GDP.MKTP.CD', 'GDP (current US$)', ' US$'], ['NY.GDP.PCAP.KD', 'GDP per person (constant US$)', ' US$'], ['FP.CPI.TOTL.ZG', 'Inflation, consumer prices (%)', '%'], ['BX.TRF.PWKR.DT.GD.ZS', 'Remittances received (% of GDP)', '%'], ['SN.ITK.DEFC.ZS', 'Undernourishment (% of people)', '%'], ['PA.NUS.FCRF', 'Exchange rate (local currency per US$)', '']];
export async function worldBank(ind, countries, from, to) {
  const j = await json(`https://api.worldbank.org/v2/country/${countries.join(';')}/indicator/${ind}?format=json&per_page=2000&date=${from}:${to}`); if (!Array.isArray(j[1])) throw new Error('The World Bank has no data for this choice.');
  const out = {}; for (const r of j[1]) if (r.value != null) (out[r.countryiso3code] ||= {})[r.date] = r.value; return { data: out, updated: j[0].lastupdated };
}
export async function wbCountries() { const j = await json('https://api.worldbank.org/v2/country?format=json&per_page=400'), keep = ['EUU', 'WLD', 'ECA', 'LMC', 'UMC', 'HIC', 'LIC']; return j[1].filter(c => c.region.value !== 'Aggregates' || keep.includes(c.id)).map(c => [c.id, c.name.trim()]).sort((a, b) => a[1].localeCompare(b[1])); }

const OA_TYPE = { article: 'journalArticle', book: 'book', 'book-chapter': 'bookSection', dissertation: 'thesis', report: 'report', preprint: 'preprint', dataset: 'dataset' };
export async function papers(q, { sort = '', from = '', oa = false, page = 1 } = {}) {
  const f = [from && `from_publication_date:${from}-01-01`, oa && 'open_access.is_oa:true'].filter(Boolean).join(','), p = new URLSearchParams({ search: q, 'per-page': '20', page: String(page), select: 'id,doi,display_name,publication_year,type,authorships,primary_location,open_access,cited_by_count,biblio,abstract_inverted_index' });
  if (sort) p.set('sort', sort + ':desc'); if (f) p.set('filter', f); const j = await json('https://api.openalex.org/works?' + p);
  return { total: j.meta.count, list: j.results.map(w => { const words = []; for (const [t, at] of Object.entries(w.abstract_inverted_index || {})) for (const i of at) words[i] = t; const b = w.biblio || {}, doi = (w.doi || '').replace('https://doi.org/', '').toLowerCase();
    return { id: doi ? 'd_' + doi.replace(/\W+/g, '_') : 'o_' + w.id.split('/').pop(), type: OA_TYPE[w.type] || 'document', title: (w.display_name || 'Untitled').replace(/<[^>]+>/g, ''), creators: (w.authorships || []).slice(0, 40).map(a => { const n = a.author.display_name.trim().split(/\s+/); return n.length > 1 ? { t: 'author', f: n.slice(0, -1).join(' '), l: n.at(-1) } : { t: 'author', n: n[0] }; }), year: String(w.publication_year || ''), venue: w.primary_location?.source?.display_name || '', volume: b.volume || '', issue: b.issue || '', pages: [b.first_page, b.last_page].filter(Boolean).join('-'), publisher: '', doi, url: w.primary_location?.landing_page_url || '', abstract: words.join(' ').replace(/^Abstract\s+/i, ''), cites: w.cited_by_count || 0, free: w.open_access?.oa_url || '' }; }) };
}
/** Address of a legal free copy, if OpenAlex knows one. */
export async function freeCopy(doi) { try { const w = await json(`https://api.openalex.org/works/doi:${encodeURIComponent(doi)}?select=open_access,best_oa_location`); return w.best_oa_location?.pdf_url || w.open_access?.oa_url || ''; } catch (e) { if (/error 404/.test(e.message)) return ''; throw e; } }
