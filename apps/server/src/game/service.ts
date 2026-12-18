import { EventEmitter } from 'node:events';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import {
  AllianceError, DEFAULT_CONFIG, World, cloneConfig, createRng, mergeConfig, presetById, validateStrategy,
  type GameConfig, type MyNegotiation, type NegotiationEvent, type Rng, type Strategy,
  BOT_COLORS, DEFAULT_PLAYER_SKIN, botSkin, packSkin, validColor,
} from '@pacto/core';
import { DuplicateError, type PlayerRow, type Repository } from '../storage/repo';
import type { RateLimiter } from '../security/rateLimit';
import { USERNAME_RE, hashIp, hashPassword, hashToken, newToken, verifyPassword } from '../security/auth';
import { detectAnomalies, type AnomalyFlag } from '../security/anomaly';
import { ALLIANCE_COLORS, BOT_ALLIANCE_NAMES, botName, pickBotPreset } from './bots';

export class GameError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export interface PlayerMeta {
  id: string;
  username: string;
  isBot: boolean;
  isAdmin: boolean;
  createdAt: number; // ms
  lastSeen: number; // ms
  sid: number;
  strategy: Strategy;
  presetTag: string;
  wealth: number; // valor quando dormente
  seedLocked: boolean;
  frozen: boolean;
  stats: PlayerRow['stats'];
  skin: number;
  /** Entrou sem cadastro: ainda não tem nome próprio nem senha. */
  guest: boolean;
}

export interface ServiceOptions {
  repo: Repository;
  limiter: RateLimiter;
  tickMs?: number;
  bots?: number;
  adminUsernames?: string[];
  ipSalt?: string;
  /** Teto de contas humanas (protege o servidor de registro em massa). */
  maxPlayers?: number;
  persistEveryMs?: number;
  seed?: number;
  /** Desliga o laço automático (testes chamam `tick()` manualmente). */
  manual?: boolean;
}

const RECENT_PER_PLAYER = 40;
const SESSION_TTL_MS = 30 * 86400 * 1000;
const RESERVED_NAMES = new Set(['admin', 'administrador', 'moderador', 'mod', 'notyes', 'sistema', 'system', 'suporte', 'você', 'voce', 'bot', 'root']);
/** Hash válido de uma senha que ninguém conhece (aleatória a cada execução). */
const DUMMY_HASH = 'scrypt$' + randomBytes(16).toString('base64') + '$' + randomBytes(64).toString('base64');
const ANOMALY_WINDOW_SEC = 3600;
/** Marca de conta de visitante: não é um hash válido, então ninguém consegue fazer login nela. */
const GUEST_HASH = '!guest';
const GUEST_PREFIX = 'visitante_';

export class GameService extends EventEmitter {
  world!: World;
  config: GameConfig = cloneConfig(DEFAULT_CONFIG);
  readonly players = new Map<string, PlayerMeta>();
  readonly bySid = new Map<number, string>();
  readonly online = new Map<string, number>();
  readonly flags: (AnomalyFlag & { at: number })[] = [];
  rankOf = new Map<string, number>();
  leaderboard: { id: string; name: string; wealth: number; allianceId: string | null }[] = [];
  readonly tickMs: number;

  private repo: Repository;
  private limiter: RateLimiter;
  private rng: Rng;
  private nextSid = 1;
  private recent = new Map<string, MyNegotiation[]>();
  private pendingNeg: NegotiationEvent[] = [];
  private window: NegotiationEvent[] = [];
  private timers: NodeJS.Timeout[] = [];
  private admins: Set<string>;
  private flushing = false;
  private lastTickAt = 0;
  private lastSlow = 0;
  private lastMinute = 0;
  private botIncome = new Map<string, number>();

  constructor(private opts: ServiceOptions) {
    super();
    this.repo = opts.repo;
    this.limiter = opts.limiter;
    this.tickMs = opts.tickMs ?? 100;
    this.rng = createRng(opts.seed ?? Date.now() & 0xffffffff);
    this.admins = new Set((opts.adminUsernames ?? []).map((x) => x.toLowerCase()));
  }

