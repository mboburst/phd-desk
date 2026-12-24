// Calculations for the research tools. Pure functions, no page code, so they can be tested on their own.
const sum = a => a.reduce((x, y) => x + y, 0);
export const rowSums = M => M.map(sum), colSums = M => M[0].map((_, j) => sum(M.map(r => r[j])));

/* ---------- reading tables pasted from Excel ---------- */
const clean = s => s.replace(/[\s\u00a0\u202f'’]/g, '').replace(/[−–]/g, '-');
/** Decides once per table whether a comma is a decimal sign, so 1,234 is never read in two ways. */
export function numberReader(cells) {
  const c = cells.map(clean).filter(s => /\d/.test(s) && /^\(?-?[\d.,]+%?\)?$/.test(s)); let dec = '.', unsure = false;
  const comma = c.filter(s => s.includes(',')), dot = c.filter(s => s.includes('.'));
  if (comma.some(s => s.includes('.') && s.lastIndexOf(',') > s.lastIndexOf('.')) || comma.some(s => !/^\(?-?\d{1,3}(,\d{3})+(\.\d*)?\)?$/.test(s)) || (dot.some(s => /\..*\./.test(s)))) dec = ',';
  else if (comma.length && !dot.length) unsure = true;
  const read = s => { let t = clean(s); if (t === '' || t === '-') return 0; const neg = /^\(.*\)$/.test(t); t = t.replace(/[()%]/g, ''); t = dec === ',' ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, ''); const v = /^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t) ? +t : NaN; return neg ? -v : v; };
  return { read, unsure };
}
export function splitCells(text) {
  const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim()); if (!lines.length) return [];
  const sep = lines.some(l => l.includes('\t')) ? '\t' : lines.some(l => l.includes(';')) ? ';' : ',';
  return lines.map(l => l.split(sep).map(c => c.trim().replace(/^"(.*)"$/, '$1')));
}
const TOTAL = /^(grand\s+)?(total|totals|sum|razem|suma|итого|всего|jami)$/i;
/** A square matrix with account names: rows receive, columns pay. Total rows and columns are left out. */
export function readSam(text) {
  const g = splitCells(text); if (g.length < 2) throw new Error('Paste a table with at least two accounts.');
  const R = numberReader(g.flat()), num = s => s === '' || !Number.isNaN(R.read(s)), head = g[0].slice(1).some(c => c && !num(c)), side = g.slice(head ? 1 : 0).some(r => r[0] && !num(r[0]));
  if (!head && !side) { const n = g.length; if (g.some(r => r.length !== n)) throw new Error('The table is not square. Copy it together with the account names in the first row and column.'); return { names: g.map((_, i) => 'A' + (i + 1)), M: g.map(r => r.map(R.read)), unsure: R.unsure }; }
  if (!head || !side) throw new Error('Copy the table together with the account names in the first row and the first column.');
  const width = Math.max(...g.map(r => r.length)), cols = []; for (let j = 1; j < width; j++) if (g[0][j] && !TOTAL.test(g[0][j])) cols.push([g[0][j], j]);
  const rows = g.slice(1).filter(r => r[0] && !TOTAL.test(r[0])), names = rows.map(r => r[0]), low = s => s.toLowerCase();
  for (const l of [names, cols.map(c => c[0])]) { const d = l.find((x, i) => l.findIndex(y => low(y) === low(x)) !== i); if (d) throw new Error(`The account "${d}" appears twice.`); }
  const at = names.map(n => cols.find(c => low(c[0]) === low(n))), miss = names.filter((_, i) => !at[i]).concat(cols.map(c => c[0]).filter(c => !names.some(n => low(n) === low(c))));
  if (miss.length) throw new Error(`Rows and columns must have the same accounts. Without a partner: ${miss.slice(0, 5).join(', ')}.`);
  const M = rows.map(r => at.map(([, j]) => { const v = R.read(r[j] || ''); if (Number.isNaN(v)) throw new Error(`"${r[j]}" in row ${r[0]} is not a number.`); return v; }));
  return { names, M, unsure: R.unsure };
}

