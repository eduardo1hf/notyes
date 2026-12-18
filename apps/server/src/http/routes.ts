import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { DEFAULT_CONFIG, PRESETS } from '@pacto/core';
import { GameError, type GameService, type PlayerMeta } from '../game/service';
import type { RateLimiter } from '../security/rateLimit';
import { ipFrom } from '../security/ip';

type AuthedRequest = Request & { player: PlayerMeta; token: string };

export function clientIp(req: Request, hops: number): string {
  return ipFrom(req.headers['x-forwarded-for'], req.socket.remoteAddress, hops);
}

const credentials = z.object({ username: z.string().max(32), password: z.string().max(200) });
const passwordChange = z.object({ current: z.string().max(200), next: z.string().max(200) });
const allianceCreate = z.object({ name: z.string().max(40), open: z.boolean().optional() });
const allianceAction = z.object({ playerId: z.string().max(64) });

export function apiRouter(game: GameService, limiter: RateLimiter, opts: { trustProxy: number }) {
  const r = express.Router();
  r.use(express.json({ limit: '32kb' }));

  // Escritas só com JSON e, se o navegador mandar Origin, só da própria origem (defesa extra contra CSRF).
  r.use((req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') return next();
    const origin = req.headers.origin;
    if (origin) {
      let host = '';
      try { host = new URL(origin).host; } catch {}
      if (host !== req.headers.host) return res.status(403).json({ error: 'Origem não permitida' });
    }
    if (req.method !== 'DELETE' && !String(req.headers['content-type'] ?? '').startsWith('application/json') && Number(req.headers['content-length'] ?? 0) > 0)
      return res.status(415).json({ error: 'Envie JSON' });
    next();
  });

  // limite geral por IP
  r.use(async (req, res, next) => {
    if (!(await limiter.hit(`api:${clientIp(req, opts.trustProxy)}`, 240, 60))) return res.status(429).json({ error: 'Muitas requisições' });
    next();
  });

  const h = (fn: (req: any, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req, res).then((body) => { if (!res.headersSent) res.json(body ?? { ok: true }); }).catch(next);

  const auth = async (req: Request, res: Response, next: NextFunction) => {
    const hdr = req.headers.authorization ?? '';
    const token = hdr.startsWith('Bearer ') ? hdr.slice(7) : '';
    const p = await game.authenticate(token);
    if (!p) return res.status(401).json({ error: 'Não autenticado' });
    (req as AuthedRequest).player = p;
    (req as AuthedRequest).token = token;
    next();
  };
  const admin = (req: Request, res: Response, next: NextFunction) => {
    if (!(req as AuthedRequest).player.isAdmin) return res.status(403).json({ error: 'Apenas administradores' });
    next();
  };

  r.get('/health', (_req, res) => { res.json({ ok: true, population: game.world.agents.size }); });

  r.post('/auth/register', h(async (req) => {
    const b = credentials.parse(req.body);
    return game.register(b.username, b.password, clientIp(req, opts.trustProxy));
  }));
  r.post('/auth/guest', h(async (req) => game.guest(clientIp(req, opts.trustProxy))));
  r.post('/auth/link', auth, h(async (req: AuthedRequest) => {
    const b = credentials.parse(req.body);
    return game.link(req.player.id, b.username, b.password, clientIp(req, opts.trustProxy));
  }));
  r.post('/auth/login', h(async (req) => {
    const b = credentials.parse(req.body);
    return game.login(b.username, b.password, clientIp(req, opts.trustProxy));
  }));
  r.post('/auth/logout', auth, h(async (req: AuthedRequest) => { await game.logout(req.token); }));
  r.post('/auth/logout-all', auth, h(async (req: AuthedRequest) => { await game.logoutEverywhere(req.player.id); }));
  r.put('/auth/password', auth, h(async (req: AuthedRequest) => {
    const b = passwordChange.parse(req.body);
    return game.changePassword(req.player.id, b.current, b.next);
  }));

  r.get('/me', auth, h(async (req: AuthedRequest) => ({
    player: game.publicMe(req.player.id),
    strategy: game.strategyOf(req.player.id),
    recent: game.recentFor(req.player.id).slice(0, 20),
  })));
  r.get('/me/history', auth, h(async (req: AuthedRequest) => ({ history: await game.history(req.player.id, 24) })));
  r.put('/strategy', auth, h(async (req: AuthedRequest) => ({ strategy: await game.setStrategy(req.player.id, req.body?.strategy) })));
  r.put('/cosmetics', auth, h(async (req: AuthedRequest) => game.setCosmetics(req.player.id, req.body?.fill, req.body?.stroke)));
  r.get('/presets', (_req, res) => { res.json({ presets: PRESETS }); });
  r.get('/rules', (_req, res) => {
    const c = game.config;
    res.json({ payoffs: c.economy.payoffs, startingWealth: c.economy.startingWealth, decayPerMinute: c.economy.decayPerMinute, decayFloor: c.economy.decayFloor, seedUnlockMinutes: c.antiAbuse.seedUnlockMinutes, seedUnlockPartners: c.antiAbuse.seedUnlockPartners, maxAllianceSize: c.world.maxAllianceSize });
  });
  r.get('/leaderboard', (_req, res) => { res.json({ top: game.leaderboard }); });

  r.get('/alliances', h(async () => ({ alliances: game.allianceList() })));
  r.post('/alliances', auth, h(async (req: AuthedRequest) => {
    const b = allianceCreate.parse(req.body);
    return { id: await game.createAlliance(req.player.id, b.name, b.open ?? true) };
  }));
  r.post('/alliances/leave', auth, h(async (req: AuthedRequest) => { await game.leaveAlliance(req.player.id); }));
  r.post('/alliances/:id/join', auth, h(async (req: AuthedRequest) => ({ result: await game.joinAlliance(req.player.id, String(req.params.id)) })));
  for (const action of ['approve', 'reject', 'kick'] as const) {
    r.post(`/alliances/:id/${action}`, auth, h(async (req: AuthedRequest) => {
      const b = allianceAction.parse(req.body);
      await game.allianceAction(req.player.id, String(req.params.id), action, b.playerId);
    }));
  }

  // administração
  r.get('/admin/config', auth, admin, h(async () => ({ config: game.config, defaults: DEFAULT_CONFIG })));
  r.put('/admin/config', auth, admin, h(async (req: AuthedRequest) => ({ config: await game.setConfig(req.player.id, req.body?.config) })));
  r.get('/admin/stats', auth, admin, h(async () => game.stats()));
  r.get('/admin/flags', auth, admin, h(async () => ({ flags: game.flags.slice(0, 100) })));
  r.get('/admin/audit', auth, admin, h(async (req) => ({ rows: await game.audit(Math.min(500, Number(req.query.limit) || 100), req.query.kind ? String(req.query.kind) : undefined) })));

  r.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof GameError) return res.status(err.status).json({ error: err.message });
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'Dados inválidos' });
    if ((err as any)?.type === 'entity.too.large') return res.status(413).json({ error: 'Requisição grande demais' });
    if ((err as any)?.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido' });
    console.error(err);
    res.status(500).json({ error: 'Erro interno' });
  });
  return r;
}
