import { createServer, type Server } from 'node:http';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import express from 'express';
import { GameService } from './game/service';
import { apiRouter } from './http/routes';
import { Gateway } from './net/gateway';
import type { RateLimiter } from './security/rateLimit';
import type { Repository } from './storage/repo';

export interface AppOptions {
  repo: Repository;
  limiter: RateLimiter;
  bots?: number;
  adminUsernames?: string[];
  trustProxy?: boolean;
  clientDist?: string;
  ipSalt?: string;
  tickMs?: number;
  manual?: boolean;
  seed?: number;
}

export interface App {
  server: Server;
  game: GameService;
  gateway: Gateway;
  close(): Promise<void>;
}

export async function createApp(o: AppOptions): Promise<App> {
  const game = new GameService({
    repo: o.repo, limiter: o.limiter, bots: o.bots, adminUsernames: o.adminUsernames, ipSalt: o.ipSalt, tickMs: o.tickMs, manual: o.manual, seed: o.seed,
  });
  await game.init();
  const app = express();
  app.disable('x-powered-by');
  if (o.trustProxy) app.set('trust proxy', true);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  app.use('/api', apiRouter(game, o.limiter, { trustProxy: !!o.trustProxy }));
  if (o.clientDist && existsSync(o.clientDist)) {
    app.use(express.static(o.clientDist, { maxAge: '1h', index: 'index.html' }));
    app.get(/^\/(?!api|ws).*/, (_req, res) => res.sendFile(resolve(o.clientDist!, 'index.html')));
  }
  const server = createServer(app);
  const gateway = new Gateway(server, game, o.limiter, (req) => {
    if (o.trustProxy) {
      const xf = req.headers['x-forwarded-for'];
      if (typeof xf === 'string' && xf) return xf.split(',')[0].trim();
    }
    return req.socket.remoteAddress ?? 'unknown';
  });
  return {
    server, game, gateway,
    async close() {
      gateway.close();
      await game.stop();
      await new Promise<void>((r) => server.close(() => r()));
      await o.repo.close();
    },
  };
}