  nowSec() {
    return this.world ? this.world.time : Date.now() / 1000;
  }

  // ───────────────────────── inicialização ─────────────────────────

  async init() {
    await this.repo.migrate();
    const saved = await this.repo.loadConfig();
    if (saved) {
      try {
        this.config = mergeConfig(DEFAULT_CONFIG, saved);
      } catch {
        this.config = cloneConfig(DEFAULT_CONFIG);
      }
    }
    this.world = new World(this.config, { seed: this.rng.int(2 ** 31), startTime: Date.now() / 1000 });

    const rows = await this.repo.loadPlayers();
    for (const r of rows) this.registerMeta(r);
    for (const rel of await this.repo.loadRelations()) this.world.relations.set(rel.observer, rel.target, rel.memory);
    for (const a of await this.repo.loadAlliances()) this.world.alliances.restore(a);

    const botCount = [...this.players.values()].filter((p) => p.isBot).length;
    const wanted = this.opts.bots ?? 0;
    for (let i = botCount; i < wanted; i++) await this.createBot(i);
    if (wanted > 0 && this.world.alliances.alliances.size === 0) await this.seedBotAlliances();

    const now = Date.now();
    for (const p of this.players.values()) if (this.shouldBeActive(p, now)) this.activate(p);
    this.recomputeRanking();
    this.lastTickAt = Date.now();
    if (!this.opts.manual) this.start();
  }

  private registerMeta(r: PlayerRow): PlayerMeta {
    let strategy: Strategy;
    try {
      strategy = r.strategy ? validateStrategy(r.strategy) : presetById('tit-for-tat')!.strategy;
    } catch {
      strategy = presetById('tit-for-tat')!.strategy;
    }
    const meta: PlayerMeta = {
      id: r.id, username: r.username, isBot: r.isBot, isAdmin: r.isAdmin || this.admins.has(r.username.toLowerCase()),
      createdAt: r.createdAt, lastSeen: r.lastSeen, sid: this.nextSid++, strategy, presetTag: '',
      wealth: r.wealth, seedLocked: r.seedLocked, frozen: r.frozen, stats: { ...r.stats }, skin: r.cosmetics?.skin ?? (r.isBot ? 0 : DEFAULT_PLAYER_SKIN),
      guest: !r.isBot && r.passwordHash === GUEST_HASH,
    };
    this.players.set(meta.id, meta);
    this.bySid.set(meta.sid, meta.id);
    return meta;
  }

  private shouldBeActive(p: PlayerMeta, now: number) {
    if (p.isBot) return true;
    if ((this.online.get(p.id) ?? 0) > 0) return true;
    return now - p.lastSeen < this.config.world.dormantAfterHours * 3600 * 1000;
  }

  private activate(p: PlayerMeta) {
    if (this.world.agents.has(p.id)) return;
    const a = this.world.addAgent({
      id: p.id, name: p.username, wealth: p.wealth, strategy: p.strategy, isBot: p.isBot,
      createdAt: p.createdAt / 1000, seedLocked: p.seedLocked, frozen: p.frozen, skin: p.skin, tag: p.presetTag,
    });
    a.stats = { ...p.stats };
  }

  private deactivate(p: PlayerMeta) {
    const a = this.world.agents.get(p.id);
    if (!a) return;
    this.syncMeta(p);
    this.world.removeAgent(p.id);
  }

  private syncMeta(p: PlayerMeta) {
    const a = this.world.agents.get(p.id);
    if (!a) return;
    p.wealth = a.wealth;
    p.seedLocked = a.seedLocked;
    p.frozen = a.frozen;
    p.stats = { ...a.stats };
  }

