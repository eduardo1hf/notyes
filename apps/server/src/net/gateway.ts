import type { IncomingMessage, Server } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  FLAG_BOT, FLAG_COOLDOWN, FLAG_SELF, PROTOCOL_VERSION,
  type AllianceInfo, type ClientMsg, type EntityTuple, type NegotiationEvent, type NegotiationView, type PublicAgentMeta, type ServerMsg,
} from '@pacto/core';
import type { GameService, PlayerMeta } from '../game/service';
import type { RateLimiter } from '../security/rateLimit';

interface Client {
  ws: WebSocket;
  player: PlayerMeta;
  ip: string;
  view: { x: number; y: number; w: number; h: number };
  known: Set<number>;
  pendingNeg: NegotiationView[];
  pendingMine: boolean;
  msgCount: number;
  msgWindow: number;
}

const SNAPSHOT_HZ = 5;
const MAX_MSG_BYTES = 2048;
const MAX_MSGS_PER_SEC = 30;
const MAX_CONN_PER_IP = 8;
const MAX_CONN_PER_USER = 3;

/**
 * Gateway WebSocket: autentica pelo token, envia snapshots compactos da área de interesse,
 * eventos de negociação e o estado privado do jogador. Nunca aceita decisões do cliente.
 */
export class Gateway {
  private wss: WebSocketServer;
  private clients = new Set<Client>();
  private timer: NodeJS.Timeout | null = null;
  private slowTick = 0;
  private alliancesDirty = true;

  constructor(server: Server, private game: GameService, private limiter: RateLimiter, private ipOf: (req: IncomingMessage) => string) {
    this.wss = new WebSocketServer({
      server, path: '/ws', maxPayload: MAX_MSG_BYTES,
      // O token vem no subprotocolo ("notyes, <token>"), nunca na URL: URLs acabam em logs de proxy.
      handleProtocols: (protocols) => (protocols.has('notyes') ? 'notyes' : false),
      verifyClient: (info: { origin?: string; req: IncomingMessage }) => {
        if (!info.origin) return true; // clientes que não são navegador
        try { return new URL(info.origin).host === info.req.headers.host; } catch { return false; }
      },
    });
    this.wss.on('connection', (ws, req) => void this.onConnection(ws, req));
    game.on('tick', (events: NegotiationEvent[]) => this.onTick(events));
    game.on('alliances', () => (this.alliancesDirty = true));
    // Senha trocada ou "sair de todos os aparelhos": derruba as conexões abertas dessa conta.
    game.on('sessions-revoked', (id: string) => {
      for (const c of this.clients) if (c.player.id === id) c.ws.close(4001, 'auth');
    });
    // Visitante virou conta: reenvia o nome novo a quem já conhecia o personagem.
    game.on('renamed', (id: string) => {
      const sid = game.players.get(id)?.sid;
      if (sid !== undefined) for (const c of this.clients) c.known.delete(sid);
    });
    this.timer = setInterval(() => this.broadcast(), 1000 / SNAPSHOT_HZ);
  }

  close() {
    if (this.timer) clearInterval(this.timer);
    for (const c of this.clients) c.ws.close();
    this.wss.close();
  }

  private send(c: Client, msg: ServerMsg) {
    if (c.ws.readyState === c.ws.OPEN) c.ws.send(JSON.stringify(msg));
  }

