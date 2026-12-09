import { describe, expect, it } from 'vitest';
import { AllianceStore, DEFAULT_CONFIG, World, agentRadius, cloneConfig, presetById } from '../src';

const S = (id: string) => presetById(id)!.strategy;

function makeWorld(seed = 7) {
  const cfg = cloneConfig(DEFAULT_CONFIG);
  cfg.world.width = 600;
  cfg.world.height = 600;
  return new World(cfg, { seed });
}

describe('mundo', () => {
  it('negociações acontecem, memórias são individuais e riqueza nunca fica negativa', () => {
    const w = makeWorld();
    const ids = ['always-cooperate', 'always-defect', 'tit-for-tat', 'grim-trigger', 'pavlov', 'random'];
    for (let i = 0; i < 30; i++) w.addAgent({ id: 'a' + i, name: 'A' + i, wealth: 10, strategy: S(ids[i % ids.length]), seedLocked: false });
    let n = 0;
    for (let i = 0; i < 3000; i++) n += w.step(0.1).length;
    expect(n).toBeGreaterThan(100);
    for (const a of w.agents.values()) expect(a.wealth).toBeGreaterThanOrEqual(0);
    // Assimetria: memória de A sobre B difere da memória de B sobre A.
    const m1 = w.relations.of('a1'); // sempre trair
    const [otherId] = [...m1.keys()];
    const theirView = w.relations.get(otherId, 'a1')!;
    expect(theirView.defect).toBe(theirView.n); // todos lembram que a1 sempre trai
  });

  it('é determinístico com a mesma semente', () => {
    const run = () => {
      const w = makeWorld(99);
      for (let i = 0; i < 20; i++) w.addAgent({ id: 'a' + i, name: 'A' + i, wealth: 10, strategy: S(i % 2 ? 'random' : 'tit-for-tat') });
      for (let i = 0; i < 500; i++) w.step(0.1);
      return [...w.agents.values()].map((a) => a.wealth.toFixed(6)).join(',');
    };
    expect(run()).toBe(run());
  });

  it('contabilidade fecha: riqueza total = inicial + criada - queimada - depreciada', () => {
    const w = makeWorld(3);
    for (let i = 0; i < 40; i++) w.addAgent({ id: 'a' + i, name: 'A' + i, wealth: 10, strategy: S(i % 3 ? 'generous-tft' : 'always-defect') });
    for (let i = 0; i < 5000; i++) w.step(0.1);
    const t = w.totals;
    expect(w.totalWealth()).toBeCloseTo(400 + t.minted - t.burned - t.decayed, 6);
  });

  it('cooldown de par impede negociações repetidas imediatas', () => {
    const w = makeWorld();
    w.config.world.senseRadius = 0;
    w.addAgent({ id: 'x', name: 'x', wealth: 10, strategy: S('always-cooperate'), x: 300, y: 300 });
    w.addAgent({ id: 'y', name: 'y', wealth: 10, strategy: S('always-cooperate'), x: 305, y: 300 });
    w.config.world.speed = 0.0001;
    let n = 0;
    for (let i = 0; i < 300; i++) n += w.step(0.1).length; // 30 s
    expect(n).toBe(1);
  });

  it('recusa não altera riqueza e não revela a intenção do outro', () => {
    const w = makeWorld();
    const a = w.addAgent({ id: 'r', name: 'r', wealth: 10, strategy: S('refuser') });
    const b = w.addAgent({ id: 'c', name: 'c', wealth: 10, strategy: S('always-defect') });
    const ev = w.negotiate(a, b);
    expect(ev).toMatchObject({ ma: 'R', mb: '-', da: 0, db: 0 });
  });
});

describe('alianças', () => {
  it('criar, entrar, pedidos, sair, limite', () => {
    const s = new AllianceStore(3);
    s.create('al1', 'p1', 'Cartel', false, 0xff0000, 0);
    expect(s.join('al1', 'p2')).toBe('requested');
    expect(() => s.approve('al1', 'p2', 'p2')).toThrow();
    s.approve('al1', 'p1', 'p2');
    expect(s.sameAlliance('p1', 'p2')).toBe(true);
    s.get('al1')!.open = true;
    expect(s.join('al1', 'p3')).toBe('joined');
    expect(() => s.join('al1', 'p4')).toThrow(/cheia/);
    expect(() => s.create('al2', 'p3', 'Outra', true, 0, 0)).toThrow();
    s.leave('p1');
    expect(s.get('al1')!.founderId).not.toBe('p1');
    s.leave('p2');
    expect(s.leave('p3').dissolved).toBe(true);
  });

  it('círculos não se sobrepõem (colisão) e o controle manual move na velocidade normal', () => {
    const w = makeWorld(3);
    for (let i = 0; i < 60; i++) w.addAgent({ id: 'a' + i, name: 'A' + i, wealth: 10 + i * 5, strategy: S('tit-for-tat'), seedLocked: false, x: 300 + (i % 3), y: 300 + (i % 5) });
    for (let i = 0; i < 50; i++) w.step(0.1);
    const list = [...w.agents.values()];
    let worst = 0;
    for (const a of list) for (const b of list) if (a !== b) worst = Math.max(worst, agentRadius(a.wealth) + agentRadius(b.wealth) - Math.hypot(a.x - b.x, a.y - b.y));
    expect(worst).toBeLessThan(3); // sobra no máximo um resíduo pequeno num aglomerado denso

    const solo = makeWorld(4);
    solo.addAgent({ id: 'me', name: 'Eu', wealth: 10, strategy: S('tit-for-tat'), x: 100, y: 300 });
    for (let i = 0; i < 10; i++) { solo.steer('me', 1, 0); solo.step(0.1); }
    const me = solo.agents.get('me')!;
    expect(me.x).toBeCloseTo(100 + solo.config.world.speed, 0);
    expect(me.y).toBeCloseTo(300, 0);
  });
});
