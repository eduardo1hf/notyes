import { createServer, type Server } from 'node:http';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import express from 'express';
import { GameService } from './game/service';
import { apiRouter } from './http/routes';
import { Gateway } from './net/gateway';
import type { RateLimiter } from './security/rateLimit';
import type { Repository } from './storage/repo';
import { ipFrom } from './security/ip';

export interface AppOptions {
  repo: Repository;
  limiter: RateLimiter;
  bots?: number;
  adminUsernames?: string[];
  /** Quantos proxies confiáveis há na frente (0 = nenhum). O IP do cliente é lido dessa posição, contada da direita. */
  trustProxy?: number;
  production?: boolean;
  clientDist?: string;
  ipSalt?: string;
  maxPlayers?: number;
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
    repo: o.repo, limiter: o.limiter, bots: o.bots, adminUsernames: o.adminUsernames, ipSalt: o.ipSalt, maxPlayers: o.maxPlayers, tickMs: o.tickMs, manual: o.manual, seed: o.seed,
  });
  await game.init();
  const app = express();
  app.disable('x-powered-by');
  const hops = Math.max(0, Math.floor(o.trustProxy ?? 0));
  if (hops) app.set('trust proxy', hops);
  // Cabeçalhos de segurança. A página só carrega recursos da própria origem; nada de iframes de terceiros.
  const CSP = [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self' data:",
    "connect-src 'self' ws: wss:", "worker-src 'self' blob:", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; ');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', CSP);
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (o.production) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    if (req.path.startsWith('/api')) res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', apiRouter(game, o.limiter, { trustProxy: hops }));
  if (o.clientDist && existsSync(o.clientDist)) {
    app.use(express.static(o.clientDist, { maxAge: '1h', index: 'index.html' }));
    app.get(/^\/(?!api|ws).*/, (_req, res) => res.sendFile(resolve(o.clientDist!, 'index.html')));
  }
  const server = createServer(app);
  const gateway = new Gateway(server, game, o.limiter, (req) => ipFrom(req.headers['x-forwarded-for'], req.socket.remoteAddress, hops));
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
