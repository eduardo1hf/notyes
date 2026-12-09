import { DEFAULT_CONFIG, World, cloneConfig, presetById, type GameConfig, type Strategy } from '@pacto/core';

export interface Group {
  preset: string;
  count: number;
  wealth?: number;
  alliance?: string;
  /** Estratégia customizada (sobrepõe preset). */
  strategy?: Strategy;
  tag?: string;
}

export function config(patch?: (c: GameConfig) => void): GameConfig {
  const c = cloneConfig(DEFAULT_CONFIG);
  patch?.(c);
  return c;
}

export function buildWorld(cfg: GameConfig, groups: Group[], seed = 1): World {
  const w = new World(cfg, { seed });
  let i = 0;
  const allianceIds = new Map<string, string>();
  for (const g of groups) {
    const strat = g.strategy ?? presetById(g.preset)!.strategy;
    for (let k = 0; k < g.count; k++) {
      const id = `${g.tag ?? g.preset}#${i++}`;
      w.addAgent({ id, name: id, wealth: g.wealth ?? cfg.economy.startingWealth, strategy: strat, tag: g.tag ?? g.preset, isBot: true });
      if (g.alliance) {
        const alId = allianceIds.get(g.alliance);
        if (!alId) {
          const nid = 'al-' + g.alliance;
          w.alliances.maxSize = 10000;
          w.alliances.create(nid, id, g.alliance, true, 0, 0);
          allianceIds.set(g.alliance, nid);
        } else w.alliances.join(alId, id);
      }
    }
  }
  return w;
}

export interface Sample {
  min: number;
  total: number;
  wealths: number[];
  ids: string[];
  byTag: Record<string, { n: number; mean: number }>;
  negotiations: number;
}

export function sample(w: World, min: number): Sample {
  const agents = [...w.agents.values()];
  const byTag: Record<string, { n: number; mean: number }> = {};
  for (const a of agents) {
    const t = (byTag[a.tag] ??= { n: 0, mean: 0 });
    t.n++;
    t.mean += a.wealth;
  }
  for (const t of Object.values(byTag)) t.mean /= t.n;
  return { min, total: w.totalWealth(), wealths: agents.map((a) => a.wealth), ids: agents.map((a) => a.id), byTag, negotiations: w.totals.negotiations };
}

/** Roda `minutes` minutos simulados com passo `dt`, amostrando a cada `every` minutos. */
export function run(w: World, minutes: number, every = 5, dt = 0.2, onMinute?: (min: number) => void): Sample[] {
  const out: Sample[] = [sample(w, 0)];
  const stepsPerMin = Math.round(60 / dt);
  for (let m = 1; m <= minutes; m++) {
    for (let s = 0; s < stepsPerMin; s++) w.step(dt);
    onMinute?.(m);
    if (m % every === 0) out.push(sample(w, m));
  }
  return out;
}
