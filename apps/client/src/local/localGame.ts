/**
 * Modo demonstração: o mundo inteiro roda no navegador, com o MESMO motor (@pacto/core)
 * do servidor. Gera as mesmas mensagens do protocolo, então a interface é idêntica.
 * Não há multiplayer: os outros personagens são bots.
 */
import {
  AllianceError, DEFAULT_CONFIG, FLAG_BOT, FLAG_COOLDOWN, FLAG_SELF, PRESETS, World, cloneConfig, createRng, presetById, validateStrategy,
  BOT_COLORS, DEFAULT_PLAYER_SKIN, botSkin, packSkin, pickName, type ClientMsg, type MyNegotiation, type NegotiationEvent, type ServerMsg, type Strategy,
} from '@pacto/core';
import { clearPython, compilePython, decidePython, pythonActive } from './python';

const COLORS = [0xf2a541, 0x6c8cff, 0x4cc9a0, 0xe86a92, 0xa77bf3, 0x5bc0eb, 0xf25f5c, 0x9bc53d];
const WEIGHTS: Record<string, number> = {
  'always-cooperate': 3, 'always-defect': 3, 'tit-for-tat': 3, 'grim-trigger': 2, random: 2, pavlov: 2, 'generous-tft': 2,
  'tit-for-two-tats': 1, 'suspicious-tft': 1, loyal: 2, opportunist: 2, reputation: 1, survivor: 1, refuser: 0.3,
};
const STORE_KEY = 'pacto.local.v1';

export class LocalGame {
  world: World;
  selfId = 'me';
  private rng = createRng((Date.now() & 0xffffff) + 7);
  private names = new Map<string, string>();
  private sids = new Map<string, number>();
  private bySid = new Map<number, string>();
  private tags = new Map<string, string>();
  private recent: MyNegotiation[] = [];
  private income = new Map<string, number>();
  private timer: number | undefined;
  private listener: (m: ServerMsg) => void = () => {};
  private known = new Set<number>();
  private pending: NegotiationEvent[] = [];
  private ticks = 0;
  private alId = 0;
  history: { t: number; wealth: number }[] = [];

  constructor(public playerName: string) {
    const cfg = cloneConfig(DEFAULT_CONFIG);
    cfg.world.width = cfg.world.height = 1700;
    // demonstração: semente liberada mais cedo para o jogador sentir a economia logo
    cfg.antiAbuse.seedUnlockMinutes = 5;
    cfg.antiAbuse.seedUnlockPartners = 5;
    this.world = new World(cfg, { seed: this.rng.int(2 ** 31), startTime: Date.now() / 1000 - 300 }); // o aquecimento abaixo avança 5 min
    const usedNames = new Set<string>([playerName]);
    for (let i = 0; i < 90; i++) {
      const tag = this.pickPreset();
      const name = pickName(this.rng, usedNames);
      this.add('b' + i, name, presetById(tag)!.strategy, true, botSkin(this.rng.int(BOT_COLORS.length)), tag);
    }
    const bots = [...this.world.agents.values()].filter((a) => a.isBot);
    const alNames = ['Guardiões', 'Cartel do Sul', 'Mercadores', 'Lobos da Serra', 'Cooperativa'];
    alNames.forEach((n, k) => {
      const members = bots.slice(k * 5, k * 5 + 5);
      const id = 'al' + this.alId++;
      this.world.alliances.create(id, members[0].id, n, k % 2 === 0, COLORS[k], this.world.time);
      for (const m of members.slice(1)) {
        this.world.alliances.join(id, m.id);
        if (!this.world.alliances.get(id)!.open) this.world.alliances.approve(id, members[0].id, m.id);
      }
    });
  }

