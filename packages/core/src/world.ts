import { AllianceStore } from './alliances';
import type { GameConfig } from './config';
import { applyDecay, pairMintFactor, resolveNegotiation } from './economy';
import { RelationStore, type SimpleMove } from './reputation';
import { createRng, shuffleInPlace, type Rng } from './rng';
import { SpatialGrid } from './spatial';
import { decide, type DecisionContext } from './strategy/evaluate';
import type { Strategy } from './strategy/types';

export interface AgentInit {
  id: string;
  name: string;
  wealth: number;
  strategy: Strategy;
  isBot?: boolean;
  /** Momento de criação da conta (segundos, mesmo relógio de world.time). */
  createdAt?: number;
  seedLocked?: boolean;
  frozen?: boolean;
  skin?: number;
  /** Rótulo livre (ex.: id do preset) usado pelo simulador para estatísticas. */
  tag?: string;
  x?: number;
  y?: number;
}

export interface Agent {
  id: string;
  name: string;
  wealth: number;
  strategy: Strategy;
  isBot: boolean;
  createdAt: number;
  seedLocked: boolean;
  frozen: boolean;
  skin: number;
  tag: string;
  x: number;
  y: number;
  heading: number;
  hx: number;
  hy: number;
  hHeading: number;
  cooldownUntil: number;
  /** Contadores públicos de comportamento observado (para HUD). */
  stats: { coop: number; defect: number; refuse: number; negotiations: number };
}

/** Movimento: 'C' cooperou, 'D' traiu, 'R' recusou, '-' não revelado (o outro recusou). */
export type EventMove = 'C' | 'D' | 'R' | '-';

export interface NegotiationEvent {
  t: number;
  a: string;
  b: string;
  ma: EventMove;
  mb: EventMove;
  da: number;
  db: number;
  wa: number;
  wb: number;
  minted: number;
  transferred: number;
  burned: number;
  x: number;
  y: number;
}

interface PairState {
  windowStart: number;
  cc: number;
  nextAllowed: number;
}

export interface WorldTotals {
  minted: number;
  transferred: number;
  burned: number;
  decayed: number;
  negotiations: number;
  refusals: number;
}

const DECAY_EVERY_SEC = 10;

export class World {
  readonly agents = new Map<string, Agent>();
  readonly relations = new RelationStore();
  readonly alliances: AllianceStore;
  readonly totals: WorldTotals = { minted: 0, transferred: 0, burned: 0, decayed: 0, negotiations: 0, refusals: 0 };
  /** Contas cuja riqueza mudou desde o último flush. */
  readonly dirtyWealth = new Set<string>();
  time: number;
  tick = 0;
  private pairs = new Map<string, PairState>();
  private grid: SpatialGrid<Agent>;
  private lastDecay: number;
  private rng: Rng;

  constructor(public config: GameConfig, opts: { seed?: number; startTime?: number } = {}) {
    this.rng = createRng(opts.seed ?? 1);
    this.time = opts.startTime ?? 0;
    this.lastDecay = this.time;
    this.alliances = new AllianceStore(config.world.maxAllianceSize);
    this.grid = new SpatialGrid(Math.max(config.world.senseRadius, config.world.encounterRadius, 32));
  }

  setConfig(c: GameConfig) {
    this.config = c;
    this.alliances.maxSize = c.world.maxAllianceSize;
    this.grid = new SpatialGrid(Math.max(c.world.senseRadius, c.world.encounterRadius, 32));
    for (const a of this.agents.values()) {
      a.x = Math.min(a.x, c.world.width);
      a.y = Math.min(a.y, c.world.height);
    }
  }

  random(): number {
    return this.rng.next();
  }

