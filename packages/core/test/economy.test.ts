import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, applyDecay, mergeConfig, pairMintFactor, resolveNegotiation } from '../src';

const eco = DEFAULT_CONFIG.economy;
const P = (wealth: number, protectedAmount = 0, frozen = false) => ({ wealth, protectedAmount, frozen });

describe('matriz de pagamentos', () => {
  it('aplica a matriz padrão', () => {
    expect(resolveNegotiation(eco, 'C', 'C', P(20), P(20))).toMatchObject({ deltaA: 1, deltaB: 1, minted: 2 });
    expect(resolveNegotiation(eco, 'C', 'D', P(20), P(20))).toMatchObject({ deltaA: -2, deltaB: 2, transferred: 2, burned: 0 });
    expect(resolveNegotiation(eco, 'D', 'C', P(20), P(20))).toMatchObject({ deltaA: 2, deltaB: -2 });
    expect(resolveNegotiation(eco, 'D', 'D', P(20), P(20))).toMatchObject({ deltaA: 0, deltaB: 0, minted: 0 });
  });

  it('ninguém fica negativo e traição contra falido não cria dinheiro', () => {
    const r = resolveNegotiation(eco, 'C', 'D', P(0.5), P(20));
    expect(r.deltaA).toBeCloseTo(-0.5);
    expect(r.deltaB).toBeCloseTo(0.5);
    const z = resolveNegotiation(eco, 'C', 'D', P(0), P(20));
    expect(z.deltaB).toBe(0);
  });

  it('perdas da semente bloqueada são queimadas, não transferidas (anti-Sybil)', () => {
    const r = resolveNegotiation(eco, 'C', 'D', P(10, 10), P(20));
    expect(r.deltaA).toBe(-2);
    expect(r.deltaB).toBe(0);
    expect(r.burned).toBe(2);
    const partial = resolveNegotiation(eco, 'C', 'D', P(11, 10), P(20));
    expect(partial.deltaB).toBeCloseTo(1);
    expect(partial.burned).toBeCloseTo(1);
  });

  it('conta congelada não transfere', () => {
    const r = resolveNegotiation(eco, 'D', 'C', P(30), P(30, 0, true));
    expect(r.deltaA).toBe(0);
    expect(r.deltaB).toBe(-2);
  });

  it('conservação: delta total = criado - queimado', () => {
    for (const m of [['C', 'C'], ['C', 'D'], ['D', 'C'], ['D', 'D']] as const) {
      for (const [wa, pa] of [[0, 0], [1, 1], [5, 0], [30, 10]]) {
        const r = resolveNegotiation({ ...eco, encounterFee: 0.1 }, m[0], m[1], P(wa, pa), P(3, 0), 0.5);
        expect(r.deltaA + r.deltaB).toBeCloseTo(r.minted - r.burned, 9);
      }
    }
  });

  it('retornos decrescentes por par nunca chegam a zero', () => {
    expect(pairMintFactor(eco, 0)).toBe(1);
    expect(pairMintFactor(eco, eco.pairFreeMints - 1)).toBe(1);
    expect(pairMintFactor(eco, eco.pairFreeMints)).toBeLessThan(1);
    expect(pairMintFactor(eco, 10000)).toBe(eco.pairMinMintFactor);
  });

  it('depreciação só acima do piso', () => {
    expect(applyDecay(eco, 5, 600)).toBe(5);
    const w = applyDecay(eco, 110, 60);
    expect(w).toBeCloseTo(10 + 100 * (1 - eco.decayPerMinute));
  });

  it('mergeConfig valida campos e faixas', () => {
    expect(mergeConfig(DEFAULT_CONFIG, { economy: { payoffs: { T: 3 } } }).economy.payoffs.T).toBe(3);
    expect(() => mergeConfig(DEFAULT_CONFIG, { economy: { foo: 1 } })).toThrow();
    expect(() => mergeConfig(DEFAULT_CONFIG, { economy: { decayPerMinute: 2 } })).toThrow();
    expect(() => mergeConfig(DEFAULT_CONFIG, { antiAbuse: { anomalyAction: 'ban' } })).toThrow();
  });
});