  /** Aquece o mundo por 5 minutos simulados, em pedaços, sem travar a tela. */
  async warm() {
    for (let i = 0; i < 1500; i += 100) {
      for (let j = 0; j < 100; j++) this.world.step(0.2);
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  /** O jogador entra depois do aquecimento, no centro do mapa. */
  join(strategy: Strategy) {
    const cfg = this.world.config;
    this.add(this.selfId, this.playerName, strategy, false, LocalGame.savedSkin());
    const me = this.world.agents.get(this.selfId)!;
    me.x = me.hx = cfg.world.width / 2;
    me.y = me.hy = cfg.world.height / 2;
    this.persist(strategy);
    this.world.externalDecide = (a, ctx) => (a.id === this.selfId && a.strategy.python ? decidePython(ctx) : null);
    this.syncPython(strategy);
  }

  /** Compila o Python da estratégia, se houver (enquanto não compila, vale a regra reserva). */
  private syncPython(s: Strategy) {
    if (!s.python) return clearPython();
    if (!pythonActive(s.python)) compilePython(s.python).catch(() => {});
  }

  private pickPreset() {
    const total = Object.values(WEIGHTS).reduce((s, x) => s + x, 0);
    let r = this.rng.next() * total;
    for (const p of PRESETS) if ((r -= WEIGHTS[p.id] ?? 0) <= 0) return p.id;
    return 'tit-for-tat';
  }

  private add(id: string, name: string, strategy: Strategy, isBot: boolean, skin: number, tag = '') {
    const sid = this.sids.size + 1;
    this.sids.set(id, sid);
    this.bySid.set(sid, id);
    this.names.set(id, name);
    this.tags.set(id, tag);
    this.world.addAgent({ id, name, wealth: 10, strategy, isBot, skin, tag, seedLocked: !isBot });
  }

  connect(listener: (m: ServerMsg) => void) {
    this.listener = listener;
    const w = this.world.config.world;
    listener({ type: 'welcome', protocol: 1, selfId: this.selfId, world: { width: w.width, height: w.height }, tickMs: 100 });
    this.history = [{ t: Date.now() / 1000, wealth: 10 }];
    this.sendSlow(true);
    this.timer = window.setInterval(() => this.tick(), 100);
  }

  close() {
    window.clearInterval(this.timer);
  }

  private tick() {
    const ev = this.world.step(0.1);
    for (const e of ev) {
      this.pending.push(e);
      for (const [id, d] of [[e.a, e.da], [e.b, e.db]] as const) this.income.set(id, (this.income.get(id) ?? 0) + d);
      if (e.a === this.selfId || e.b === this.selfId) {
        const mine = e.a === this.selfId;
        const other = mine ? e.b : e.a;
        this.recent.unshift({ t: e.t, otherId: other, otherName: this.names.get(other) ?? '?', mine: mine ? e.ma : e.mb, theirs: mine ? e.mb : e.ma, delta: mine ? e.da : e.db });
        this.recent.length = Math.min(this.recent.length, 40);
        this.listener({ type: 'mine', list: this.recent.slice(0, 30) });
      }
    }
    this.ticks++;
    this.sendSnap();
    if (this.ticks % 10 === 0) this.sendSlow(this.ticks % 30 === 0);
    if (this.ticks % 150 === 0) this.history.push({ t: Date.now() / 1000, wealth: this.world.agents.get(this.selfId)!.wealth });
    if (this.ticks % 3000 === 0) this.adaptBots(); // a cada 5 min
  }

  private sendSnap() {
    const meta = [];
    const allIdx = new Map([...this.world.alliances.alliances.keys()].map((k, i) => [k, i]));
    const e: [number, number, number, number, number, number, number][] = [];
    for (const a of this.world.agents.values()) {
      const sid = this.sids.get(a.id)!;
      if (!this.known.has(sid)) {
        this.known.add(sid);
        meta.push({ sid, id: a.id, name: a.name, bot: a.isBot });
      }
      const al = this.world.alliances.of(a.id);
      const flags = (a.id === this.selfId ? FLAG_SELF : 0) | (a.isBot ? FLAG_BOT : 0) | (a.cooldownUntil > this.world.time ? FLAG_COOLDOWN : 0);
      e.push([sid, Math.round(a.x), Math.round(a.y), Math.round(a.wealth * 100) / 100, al ? allIdx.get(al)! : -1, a.skin, flags]);
    }
    if (meta.length) this.listener({ type: 'meta', agents: meta });
    this.listener({ type: 'snap', t: this.world.time, e });
    if (this.pending.length) {
      this.listener({
        type: 'neg',
        list: this.pending.map((p) => ({ t: p.t, a: this.sids.get(p.a)!, b: this.sids.get(p.b)!, ma: p.ma, mb: p.mb, da: p.da, db: p.db, x: p.x, y: p.y })),
      });
      this.pending = [];
    }
  }

  private sendSlow(alliances: boolean) {
    const ranking = this.world.ranking();
    const me = this.world.agents.get(this.selfId)!;
    this.listener({
      type: 'self',
      state: {
        id: me.id, sid: this.sids.get(me.id)!, name: me.name, wealth: me.wealth, rank: ranking.indexOf(me) + 1, population: ranking.length,
        allianceId: this.world.alliances.of(me.id), seedLocked: me.seedLocked, stats: me.stats,
      },
    });
    this.listener({ type: 'leaderboard', top: ranking.slice(0, 20).map((a) => ({ id: a.id, name: a.name, wealth: a.wealth, allianceId: this.world.alliances.of(a.id) })) });
    if (alliances) this.sendAlliances();
  }

  sendAlliances() {
    const list = [...this.world.alliances.alliances.values()].map((al, idx) => ({
      idx, id: al.id, name: al.name, color: al.color, open: al.open, founderId: al.founderId, members: [...al.members],
      totalWealth: [...al.members].reduce((s, m) => s + (this.world.agents.get(m)?.wealth ?? 0), 0),
    }));
    this.listener({ type: 'alliances', list });
  }

  /** Bots com menor renda recente imitam os de maior renda (como no servidor). */
  private adaptBots() {
    const bots = [...this.world.agents.values()].filter((a) => a.isBot);
    bots.sort((a, b) => (this.income.get(b.id) ?? 0) - (this.income.get(a.id) ?? 0));
    const top = bots.slice(0, Math.ceil(bots.length * 0.2));
    for (const loser of bots.slice(bots.length - Math.ceil(bots.length * 0.08))) {
      const tag = this.rng.next() < 0.1 ? this.pickPreset() : top[this.rng.int(top.length)].tag;
      loser.tag = tag;
      loser.strategy = presetById(tag)!.strategy;
    }
    this.income.clear();
  }

  onClientMsg(m: ClientMsg) {
    if (m.type === 'move') return this.world.steer(this.selfId, m.dx, m.dy);
    if (m.type === 'release') return this.world.release(this.selfId);
    if (m.type !== 'inspect') return;
    const a = this.world.agents.get(m.id);
    if (!a) return;
    this.listener({
      type: 'inspect', id: a.id, name: a.name, wealth: a.wealth, allianceId: this.world.alliances.of(a.id), bot: a.isBot,
      memory: this.world.relations.get(this.selfId, a.id) ?? null, stats: { negotiations: a.stats.negotiations },
    });
  }

  // ── "API" local ──
  setStrategy(raw: unknown): Strategy {
    const s = validateStrategy(raw);
    this.world.agents.get(this.selfId)!.strategy = s;
    this.syncPython(s);
    this.persist(s);
    return s;
  }

  allianceList() {
    return [...this.world.alliances.alliances.values()].map((a) => ({
      id: a.id, name: a.name, color: a.color, open: a.open, founderId: a.founderId,
      members: [...a.members].map((m) => ({ id: m, name: this.names.get(m) ?? '?', wealth: this.world.agents.get(m)?.wealth ?? 0 })),
      requests: [...a.requests].map((m) => ({ id: m, name: this.names.get(m) ?? '?' })),
    }));
  }

  allianceDo(fn: () => unknown) {
    try {
      const r = fn();
      this.sendAlliances();
      return r;
    } catch (e) {
      if (e instanceof AllianceError) throw new Error(e.message);
      throw e;
    }
  }

  createAlliance(name: string, open: boolean) {
    const id = 'al' + this.alId++;
    this.allianceDo(() => this.world.alliances.create(id, this.selfId, name, open, COLORS[this.rng.int(COLORS.length)], this.world.time));
    // na demonstração, alguns bots sem aliança topam entrar em uma aliança aberta nova
    if (open) {
      const free = [...this.world.agents.values()].filter((a) => a.isBot && !this.world.alliances.of(a.id));
      for (const b of free.slice(0, 2 + this.rng.int(3))) this.world.alliances.join(id, b.id);
      this.sendAlliances();
    }
    return id;
  }

  private persist(strategy: Strategy) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ name: this.playerName, strategy, skin: this.world.agents.get(this.selfId)?.skin ?? LocalGame.savedSkin() })); } catch {}
  }

  setCosmetics(fill: number, stroke: number) {
    const me = this.world.agents.get(this.selfId)!;
    me.skin = packSkin(fill, stroke);
    this.persist(me.strategy);
    return { skin: me.skin };
  }

  static savedSkin(): number {
    try {
      const d = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}');
      return typeof d.skin === 'number' && d.skin >= 16 ? d.skin : DEFAULT_PLAYER_SKIN;
    } catch {
      return DEFAULT_PLAYER_SKIN;
    }
  }

  static saved(): { name: string; strategy: Strategy } | null {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      const d = JSON.parse(raw);
      return { name: String(d.name).slice(0, 16), strategy: validateStrategy(d.strategy) };
    } catch {
      return null;
    }
  }
}

export let local: LocalGame | null = null;
export function startLocal(name: string) {
  local = new LocalGame(name);
  return local;
}