  addAgent(init: AgentInit): Agent {
    const w = this.config.world;
    const m = Math.min(200, w.width * 0.1, w.height * 0.1);
    const a: Agent = {
      id: init.id,
      name: init.name,
      wealth: init.wealth,
      strategy: init.strategy,
      isBot: init.isBot ?? false,
      createdAt: init.createdAt ?? this.time,
      seedLocked: init.seedLocked ?? true,
      frozen: init.frozen ?? false,
      skin: init.skin ?? 0,
      tag: init.tag ?? '',
      x: init.x ?? this.rng.range(m, w.width - m),
      y: init.y ?? this.rng.range(m, w.height - m),
      heading: this.rng.range(0, Math.PI * 2),
      hx: 0,
      hy: 0,
      hHeading: this.rng.range(0, Math.PI * 2),
      cooldownUntil: this.time + 1,
      stats: { coop: 0, defect: 0, refuse: 0, negotiations: 0 },
    };
    a.hx = a.x;
    a.hy = a.y;
    this.agents.set(a.id, a);
    return a;
  }

  removeAgent(id: string) {
    this.agents.delete(id);
  }

  /** Avança a simulação `dt` segundos. Retorna as negociações ocorridas. */
  step(dt: number): NegotiationEvent[] {
    this.time += dt;
    this.tick++;
    const w = this.config.world;
    const list = [...this.agents.values()];

    this.grid.clear();
    for (const a of list) this.grid.insert(a);

    // 1) Movimento autônomo: passeio aleatório + leve atração por vizinhos disponíveis.
    const sense2 = w.senseRadius * w.senseRadius;
    for (const a of list) {
      a.heading += this.rng.range(-0.35, 0.35);
      if (a.cooldownUntil <= this.time && w.senseRadius > 0) {
        // Escolha de parceiros pela memória individual: procura quem já cooperou comigo,
        // evita quem costuma me trair. Nada de reputação global: cada um usa só o que viveu.
        let best: Agent | null = null;
        let bestScore = Infinity;
        let fleeX = 0, fleeY = 0;
        const mem = this.relations.of(a.id);
        this.grid.forEachNear(a.x, a.y, w.senseRadius, (o) => {
          if (o === a) return;
          const d2 = (o.x - a.x) ** 2 + (o.y - a.y) ** 2;
          if (d2 >= sense2) return;
          const m = mem.get(o.id);
          const known = m !== undefined && m.n >= 2;
          const rate = known ? m!.coop / m!.n : 0.5;
          if (known && rate < 0.5) {
            const d = Math.sqrt(d2) || 1;
            fleeX -= (o.x - a.x) / d;
            fleeY -= (o.y - a.y) / d;
            return;
          }
          if (o.cooldownUntil > this.time || !this.pairAllowed(a.id, o.id)) return;
          const score = d2 * (known && rate >= 0.75 ? 0.35 : 1);
          if (score < bestScore) {
            bestScore = score;
            best = o;
          }
        });
        let target: number | null = null;
        if (fleeX !== 0 || fleeY !== 0) target = Math.atan2(fleeY, fleeX);
        else if (best) target = Math.atan2((best as Agent).y - a.y, (best as Agent).x - a.x);
        if (target !== null) {
          let diff = target - a.heading;
          diff = Math.atan2(Math.sin(diff), Math.cos(diff));
          a.heading += diff * 0.25;
        }
      }
      if (w.homeRadius > 0) {
        // O lar deriva lentamente; fora do território o personagem volta para ele.
        a.hHeading += this.rng.range(-0.2, 0.2);
        a.hx = Math.min(w.width - 50, Math.max(50, a.hx + Math.cos(a.hHeading) * w.homeDrift * dt));
        a.hy = Math.min(w.height - 50, Math.max(50, a.hy + Math.sin(a.hHeading) * w.homeDrift * dt));
        if (a.hx <= 50 || a.hx >= w.width - 50 || a.hy <= 50 || a.hy >= w.height - 50) a.hHeading += Math.PI / 2;
        const dh = Math.hypot(a.x - a.hx, a.y - a.hy);
        if (dh > w.homeRadius) {
          const target = Math.atan2(a.hy - a.y, a.hx - a.x);
          let diff = target - a.heading;
          diff = Math.atan2(Math.sin(diff), Math.cos(diff));
          a.heading += diff * 0.3;
        }
      }
      a.x += Math.cos(a.heading) * w.speed * dt;
      a.y += Math.sin(a.heading) * w.speed * dt;
      if (a.x < 10) { a.x = 10; a.heading = Math.PI - a.heading; }
      if (a.x > w.width - 10) { a.x = w.width - 10; a.heading = Math.PI - a.heading; }
      if (a.y < 10) { a.y = 10; a.heading = -a.heading; }
      if (a.y > w.height - 10) { a.y = w.height - 10; a.heading = -a.heading; }
    }

    // 2) Encontros: pares disponíveis dentro do raio, cada agente no máximo uma vez por tick.
    this.grid.clear();
    for (const a of list) this.grid.insert(a);
    const events: NegotiationEvent[] = [];
    const busy = new Set<string>();
    const r2 = w.encounterRadius * w.encounterRadius;
    shuffleInPlace(list, this.rng);
    for (const a of list) {
      if (busy.has(a.id) || a.cooldownUntil > this.time) continue;
      let partner: Agent | null = null;
      let bestD = r2;
      this.grid.forEachNear(a.x, a.y, w.encounterRadius, (o) => {
        if (o === a || busy.has(o.id) || o.cooldownUntil > this.time) return;
        const d = (o.x - a.x) ** 2 + (o.y - a.y) ** 2;
        if (d <= bestD && this.pairAllowed(a.id, o.id)) {
          bestD = d;
          partner = o;
        }
      });
      if (partner) {
        busy.add(a.id);
        busy.add((partner as Agent).id);
        events.push(this.negotiate(a, partner));
      }
    }

    // 3) Depreciação periódica.
    if (this.time - this.lastDecay >= DECAY_EVERY_SEC) {
      const dts = this.time - this.lastDecay;
      this.lastDecay = this.time;
      for (const a of list) {
        const nw = applyDecay(this.config.economy, a.wealth, dts);
        if (nw !== a.wealth) {
          this.totals.decayed += a.wealth - nw;
          a.wealth = nw;
          this.dirtyWealth.add(a.id);
        }
      }
      if (this.tick % 600 === 0) this.prunePairs();
    }
    return events;
  }