  private async createBot(i: number) {
    for (let attempt = 0; attempt < 10; attempt++) {
      const preset = pickBotPreset(this.rng);
      const row: PlayerRow = {
        id: randomUUID(), username: botName(this.rng, i + attempt * 100), passwordHash: '!', isBot: true, isAdmin: false,
        wealth: this.config.economy.startingWealth, seedLocked: true, frozen: false, stats: { coop: 0, defect: 0, refuse: 0, negotiations: 0 },
        cosmetics: { skin: botSkin(this.rng.int(BOT_COLORS.length)) }, createdAt: Date.now(), lastSeen: Date.now(), strategy: presetById(preset)!.strategy,
      };
      try {
        await this.repo.createPlayer(row);
        const m = this.registerMeta(row);
        m.presetTag = preset;
        return;
      } catch (e) {
        if (!(e instanceof DuplicateError)) throw e;
      }
    }
  }

  private async seedBotAlliances() {
    const bots = [...this.players.values()].filter((p) => p.isBot);
    const nAl = Math.min(BOT_ALLIANCE_NAMES.length, Math.floor(bots.length / 10));
    for (let k = 0; k < nAl; k++) {
      const members = bots.slice(k * 5, k * 5 + 5);
      if (!members.length) break;
      const id = randomUUID();
      const al = this.world.alliances.create(id, members[0].id, BOT_ALLIANCE_NAMES[k], k % 2 === 0, ALLIANCE_COLORS[k % ALLIANCE_COLORS.length], this.nowSec());
      for (const m of members.slice(1)) {
        al.open ? this.world.alliances.join(id, m.id) : (this.world.alliances.join(id, m.id), this.world.alliances.approve(id, members[0].id, m.id));
      }
      await this.persistAlliance(id);
    }
  }

  // ───────────────────────── laço de jogo ─────────────────────────

  start() {
    this.timers.push(setInterval(() => this.tick(), this.tickMs));
    this.timers.push(setInterval(() => void this.flush(), this.opts.persistEveryMs ?? 5000));
  }

  async stop() {
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    await this.flush();
  }

  tick() {
    const dt = this.tickMs / 1000;
    const events = this.world.step(dt);
    if (events.length) this.handleEvents(events);
    const now = this.world.time;
    if (now - this.lastSlow >= 1) {
      this.lastSlow = now;
      this.recomputeRanking();
    }
    if (now - this.lastMinute >= 60) {
      const first = this.lastMinute === 0;
      this.lastMinute = now;
      if (!first) void this.everyMinute();
    }
    this.emit('tick', events);
  }

  private handleEvents(events: NegotiationEvent[]) {
    for (const e of events) {
      this.pendingNeg.push(e);
      this.window.push(e);
      this.pushRecent(e.a, e.b, e.ma, e.mb, e.da, e.t);
      this.pushRecent(e.b, e.a, e.mb, e.ma, e.db, e.t);
      for (const [id, d] of [[e.a, e.da], [e.b, e.db]] as const) if (this.players.get(id)?.isBot) this.botIncome.set(id, (this.botIncome.get(id) ?? 0) + d);
    }
    const cutoff = this.world.time - ANOMALY_WINDOW_SEC;
    if (this.window.length > 5000 && this.window[0].t < cutoff) {
      let i = 0;
      while (i < this.window.length && this.window[i].t < cutoff) i++;
      this.window.splice(0, i);
    }
  }

  private pushRecent(self: string, other: string, mine: any, theirs: any, delta: number, t: number) {
    let list = this.recent.get(self);
    if (!list) {
      list = [];
      this.recent.set(self, list);
    }
    list.unshift({ t, otherId: other, otherName: this.players.get(other)?.username ?? '?', mine, theirs, delta });
    if (list.length > RECENT_PER_PLAYER) list.length = RECENT_PER_PLAYER;
  }

  recentFor(id: string): MyNegotiation[] {
    return this.recent.get(id) ?? [];
  }

  recomputeRanking() {
    const ranking = this.world.ranking();
    this.rankOf = new Map(ranking.map((a, i) => [a.id, i + 1]));
    this.leaderboard = ranking.slice(0, 20).map((a) => ({ id: a.id, name: a.name, wealth: a.wealth, allianceId: this.world.alliances.of(a.id) }));
  }