  private async onConnection(ws: WebSocket, req: IncomingMessage) {
    const ip = this.ipOf(req);
    if (!(await this.limiter.hit(`ws:${ip}`, 30, 60))) {
      ws.close(1008, 'rate');
      return;
    }
    const protos = String(req.headers['sec-websocket-protocol'] ?? '').split(',').map((s) => s.trim());
    const token = protos.find((p) => p !== 'notyes') ?? '';
    const player = await this.game.authenticate(token);
    if (!player) {
      ws.close(4001, 'auth');
      return;
    }
    // No máximo algumas conexões simultâneas por IP e por conta.
    let sameIp = 0, sameUser = 0;
    for (const o of this.clients) {
      if (o.ip === ip) sameIp++;
      if (o.player.id === player.id) sameUser++;
    }
    if (sameIp >= MAX_CONN_PER_IP || sameUser >= MAX_CONN_PER_USER) {
      ws.close(1008, 'limit');
      return;
    }
    const W = this.game.config.world;
    const agent = this.game.world.agents.get(player.id);
    const c: Client = {
      ws, player, ip, known: new Set(), pendingNeg: [], pendingMine: true, msgCount: 0, msgWindow: Date.now(),
      view: { x: agent?.x ?? W.width / 2, y: agent?.y ?? W.height / 2, w: 1600, h: 1000 },
    };
    this.clients.add(c);
    this.game.setOnline(player.id, +1);
    this.send(c, { type: 'welcome', protocol: PROTOCOL_VERSION, selfId: player.id, world: { width: W.width, height: W.height }, tickMs: this.game.tickMs });
    this.sendAlliances(c);
    this.sendSelf(c);
    this.send(c, { type: 'mine', list: this.game.recentFor(player.id).slice(0, 30) });
    this.send(c, { type: 'leaderboard', top: this.game.leaderboard });

    ws.on('message', (data) => {
      const now = Date.now();
      if (now - c.msgWindow > 1000) {
        c.msgWindow = now;
        c.msgCount = 0;
      }
      if (++c.msgCount > MAX_MSGS_PER_SEC) return;
      let msg: ClientMsg;
      try {
        msg = JSON.parse(String(data));
      } catch {
        return;
      }
      this.onMessage(c, msg);
    });
    ws.on('close', () => {
      this.clients.delete(c);
      this.game.setOnline(player.id, -1);
    });
  }

