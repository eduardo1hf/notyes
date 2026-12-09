import type { NegotiationEvent } from '@pacto/core';

export interface AnomalyFlag {
  kind: 'asymmetric-flow';
  victim: string;
  beneficiary: string;
  negotiations: number;
  suckerRate: number;
  victimConcentration: number;
  amount: number;
}

export interface AnomalyOptions {
  minNegotiations: number;
  suckerRate: number;
  concentration: number;
  /** Idade máxima (s) da conta vítima para ser considerada suspeita. */
  maxVictimAgeSec: number;
}

export const DEFAULT_ANOMALY: AnomalyOptions = { minNegotiations: 8, suckerRate: 0.8, concentration: 0.7, maxVictimAgeSec: 7 * 86400 };

/**
 * Sinaliza apenas FLUXOS ASSIMÉTRICOS combinados com BAIXA DIVERSIDADE:
 * uma conta jovem que negocia quase só com uma outra e quase sempre perde para ela.
 * Cooperação mútua frequente nunca é sinalizada.
 */
export function detectAnomalies(
  events: NegotiationEvent[],
  ageOf: (id: string) => number,
  opts: AnomalyOptions = DEFAULT_ANOMALY,
): AnomalyFlag[] {
  const total = new Map<string, number>();
  const pairs = new Map<string, { n: number; sucker: number; amount: number }>();
  const add = (victim: string, other: string, sucker: boolean, amount: number) => {
    total.set(victim, (total.get(victim) ?? 0) + 1);
    const k = victim + '>' + other;
    const p = pairs.get(k) ?? { n: 0, sucker: 0, amount: 0 };
    p.n++;
    if (sucker) {
      p.sucker++;
      p.amount += amount;
    }
    pairs.set(k, p);
  };
  for (const e of events) {
    if (e.ma === 'R' || e.mb === 'R' || e.ma === '-' || e.mb === '-') continue;
    add(e.a, e.b, e.ma === 'C' && e.mb === 'D', Math.max(0, -e.da));
    add(e.b, e.a, e.mb === 'C' && e.ma === 'D', Math.max(0, -e.db));
  }
  const flags: AnomalyFlag[] = [];
  for (const [k, p] of pairs) {
    if (p.n < opts.minNegotiations) continue;
    const [victim, beneficiary] = k.split('>');
    const rate = p.sucker / p.n;
    const conc = p.n / (total.get(victim) ?? 1);
    if (rate >= opts.suckerRate && conc >= opts.concentration && ageOf(victim) <= opts.maxVictimAgeSec) {
      flags.push({ kind: 'asymmetric-flow', victim, beneficiary, negotiations: p.n, suckerRate: rate, victimConcentration: conc, amount: p.amount });
    }
  }
  return flags;
}
