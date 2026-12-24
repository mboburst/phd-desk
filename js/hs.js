// Product codes, HS groups and periods for the trade data. Pure functions, so they can be tested on their own.
/** Codes from free text: "0806, 08.05.10 10-12". A range works for chapters. Wrong parts come back in bad. */
export function parseCodes(text) {
  const codes = [], bad = [];
  for (const part of (text || '').split(/[\s,;]+/).filter(Boolean)) {
    const r = part.match(/^(\d{2})[-–](\d{2})$/), c = part.replace(/\./g, '');
    if (r && +r[1] > 0 && +r[1] <= +r[2] && +r[2] <= 97) for (let i = +r[1]; i <= +r[2]; i++) { if (i !== 77) codes.push(String(i).padStart(2, '0')); }
    else if (/^(\d{2}|\d{4}|\d{6}|\d{8})$/.test(c) && +c.slice(0, 2) > 0) codes.push(c); else bad.push(part);
  }
  return { codes: [...new Set(codes)], bad };
}
/** Leaves out codes that are already inside a shorter one (0806 inside 08), so nothing is counted twice. */
export function tidyCodes(codes) {
  const u = [...new Set(codes)].sort(), keep = u.filter(c => !u.some(k => k !== c && c.startsWith(k))); return { codes: keep, dropped: u.filter(c => !keep.includes(c)) };
}
/** "2010-2014, 2020" -> [[2010..2014], [2020]] */
export function parsePeriods(text, min, max) {
  const out = [];
  for (const part of (text || '').split(/[,;]+/).map(s => s.trim()).filter(Boolean)) {
    const m = part.match(/^(\d{4})(?:\s*(?:-|–|to)\s*(\d{4}))?$/), a = m && +m[1], b = m && +(m[2] || m[1]); if (!m || a > b) throw new Error(`"${part}" is not a year or a period. Write 2015 or 2010-2014.`);
    if (a < min || b > max) throw new Error(`The data run from ${min} to ${max}.`); out.push(Array.from({ length: b - a + 1 }, (_, i) => a + i));
  }
  if (!out.length) throw new Error('Choose at least one year.'); return out;
}
export const periodName = p => p.length === 1 ? String(p[0]) : `${p[0]}-${p.at(-1)}`;
const KEYS = ['imp', 'exp', 'impQ', 'expQ'];
/** Sums the codes of a product group per year. rows as given by comext(). */
export function sumGroup(rows, codes, years) {
  const set = new Set(codes), out = Object.fromEntries(years.map(y => [y, { year: y, imp: null, exp: null, impQ: null, expQ: null }]));
  for (const r of rows) if (set.has(r.code) && out[r.year]) for (const k of KEYS) if (r[k] != null) out[r.year][k] = (out[r.year][k] || 0) + r[k];
  return years.map(y => out[y]);
}
/** Yearly average over a period; a year without reported trade counts as zero. */
export const average = (list, period) => Object.fromEntries(KEYS.map(k => [k, period.reduce((a, y) => a + (list.find(r => r.year === y)?.[k] || 0), 0) / period.length]));
/** Average growth per year in per cent between the first and the last year, or null. */
export const growth = (a, b, n) => a > 0 && b > 0 && n > 0 ? ((b / a) ** (1 / n) - 1) * 100 : null;
/** What the charts show: euros, tonnes, or euros per kilogram. flow is "imp" or "exp". */
export const measure = (r, flow, m) => { const v = r[flow], q = r[flow + 'Q']; return m === 'eur' ? v : m === 't' ? q : v && q ? v / q / 1000 : null; };

const all = Array.from({ length: 24 }, (_, i) => String(i + 1).padStart(2, '0'));
export const PRESETS = {
  agri: ['All agri-food (HS 01 to 24)', all],
  wto: ['Agri-food, WTO definition', [...all.filter(c => c !== '03' && c !== '16'), '1601', '1602', '1603', '290543', '290544', '3301', '3501', '3502', '3503', '3504', '3505', '380910', '382460', '4101', '4102', '4103', '4301', '5001', '5002', '5003', '5101', '5102', '5103', '5201', '5202', '5203', '5301', '5302']],
  fruitveg: ['Fruit and vegetables (07, 08, 20)', ['07', '08', '20']],
  cereals: ['Cereals and cereal products (10, 11, 19)', ['10', '11', '19']],
  animal: ['Live animals, meat and dairy (01, 02, 04)', ['01', '02', '04']],
  oils: ['Oilseeds, fats and oils (12, 15)', ['12', '15']],
  cotton: ['Raw cotton (5201 to 5203)', ['5201', '5202', '5203']],
};