  private onMessage(c: Client, msg: ClientMsg) {
    const W = this.game.config.world;
    const num = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min);
    switch (msg?.type) {
      case 'view':
        c.view = { x: num(msg.x, 0, W.width), y: num(msg.y, 0, W.height), w: num(msg.w, 100, 6000), h: num(msg.h, 100, 6000) };
        break;
      case 'inspect': {
        if (typeof msg.id !== 'string') return;
        const target = this.game.players.get(msg.id);
        if (!target) return;
        const a = this.game.world.agents.get(msg.id);
        this.send(c, {
          type: 'inspect', id: target.id, name: target.username, bot: target.isBot,
          wealth: a?.wealth ?? target.wealth, allianceId: this.game.world.alliances.of(target.id),
          // Somente a MINHA memória sobre ele (reputação relativa ao observador).
          memory: this.game.world.relations.get(c.player.id, target.id) ?? null,
          stats: { negotiations: a?.stats.negotiations ?? target.stats.negotiations },
        });
        break;
      }
      case 'move':
        if (typeof msg.dx !== 'number' || typeof msg.dy !== 'number') return;
        this.game.world.steer(c.player.id, num(msg.dx, -1, 1), num(msg.dy, -1, 1));
        break;
      case 'release':
        this.game.world.release(c.player.id);
        break;
      case 'ping':
        this.send(c, { type: 'pong', t: typeof msg.t === 'number' ? msg.t : 0 });
        break;
    }
  }

  private onTick(events: NegotiationEvent[]) {
    if (!events.length || !this.clients.size) return;
    for (const c of this.clients) {
      const margin = 200;
      const v = c.view;
      for (const e of events) {
        const mine = e.a === c.player.id || e.b === c.player.id;
        if (mine) c.pendingMine = true;
        const visible = Math.abs(e.x - v.x) <= v.w / 2 + margin && Math.abs(e.y - v.y) <= v.h / 2 + margin;
        if (!visible && !mine) continue;
        const pa = this.game.players.get(e.a), pb = this.game.players.get(e.b);
        if (!pa || !pb) continue;
        c.pendingNeg.push({ t: e.t, a: pa.sid, b: pb.sid, ma: e.ma, mb: e.mb, da: round2(e.da), db: round2(e.db), x: Math.round(e.x), y: Math.round(e.y) });
      }
      if (c.pendingNeg.length > 300) c.pendingNeg.splice(0, c.pendingNeg.length - 300);
    }
  }

  private broadcast() {
    if (!this.clients.size) return;
    this.slowTick++;
    const world = this.game.world;
    const agents = [...world.agents.values()];
    const allianceIdx = new Map<string, number>();
    let i = 0;
    for (const id of world.alliances.alliances.keys()) allianceIdx.set(id, i++);
    for (const c of this.clients) {
      const v = c.view;
      const margin = 250;
      const ents: EntityTuple[] = [];
      const newMeta: PublicAgentMeta[] = [];
      for (const a of agents) {
        const self = a.id === c.player.id;
        if (!self && (Math.abs(a.x - v.x) > v.w / 2 + margin || Math.abs(a.y - v.y) > v.h / 2 + margin)) continue;
        const p = this.game.players.get(a.id);
        if (!p) continue;
        if (!c.known.has(p.sid)) {
          c.known.add(p.sid);
          newMeta.push({ sid: p.sid, id: p.id, name: p.username, bot: p.isBot });
        }
        const al = world.alliances.of(a.id);
        const flags = (self ? FLAG_SELF : 0) | (a.isBot ? FLAG_BOT : 0) | (a.cooldownUntil > world.time ? FLAG_COOLDOWN : 0);
        ents.push([p.sid, Math.round(a.x), Math.round(a.y), round2(a.wealth), al ? allianceIdx.get(al) ?? -1 : -1, a.skin, flags]);
      }
      if (newMeta.length) this.send(c, { type: 'meta', agents: newMeta });
      this.send(c, { type: 'snap', t: world.time, e: ents });
      if (c.pendingNeg.length) {
        this.send(c, { type: 'neg', list: c.pendingNeg });
        c.pendingNeg = [];
      }
      if (c.pendingMine) {
        c.pendingMine = false;
        this.send(c, { type: 'mine', list: this.game.recentFor(c.player.id).slice(0, 30) });
      }
      if (this.slowTick % SNAPSHOT_HZ === 0) this.sendSelf(c);
      if (this.slowTick % (SNAPSHOT_HZ * 3) === 0) this.send(c, { type: 'leaderboard', top: this.game.leaderboard });
      if (this.alliancesDirty || this.slowTick % (SNAPSHOT_HZ * 10) === 0) this.sendAlliances(c);
    }
    this.alliancesDirty = false;
  }

  private sendSelf(c: Client) {
    const a = this.game.world.agents.get(c.player.id);
    const p = c.player;
    this.send(c, {
      type: 'self',
      state: {
        id: p.id, sid: p.sid, name: p.username, wealth: a?.wealth ?? p.wealth, rank: this.game.rankOf.get(p.id) ?? 0,
        population: this.game.world.agents.size, allianceId: this.game.world.alliances.of(p.id), seedLocked: a?.seedLocked ?? p.seedLocked,
        stats: a?.stats ?? p.stats,
      },
    });
  }

  private sendAlliances(c: Client) {
    const world = this.game.world;
    const list: AllianceInfo[] = [];
    let i = 0;
    for (const al of world.alliances.alliances.values()) {
      let total = 0;
      for (const m of al.members) total += world.agents.get(m)?.wealth ?? this.game.players.get(m)?.wealth ?? 0;
      list.push({ idx: i++, id: al.id, name: al.name, color: al.color, open: al.open, founderId: al.founderId, members: [...al.members], totalWealth: round2(total) });
    }
    this.send(c, { type: 'alliances', list });
  }
}

const round2 = (x: number) => Math.round(x * 100) / 100;
