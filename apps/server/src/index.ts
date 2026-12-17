import { randomBytes } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app';
import { MemoryRateLimiter, RedisRateLimiter, type RateLimiter } from './security/rateLimit';
import { MemoryRepository } from './storage/memory';
import { PgRepository } from './storage/pg';
import type { Repository } from './storage/repo';

const env = process.env;
const here = dirname(fileURLToPath(import.meta.url));

async function main() {
  const repo: Repository = env.DATABASE_URL ? new PgRepository(env.DATABASE_URL) : new MemoryRepository();
  if (!env.DATABASE_URL) console.warn('⚠ DATABASE_URL não definido: usando armazenamento EM MEMÓRIA (dados somem ao reiniciar).');
  let limiter: RateLimiter = new MemoryRateLimiter();
  if (env.REDIS_URL) {
    const { Redis } = await import('ioredis');
    limiter = new RedisRateLimiter(new Redis(env.REDIS_URL));
    console.log('Redis conectado para rate limit distribuído.');
  }
  const port = Number(env.PORT ?? 3001);
  const production = env.NODE_ENV === 'production';
  if (production && !env.DATABASE_URL) console.warn('⚠ Produção sem DATABASE_URL: contas e progresso somem a cada reinício.');
  // Sem IP_SALT, gera um sal aleatório por processo: seguro, mas os hashes de IP mudam a cada reinício.
  const ipSalt = env.IP_SALT || randomBytes(24).toString('hex');
  if (production && !env.IP_SALT) console.warn('⚠ IP_SALT não definido: usando um sal aleatório nesta execução.');
  const app = await createApp({
    repo, limiter,
    bots: Number(env.BOTS ?? 100),
    adminUsernames: (env.ADMIN_USERNAMES ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    trustProxy: Number(env.TRUST_PROXY ?? 0) || 0,
    production,
    maxPlayers: Number(env.MAX_PLAYERS ?? 5000),
    clientDist: env.CLIENT_DIST ?? resolve(here, '../../client/dist'),
    ipSalt,
  });
  app.server.listen(port, () => console.log(`Notyes rodando em http://localhost:${port} (população: ${app.game.world.agents.size})`));
  const shutdown = async () => {
    console.log('Encerrando: salvando estado...');
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