/* ---------- balancing ---------- */
/** RAS for tables that may hold negative cells (GRAS; Junius and Oosterhaven 2003, zero rule of Lenzen et al. 2007). */
export function gras(M, u, v, { tol = 1e-9, max = 20000 } = {}) {
  const n = M.length, m = M[0].length, r = Array(n).fill(1), s = Array(m).fill(1), scale = Math.max(1, ...u.map(Math.abs)); let it = 0, err = Infinity;
  const root = (p, q, t) => p > 0 ? (t + Math.sqrt(t * t + 4 * p * q)) / (2 * p) : q > 0 ? (t < 0 ? -q / t : NaN) : 1;
  const cell = (i, j) => M[i][j] > 0 ? M[i][j] * r[i] * s[j] : M[i][j] < 0 ? M[i][j] / (r[i] * s[j]) : 0;
  while (it++ < max) {
    for (let i = 0; i < n; i++) { let p = 0, q = 0; for (let j = 0; j < m; j++) M[i][j] > 0 ? p += M[i][j] * s[j] : q -= M[i][j] / s[j]; r[i] = root(p, q, u[i]); }
    for (let j = 0; j < m; j++) { let p = 0, q = 0; for (let i = 0; i < n; i++) M[i][j] > 0 ? p += M[i][j] * r[i] : q -= M[i][j] / r[i]; s[j] = root(p, q, v[j]); }
    err = 0; for (let i = 0; i < n; i++) { let t = 0; for (let j = 0; j < m; j++) t += cell(i, j); err = Math.max(err, Math.abs(t - u[i])); } if (!(err > tol * scale)) break;
  }
  const X = M.map((w, i) => w.map((_, j) => cell(i, j))), cs = colSums(X); err = Math.max(...rowSums(X).map((t, i) => Math.abs(t - u[i])), ...cs.map((t, j) => Math.abs(t - v[j])));
  return { X, it: Math.min(it, max), err, ok: Number.isFinite(err) && err <= 1e-6 * scale };
}
export function balanceSam(M, mode = 'mean') {
  const R = rowSums(M), C = colSums(M), t = R.map((x, i) => mode === 'row' ? x : mode === 'col' ? C[i] : (x + C[i]) / 2); return { ...gras(M, t, t), target: t };
}

/* ---------- multipliers ---------- */
export function inverse(A) {
  const n = A.length, B = A.map((r, i) => [...r, ...r.map((_, j) => +(i === j))]);
  for (let c = 0; c < n; c++) { let p = c; for (let i = c + 1; i < n; i++) if (Math.abs(B[i][c]) > Math.abs(B[p][c])) p = i; if (Math.abs(B[p][c]) < 1e-12) throw new Error('These accounts have no multiplier solution. At least one account must be exogenous and receive a payment.'); [B[c], B[p]] = [B[p], B[c]]; const d = B[c][c]; for (let j = c; j < 2 * n; j++) B[c][j] /= d; for (let i = 0; i < n; i++) if (i !== c && B[i][c]) { const f = B[i][c]; for (let j = c; j < 2 * n; j++) B[i][j] -= f * B[c][j]; } }
  return B.map(r => r.slice(n));
}
/** Accounting multipliers (I - A)^-1 for the chosen endogenous accounts. */
export function multipliers(M, endo) { const C = colSums(M); return inverse(endo.map(i => endo.map(j => +(i === j) - (C[j] ? M[i][j] / C[j] : 0)))); }

/* ---------- calibration of CES and CET functions ---------- */
export function calibrate(kind, { q1, q2, p1 = 1, p2 = 1, s }) {
  const v1 = p1 * q1, v2 = p2 * q2, total = v1 + v2, e = kind === 'cet' ? -1 / s : 1 / s, rho = kind === 'cet' ? 1 / s + 1 : 1 / s - 1, theta = v1 / total; if (kind === 'ces' && Math.abs(s - 1) < 1e-9) return { rho: 0, delta: theta, alpha: total / (q1 ** theta * q2 ** (1 - theta)), theta, total, cd: true };
  const a = p1 * q1 ** e, b = p2 * q2 ** e, delta = a / (a + b), k = kind === 'cet' ? rho : -rho; return { rho, delta, alpha: total / (delta * q1 ** k + (1 - delta) * q2 ** k) ** (1 / k), theta, total };
}
/** New quantities and price index after price changes, for a given total quantity. */
export function respond(kind, { q1, q2, p1 = 1, p2 = 1, s }, n1, n2, scale = 1) {
  const th = p1 * q1 / (p1 * q1 + p2 * q2), a = n1 / p1, b = n2 / p2, e = kind === 'cet' ? 1 + s : 1 - s, P = Math.abs(e) < 1e-9 ? a ** th * b ** (1 - th) : (th * a ** e + (1 - th) * b ** e) ** (1 / e), f = x => kind === 'cet' ? (x / P) ** s : (P / x) ** s;
  return { P, q1: q1 * scale * f(a), q2: q2 * scale * f(b) };
}

