import { describe, expect, it } from 'vitest';
import { PRESETS, createRng, decide, describeStrategy, presetById, validateStrategy, emptyMemory, type DecisionContext, type Memory } from '../src';

const rng = createRng(42);
const ctx = (memory?: Partial<Memory>, extra: Partial<DecisionContext> = {}): DecisionContext => ({
  myWealth: 10, theirWealth: 10, allied: false, iHaveAlliance: false, theyHaveAlliance: false,
  memory: memory ? { ...emptyMemory(0), ...memory } : undefined, ...extra,
});
const move = (id: string, c: DecisionContext) => decide(presetById(id)!.strategy, c, rng).move;

describe('presets clássicos', () => {
  it('Tit for Tat começa cooperando e copia o último movimento', () => {
    expect(move('tit-for-tat', ctx())).toBe('cooperate');
    expect(move('tit-for-tat', ctx({ n: 1, defect: 1, lastTheirs: 'D', recent: 'D' }))).toBe('defect');
    expect(move('tit-for-tat', ctx({ n: 2, coop: 1, defect: 1, lastTheirs: 'C', recent: 'DC' }))).toBe('cooperate');
  });
  it('Grim Trigger nunca perdoa', () => {
    expect(move('grim-trigger', ctx({ n: 5, coop: 4, defect: 1, lastTheirs: 'C', recent: 'DCCCC' }))).toBe('defect');
  });
  it('Pavlov: ganhou fica, perdeu muda', () => {
    expect(move('pavlov', ctx({ n: 1, lastMine: 'C', lastTheirs: 'C', coop: 1, recent: 'C' }))).toBe('cooperate');
    expect(move('pavlov', ctx({ n: 1, lastMine: 'D', lastTheirs: 'C', coop: 1, recent: 'C' }))).toBe('defect');
    expect(move('pavlov', ctx({ n: 1, lastMine: 'C', lastTheirs: 'D', defect: 1, recent: 'D' }))).toBe('defect');
    expect(move('pavlov', ctx({ n: 1, lastMine: 'D', lastTheirs: 'D', defect: 1, recent: 'D' }))).toBe('cooperate');
  });
  it('Random aproxima 50%', () => {
    let c = 0;
    for (let i = 0; i < 4000; i++) if (move('random', ctx()) === 'cooperate') c++;
    expect(c / 4000).toBeGreaterThan(0.45);
    expect(c / 4000).toBeLessThan(0.55);
  });
  it('todos os presets são válidos e descritíveis', () => {
    for (const p of PRESETS) {
      expect(validateStrategy(p.strategy)).toEqual(p.strategy);
      expect(describeStrategy(p.strategy).length).toBeGreaterThan(5);
    }
  });
});

describe('editor: hierarquia, prioridades e lógica', () => {
  const s = validateStrategy({
    name: 'Exemplo do enunciado',
    rules: [
      { if: { type: 'allied' }, then: { do: 'cooperate' } },
      { if: { type: 'neverMet' }, then: { do: 'cooperate', chance: 0.8, else: 'defect' } },
      { if: { type: 'betrayedRecently', last: 2, atLeast: 2 }, then: { do: 'defect' } },
      {
        if: { type: 'and', all: [{ type: 'myWealth', op: 'lt', value: 5 }, { type: 'not', cond: { type: 'theyHaveAlliance' } }] },
        then: { rules: [{ if: { type: 'coopRate', op: 'gt', value: 80 }, then: { do: 'cooperate' } }], otherwise: { do: 'refuse' } },
      },
    ],
    otherwise: { do: 'cooperate' },
  });
  it('a primeira regra verdadeira decide', () => {
    expect(decide(s, ctx({ n: 2, defect: 2, recent: 'DD', lastTheirs: 'D' }, { allied: true, iHaveAlliance: true, theyHaveAlliance: true }), rng).move).toBe('cooperate');
    expect(decide(s, ctx({ n: 2, defect: 2, recent: 'DD', lastTheirs: 'D' }), rng).move).toBe('defect');
  });
  it('sub-regras são avaliadas e retornam o caminho', () => {
    const d = decide(s, ctx({ n: 3, coop: 2, defect: 1, recent: 'CDC', lastTheirs: 'C' }, { myWealth: 2 }), rng);
    expect(d.move).toBe('refuse');
    expect(d.path).toEqual([3]);
    const d2 = decide(s, ctx({ n: 10, coop: 9, defect: 1, recent: 'CCCCCCCCDC', lastTheirs: 'C' }, { myWealth: 2 }), rng);
    expect(d2).toEqual({ move: 'cooperate', path: [3, 0] });
  });
  it('regras desativadas são ignoradas', () => {
    const t = validateStrategy({ name: 'x', rules: [{ if: { type: 'always' }, then: { do: 'defect' }, enabled: false }], otherwise: { do: 'cooperate' } });
    expect(decide(t, ctx(), rng).move).toBe('cooperate');
  });
});

describe('validação (servidor nunca confia no cliente)', () => {
  it('rejeita campos desconhecidos, tipos errados e árvores grandes', () => {
    expect(() => validateStrategy({ name: 'x', rules: [], otherwise: { do: 'steal' } })).toThrow();
    expect(() => validateStrategy({ name: 'x', rules: [], otherwise: { do: 'cooperate' }, hack: 1 })).toThrow();
    expect(() => validateStrategy({ name: 'x', rules: [{ if: { type: 'chance', p: 2 }, then: { do: 'defect' } }], otherwise: { do: 'cooperate' } })).toThrow();
    let deep: any = { type: 'always' };
    for (let i = 0; i < 10; i++) deep = { type: 'not', cond: deep };
    expect(() => validateStrategy({ name: 'x', rules: [{ if: deep, then: { do: 'defect' } }], otherwise: { do: 'cooperate' } })).toThrow();
    const many = Array.from({ length: 25 }, () => ({ if: { type: 'and', all: [{ type: 'always' }, { type: 'always' }, { type: 'always' }] }, then: { do: 'defect' } }));
    expect(() => validateStrategy({ name: 'x', rules: many, otherwise: { do: 'cooperate' } })).toThrow(/grande demais/);
  });
});
