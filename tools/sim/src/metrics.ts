export function gini(values: number[]): number {
  const v = [...values].sort((a, b) => a - b);
  const n = v.length;
  const sum = v.reduce((s, x) => s + x, 0);
  if (n === 0 || sum <= 0) return 0;
  let acc = 0;
  for (let i = 0; i < n; i++) acc += (2 * (i + 1) - n - 1) * v[i];
  return acc / (n * sum);
}

export function topShare(values: number[], frac: number): number {
  const v = [...values].sort((a, b) => b - a);
  const k = Math.max(1, Math.round(v.length * frac));
  const sum = v.reduce((s, x) => s + x, 0);
  return sum > 0 ? v.slice(0, k).reduce((s, x) => s + x, 0) / sum : 0;
}

function ranks(values: number[]): number[] {
  const idx = values.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const r = new Array(values.length);
  idx.forEach(([, i], k) => (r[i] = k));
  return r;
}

/** Correlação de Spearman: 1 = ranking congelado; perto de 0 = alta mobilidade. */
export function spearman(a: number[], b: number[]): number {
  const ra = ranks(a), rb = ranks(b);
  const n = a.length;
  const ma = (n - 1) / 2;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) {
    num += (ra[i] - ma) * (rb[i] - ma);
    da += (ra[i] - ma) ** 2;
    db += (rb[i] - ma) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

export function mean(v: number[]): number {
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0;
}

export function median(v: number[]): number {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const BARS = '▁▂▃▄▅▆▇█';
export function sparkline(v: number[]): string {
  if (!v.length) return '';
  const min = Math.min(...v), max = Math.max(...v);
  return v.map((x) => BARS[max === min ? 3 : Math.round(((x - min) / (max - min)) * 7)]).join('');
}

export const f1 = (x: number) => x.toFixed(1);
export const f2 = (x: number) => x.toFixed(2);
export const pct = (x: number) => (x * 100).toFixed(1) + '%';