/* ---------- the 1-2-3 model: one country, two sectors, three goods (Devarajan, Lewis and Robinson 1990) ---------- */
export const BASE123 = { X: 100, E: 25, M: 30, tm: 0.1, sigma: 2, omega: 2 };
export function solve123(b, x = {}) {
  const D0 = b.X - b.E, B0 = b.M - b.E, pm0 = 1 + b.tm, pwe = x.pwe ?? 1, pwm = x.pwm ?? 1, tm = x.tm ?? b.tm, B = x.B ?? B0, X = x.X ?? b.X, pm = pwm * (1 + tm);
  if (!(D0 > 0 && b.E > 0 && b.M > 0 && b.sigma > 0 && b.omega > 0)) throw new Error('Exports must be smaller than output, and all numbers must be above zero.');
  const at = pd => { const s = respond('cet', { q1: b.E, q2: D0, s: b.omega }, pwe, pd, X / b.X), D = s.q2, unit = respond('ces', { q1: b.M, q2: D0, p1: pm0, s: b.sigma }, pm, pd), k = D / unit.q2, M = unit.q1 * k, Q0 = D0 + b.M * pm0; return { pd, px: s.P, E: s.q1, D, M, pq: unit.P, Q: Q0 * k, gap: pwm * M - pwe * s.q1 - B }; };
  let lo = -14, hi = 14; if (at(Math.exp(lo)).gap > 0 || at(Math.exp(hi)).gap < 0) throw new Error('No solution for these numbers. Try a smaller shock.');
  for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; at(Math.exp(m)).gap > 0 ? hi = m : lo = m; }
  const r = at(Math.exp((lo + hi) / 2)), rev = tm * pwm * r.M; return { ...r, pm, pe: pwe, tm, B, X, rev, income: r.px * X + rev + B, walras: r.px * X + rev + B - r.pq * r.Q };
}
export function gams123(b, x) {
  const n = v => String(+(+v).toPrecision(12));
  return `* The 1-2-3 model (Devarajan, Lewis and Robinson 1990), written by PhD Desk
* One country, two sectors (E, D), three goods (E, D, M). The exchange rate is the numeraire.
Scalars
  X0   output               / ${n(b.X)} /
  E0   exports              / ${n(b.E)} /
  M0   imports              / ${n(b.M)} /
  tm0  tariff rate          / ${n(b.tm)} /
  sig  Armington elasticity / ${n(b.sigma)} /
  ome  CET elasticity       / ${n(b.omega)} /
  D0, Q0, PM0, thE, thM;
D0 = X0 - E0;  PM0 = 1 + tm0;  Q0 = D0 + PM0*M0;
thE = E0/X0;   thM = PM0*M0/Q0;

Parameters tm, pwe, pwm, B, X;
tm = tm0;  pwe = 1;  pwm = 1;  B = M0 - E0;  X = X0;

Positive Variables E, D, M, Q, PD, PX, PQ;
Equations ePX, eE, eD, ePQ, eQ, eM, eBOP;
ePX..  PX =e= (thE*pwe**(1+ome) + (1-thE)*PD**(1+ome))**(1/(1+ome));
eE..   E  =e= E0*X/X0*(pwe/PX)**ome;
eD..   D  =e= D0*X/X0*(PD/PX)**ome;
ePQ..  PQ =e= ${Math.abs(b.sigma - 1) < 1e-9 ? '(pwm*(1+tm)/PM0)**thM * PD**(1-thM)' : '(thM*(pwm*(1+tm)/PM0)**(1-sig) + (1-thM)*PD**(1-sig))**(1/(1-sig))'};
eQ..   D  =e= D0*Q/Q0*(PQ/PD)**sig;
eM..   M  =e= M0*Q/Q0*(PQ*PM0/(pwm*(1+tm)))**sig;
eBOP.. pwm*M - pwe*E =e= B;
Model m123 / all /;

E.l = E0;  D.l = D0;  M.l = M0;  Q.l = Q0;  PD.l = 1;  PX.l = 1;  PQ.l = 1;
PD.lo = 1e-4;  PX.lo = 1e-4;  PQ.lo = 1e-4;

* 1. Replication: the base solution must return the base data
Solve m123 using cns;
Display E.l, D.l, M.l, Q.l, PD.l;

* 2. Simulation
tm = ${n(x.tm)};  pwe = ${n(x.pwe)};  pwm = ${n(x.pwm)};  B = ${n(x.B)};  X = ${n(x.X)};
Solve m123 using cns;
Display E.l, D.l, M.l, Q.l, PD.l, PX.l, PQ.l;
Parameter dQ "Change in absorption (welfare), per cent";
dQ = 100*(Q.l/Q0 - 1);
Display dQ;
`;
}

