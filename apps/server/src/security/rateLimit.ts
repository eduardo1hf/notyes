import type { Redis } from 'ioredis';

/** Janela fixa: no máximo `limit` eventos por `windowSec` por chave. */
export interface RateLimiter {
  hit(key: string, limit: number, windowSec: number): Promise<boolean>;
}

export class MemoryRateLimiter implements RateLimiter {
  private buckets = new Map<string, { count: number; resetAt: number }>();
  async hit(key: string, limit: number, windowSec: number) {
    const now = Date.now();
    let b = this.buckets.get(key);
    if (!b || b.resetAt <= now) {
      b = { count: 0, resetAt: now + windowSec * 1000 };
      this.buckets.set(key, b);
      if (this.buckets.size > 50000) for (const [k, v] of this.buckets) if (v.resetAt <= now) this.buckets.delete(k);
    }
    b.count++;
    return b.count <= limit;
  }
}

/** Implementação distribuída (várias instâncias do servidor). */
export class RedisRateLimiter implements RateLimiter {
  constructor(private redis: Redis) {}
  async hit(key: string, limit: number, windowSec: number) {
    const k = `rl:${key}`;
    const n = await this.redis.incr(k);
    if (n === 1) await this.redis.expire(k, windowSec);
    return n <= limit;
  }
}