  private pairKey(a: string, b: string) {
    return a < b ? a + '|' + b : b + '|' + a;
  }

  private pairAllowed(a: string, b: string): boolean {
    const p = this.pairs.get(this.pairKey(a, b));
    return !p || p.nextAllowed <= this.time;
  }

  private prunePairs() {
    const win = this.config.economy.pairWindowSec;
    for (const [k, p] of this.pairs) if (this.time - p.windowStart > win && p.nextAllowed <= this.time) this.pairs.delete(k);
  }

  contextFor(me: Agent, other: Agent): DecisionContext {
    const myAl = this.alliances.of(me.id);
    const theirAl = this.alliances.of(other.id);
    return {
      myWealth: me.wealth,
      theirWealth: other.wealth,
      allied: myAl !== null && myAl === theirAl,
      iHaveAlliance: myAl !== null,
      theyHaveAlliance: theirAl !== null,
      memory: this.relations.get(me.id, other.id),
    };
  }

  private protectedAmount(a: Agent): number {
    if (!a.seedLocked) return 0;
    const aa = this.config.antiAbuse;
    if (this.time - a.createdAt >= aa.seedUnlockMinutes * 60 && this.relations.of(a.id).size >= aa.seedUnlockPartners) {
      a.seedLocked = false;
      this.dirtyWealth.add(a.id);
      return 0;
    }
    return Math.min(a.wealth, this.config.economy.startingWealth);
  }