/* ---------- trade indicators ---------- */
/** rows: {name, x exports, m imports, w world exports or null}. */
export function indicators(rows) {
  const X = sum(rows.map(r => r.x)), Mm = sum(rows.map(r => r.m)), hasW = rows.every(r => r.w != null), W = hasW ? sum(rows.map(r => r.w)) : 0, all = X + Mm, nb = all ? (X - Mm) / all : 0;
  const out = rows.map(r => { const t = r.x + r.m, rca = hasW && X && r.w ? (r.x / X) / (r.w / W) : null; return { ...r, share: X ? r.x / X * 100 : 0, tbi: t ? (r.x - r.m) / t : null, gl: t ? 1 - Math.abs(r.x - r.m) / t : null, rca, rsca: rca == null ? null : (rca - 1) / (rca + 1), lfi: t ? 100 * ((r.x - r.m) / t - nb) * t / all : 0 }; });
  return { rows: out, X, M: Mm, W, hhi: X ? sum(rows.map(r => (r.x / X) ** 2)) : 0, gl: all ? 1 - sum(rows.map(r => Math.abs(r.x - r.m))) / all : 0 };
}

/* ---------- output for other programs ---------- */
export const toTsv = (names, M, d = 6) => [['', ...names, 'Total'], ...M.map((r, i) => [names[i], ...r.map(v => +v.toFixed(d)), +sum(r).toFixed(d)]), ['Total', ...colSums(M).map(v => +v.toFixed(d)), '']].map(r => r.join('\t')).join('\n');
export function toGams(names, M, d = 8) {
  const used = new Set(), id = names.map(n => { let k = n.normalize('NFD').replace(/[^\w ()&%.,+-]/g, '').replace(/'/g, '').slice(0, 58).trim() || 'acc', b = k, i = 2; while (used.has(k.toLowerCase())) k = b + '_' + i++; used.add(k.toLowerCase()); return `'${k}'`; });
  return `* Social accounting matrix: rows receive, columns pay\nSet ac "accounts" /\n${id.map(x => '  ' + x).join('\n')}\n/;\nAlias (ac, acp);\nParameter SAM(ac,acp) /\n${M.flatMap((r, i) => r.map((v, j) => v ? `  ${id[i]}.${id[j]}  ${+v.toFixed(d)}` : '')).filter(Boolean).join('\n')}\n/;\nParameter gap(ac) "row total minus column total";\ngap(ac) = sum(acp, SAM(ac,acp)) - sum(acp, SAM(acp,ac));\nDisplay SAM, gap;\n`;
}
/** Invented numbers for trying the tools: a small open farm economy, slightly out of balance on purpose. */
export const SAMPLE = `\tAgriculture\tOther sectors\tLabour\tCapital and land\tHouseholds\tGovernment\tSavings\tRest of world
Agriculture\t20\t35\t\t\t48\t1\t4\t18
Other sectors\t30\t160\t\t\t125\t42\t61\t52
Labour\t28\t110\t\t\t\t\t\t2
Capital and land\t36\t92\t\t\t\t\t\t
Households\t\t\t140\t116\t\t9\t\t14
Government\t2\t17\t\t6\t26\t\t\t
Savings\t\t\t\t4\t63\t3\t\t
Rest of world\t9\t58\t\t3\t12\t\t2\t`;