  private async everyMinute() {
    const t = this.world.time;
    // histórico patrimonial
    const hist = [...this.world.agents.values()].map((a) => ({ playerId: a.id, t: Math.round(t), wealth: a.wealth }));
    await this.repo.insertWealthHistory(hist).catch((e) => console.error('history', e));
    // anti-abuso
    this.runAnomalyDetection();
    // dormência
    const now = Date.now();
    for (const p of this.players.values()) {
      if ((this.online.get(p.id) ?? 0) > 0) p.lastSeen = now;
      const active = this.world.agents.has(p.id);
      const should = this.shouldBeActive(p, now);
      if (active && !should) this.deactivate(p);
      if (!active && should) this.activate(p);
    }
    // comportamento adaptativo dos bots (a cada 10 min)
    if (Math.round(t / 60) % 10 === 0) await this.adaptBots();
  }

  runAnomalyDetection(): AnomalyFlag[] {
    const now = this.world.time;
    const flags = detectAnomalies(this.window.filter((e) => e.t >= now - ANOMALY_WINDOW_SEC), (id) => now - (this.players.get(id)?.createdAt ?? 0) / 1000);
    for (const f of flags) {
      const dup = this.flags.find((x) => x.victim === f.victim && x.beneficiary === f.beneficiary && now - x.at < ANOMALY_WINDOW_SEC);
      if (dup) continue;
      this.flags.unshift({ ...f, at: now });
      if (this.flags.length > 500) this.flags.length = 500;
      void this.repo.audit('anomaly.flag', f.victim, f);
      if (this.config.antiAbuse.anomalyAction === 'freeze') {
        const a = this.world.agents.get(f.victim);
        if (a && !a.frozen) {
          a.frozen = true;
          this.world.dirtyWealth.add(a.id);
          void this.repo.audit('anomaly.freeze', f.victim, { beneficiary: f.beneficiary });
        }
      }
    }
    return flags;
  }

  /** Bots imitam estratégias de bots com maior renda recente e às vezes mudam de aliança. */
  private async adaptBots() {
    const bots = [...this.players.values()].filter((p) => p.isBot && this.world.agents.has(p.id));
    if (bots.length < 10) return;
    bots.sort((a, b) => (this.botIncome.get(b.id) ?? 0) - (this.botIncome.get(a.id) ?? 0));
    const top = bots.slice(0, Math.ceil(bots.length * 0.2));
    for (const loser of bots.slice(bots.length - Math.ceil(bots.length * 0.08))) {
      const model = this.rng.next() < 0.1 ? null : top[this.rng.int(top.length)];
      const tag = model?.presetTag || pickBotPreset(this.rng);
      const strat = presetById(tag)!.strategy;
      loser.presetTag = tag;
      loser.strategy = strat;
      const a = this.world.agents.get(loser.id)!;
      a.strategy = strat;
      a.tag = tag;
      await this.repo.saveStrategy(loser.id, strat);
    }
    this.botIncome.clear();
    // alianças: alguns bots sem aliança entram em alianças abertas; raros saem
    for (const b of bots) {
      const cur = this.world.alliances.of(b.id);
      if (!cur && this.rng.next() < 0.05) {
        const open = [...this.world.alliances.alliances.values()].filter((x) => x.open && x.members.size < this.config.world.maxAllianceSize);
        if (open.length) {
          const al = open[this.rng.int(open.length)];
          this.world.alliances.join(al.id, b.id);
          await this.persistAlliance(al.id);
        }
      } else if (cur && this.rng.next() < 0.02) {
        const r = this.world.alliances.leave(b.id);
        r.dissolved ? await this.repo.deleteAlliance(r.allianceId) : await this.persistAlliance(r.allianceId);
      }
    }
    this.emit('alliances');
  }

