import { describe, expect, it } from 'vitest';
import type { NegotiationEvent } from '@pacto/core';
import { detectAnomalies } from '../src/security/anomaly';

const ev = (a: string, b: string, ma: 'C' | 'D', mb: 'C' | 'D', t: number): NegotiationEvent => ({
  t, a, b, ma, mb, da: ma === 'C' && mb === 'D' ? -2 : ma === 'C' ? 1 : mb === 'C' ? 2 : 0, db: 0, wa: 0, wb: 0, minted: 0, transferred: 0, burned: 0, x: 0, y: 0,
});

describe('detector de padrões anormais', () => {
  it('sinaliza conta jovem que só perde para a mesma conta', () => {
    const events = Array.from({ length: 12 }, (_, i) => ev('sybil', 'main', 'C', 'D', i));
    const flags = detectAnomalies(events, () => 600);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ victim: 'sybil', beneficiary: 'main' });
  });
  it('NÃO sinaliza cooperação mútua frequente (aliança legítima)', () => {
    const events = Array.from({ length: 50 }, (_, i) => ev('a', 'b', 'C', 'C', i));
    expect(detectAnomalies(events, () => 600)).toHaveLength(0);
  });
  it('NÃO sinaliza vítima com parceiros diversos ou conta antiga', () => {
    const diverse = [...Array.from({ length: 10 }, (_, i) => ev('v', 'main', 'C', 'D', i)), ...Array.from({ length: 20 }, (_, i) => ev('v', 'x' + i, 'C', 'C', i))];
    expect(detectAnomalies(diverse, () => 600)).toHaveLength(0);
    const old = Array.from({ length: 12 }, (_, i) => ev('veterano', 'main', 'C', 'D', i));
    expect(detectAnomalies(old, () => 30 * 86400)).toHaveLength(0);
  });
});