  /** Negociação simultânea: as duas decisões são calculadas antes de qualquer efeito. */
  negotiate(a: Agent, b: Agent): NegotiationEvent {
    const w = this.config.world;
    const t = this.time;
    const decA = decide(a.strategy, this.contextFor(a, b), this.rng).move;
    const decB = decide(b.strategy, this.contextFor(b, a), this.rng).move;
    const key = this.pairKey(a.id, b.id);
    let pair = this.pairs.get(key);
    if (!pair || t - pair.windowStart > this.config.economy.pairWindowSec) {
      pair = { windowStart: t, cc: pair && t - pair.windowStart <= this.config.economy.pairWindowSec ? pair.cc : 0, nextAllowed: 0 };
      this.pairs.set(key, pair);
    }
    // Afastam-se um do outro após o encontro.
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    a.heading = ang + Math.PI + this.rng.range(-0.6, 0.6);
    b.heading = ang + this.rng.range(-0.6, 0.6);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;

    if (decA === 'refuse' || decB === 'refuse') {
      this.totals.refusals++;
      a.cooldownUntil = b.cooldownUntil = t + w.refuseCooldownSec;
      pair.nextAllowed = t + Math.max(w.refuseCooldownSec * 3, w.pairCooldownSec / 2);
      if (decA === 'refuse') { a.stats.refuse++; this.relations.recordRefusal(b.id, a.id, t); }
      if (decB === 'refuse') { b.stats.refuse++; this.relations.recordRefusal(a.id, b.id, t); }
      return {
        t, a: a.id, b: b.id,
        ma: decA === 'refuse' ? 'R' : '-', mb: decB === 'refuse' ? 'R' : '-',
        da: 0, db: 0, wa: a.wealth, wb: b.wealth, minted: 0, transferred: 0, burned: 0, x: mx, y: my,
      };
    }

    const ma: SimpleMove = decA === 'cooperate' ? 'C' : 'D';
    const mb: SimpleMove = decB === 'cooperate' ? 'C' : 'D';
    const factor = ma === 'C' && mb === 'C' ? pairMintFactor(this.config.economy, pair.cc) : 1;
    const res = resolveNegotiation(
      this.config.economy, ma, mb,
      { wealth: a.wealth, protectedAmount: this.protectedAmount(a), frozen: a.frozen },
      { wealth: b.wealth, protectedAmount: this.protectedAmount(b), frozen: b.frozen },
      factor,
    );
    if (ma === 'C' && mb === 'C') pair.cc++;
    a.wealth = Math.max(0, a.wealth + res.deltaA);
    b.wealth = Math.max(0, b.wealth + res.deltaB);
    this.dirtyWealth.add(a.id);
    this.dirtyWealth.add(b.id);
    this.relations.record(a.id, b.id, ma, mb, res.deltaA, t);
    this.relations.record(b.id, a.id, mb, ma, res.deltaB, t);
    for (const [ag, m] of [[a, ma], [b, mb]] as const) {
      ag.stats.negotiations++;
      if (m === 'C') ag.stats.coop++;
      else ag.stats.defect++;
    }
    a.cooldownUntil = b.cooldownUntil = t + w.agentCooldownSec;
    pair.nextAllowed = t + w.pairCooldownSec;
    this.totals.negotiations++;
    this.totals.minted += res.minted;
    this.totals.transferred += res.transferred;
    this.totals.burned += res.burned;
    return {
      t, a: a.id, b: b.id, ma, mb, da: res.deltaA, db: res.deltaB, wa: a.wealth, wb: b.wealth,
      minted: res.minted, transferred: res.transferred, burned: res.burned, x: mx, y: my,
    };
  }

  totalWealth(): number {
    let s = 0;
    for (const a of this.agents.values()) s += a.wealth;
    return s;
  }

  /** Ranking por riqueza (desc). */
  ranking(): Agent[] {
    return [...this.agents.values()].sort((x, y) => y.wealth - x.wealth);
  }
}