  async flush() {
    if (this.flushing || !this.world) return;
    this.flushing = true;
    try {
      const dirty = [...this.world.dirtyWealth];
      this.world.dirtyWealth.clear();
      const updates = [];
      for (const id of dirty) {
        const a = this.world.agents.get(id);
        const p = this.players.get(id);
        if (!a || !p) continue;
        this.syncMeta(p);
        updates.push({ id, wealth: a.wealth, seedLocked: a.seedLocked, frozen: a.frozen, stats: a.stats, lastSeen: (this.online.get(id) ?? 0) > 0 ? Date.now() : undefined });
      }
      await this.repo.updatePlayers(updates);
      const rel = [...this.world.relations.dirty];
      this.world.relations.dirty.clear();
      await this.repo.upsertRelations(
        rel.map((k) => {
          const [o, t] = k.split('|');
          return { observer: o, target: t, memory: this.world.relations.get(o, t)! };
        }).filter((x) => x.memory),
      );
      const neg = this.pendingNeg;
      this.pendingNeg = [];
      await this.repo.insertNegotiations(neg);
    } catch (e) {
      console.error('flush falhou', e);
    } finally {
      this.flushing = false;
    }
  }

  // ───────────────────────── contas ─────────────────────────

  /** Valida nome e senha de uma conta nova e devolve o nome normalizado. */
  private checkCredentials(username: unknown, password: unknown): string {
    const name = String(username ?? '').normalize('NFKC').trim();
    if (!USERNAME_RE.test(name)) throw new GameError('Nome: 3 a 16 letras, números ou _');
    const low = name.toLowerCase();
    if (RESERVED_NAMES.has(low) || low.startsWith(GUEST_PREFIX)) throw new GameError('Este nome é reservado. Escolha outro.');
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) throw new GameError('Senha: 8 a 128 caracteres');
    if (password.toLowerCase() === low) throw new GameError('A senha não pode ser igual ao nome');
    return name;
  }

  private checkRoom() {
    let humans = 0;
    for (const p of this.players.values()) if (!p.isBot) humans++;
    if (humans >= (this.opts.maxPlayers ?? 5000)) throw new GameError('O mundo está cheio no momento. Tente mais tarde.', 503);
  }

  /** Entra sem cadastro: cria um personagem de visitante, preso a este navegador pelo token. */
  async guest(ip: string) {
    if (!(await this.limiter.hit(`guest:${ip}`, this.config.antiAbuse.registrationsPerIpPerHour * 2, 3600)))
      throw new GameError('Muitos visitantes criados a partir desta rede. Tente mais tarde ou crie uma conta.', 429);
    this.checkRoom();
    for (let attempt = 0; attempt < 8; attempt++) {
      const row: PlayerRow = {
        id: randomUUID(), username: GUEST_PREFIX + String(randomInt(100000, 1000000)), passwordHash: GUEST_HASH, isBot: false, isAdmin: false,
        wealth: this.config.economy.startingWealth, seedLocked: true, frozen: false, stats: { coop: 0, defect: 0, refuse: 0, negotiations: 0 },
        cosmetics: { skin: DEFAULT_PLAYER_SKIN }, createdAt: Date.now(), lastSeen: Date.now(), strategy: presetById('tit-for-tat')!.strategy,
      };
      try {
        await this.repo.createPlayer(row);
      } catch (e) {
        if (e instanceof DuplicateError) continue;
        throw e;
      }
      const meta = this.registerMeta(row);
      this.activate(meta);
      await this.repo.audit('account.guest', row.id, { ipHash: hashIp(ip, this.opts.ipSalt ?? '') });
      return { token: await this.issueToken(row.id), player: this.publicMe(row.id) };
    }
    throw new GameError('Não foi possível entrar agora. Tente de novo.', 503);
  }

  /** Visitante cria nome e senha: o mesmo personagem (riqueza, reputação, alianças) passa a ser uma conta. */
  async link(id: string, username: unknown, password: unknown, ip: string) {
    const meta = this.players.get(id)!;
    if (!meta.guest) throw new GameError('Esta conta já tem cadastro');
    if (!(await this.limiter.hit(`link:${id}`, 10, 900))) throw new GameError('Muitas tentativas. Aguarde alguns minutos.', 429);
    const name = this.checkCredentials(username, password);
    try {
      await this.repo.claimAccount(id, name, await hashPassword(password as string));
    } catch (e) {
      if (e instanceof DuplicateError) throw new GameError('Este nome já está em uso', 409);
      throw e;
    }
    meta.username = name;
    meta.guest = false;
    const a = this.world.agents.get(id);
    if (a) a.name = name;
    if (this.admins.has(name.toLowerCase())) {
      meta.isAdmin = true;
      await this.repo.setAdmin(id, true);
    }
    for (const row of this.leaderboard) if (row.id === id) row.name = name;
    await this.repo.audit('account.link', id, { ipHash: hashIp(ip, this.opts.ipSalt ?? '') });
    this.emit('renamed', id);
    return { player: this.publicMe(id) };
  }

  async register(username: string, password: string, ip: string) {
    if (!(await this.limiter.hit(`reg:${ip}`, this.config.antiAbuse.registrationsPerIpPerHour, 3600)))
      throw new GameError('Muitas contas criadas a partir desta rede. Tente mais tarde.', 429);
    username = this.checkCredentials(username, password);
    this.checkRoom();
    const isAdmin = this.admins.has(username.toLowerCase());
    const row: PlayerRow = {
      id: randomUUID(), username, passwordHash: await hashPassword(password), isBot: false, isAdmin,
      wealth: this.config.economy.startingWealth, seedLocked: true, frozen: false, stats: { coop: 0, defect: 0, refuse: 0, negotiations: 0 },
      cosmetics: { skin: DEFAULT_PLAYER_SKIN }, createdAt: Date.now(), lastSeen: Date.now(), strategy: presetById('tit-for-tat')!.strategy,
    };
    try {
      await this.repo.createPlayer(row);
    } catch (e) {
      if (e instanceof DuplicateError) throw new GameError('Este nome já está em uso', 409);
      throw e;
    }
    const meta = this.registerMeta(row);
    this.activate(meta);
    await this.repo.audit('account.register', row.id, { ipHash: hashIp(ip, this.opts.ipSalt ?? '') });
    return { token: await this.issueToken(row.id), player: this.publicMe(row.id) };
  }

  async login(username: string, password: string, ip: string) {
    if (!(await this.limiter.hit(`login:${ip}`, 20, 60))) throw new GameError('Muitas tentativas. Aguarde um minuto.', 429);
    username = String(username ?? '').normalize('NFKC').trim().slice(0, 32);
    // Trava por conta: no máximo 10 tentativas a cada 15 minutos, venha de onde vier (força bruta distribuída).
    if (!(await this.limiter.hit(`loginu:${username.toLowerCase()}`, 10, 900))) throw new GameError('Muitas tentativas nesta conta. Aguarde 15 minutos.', 429);
    const row = await this.repo.findPlayerByUsername(username);
    // Sempre gasta o tempo de um scrypt, exista a conta ou não, para não revelar nomes pelo tempo de resposta.
    const ok = await verifyPassword(String(password ?? ''), row && !row.isBot ? row.passwordHash : DUMMY_HASH);
    if (!row || row.isBot || !ok) throw new GameError('Usuário ou senha incorretos', 401);
    const meta = this.players.get(row.id)!;
    meta.lastSeen = Date.now();
    if (this.admins.has(row.username.toLowerCase()) && !row.isAdmin) {
      meta.isAdmin = true;
      await this.repo.setAdmin(row.id, true);
    }
    this.activate(meta);
    await this.repo.audit('account.login', row.id, { ipHash: hashIp(ip, this.opts.ipSalt ?? '') });
    return { token: await this.issueToken(row.id), player: this.publicMe(row.id) };
  }

  /** Aparência (cor do círculo e da borda). Só visual: nenhum efeito na economia. */
  async setCosmetics(id: string, fill: unknown, stroke: unknown) {
    if (!validColor(fill) || !validColor(stroke)) throw new GameError('Cor inválida');
    if (!(await this.limiter.hit(`cosm:${id}`, 20, 60))) throw new GameError('Muitas mudanças de aparência. Aguarde um pouco.', 429);
    const skin = packSkin(fill, stroke);
    const p = this.players.get(id)!;
    p.skin = skin;
    const a = this.world.agents.get(id);
    if (a) a.skin = skin;
    await this.repo.saveCosmetics(id, { skin });
    return { skin };
  }

  private async issueToken(playerId: string) {
    const token = newToken();
    await this.repo.createSession(hashToken(token), playerId, Date.now() + SESSION_TTL_MS);
    return token;
  }

  async authenticate(token: string | undefined | null): Promise<PlayerMeta | null> {
    if (!token || token.length > 200) return null;
    const id = await this.repo.findSession(hashToken(token));
    return id ? this.players.get(id) ?? null : null;
  }

  /** Troca a senha: exige a atual, encerra TODAS as sessões e devolve um token novo. */
  async changePassword(id: string, current: unknown, next: unknown) {
    if (!(await this.limiter.hit('pw:' + id, 5, 900))) throw new GameError('Muitas tentativas. Aguarde 15 minutos.', 429);
    const meta = this.players.get(id)!;
    if (meta.guest) throw new GameError('Crie sua conta antes de trocar a senha');
    const row = await this.repo.findPlayerByUsername(meta.username);
    if (!row || !(await verifyPassword(String(current ?? ''), row.passwordHash))) throw new GameError('Senha atual incorreta', 401);
    if (typeof next !== 'string' || next.length < 8 || next.length > 128) throw new GameError('Nova senha: 8 a 128 caracteres');
    if (next.toLowerCase() === meta.username.toLowerCase()) throw new GameError('A senha não pode ser igual ao nome');
    await this.repo.setPassword(id, await hashPassword(next));
    await this.repo.deleteSessionsOf(id);
    await this.repo.audit('account.password', id, {});
    this.emit('sessions-revoked', id);
    return { token: await this.issueToken(id) };
  }

  /** Encerra todas as sessões da conta (todos os aparelhos). */
  async logoutEverywhere(id: string) {
    await this.repo.deleteSessionsOf(id);
    this.emit('sessions-revoked', id);
  }

  async logout(token: string) {
    await this.repo.deleteSession(hashToken(token));
  }

  setOnline(id: string, delta: number) {
    const n = Math.max(0, (this.online.get(id) ?? 0) + delta);
    this.online.set(id, n);
    const p = this.players.get(id);
    if (p) {
      p.lastSeen = Date.now();
      if (n > 0) this.activate(p);
    }
  }

  publicMe(id: string) {
    const p = this.players.get(id)!;
    const a = this.world.agents.get(id);
    return {
      id: p.id, username: p.username, isAdmin: p.isAdmin, sid: p.sid,
      wealth: a?.wealth ?? p.wealth, rank: this.rankOf.get(id) ?? null, seedLocked: a?.seedLocked ?? p.seedLocked,
      allianceId: this.world.alliances.of(id), createdAt: p.createdAt, skin: p.skin, guest: p.guest,
    };
  }

  /** A estratégia só é retornada ao próprio dono. */
  strategyOf(id: string): Strategy {
    return this.players.get(id)!.strategy;
  }

  async setStrategy(id: string, raw: unknown): Promise<Strategy> {
    if (!(await this.limiter.hit(`strat:${id}`, this.config.antiAbuse.strategyUpdatesPerMinute, 60)))
      throw new GameError('Você está mudando de estratégia rápido demais. Aguarde um pouco.', 429);
    let s: Strategy;
    try {
      s = validateStrategy(raw);
    } catch (e: any) {
      throw new GameError(e.message);
    }
    // Python roda só no navegador do próprio jogador (modo demonstração). No servidor exigiria
    // um sandbox de processo isolado, com limite de CPU e memória: ainda não implementado.
    if (s.python) throw new GameError('Estratégias em Python ainda só funcionam no modo demonstração.');
    const p = this.players.get(id)!;
    p.strategy = s;
    const a = this.world.agents.get(id);
    if (a) a.strategy = s;
    await this.repo.saveStrategy(id, s);
    await this.repo.audit('strategy.update', id, { rules: s.rules.length });
    return s;
  }

  async history(id: string, hours = 24) {
    return this.repo.wealthHistory(id, this.world.time - hours * 3600);
  }

  // ───────────────────────── alianças ─────────────────────────

  private async persistAlliance(id: string) {
    const a = this.world.alliances.get(id);
    if (!a) return this.repo.deleteAlliance(id);
    await this.repo.saveAlliance({ id: a.id, name: a.name, color: a.color, founderId: a.founderId, open: a.open, members: [...a.members], requests: [...a.requests], createdAt: a.createdAt });
  }

  private wrap<T>(fn: () => T): T {
    try {
      return fn();
    } catch (e) {
      if (e instanceof AllianceError) throw new GameError(e.message);
      throw e;
    }
  }

  allianceList() {
    return [...this.world.alliances.alliances.values()].map((a) => ({
      id: a.id, name: a.name, color: a.color, open: a.open, founderId: a.founderId,
      members: [...a.members].map((m) => ({ id: m, name: this.players.get(m)?.username ?? '?', wealth: this.world.agents.get(m)?.wealth ?? this.players.get(m)?.wealth ?? 0 })),
      requests: [...a.requests].map((m) => ({ id: m, name: this.players.get(m)?.username ?? '?' })),
    }));
  }

  async createAlliance(playerId: string, name: string, open: boolean) {
    if (!(await this.limiter.hit(`al:${playerId}`, 10, 600))) throw new GameError('Aguarde antes de criar outra aliança', 429);
    const id = randomUUID();
    const color = ALLIANCE_COLORS[this.rng.int(ALLIANCE_COLORS.length)];
    this.wrap(() => this.world.alliances.create(id, playerId, String(name ?? ''), !!open, color, this.nowSec()));
    await this.persistAlliance(id);
    await this.repo.audit('alliance.create', playerId, { id, name });
    this.emit('alliances');
    return id;
  }

  async joinAlliance(playerId: string, allianceId: string) {
    const r = this.wrap(() => this.world.alliances.join(allianceId, playerId));
    await this.persistAlliance(allianceId);
    this.emit('alliances');
    return r;
  }

  async allianceAction(playerId: string, allianceId: string, action: 'approve' | 'reject' | 'kick', target: string) {
    this.wrap(() => this.world.alliances[action](allianceId, playerId, target));
    await this.persistAlliance(allianceId);
    await this.repo.audit(`alliance.${action}`, playerId, { allianceId, target });
    this.emit('alliances');
  }

  async leaveAlliance(playerId: string) {
    const r = this.wrap(() => this.world.alliances.leave(playerId));
    r.dissolved ? await this.repo.deleteAlliance(r.allianceId) : await this.persistAlliance(r.allianceId);
    this.emit('alliances');
  }

  // ───────────────────────── administração ─────────────────────────

  async setConfig(adminId: string, patch: unknown) {
    let next: GameConfig;
    try {
      next = mergeConfig(this.config, patch);
    } catch (e: any) {
      throw new GameError(e.message);
    }
    this.config = next;
    this.world.setConfig(next);
    await this.repo.saveConfig(next, adminId);
    await this.repo.audit('config.update', adminId, patch);
    return next;
  }

  stats() {
    const agents = [...this.world.agents.values()];
    const w = agents.map((a) => a.wealth).sort((a, b) => a - b);
    const sum = w.reduce((s, x) => s + x, 0);
    let g = 0;
    w.forEach((x, i) => (g += (2 * (i + 1) - w.length - 1) * x));
    return {
      population: agents.length,
      humans: agents.filter((a) => !a.isBot).length,
      online: [...this.online.values()].filter((n) => n > 0).length,
      totalWealth: sum,
      gini: sum > 0 ? g / (w.length * sum) : 0,
      totals: this.world.totals,
      alliances: this.world.alliances.alliances.size,
      relations: this.world.relations.size(),
      flags: this.flags.length,
    };
  }

  audit(limit: number, kind?: string) {
    return this.repo.listAudit(limit, kind);
  }
}
